// Modèle 3D du Fusion Plus : coque moulée à tableau ouvert, cockpit autovideur, foc.
// Longueur, largeur et surfaces de voile d'après la fiche ; le reste d'après photos.
import * as THREE from 'three';
import { WAKES } from './wake.js';
import { Builder, loft } from './geometry.js';
import { clamp, damp, lerp } from './util.js';

const LENGTH = 3.6;
const BOW = -LENGTH / 2;
const FLOOR = 0.155; // plancher du cockpit, au-dessus de la flottaison
const MAST_T = 0.33; // position du mât, 0 = étrave

// [abscisse 0=étrave 1=tableau, demi-bau livet, demi-largeur fond, hauteur fond, hauteur livet]
// Étrave droite et franche, avant en V, arrière large et plat.
const LINES = [
  [0.0, 0.075, 0.012, -0.03, 0.455],
  [0.03, 0.17, 0.03, -0.055, 0.458],
  [0.1, 0.325, 0.11, -0.08, 0.455],
  [0.22, 0.51, 0.27, -0.1, 0.44],
  [0.38, 0.655, 0.42, -0.112, 0.42],
  [0.55, 0.72, 0.5, -0.108, 0.4],
  [0.75, 0.722, 0.52, -0.08, 0.385],
  [0.9, 0.695, 0.51, -0.05, 0.375],
  [1.0, 0.655, 0.49, -0.025, 0.36],
];

function lineAt(t) {
  let i = 0;
  while (i < LINES.length - 2 && LINES[i + 1][0] < t) i++;
  const p0 = LINES[Math.max(0, i - 1)];
  const p1 = LINES[i];
  const p2 = LINES[i + 1];
  const p3 = LINES[Math.min(LINES.length - 1, i + 2)];
  const d = p2[0] - p1[0];
  const u = (t - p1[0]) / d;
  const f = (k) => {
    const m1 = ((p2[k] - p0[k]) / (p2[0] - p0[0])) * d;
    const m2 = ((p3[k] - p1[k]) / (p3[0] - p1[0])) * d;
    const u2 = u * u;
    const u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * p1[k] + (u3 - 2 * u2 + u) * m1 + (-2 * u3 + 3 * u2) * p2[k] + (u3 - u2) * m2;
  };
  return { hb: f(1), fb: f(2), yb: f(3), yg: f(4) };
}

const zAt = (t) => BOW + t * LENGTH;
const tAt = (z) => (z - BOW) / LENGTH;
const ease = (a, b, x) => { const u = clamp((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };

/** Demi-section extérieure, de la quille au livet : bouchain, flanc creusé, puis large rebord moulé. */
function outer(t) {
  const { hb, fb, yb, yg } = lineAt(t);
  const keel = 0.035 * (1 - ease(0.15, 0.6, t));
  const step = 0.05 * ease(0.06, 0.3, t) * (1 - 0.45 * ease(0.82, 1, t)); // retrait sous le rebord
  const pts = [[0, yb - keel], [fb * 0.5, yb - keel * 0.4], [fb * 0.92, yb + 0.004], [fb, yb + 0.018]];
  const lip = yg - lerp(0.1, 0.125, ease(0.1, 0.5, t)); // bas du rebord
  const under = hb - 0.022 - step;
  for (const k of [0.03, 0.25, 0.45, 0.48, 0.72, 0.97, 1]) {
    // Une nervure court à mi-flanc, comme sur la coque moulée.
    const rib = k > 0.46 ? 0.012 * ease(0.05, 0.2, t) : 0;
    pts.push([lerp(fb, under, k ** 0.7) + rib * (1 - k) * 1.6, lerp(yb + 0.018, lip, k)]);
  }
  pts.push([hb - 0.012, lip + 0.014], [hb - 0.004, lip + 0.026], [hb, lerp(lip, yg, 0.6)], [hb - 0.001, yg - 0.018], [hb - 0.008, yg]);
  return pts;
}

/** Demi-section du pont, de l'axe au livet : plage avant en légère cuvette, puis cockpit creusé. */
function deck(t) {
  const { hb: beam, yg } = lineAt(t);
  const hb = beam - 0.008;
  const open = ease(0.375, 0.435, t);
  const end = ease(0.93, 1, t); // les boudins s'arrondissent vers le tableau
  const side = Math.min(0.235, hb * 0.38);
  const inner = hb - side;
  const top = yg + 0.034 - 0.022 * end;
  const well = yg - 0.02 * ease(0.03, 0.12, t) + 0.018 * ease(0.24, 0.3, t); // plage avant
  const foot = Math.max(inner - 0.15, inner * 0.4);
  const y = (closed, cockpit) => lerp(closed, cockpit, open);
  const rise = (k) => lerp(FLOOR, top - 0.012, k);
  const at = (k) => lerp(foot, inner, k);
  return [
    [0, y(well + 0.006, FLOOR + 0.01)],
    [foot * 0.5, y(well + 0.004, FLOOR + 0.004)],
    [foot * 0.92, y(well, FLOOR)],
    [at(0.12), y(well, rise(0.05))],
    [at(0.34), y(well + 0.002, rise(0.24))],
    [at(0.6), y(well + 0.004, rise(0.58))],
    [at(0.82), y(lerp(well, top, 0.3), rise(0.86))],
    [inner, y(lerp(well, top, 0.86), rise(1))],
    [inner + side * 0.22, top],
    [inner + side * 0.55, top + 0.004],
    [inner + side * 0.82, top - 0.006],
    [inner + side * 0.95, yg + 0.014],
    [hb, yg],
  ];
}

/** Hauteur du pont à une abscisse z et un écart x donnés. */
function deckY(x, z) {
  const pts = deck(tAt(z));
  const a = Math.abs(x);
  for (let i = 1; i < pts.length; i++) if (a <= pts[i][0]) return lerp(pts[i - 1][1], pts[i][1], (a - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0] || 1));
  return pts.at(-1)[1];
}

const mirror = (half, t) => {
  const pts = [];
  for (let i = half.length - 1; i > 0; i--) pts.push([-half[i][0], half[i][1], zAt(t)]);
  for (const [x, y] of half) pts.push([x, y, zAt(t)]);
  return pts;
};
const stations = (n, a = 0, b = 1) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);

/** Bossage moulé : sections rectangulaires arrondies le long de z. [z, demi-largeur, bas, haut] */
function boss(rows) {
  const ring = ([z, w, y0, y1]) => Array.from({ length: 17 }, (_, i) => {
    const a = (i / 16) * Math.PI;
    const c = Math.cos(a);
    const s = Math.sin(a);
    return [Math.sign(c) * Math.abs(c) ** 0.45 * w * (1.18 - 0.18 * s), lerp(y0, y1, s ** 0.5), z];
  });
  return loft(rows.map(ring), { flip: true });
}

function hullGeometry() {
  const b = new Builder();
  const ts = [0, 0.006, 0.015, 0.03, 0.06, ...stations(9, 0.09, 0.36), ...stations(9, 0.372, 0.44), ...stations(20, 0.47, 0.93), 0.95, 0.97, 0.985, 1];
  b.add(loft(ts.map((t) => mirror(outer(t), t)), { flip: true }), '#ffffff');
  b.add(loft(ts.map((t) => mirror(deck(t), t))), '#ffffff');
  // Étrave et tableau : une bande tendue entre la coque et le pont.
  const strip = (half, n) => { // même nombre de points des deux côtés
    const out = [];
    for (let i = 0; i <= n; i++) {
      const f = (i / n) * (half.length - 1);
      const k = Math.min(half.length - 2, Math.floor(f));
      out.push([lerp(half[k][0], half[k + 1][0], f - k), lerp(half[k][1], half[k + 1][1], f - k)]);
    }
    return out;
  };
  for (const [t, flip] of [[0, false], [1, true]]) b.add(loft([mirror(strip(outer(t), 24), t), mirror(strip(deck(t), 24), t)], { flip }), '#ffffff');
  // Puits de dérive, dans le prolongement du pied de mât.
  b.add(boss([[-0.46, 0.13, 0.1, 0.36], [-0.4, 0.125, 0.1, 0.355], [-0.1, 0.105, 0.1, 0.325], [0.1, 0.1, 0.1, 0.31], [0.19, 0.095, 0.1, 0.295], [0.215, 0.085, 0.1, 0.24], [0.23, 0.07, 0.1, 0.11]]), '#ffffff');
  // Bossage arrière qui porte le safran.
  b.add(boss([[1.42, 0.05, 0.1, 0.128], [1.5, 0.075, 0.1, 0.17], [1.6, 0.11, 0.1, 0.27], [1.7, 0.14, 0.09, 0.315], [1.79, 0.15, 0.06, 0.315], [1.808, 0.14, 0.05, 0.29], [1.812, 0.02, 0.1, 0.15]]), '#ffffff');
  return b.build();
}

/** Poignée noire moulée, posée sur le bord de la coque. */
function handle(b, z, side, color) {
  const rim = (zz) => { const { hb, yg } = lineAt(tAt(zz)); return new THREE.Vector3(side * (hb - 0.022), yg + 0.026, zz); };
  const [a, c] = [rim(z - 0.15), rim(z + 0.15)];
  const mid = rim(z).add(new THREE.Vector3(0, 0.028, 0));
  b.add(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, mid, c), 12, 0.019, 7), color);
  for (const p of [a, c]) b.add(new THREE.BoxGeometry(0.04, 0.034, 0.055), color, { pos: [p.x, p.y - 0.004, p.z], rot: [0, Math.atan2(c.x - a.x, c.z - a.z), 0] });
}

function detailGeometry() {
  const b = new Builder();
  const DARK = '#191e24';
  const GREY = '#59646e';
  const ALUMINIUM = '#98a1a6';
  const ROPE = '#23282e';
  const mastZ = zAt(MAST_T);
  for (const s of [-1, 1]) {
    handle(b, -1.5, s, DARK);
    handle(b, 1.6, s, DARK);
    // Coussinets noirs collés sur le flanc intérieur du cockpit.
    const { hb } = lineAt(tAt(0.3));
    const x = hb - 0.29;
    b.add(new THREE.BoxGeometry(0.07, 0.014, 0.42), DARK, { pos: [s * x, deckY(x, 0.3) + 0.004, 0.3], rot: [0, 0, s * 0.95] });
    // Filoir de foc et taquet.
    b.add(new THREE.BoxGeometry(0.05, 0.022, 0.09), DARK, { pos: [s * 0.5, deckY(0.5, -0.3) + 0.01, -0.3] });
    b.add(new THREE.TorusGeometry(0.02, 0.007, 5, 12), GREY, { pos: [s * 0.5, deckY(0.5, -0.3) + 0.035, -0.3], rot: [0, Math.PI / 2, 0] });
    // Pontets noirs sur les boudins.
    for (const z of [-0.95, 0.75, 1.3]) {
      const bx = lineAt(tAt(z)).hb - 0.07;
      b.add(new THREE.CylinderGeometry(0.014, 0.014, 0.01, 10), DARK, { pos: [s * bx, deckY(bx, z) + 0.004, z] });
    }
    // Patte-d'oie d'écoute, d'un coin du tableau à l'autre.
    b.rod([s * 0.5, 0.41, 1.5], [0, 0.44, 1.46], 0.005, ROPE, 0.005, 5);
    // Haubanage de la sangle de rappel.
    b.rod([s * 0.03, 0.25, 0.98], [s * 0.2, FLOOR + 0.04, 1.36], 0.004, ROPE, 0.004, 5);
  }
  // Poulie bleue de la patte-d'oie.
  b.add(new THREE.CylinderGeometry(0.03, 0.03, 0.024, 14), '#1f4fb0', { pos: [0, 0.475, 1.46], rot: [0, 0, Math.PI / 2] });
  // Sangle de rappel centrale, tendue du puits de dérive vers l'arrière.
  const strap = [[0.2, 0.305], [0.3, 0.275], [0.6, 0.235], [0.98, 0.25]];
  b.add(loft(strap.map(([z, y]) => [[-0.04, y, z], [0.04, y, z]])), DARK);
  b.add(loft(strap.map(([z, y]) => [[-0.04, y - 0.012, z], [0.04, y - 0.012, z]]), { flip: true }), DARK);
  // Plaque noire en losange autour du pied de mât.
  const plate = [[-0.27, 0.015], [-0.2, 0.05], [-0.08, 0.115], [0.02, 0.125], [0.1, 0.1], [0.12, 0.07]];
  b.add(loft(plate.map(([dz, w]) => { const y = deckY(w, mastZ + dz) + 0.012; return [[-w, y, mastZ + dz], [0, y + 0.004, mastZ + dz], [w, y, mastZ + dz]]; })), DARK);
  b.add(new THREE.CylinderGeometry(0.05, 0.058, 0.035, 20), '#0f1317', { pos: [0, deckY(0, mastZ) + 0.022, mastZ] });
  // Élastiques croisés sur la plage avant.
  const tie = (x, z) => [x, deckY(x, z) + 0.014, z];
  for (const [p, q] of [[[-0.24, -0.98], [0.15, -1.32]], [[0.24, -0.98], [-0.15, -1.32]], [[-0.24, -0.98], [0.24, -0.98]], [[-0.15, -1.32], [0.15, -1.32]]]) b.rod(tie(...p), tie(...q), 0.004, ROPE, 0.004, 5);
  // Bout de remorquage rouge.
  const red = [[0.06, -1.1], [0.1, -1.3], [0.03, -1.5], [0, -1.72]].map(([x, z]) => new THREE.Vector3(x, deckY(x, z) + 0.012, z));
  b.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(red), 20, 0.007, 5), '#c02a2a');
  b.add(new THREE.TorusGeometry(0.018, 0.006, 6, 12), GREY, { pos: [0, 0.485, -1.74] });
  // Poulie-winch d'écoute au bout du puits.
  b.add(new THREE.CylinderGeometry(0.042, 0.042, 0.036, 18), DARK, { pos: [0, 0.35, 0.13], rot: [0, 0, Math.PI / 2] });
  b.add(new THREE.CylinderGeometry(0.018, 0.018, 0.04, 10), GREY, { pos: [0, 0.35, 0.13], rot: [0, 0, Math.PI / 2] });
  b.add(new THREE.BoxGeometry(0.1, 0.014, 0.14), DARK, { pos: [0, 0.312, 0.12] });
  // Dérive sabre en aluminium : la tête dépasse du puits.
  b.add(new THREE.BoxGeometry(0.044, 0.016, 0.36), DARK, { pos: [0, 0.345, -0.18] });
  const board = new THREE.Shape();
  board.moveTo(-0.13, 0.46);
  board.lineTo(0.13, 0.46);
  board.lineTo(0.13, -0.86);
  board.quadraticCurveTo(0.11, -0.94, 0, -0.94);
  board.quadraticCurveTo(-0.12, -0.93, -0.13, -0.84);
  board.closePath();
  b.add(new THREE.ExtrudeGeometry(board, { depth: 0.016, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.005, bevelSegments: 2, curveSegments: 8 }), ALUMINIUM, { pos: [0.008, 0, -0.18], rot: [0, -Math.PI / 2, 0] });
  b.add(new THREE.BoxGeometry(0.05, 0.03, 0.27), DARK, { pos: [0, 0.465, -0.18] });
  // Ferrure de safran.
  b.add(new THREE.BoxGeometry(0.1, 0.17, 0.03), GREY, { pos: [0, 0.2, 1.815] });
  return b.build();
}

function rudderGeometry() {
  const b = new Builder();
  const DARK = '#191e24';
  // Pale en aluminium, tête noire percée de ronds clairs, barre noire.
  const s = new THREE.Shape();
  s.moveTo(0.05, 0.1);
  s.lineTo(0.25, 0.1);
  s.lineTo(0.25, -0.56);
  s.quadraticCurveTo(0.23, -0.63, 0.15, -0.63);
  s.quadraticCurveTo(0.06, -0.62, 0.05, -0.52);
  s.closePath();
  b.add(new THREE.ExtrudeGeometry(s, { depth: 0.014, bevelEnabled: true, bevelSize: 0.007, bevelThickness: 0.004, bevelSegments: 2, curveSegments: 8 }), '#98a1a6', { pos: [0.007, 0, 0], rot: [0, -Math.PI / 2, 0] });
  const head = new THREE.Shape();
  head.moveTo(0, 0.42);
  head.lineTo(0.14, 0.42);
  head.quadraticCurveTo(0.27, 0.34, 0.29, 0.12);
  head.quadraticCurveTo(0.27, -0.03, 0.13, -0.05);
  head.lineTo(0.02, 0.02);
  head.closePath();
  b.add(new THREE.ExtrudeGeometry(head, { depth: 0.056, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.006, bevelSegments: 2, curveSegments: 10 }), DARK, { pos: [0.028, 0, 0], rot: [0, -Math.PI / 2, 0] });
  for (const [z, y] of [[0.1, 0.05], [0.2, 0.07], [0.22, 0.18]]) b.add(new THREE.CylinderGeometry(0.018, 0.018, 0.074, 14), '#c9cfd2', { pos: [0, y, z], rot: [0, 0, Math.PI / 2] });
  b.add(new THREE.BoxGeometry(0.042, 0.04, 1.06), DARK, { pos: [0, 0.445, -0.4], rot: [0.02, 0, 0] });
  b.add(new THREE.SphereGeometry(0.02, 8, 6), GREY_JOINT, { pos: [0, 0.475, -0.9] });
  return b.build();
}
const GREY_JOINT = '#59646e';

/** Couvercle invisible contre l'eau : il descend jusqu'au plancher à l'arrière, car le tableau est ouvert. */
function lidGeometry() {
  return loft(stations(24, 0.38, 1).map((t) => {
    const { hb, yg } = lineAt(t);
    const w = hb - 0.17;
    const y = lerp(yg - 0.02, FLOOR + 0.004, ease(0.45, 1, t));
    return [[-w, y, zAt(t)], [0, y, zAt(t)], [w, y, zAt(t)]];
  }), { flip: true });
}

const ALU = '#c3cbd1';
const MAST_TOP = 5.02; // au-dessus du pied, posé sur le pont
const BOOM_Y = 0.74; // au-dessus du pied de mât

function mast() {
  const b = new Builder();
  b.rod([0, -0.02, 0], [0, 1.4, 0], 0.034, ALU, 0.032, 16);
  b.rod([0, 1.4, 0], [0, MAST_TOP, 0], 0.032, ALU, 0.017, 14);
  // Colliers noirs : la voile s'enroule en tournant le mât.
  b.add(new THREE.CylinderGeometry(0.043, 0.043, 0.05, 18), '#191e24', { pos: [0, BOOM_Y - 0.01, 0] });
  b.add(new THREE.CylinderGeometry(0.037, 0.037, 0.022, 18), '#191e24', { pos: [0, BOOM_Y - 0.09, 0] });
  b.add(new THREE.SphereGeometry(0.024, 10, 8), '#20272e', { pos: [0, MAST_TOP, 0] });
  b.rod([0, MAST_TOP, 0], [0, MAST_TOP + 0.28, 0], 0.004, '#20272e', 0.003, 5);
  return { geometry: b.build(), top: MAST_TOP };
}

function boom() {
  const b = new Builder();
  b.rod([0, 0, 0.03], [0, 0.02, 2.24], 0.028, ALU, 0.026, 14);
  b.add(new THREE.SphereGeometry(0.03, 8, 6), '#20272e', { pos: [0, 0.02, 2.25] });
  // Poulies bleues sous la bôme.
  for (const z of [0.8, 2.1]) {
    b.add(new THREE.CylinderGeometry(0.026, 0.026, 0.02, 14), '#1f4fb0', { pos: [0, -0.062, z], rot: [0, 0, Math.PI / 2] });
    b.rod([0, -0.045, z], [0, 0.015, z], 0.007, '#20272e');
  }
  // L'écoute court sous la bôme, d'une poulie à l'autre.
  b.rod([0, -0.05, 0.8], [0, -0.05, 2.1], 0.005, '#23282e', 0.005, 5);
  // Hale-bas.
  b.rod([0, -0.52, 0.04], [0, 0, 0.55], 0.007, '#d9dcd6', 0.007, 5);
  return b.build();
}

// Étai : de l'étrave à mi-mât. Le foc pivote autour.
const TACK = new THREE.Vector3(0, 0.51, -1.73);
const HEAD = new THREE.Vector3(0, 3.55, -0.51);

/** Foc : sa voile est décrite le long de l'étai puis inclinée avec lui. */
export class Jib {
  /** @param spec {tack, head, lead} dans le repère du bateau ; par défaut, ceux du Fusion */
  constructor(sail, spec = null) {
    const tack = spec ? new THREE.Vector3(...spec.tack) : TACK;
    const head = spec ? new THREE.Vector3(...spec.head) : HEAD;
    this.fair = spec?.lead ?? [0.5, 0.49, -0.3];
    this.sail = sail;
    this.group = new THREE.Group();
    this.group.position.copy(tack);
    this.group.rotation.x = Math.atan2(head.z - tack.z, head.y - tack.y);
    this.swing = new THREE.Group();
    this.swing.add(sail.group);
    const b = new Builder();
    b.rod([0, -0.08, 0], [0, head.distanceTo(tack), 0], 0.006, '#aeb8c0', 0.006, 6);
    this.stay = new THREE.Mesh(b.build(), new THREE.MeshStandardMaterial({ color: '#aeb8c0', roughness: 0.4, metalness: 0.5 }));
    this.group.add(this.swing, this.stay);
    if (spec?.roll) {
      // Foc enroulé : un boudin effilé autour de l'étai, sous sa bande anti-UV.
      const r = new Builder();
      const L = head.distanceTo(tack);
      r.rod([0, 0.1, 0], [0, L * 0.3, 0], 0.062, spec.roll, 0.07, 10);
      r.rod([0, L * 0.3, 0], [0, L * 0.97, 0], 0.07, spec.roll, 0.022, 10);
      this.roll = new THREE.Mesh(r.build(), new THREE.MeshStandardMaterial({ color: spec.roll, roughness: 0.8 }));
      this.roll.castShadow = true;
      this.roll.visible = false;
      this.group.add(this.roll);
    }
    this.clew = new THREE.Vector3();
    this.lead = new THREE.Vector3();
    this.angle = 0;
  }

  /** @param wind mêmes réglages que la grand-voile, @param boom angle de bôme */
  update(dt, wind, boom, furl = 0) {
    if (this.roll) {
      this.roll.visible = furl > 0.02;
      this.roll.scale.set(0.3 + 0.7 * furl, 1, 0.3 + 0.7 * furl);
      this.sail.group.visible = furl < 0.98;
      this.swing.scale.set(1, 1, Math.max(0.02, 1 - furl));
    }
    const want = Math.sign(boom || wind.lee) * clamp(0.2 + Math.abs(boom) * 0.62, 0.2, 1);
    this.angle = damp(this.angle, want, 7, dt);
    this.swing.rotation.y = this.angle;
    this.sail.update(dt, wind);
    this.group.updateMatrix();
    this.swing.updateMatrix();
    this.sail.corner(this.clew).applyMatrix4(this.swing.matrix).applyMatrix4(this.group.matrix);
    this.lead.set(Math.sign(this.angle || 1) * this.fair[0], this.fair[1], this.fair[2]);
  }

  dispose() {
    this.sail.dispose();
    this.roll?.geometry.dispose();
    this.roll?.material.dispose();
    this.stay.geometry.dispose();
    this.stay.material.dispose();
  }
}

export const fusionModel = {
  geometry: () => ({ hull: hullGeometry(), interior: detailGeometry(), rudder: rudderGeometry(), lid: lidGeometry() }),
  mast,
  boom,
  sail: 'fusion',
  jib: true,
  spi: true,
  scale: 1.5, // recul des caméras par rapport à l'Optimist
  half: 1.5,
  wake: WAKES.fusion,
  beam: 0.65,
  mastZ: BOW + MAST_T * LENGTH,
  mastY: 0.45,
  rake: 0.05,
  boomY: BOOM_Y,
  rudderZ: 1.83,
  sheet: { reach: 0.8, floor: [0, 0.38, 0.13], hand: [0.33, 0.6, 0.62], end: 2.1, bridle: [0, 0.49, 1.46] },
  tiller: { length: 0.9, y: 0.475, hand: [0.36, 0.55, 0.86] },
  seat: { x: 0.6, y: 0.41, z: 0.78 },
  crew: { seat: { x: 0.6, y: 0.42, z: 0.12 }, sheet: [[0.32, 0.62, 0.1], [0.34, 0.64, -0.04]] },
};

