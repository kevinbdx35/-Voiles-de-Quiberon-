// Vie de la plage : promeneurs, élèves près des bateaux et pavillons de l'école, dans le repère du terrain.
import * as THREE from 'three';
import { Builder } from './geometry.js';
import { hazeMaterial } from './haze.js';
import { elevation, rockyAt } from './places/kerbourgnec.js';
import { approach, dampAngle, headingOf, makeRng } from './util.js';

const WALKERS = 7;
const PUPILS = 10;
const CREW = 9; // stagiaires de Beg Rohu
const TOTAL = WALKERS + PUPILS + CREW + 1; // le dernier : l'homme à la veste bleue et au sac à dos jaune
const ENDS = [-150, 170]; // bout nord et bout sud de la promenade

/** Personnage de 1,75 m tourné vers −z. `aPart` : jambe ou bras (signe = côté) ; `aTint` : 1 tissu teint par personne, 2 sac à dos, 3 veste. */
function personGeometry() {
  const parts = [];
  const part = (build, limb = 0, tint = 0) => {
    const b = new Builder();
    build(b);
    const g = b.build();
    const n = g.attributes.position.count;
    g.setAttribute('aPart', new THREE.Float32BufferAttribute(new Array(n).fill(limb), 1));
    g.setAttribute('aTint', new THREE.Float32BufferAttribute(new Array(n).fill(tint), 1));
    parts.push(g);
  };
  part((b) => b.capsule([0, 0.98, 0], [0, 1.36, 0], 0.165, '#ffffff'), 0, 1);
  part((b) => { b.add(new THREE.SphereGeometry(0.115, 9, 7), '#d9a583', { pos: [0, 1.64, 0], scale: [0.92, 1.12, 1] }); b.add(new THREE.SphereGeometry(0.122, 9, 6), '#4a3527', { pos: [0, 1.69, 0.025] }); });
  for (const s of [-1, 1]) {
    part((b) => { b.rod([s * 0.09, 0.05, 0], [s * 0.09, 0.92, 0], 0.062, '#2b3947', 0.08, 7); b.add(new THREE.BoxGeometry(0.09, 0.07, 0.23), '#3a3330', { pos: [s * 0.09, 0.035, -0.04] }); }, s);
    part((b) => b.rod([s * 0.23, 0.86, -0.02], [s * 0.19, 1.4, 0], 0.04, '#ffffff', 0.052, 6), s * 2, 1);
  }
  // Veste aux hanches et sac à dos, montrés seulement sur qui les porte.
  part((b) => { b.rod([0, 0.86, 0], [0, 1.12, 0], 0.205, '#ffffff', 0.188, 10); b.capsule([0, 1.02, 0], [0, 1.36, 0], 0.19, '#ffffff'); b.rod([0, 1.44, 0], [0, 1.55, 0.01], 0.13, '#ffffff', 0.1, 8); }, 0, 3);
  part((b) => {
    const box = new THREE.BoxGeometry(1, 1, 1);
    b.capsule([0, 1.06, 0.27], [0, 1.36, 0.25], 0.15, '#f7c51e');
    b.add(box, '#f7c51e', { pos: [0, 1.2, 0.27], scale: [0.33, 0.46, 0.2] });
    b.add(box, '#dba40f', { pos: [0, 1.08, 0.4], scale: [0.25, 0.2, 0.07] });
    for (const s of [-1, 1]) b.add(box, '#dba40f', { pos: [s * 0.11, 1.27, -0.18], rot: [-0.08, 0, 0], scale: [0.05, 0.4, 0.04] });
    for (const s of [-1, 1]) b.add(box, '#dba40f', { pos: [s * 0.11, 1.49, 0.02], scale: [0.05, 0.04, 0.4] });
  }, 0, 2);
  const names = ['position', 'normal', 'color', 'aPart', 'aTint'];
  const g = new THREE.BufferGeometry();
  for (const name of names) {
    const size = parts[0].attributes[name].itemSize;
    const all = parts.flatMap((p) => Array.from(p.attributes[name].array));
    g.setAttribute(name, new THREE.Float32BufferAttribute(all, size));
  }
  parts.forEach((p) => p.dispose());
  return g;
}

function chain(material, key, edit) {
  const base = material.onBeforeCompile;
  material.onBeforeCompile = (sh) => { base(sh); edit(sh); };
  material.customProgramCacheKey = () => key;
  return material;
}

function people(sky, n) {
  const g = personGeometry();
  const gait = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2).setUsage(THREE.DynamicDrawUsage); // phase du pas, ampleur
  const shirt = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
  g.setAttribute('aGait', gait);
  g.setAttribute('aShirt', shirt);
  g.setAttribute('aCoat', new THREE.InstancedBufferAttribute(new Float32Array(n).fill(1, n - 1), 1));
  const m = chain(hazeMaterial(sky, { roughness: 0.9 }), 'person', (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aPart;\nattribute float aTint;\nattribute vec2 aGait;\nattribute vec3 aShirt;\nattribute float aCoat;')
      .replace('#include <color_vertex>', '#include <color_vertex>\nvColor.rgb = mix(vColor.rgb, aShirt, mod(aTint, 2.0));')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        if (aTint > 1.5 && aCoat < 0.5) transformed = vec3(0.0, 1.2, 0.0);
        if (aPart != 0.0) {
          float hip = abs(aPart) > 1.5 ? 1.38 : 0.92;
          float swing = sin(aGait.x) * sign(aPart) * aGait.y * (abs(aPart) > 1.5 ? -0.4 : 0.48);
          float reach = hip - transformed.y;
          transformed.z -= sin(swing) * reach;
          transformed.y += (1.0 - cos(swing)) * reach;
        }`);
  });
  const mesh = new THREE.InstancedMesh(g, m, n);
  mesh.frustumCulled = false;
  return { mesh, gait, shirt };
}

/** Guidon de la SRSP, redessiné d'après celui du club : hermine sur bleu clair, clés de saint Pierre sur bleu foncé. */
function guidon() {
  const c = document.createElement('canvas');
  [c.width, c.height] = [879, 594];
  const g = c.getContext('2d');
  g.scale(3, 3);
  g.translate(-5, -4);
  g.fillStyle = '#3291bd';
  g.fillRect(0, 0, 310, 100);
  g.fillStyle = '#1c439c';
  g.fillRect(0, 100, 310, 110);
  // Moucheture d'hermine.
  g.fillStyle = '#0b0d10';
  for (const [x, y] of [[65.3, 41], [53.3, 51.2], [77.6, 51.2]]) { g.beginPath(); g.arc(x, y, 4.6, 0, 7); g.fill(); }
  g.fill(new Path2D('M63 43 L67.6 43 L67.2 49.4 L76 47.8 L76 54.6 L67.4 52.8 Q68 62 75.6 84.6 Q75.8 87.6 69 87.6 L67.4 92.4 Q66 94.2 64.6 92.4 L63.2 87.6 Q56.4 87.4 57 84.6 Q63 64 63.4 52.8 L54.6 54.6 L54.6 47.8 L63.4 49.4 Z'));
  // Clés croisées, pannetons en haut.
  g.fillStyle = g.strokeStyle = '#ffffff';
  for (const s of [-1, 1]) {
    g.save();
    g.translate(65, 132.5);
    g.scale(s, 1);
    g.rotate(Math.PI / 4);
    g.fillRect(-3.8, -28.5, 7.6, 46);
    g.fillRect(-3.8, -28.5, 11, 4.6);
    g.fillRect(-3.8, -20.5, 14, 11);
    g.lineWidth = 6.2;
    g.beginPath();
    g.roundRect(-7.2, 17.5, 14.4, 15, 5);
    g.stroke();
    g.restore();
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

/** Triangle de tissu, pointe au vent arrière, à l'image du guidon. */
function pennantGeometry(long, tall) {
  const g = new THREE.PlaneGeometry(long, tall, 18, 6).translate(long / 2, 0, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    p.setY(i, p.getY(i) * (1 - p.getX(i) / long));
    g.attributes.uv.setY(i, 0.5 + p.getY(i) / tall);
  }
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(p.count * 3).fill(1), 3));
  return g;
}

/** Pavillon à trois bandes, du mât vers le large. */
function stripedGeometry(stripes) {
  const g = new THREE.PlaneGeometry(1.65, 1.1, 15, 4).translate(0.825, 0, 0).toNonIndexed();
  const p = g.attributes.position;
  const colors = [];
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i += 3) {
    const x = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3;
    c.set(stripes[Math.min(2, Math.floor((x / 1.65) * 3))]);
    for (let k = 0; k < 3; k++) colors.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return g;
}

/** Tissu qui flotte. Sans bandes de couleur, c'est le guidon du club. */
function flag(sky, stripes) {
  const long = stripes ? 1.65 : 2.7;
  const g = stripes ? stripedGeometry(stripes) : pennantGeometry(long, 1.82);
  const blow = { value: 0.5 };
  const m = chain(hazeMaterial(sky, { side: THREE.DoubleSide, ...(stripes ? {} : { map: guidon() }) }), 'flag', (sh) => {
    sh.uniforms.uLong = { value: long };
    sh.uniforms.uBlow = blow;
    sh.uniforms.uTime = sky.uniforms.uTime;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform float uBlow;\nuniform float uLong;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float along = transformed.x / uLong;
        transformed.z += along * (0.16 * sin(transformed.x * 4.2 - uTime * (5.0 + 7.0 * uBlow) + position.y * 0.8) + 0.05 * sin(transformed.x * 9.0 - uTime * 13.0));
        // Par petit temps, le tissu retombe le long du mât.
        float droop = 1.0 - smoothstep(0.0, 0.45, uBlow);
        transformed.y -= along * along * (0.12 + 1.1 * droop);
        transformed.x *= 1.0 - 0.5 * droop * along;`);
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  mesh.userData.blow = blow;
  return mesh;
}

export class BeachLife {
  /** @param poles [{x, y, z, stripes}] sommets des mâts de pavillon */
  constructor(sky, poles) {
    const rng = makeRng(5);
    this.rng = rng;
    this.group = new THREE.Group();
    const { mesh, gait, shirt } = people(sky, TOTAL);
    this.mesh = mesh;
    this.mesh.frustumCulled = true;
    this.mesh.boundingSphere = new THREE.Sphere();
    this.reach = new THREE.Box3();
    this.spot = new THREE.Vector3();
    this.gait = gait;
    this.group.add(mesh);
    this.flags = poles.map(({ x, y, z, stripes }) => {
      const f = flag(sky, stripes);
      f.position.set(x, y, z);
      this.group.add(f);
      return f;
    });
    this.dummy = new THREE.Object3D();
    this.dummy.rotation.order = 'YXZ';
    const c = new THREE.Color();
    const jackets = ['#ee6a24', '#f5b81c', '#d3352b', '#1c5fa8'];
    const clothes = ['#3b5d7a', '#e9e6dc', '#a44a3f', '#55705c', '#c9b48a', '#27303a', '#7f93a5'];
    this.folk = Array.from({ length: WALKERS + PUPILS }, (_, i) => {
      const pupil = i >= WALKERS;
      c.set(pupil ? jackets[i % 4] : clothes[i % clothes.length]);
      shirt.setXYZ(i, c.r, c.g, c.b);
      const p = { pupil, lane: rng() * 7, x: 0, z: pupil ? 0 : ENDS[0] + rng() * (ENDS[1] - ENDS[0]), way: rng() < 0.5 ? -1 : 1, pace: pupil ? 0.9 : 0.95 + rng() * 0.5, size: pupil ? 0.76 + rng() * 0.1 : 0.94 + rng() * 0.1, heading: rng() * 6.28, wait: rng() * 9, phase: rng() * 6, go: 0 };
      // Un couple marche côte à côte.
      if (i === 1) Object.assign(p, { z: this.first.z + 0.2, way: this.first.way, pace: this.first.pace, lane: this.first.lane + 0.75, wait: this.first.wait });
      if (i === 0) this.first = p;
      return p;
    });
    for (let i = 0; i < CREW; i++) {
      c.set(['#1d2b3a', '#c8352b', '#e8ebea', '#2f86b8'][i % 4]);
      shirt.setXYZ(WALKERS + PUPILS + i, c.r, c.g, c.b);
      // Près des bateaux, ou sur la plage devant l'esplanade.
      const zone = i < 6 ? [552, 451, 46, 6] : [566, 411, 24, 6];
      this.folk.push({ pupil: true, zone, x: 0, z: 0, pace: 1.1, size: 0.96 + rng() * 0.1, heading: rng() * 6.28, wait: rng() * 9, phase: rng() * 6, go: 0 });
    }
    // Il flâne au bord de l'eau devant l'école et s'arrête souvent pour regarder les bateaux.
    c.set('#1f55b5');
    shirt.setXYZ(TOTAL - 1, c.r, c.g, c.b);
    this.stroller = { pupil: true, coat: true, x: 0, z: 0, pace: 0.85, size: 1.03, heading: Math.PI / 2, wait: 6, phase: 0, go: 0 };
    this.folk.push(this.stroller);
    this.setTide(0, 0);
  }

  /** @param up recul des bateaux de l'école sur la plage (m) */
  setTide(level, up) {
    // Le chemin suit la limite du sable sec, quelques pas au-dessus de l'eau.
    this.path = [];
    for (let z = ENDS[0] - 10; z <= ENDS[1] + 10; z += 5) {
      let x = 130;
      while (x > 8 && (elevation(x, z) < level + 0.55 || rockyAt(x, z) > 0.05)) x -= 1; // les rochers se contournent par le sable
      this.path.push(x);
    }
    this.yard = { x: 53 - up, z: -7 };
    for (const p of this.folk) if (p.pupil) { this.wander(p); [p.x, p.z] = [p.tx, p.tz]; }
  }

  shore(z) {
    const k = Math.max(0, Math.min(this.path.length - 1.001, (z - ENDS[0] + 10) / 5));
    const i = Math.floor(k);
    return this.path[i] + (this.path[i + 1] - this.path[i]) * (k - i);
  }

  /** Le promeneur s'arrête face à la mer, le temps que la caméra passe. */
  pause(seconds) {
    const p = this.stroller;
    [p.tx, p.tz, p.wait] = [p.x, p.z, seconds];
  }

  wander(p) {
    if (p.zone) {
      p.tx = p.zone[0] + this.rng() * p.zone[2];
      p.tz = p.zone[1] + this.rng() * p.zone[3];
      p.wait = 4 + this.rng() * 14;
      return;
    }
    p.tx = this.yard.x + (p.coat ? 6.5 + this.rng() * 2.5 : this.rng() * 8);
    p.tz = this.yard.z + this.rng() * 11;
    p.wait = 3 + this.rng() * 12;
  }

  /** Vrai tant qu'un personnage est à moins de 1,5 km de la caméra : au-delà, il fait moins d'un pixel et n'est plus dessiné. */
  near(camera) {
    const { center, radius } = this.mesh.boundingSphere;
    return radius < 0 || this.mesh.localToWorld(this.spot.copy(center)).distanceTo(camera.position) < 1500 + radius;
  }

  update(dt, wind) {
    const { dummy: o } = this;
    const box = this.reach.makeEmpty();
    this.folk.forEach((p, i) => {
      let dx = 0;
      let dz = 0;
      if (p.pupil) {
        [dx, dz] = [p.tx - p.x, p.tz - p.z];
        if (Math.hypot(dx, dz) < 0.3) { dx = dz = 0; if (p.coat) p.heading = dampAngle(p.heading, Math.PI / 2, 2, dt); if ((p.wait -= dt) < 0) this.wander(p); }
      } else {
        if (p.z < ENDS[0]) p.way = 1;
        if (p.z > ENDS[1]) p.way = -1;
        dz = p.way * 3;
        dx = this.shore(p.z + dz) - p.lane - p.x;
        if (!p.set) { p.x = this.shore(p.z) - p.lane; p.set = true; dx = 0; }
      }
      const d = Math.hypot(dx, dz);
      p.go = approach(p.go, d > 0 ? 1 : 0, 2.5 * dt);
      if (d > 0) {
        p.heading = dampAngle(p.heading, headingOf(dx, dz), 4, dt);
        p.x += (dx / d) * p.pace * dt;
        p.z += (dz / d) * p.pace * dt;
      }
      p.phase += dt * p.pace * 4.4 / p.size;
      o.position.set(p.x, elevation(p.x, p.z) + 0.02 + Math.abs(Math.cos(p.phase)) * 0.025 * p.go, p.z);
      o.rotation.y = -p.heading;
      o.scale.setScalar(p.size);
      o.updateMatrix();
      this.mesh.setMatrixAt(i, o.matrix);
      this.gait.setXY(i, p.phase, p.go);
      box.expandByPoint(o.position);
    });
    // Sphère qui englobe tous les personnages, refaite à chaque image : hors champ, ils ne sont pas dessinés.
    box.getBoundingSphere(this.mesh.boundingSphere).radius += 3;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.gait.needsUpdate = true;
    for (const f of this.flags) {
      f.rotation.y = -(wind.dir + Math.PI) + Math.PI / 2;
      f.userData.blow.value = wind.strength;
    }
  }
}
