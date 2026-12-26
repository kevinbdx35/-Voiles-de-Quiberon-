// Port d'Orange : môle de granit, quai, cale et bateaux au mouillage, à 800 m au nord de l'école.
// Tracés et mobilier © contributeurs OpenStreetMap ; allure d'après des photos de Wikimedia Commons, hauteurs estimées.
import * as THREE from 'three';
import { Builder, loft } from '../geometry.js';
import { hazeMaterial } from '../haze.js';
import { makeRng } from '../util.js';
import { MOLE, QUAY, elevation, moleAt } from './kerbourgnec.js';
import { MOORED, tender } from './boats.js';
import { car, placer } from './surroundings.js';

const DECK = MOLE.top;
const STONES = ['#8f8676', '#857c6c', '#999080'];
const LAMPS = [[88, -819, DECK], [21, -697, 4.4], [11, -711, 4.1], [-18, -726, 4.1], [-70, -742, 4.1], [-118, -755, 4.1]];

/** Lampadaires du port, au format des autres lumières de la côte. */
export const PORT_LIGHTS = [
  ...LAMPS.map(([x, z, y]) => [x, y + 4.6, z, 11, 1]),
  [-62, 5.6, -741, 9, 0.9], [-104, 5.6, -750, 9, 0.9], // terrasses des cafés
];

/** Maisons du front de port, à étages. */
export const isPort = (x, z) => Math.hypot(x + 35, z + 725) < 105;
/** Le grand immeuble gris du quai. */
export const isBlock = (x, z) => x === -42 && z === -727;

const box = new THREE.BoxGeometry(1, 1, 1);

function mole(b, granite) {
  const { a, b: end, half } = MOLE;
  const L = Math.hypot(end[0] - a[0], end[1] - a[1]);
  // Repère du môle : x vers le bout, z vers le large (l'est).
  const put = placer(b, a[0], 0, a[1], Math.atan2(end[1] - a[1], end[0] - a[0]));
  const stone = placer(granite, a[0], 0, a[1], Math.atan2(end[1] - a[1], end[0] - a[0]));
  const n = 26;
  const step = L / n;
  for (let i = 0; i < n; i++) {
    const x = (i + 0.5) * step;
    // Assises de granit, décalées d'un rang à l'autre.
    for (let r = 0; r < 5; r++) {
      const w = r % 2 && i === n - 1 ? step / 2 : step; // demi-bloc au bout, pour finir d'aplomb
      stone(box, STONES[(i * 5 + r * 2 + ((i * r) % 2)) % 3], [r % 2 ? x + w / 2 : x, DECK - 0.75 - r * 1.5, 0], [w + 0.02, 1.52, half * 2 - (r % 2) * 0.06]);
    }
    stone(box, STONES[(i * 7 + 1) % 3], [x, DECK + 0.5, half - 0.35], [step + 0.02, 1.2, 0.7]); // parapet côté large
  }
  put(box, '#b3ab9b', [L / 2, DECK + 1.13, half - 0.35], [L + 0.1, 0.14, 0.9]);
  put(box, '#aaa395', [L / 2, DECK + 0.02, -0.35], [L, 0.06, half * 2 - 0.8]); // dalle de béton
  put(box, '#4d4b36', [L / 2, -2.3, 0], [L + 0.16, 3.6, half * 2 + 0.16]); // laisse d'algues
  put(box, STONES[1], [L - 0.3, DECK + 0.5, 0], [0.7, 1.2, half * 2]);
  // Arches côté port.
  const arch = new THREE.CircleGeometry(1, 14, 0, Math.PI).rotateY(Math.PI);
  for (let i = 0; i < 6; i++) {
    const x = 36 + i * 9.5;
    put(arch, '#2b2a25', [x, -0.4, -half - 0.1], [3.3, 2.6, 1]);
    put(box, '#2b2a25', [x, -1.6, -half - 0.05], [6.6, 2.4, 0.1]);
  }
  // Escalier, échelles et annexes rangées contre le parapet.
  for (let k = 0; k < 10; k++) put(box, '#9d9484', [104 + k * 0.55, DECK - 0.4 - k * 0.42, -half - 0.5], [0.6, 0.42, 1.2]);
  for (const x of [28, 98, 121]) for (const s of [-0.25, 0.25]) put(box, '#6a6f72', [x + s, 1, -half - 0.12], [0.07, 5.4, 0.07]);
  const paints = ['#2468a2', '#e8a92a', '#d9552f', '#e9ebe8', '#c8352b', '#38a08f', '#f0c93a'];
  for (let i = 0; i < 15; i++) moored(b, tender(paints[(i * 3) % 7], 2.5 + (i % 3) * 0.3), a, end, 44 + i * 4.3, 1.3 + (i % 2) * 0.12, (i % 5) * 0.05);
}

/** Pose une annexe dans le repère du môle, étrave vers le bout. */
function moored(b, geometry, a, end, x, z, twist) {
  const turn = Math.atan2(end[1] - a[1], end[0] - a[0]);
  const m = new THREE.Matrix4().makeRotationY(-turn).setPosition(a[0], DECK, a[1]);
  b.merge(geometry, m.multiply(new THREE.Matrix4().makeRotationY(-Math.PI / 2 + twist).setPosition(x, 0.06, z)));
}

/** Quai d'Orange : perré de pierre incliné, chaussée et trottoir. */
function quay(b, ground) {
  const rows = [[], []];
  QUAY.forEach(([x, z], i) => {
    const p = QUAY[Math.max(0, i - 1)];
    const q = QUAY[Math.min(QUAY.length - 1, i + 1)];
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const [nx, nz] = [-(q[1] - p[1]) / len, (q[0] - p[0]) / len]; // vers la mer
    const at = (o, y) => [x - nx * o, y, z - nz * o];
    rows[0].push([at(-4, Math.min(ground(x + nx * 4, z + nz * 4), 0) - 1), at(0, 4.15)]);
    rows[1].push([at(0, 4.15), at(1.6, 4.15), at(1.7, 4.05), at(8, 4.05), at(10, 3.2)]);
  });
  b.add(loft(rows[0]), '#8d8778');
  b.add(loft(rows[1].map((r) => r.slice(0, 3))), '#b9b3a5');
  b.add(loft(rows[1].map((r) => r.slice(2))), '#77787a');
  // Cale de mise à l'eau.
  const slip = [];
  for (let k = 0; k <= 9; k++) {
    const [x, z] = [-55.5 + k * 0.85, -741 - k * 3.4];
    const y = Math.max(ground(x, z), 4.1 - k * 0.62) + 0.12;
    slip.push([[x - 3.2, y - 2, z - 0.6], [x - 3.2, y, z - 0.6], [x + 3.2, y, z + 0.6], [x + 3.2, y - 2, z + 0.6]]);
  }
  b.add(loft(slip), '#a9a496');
}

function details(b, ground) {
  for (const [x, z, y] of LAMPS) {
    b.rod([x, y, z], [x, y + 4.5, z], 0.07, '#3c4850', 0.05, 5);
    b.add(box, '#3c4850', { pos: [x, y + 4.6, z], scale: [0.4, 0.45, 0.4] });
  }
  // Notre-Dame des Flots, sur son socle de granit.
  b.add(box, '#9a9182', { pos: [15, 4.6, -710], scale: [1.3, 2.6, 1.3] });
  b.add(new THREE.CylinderGeometry(0.2, 0.42, 1.7, 8), '#eceae2', { pos: [15, 6.7, -710] });
  b.add(new THREE.SphereGeometry(0.2, 8, 6), '#eceae2', { pos: [15, 7.7, -710] });
  for (const [x, z, a] of [[19, -707, 0.3], [22.5, -705.5, 0.3], [24, -702.5, 1.5]]) {
    b.add(box, '#a8a093', { pos: [x, ground(x, z) + 0.45, z], rot: [0, -a, 0], scale: [1.8, 0.14, 0.5] });
    b.add(box, '#a8a093', { pos: [x, ground(x, z) + 0.2, z], rot: [0, -a, 0], scale: [1.2, 0.5, 0.35] });
  }
  // Terrasses des cafés, face au port.
  for (const [x, z] of [[-66, -738.6], [-104, -747.6]]) {
    const put = placer(b, x, 4, z, 0.2);
    put(box, '#a8322b', [0, 2.7, -0.9], [8, 0.1, 2.2], [0.22, 0, 0]);
    for (const s of [-3, 0, 3]) {
      put(new THREE.CylinderGeometry(0.45, 0.45, 0.06, 8), '#e9ebe8', [s, 0.8, -1.2]);
      put(box, '#3c4850', [s, 0.45, -1.2], [0.08, 0.7, 0.08]);
      for (const o of [-0.8, 0.8]) put(box, '#c98f3a', [s + o, 0.45, -1.2], [0.42, 0.5, 0.42]);
    }
  }
  const flat = () => 4;
  for (const [x, z, color] of [[-30, -729.5, '#e9eae8'], [-85, -745, '#35577d'], [-122, -755, '#8c9298'], [-6, -720.5, '#8e2f2a']]) car(b, flat, x, z, 0.28, color);
}

export function portOrange(b, granite, ground) {
  mole(b, granite);
  quay(b, ground);
  details(b, ground);
}

/** Bateaux sur corps-mort : ils flottent, évitent au vent, et se posent sur la vase quand la mer descend. */
export class Moorings {
  constructor(sky, [cx, cz], windFrom) {
    const rng = makeRng(1893);
    this.level = 0;
    this.time = 0;
    this.center = { x: -40 - cx, z: -840 - cz };
    this.boats = [];
    // Les types sont mélangés dans le port, toujours de la même façon.
    const kinds = MOORED.flatMap((kind, i) => Array.from({ length: kind.count }, (_, k) => ({ i, k, o: (k + 0.5) / kind.count + i * 0.013 }))).sort((p, q) => p.o - q.o);
    const models = MOORED.map((kind) => kind.build());
    for (let k = 0; k < 6000 && this.boats.length < kinds.length; k++) {
      const [x, z] = [-150 + rng() * 205, -960 + rng() * 195];
      // Le bout du môle reste dégagé pour la balade.
      if (moleAt(x, z).d < 13 || elevation(x, z) > -0.5 || (x > 20 && z < -835)) continue;
      if (this.boats.some((p) => Math.hypot(p.wx - x, p.wz - z) < 15)) continue;
      this.boats.push({ wx: x, wz: z, x: x - cx, z: z - cz, floor: elevation(x, z), swing: (rng() - 0.5) * 0.4, heading: 0, list: rng() < 0.5 ? -1 : 1, phase: rng() * 6 });
    }
    const material = hazeMaterial(sky, { roughness: 0.6, side: THREE.DoubleSide });
    // Par type : une coque peinte, propre à chaque bateau, et son accastillage.
    this.meshes = [];
    models.forEach((model, i) => {
      model.meshes = [model.tint, model.b, model.buoy].filter(Boolean).map((g) => new THREE.InstancedMesh(g.build(), material, MOORED[i].count));
      this.meshes.push(...model.meshes);
    });
    const c = new THREE.Color();
    this.boats.forEach((p, n) => {
      const { i, k } = kinds[n];
      const { meshes, length, keel, tint } = models[i];
      Object.assign(p, { meshes: meshes.slice(0, -1), buoy: meshes.at(-1), k, length, keel });
      const { paints } = MOORED[i];
      if (tint) meshes[0].setColorAt(k, c.set(paints[k % paints.length]));
    });
    this.o = new THREE.Object3D();
    this.face(windFrom);
    // Marge pour l'évitage et la marée.
    this.meshes.forEach((m) => { m.computeBoundingSphere(); m.boundingSphere.radius += 10; });
  }

  /** Tous évitent face au vent, à peu de chose près. */
  face(windFrom) {
    for (const p of this.boats) p.heading = (windFrom * Math.PI) / 180 + p.swing;
    this.place(null);
  }

  place(waves) {
    const { o } = this;
    this.boats.forEach((p) => {
      const bottom = p.floor - this.level + p.keel;
      const afloat = waves ? waves.height(p.x, p.z) * 0.6 : 0;
      const dry = bottom > afloat;
      o.position.set(p.x, dry ? bottom : afloat, p.z);
      o.rotation.set(dry ? 0 : Math.sin(this.time * 1.1 + p.phase) * 0.03, -p.heading - (dry ? 0 : Math.sin(this.time * 0.16 + p.phase) * 0.12), dry ? p.list * 0.13 : Math.sin(this.time * 0.8 + p.phase) * 0.05, 'YXZ');
      o.updateMatrix();
      for (const m of p.meshes) m.setMatrixAt(p.k, o.matrix);
      if (dry) {
        // Bateau échoué : la bouée est sur le sable, ou flotte encore juste à côté.
        o.position.y = Math.max(bottom - p.keel + 0.2, afloat);
        o.rotation.set(0, -p.heading, 0);
        o.updateMatrix();
      }
      p.buoy.setMatrixAt(p.k, o.matrix);
    });
    for (const m of this.meshes) m.instanceMatrix.needsUpdate = true;
  }

  setTide(level) {
    this.level = level;
    this.place(null);
  }

  /** De loin, la houle ne se voit pas : les bateaux ne sont animés qu'à l'approche. */
  update(waves, dt, camera) {
    this.time += dt;
    if (Math.hypot(camera.position.x - this.center.x, camera.position.z - this.center.z) < 420) this.place(waves);
  }
}
