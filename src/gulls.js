// Goélands argentés : ils planent autour du bateau, et quelques-uns se posent sur les rochers. Un seul appel de rendu.
import * as THREE from 'three';
import { Builder } from './geometry.js';
import { hazeMaterial } from './haze.js';
import { approach, makeRng } from './util.js';

const FLYING = 8;
const PERCHED = 6;
const FAR = 170; // au-delà, un oiseau en vol revient plus près (m)
const SCARE = 14; // distance à laquelle un oiseau posé s'envole (m)
const SPEED = 8.5;

/** Oiseau tourné vers −z, envergure 1,40 m. `aSpan` : distance à l'épaule, pour battre des ailes. */
function gullGeometry() {
  const b = new Builder();
  const [WHITE, GREY, BLACK] = ['#f4f5f2', '#a3adb4', '#1d2125'];
  b.add(new THREE.SphereGeometry(0.1, 9, 7), WHITE, { scale: [0.85, 0.85, 2.4] });
  b.add(new THREE.SphereGeometry(0.062, 8, 6), WHITE, { pos: [0, 0.045, -0.25] });
  b.add(new THREE.ConeGeometry(0.016, 0.075, 5).rotateX(-Math.PI / 2), '#e9b429', { pos: [0, 0.035, -0.335] });
  const tail = new THREE.BufferGeometry();
  tail.setAttribute('position', new THREE.Float32BufferAttribute([-0.03, 0.01, 0.2, 0.09, 0, 0.36, 0.03, 0.01, 0.2, -0.03, 0.01, 0.2, -0.09, 0, 0.36, 0.09, 0, 0.36], 3));
  tail.computeVertexNormals();
  b.add(tail, WHITE);
  // Aile : bras gris, main effilée, bout noir. [envergure, bord d'attaque, bord de fuite]
  const wing = [[0.05, -0.12, 0.1], [0.3, -0.17, 0.05], [0.52, -0.1, 0.07], [0.7, 0.05, 0.1]];
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
    const [[x1, a1, z1], [x2, a2, z2]] = [wing[i], wing[i + 1]];
    const g = new THREE.BufferGeometry();
    const p = [[s * x1, 0.03, a1], [s * x2, 0.03, a2], [s * x2, 0.03, z2], [s * x1, 0.03, z1]];
    g.setAttribute('position', new THREE.Float32BufferAttribute((s > 0 ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]).flatMap((k) => p[k]), 3));
    g.computeVertexNormals();
    b.add(g, i === 2 ? BLACK : GREY);
  }
  for (const s of [-1, 1]) b.rod([s * 0.035, -0.19, 0.03], [s * 0.035, -0.06, 0.03], 0.008, '#d99a86', 0.008, 5);
  const g = b.build();
  const pos = g.attributes.position;
  g.setAttribute('aSpan', new THREE.Float32BufferAttribute(Array.from({ length: pos.count }, (_, i) => (pos.getY(i) < -0.12 ? -1 : Math.abs(pos.getY(i) - 0.03) < 1e-4 && Math.abs(pos.getX(i)) > 0.045 ? Math.abs(pos.getX(i)) - 0.049 : 0)), 1));
  return g;
}

export class Gulls {
  constructor(sky) {
    const g = gullGeometry();
    const n = FLYING + PERCHED;
    this.flap = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2).setUsage(THREE.DynamicDrawUsage); // angle des ailes, repli
    g.setAttribute('aFlap', this.flap);
    const m = hazeMaterial(sky, { side: THREE.DoubleSide, roughness: 0.8, emissive: '#aab4b8', emissiveIntensity: 0.22 });
    const base = m.onBeforeCompile;
    m.onBeforeCompile = (sh) => {
      base(sh);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aSpan;\nattribute vec2 aFlap;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          if (aSpan < 0.0) transformed.y = mix(-0.05, transformed.y, aFlap.y); // pattes rentrées en vol
          if (aSpan > 0.0) {
            // Le bout de l'aile suit avec retard ; posé, l'aile se replie le long du corps.
            float bend = aFlap.x * (1.0 - 0.35 * smoothstep(0.25, 0.65, aSpan));
            float side = sign(transformed.x);
            vec3 spread = vec3(side * (0.05 + cos(bend) * aSpan), transformed.y + sin(bend) * aSpan, transformed.z);
            vec3 folded = vec3(side * (0.092 - aSpan * 0.06), 0.045 - transformed.z * 0.42 - aSpan * 0.03, transformed.z * 0.6 + aSpan * 0.42 - 0.02);
            transformed = mix(spread, folded, aFlap.y);
          }`);
    };
    m.customProgramCacheKey = () => 'gull';
    this.mesh = new THREE.InstancedMesh(g, m, n);
    this.mesh.frustumCulled = false;
    this.dummy = new THREE.Object3D();
    this.dummy.rotation.order = 'YXZ';
    this.rng = makeRng(61);
    this.birds = Array.from({ length: n }, () => ({ x: 0, y: 0, z: 0, heading: 0, bank: 0, wing: 0, phase: this.rng() * 9, rest: 0, on: false, perch: null }));
    this.tide = 0;
    this.fresh = true;
  }

  /** @param perches sommets de rochers [{x, y, z}], hauteurs par rapport à la mi-marée */
  setPerches(perches) {
    this.perches = perches;
    this.fresh = true;
  }

  launch(b, focus, near, far) {
    const a = this.rng() * Math.PI * 2;
    const d = near + (far - near) * this.rng();
    Object.assign(b, { x: focus.x + Math.sin(a) * d, z: focus.z - Math.cos(a) * d, y: 6 + this.rng() * 16, heading: a + Math.PI + (this.rng() - 0.5) * 1.4, on: true, perch: null });
    this.steer(b);
  }

  steer(b) {
    b.turn = (this.rng() < 0.5 ? -1 : 1) * (0.12 + this.rng() * 0.3); // rad/s
    b.goal = 5 + this.rng() ** 2 * 22;
    b.next = 5 + this.rng() * 9;
    b.beat = 0;
  }

  /** Répartit les oiseaux : les posés sur les rochers émergés les plus proches, assez loin du bateau pour rester. */
  settle(focus) {
    this.fresh = false;
    const near = this.perches.map((p) => ({ p, d: Math.hypot(p.x - focus.x, p.z - focus.z) })).filter(({ p, d }) => d > SCARE + 6 && p.y - this.tide > 0.35).sort((a, b) => a.d - b.d);
    const used = [];
    this.birds.forEach((b, i) => {
      if (i < FLYING) return this.launch(b, focus, 20, 100);
      const spot = near.find(({ p }) => used.every((q) => Math.hypot(p.x - q.x, p.z - q.z) > 1));
      b.on = !!spot;
      if (!spot) return;
      used.push(spot.p);
      near.splice(near.indexOf(spot), 1);
      Object.assign(b, { perch: spot.p, x: spot.p.x, z: spot.p.z, y: spot.p.y - this.tide, bank: 0, wing: 0, rest: 1 });
    });
  }

  /** @param focus bateau du joueur, @param wind : posés, ils font face au vent ; en vol, il les emporte un peu */
  update(dt, focus, wind, time) {
    if (!this.mesh.visible) return;
    if (this.fresh) this.settle(focus);
    const windDir = wind.baseDir;
    const push = 0.6 + wind.strength * 2; // dérive (m/s)
    const [dx, dz] = [-Math.sin(windDir) * push, Math.cos(windDir) * push];
    this.birds.forEach((b, i) => {
      const o = this.dummy;
      const away = Math.hypot(b.x - focus.x, b.z - focus.z);
      if (b.perch) {
        b.y = b.perch.y - this.tide;
        b.heading = windDir + Math.sin(time * 0.17 + b.phase * 5) * 0.35;
        if (away < SCARE || b.y < 0.2) { this.steer(b); b.perch = null; b.goal = 12; b.beat = 3.5; b.next = 5; }
      } else if (b.on) {
        if (away > FAR) this.launch(b, focus, FAR * 0.85, FAR * 0.95);
        b.next -= dt;
        if (b.next < 0) { this.steer(b); if (this.rng() < 0.45) b.beat = 1 + this.rng() * 2; }
        b.beat = Math.max(0, b.beat - dt);
        b.rest = approach(b.rest, 0, 4 * dt);
        b.heading += b.turn * dt;
        const climb = Math.max(-0.7, Math.min(1.6, (b.goal - b.y) * 0.3));
        if (climb > 0.5) b.beat = Math.max(b.beat, 0.3); // il ne monte qu'en battant des ailes
        b.y += climb * dt;
        b.x += (Math.sin(b.heading) * SPEED + dx) * dt;
        b.z += (-Math.cos(b.heading) * SPEED + dz) * dt;
        b.bank += (b.turn * 1.5 - b.bank) * (1 - Math.exp(-2 * dt));
        // Plané ailes légèrement relevées, ou battements lents et amples.
        b.power = approach(b.power ?? 0, b.beat > 0 ? 1 : 0, 3 * dt);
        b.wing = 0.12 + Math.sin(time * 15 + b.phase) * 0.55 * b.power + Math.sin(time * 1.7 + b.phase) * 0.03;
      }
      o.position.set(b.x, b.y + (b.perch ? 0.18 : 0), b.z);
      o.rotation.set(0, -b.heading, -b.bank);
      o.scale.setScalar(b.on ? 1 : 0);
      o.updateMatrix();
      this.mesh.setMatrixAt(i, o.matrix);
      this.flap.setXY(i, b.wing, b.rest);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
    this.flap.needsUpdate = true;
  }
}
