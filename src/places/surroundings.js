// Abords des deux écoles de voile : rues, parkings, sentier côtier, mobilier, haies, bois et bateaux à terre.
// Tracés et mobilier © contributeurs OpenStreetMap ; voitures, bateaux et végétation basse sont interprétés.
import * as THREE from 'three';
import { Builder, loft } from '../geometry.js';
import { catamaran, dinghy, keelboat, rib, slim } from './boats.js';
import { hazeMaterial } from '../haze.js';
import { makeRng } from '../util.js';
import { coast } from './kerbourgnec.js';
import { BOX, COAST, SANDY } from './kerbourgnec.data.js';

const TAR = '#6f7072';
const LANE = '#7b7b79';
const GRAVEL = '#c3b596';
const DIRT = '#b09c78';
const PAINT = '#dcdcd4';

// [largeur, couleur, x, z, x, z...]
const WAYS = [
  // Kerbourgnec
  [5.5, TAR, 38, 258, 36, 182, 28, 108, 26, 97, 25, 86, 23, 80, 17, 69, 5, 54, -13, 31, -18, 24, -27, 19, -32, 15, -54, -10, -56, -14, -70, -46, -74, -75, -77, -93, -80, -110, -86, -130, -90, -141, -98, -154, -96, -168, -92, -204, -84, -282, -83, -308, -84, -335],
  [5, TAR, 38, 258, 38, 266, 16, 389],
  [5, LANE, -98, -154, -107, -156, -171, -164, -290, -196, -319, -201],
  [5, LANE, 5, 54, -16, 63, -27, 69, -47, 75, -84, 74, -104, 79, -115, 87, -127, 108, -140, 145, -146, 188, -147, 202],
  [4, LANE, -54, -10, 3, -36],
  [4, LANE, -89, -140, 18, -144],
  [4, LANE, -86, -130, -57, -105, -42, -103, -29, -100],
  [4, LANE, -27, 69, -36, 49, -47, 32, -40, 25, -32, 15],
  [5, TAR, 210, 371, 195, 361, 112, 305, 69, 274, 40, 258],
  [4, LANE, -86, -3, -105, 3, -133, 13, -160, 22, -208, 42],
  [1.9, GRAVEL, 29, 79, 18, 40, 14, 31, 13, 24],
  [1.9, GRAVEL, 9, -16, 7, -38, 3, -36],
  [1.6, DIRT, -56, -14, -74, -7, -86, -3],
  [1.6, DIRT, -38, 74, -50, 68, -59, 59, -79, 56, -112, 55, -126, 57],
  [23, TAR, -68, 1, -40, 35], // parking de la plage
  [38, '#5d7f6c', -153, 43, -94, 29], // tennis
  // Port d'Orange
  [4.5, LANE, -34, -644, -25, -650, -16, -655, -14, -659, -23, -691, -26, -716, -23, -722],
  [4.5, LANE, -23, -691, 9, -695, 25, -695, 27, -688, 28, -676],
  [4.5, LANE, -160, -738, -135, -735, -104, -730, -58, -725, -39, -721, -26, -716],
  [4.5, LANE, 25, -695, 28, -706],
  // Beg Rohu
  [5, LANE, 282, 616, 377, 571, 469, 528, 493, 519, 560, 512],
  [4, LANE, 483, 523, 485, 503, 491, 431, 485, 406, 474, 393, 419, 387.5, 393, 402, 387, 423, 383, 482, 377, 571],
  [4, LANE, 491, 431, 520, 433, 528, 446],
  [26, TAR, 345, 592, 429, 557],
  [31, '#8a4b3a', 306.5, 447.5, 304.8, 478], // courts de tennis
  [16, '#7a7d80', 344.6, 482.5, 372.8, 485.5], // basket
];

const LINES = [
  [0.12, 304, 449, 302.4, 477], [0.12, 299.8, 448, 297.9, 477.6], [0.12, 313.4, 449, 311.8, 478], [0.12, 293, 448, 291.4, 477],
  [0.12, 358.7, 476.5, 357.6, 491.5], [0.12, -139, 30, -132, 57], [0.12, -121, 26, -114, 53], [0.12, -104, 22, -97, 49],
];

/** Bande posée sur le relief, subdivisée pour en épouser les bosses. */
function ribbon(b, ground, width, color, points, lift = 0.1) {
  const line = [];
  for (let i = 0; i < points.length - 2; i += 2) {
    const [x, z, u, v] = points.slice(i, i + 4);
    const n = Math.max(1, Math.ceil(Math.hypot(u - x, v - z) / 2.5));
    for (let k = i ? 1 : 0; k <= n; k++) line.push([x + ((u - x) * k) / n, z + ((v - z) * k) / n]);
  }
  const cols = Math.max(2, Math.ceil(width / 2.5) + 1);
  const rows = line.map(([x, z], i) => {
    const p = line[Math.max(0, i - 1)];
    const q = line[Math.min(line.length - 1, i + 1)];
    const d = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    const [nx, nz] = [-(q[1] - p[1]) / d, (q[0] - p[0]) / d];
    return Array.from({ length: cols }, (_, c) => {
      const s = (c / (cols - 1) - 0.5) * width;
      return [x + nx * s, ground(x + nx * s, z + nz * s) + lift, z + nz * s];
    });
  });
  b.add(loft(rows), color);
}

export function roads(sky, ground) {
  const b = new Builder();
  WAYS.forEach(([w, color, ...p], i) => ribbon(b, ground, w, color, p, 0.08 + (i % 4) * 0.012));
  for (const [w, ...p] of LINES) ribbon(b, ground, w, PAINT, p, 0.16);
  // Places peintes, de part et d'autre du parking de la plage.
  const [dx, dz] = [28 / 44, 34 / 44];
  for (let s = 2; s < 43; s += 2.7) for (const side of [-1, 1]) {
    const at = (o) => [-68 + dx * s - dz * side * o, 1 + dz * s + dx * side * o];
    ribbon(b, ground, 0.12, PAINT, [...at(6.4), ...at(11)], 0.16);
  }
  const m = new THREE.Mesh(b.build(), hazeMaterial(sky, { side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  m.receiveShadow = false;
  return m;
}

const box = new THREE.BoxGeometry(1, 1, 1);
const PAINTS = ['#e9eae8', '#2f3a45', '#8c9298', '#b5bbbf', '#35577d', '#8e2f2a', '#d8d2c4', '#4c5b52'];

/** Assemble des pièces dans le repère d'un objet posé au sol, l'avant vers +x. */
export function placer(b, x, y, z, turn) {
  const base = new THREE.Matrix4().makeRotationY(-turn).setPosition(x, y, z);
  return (geometry, color, pos, scale = [1, 1, 1], rot = [0, 0, 0]) => b.add(geometry, color, {
    matrix: base.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), new THREE.Vector3(...scale))),
  });
}

const wheel = new THREE.CylinderGeometry(0.32, 0.32, 0.2, 10).rotateX(Math.PI / 2);
const cabin = loft([[[-1.75, 0, -0.78], [-1.2, 0.58, -0.64], [0.35, 0.58, -0.64], [1.05, 0, -0.78]], [[-1.75, 0, 0.78], [-1.2, 0.58, 0.64], [0.35, 0.58, 0.64], [1.05, 0, 0.78]]]);

export function car(b, ground, x, z, turn, color) {
  const put = placer(b, x, ground(x, z) + 0.1, z, turn);
  put(box, color, [0, 0.58, 0], [4.1, 0.55, 1.72]);
  put(cabin, '#222c34', [0, 0.85, 0]);
  put(box, '#222c34', [-0.3, 1.1, 0], [1.9, 0.5, 1.36]);
  put(box, color, [-0.42, 1.44, 0], [1.55, 0.06, 1.3]);
  for (const s of [-1, 1]) for (const p of [-1.25, 1.3]) put(wheel, '#1c1e20', [p, 0.32, s * 0.8]);
}

/** Pose un bateau fini, étrave dans la direction `turn`. */
function moor(b, geometry, x, y, z, turn) {
  b.merge(geometry, new THREE.Matrix4().makeRotationY(-turn - Math.PI / 2).setPosition(x, y, z));
}

/** Petit mobilier et bateaux du front de mer de Kerbourgnec, puis de l'esplanade de Beg Rohu. */
export function furniture(b, ground) {
  const rng = makeRng(211);
  const paint = () => PAINTS[(rng() * PAINTS.length) | 0];
  // Parking de la plage : quelques places libres.
  const [dx, dz] = [28 / 44, 34 / 44];
  const turn = Math.atan2(dx, -dz);
  for (let s = 3.35; s < 42; s += 2.7) for (const side of [-1, 1]) {
    if (rng() < 0.42) continue;
    car(b, ground, -68 + dx * s - dz * side * 8.7, 1 + dz * s + dx * side * 8.7, turn + (rng() < 0.5 ? Math.PI : 0), paint());
  }
  for (const [x, z, a] of [[-68, -34, 1.25], [31, 116, 1.5], [34, 152, 1.5], [-88, -118, 1.2]]) car(b, ground, x + 2, z, a, paint());
  for (let i = 0; i < 13; i++) {
    const p = i / 13;
    if (rng() < 0.7) car(b, ground, 349 + 80 * p - 3.4, 590 - 33 * p - 8, -1.96, paint());
    if (rng() < 0.6) car(b, ground, 349 + 80 * p + 3.4, 590 - 33 * p + 8, 1.18, paint());
  }
  // Bancs de pierre du sentier, tables de pique-nique, toilettes et bacs de tri.
  const sit = (x, z, a, stone) => {
    const put = placer(b, x, ground(x, z), z, a);
    const color = stone ? '#a8a093' : '#8a6a48';
    put(box, color, [0, 0.45, 0], [0.5, 0.12, 1.8]);
    for (const s of [-0.65, 0.65]) put(box, color, [0, 0.2, s], [0.4, 0.5, 0.2]);
  };
  sit(18.8, 50, 0.3, true);
  sit(17.6, 43, 0.3, true);
  sit(-100, 50, 0.3);
  for (const [x, z] of [[-50, 56], [-49, 50]]) {
    const put = placer(b, x, ground(x, z), z, 0.4);
    put(box, '#8a6a48', [0, 0.74, 0], [0.8, 0.07, 1.9]);
    for (const s of [-0.75, 0.75]) put(box, '#7d5f40', [s, 0.44, 0], [0.28, 0.06, 1.9]);
    for (const s of [-0.6, 0.6]) put(box, '#7d5f40', [0, 0.38, s], [1.3, 0.1, 0.1]);
  }
  {
    const put = placer(b, -29, ground(-29, 43), 43, 0.85);
    put(box, '#ece9e0', [0, 1.1, 0], [5, 3, 3]);
    put(box, '#525b64', [0, 2.7, 0], [5.6, 0.22, 3.6]);
    for (const s of [-1.2, 1.2]) put(box, '#2468a2', [s, 1.1, 1.52], [0.95, 2.1, 0.06]);
  }
  ['#d9b42a', '#2f7a4a', '#2d5f94', '#2f7a4a', '#d9b42a'].forEach((c, i) => {
    const [x, z] = [-43 - i * 1.25, 46 - i * 1.5];
    const put = placer(b, x, ground(x, z), z, 0.85);
    put(box, '#7d8387', [0, 0.65, 0], [1.2, 1.5, 1.2]);
    put(box, c, [0, 1.48, 0], [1.28, 0.2, 1.28]);
  });
  // Arrêt de bus.
  for (const [x, z] of [[-29.5, 23.5], [-21, 14]]) {
    const y = ground(x, z);
    b.rod([x, y, z], [x, y + 2.7, z], 0.05, '#6d767d', 0.05, 5);
    b.add(box, '#2468a2', { pos: [x, y + 2.5, z], rot: [0, 0.8, 0], scale: [0.5, 0.5, 0.06] });
  }
  // Muret de pierre du bord de route, au sud de la plage.
  for (const [x, z, u, v] of [[29, 87, 35, 127], [35, 127, 37, 143], [33, 85, 48, 111], [48, 111, 63, 138], [63, 138, 82, 175]]) stoneWall(b, ground, x, z, u, v, 1.1);
  // École de Kerbourgnec : râtelier de planches et de kayaks, semi-rigide et remorques.
  {
    const put = placer(b, 4.5, ground(4.5, -20.5), -20.5, 0.15);
    for (const p of [-1.6, 1.6]) for (const s of [-0.5, 0.5]) put(box, '#8a6a48', [p, 0.95, s], [0.1, 1.9, 0.1]);
    ['#f2b81f', '#d9482f', '#2b7fb0', '#eceeea', '#38a08f', '#e8772c'].forEach((c, i) => {
      put(box, '#8a6a48', [i % 2 ? 1.6 : -1.6, 0.5 + (i >> 1) * 0.6, 0], [0.08, 0.08, 1.2]);
      const s = i % 2 ? 0.34 : -0.34;
      moor(b, slim(c), 4.5 - Math.sin(0.15) * s, ground(4.5, -20.5) + 0.55 + (i >> 1) * 0.6, -20.5 + Math.cos(0.15) * s, 0.15);
    });
  }
  const onSand = (geometry, x, z, turn) => moor(b, geometry, x, ground(x, z) + 0.02, z, turn);
  onSand(rib('#c7452f', true), 13, 8.5, 0.05);
  onSand(dinghy('#eceeea', 4.6, 0, '#5d7f9c'), 8, -27.5, 0.2);
  onSand(dinghy('#2b7fb0', 4.6, 6.4, null), 10, -31, 0.15);

  // Beg Rohu : parc à bateaux rangé, semi-rigides de l'équipe et matériel du quai.
  const colors = ['#eef0ed', '#eef0ed', '#c33a2c', '#eef0ed', '#24507f', '#eef0ed', '#e2b32a'];
  const covers = ['#8fa0ab', '#2d4f7c', '#c9ccc7', '#2d4f7c', '#5b666e'];
  for (let i = 0; i < 12; i++) onSand(catamaran(colors[i % 7], 5.1, { mast: 8.9 }), 549 + i * 3.7, 445.6 + i * 0.12, 1.64);
  for (let i = 0; i < 9; i++) onSand(dinghy(colors[(i + 2) % 7], 4.4 + (i % 3) * 0.3, 6.8, covers[i % 5]), 511 + i * 3.1, 456 - i * 0.6, 1.5 + (i % 4) * 0.03);
  for (let i = 0; i < 4; i++) onSand(keelboat(colors[i], i % 2 ? 11.4 : 0), 634 + i * 1.2, 484 + i * 4.6, 0.1);
  for (let i = 0; i < 3; i++) onSand(rib('#3b4248', true), 623 + i * 4, 449 - i * 3.5, 1.4);
  for (let i = 0; i < 6; i++) { const [x, z] = [570 + i * 4.4, 419 + i * 1.1]; moor(b, rib('#2c3237', false), x, ground(x, z) + 0.2, z, -1.2 + rng() * 0.2); }
  // Rangée de dériveurs légers sur le quai.
  for (let i = 0; i < 8; i++) moor(b, dinghy(colors[i % 7], 4, i % 3 ? 5.8 : 0, i % 3 === 1 ? null : covers[(i + 1) % 5]), 654 - i * 1.9, 4.42, 393 - i * 0.7, 1.95);
  moor(b, rib('#3b4248', true), 641, 4.42, 374, 1.6);
}

function stoneWall(b, ground, x, z, u, v, tall, deep = 1) {
  const n = Math.max(1, Math.ceil(Math.hypot(u - x, v - z) / 3));
  const len = Math.hypot(u - x, v - z) / n;
  const rot = [0, -Math.atan2(v - z, u - x), 0];
  const tints = ['#a69d8c', '#978f80', '#b0a796'];
  for (let k = 0; k < n; k++) {
    const t = (k + 0.5) / n;
    const [px, pz] = [x + (u - x) * t, z + (v - z) * t];
    b.add(box, tints[(k * 7 + (x | 0)) % 3 | 0] || tints[0], { pos: [px, ground(px, pz) + (tall - deep) / 2, pz], rot, scale: [len + 0.08, tall + deep, 0.5] });
  }
}

/** Fort de Beg Rohu : mur de soutènement et guérite ronde de béton. */
export function fort(b, ground) {
  const line = [662, 402, 681, 415, 692, 432, 687, 437, 686, 455, 689, 461, 687, 468];
  for (let i = 0; i < line.length - 2; i += 2) stoneWall(b, ground, line[i], line[i + 1], line[i + 2], line[i + 3], 1.5, 3.5);
  const y = ground(677, 426);
  b.add(new THREE.CylinderGeometry(3.1, 3.3, 3, 14), '#bdb8aa', { pos: [677, y + 0.6, 426] });
  b.add(new THREE.CylinderGeometry(3.4, 3.4, 0.35, 14), '#a8a396', { pos: [677, y + 2.2, 426] });
}

const inside = (p, x, z) => {
  let r = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    if ((p[i + 1] > z) !== (p[j + 1] > z) && x < ((p[j] - p[i]) * (z - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) r = !r;
  }
  return r;
};

/** Tire des points espacés dans un polygone. */
function scatter(polygon, count, gap, rng) {
  const xs = polygon.filter((_, i) => !(i % 2));
  const zs = polygon.filter((_, i) => i % 2);
  const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  const out = [];
  for (let k = 0; k < count * 30 && out.length < count; k++) {
    const [x, z] = [x0 + rng() * (x1 - x0), z0 + rng() * (z1 - z0)];
    if (inside(polygon, x, z) && out.every(([u, v]) => Math.hypot(u - x, v - z) > gap)) out.push([x, z]);
  }
  return out;
}

const WOODS = [
  [[438, 412, 444, 449, 428, 470, 404, 466, 406, 483, 448, 502, 450, 462, 457, 412], 20, 5.5],
  [[362, 519, 361, 497, 319, 487, 265, 495, 249, 525, 276, 583, 305, 577, 332, 581, 364, 559, 275, 552, 287, 509], 30, 7],
  [[-131, 63, -136, 70, -90, 48, -84, 40, -96, 10, -88, 20, -86, 46, -118, 62], 9, 5],
];

/** Pins des bois de la carte, à la suite de ceux du bourg : x, z, x, z... */
export const WOOD_PINES = WOODS.flatMap(([p, n, gap], i) => scatter(p, n, gap, makeRng(301 + i)).flat());

/** Rochers plats de la pointe, relevés comme roche nue sur la carte : [x, z, taille]. */
export const LEDGES = (() => {
  const rng = makeRng(77);
  const point = [651, 362, 662, 359, 675, 362, 688, 380, 715, 417, 722, 453, 719, 500, 722, 524, 711, 529, 684, 541, 677, 536, 685, 514, 689, 492, 692, 453, 700, 438, 691, 423, 682, 410, 669, 401];
  return [...scatter(point, 170, 2.6, rng), ...scatter([626, 384, 615, 386, 606, 403, 608, 408, 617, 415], 9, 3, rng)].map(([x, z]) => [x, z, 2.4 + rng() * 3.2]);
})();

/** Buisson : trois touffes irrégulières, largeur et hauteur 1. */
function bush() {
  const b = new Builder();
  const [round, rough] = [1, 0].map((d) => new THREE.IcosahedronGeometry(0.5, d));
  for (const [x, y, z, w, h, t] of [[0, 0.42, 0, 0.8, 0.9, 1], [0.27, 0.32, 0.12, 0.62, 0.66, 0.84], [-0.25, 0.3, -0.12, 0.66, 0.62, 1.1]]) b.add(x ? rough : round, new THREE.Color(t, t, t), { pos: [x, y, z], rot: [x * 4, y * 5, z * 3], scale: [w, h, w] });
  return b.build();
}

/** Touffe d'oyat : brins recourbés par le vent. */
function tuft() {
  const pos = [];
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4;
    const [x, z] = [Math.sin(a) * 0.12, Math.cos(a) * 0.12];
    const [ex, ez] = [Math.sin(a) * 0.5, Math.cos(a) * 0.5];
    pos.push(x - z * 0.25, 0, z + x * 0.25, x + z * 0.25, 0, z - x * 0.25, ex, 0.7 + (i % 3) * 0.16, ez);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  g.setAttribute('color', new THREE.Float32BufferAttribute(new Array(pos.length).fill(1), 3));
  return g;
}

/**
 * Plantes instanciées, par carrés de 1 200 m : un carré hors champ n'est pas dessiné.
 * `range` : distance (m) au-delà de laquelle un carré ne l'est plus du tout, quand la plus proche de ses plantes y fait moins d'un pixel.
 */
function planted(geometry, material, spots, ground, range) {
  const cells = new Map();
  for (const spot of spots) {
    const key = `${Math.floor(spot[0] / 1200)}/${Math.floor(spot[1] / 1200)}`;
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(spot);
  }
  const group = new THREE.Group();
  const o = new THREE.Object3D();
  const c = new THREE.Color();
  for (const list of cells.values()) {
    const m = new THREE.InstancedMesh(geometry, material, list.length);
    list.forEach(([x, z, w, h, color, turn], i) => {
      o.position.set(x, ground(x, z) - 0.12, z);
      o.rotation.y = turn;
      o.scale.set(w, h, w);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
      m.setColorAt(i, c.set(color));
    });
    m.computeBoundingSphere();
    const { center, radius } = m.boundingSphere;
    const lod = new THREE.LOD();
    lod.position.copy(center);
    m.position.copy(center).negate(); // les places restent dans le repère du lieu
    lod.addLevel(m, 0);
    lod.addLevel(new THREE.Object3D(), range + radius, 0.03);
    group.add(lod);
  }
  return group;
}

/** Haies taillées ou libres, broussailles de la butte et oyats en haut de plage. `clear` dit si un point est libre de tout ouvrage. */
export function greenery(sky, ground, clear = () => true) {
  const rng = makeRng(131);
  const greens = ['#4d6636', '#5b7440', '#445c33', '#667b45', '#52663a'];
  const green = () => greens[(rng() * greens.length) | 0];
  const bushes = [];
  const hedge = (step, w, h, ...p) => {
    for (let i = 0; i < p.length - 2; i += 2) {
      const len = Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]);
      for (let s = 0; s < len; s += step) bushes.push([p[i] + ((p[i + 2] - p[i]) * s) / len + (rng() - 0.5) * 0.5, p[i + 1] + ((p[i + 3] - p[i + 1]) * s) / len + (rng() - 0.5) * 0.5, w * (0.85 + rng() * 0.4), h * (0.8 + rng() * 0.45), green(), rng() * 6]);
    }
  };
  hedge(2.1, 3.2, 2.5, 610, 440.5, 596, 440.2, 582, 438.7, 568, 436.2, 555, 433.4); // au-dessus de la plage
  hedge(3.6, 4.2, 3, 294, 624, 497, 557); // limite sud du site
  hedge(3.4, 4, 3.2, 507, 527.5, 589, 519.5, 660, 509);
  hedge(1.6, 2.2, 1.8, 34, 117, 30, 90);
  for (const [x, z] of scatter([643, 406, 662, 405, 682, 418, 690, 432, 684, 455, 676, 462, 662, 452, 655, 434, 639, 430], 85, 2.4, rng)) bushes.push([x, z, 2.6 + rng() * 3.4, 1.2 + rng() * 2, green(), rng() * 6]);
  // Massifs entre les bâtiments du site.
  for (const [x, z] of scatter([440, 392, 482, 398, 484, 466, 452, 466], 16, 5, rng)) bushes.push([x, z, 2 + rng() * 2.4, 1.4 + rng() * 1.4, green(), rng() * 6]);
  const tufts = [];
  for (let k = 0; k < 9000 && tufts.length < 900; k++) {
    const [x, z] = [-10 + rng() * 60, -170 + rng() * 330];
    if (z > -24 && z < 24) continue; // terrasse et cale de l'école
    const c = coast(x, z);
    if (c.sand < 0.6 || c.d < 9 || c.d > 17 || rng() > (c.d - 6) / 9) continue;
    tufts.push([x, z, 0.8 + rng() * 0.8, 0.55 + rng() * 0.6, ['#a9a368', '#98995c', '#b7ab74', '#87915a'][(rng() * 4) | 0], rng() * 6]);
  }
  // Les autres plages de sable : mêmes touffes, semées le long du trait de côte, dans la même bande qu'à l'école.
  // Végétation interprétée, comme le reste des abords : la carte ne dit pas où poussent les oyats.
  const sown = makeRng(733);
  for (let i = 1; i < COAST.length / 2; i++) {
    if (SANDY[i - 1] < 0.6 || SANDY[i] < 0.6) continue;
    const [ax, az] = [COAST[i * 2 - 2], COAST[i * 2 - 1]];
    const [dx, dz] = [COAST[i * 2] - ax, COAST[i * 2 + 1] - az];
    const len = Math.hypot(dx, dz);
    for (let s = sown() * 1.4; s < len; s += 0.7 + sown() * 1.4) {
      const off = (9 + sown() * 8) * (sown() < 0.5 ? 1 : -1); // la terre est d'un côté ou de l'autre du segment
      for (const side of [off, -off]) {
        const [x, z] = [ax + (dx * s - dz * side) / len, az + (dz * s + dx * side) / len];
        if (x < BOX[0] + 20 || x > BOX[1] - 20 || z < BOX[2] + 20 || z > BOX[3] - 20) continue;
        if (x > -10 && x < 50 && z > -170 && z < 160) continue; // déjà plantée ci-dessus
        const c = coast(x, z);
        if (c.sand < 0.6 || c.d < 9 || c.d > 17 || sown() > (c.d - 6) / 9 || ground(x, z) < 1.2 || !clear(x, z)) continue;
        tufts.push([x, z, 0.8 + sown() * 0.8, 0.55 + sown() * 0.6, ['#a9a368', '#98995c', '#b7ab74', '#87915a'][(sown() * 4) | 0], sown() * 6]);
        break;
      }
    }
  }
  return [
    planted(bush(), hazeMaterial(sky, { flatShading: true }), bushes, ground, 2500), // buissons de 2 à 4 m
    planted(tuft(), hazeMaterial(sky, { side: THREE.DoubleSide }), tufts, ground, 1500), // touffes d'un mètre
  ];
}
