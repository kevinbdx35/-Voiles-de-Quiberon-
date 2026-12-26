// Sillages : dessinés vus du dessus dans une texture qui suit la caméra, puis lus par le
// shader de l'eau. L'écume épouse donc exactement les vagues, sans géométrie flottante.
import * as THREE from 'three';

const POINTS = 64;

const smooth = (v, a, b) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Signature de chaque bateau. width : demi-largeur à la poupe (m) ; spread : ouverture (m/s) ; life : durée (s) ;
 * spacing : pas du ruban (m) ; arms et core : écume des bras du V et du centre ; stern : vagues d'arrière ;
 * plane : vitesses de début et de plein planing (m/s) ; foil : demi-largeur de la trace de chaque foil (m) ; bow : écume poussée par l'étrave ;
 * foam : écume autour de la coque (1 par défaut).
 */
export const WAKES = {
  optimist: { width: 0.5, spread: 0.46, life: 6, spacing: 0.5, arms: 1.1, core: 0.6, stern: 0, bow: 1.35 },
  fusion: { width: 0.56, spread: 0.34, life: 9, spacing: 0.7, arms: 0.9, core: 0.85, stern: 0, plane: [2.7, 3.7], bow: 1 },
  topaz: { width: 0.27, spread: 0.05, life: 9, spacing: 0.9, arms: 0.3, core: 1, stern: 0, bow: 0.7 },
  j80: { width: 0.95, spread: 0.36, life: 15, spacing: 1.1, arms: 1, core: 0.7, stern: 1, bow: 0.9 },
  // Pagaie : presque pas d'écume, une ride qui s'ouvre et s'efface.
  paddle: { width: 0.2, spread: 0.3, life: 5, spacing: 0.4, arms: 0.55, core: 0.3, stern: 0, bow: 0.45, foam: 0.45 },
  kayak: { width: 0.18, spread: 0.34, life: 6, spacing: 0.45, arms: 0.65, core: 0.3, stern: 0, bow: 0.6, foam: 0.5 },
  birdyfish: { width: 0.75, spread: 0.3, life: 8, spacing: 1.3, arms: 0.9, core: 0.8, stern: 0, bow: 0.9, plane: [2.6, 3.4], foil: 0.16 },
};

export class WakeMap {
  constructor(size = 1024, range = 150) {
    this.range = range;
    this.target = new THREE.WebGLRenderTarget(size, size, {
      depthBuffer: false, generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
    });
    this.center = new THREE.Vector2();
    this.scene = new THREE.Scene();
    this.camera = new THREE.Camera();
    this.uniforms = { uCenter: { value: this.center }, uHalf: { value: range / 2 } };
    this.trailMaterial = new THREE.ShaderMaterial({
      name: 'WakeTrail',
      uniforms: this.uniforms,
      transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation,
      blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      vertexShader: /* glsl */ `
        attribute vec3 aInfo; // âge 0..1, côté -1..1, force
        attribute vec3 aStyle; // bras, centre, planing
        attribute vec3 aWave; // distance en longueurs d'onde, force des vagues d'arrière
        uniform vec2 uCenter;
        uniform float uHalf;
        varying vec3 vInfo;
        varying vec3 vStyle;
        varying vec3 vWave;
        void main() {
          vInfo = aInfo;
          vStyle = aStyle;
          vWave = aWave;
          gl_Position = vec4((position.xz - uCenter) / uHalf, 0.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vInfo;
        varying vec3 vStyle;
        varying vec3 vWave;
        void main() {
          float side = abs(vInfo.y);
          float fade = pow(1.0 - vInfo.x, 1.6);
          float arms = smoothstep(0.55, 0.84, side) * (1.0 - smoothstep(0.86, 1.0, side));
          float core = 1.0 - smoothstep(0.0, 0.42, side);
          float middle = core * (0.95 - vInfo.x * 0.5);
          // Planing : une bande plate, à peine blanchie, entre deux liserés nets.
          float strip = (1.0 - smoothstep(0.66, 0.74, side)) * 0.5 + smoothstep(0.6, 0.7, side) * (1.0 - smoothstep(0.76, 0.86, side)) * 0.85;
          middle = mix(middle * vStyle.y, strip, vStyle.z);
          // Vagues d'arrière : crêtes en travers, légèrement cintrées, qui s'amortissent.
          float crest = pow(0.5 + 0.5 * cos(6.2832 * (vWave.x - 0.32 - side * side * 0.5)), 3.0);
          float stern = crest * (1.0 - smoothstep(0.35, 0.8, side) * 0.8) * 0.86 * exp(-vWave.x * 0.1) * vWave.y;
          float foam = max(arms * 0.95 * vStyle.x + middle, stern) * fade * vInfo.z;
          float slick = (1.0 - smoothstep(0.6, 1.0, side)) * fade * min(vInfo.z * 1.6, 1.0);
          gl_FragColor = vec4(foam, slick, 0.0, 1.0);
        }`,
    });
    // Écume et ombre de contact autour des coques et des bouées.
    this.contactMaterial = new THREE.ShaderMaterial({
      name: 'WakeContact',
      uniforms: this.uniforms,
      transparent: true, depthTest: false, depthWrite: false,
      blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation,
      blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      vertexShader: /* glsl */ `
        attribute vec4 aPose;   // x, z, cos, sin
        attribute vec4 aShape;  // demi-largeur, demi-longueur, écume, avance de l'écume
        uniform vec2 uCenter;
        uniform float uHalf;
        varying vec2 vP;
        varying vec2 vFoam;
        void main() {
          vP = position.xy;
          vFoam = aShape.zw;
          vec2 l = position.xy * aShape.xy;
          vec2 w = aPose.xy + vec2(l.x * aPose.z + l.y * aPose.w, l.x * aPose.w - l.y * aPose.z);
          gl_Position = vec4((w - uCenter) / uHalf, 0.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vP;
        varying vec2 vFoam;
        void main() {
          float d = length(vP);
          float ring = smoothstep(0.34, 0.55, d) * (1.0 - smoothstep(0.58, 1.0, d));
          float front = 0.45 + 0.75 * smoothstep(-0.3, 0.8, vP.y) * vFoam.y;
          float shade = 1.0 - smoothstep(0.35, 0.95, d);
          gl_FragColor = vec4(ring * vFoam.x * front, 0.0, shade, 1.0);
        }`,
    });
    this.trails = [];
    this.buildContacts(24);
  }

  buildContacts(max) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.pose = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.shape = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aPose', this.pose);
    g.setAttribute('aShape', this.shape);
    this.contacts = new THREE.Mesh(g, this.contactMaterial);
    this.contacts.frustumCulled = false;
    this.maxContacts = max;
    this.scene.add(this.contacts);
  }

  /** Un sillage a deux rubans : le second ne sert qu'aux catamarans et aux foils. */
  addTrail() {
    const lanes = [0, 1].map(() => {
      const g = new THREE.BufferGeometry();
      const attribute = () => new THREE.BufferAttribute(new Float32Array(POINTS * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage);
      const lane = { pos: attribute(), info: attribute(), style: attribute(), wave: attribute() };
      const index = [];
      for (let i = 0; i < POINTS - 1; i++) {
        const a = i * 2;
        index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
      g.setAttribute('position', lane.pos);
      g.setAttribute('aInfo', lane.info);
      g.setAttribute('aStyle', lane.style);
      g.setAttribute('aWave', lane.wave);
      g.setIndex(index);
      lane.mesh = new THREE.Mesh(g, this.trailMaterial);
      lane.mesh.frustumCulled = false;
      this.scene.add(lane.mesh);
      return lane;
    });
    const trail = { lanes, points: [], look: null };
    this.trails.push(trail);
    return trail;
  }

  clear() {
    for (const t of this.trails) for (const { mesh } of t.lanes) {
      this.scene.remove(mesh);
      mesh.geometry.dispose();
    }
    this.trails = [];
  }

  /** @param s état physique, @param dt durée de l'image, @param model modèle du bateau : `wake`, `half`, `hullX` */
  updateTrail(trail, s, dt, model) {
    const look = model.wake;
    const pts = trail.points;
    if (trail.look !== look) { pts.length = 0; trail.look = look; }
    const speed = Math.hypot(s.u, s.v);
    const sh = Math.sin(s.heading);
    const ch = Math.cos(s.heading);
    const x = s.x - sh * 0.95 * model.half;
    const z = s.z + ch * 0.95 * model.half;
    for (const p of pts) p.age += dt;
    while (pts.length && pts[pts.length - 1].age > look.life) pts.pop();
    const strength = Math.min(1, Math.max(0, (speed - 0.35) / 1.7));
    const flat = look.plane ? smooth(speed, ...look.plane) : 0;
    // La coque haute d'un catamaran cesse de marquer l'eau quand elle se lève.
    const flying = model.hullX ? smooth(Math.abs(s.heel), 0.1, 0.24) * -Math.sign(s.heel) : 0;
    const last = pts[1] || pts[0];
    const make = () => ({ x, z, nx: ch, nz: sh, age: 0, strength, flat, flying, speed, up: model.foilX ? s.flight : 0 });
    if (!pts.length) pts.push(make(), make());
    else if (Math.hypot(last.x - x, last.z - z) > 12) { pts.length = 0; } // téléportation
    else {
      Object.assign(pts[0], make());
      if (Math.hypot(last.x - x, last.z - z) > look.spacing) pts.unshift(make());
      if (pts.length > POINTS) pts.length = POINTS;
    }
    // Vagues d'arrière : elles suivent le bateau, à la longueur d'onde de sa vitesse.
    const length = Math.max(1.2, (2 * Math.PI * speed * speed) / 9.81);
    trail.lanes.forEach((lane, n) => {
      const side = model.hullX || model.foilX ? n * 2 - 1 : 0;
      const unused = !pts.length || (n && !model.hullX && !model.foilX);
      lane.mesh.visible = !unused;
      if (unused) return;
      let run = 0;
      for (let i = 0; i < POINTS; i++) {
        const p = pts[Math.min(i, pts.length - 1)];
        if (i && i < pts.length) run += Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z);
        // En vol, la trace unique de la coque se sépare en deux filets, un par foil.
        const reach = model.hullX ?? (model.foilX ?? 0) * p.up;
        const w = (look.foil ? look.width + (look.foil - look.width) * p.up : look.width) * (1 + p.flat * 0.25) + p.age * look.spread * (1 - p.flat * 0.6) * (1 - 0.8 * p.up) * (0.5 + p.strength * 0.6);
        const cx = p.x + p.nx * side * reach;
        const cz = p.z + p.nz * side * reach;
        const lifted = model.hullX && Math.sign(p.flying) === side ? 1 - Math.abs(p.flying) : 1;
        const force = i >= pts.length ? 0 : p.strength * lifted;
        // S'efface aussi en bout de ruban : pas de coupure nette à grande vitesse.
        const a = Math.min(1, Math.max(p.age / look.life, (i / (POINTS - 1)) ** 2));
        const k = i * 6;
        lane.pos.array.set([cx - p.nx * w, 0, cz - p.nz * w, cx + p.nx * w, 0, cz + p.nz * w], k);
        lane.info.array.set([a, -1, force, a, 1, force], k);
        const arms = look.arms * (1 - p.flat * 0.75);
        lane.style.array.set([arms, look.core, p.flat, arms, look.core, p.flat], k);
        const stern = look.stern * Math.min(1, p.speed / 2.6);
        lane.wave.array.set([run / length, stern, 0, run / length, stern, 0], k);
      }
      for (const key of ['pos', 'info', 'style', 'wave']) lane[key].needsUpdate = true;
    });
  }

  /** @param items [{x, z, heading, w, l, foam, front}] */
  setContacts(items) {
    const n = Math.min(items.length, this.maxContacts);
    for (let i = 0; i < n; i++) {
      const c = items[i];
      this.pose.setXYZW(i, c.x, c.z, Math.cos(c.heading), Math.sin(c.heading));
      this.shape.setXYZW(i, c.w, c.l, c.foam, c.front);
    }
    this.pose.needsUpdate = true;
    this.shape.needsUpdate = true;
    this.contacts.geometry.instanceCount = n;
  }

  render(renderer, x, z) {
    const texel = this.range / this.target.width;
    this.center.set(Math.round(x / texel) * texel, Math.round(z / texel) * texel);
    const prev = renderer.getRenderTarget();
    const color = renderer.getClearColor(new THREE.Color());
    const alpha = renderer.getClearAlpha();
    renderer.setRenderTarget(this.target);
    renderer.setClearColor(0x000000, 1);
    renderer.clear();
    const shadow = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    renderer.render(this.scene, this.camera);
    renderer.shadowMap.autoUpdate = shadow;
    renderer.setRenderTarget(prev);
    renderer.setClearColor(color, alpha);
  }
}
