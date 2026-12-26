// Modèle 3D du J/80 : quillard de 8 m, roof bas, long cockpit, bout-dehors rentrant.
// Plan de pont, plan de voilure et cotes d'après le manuel du chantier J Europe ; couleurs d'après des photos.
import * as THREE from 'three';
import { WAKES } from './wake.js';
import { Builder, cap, loft } from './geometry.js';
import { lerp } from './util.js';

const LENGTH = 8;
const BOW = -LENGTH / 2;
const WHITE = '#eceeea';
const GRIP = '#d5dad8'; // antidérapant
const BLACK = '#171b20';
const GREY = '#59646e';
const STEEL = '#b9c2c8';
const BOOT = 0.07; // haut de l'antifouling
const FLOOR = 0.38; // plancher du cockpit
const COCKPIT = 0.2; // cloison arrière du roof
const RAKE = 0.05;
const MAST_Z = -1;
const MAST_Y = 1.12;
const MAST_TOP = 10.2;
// Feux de route, d'après le cahier des charges de construction du J/80 (point 39) :
// feu avant fixé sur le pont, feu arrière sur le balcon arrière. Position au centimètre et bord interprétés.
const BOW_LIGHT = [0, 1.04, -3.97];
const STERN_LIGHT = [0.755, 1.01, 4.03];

// [abscisse 0=étrave 1=tableau, demi-bau, fond, livet, rondeur du bouchain]
const LINES = [
  [0, 0.03, 0.02, 0.95, 1.15],
  [0.06, 0.24, -0.1, 0.93, 1.25],
  [0.18, 0.62, -0.23, 0.89, 1.6],
  [0.35, 1.02, -0.34, 0.835, 2.1],
  [0.55, 1.25, -0.37, 0.785, 2.4],
  [0.75, 1.17, -0.24, 0.73, 2.6],
  [0.9, 0.97, -0.02, 0.68, 2.7],
  [1, 0.8, 0.13, 0.645, 2.7],
];

function lineAt(t) {
  let i = 0;
  while (i < LINES.length - 2 && LINES[i + 1][0] < t) i++;
  const [a, b] = [LINES[i], LINES[i + 1]];
  const p = LINES[Math.max(0, i - 1)];
  const q = LINES[Math.min(LINES.length - 1, i + 2)];
  const d = b[0] - a[0];
  const u = (t - a[0]) / d;
  const f = (k) => {
    const m1 = ((b[k] - p[k]) / (b[0] - p[0])) * d;
    const m2 = ((q[k] - a[k]) / (q[0] - a[0])) * d;
    const u2 = u * u;
    const u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * a[k] + (u3 - 2 * u2 + u) * m1 + (3 * u2 - 2 * u3) * b[k] + (u3 - u2) * m2;
  };
  return { hb: f(1), yb: f(2), yg: f(3), n: f(4) };
}

const tAt = (z) => (z - BOW) / LENGTH;
const sheer = (z) => lineAt(tAt(z)).yg;
/** Étrave élancée : le pied d'étrave est en retrait du pont. */
const zAt = (t, y) => BOW + t * LENGTH + (1 - t) ** 7 * (lineAt(t).yg - y) * 0.42;
const breadth = (l, y) => l.hb * Math.max(0, 1 - Math.max(0, (l.yg - y) / (l.yg - l.yb)) ** (l.n + 0.35)) ** (1 / l.n);

/** Bande de coque entre deux hauteurs, d'un bord à l'autre ou sur un seul bord. */
const side = (t, from, to, n, s) => {
  const l = lineAt(t);
  return Array.from({ length: n + 1 }, (_, i) => {
    const y = lerp(from(l), to(l), 1 - (1 - i / n) ** 2);
    return [s * breadth(l, y), y, zAt(t, y)];
  });
};
/** Bas et haut du liseré ; il s'efface vers l'arrière, où la carène sort de l'eau. */
const bootLow = (l) => Math.max(BOOT, l.yb);
const bootTop = (l) => Math.max(BOOT + 0.035 * Math.min(1, Math.max(0, -l.yb / 0.08)), l.yb);
const STATIONS = [0, 0.01, 0.025, 0.05, ...Array.from({ length: 26 }, (_, i) => 0.08 + (i / 25) * 0.92)];

function band(from, to, n) {
  return [-1, 1].map((s) => loft(STATIONS.map((t) => side(t, from, to, n, s)), { flip: s > 0 }));
}

function hullGeometry() {
  const b = new Builder();
  for (const g of band(bootTop, (l) => l.yg, 12)) b.add(g, '#ffffff');
  // Tableau.
  const l = lineAt(1);
  const n = 14;
  const rows = Array.from({ length: n + 1 }, (_, i) => {
    const y = lerp(l.yb, FLOOR - 0.01, i / n);
    const w = breadth(l, y);
    return [[-w, y, LENGTH / 2], [0, y, LENGTH / 2], [w, y, LENGTH / 2]];
  });
  b.add(loft(rows, { flip: true }), '#ffffff');
  for (const s of [-1, 1]) {
    const post = Array.from({ length: 6 }, (_, i) => {
      const y = lerp(FLOOR - 0.01, l.yg, i / 5);
      return [[s * 0.56, y, LENGTH / 2], [s * breadth(l, y), y, LENGTH / 2]];
    });
    b.add(loft(post, { flip: s > 0 }), '#ffffff');
  }
  return b.build();
}

/** Pont, cockpit ouvert à l'arrière. */
function deckRow(t) {
  const { hb, yg } = lineAt(t);
  const z = BOW + t * LENGTH;
  const open = z > COCKPIT;
  const inner = Math.min(0.57, hb * 0.7);
  const crown = (x) => yg + 0.035 * (1 - (x / hb) ** 2);
  const lip = open ? 0.075 : 0;
  const half = open
    ? [[0, FLOOR], [inner * 0.7, FLOOR], [inner - 0.01, FLOOR + 0.02], [inner, crown(inner) + lip - 0.02], [inner + 0.03, crown(inner) + lip], [inner + 0.09, crown(inner) + lip * 0.8], [inner + 0.13, crown(inner + 0.13)]]
    : [0, 0.7, 0.98, 1, 1.05, 1.15, 1.2].map((k) => [inner * k, crown(inner * k)]);
  half.push([lerp(half.at(-1)[0], hb, 0.5), crown(lerp(half.at(-1)[0], hb, 0.5))], [hb - 0.03, yg + 0.012], [hb, yg]);
  const out = [];
  for (let i = half.length - 1; i > 0; i--) out.push([-half[i][0], half[i][1], z]);
  for (const [x, y] of half) out.push([x, y, z]);
  return out;
}

/** Roof : sections trapézoïdales arrondies. [z, demi-largeur, bas, haut] */
const roofRing = ([z, w, y0, y1]) => Array.from({ length: 19 }, (_, i) => {
  const a = (i / 18) * Math.PI;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [Math.sign(c) * Math.abs(c) ** 0.38 * w * (1.1 - 0.12 * s), lerp(y0, y1, s ** 0.42), z];
});
const ROOF = [[-2.28, 0.2, 0.9, 0.92], [-2.16, 0.29, 0.84, 0.97], [-1.8, 0.37, 0.8, 1.05], [-1.2, 0.47, 0.8, 1.12], [-0.6, 0.55, 0.78, 1.16], [COCKPIT, 0.62, 0.76, 1.19]];

const mastAt = (h, x = 0) => [x, MAST_Y + h * Math.cos(RAKE), MAST_Z + h * Math.sin(RAKE)];
const HOUNDS = 9.25;
const JIB_TACK = [0, 1.02, -3.88];

function interiorGeometry() {
  const b = new Builder();
  const zs = [...Array.from({ length: 16 }, (_, i) => i / 15 * 0.524), 0.5249, 0.5251, ...Array.from({ length: 14 }, (_, i) => 0.54 + (i / 13) * 0.46)];
  b.add(loft(zs.map(deckRow)), WHITE);
  // Antifouling noir et liseré de flottaison.
  for (const g of band((l) => l.yb, bootLow, 12)) b.add(g, '#1d242b');
  for (const g of band(bootLow, bootTop, 1)) b.add(g, '#1c5fa8');
  // Antidérapant des passavants, de la plage avant et du cockpit.
  const patch = (x0, x1, z0, z1, y) => {
    const rows = Array.from({ length: 13 }, (_, i) => {
      const z = lerp(z0, z1, i / 12);
      const hb = lineAt(tAt(z)).hb;
      return [x0(hb), x1(hb)].map((x) => [x, y ?? sheer(z) + 0.035 * (1 - (x / hb) ** 2) + 0.006, z]);
    });
    b.add(loft(rows), GRIP);
  };
  patch((h) => 0.76, (h) => h - 0.08, 0.35, 3.5);
  patch((h) => -h + 0.08, (h) => -0.76, 0.35, 3.5);
  patch((h) => -h + 0.1, (h) => h - 0.1, -3.4, -2.4);
  patch(() => -0.5, () => 0.5, 0.35, 3.95, FLOOR + 0.006);
  // Roof, descente, capot et hublots.
  b.add(loft(ROOF.map(roofRing), { flip: true }), WHITE);
  b.add(cap(roofRing(ROOF.at(-1))), WHITE);
  b.add(cap(roofRing(ROOF.at(-1)), true), WHITE);
  b.add(new THREE.BoxGeometry(0.56, 0.58, 0.02), '#20272e', { pos: [0, 0.83, COCKPIT + 0.012] });
  b.add(new THREE.BoxGeometry(0.62, 0.035, 0.85), '#dfe3e1', { pos: [0, 1.2, -0.21], rot: [-0.035, 0, 0] });
  b.add(new THREE.BoxGeometry(0.44, 0.03, 0.44), '#2b3640', { pos: [0, 1.065, -1.95], rot: [-0.17, 0, 0] });
  // Listons, balcons, chandeliers et filières.
  for (const s of [-1, 1]) {
    b.add(new THREE.BoxGeometry(0.02, 0.09, 0.62), '#1d242b', { pos: [s * 0.612, 1.0, -0.32], rot: [0, s * 0.09, -s * 0.12] });
    b.rod([s * 0.42, 1.2, -0.85], [s * 0.5, 1.23, 0.05], 0.011, STEEL);
    const edge = (z, up, inset = 0.05) => new THREE.Vector3(s * (lineAt(tAt(z)).hb - inset), sheer(z) + up, z);
    const rail = Array.from({ length: 22 }, (_, i) => edge(lerp(-3.7, -1.2, i / 21), 0.03, 0.03));
    b.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rail), 24, 0.013, 5), '#cfd5d6');
    const H = 0.6;
    const posts = [-1.15, 0.3, 1.8];
    for (const z of posts) b.rod(edge(z, 0).toArray(), edge(z, H, 0.02).toArray(), 0.0125, STEEL, 0.011, 7);
    const tops = [edge(-3.05, H, 0.03), ...posts.map((z) => edge(z, H, 0.02)), edge(3.35, H, 0.04)];
    for (let i = 1; i < tops.length; i++) b.rod(tops[i - 1].toArray(), tops[i].toArray(), 0.005, STEEL, 0.005, 5);
    const tube = (pts) => b.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => (p.isVector3 ? p : new THREE.Vector3(...p)))), 18, 0.0125, 6), STEEL);
    tube([edge(-3.05, 0), edge(-3.07, H * 0.7, 0.03), edge(-3.2, H + 0.02, 0.02), edge(-3.65, H + 0.05, -0.05), [s * 0.1, 1.56, -4.05], [s * 0.06, 1.3, -4.0], [s * 0.05, 0.97, -3.86]]);
    tube([edge(3.35, 0), edge(3.35, H * 0.7, 0.04), edge(3.45, H, 0.04), edge(3.85, H, 0.05), edge(3.95, H * 0.6, 0.06), edge(3.95, 0, 0.08)]);
    // Winchs, rails de foc et poulies de spi.
    b.add(new THREE.CylinderGeometry(0.055, 0.07, 0.13, 18), STEEL, { pos: [s * 0.72, sheer(1.2) + 0.13, 1.2] });
    b.add(new THREE.CylinderGeometry(0.075, 0.075, 0.025, 18), BLACK, { pos: [s * 0.72, sheer(1.2) + 0.07, 1.2] });
    b.add(new THREE.BoxGeometry(0.035, 0.022, 0.75), BLACK, { pos: [s * 0.73, sheer(-0.35) + 0.035, -0.35], rot: [0, s * 0.13, 0] });
    b.add(new THREE.CylinderGeometry(0.04, 0.04, 0.03, 12), BLACK, { pos: [s * 0.98, sheer(2.9) + 0.07, 2.9], rot: [0, 0, Math.PI / 2] });
    // Haubans, deux étages de barres de flèche, pataras en patte d'oie.
    const chain = [s * 1.02, sheer(-0.55) + 0.02, -0.55];
    const tips = [[3.35, 0.72], [6.35, 0.52]].map(([h, w]) => { const p = mastAt(h, s * w); p[2] += w * 0.35; return p; });
    b.rod(chain, tips[0], 0.006, STEEL, 0.006, 5);
    b.rod(tips[0], tips[1], 0.005, STEEL, 0.005, 5);
    b.rod(tips[1], mastAt(HOUNDS), 0.005, STEEL, 0.005, 5);
    b.rod(tips[0], mastAt(6.3), 0.004, STEEL, 0.004, 5);
    b.rod([s * 0.96, chain[1], -0.5], mastAt(3.3), 0.005, STEEL, 0.005, 5);
    b.rod([s * 0.7, sheer(3.9) + 0.02, 3.92], [0, 3.1, 3.4], 0.004, STEEL, 0.004, 5);
    for (const [i, h] of [3.35, 6.35].entries()) b.rod(mastAt(h), tips[i], 0.02, STEEL, 0.012, 8);
  }
  b.rod([0, 3.1, 3.4], mastAt(MAST_TOP), 0.005, STEEL, 0.005, 5);
  // Lanternes : boîtier noir, verres rouge à bâbord et vert à tribord ; verre blanc à l'arrière.
  const [, by, bz] = BOW_LIGHT;
  b.rod([0, by - 0.13, bz + 0.03], [0, by, bz + 0.03], 0.025, BLACK, 0.02, 8);
  b.add(new THREE.BoxGeometry(0.1, 0.1, 0.045), BLACK, { pos: [0, by, bz + 0.04] });
  b.add(new THREE.CylinderGeometry(0.05, 0.05, 0.075, 12, 1, false, Math.PI, Math.PI / 2), '#c8202a', { pos: [0, by, bz + 0.015] });
  b.add(new THREE.CylinderGeometry(0.05, 0.05, 0.075, 12, 1, false, Math.PI / 2, Math.PI / 2), '#118a4e', { pos: [0, by, bz + 0.015] });
  const [sx, sy, sz] = STERN_LIGHT;
  b.add(new THREE.BoxGeometry(0.09, 0.1, 0.045), BLACK, { pos: [sx, sy, sz - 0.04] });
  b.add(new THREE.CylinderGeometry(0.045, 0.045, 0.075, 12, 1, false, -Math.PI / 2, Math.PI), '#f2f4ee', { pos: [sx, sy, sz - 0.015] });
  // Barre d'écoute, poulie-taquet, cale-pieds, sortie du bout-dehors.
  b.rod([-0.58, FLOOR + 0.16, 2.2], [0.58, FLOOR + 0.16, 2.2], 0.022, BLACK);
  b.add(new THREE.BoxGeometry(0.12, 0.07, 0.1), GREY, { pos: [0, FLOOR + 0.2, 2.2] });
  b.add(new THREE.CylinderGeometry(0.05, 0.05, 0.05, 14), BLACK, { pos: [0, FLOOR + 0.08, 2.42], rot: [0, 0, Math.PI / 2] });
  b.add(new THREE.TorusGeometry(0.06, 0.02, 8, 18), BLACK, { pos: [0.2, 0.83, -3.71], rot: [0, -0.7, 0] });
  // Enrouleur au pied de l'étai.
  b.add(new THREE.CylinderGeometry(0.08, 0.08, 0.07, 18), BLACK, { pos: [0, 1.0, -3.88], rot: [0.33, 0, 0] });
  // Voile de quille et son lest effilé.
  const fin = new THREE.Shape();
  fin.moveTo(-0.62, -0.28);
  fin.lineTo(-0.24, -1.44);
  fin.quadraticCurveTo(-0.2, -1.5, -0.1, -1.5);
  fin.lineTo(0.96, -1.45);
  fin.lineTo(0.5, -1.27);
  fin.lineTo(0.42, -0.28);
  fin.closePath();
  b.add(new THREE.ExtrudeGeometry(fin, { depth: 0.05, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.035, bevelSegments: 3 }), '#1d242b', { pos: [0.025, 0, 0], rot: [0, -Math.PI / 2, 0] });
  return b.build();
}

function rudderGeometry() {
  const b = new Builder();
  const s = new THREE.Shape();
  s.moveTo(0.02, 0.6);
  s.quadraticCurveTo(0.14, 0.68, 0.22, 0.55);
  s.lineTo(0.35, 0.2);
  s.lineTo(0.33, -0.85);
  s.quadraticCurveTo(0.3, -1.04, 0.2, -1.04);
  s.lineTo(0.09, -1.04);
  s.lineTo(0.02, -0.3);
  s.closePath();
  b.add(new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2, curveSegments: 8 }), WHITE, { pos: [0.015, 0, 0], rot: [0, -Math.PI / 2, 0] });
  // Barre franche en bois lamellé, légèrement cintrée.
  const arm = [[0, 0.6, 0.14], [0, 0.72, -0.15], [0, 0.82, -0.7], [0, 0.86, -1.3]].map((p) => new THREE.Vector3(...p));
  b.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(arm), 20, 0.024, 8), '#a5693a');
  for (const y of [0.25, 0.5]) b.add(new THREE.BoxGeometry(0.06, 0.04, 0.12), STEEL, { pos: [0, y, 0.0] });
  return b.build();
}

/** Couvercle invisible : la mer n'entre pas dans le cockpit. */
function lidGeometry() {
  return loft(Array.from({ length: 12 }, (_, i) => {
    const z = lerp(COCKPIT + 0.01, LENGTH / 2 - 0.01, i / 11);
    const y = lerp(sheer(z), FLOOR + 0.03, Math.max(0, i - 8) / 3);
    return [[-0.56, y, z], [0, y, z], [0.56, y, z]];
  }), { flip: true });
}

function mast() {
  const b = new Builder();
  const ALU = '#d4dadd';
  b.add(new THREE.CylinderGeometry(0.05, 0.056, 8, 18), ALU, { pos: [0, 4, 0], scale: [0.8, 1, 1.3] });
  b.add(new THREE.CylinderGeometry(0.032, 0.05, MAST_TOP - 8, 18), ALU, { pos: [0, (MAST_TOP + 8) / 2, 0], scale: [0.8, 1, 1.3] });
  b.add(new THREE.BoxGeometry(0.05, 0.04, 0.26), GREY, { pos: [0, MAST_TOP, 0.05] });
  b.rod([0, MAST_TOP, 0], [0, MAST_TOP + 0.26, 0], 0.005, GREY, 0.004, 5);
  b.add(new THREE.CylinderGeometry(0.075, 0.085, 0.06, 18), BLACK, { pos: [0, 0.01, 0] });
  return { geometry: b.build(), top: MAST_TOP };
}

const BOOM = 3.86;
function boom() {
  const b = new Builder();
  b.add(new THREE.CylinderGeometry(0.045, 0.045, BOOM, 14).rotateX(Math.PI / 2), '#d4dadd', { pos: [0, 0, 0.05 + BOOM / 2], scale: [0.75, 1.25, 1] });
  b.add(new THREE.BoxGeometry(0.07, 0.12, 0.05), GREY, { pos: [0, 0, 0.05 + BOOM] });
  for (const z of [1.5, 3.2]) b.add(new THREE.CylinderGeometry(0.045, 0.045, 0.04, 14), BLACK, { pos: [0, -0.11, z], rot: [0, 0, Math.PI / 2] });
  b.rod([0, -0.07, 1.5], [0, -0.07, 3.2], 0.006, BLACK, 0.006, 5);
  // Hale-bas.
  b.rod([0, -0.82, 0.06], [0, -0.05, 1.05], 0.018, '#c5ccd0', 0.014, 8);
  return b.build();
}

const seatY = (z) => sheer(z) + 0.05;

export const j80Model = {
  geometry: () => ({ hull: hullGeometry(), interior: interiorGeometry(), rudder: rudderGeometry(), lid: lidGeometry() }),
  mast,
  boom,
  sail: 'j80',
  // Une fois le spi établi, le foc s'enroule sur l'étai (manuel J Europe, emmagasineur Harken).
  jib: { roll: '#1c2430', sail: 'j80Jib', tack: JIB_TACK, head: mastAt(HOUNDS).map((v, i) => v - (i === 2 ? 0.07 : 0)), lead: [0.73, 0.86, -0.3] },
  spi: { look: 'red', cut: 'j80', tack: [0.2, 0.93, -5.72], head: mastAt(9.75).map((v, i) => v - (i === 2 ? 0.1 : 0)), bag: [0, 1.15, -1.9], size: 2.95, clew: [0.6, -1.4], foot: 1.9, lead: [0.98, 0.8, 2.9], pole: { length: 2.3, radius: 0.045, color: '#23282e', y: 0.84, slide: 1.75 } },
  scale: 3.1,
  half: 3.3,
  wake: WAKES.j80,
  lights: { bow: BOW_LIGHT, stern: STERN_LIGHT },
  beam: 1,
  steady: true, // lourd : il suit la houle sans déjauger
  mastZ: MAST_Z,
  mastY: MAST_Y,
  rake: RAKE,
  boomY: 0.92,
  rudderZ: LENGTH / 2 + 0.03,
  sheet: { reach: 3.2, floor: [0, FLOOR + 0.1, 2.42], hand: [0.6, 1.12, 2.35], end: 3.2, bridle: [0, FLOOR + 0.2, 2.2] },
  tiller: { length: 1.28, y: 0.86, hand: [0.66, 1.08, 2.72] },
  cleat: [0, 0.6, 1.2],
  size: 1.22, // adultes : le modèle de base est un enfant
  seat: { x: 0.93, y: seatY(2.65), z: 2.65 },
  crew: { always: true, seat: { x: 0.98, y: seatY(1.72), z: 1.72 }, sheet: [[0.7, 1.16, 1.62], [0.72, 1.18, 1.36]] },
  eye: { out: 0.05, up: 1.42, aft: 0.45 }, // vue du barreur, au-dessus de l'équipage
  // Deux équipiers assis au livet, jambes dehors.
  rail: [0.95, 0.18].map((z) => ({ x: 1.1, y: seatY(z), z, outward: true, over: 0.62 })),
};
