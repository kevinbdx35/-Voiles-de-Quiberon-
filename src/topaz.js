// Modèle 3D du Topaz 16 CX : deux coques, trampoline, mât noir sans bôme, voiles en film transparent.
// Longueur, largeur et surfaces d'après la fiche World Sailing ; formes et couleurs d'après ses photos.
import * as THREE from 'three';
import { WAKES } from './wake.js';
import { Builder, cap, loft } from './geometry.js';
import { lerp } from './util.js';

const LENGTH = 4.72;
const BOW = -LENGTH / 2;
const HULL_X = 0.96; // axe de chaque coque
const DECK = 0.46; // trampoline
const MAST_Z = BOW + 0.42 * LENGTH;
const MAST_Y = 0.5;
const MAST_TOP = 6.9;
const RAKE = 0.11;
const REAR = 1.74; // poutre arrière
const BLACK = '#171b20';
const GREY = '#59646e';
const STEEL = '#aeb8c0';

// [abscisse 0=étrave 1=tableau, demi-largeur, bas, pont]. Étrave droite et haute, arrière bas.
const LINES = [
  [0, 0.022, -0.03, 0.5],
  [0.025, 0.056, -0.08, 0.53],
  [0.09, 0.1, -0.13, 0.532],
  [0.24, 0.146, -0.18, 0.51],
  [0.45, 0.165, -0.19, 0.475],
  [0.66, 0.163, -0.17, 0.445],
  [0.86, 0.15, -0.1, 0.425],
  [1, 0.13, -0.03, 0.415],
];

function lineAt(t) {
  let i = 0;
  while (i < LINES.length - 2 && LINES[i + 1][0] < t) i++;
  const [a, b] = [LINES[i], LINES[i + 1]];
  const at = (n) => LINES[Math.max(0, Math.min(LINES.length - 1, n))];
  const u = (t - a[0]) / (b[0] - a[0]);
  const f = (k) => {
    const [p, q] = [at(i - 1), at(i + 2)];
    const d = b[0] - a[0];
    const m1 = ((b[k] - p[k]) / (b[0] - p[0])) * d;
    const m2 = ((q[k] - a[k]) / (q[0] - a[0])) * d;
    const u2 = u * u;
    const u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * a[k] + (u3 - 2 * u2 + u) * m1 + (3 * u2 - 2 * u3) * b[k] + (u3 - u2) * m2;
  };
  return { w: f(1), lo: f(2), hi: f(3) };
}

const RING = 22;
/** Section fermée d'une coque moulée : pont bombé, flancs presque droits, fond arrondi en quille. */
function ring(t, x0) {
  const { w, lo, hi } = lineAt(t);
  const mid = lerp(lo, hi, 0.56);
  return Array.from({ length: RING }, (_, i) => {
    const a = (i / RING) * Math.PI * 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const x = Math.sign(c) * Math.abs(c) ** (s > 0 ? 0.42 : 0.72) * w;
    const y = s > 0 ? mid + (hi - mid) * s ** 0.62 : mid - (mid - lo) * Math.abs(s) ** 0.9;
    return [x0 + x, y, BOW + t * LENGTH];
  });
}

function hullGeometry() {
  const b = new Builder();
  const ts = [0, 0.006, 0.015, 0.03, 0.05, ...Array.from({ length: 24 }, (_, i) => 0.08 + (i / 23) * 0.9), 0.99, 1];
  for (const side of [-1, 1]) {
    const list = ts.map((t) => ring(t, side * HULL_X));
    b.add(loft(list, { closed: true, flip: true }), '#ffffff');
    b.add(cap(list[0], true), '#ffffff');
    b.add(cap(list.at(-1)), '#ffffff');
  }
  return b.build();
}

/** « 16 » noir sur le flanc extérieur, près de l'étrave. */
function decal(b, side) {
  const add = (g, x, y) => b.add(g, BLACK, { pos: [side * (HULL_X + lineAt(0.24).w + 0.004), 0.25 + y, -1.24 - side * side * x * (side > 0 ? 1 : -1)], rot: [0, (side * Math.PI) / 2, 0] });
  const bar = (w, h) => new THREE.PlaneGeometry(w, h);
  add(bar(0.045, 0.21), -0.09, 0);
  add(bar(0.04, 0.04), -0.125, 0.07);
  add(new THREE.RingGeometry(0.026, 0.066, 20), 0.03, -0.039);
  add(new THREE.RingGeometry(0.1, 0.142, 16, 1, Math.PI * 0.62, Math.PI * 0.42), 0.106, -0.035);
}

const mastAt = (h) => [0, MAST_Y + h * Math.cos(RAKE), MAST_Z + h * Math.sin(RAKE)];
const HOUNDS = 4.9;
const JIB_TACK = [0, 0.86, -1.5];
const POLE_TIP = [0, 0.95, -3.2];

function detailGeometry() {
  const b = new Builder();
  // Poutres, trampoline lacé et sangles.
  b.rod([-HULL_X, 0.47, MAST_Z], [HULL_X, 0.47, MAST_Z], 0.05, BLACK, 0.05, 14);
  b.rod([-HULL_X, 0.44, REAR], [HULL_X, 0.44, REAR], 0.042, BLACK, 0.042, 14);
  const cloth = (y) => [MAST_Z + 0.06, 0.2, 0.7, 1.2, REAR - 0.05].map((z, k) => [-0.8, -0.4, 0, 0.4, 0.8].map((x, i) => [x, y - 0.022 * Math.sin((i / 4) * Math.PI) * Math.sin((k / 4) * Math.PI), z]));
  b.add(loft(cloth(DECK)), '#20262c');
  b.add(loft(cloth(DECK - 0.012), { flip: true }), '#20262c');
  for (const s of [-1, 1]) {
    for (let z = MAST_Z + 0.15; z < REAR - 0.1; z += 0.16) b.rod([s * 0.79, DECK, z], [s * 0.86, 0.47, z + 0.08], 0.005, '#d9dcd6', 0.005, 4);
    b.add(new THREE.BoxGeometry(0.05, 0.008, 1.5), GREY, { pos: [s * 0.3, DECK + 0.03, 0.75] });
    // Haubans, pattes d'oie de l'étai et du bout-dehors.
    b.rod([s * 0.95, 0.47, 0.42], mastAt(HOUNDS), 0.005, STEEL, 0.005, 5);
    b.rod([s * HULL_X, 0.52, BOW + 0.16], JIB_TACK, 0.005, STEEL, 0.005, 5);
    b.rod([s * HULL_X, 0.52, BOW + 0.16], [0, 0.915, -2.98], 0.004, STEEL, 0.004, 5);
    // Filoirs de foc et taquets.
    b.add(new THREE.BoxGeometry(0.05, 0.03, 0.1), BLACK, { pos: [s * 0.52, 0.53, MAST_Z] });
    decal(b, s);
  }
  // Bout-dehors noir, avaleur et chaussette où se range le spi.
  b.rod([0, 0.5, MAST_Z], POLE_TIP, 0.03, BLACK, 0.024, 12);
  b.add(new THREE.SphereGeometry(0.03, 8, 6), GREY, { pos: POLE_TIP });
  b.add(new THREE.TorusGeometry(0.13, 0.016, 8, 20), BLACK, { pos: [0, 0.94, -2.2], scale: [1.15, 0.75, 1] });
  b.rod([0, 0.88, -2.18], [0, 0.6, -0.5], 0.075, '#23282e', 0.04, 10);
  // Pied de mât, martingale et rail d'écoute.
  b.add(new THREE.SphereGeometry(0.06, 14, 10), GREY, { pos: [0, 0.52, MAST_Z] });
  b.rod([0, 0.47, MAST_Z], [0, 0.32, MAST_Z], 0.012, STEEL);
  for (const s of [-1, 1]) b.rod([0, 0.32, MAST_Z], [s * 0.8, 0.45, MAST_Z], 0.006, STEEL, 0.006, 5);
  b.add(new THREE.BoxGeometry(1.5, 0.012, 0.03), STEEL, { pos: [0, 0.488, REAR] });
  b.add(new THREE.BoxGeometry(0.09, 0.035, 0.06), BLACK, { pos: [0, 0.505, REAR] });
  return b.build();
}

function rudderGeometry() {
  const b = new Builder();
  const s = new THREE.Shape();
  s.moveTo(0.03, 0.16);
  s.lineTo(0.2, 0.16);
  s.lineTo(0.21, -0.5);
  s.quadraticCurveTo(0.18, -0.62, 0.1, -0.61);
  s.quadraticCurveTo(0.04, -0.5, 0.03, -0.2);
  s.closePath();
  b.add(new THREE.ExtrudeGeometry(s, { depth: 0.016, bevelEnabled: true, bevelSize: 0.007, bevelThickness: 0.005, bevelSegments: 2, curveSegments: 8 }), '#eef0ec', { pos: [0.008, 0, 0], rot: [0, -Math.PI / 2, 0] });
  b.add(new THREE.BoxGeometry(0.06, 0.32, 0.12), BLACK, { pos: [0, 0.27, 0.09] });
  b.rod([0, 0.42, 0.1], [0, 0.52, -0.55], 0.018, BLACK, 0.015);
  return b.build();
}

function barGeometry() {
  return new Builder().rod([-HULL_X, 0, 0], [HULL_X, 0, 0], 0.014, BLACK, 0.014, 10).build();
}

function mast() {
  const b = new Builder();
  b.add(new THREE.CylinderGeometry(0.036, 0.046, MAST_TOP, 16), BLACK, { pos: [0, MAST_TOP / 2, 0], scale: [0.8, 1, 1.35] });
  b.add(new THREE.SphereGeometry(0.04, 10, 8), GREY, { pos: [0, MAST_TOP, 0] });
  b.rod([-0.38, 2.7, 0.05], [0.38, 2.7, 0.05], 0.011, BLACK);
  b.rod([0, MAST_TOP, 0], [0, MAST_TOP + 0.26, 0], 0.004, GREY, 0.003, 5);
  return { geometry: b.build(), top: MAST_TOP };
}

/** Pas de bôme : une simple ferrure au point d'amure et la têtière d'écoute au point d'écoute. */
function boom() {
  const b = new Builder();
  b.add(new THREE.TorusGeometry(0.05, 0.012, 6, 14), GREY, { pos: [0, 0.02, 0.01], rot: [Math.PI / 2, 0, 0] });
  b.add(new THREE.BoxGeometry(0.03, 0.09, 0.07), GREY, { pos: [0, 0.27, 2.36] });
  return b.build();
}

export const topazModel = {
  geometry: () => ({ hull: hullGeometry(), interior: detailGeometry(), rudder: rudderGeometry(), bar: barGeometry() }),
  mast,
  boom,
  sail: 'topaz',
  jib: { sail: 'topazJib', tack: JIB_TACK, head: mastAt(HOUNDS).map((v, i) => v - (i === 2 ? 0.05 : 0)), lead: [0.52, 0.56, MAST_Z] },
  spi: { look: 'black', cut: 'topaz', tack: [0, 0.97, -3.18], head: mastAt(5.5).map((v, i) => v - (i === 2 ? 0.06 : 0)), bag: [0, 0.9, -2.2], size: 0.85, clew: [-0.75, -1.4], foot: 0.45, lead: [0.92, 0.5, 1.3], pole: false },
  scale: 1.85,
  half: 2,
  wake: WAKES.topaz,
  beam: 0.96,
  hullX: HULL_X, // la coque sous le vent reste dans l'eau quand l'autre se lève
  mastZ: MAST_Z,
  mastY: MAST_Y,
  rake: RAKE,
  boomY: 0.3,
  rudderZ: BOW + LENGTH + 0.02,
  sheet: { reach: 2.34, floor: [0, 0.53, REAR], hand: [0.55, 0.8, 1.0], end: 2.34, bridle: [0, 0.53, REAR], drop: Math.sin(RAKE) * 2.34 - 0.24 },
  tiller: { length: 0.55, y: 0.52, hand: [0.62, 0.72, 1.5] },
  cleat: [0, 0.52, 0.1],
  seat: { x: 0.95, y: 0.44, z: 1.12, flat: true },
  trapeze: { foot: [1.06, 0.47], wire: mastAt(HOUNDS - 0.1) },
  crew: { seat: { x: 0.95, y: 0.45, z: 0.42, flat: true }, sheet: [[0.6, 0.78, 0.5], [0.62, 0.8, 0.2]] },
};
