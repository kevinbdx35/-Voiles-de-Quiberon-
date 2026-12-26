// École nationale de voile, pointe de Beg Rohu. Emprises © contributeurs OpenStreetMap ;
// allure relevée sur les photos publiées par l'école, hauteurs estimées.
import * as THREE from 'three';
import { hazeMaterial } from '../haze.js';

// Bâtiments bas à toit-terrasse : [emprise, hauteur, étages vitrés, mur, toit].
const BLOCKS = [
  // Restaurant et cafétéria
  [[469, 373, 469, 358, 446, 361, 446, 358, 431, 357, 431, 375, 430, 383, 459, 386, 459, 378], 4.2, 1, '#aeaba2', '#c9c8c2'],
  // Formation
  [[398, 420, 397, 451, 421, 451, 421, 457.5, 430, 458, 431.5, 444, 427.5, 444, 430, 413, 420, 412.5, 419, 421], 4.4, 1, '#5b5f61', '#a9aaa6'],
  // Hébergement Croisière
  [[347.6, 419.7, 345.7, 450, 362, 451, 361.4, 463, 368.6, 463.4, 370, 421], 6.8, 2, '#4d5254', '#a3a5a2'],
  // Accueil
  [[475.7, 479.9, 476, 471.7, 466, 471, 465.7, 475, 455, 474.5, 453.5, 493.7, 472, 495, 473, 479.8], 3.8, 1, '#8b8578', '#a9a69d'],
  // Hébergement Régate
  [[402.9, 489.4, 390, 489, 387, 544.7, 400, 545], 6.8, 2, '#4d5254', '#a3a5a2'],
  // Vestiaires, accolés au hangar
  [[514.5, 484, 510.7, 486.8, 509.2, 505.2, 531.5, 506.6, 533, 486], 3.6, 1, '#7d766a', '#8d867a'],
  // Fort : casemate de béton en équerre
  [[670, 493, 685.5, 488, 687.4, 469, 678, 468.3, 675, 483.5, 658, 487.7, 667.5, 498], 3.8, 1, '#8d8a80', '#98958b'],
];

// Emprises de la carte dessinées ici plutôt que comme des maisons du bourg.
const SITES = [[677, 483], [449, 373], [559, 485], [414, 435], [358, 441], [465, 483], [395, 517]];
export const isCampus = (x, z) => SITES.some(([a, b]) => a === x && b === z);

/** Pins qui abritent le site, en plus de ceux de la carte. */
export const CAMPUS_PINES = [500, 520, 514, 528, 528, 519, 541, 527, 554, 520, 568, 529, 582, 521, 594, 530, 496, 462, 488, 446, 499, 440, 484, 425, 494, 408, 442, 402, 380, 402, 436, 497, 374, 505];

/** Fenêtres éclairées et lampe du quai, la nuit : [x, hauteur, z, taille, force]. */
export const CAMPUS_LIGHTS = [[549, 12.4, 459, 9, 0.8], [574, 12.4, 460.5, 9, 0.8], [600, 12.4, 463, 9, 0.7], [452, 8.6, 356, 11, 0.9], [440, 8.6, 355, 11, 0.9], [645, 8.6, 372, 12, 1]];

// Bitume de l'esplanade et du quai.
const YARD = [530, 441, 562, 437, 611, 438, 633, 366, 652, 366, 664, 402, 636, 412, 629, 440, 650, 470, 650, 506, 535, 509, 505, 508, 508, 466];

/** Le point est-il sur l'esplanade ? */
export function isYard(x, z) {
  let inside = false;
  for (let i = 0, j = YARD.length - 2; i < YARD.length; j = i, i += 2) {
    const [ax, az, bx, bz] = [YARD[i], YARD[i + 1], YARD[j], YARD[j + 1]];
    if ((az > z) !== (bz > z) && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside;
  }
  return inside;
}

// Repère du hangar : u vers l'est le long de la façade, v vers la plage (nord).
const A = Math.atan2(4.4, 63.9);
const [CA, SA] = [Math.cos(A), Math.sin(A)];
const FLOOR = 7.75;
const at = (u, v, h) => [542.2 + CA * u + SA * v, FLOOR + h, 495.3 + SA * u - CA * v];
const ROOF = 6.8;
const lean = (h) => 29 + (4 * h) / ROOF; // la façade penche vers la plage

const RED = ['#b5432f', '#a63c2b'];
const GLASS = '#27343e';
const WHITE = '#eceae4';

function quads(b, color, ...list) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(list.flatMap(([p, q, r, s]) => [p, q, r, p, r, s].flat()), 3));
  g.computeVertexNormals();
  b.add(g, color);
}

const mix = (p, q, k) => p.map((v, i) => v + (q[i] - v) * k);

/** Murs de bardage rouge tendus entre deux contours (u, v), à clins alternés. */
function cladding(b, low, high, h0, h1, rows) {
  const n = low.length;
  const point = (i, k) => at(...mix(low[i % n], high[i % n], k), h0 + (h1 - h0) * k);
  for (const odd of [0, 1]) {
    const list = [];
    for (let r = odd; r < rows; r += 2) for (let i = 0; i < n; i++) list.push([point(i, r / rows), point(i + 1, r / rows), point(i + 1, (r + 1) / rows), point(i, (r + 1) / rows)]);
    quads(b, RED[odd], ...list);
  }
}

function hangar(b) {
  // Murs évasés : le toit déborde, surtout à l'angle nord-est.
  const base = [[0.5, 1], [57.5, 1], [57.5, 29], [0.5, 29]];
  const eave = [[0, 0], [64, 0], [66, 33.5], [0, 33]];
  const flat = (list, h) => [list.map(([u, v]) => at(u, v, h))];
  cladding(b, base, base, -3, 0, 2);
  cladding(b, base, eave, 0, ROOF, 10);
  quads(b, '#e7e6e0', ...flat(eave, ROOF));
  // Lanterneaux et acrotère.
  for (let u = 4; u < 62; u += 6) for (const v of [3, 12]) if (v === 3 || u < 18 || u > 50) quads(b, '#f7f8f6', ...flat([[u, v], [u + 1.6, v], [u + 1.6, v + 6], [u, v + 6]], ROOF + 0.06));
  const rim = (list, h, tall, color) => quads(b, color, ...list.map((p, i) => { const q = list[(i + 1) % list.length]; return [at(...p, h - 0.1), at(...q, h - 0.1), at(...q, h + tall), at(...p, h + tall)]; }));
  rim(eave, ROOF, 0.25, '#d9d6cd');
  // Volume haut, qui porte le nom de l'école.
  const [lo, hi] = [[[22, 9], [50, 9], [50, 32], [22, 32]], [[22, 8.5], [50.6, 8.5], [51, 33.4], [22, 33.4]]];
  cladding(b, lo, hi, ROOF, ROOF + 3.3, 5);
  quads(b, '#e7e6e0', ...flat(hi, ROOF + 3.3));
  rim(hi, ROOF + 3.3, 0.2, '#d9d6cd');

  /** Panneau posé sur la façade inclinée. */
  const panel = (u0, u1, h0, h1, color, out = 0.08) => quads(b, color, [at(u0, lean(h0) + out, h0), at(u1, lean(h0) + out, h0), at(u1, lean(h1) + out, h1), at(u0, lean(h1) + out, h1)]);
  // Portes des halles, sous un linteau clair.
  for (const [u0, u1] of [[8.4, 20], [36.5, 42.5], [48.6, 52]]) {
    panel(u0, u1, 0, 4.4, '#2a2322');
    panel(u0, u1, 4.4, 4.75, WHITE, 0.12);
  }
  for (const [u0, u1] of [[8.6, 13], [37, 40]]) {
    panel(u0, u1, 0, 4.2, '#d9dbd6', 0.14);
    for (const h of [1, 2, 3]) panel(u0, u1, h, h + 0.08, '#b9bdba', 0.18);
  }
  // Grande baie grise qui monte jusqu'au volume haut.
  panel(43.4, 48, 0, ROOF, '#aeb3b4', 0.16);
  quads(b, '#aeb3b4', [at(43.4, 32.2, ROOF), at(48, 32.2, ROOF), at(48, 33, ROOF + 1.7), at(43.4, 33, ROOF + 1.7)]);
  // Avant-corps à vitrage incliné, fenêtres hautes au-dessus.
  for (const [u0, u1] of [[0.6, 7.4], [21, 35.5], [52.5, 59]]) {
    const foot = [[u0, 27], [u1, 27], [u1 + 0.8, 34.6], [u0 - 0.6, 34.6]];
    const top = [[u0, 27], [u1, 27], [u1, 31.7], [u0, 31.7]];
    cladding(b, foot, top, -0.4, 4, 6);
    quads(b, RED[1], ...flat(top, 4));
    const slope = (h) => 34.6 - (2.9 * (h + 0.4)) / 4.4;
    const band = (p, q, h0, h1, color, out) => quads(b, color, [at(p, slope(h0) + out, h0), at(q, slope(h0) + out, h0), at(q, slope(h1) + out, h1), at(p, slope(h1) + out, h1)]);
    band(u0 + 0.5, u1 - 0.3, 1.3, 2.6, WHITE, 0.08);
    const n = Math.round((u1 - u0) / 1.8);
    const w = (u1 - u0 - 1) / n;
    for (let k = 0; k < n; k++) {
      const p = u0 + 0.65 + k * w;
      band(p, p + w - 0.2, 1.42, 2.48, GLASS, 0.14);
      panel(p - 0.1, p + w, 4.7, 5.8, WHITE);
      panel(p, p + w - 0.2, 4.82, 5.68, GLASS, 0.14);
    }
  }
  // Antennes et mât à vent.
  for (const [u, v, h] of [[46, 14, 13], [27, 12, 8], [58, 10, 6]]) b.rod(at(u, v, ROOF), at(u, v, ROOF + h), 0.09, '#c9cdcc', 0.04, 5);
  b.rod(at(26.2, 12, ROOF + 7.6), at(27.8, 12, ROOF + 7.6), 0.05, '#c9cdcc', 0.05, 4);
}

function block(b, groundAt, [plan, tall, floors, wall, roof]) {
  const p = [];
  for (let i = 0; i < plan.length; i += 2) p.push([plan[i], plan[i + 1]]);
  const y = p.reduce((s, q) => s + groundAt(...q), 0) / p.length + 0.2;
  const area = p.reduce((s, [x, z], i) => { const [u, v] = p[(i + 1) % p.length]; return s + x * v - u * z; }, 0);
  const side = Math.sign(area);
  const [walls, glass, frames, rim] = [[], [], [], []];
  p.forEach((q, i) => {
    const r = p[(i + 1) % p.length];
    const len = Math.hypot(r[0] - q[0], r[1] - q[1]);
    const [ux, uz] = [(r[0] - q[0]) / len, (r[1] - q[1]) / len];
    const face = (a, c, h0, h1, out) => {
      const pt = (s, h) => [q[0] + ux * s + uz * side * out, y + h, q[1] + uz * s - ux * side * out];
      return [pt(a, h0), pt(c, h0), pt(c, h1), pt(a, h1)];
    };
    walls.push(face(0, len, -4, tall, 0));
    rim.push(face(-0.2, len + 0.2, tall - 0.25, tall + 0.3, 0.25));
    if (len < 7) return;
    const n = Math.max(1, Math.round((len - 1.6) / 3.2));
    const w = (len - 1.6) / n;
    for (let f = 0; f < floors; f++) {
      const h = 0.95 + f * 3;
      frames.push(face(0.7, len - 0.7, h - 0.12, h + 1.6, 0.05));
      for (let k = 0; k < n; k++) glass.push(face(0.8 + k * w + 0.1, 0.8 + (k + 1) * w - 0.1, h, h + 1.48, 0.1));
    }
  });
  quads(b, wall, ...walls);
  quads(b, '#dedcd4', ...frames);
  quads(b, GLASS, ...glass);
  quads(b, roof, ...rim);
  const shape = new THREE.ShapeGeometry(new THREE.Shape(p.map(([x, z]) => new THREE.Vector2(x, z)))).rotateX(Math.PI / 2);
  b.add(shape, roof, { pos: [0, y + tall + 0.05, 0] });
}

/** Quai de béton, passerelle, duc-d'albe et grue de mise à l'eau. */
function quay(b, groundAt) {
  const box = new THREE.BoxGeometry(1, 1, 1);
  const top = 4.45;
  const plan = [[634, 363.5], [651.5, 363], [661, 398], [640, 409], [628, 425], [613, 438], [607, 436]];
  const slab = new THREE.Shape(plan.map(([x, z]) => new THREE.Vector2(x, z)));
  b.add(new THREE.ExtrudeGeometry(slab, { depth: 7.5, bevelEnabled: false }).rotateX(Math.PI / 2), '#a39e92', { pos: [0, top, 0] });
  // Assise foncée par les marées, le long de l'eau.
  const wet = [];
  for (const [i, j] of [[6, 0], [0, 1], [1, 2]]) {
    const [p, q] = [plan[i], plan[j]];
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const [nx, nz] = [((q[1] - p[1]) / len) * 0.06, (-(q[0] - p[0]) / len) * 0.06];
    wet.push([[p[0] + nx, -3, p[1] + nz], [q[0] + nx, -3, q[1] + nz], [q[0] + nx, 2.3, q[1] + nz], [p[0] + nx, 2.3, p[1] + nz]]);
  }
  quads(b, '#6f6c5c', ...wet);
  // Duc-d'albe et passerelle à garde-corps.
  b.add(box, '#8f8a7e', { pos: [645.5, 0.7, 338], scale: [6.5, 7.4, 5] });
  b.add(box, '#6f6c5c', { pos: [645.5, -1, 338], scale: [6.6, 6.4, 5.1] });
  b.add(box, '#c4c8c6', { pos: [645, 4.45, 352], scale: [1.5, 0.25, 24] });
  for (const s of [-0.7, 0.7]) {
    b.rod([645 + s, 5.6, 340], [645 + s, 5.6, 364], 0.05, '#e3e6e3', 0.05, 4);
    for (let z = 340; z <= 364; z += 3) b.rod([645 + s, 4.5, z], [645 + s, 5.6, z], 0.04, '#e3e6e3', 0.04, 4);
  }
  // Grue : pied, tourelle et flèche au-dessus de l'eau.
  b.rod([637.5, top, 368], [637.5, top + 3, 368], 0.55, '#d8dad6', 0.5, 10);
  b.add(box, '#e6e8e4', { pos: [638, top + 3.4, 368.4], scale: [2.4, 1.3, 1.8] });
  b.rod([637.5, top + 3.7, 368], [630.5, top + 6.6, 364.5], 0.32, '#e6e8e4', 0.18, 6);
  b.rod([630.5, top + 6.6, 364.5], [630.5, top + 2.4, 364.5], 0.03, '#3b4046', 0.03, 4);
  b.add(box, '#f0f0ec', { pos: [648, top + 1.2, 368], scale: [2.6, 2.4, 2.6] });
  // Mur de soutènement et haie au-dessus de la plage.
  const line = [[610, 437.5], [596, 437], [582, 435.5], [568, 433], [554, 430]];
  for (let i = 1; i < line.length; i++) {
    const [p, q] = [line[i - 1], line[i]];
    const [mx, mz] = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const rot = [0, -Math.atan2(q[1] - p[1], q[0] - p[0]), 0];
    b.add(box, '#968f80', { pos: [mx, 2.4, mz], rot, scale: [len + 0.3, 6.6, 0.8] });
    for (const s of [-0.25, 0.25]) b.add(box, s < 0 ? '#4c6238' : '#5a7040', { pos: [mx + s * len, groundAt(mx, mz + 3.2) + 0.7, mz + 3.2 + s * 3], rot, scale: [len * 0.46, 2 + s, 2.4] });
  }
  // Cale de mise à l'eau : un ruban de béton qui suit la plage.
  const [from, to] = [[530, 442], [551, 388]];
  const rows = 9;
  const long = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const [ax, az] = [((to[1] - from[1]) / long) * 4, (-(to[0] - from[0]) / long) * 4];
  const edge = (k, s, drop) => {
    const [x, z] = mix(from, to, k / rows);
    const y = Math.max(groundAt(x, z), groundAt(x + ax, z + az), groundAt(x - ax, z - az));
    return [x + ax * s, y + 0.2 - drop, z + az * s];
  };
  const [deck, sides] = [[], []];
  for (let k = 0; k < rows; k++) {
    deck.push([edge(k, -1, 0), edge(k, 1, 0), edge(k + 1, 1, 0), edge(k + 1, -1, 0)]);
    for (const s of [-1, 1]) sides.push([edge(k, s, 0), edge(k + 1, s, 0), edge(k + 1, s, 2.5), edge(k, s, 2.5)]);
  }
  quads(b, '#b0aa9c', ...deck);
  quads(b, '#938d80', ...sides);
}

/** Parc à bateaux, camionnettes et conteneurs de l'esplanade. */
function yard(b, groundAt) {
  const box = new THREE.BoxGeometry(1, 1, 1);
  const van = (x, z, turn, color) => {
    const y = groundAt(x, z);
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    b.add(box, color, { pos: [x, y + 1.25, z], rot: [0, -turn, 0], scale: [5, 1.7, 2] });
    b.add(box, GLASS, { pos: [x + c * 1.7, y + 1.6, z + s * 1.7], rot: [0, -turn, 0], scale: [1.3, 0.6, 2.06] });
    b.add(box, '#22262a', { pos: [x, y + 0.35, z], rot: [0, -turn, 0], scale: [4.4, 0.5, 1.9] });
  };
  for (let i = 0; i < 4; i++) van(618, 474 + i * 3.4, 0.07, i === 2 ? '#c9ced1' : '#f2f3f0');
  van(588, 448, 0.2, '#f2f3f0');
  van(633, 397, 1.9, '#f2f3f0');
  for (const [x, z, turn, color, size] of [[628, 462, 0.5, '#1f62b0', [9, 2.7, 4]], [615, 462, 0.75, '#9a5230', [7, 2.6, 2.5]], [636, 480, 0.4, '#eceeea', [8, 2.6, 2.6]]]) {
    b.add(box, color, { pos: [x, groundAt(x, z) + size[1] / 2, z], rot: [0, -turn, 0], scale: size });
  }
  // Catamarans et dériveurs mâtés sur leurs remorques.
  for (let i = 0; i < 9; i++) {
    const x = 551 + i * 3.6;
    const z = 446.5 + (i % 2) * 0.8;
    const y = groundAt(x, z) + 0.75;
    for (const s of i % 3 ? [-0.9, 0.9] : [0]) b.capsule([x + s, y, z - 2.2], [x + s, y + 0.1, z + 2.2], s ? 0.2 : 0.5, i % 4 ? '#f4f5f1' : '#d3352b');
    b.rod([x, y, z - 0.6], [x, y + 7.2, z - 0.3], 0.06, '#c3cbd1', 0.04, 5);
  }
}

export function begRohu(b, groundAt) {
  hangar(b);
  for (const spec of BLOCKS) block(b, groundAt, spec);
  quay(b, groundAt);
  yard(b, groundAt);
}

/** Nom peint en lettres blanches sur le bandeau du hangar. */
export function begRohuSign(sky) {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#a23a2a';
  g.fillRect(0, 0, 1024, 64);
  g.fillStyle = '#f6f5f0';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '800 50px "Archivo Variable", Arial, sans-serif';
  g.letterSpacing = '4px';
  g.fillText('ÉCOLE NATIONALE DE VOILE', 512, 35, 1000);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const plane = new THREE.PlaneGeometry(25, 1.56);
  plane.setAttribute('color', new THREE.Float32BufferAttribute(new Array(12).fill(1), 3));
  const m = new THREE.Mesh(plane, hazeMaterial(sky, { map }));
  m.position.set(...at(36.4, 33.45, ROOF + 2.4));
  m.rotation.y = Math.PI - A;
  return m;
}
