// Vie de la plage : promeneurs, élèves près des bateaux et pavillons de l'école, dans le repère du terrain.
import * as THREE from 'three';
import { Builder } from './geometry.js';
import { hazeMaterial } from './haze.js';
import { elevation } from './places/kerbourgnec.js';
import { approach, dampAngle, headingOf, makeRng } from './util.js';

const WALKERS = 7;
const PUPILS = 10;
const ENDS = [-150, 170]; // bout nord et bout sud de la promenade

/** Personnage de 1,75 m tourné vers −z. `aPart` : jambe ou bras (signe = côté) ; `aTint` : tissu teint par personne. */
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
  const m = chain(hazeMaterial(sky, { roughness: 0.9 }), 'person', (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aPart;\nattribute float aTint;\nattribute vec2 aGait;\nattribute vec3 aShirt;')
      .replace('#include <color_vertex>', '#include <color_vertex>\nvColor.rgb = mix(vColor.rgb, aShirt, aTint);')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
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

/** Pavillon à trois bandes, du mât vers le large. */
function flag(sky, stripes) {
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
  const blow = { value: 0.5 };
  const m = chain(hazeMaterial(sky, { side: THREE.DoubleSide }), 'flag', (sh) => {
    sh.uniforms.uBlow = blow;
    sh.uniforms.uTime = sky.uniforms.uTime;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform float uBlow;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float along = transformed.x / 1.65;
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
    const { mesh, gait, shirt } = people(sky, WALKERS + PUPILS);
    this.mesh = mesh;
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
    this.setTide(0, 0);
  }

  /** @param up recul des bateaux de l'école sur la plage (m) */
  setTide(level, up) {
    // Le chemin suit la limite du sable sec, quelques pas au-dessus de l'eau.
    this.path = [];
    for (let z = ENDS[0] - 10; z <= ENDS[1] + 10; z += 5) {
      let x = 130;
      while (x > 8 && elevation(x, z) < level + 0.55) x -= 1;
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

  wander(p) {
    p.tx = this.yard.x + this.rng() * 8;
    p.tz = this.yard.z + this.rng() * 11;
    p.wait = 3 + this.rng() * 12;
  }

  update(dt, wind) {
    const { dummy: o } = this;
    this.folk.forEach((p, i) => {
      let dx = 0;
      let dz = 0;
      if (p.pupil) {
        [dx, dz] = [p.tx - p.x, p.tz - p.z];
        if (Math.hypot(dx, dz) < 0.3) { dx = dz = 0; if ((p.wait -= dt) < 0) this.wander(p); }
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
    });
    this.mesh.instanceMatrix.needsUpdate = true;
    this.gait.needsUpdate = true;
    for (const f of this.flags) {
      f.rotation.y = -(wind.dir + Math.PI) + Math.PI / 2;
      f.userData.blow.value = wind.strength;
    }
  }
}
