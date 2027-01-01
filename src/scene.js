// Scène Three.js : rendu, lumières, eau, ciel, côte, bateaux spectateurs et embruns.
import * as THREE from 'three';
import { Sky } from './sky.js';
import { Water } from './water.js';
import { WakeMap } from './wake.js';
import { Builder } from './geometry.js';
import { createSprayTexture } from './textures.js';
import { hazeMaterial } from './haze.js';
import { NightLights } from './night.js';
import { Rain } from './rain.js';
import { Gulls } from './gulls.js';
import { createKerbourgnec } from './places/landscape.js';
import { coachBoat, committeeBoat, cruiser } from './places/boats.js';
import { makeRng, lerp, smoothstep, DEG, clamp } from './util.js';

const PIXEL_BUDGET = { low: 0.8e6, medium: 1.5e6, high: 3.2e6 };
// Halo lumineux, en qualité haute seulement : seul ce qui dépasse nettement le blanc rayonne (éclats du soleil sur
// l'eau, feux de nuit), pas les voiles ni l'écume en plein soleil.
const BLOOM = { strength: 0.3, radius: 0.55, threshold: 2.2 };

export class World {
  constructor(canvas, waves, quality) {
    this.quality = quality;
    this.waves = waves;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: quality !== 'low', powerPreference: 'high-performance', stencil: false });
    const r = this.renderer;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.02;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.info.autoReset = false;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(52, 1, 0.25, 9000);
    this.sky = new Sky();
    this.scene.add(this.sky.mesh);
    this.wake = new WakeMap(quality === 'low' ? 512 : 1024);
    this.water = new Water({ waves, sky: this.sky, wake: this.wake, quality });
    this.scene.add(this.water.mesh, this.water.basin);

    this.sun = new THREE.DirectionalLight('#fff', 3);
    this.sun.castShadow = true;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.02;
    this.scene.add(this.sun, this.sun.target);
    this.hemi = new THREE.HemisphereLight('#cfe6f5', '#1c5a70', 0.6);
    this.scene.add(this.hemi);
    this.pmrem = new THREE.PMREMGenerator(r);

    this.land = new THREE.Group();
    this.scene.add(this.land);
    this.spray = new Spray();
    this.scene.add(this.spray.points);
    this.rain = new Rain(this.sky, quality);
    this.scene.add(this.rain.mesh);
    this.wet = 0;
    this.gulls = new Gulls(this.sky);
    this.scene.add(this.gulls.mesh);
    this.actors = new THREE.Group();
    this.scene.add(this.actors);
    this.night = new NightLights(this.sky);
    this.scene.add(this.night.group);
    // Lampe du bord, présente la nuit seulement : elle ne coûte rien le jour.
    this.lamp = new THREE.SpotLight('#ffe9c8', 0, 120, 0.3, 0.7, 1.3);
    this.lamp.visible = false;
    this.scene.add(this.lamp, this.lamp.target);
    this.renderScale = 1;
    this.frame = { time: 0, count: 0, cooldown: 0 };
    this.applyQuality();
    this.applyBloom();
  }

  /**
   * Monte ou démonte la chaîne du halo selon la qualité. Ses modules ne se chargent qu'en qualité haute.
   * Le rendu passe alors par un tampon en demi-flottants, anticrénelé, et le ton final s'applique en sortie.
   */
  async applyBloom() {
    const wanted = this.quality === 'high';
    if (wanted === !!this.composer || this.bloomLoading) return;
    if (!wanted) {
      this.composer.passes.forEach((p) => p.dispose?.());
      this.composer.dispose();
      this.composer.target.dispose();
      this.composer = null;
      return;
    }
    this.bloomLoading = true;
    try {
      const [{ EffectComposer }, { RenderPass }, { UnrealBloomPass }, { OutputPass }] = await Promise.all([
        import('three/addons/postprocessing/EffectComposer.js'), import('three/addons/postprocessing/RenderPass.js'),
        import('three/addons/postprocessing/UnrealBloomPass.js'), import('three/addons/postprocessing/OutputPass.js'),
      ]);
      if (this.quality !== 'high') return;
      const r = this.renderer;
      const size = r.getDrawingBufferSize(new THREE.Vector2());
      const target = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 });
      const composer = new EffectComposer(r, target);
      composer.target = target;
      composer.addPass(new RenderPass(this.scene, this.camera));
      composer.addPass(new UnrealBloomPass(size.clone(), BLOOM.strength, BLOOM.radius, BLOOM.threshold));
      composer.addPass(new OutputPass());
      this.composer = composer;
      this.resize(this.width, this.height);
    } catch {
      // Modules injoignables : le jeu continue sans halo.
    } finally {
      this.bloomLoading = false;
    }
  }

  applyQuality() {
    const s = { low: 512, medium: 1024, high: 2048 }[this.quality];
    const span = this.quality === 'high' ? 15 : 10;
    const c = this.sun.shadow.camera;
    c.left = -span; c.right = span; c.top = span; c.bottom = -span;
    c.near = 1; c.far = 90;
    c.updateProjectionMatrix();
    this.sun.shadow.mapSize.set(s, s);
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null;
  }

  setQuality(q) {
    if (q === this.quality) return;
    this.quality = q;
    this.applyQuality();
    this.applyBloom();
    this.water.setQuality(q);
    this.fleet?.build(q);
    this.rain.quality = q;
    this.renderScale = 1;
    this.resize(this.width, this.height);
  }

  applyCourse(def, coastSeed = 7) {
    this.applySky(def);
    this.buildLand(def, coastSeed);
  }

  /** Ciel, lumière et couleur de l'eau, d'après le parcours ou la météo réelle. */
  /** @param sun position réelle {azimuth, elevation}, ou null pour la lumière du parcours */
  applySky(def, weather = null, night = false, sun = null) {
    this.sky.apply(def, weather, night, sun);
    this.glow = this.sky.preset.glow ?? 1;
    this.night.group.visible = night;
    this.gulls.mesh.visible = !night;
    this.lamp.visible = night;
    this.water.uniforms.uLamp.value = 0;
    this.spray.material.uniforms.uGlow.value = night ? 0.22 : 1;
    const p = this.sky.preset;
    this.water.applyPreset(p, (weather?.dir ?? def.windFrom) * DEG);
    this.sun.color.set(p.light ?? p.sun);
    this.sun.intensity = p.sunPower;
    this.hemi.intensity = p.ambient * 0.8;
    this.scene.environmentIntensity = p.ambient * 1.0;
    this.spectators?.forEach((m) => this.dim(m));
    this.buildEnvironment();
  }

  buildEnvironment() {
    const temp = new THREE.Scene();
    const dome = new THREE.Mesh(this.sky.mesh.geometry, this.sky.mesh.material);
    dome.scale.setScalar(50);
    const sea = new THREE.Mesh(new THREE.CircleGeometry(48, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color('#0d4a66').multiplyScalar(this.glow) }));
    sea.position.y = -1;
    temp.add(dome, sea);
    this.environment?.dispose();
    this.environment = this.pmrem.fromScene(temp, 0.02);
    this.scene.environment = this.environment.texture;
    sea.geometry.dispose();
    sea.material.dispose();
  }

  buildLand(def, seed) {
    // Un maillage instancié garde ses places et ses teintes dans des tampons à lui : seul son propre dispose() les rend.
    const scrap = (o) => { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose?.(); if (o.isInstancedMesh) o.dispose(); };
    // Même terre, autre vent : seuls les bateaux au mouillage changent de place.
    const key = def.place ? `${def.place}/${def.center}` : `${def.id}/${def.windFrom}`;
    this.spectators?.forEach((m) => { this.land.remove(m); m.traverse(scrap); });
    if (key !== this.landKey) {
      this.fleet?.dispose(); // ses modèles non affichés et ses instances échappent au parcours qui suit
      this.land.traverse(scrap);
      this.land.clear();
      this.buildGround(def, seed);
      this.landKey = key;
    }
    this.spectators = createSpectators(def, this.sky);
    this.land.add(...this.spectators);
    this.gulls.fresh = true;
    this.moorings?.face(def.windFrom);
    this.night.setPlace(def);
  }

  buildGround(def, seed) {
    if (def.place) {
      const place = createKerbourgnec(def, this.sky, this.quality);
      this.land.add(...place.objects);
      this.farDetail = place.detail;
      this.water.setShore(place.shore);
      this.water.setBasin(place.basin);
      this.basinLift = place.basin.lift;
      this.seamarks = place.marks;
      this.groundTide = place.setTide;
      this.followHorizon = place.follow;
      this.gulls.setPerches(place.perches);
      this.folk = place.folk;
      this.moorings = place.moorings;
      this.fleet = place.fleet;
      this.berthedVessels = place.vessels; // bateaux à poste hors de la flotte, heurtés comme ceux du mouillage
    } else {
      const coast = createCoast(def, this.sky, seed);
      this.land.add(...coast);
      this.farDetail = coast.slice(-2); // village et arbres : invisibles dans les reflets
      this.water.setShore(null);
      this.water.setBasin(null);
      this.basinLift = null;
      this.seamarks = [];
      this.groundTide = null;
      this.followHorizon = null;
      this.gulls.setPerches([]);
      this.folk = null;
      this.moorings = null;
      this.fleet = null;
      this.berthedVessels = null;
    }
  }

  /** La toile translucide renvoie la lumière du ciel : la nuit, elle s'éteint avec lui. */
  dim(object) {
    object.traverse((o) => {
      for (const m of [o.material].flat()) {
        if (!m?.emissiveMap && !m?.emissiveIntensity) continue;
        m.userData.emissive ??= m.emissiveIntensity;
        m.emissiveIntensity = m.userData.emissive * (this.glow < 1 ? 0.05 : 1);
      }
    });
  }

  /** Lampe et feux de la nuit. La lampe regarde du même côté que la caméra. */
  updateNight(dt, boat, on) {
    if (!this.night.group.visible) return;
    const dir = this.camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize();
    const reach = boat.model.half * 1.1;
    this.lamp.position.set(boat.s.x + dir.x * reach, boat.y + 1.5, boat.s.z + dir.z * reach);
    this.lamp.target.position.copy(this.lamp.position).addScaledVector(dir, 20).setY(boat.y + 0.4);
    this.lamp.intensity = on ? 90 : 0;
    const u = this.water.uniforms;
    u.uLamp.value = on ? 1 : 0;
    u.uLampPos.value.copy(this.lamp.position);
    u.uLampDir.value.copy(this.lamp.target.position).sub(this.lamp.position).normalize();
    this.night.update(dt, this.camera, this.spectators, this.seamarks, boat, { on, dir });
  }

  /** Niveau de la marée. Les bateaux du décor gardent de l'eau ; en route, seuls ceux qui vont échouer bougent. */
  setTide(shore, underway) {
    this.water.uniforms.uTide.value = shore.tide;
    this.groundTide?.(shore.tide);
    this.water.liftBasin(this.basinLift?.(shore.tide) ?? 0);
    this.gulls.tide = shore.tide;
    this.night.setTide(shore.tide);
    for (const { userData: { mooring: m } } of this.spectators) {
      if (underway && shore.searoom(m.x, m.z, 0.6, m.r) === m.x) continue;
      m.x = shore.searoom(m.x0, m.z, 1.5, m.r);
    }
  }

  /** Position et longueur des bateaux du décor, pour les contacts en navigation libre. */
  vessels() {
    return [...this.spectators.map((m) => ({ x: m.position.x, z: m.position.z, heading: -m.rotation.y, length: m.userData.length })), ...(this.moorings?.boats ?? []), ...(this.berthedVessels ?? [])];
  }

  resize(w, h) {
    this.width = w;
    this.height = h;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cap = Math.sqrt(PIXEL_BUDGET[this.quality] / (w * h));
    this.renderer.setPixelRatio(Math.max(0.4, Math.min(dpr, cap) * this.renderScale));
    this.renderer.setSize(w, h, false);
    if (this.composer) {
      this.composer.setPixelRatio(this.renderer.getPixelRatio());
      this.composer.setSize(w, h);
    }
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /** Résolution dynamique : vise 60 images/s en ajustant le nombre de pixels. */
  adapt(dt) {
    const f = this.frame;
    f.time += dt;
    f.count++;
    if (f.time < 1.2) return;
    const ms = (f.time / f.count) * 1000;
    this.frameMs = ms;
    f.time = f.count = 0;
    f.cooldown--;
    // La baisse précédente n'a rien apporté (limite côté processeur) : rendre la netteté.
    if (f.before && ms > f.before * 0.95) {
      this.renderScale = Math.min(1, f.scale);
      f.before = 0;
      f.cooldown = 25;
    } else if (ms > 19.5 && this.renderScale > 0.62 && f.cooldown < 0) {
      f.before = ms;
      f.scale = this.renderScale;
      this.renderScale = Math.max(0.62, this.renderScale * (ms > 28 ? 0.8 : 0.88));
      f.cooldown = 1;
    } else if (ms < 17.2 && this.renderScale < 1 && f.cooldown < 0) {
      f.before = 0;
      this.renderScale = Math.min(1, this.renderScale * 1.08);
      f.cooldown = 10;
    } else {
      f.before = 0;
      return;
    }
    this.resize(this.width, this.height);
  }

  /** @param focus point suivi par l'ombre portée et la carte des sillages */
  render(focus, wind, dt) {
    const r = this.renderer;
    this.sky.mesh.position.copy(this.camera.position);
    this.sky.update(dt);
    this.sky.setRain(this.wet);
    this.water.uniforms.uRain.value = this.wet;
    this.rain.update(dt, this.wet, wind, r);
    this.water.update(this.camera, wind);
    const eye = this.followHorizon?.(focus.x, focus.z);
    if (eye) this.night.setEye(eye);
    this.sun.target.position.set(focus.x, 0.5, focus.z);
    this.sun.position.copy(this.sky.sunDir).multiplyScalar(40).add(this.sun.target.position);
    this.spray.update(dt);
    this.gulls.update(dt, focus, wind, this.waves.time);
    if (this.folk) {
      this.folk.mesh.visible = !this.night.group.visible && this.folk.near(this.camera); // la nuit, la plage est déserte ; de loin, on ne la voit pas
      this.folk.update(dt, wind);
    }
    for (const s of this.spectators) s.userData.update?.(this.waves, dt);
    this.moorings?.update(this.waves, dt, this.camera);
    this.fleet?.update(this.camera);
    for (const m of this.seamarks) m.userData.update?.(this.waves, dt);
    r.info.reset();
    this.camera.updateMatrixWorld();
    this.wake.render(r, focus.x, focus.z);
    // Un reflet sur deux images suffit : la matrice de projection reste celle du reflet.
    this.tick = (this.tick || 0) + 1;
    if (this.quality === 'high' || this.tick % 2) this.water.renderReflection(r, this.scene, this.camera, [this.sky.mesh, this.spray.points, this.rain.mesh, ...this.farDetail, ...this.hiddenInMirror]);
    if (this.composer) this.composer.render(dt);
    else r.render(this.scene, this.camera);
  }

  hiddenInMirror = [];
}

/** Embruns : réserve fixe de particules, sans allocation pendant la course. */
class Spray {
  constructor(max = 700) {
    this.max = max;
    this.next = 0;
    this.p = new Float32Array(max * 3);
    this.v = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.info = new Float32Array(max * 2);
    const g = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage);
    this.attr = new THREE.BufferAttribute(this.info, 2).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.pos);
    g.setAttribute('aInfo', this.attr);
    this.material = new THREE.ShaderMaterial({
      name: 'Spray',
      transparent: true, depthWrite: false,
      uniforms: { uGlow: { value: 1 }, uMap: { value: createSprayTexture() }, uScale: { value: 600 } },
      vertexShader: /* glsl */ `
        attribute vec2 aInfo;
        uniform float uScale;
        varying float vA;
        void main() {
          vA = aInfo.x;
          vec4 mv = viewMatrix * vec4(position, 1.0);
          gl_PointSize = min(64.0, aInfo.y * uScale / max(0.3, -mv.z));
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        uniform float uGlow;
        varying float vA;
        void main() {
          float a = texture2D(uMap, gl_PointCoord).a * vA;
          if (a < 0.01) discard;
          gl_FragColor = vec4(vec3(0.97, 0.99, 1.0) * uGlow, a);
          #include <colorspace_fragment>
        }`,
    });
    this.points = new THREE.Points(g, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 7;
  }

  emit(x, y, z, vx, vy, vz, size, life) {
    const i = this.next;
    this.next = (i + 1) % this.max;
    this.p.set([x, y, z], i * 3);
    this.v.set([vx, vy, vz], i * 3);
    this.life[i] = life;
    this.info[i * 2 + 1] = size;
  }

  burst(x, y, z, n, power) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = Math.random() * power;
      this.emit(x, y, z, Math.cos(a) * s, 0.8 + Math.random() * power, Math.sin(a) * s, 0.05 + Math.random() * 0.09, 0.5 + Math.random() * 0.5);
    }
  }

  /** Gerbes d'étrave, proportionnelles à la vitesse et au tangage. */
  bow(s, y, dt, waves, size = 1, wide = 0.36, foils = null) {
    const speed = Math.hypot(s.u, s.v);
    if (speed < 1.1) return;
    if (foils) return this.foils(s, speed, dt, waves, foils);
    const rate = (speed - 1) * 26;
    let n = rate * dt + Math.random();
    const fx = Math.sin(s.heading);
    const fz = -Math.cos(s.heading);
    while (n-- >= 1) {
      const side = Math.random() < 0.62 ? s.windSide : -s.windSide;
      const f = (0.75 + Math.random() * 0.45) * size;
      const px = s.x + fx * f - fz * side * wide;
      const pz = s.z + fz * f + fx * side * wide;
      const out = 0.5 + Math.random() * 0.9;
      const fwd = speed * (0.8 + Math.random() * 0.5);
      this.emit(px, waves.height(px, pz) + 0.06, pz, fx * fwd - fz * side * out, 0.6 + Math.random() * speed * 0.55, fz * fwd + fx * side * out, 0.03 + Math.random() * 0.06, 0.35 + Math.random() * 0.4);
    }
  }

  /** En vol : un panache derrière chaque foil et derrière le safran. */
  foils(s, speed, dt, waves, { foilX, rudderZ }) {
    let n = Math.min(speed * 26, 230) * dt + Math.random();
    const fx = Math.sin(s.heading);
    const fz = -Math.cos(s.heading);
    while (n-- >= 1) {
      const pick = Math.random();
      const side = pick < 0.5 ? -s.windSide * foilX : pick < 0.75 ? s.windSide * foilX : 0;
      const f = side ? 0.2 : -rudderZ;
      const px = s.x + fx * f - fz * side;
      const pz = s.z + fz * f + fx * side;
      const out = (Math.random() - 0.5) * 0.9 + Math.sign(side) * 0.4;
      const fwd = speed * (0.35 + Math.random() * 0.4);
      this.emit(px, waves.height(px, pz) + 0.04, pz, fx * fwd - fz * out, 0.5 + Math.random() * Math.min(speed * 0.24, 2), fz * fwd + fx * out, 0.03 + Math.random() * 0.06, 0.3 + Math.random() * 0.35);
    }
  }

  update(dt) {
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) { this.info[i * 2] = 0; continue; }
      this.life[i] -= dt;
      const k = i * 3;
      this.v[k + 1] -= 7.5 * dt;
      const drag = Math.exp(-1.3 * dt);
      this.v[k] *= drag;
      this.v[k + 2] *= drag;
      this.p[k] += this.v[k] * dt;
      this.p[k + 1] += this.v[k + 1] * dt;
      this.p[k + 2] += this.v[k + 2] * dt;
      this.info[i * 2] = clamp(this.life[i] * 2.4, 0, 0.75);
    }
    this.pos.needsUpdate = true;
    this.attr.needsUpdate = true;
  }
}

function createCoast(def, sky, seed) {
  const rng = makeRng(seed + (def.seed ?? def.windFrom));
  const waves = Array.from({ length: 9 }, (_, i) => ({ f: 2.3 * 1.75 ** i, a: 0.52 ** i, p: rng() * 9, q: rng() * 9 }));
  const ridge = (a, d) => {
    let v = 0;
    for (const w of waves) v += w.a * (1 - Math.abs(Math.sin(a * w.f + w.p + d * w.f * 0.9 + w.q)));
    return v / 1.95;
  };
  const objects = [];
  const material = hazeMaterial(sky);
  const col = new THREE.Color();
  const sand = new THREE.Color('#d8c69c');
  const rock = new THREE.Color('#8f8a7c');
  const scrub = new THREE.Color('#5b7046');
  const pine = new THREE.Color('#33502f');

  // Bandes de relief : [début, fin (rad, relatif au vent), rayon, profondeur, hauteur]
  const chains = [
    [-1.05, 1.5, 1050, 700, 115],
    [-1.9, -0.9, 1750, 900, 190],
    [1.25, 2.35, 1900, 900, 160],
  ];
  const heightAt = [];
  for (const [a0, a1, r0, depth, tall] of chains) {
    const nA = 210;
    const nD = 16;
    const pos = [];
    const colors = [];
    const index = [];
    const shore = (a) => r0 + Math.sin(a * 7 + seed) * 60 + Math.sin(a * 17) * 26;
    const elevation = (a, d) => {
      const ends = smoothstep(a0, a0 + 0.28, a) * (1 - smoothstep(a1 - 0.28, a1, a));
      const rise = smoothstep(0.02, 0.75, d) * 0.85 + smoothstep(0.02, 0.09, d) * 0.07;
      return ends * rise * tall * (0.22 + ridge(a * 1.6, d * 0.8) ** 1.5 * 1.25) - 1.5;
    };
    for (let j = 0; j <= nD; j++) {
      const d = (j / nD) ** 1.35;
      for (let i = 0; i <= nA; i++) {
        const a = lerp(a0, a1, i / nA);
        const w = a + def.windFrom * DEG;
        const r = shore(a) + d * depth;
        const h = elevation(a, d);
        pos.push(Math.sin(w) * r, h, -Math.cos(w) * r);
        const n = ridge(a * 5.1, d * 3);
        col.copy(sand).lerp(rock, smoothstep(1.5, 5, h)).lerp(scrub, smoothstep(5, 16, h) * 0.95).lerp(pine, smoothstep(0.45, 0.75, n) * smoothstep(8, 24, h));
        col.lerp(rock, smoothstep(0.72, 1, h / tall) * 0.65);
        colors.push(col.r, col.g, col.b);
        if (i < nA && j < nD) {
          const k = j * (nA + 1) + i;
          index.push(k, k + 1, k + nA + 1, k + 1, k + nA + 2, k + nA + 1);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    objects.push(new THREE.Mesh(g, material));
    heightAt.push({ a0, a1, depth, shore, elevation });
  }

  // Village du port, pinède et phare.
  const main = heightAt[0];
  const place = (a, d) => {
    const w = a + def.windFrom * DEG;
    const r = main.shore(a) + d * main.depth;
    return [Math.sin(w) * r, main.elevation(a, d), -Math.cos(w) * r, w];
  };
  const b = new Builder();
  const walls = ['#f1ece0', '#e9dfcb', '#f6f4ec', '#e2cfae', '#dcd9cf'];
  const roofs = ['#b65b3c', '#a84f35', '#8d4a38', '#5d6770'];
  const roof = new THREE.CylinderGeometry(0.01, 0.72, 0.5, 4, 1).rotateY(Math.PI / 4);
  const box = new THREE.BoxGeometry(1, 1, 1);
  for (let i = 0; i < 95; i++) {
    const a = 0.1 + (rng() + rng() - 1) * 0.3;
    const [x, y, z, w] = place(a, 0.035 + rng() ** 1.6 * 0.17);
    const s = 9 + rng() * 9;
    const h = 7 + rng() * 8;
    const rot = [0, -w + (rng() - 0.5) * 0.6, 0];
    b.add(box, walls[(rng() * walls.length) | 0], { pos: [x, y + h / 2 - 2, z], rot, scale: [s, h + 4, s * 0.8] });
    b.add(roof, roofs[(rng() * roofs.length) | 0], { pos: [x, y + h + 2, z], rot, scale: [s * 1.08, 8, s * 0.88] });
  }
  {
    const [x, y, z, w] = place(0.13, 0.07);
    b.add(box, '#efe9dc', { pos: [x, y + 14, z], rot: [0, -w, 0], scale: [9, 34, 9] });
    b.add(roof, '#5d6770', { pos: [x, y + 38, z], rot: [0, -w, 0], scale: [9.4, 28, 9.4] });
  }
  // Phare et jetée.
  {
    const w = -0.42 + def.windFrom * DEG;
    const r = main.shore(-0.42) - 130;
    const c = [Math.sin(w) * r, 0, -Math.cos(w) * r];
    b.add(new THREE.DodecahedronGeometry(1, 1), '#8f8a7c', { pos: [c[0], 0, c[2]], scale: [46, 11, 30] });
    b.add(new THREE.DodecahedronGeometry(1, 1), '#837e70', { pos: [c[0] + 24, 0, c[2] + 12], scale: [26, 7, 20] });
    for (let i = 0; i < 5; i++) b.add(new THREE.CylinderGeometry(5.4 - i * 0.45 - 0.45, 5.4 - i * 0.45, 8, 18), i % 2 ? '#d0382b' : '#f6f4ec', { pos: [c[0], 13 + i * 8, c[2]] });
    b.add(new THREE.CylinderGeometry(4.4, 4.4, 1, 18), '#2a333c', { pos: [c[0], 49.5, c[2]] });
    b.add(new THREE.CylinderGeometry(2.4, 2.4, 5, 14), '#fbe7a8', { pos: [c[0], 52, c[2]] });
    b.add(new THREE.ConeGeometry(3.4, 3.6, 16), '#d0382b', { pos: [c[0], 56.2, c[2]] });
    b.add(box, '#f6f4ec', { pos: [c[0] + 14, 11.5, c[2] + 4], scale: [13, 7, 9] });
    b.add(roof, '#a84f35', { pos: [c[0] + 14, 17, c[2] + 4], scale: [14, 7, 10] });
  }
  const village = new THREE.Mesh(b.build(), hazeMaterial(sky, { flatShading: true }));
  objects.push(village);

  const trees = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), hazeMaterial(sky, { flatShading: true, vertexColors: false }), 900);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < trees.count; i++) {
    const a = lerp(main.a0 + 0.2, main.a1 - 0.2, rng());
    const [x, y, z] = place(a, 0.05 + rng() * 0.3);
    const s = 3.2 + rng() * 4.6;
    dummy.position.set(x, y + s * 0.55, z);
    dummy.scale.set(s, s * (0.75 + rng() * 0.6), s);
    dummy.rotation.y = rng() * 6;
    dummy.updateMatrix();
    trees.setMatrixAt(i, dummy.matrix);
    trees.setColorAt(i, col.set('#2f4d2c').offsetHSL((rng() - 0.5) * 0.04, 0, (rng() - 0.5) * 0.07));
  }
  trees.frustumCulled = false;
  objects.push(trees);
  return objects;
}

function createSpectators(def, sky) {
  const up = def.windFrom * DEG;
  const at = (r, u) => [Math.cos(up) * r + Math.sin(up) * (u - 85), Math.sin(up) * r - Math.cos(up) * (u - 85)];
  const material = hazeMaterial(sky, { roughness: 0.6, side: THREE.DoubleSide });
  // La toile laisse passer un peu de jour : à contre-jour, elle ne vire pas au gris.
  const canvas = hazeMaterial(sky, { roughness: 0.8, side: THREE.DoubleSide, emissive: '#fff6e4', emissiveIntensity: 0.24 });
  const make = ({ hull: geometry, sails, length }, [x, z], heading, drift = null) => {
    const m = new THREE.Mesh(geometry, material);
    if (sails) {
      const s = new THREE.Mesh(sails, canvas);
      s.castShadow = true;
      m.add(s);
    }
    m.rotation.order = 'YXZ';
    m.castShadow = true;
    let time = heading * 10;
    const mooring = { x0: x, x, z, r: drift?.r ?? 0 };
    m.userData.mooring = mooring;
    m.position.set(x, 0, z);
    m.rotation.y = -heading;
    geometry.computeBoundingBox();
    m.userData.length = length;
    m.userData.update = (waves, dt) => {
      time += dt;
      m.position.x = mooring.x;
      if (drift) {
        const a = time * drift.speed;
        m.position.x = mooring.x + Math.cos(a) * drift.r;
        m.position.z = z + Math.sin(a) * drift.r;
        m.rotation.y = -(a + Math.PI);
      }
      m.position.y = waves.height(m.position.x, m.position.z) * 0.6;
      m.rotation.x = Math.sin(time * 0.9) * 0.025;
      m.rotation.z = Math.sin(time * 0.7) * 0.035 + (drift ? 0.12 : 0);
    };
    return m;
  };
  const list = [make(committeeBoat(), at(def.start.half + 7, def.start.y), up)];
  const [coach, a, b, c] = def.fleet || [[120, 60], [-190, 150, 60], [175, 210, 45], [-330, 330, 120]];
  list.push(make(def.place ? coachBoat() : committeeBoat(), at(...coach), up + 1.2));
  list.push(make(cruiser('#f6f7f4', '#f3f2ea'), at(...a), 0, { r: a[2], speed: 0.021 }));
  list.push(make(cruiser('#22405f', '#efe6d2'), at(...b), 0, { r: b[2], speed: 0.026 }));
  list.push(make(cruiser('#8f2d25', '#f3f2ea'), at(...c), 0, { r: c[2], speed: 0.012 }));
  return list;
}
