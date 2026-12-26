// Modèle 3D du Birdyfish : coque de scow à tableau ouvert, deux foils latéraux et un safran porteur.
// Longueur, largeurs, tirant d'eau, mât et surfaces de voile d'après le constructeur ; formes d'après ses photos.
import * as THREE from 'three';
import { WAKES } from './wake.js';
import { Builder, loft } from './geometry.js';
import { clamp, lerp } from './util.js';

const LENGTH = 4.7;
const BOW = -LENGTH / 2;
const FLOOR = 0.13; // plancher du cockpit
const MAST_T = 0.46;
const PINK = '#e0207c';
const BLACK = '#15191d';
const GREY = '#59646e';
const STEEL = '#b9c1c6';

// [abscisse 0=étrave 1=tableau, demi-bau livet, demi-largeur au bouchain, hauteur fond, bouchain, livet]
// Étrave fine et relevée au-dessus de l'eau, dessous très arrondi, arrière large et plat.
const LINES = [
  [0, 0.075, 0.03, 0.4, 0.43, 0.535],
  [0.04, 0.19, 0.09, 0.32, 0.37, 0.535],
  [0.12, 0.37, 0.22, 0.19, 0.27, 0.525],
  [0.25, 0.61, 0.42, 0.035, 0.15, 0.505],
  [0.4, 0.8, 0.58, -0.065, 0.07, 0.485],
  [0.58, 0.915, 0.68, -0.095, 0.04, 0.465],
  [0.78, 0.94, 0.7, -0.07, 0.06, 0.45],
  [0.92, 0.915, 0.68, -0.025, 0.1, 0.455],
  [1, 0.87, 0.64, 0.01, 0.13, 0.465],
];

function lineAt(t) {
  let i = 0;
  while (i < LINES.length - 2 && LINES[i + 1][0] < t) i++;
  const at = (n) => LINES[clamp(n, 0, LINES.length - 1)];
  const [p, a, b, q] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
  const d = b[0] - a[0];
  const u = (t - a[0]) / d;
  const f = (k) => {
    const m1 = ((b[k] - p[k]) / (b[0] - p[0])) * d;
    const m2 = ((q[k] - a[k]) / (q[0] - a[0])) * d;
    return (2 * u ** 3 - 3 * u * u + 1) * a[k] + (u ** 3 - 2 * u * u + u) * m1 + (3 * u * u - 2 * u ** 3) * b[k] + (u ** 3 - u * u) * m2;
  };
  return { hb: f(1), cb: f(2), yb: f(3), yc: f(4), yg: f(5) };
}

const zAt = (t) => BOW + t * LENGTH;
const tAt = (z) => (z - BOW) / LENGTH;
const ease = (a, b, x) => { const u = clamp((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };

/** Demi-section extérieure : fond en V très ouvert, bouchain marqué, flanc évasé, arête du livet. */
function outer(t) {
  const { hb, cb, yb, yc, yg } = lineAt(t);
  const pts = [[0, yb], [cb * 0.5, lerp(yb, yc, 0.24)], [cb * 0.94, lerp(yb, yc, 0.86)], [cb, yc], [cb + 0.004, yc + 0.012]];
  const lip = yg - 0.075;
  for (const k of [0.15, 0.4, 0.7, 1]) pts.push([lerp(cb, hb - 0.012, k ** 0.85), lerp(yc + 0.012, lip, k)]);
  pts.push([hb - 0.002, lip + 0.018], [hb, yg - 0.02], [hb - 0.008, yg]);
  return pts;
}

/** Demi-section du pont : plage avant bombée, puis grand cockpit creusé, ouvert à l'arrière. */
function deck(t) {
  const { hb: beam, yg } = lineAt(t);
  const hb = beam - 0.008;
  const open = ease(0.475, 0.545, t);
  const side = Math.min(0.36, hb * 0.42);
  const inner = hb - side;
  const crown = 0.05 * ease(0, 0.2, t) * (1 - 0.6 * open);
  const foot = inner - 0.16;
  const top = (x) => yg + crown * (1 - (x / hb) ** 2) + 0.004;
  const y = (x, cockpit) => lerp(top(x), cockpit, open);
  const rows = [[0, FLOOR + 0.006], [foot * 0.5, FLOOR + 0.003], [foot * 0.96, FLOOR]];
  const pts = rows.map(([x, c]) => [x, y(x, c)]);
  for (const [k, h] of [[0.1, 0.03], [0.35, 0.2], [0.62, 0.55], [0.86, 0.9], [1, 1]]) {
    const x = lerp(foot, inner, k);
    pts.push([x, y(x, lerp(FLOOR, top(inner), h))]);
  }
  for (const k of [0.15, 0.5, 0.85]) pts.push([inner + side * k, top(inner + side * k)]);
  pts.push([hb, yg]);
  return pts;
}

/** Hauteur du pont à une abscisse z et un écart x donnés. */
function deckY(x, z) {
  const pts = deck(tAt(z));
  const a = Math.abs(x);
  for (let i = 1; i < pts.length; i++) if (a <= pts[i][0]) return lerp(pts[i - 1][1], pts[i][1], (a - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0] || 1));
  return pts.at(-1)[1];
}

/** Écart du flanc à une hauteur donnée. */
function flankX(y, z) {
  const pts = outer(tAt(z));
  for (let i = 4; i < pts.length; i++) if (y <= pts[i][1]) return lerp(pts[i - 1][0], pts[i][0], (y - pts[i - 1][1]) / (pts[i][1] - pts[i - 1][1] || 1));
  return pts.at(-1)[0];
}

const mirror = (half, t) => [...half.slice(1).reverse().map(([x, y]) => [-x, y, zAt(t)]), ...half.map(([x, y]) => [x, y, zAt(t)])];
const resample = (half, n) => Array.from({ length: n + 1 }, (_, i) => {
  const f = (i / n) * (half.length - 1);
  const k = Math.min(half.length - 2, Math.floor(f));
  return [lerp(half[k][0], half[k + 1][0], f - k), lerp(half[k][1], half[k + 1][1], f - k)];
});
const stations = (n, a = 0, b = 1) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);

function hullGeometry() {
  const b = new Builder();
  const ts = [0, 0.008, 0.02, 0.04, ...stations(16, 0.07, 0.46), ...stations(8, 0.475, 0.55), ...stations(14, 0.58, 0.97), 0.985, 1];
  b.add(loft(ts.map((t) => mirror(outer(t), t)), { flip: true }), '#ffffff');
  b.add(loft(ts.map((t) => mirror(deck(t), t))), '#ffffff');
  for (const [t, flip] of [[0, false], [1, true]]) b.add(loft([mirror(resample(outer(t), 24), t), mirror(resample(deck(t), 24), t)], { flip }), '#ffffff');
  return b.build();
}

/**
 * Pale profilée tendue le long d'un chemin vu de face. path : [x, y, corde, recul du bord d'attaque].
 * Profil symétrique, bord d'attaque rond vers l'avant.
 */
function blade(b, path, z, thick, color) {
  const profile = [[0, 0], [0.04, 0.55], [0.15, 0.92], [0.35, 1], [0.65, 0.68], [1, 0.05], [0.65, -0.68], [0.35, -1], [0.15, -0.92], [0.04, -0.55]];
  const rings = path.map(([x, y, chord, back], i) => {
    const [p, q] = [path[Math.max(0, i - 1)], path[Math.min(path.length - 1, i + 1)]];
    const d = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    const [nx, ny] = [-(q[1] - p[1]) / d, (q[0] - p[0]) / d];
    return profile.map(([c, h]) => [x + nx * h * chord * thick, y + ny * h * chord * thick, z + back + c * chord]);
  });
  // Les deux sens : la pale reste pleine quel que soit le bord.
  b.add(loft(rings, { closed: true }), color);
  b.add(loft(rings, { closed: true, flip: true }), color);
}

const FOIL_Z = -0.44;
/** Foil latéral : jambe presque verticale, coude, puis plan porteur relevé vers l'extérieur jusqu'à 2,10 m de l'axe. */
const foilPath = (side) => [
  [0.6, 0.5, 0.25, 0], [0.64, 0.1, 0.25, 0], [0.7, -0.4, 0.25, 0.02], [0.75, -0.8, 0.245, 0.03], [0.79, -0.94, 0.24, 0.04],
  [0.88, -0.995, 0.23, 0.05], [1.02, -0.985, 0.22, 0.06], [1.33, -0.83, 0.205, 0.08], [1.72, -0.56, 0.18, 0.11], [2.03, -0.33, 0.13, 0.15], [2.1, -0.28, 0.05, 0.2],
].map(([x, y, c, back]) => [side * x, y, c, back]);

// Lettres en traits droits, dans une case de 1 x 1 : [x1, y1, x2, y2].
const GLYPHS = {
  B: [[0, 0, 0, 1], [0, 1, 0.8, 1], [0, 0.5, 0.8, 0.5], [0, 0, 0.8, 0], [0.8, 0, 0.8, 1]],
  I: [[0.4, 0, 0.4, 1]],
  R: [[0, 0, 0, 1], [0, 1, 0.8, 1], [0.8, 1, 0.8, 0.5], [0, 0.5, 0.8, 0.5], [0.4, 0.5, 0.8, 0]],
  D: [[0, 0, 0, 1], [0, 1, 0.6, 1], [0.6, 1, 0.8, 0.7], [0.8, 0.7, 0.8, 0.3], [0.8, 0.3, 0.6, 0], [0.6, 0, 0, 0]],
  Y: [[0, 1, 0.4, 0.5], [0.8, 1, 0.4, 0.5], [0.4, 0.5, 0.4, 0]],
  F: [[0, 0, 0, 1], [0, 1, 0.8, 1], [0, 0.5, 0.6, 0.5]],
  S: [[0.8, 1, 0, 1], [0, 1, 0, 0.5], [0, 0.5, 0.8, 0.5], [0.8, 0.5, 0.8, 0], [0.8, 0, 0, 0]],
  H: [[0, 0, 0, 1], [0.8, 0, 0.8, 1], [0, 0.5, 0.8, 0.5]],
};
function lettering(b, side) {
  const [w, h, z0, y0] = [0.062, 0.072, 1.18, 0.255];
  const at = (n, x, y) => {
    const along = (n + x) * w * 1.18;
    const z = side > 0 ? z0 + 0.62 - along : z0 + along; // se lit de gauche à droite des deux côtés
    return [side * (flankX(y0 + y * h, z) + 0.006), y0 + y * h, z];
  };
  [...'BIRDYFISH'].forEach((c, n) => GLYPHS[c].forEach(([x1, y1, x2, y2]) => b.rod(at(n, x1, y1), at(n, x2, y2), 0.0052, '#2a3138', 0.0052, 5)));
}

const RAKE = 0.1;
const MAST_Z = zAt(MAST_T);
const MAST_Y = 0.53;
const MAST_TOP = 6.62;
const BOOM_Y = 0.78;
const HOUNDS = 4.85;
const mastAt = (h, off = 0) => [0, MAST_Y + h * Math.cos(RAKE) - off * Math.sin(RAKE), MAST_Z + h * Math.sin(RAKE) + off * Math.cos(RAKE)];

function detailGeometry() {
  const b = new Builder();
  for (const s of [-1, 1]) {
    blade(b, foilPath(s), FOIL_Z, 0.062, PINK);
    // Tête de foil et son puits, sur le pont.
    b.add(new THREE.BoxGeometry(0.09, 0.03, 0.33), BLACK, { pos: [s * 0.6, deckY(0.6, FOIL_Z + 0.12) + 0.01, FOIL_Z + 0.12] });
    b.add(new THREE.BoxGeometry(0.05, 0.05, 0.2), PINK, { pos: [s * 0.6, deckY(0.6, FOIL_Z + 0.12) + 0.045, FOIL_Z + 0.12] });
    // Haubans, bas-haubans et barres de flèche.
    const chain = [s * 0.82, 0.49, MAST_Z + 0.42];
    const spread = mastAt(2.5, 0.12);
    spread[0] = s * 0.42;
    b.rod(chain, spread, 0.004, STEEL, 0.004, 5);
    b.rod(spread, mastAt(HOUNDS), 0.004, STEEL, 0.004, 5);
    b.rod(chain, mastAt(2.45), 0.004, STEEL, 0.004, 5);
    // Antidérapant gris des bancs, sangles de rappel et filoirs de foc.
    const pad = stations(6, 0.35, 1.95).map((z) => { const e = lineAt(tAt(z)).hb; return [e - 0.3, e - 0.17, e - 0.05].map((x) => [s * x, deckY(x, z) + 0.005, z]); });
    b.add(loft(pad, { flip: s < 0 }), '#c9ced1');
    const strap = [[0.15, 0.2], [0.35, 0.235], [1.6, 0.235], [1.85, 0.19]];
    b.add(loft(strap.map(([z, y]) => [[s * 0.2 - 0.03, y, z], [s * 0.2 + 0.03, y, z]])), BLACK);
    b.add(loft(strap.map(([z, y]) => [[s * 0.2 - 0.03, y - 0.008, z], [s * 0.2 + 0.03, y - 0.008, z]]), { flip: true }), BLACK);
    b.add(new THREE.BoxGeometry(0.05, 0.03, 0.09), BLACK, { pos: [s * 0.46, deckY(0.46, -0.3) + 0.015, -0.3] });
    b.rod([s * 0.62, 0.47, 2.2], [0, 0.72, 2.12], 0.005, '#23282e', 0.005, 5); // patte-d'oie d'écoute
    lettering(b, s);
  }
  b.add(new THREE.CylinderGeometry(0.03, 0.03, 0.026, 14), BLACK, { pos: [0, 0.735, 2.12], rot: [0, 0, Math.PI / 2] });
  // Pied de mât, cadène d'étai, emmagasineur du code 0 et bout de remorquage.
  b.add(new THREE.CylinderGeometry(0.055, 0.065, 0.03, 18), GREY, { pos: [0, MAST_Y + 0.012, MAST_Z] });
  b.rod([0, 0.53, -1.74], [0, 0.6, -1.72], 0.007, STEEL);
  b.add(new THREE.CylinderGeometry(0.045, 0.045, 0.05, 18), BLACK, { pos: [0, 0.6, BOW + 0.06] });
  b.rod([0, 0.53, BOW + 0.06], [0, 0.6, BOW + 0.06], 0.01, STEEL);
  // Tourelle d'écoute et ferrures de safran.
  b.rod([0, FLOOR, 0.62], [0, 0.29, 0.62], 0.02, BLACK);
  b.add(new THREE.CylinderGeometry(0.035, 0.035, 0.03, 16), BLACK, { pos: [0, 0.31, 0.62], rot: [0, 0, Math.PI / 2] });
  // Poutre du tableau : elle porte le safran.
  b.add(new THREE.BoxGeometry(0.2, 0.3, 0.07), '#eef0ec', { pos: [0, 0.2, 2.325] });
  for (const y of [0.12, 0.3]) b.add(new THREE.BoxGeometry(0.07, 0.03, 0.07), BLACK, { pos: [0, y, 2.38] });
  return b.build();
}

/** Safran en T inversé : pale rose, plan porteur en bas, tête noire et longue barre. */
function rudderGeometry() {
  const b = new Builder();
  blade(b, [[0, 0.66, 0.19, 0.03], [0, 0, 0.19, 0.03], [0, -0.6, 0.18, 0.035], [0, -0.92, 0.17, 0.04]], 0.02, 0.06, PINK);
  for (const s of [-1, 1]) blade(b, [[0, -0.9, 0.17, 0], [s * 0.2, -0.9, 0.15, 0.015], [s * 0.4, -0.895, 0.11, 0.04], [s * 0.46, -0.89, 0.04, 0.09]], 0.05, 0.06, PINK);
  b.add(new THREE.BoxGeometry(0.075, 0.36, 0.25), BLACK, { pos: [0, 0.22, 0.13] });
  b.rod([0, 0.4, 0.05], [0, 0.46, -0.98], 0.017, BLACK, 0.014);
  return b.build();
}

/** Couvercle invisible contre l'eau : au ras du plancher, car le tableau est ouvert. */
function lidGeometry() {
  return loft(stations(14, 0.53, 1).map((t) => {
    const w = lineAt(t).hb - 0.44;
    return [[-w, FLOOR + 0.004, zAt(t)], [0, FLOOR + 0.01, zAt(t)], [w, FLOOR + 0.004, zAt(t)]];
  }), { flip: true });
}

function mast() {
  const b = new Builder();
  b.add(new THREE.CylinderGeometry(0.026, 0.034, MAST_TOP, 16), BLACK, { pos: [0, MAST_TOP / 2, 0], scale: [0.85, 1, 1.25] });
  b.add(new THREE.SphereGeometry(0.03, 10, 8), GREY, { pos: [0, MAST_TOP, 0] });
  for (const s of [-1, 1]) b.rod([0, 2.5, 0], [s * 0.42, 2.5, 0.12], 0.01, BLACK, 0.008, 6);
  b.rod([0, MAST_TOP, 0], [0, MAST_TOP + 0.25, 0], 0.004, GREY, 0.003, 5);
  return { geometry: b.build(), top: MAST_TOP };
}

function boom() {
  const b = new Builder();
  b.rod([0, 0, 0.03], [0, 0.02, 2.2], 0.032, BLACK, 0.03, 14);
  b.add(new THREE.SphereGeometry(0.034, 8, 6), GREY, { pos: [0, 0.02, 2.2] });
  for (const z of [1.25, 2.12]) b.add(new THREE.CylinderGeometry(0.026, 0.026, 0.02, 14), GREY, { pos: [0, -0.055, z], rot: [0, 0, Math.PI / 2] });
  b.rod([0, -0.05, 1.25], [0, -0.05, 2.1], 0.005, '#d9dcd6', 0.005, 5);
  b.rod([0, -0.56, 0.05], [0, 0, 0.72], 0.007, '#d9dcd6', 0.007, 5); // hale-bas
  return b.build();
}

const JIB_TACK = [0, 0.6, -1.72];
const CODE_TACK = [0, 0.64, BOW + 0.06];

export const birdyfishModel = {
  geometry: () => ({ hull: hullGeometry(), interior: detailGeometry(), rudder: rudderGeometry(), lid: lidGeometry() }),
  mast,
  boom,
  sail: 'birdyfish',
  jib: { sail: 'birdyfishJib', tack: JIB_TACK, head: mastAt(HOUNDS, -0.05), lead: [0.46, 0.57, -0.3] },
  spi: { look: 'membrane', cut: 'birdyfish', clear: true, furler: true, tack: CODE_TACK, head: mastAt(5.15, -0.07), bag: CODE_TACK, size: 0.78, clew: [1.4, 1.05], foot: 0.5, lead: [0.8, 0.5, 1.5], pole: false },
  scale: 1.75,
  half: 1.95,
  wake: WAKES.birdyfish,
  beam: 0.85,
  foilX: 1.45, // écart des traces d'écume, en vol
  mastZ: MAST_Z,
  mastY: MAST_Y,
  rake: RAKE,
  boomY: BOOM_Y,
  rudderZ: 2.4,
  sheet: { reach: 1.25, floor: [0, 0.32, 0.62], hand: [0.4, 0.62, 0.85], end: 2.12, bridle: [0, 0.75, 2.12], drop: 0.12 },
  tiller: { length: 0.95, y: 0.46, hand: [0.45, 0.6, 1.25] },
  seat: { x: 0.8, y: 0.45, z: 1.15 },
  crew: { always: true, seat: { x: 0.8, y: 0.45, z: 0.5 }, sheet: [[0.44, 0.66, 0.5], [0.46, 0.68, 0.3]] },
};
