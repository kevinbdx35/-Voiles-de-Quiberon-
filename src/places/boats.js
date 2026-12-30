// Bateaux du décor : au mouillage, à terre, sur la plage et en route. Étrave vers -z, flottaison (ou sol) à y = 0.
// Formes et accastillage courants, d'après l'allure des bateaux de Port d'Orange ; aucun modèle précis n'est repris.
import * as THREE from 'three';
import { Builder, loft } from '../geometry.js';
import { headGeometry, torsoGeometry, SKINS } from '../sailor.js';
import { clamp, lerp } from '../util.js';

const ALU = '#c3cbd1';
const WIRE = '#8b949b';
const DARK = '#20272e';
const GLASS = '#26343f';
const GEL = '#e9ebe6';
const WHITE = '#ffffff';
const steps = (n, a = 0, b = 1) => Array.from({ length: n + 1 }, (_, i) => lerp(a, b, i / n));

// --- Coques ---

/**
 * Formes d'une coque. t : 0 à l'étrave, 1 au tableau.
 * sheer : hauteur du livet à l'avant, au milieu, à l'arrière ; keel : fond ; plan : finesse de l'avant ; stern : largeur du tableau ;
 * hard : 0.3 bouchain carré, 0.7 formes rondes ; rake : élancement de l'étrave.
 */
function form({ L, B, keel, sheer, plan = 0.8, stern = 0.85, hard = 0.45, rake = 0.5 }) {
  const top = (t) => sheer[1] + (sheer[0] - sheer[1]) * (1 - t) ** 2.2 + (sheer[2] - sheer[1]) * t ** 3;
  const low = (t) => keel + (top(0) - keel) * 0.8 * Math.max(0, 1 - t / 0.34) ** 2.6;
  const half = (t) => (B / 2) * Math.max(0.015, Math.sin(Math.min(1, t * 1.6) * Math.PI * 0.5) ** plan) * (t > 0.55 ? 1 - (1 - stern) * ((t - 0.55) / 0.45) ** 2 : 1);
  const rise = (t, y) => clamp((y - low(t)) / (top(t) - low(t)), 0, 1);
  return {
    L, top, low, half,
    at(t, y) {
      const k = rise(t, y);
      return [half(t) * Math.sin((k * Math.PI) / 2) ** lerp(1.15, hard, Math.min(1, t * 2)), y, -L / 2 + t * L + rake * (1 - t) ** 4 * (1 - k)];
    },
  };
}

const level = (v) => (typeof v === 'function' ? v : () => v);

/** Bande de bordé entre deux hauteurs, sur les deux bords et au tableau. */
function skin(b, F, from, to, color, { n = 14, m = 5, out = 0, t0 = 0, t1 = 1, transom = true } = {}) {
  const [lo, hi] = [level(from), level(to)];
  // Points plus serrés vers le fond, là où la section tourne.
  const y = (t, k) => { const [p, q] = [lo(t), hi(t)].map((h) => clamp(h, F.low(t), F.top(t))); return lerp(p, q, m > 2 ? k ** 1.7 : k); };
  for (const s of [-1, 1]) {
    b.add(loft(steps(n, t0 ** 0.6, t1 ** 0.6).map((r) => {
      const t = r ** (1 / 0.6);
      return steps(m).map((k) => { const [x, h, z] = F.at(t, y(t, k)); return [s * (x + out), h, z]; });
    })), color);
  }
  if (transom && t1 === 1) b.add(loft(steps(m).map((k) => { const [x, h, z] = F.at(1, y(1, k)); return [[-x - out, h, z + out], [x + out, h, z + out]]; })), color);
}

/** Œuvres vives, ligne de flottaison, bordé et liston. */
function shell(b, F, { color = WHITE, bottom = '#7d2f2a', stripe = '#274a6e', line = 0.05, rub = DARK, fine = {} } = {}) {
  if (bottom) skin(b, F, -9, line, bottom, { ...fine, m: 4 });
  if (stripe) skin(b, F, line, line + 0.07, stripe, { ...fine, m: 1 });
  skin(b, F, bottom ? line + (stripe ? 0.07 : 0) : -9, 9, color, fine);
  if (rub) skin(b, F, (t) => F.top(t) - 0.055, 9, rub, { ...fine, m: 1, out: 0.022 });
}

/** Pont bombé de t0 à t1. */
function deck(b, F, t0, t1, color, camber = 0.05, n = 7) {
  b.add(loft(steps(n, t0, t1).map((t) => {
    const [x, y, z] = F.at(t, F.top(t));
    return [-1, -0.5, 0, 0.5, 1].map((k) => [k * (x + 0.02), y + camber * (1 - k * k) * (x / F.half(0.6)) + 0.004, z]);
  })), color);
}

/** Creux du cockpit : plats-bords, flancs intérieurs, plancher et cloisons. */
function well(b, F, t0, t1, floor, { inset = 0.14, inner = GEL, sole = '#cfd3cd', n = 7 } = {}) {
  const edge = (t) => { const [x, y, z] = F.at(t, F.top(t)); const base = Math.max(floor, F.low(t) + 0.07); const i = Math.max(0.03, x - inset); return { x: x + 0.02, i, f: Math.max(0.02, Math.min(i * 0.94, F.at(t, base)[0] - 0.05)), base, y: y + 0.004, z }; };
  const list = steps(n, t0, t1).map(edge);
  for (const s of [-1, 1]) b.add(loft(list.map((e) => [[s * e.x, e.y, e.z], [s * e.i, e.y, e.z], [s * e.f, e.base, e.z]])), inner);
  b.add(loft(list.map((e) => [[-e.f, e.base, e.z], [e.f, e.base, e.z]])), sole);
  for (const e of [list[0], list[n]]) b.add(loft([[[-e.i, e.y, e.z], [e.i, e.y, e.z]], [[-e.f, e.base, e.z], [e.f, e.base, e.z]]]), inner);
}

// --- Pièces ---

const mix = (a, c, k) => a.map((v, i) => lerp(v, c[i], k));

/** Quadrilatère [bas gauche, bas droite, haut droite, haut gauche]. */
const quad = (b, color, [p, q, r, s]) => b.add(loft([[p, q], [s, r]]), color);

/** Vitre posée sur une face, un peu en avant. */
function pane(b, face, u0, u1, v0, v1, heart, color = GLASS) {
  const at = (u, v) => mix(mix(face[0], face[1], u), mix(face[3], face[2], u), v);
  const pts = [at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)].map((p) => new THREE.Vector3(...p));
  const n = pts[1].clone().sub(pts[0]).cross(pts[3].clone().sub(pts[0])).normalize();
  if (n.dot(pts[0].clone().sub(new THREE.Vector3(...heart))) < 0) n.negate();
  quad(b, color, pts.map((p) => p.addScaledVector(n, 0.012).toArray()));
}

/**
 * Cabine ou rouf : base de z0 à z1, demi-largeurs w0 et w1, parois inclinées.
 * @param side vitres latérales [[u0, u1], ...], @param front nombre de vitres du pare-brise
 */
function house(b, { z0, z1, w0, w1, y, h, front = 0.3, back = 0.05, lean = 0.08, color = WHITE, roof = color, over = 0.05, side = [], screen = 2, rear = false, v = [0.45, 0.9] }) {
  const ground = level(y);
  const base = [[-w0, ground(0), z0], [w0, ground(0), z0], [w1, ground(1), z1], [-w1, ground(1), z1]];
  const lid = [[-w0 + lean, h, z0 + front], [w0 - lean, h, z0 + front], [w1 - lean, h, z1 - back], [-w1 + lean, h, z1 - back]];
  const heart = [0, (ground(0) + h) / 2, (z0 + z1) / 2];
  const face = (i, j) => [base[i], base[j], lid[j], lid[i]];
  for (const [i, j] of [[0, 1], [1, 2], [2, 3], [3, 0]]) quad(b, color, face(i, j));
  // Toit légèrement bombé, qui déborde.
  b.add(loft([0, 0.5, 1].map((k) => [-1, -0.5, 0, 0.5, 1].map((x) => [x * (lerp(w0, w1, k) - lean + over), h + 0.05 * (1 - x * x) + 0.02, lerp(z0 + front - over * 1.6, z1 - back + over * 1.4, k)]))), roof);
  b.add(loft([[-1, 1].map((x) => [x * (w0 - lean + over), h - 0.015, z0 + front - over * 1.6]), [-1, 1].map((x) => [x * (w1 - lean + over), h - 0.015, z1 - back + over * 1.4])]), roof);
  for (let i = 0; i < screen; i++) pane(b, face(0, 1), (i + 0.07) / screen, (i + 0.93) / screen, v[0], v[1], heart);
  for (const [u0, u1] of side) {
    pane(b, face(1, 2), u0, u1, v[0], v[1], heart);
    pane(b, face(3, 0), 1 - u1, 1 - u0, v[0], v[1], heart);
  }
  if (rear) pane(b, face(2, 3), 0.32, 0.68, 0.06, 0.92, heart, '#1b242c');
}

/** Hors-bord ; `up` : relevé, comme sur un bateau au mouillage. */
function outboard(b, y, z, size = 1, up = true, color = '#1c2126') {
  const m = new THREE.Matrix4().makeRotationX(up ? 0.95 : 0).setPosition(0, y, z);
  const put = (g, c, pos, scale) => b.add(g, c, { matrix: m.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(...pos).multiplyScalar(size), new THREE.Quaternion(), new THREE.Vector3(...scale).multiplyScalar(size))) });
  put(new THREE.SphereGeometry(1, 10, 7), color, [0, 0.3, 0.16], [0.17, 0.27, 0.27]);
  put(new THREE.BoxGeometry(1, 1, 1), '#d9dcdc', [0, 0.14, 0.16], [0.31, 0.05, 0.46]);
  put(new THREE.CylinderGeometry(0.08, 0.05, 1, 7), color, [0, -0.3, 0.17], [1, 0.8, 1.5]);
  put(new THREE.BoxGeometry(1, 1, 1), color, [0, -0.52, 0.24], [0.2, 0.02, 0.32]);
  put(new THREE.SphereGeometry(1, 7, 5), color, [0, -0.7, 0.2], [0.05, 0.06, 0.2]);
  put(new THREE.CylinderGeometry(0.13, 0.13, 0.03, 9).rotateX(Math.PI / 2), '#50585e', [0, -0.7, 0.4], [1, 1, 1]);
  b.add(new THREE.BoxGeometry(0.22 * size, 0.3 * size, 0.12), '#3a4249', { pos: [0, y - 0.02, z - 0.02] });
}

const fender = (b, x, y, z, color = '#f2f3ef') => {
  b.add(new THREE.CapsuleGeometry(0.075, 0.3, 2, 7), color, { pos: [x, y - 0.32, z] });
  b.rod([x, y - 0.12, z], [x * 0.94, y + 0.03, z], 0.008, '#dfe3e0', 0.008, 3);
};

/** Main courante suivant le livet : chandeliers et lisse. */
function rail(b, F, ts, height, { inset = 0.07, low = false, wire = 0.012, join = false } = {}) {
  for (const s of [-1, 1]) {
    const at = (t, h) => { const [x, y, z] = F.at(t, F.top(t)); return [s * Math.max(0, x - inset), y + h, z]; };
    ts.forEach((t, i) => {
      b.rod(at(t, 0), at(t, height), 0.013, ALU, 0.013, 4);
      if (!i) return;
      b.rod(at(ts[i - 1], height), at(t, height), wire, ALU, wire, 4);
      if (low) b.rod(at(ts[i - 1], height * 0.5), at(t, height * 0.5), wire * 0.7, WIRE, wire * 0.7, 3);
    });
    if (join && s > 0) { const p = at(ts[0], height); b.rod(p, [-p[0], p[1], p[2]], 0.013, ALU, 0.013, 4); }
  }
}

/** Mât haubané ; `y` : pied, `top` : tête. */
function rig(b, { z, y, top, beam, chain, stem, stern = null, r = 0.04, color = ALU, spreader = 0.55, wire = 0.007 }) {
  b.rod([0, y, z], [0, top, z + (top - y) * 0.02], r, color, r * 0.7, 7);
  const h = lerp(y, top, spreader);
  const zs = z + (h - y) * 0.02;
  for (const s of [-1, 1]) {
    b.rod([0, h, zs], [s * beam * 0.55, h - 0.02, zs + 0.06], r * 0.32, color, r * 0.25, 4);
    b.rod([s * beam, chain, z + 0.25], [s * beam * 0.55, h - 0.02, zs + 0.06], wire, WIRE, wire, 3);
    b.rod([s * beam * 0.55, h - 0.02, zs + 0.06], [0, lerp(y, top, 0.93), z + (top - y) * 0.0186], wire, WIRE, wire, 3);
  }
  b.rod(stem, [0, lerp(y, top, 0.93), z + (top - y) * 0.0186], wire, WIRE, wire, 3);
  if (stern) b.rod(stern, [0, top, z + (top - y) * 0.02], wire, WIRE, wire, 3);
}

/** Bôme et voile ferlée sous son taud. */
function furled(b, z0, y, length, r, color) {
  b.rod([0, y, z0], [0, y + 0.03, z0 + length], r * 0.42, ALU, r * 0.42, 6);
  b.add(loft(steps(8).map((k) => {
    const w = r * (0.75 + 0.45 * Math.sin(k * 9) ** 2 * 0.35) * (1.15 - 0.55 * k);
    return steps(6).map((a) => [Math.sin(a * Math.PI * 2) * w, y + 0.05 + w * 0.9 + 0.03 * k - Math.cos(a * Math.PI * 2) * w * 1.15, z0 + 0.05 + k * (length - 0.1)]);
  })), color);
}

/** Toile creuse entre quatre coins (point d'amure, point d'écoute, haut de chute, haut de guindant), en laizes de couleurs. */
function cloth(b, [tack, clew, peak, throat], belly, colors, { nu = 7, roach = 0, seam = 2 } = {}) {
  const n = colors.length * seam;
  const row = (v) => steps(nu).map((u) => {
    const p = mix(mix(tack, clew, u), mix(throat, peak, u), v);
    p[0] += belly * Math.sin(Math.PI * u ** 0.8) * (0.35 + Math.sin(Math.PI * Math.min(1, v * 0.9 + 0.12)));
    p[2] += roach * u * Math.sin(Math.PI * v);
    return p;
  });
  colors.forEach((c, i) => b.add(loft(steps(seam, i * seam / n, (i + 1) * seam / n).map(row)), c));
}

/** Personnage debout ou assis. */
function person(b, [x, y, z], turn, { jacket = '#1c5fa8', skin: tone = 1, headgear = 'cap', sit = false, size = 1.2 } = {}) {
  const legs = sit ? 0.08 : 0.74;
  const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, turn, 0)), new THREE.Vector3(size, size, size));
  const add = (g, color, up = 0) => { const at = m.clone().multiply(new THREE.Matrix4().makeTranslation(0, up, 0)); if (color) b.add(g, color, { matrix: at }); else b.merge(g, at); };
  add(torsoGeometry(jacket), null, legs + 0.02);
  add(headGeometry(SKINS[tone], headgear), null, legs + 0.395);
  const limb = (p, q, r, color) => { const k = new Builder().capsule(p, q, r, color); add(k.build(), color); };
  for (const s of [-1, 1]) {
    if (sit) { limb([s * 0.08, 0.1, 0], [s * 0.1, 0.12, -0.32], 0.06, '#24303b'); limb([s * 0.1, 0.12, -0.32], [s * 0.1, -0.2, -0.36], 0.05, '#24303b'); }
    else limb([s * 0.075, 0.76, 0], [s * 0.09, 0.05, 0.01], 0.06, '#24303b');
    limb([s * 0.14, legs + 0.3, 0], [s * 0.17, legs + 0.12, -0.1], 0.034, '#24303b');
    limb([s * 0.17, legs + 0.12, -0.1], [s * 0.1, legs + 0.16, -0.3], 0.028, SKINS[tone]);
  }
}

/** Bouée de corps-mort et son bout, devant l'étrave. À part : à sec, elle reste posée sur le sable. */
function buoy(F, color = '#f0ede2') {
  const [, y, z] = F.at(0, F.top(0));
  return new Builder()
    .add(new THREE.SphereGeometry(0.24, 10, 7), color, { pos: [0.1, 0.02, z - 1.7] })
    .add(new THREE.TorusGeometry(0.05, 0.014, 4, 8), DARK, { pos: [0.1, 0.28, z - 1.7] })
    .rod([0, y - 0.02, z + 0.12], [0.1, 0.27, z - 1.7], 0.014, '#d8d2bf', 0.014, 4);
}

// --- Au mouillage : chaque bateau = coque teintée + accastillage ---

const FINE = { n: 12, m: 4 };

/** Petit pêche-promenade à cabine, moteur relevé. */
function fisher() {
  const F = form({ L: 5.6, B: 2.15, keel: -0.3, sheer: [1.12, 0.78, 0.74], hard: 0.34, rake: 0.7 });
  const [tint, b] = [new Builder(), new Builder()];
  shell(tint, F, { bottom: null, stripe: null, rub: null, fine: FINE });
  skin(b, F, -9, 0.04, '#33475a', { ...FINE, out: 0.012 });
  skin(b, F, (t) => F.top(t) - 0.06, 9, DARK, { ...FINE, m: 1, out: 0.025 });
  skin(b, F, (t) => F.top(t) - 0.24, (t) => F.top(t) - 0.17, '#2b5f94', { ...FINE, m: 1, out: 0.014, t0: 0.06 });
  deck(b, F, 0.004, 0.46, GEL);
  well(b, F, 0.46, 0.95, 0.24, { inset: 0.15 });
  deck(b, F, 0.95, 1, GEL, 0, 1);
  house(b, { z0: -1.35, z1: 0.35, w0: 0.7, w1: 0.8, y: (k) => (k ? 0.4 : 0.9), h: 1.78, front: 0.42, side: [[0.1, 0.5], [0.55, 0.92]], rear: true, over: 0.08 });
  b.add(new THREE.BoxGeometry(0.42, 0.05, 0.42), DARK, { pos: [0, 0.97, -1.9] }); // panneau de pont
  for (const s of [-1, 1]) b.rod([s * 0.5, 1.86, -0.75], [s * 0.5, 1.86, 0.15], 0.014, ALU, 0.014, 4);
  b.rod([0.35, 1.8, 0.2], [0.42, 3.3, 0.5], 0.012, WHITE, 0.006, 4);
  b.rod([-0.3, 1.8, 0.1], [-0.3, 2.35, 0.1], 0.016, ALU, 0.016, 4);
  b.add(new THREE.SphereGeometry(0.05, 6, 5), WHITE, { pos: [-0.3, 2.38, 0.1] });
  rail(b, F, [0.03, 0.14, 0.3, 0.42], 0.34, { join: true });
  b.add(new THREE.BoxGeometry(1.1, 0.34, 0.4), GEL, { pos: [0, 0.42, 1.95] });
  b.add(new THREE.BoxGeometry(1, 0.06, 0.38), '#3c5f80', { pos: [0, 0.62, 1.95] });
  outboard(b, 0.78, 2.86, 1.05);
  fender(b, 1.08, 0.72, 0.7);
  fender(b, -1.08, 0.72, 0.9, '#2b5f94');
  return { tint, b, buoy: buoy(F, '#e8622c'), length: 5.6, keel: 0.3 };
}

/** Coque ouverte à console. */
function launch() {
  const F = form({ L: 4.9, B: 1.95, keel: -0.26, sheer: [0.88, 0.62, 0.6], hard: 0.34, rake: 0.6 });
  const [tint, b] = [new Builder(), new Builder()];
  shell(tint, F, { bottom: null, stripe: null, rub: null, fine: FINE });
  skin(b, F, (t) => F.top(t) - 0.06, 9, '#3b444c', { ...FINE, m: 1, out: 0.025 });
  deck(b, F, 0.004, 0.3, GEL);
  well(b, F, 0.3, 0.94, 0.16, { inset: 0.13 });
  deck(b, F, 0.94, 1, GEL, 0, 1);
  house(b, { z0: -0.25, z1: 0.3, w0: 0.28, w1: 0.3, y: 0.16, h: 0.92, front: 0.14, lean: 0.03, screen: 0, over: 0.02 });
  quad(b, '#4a5a66', [[-0.3, 0.92, -0.12], [0.3, 0.92, -0.12], [0.24, 1.26, 0.04], [-0.24, 1.26, 0.04]]);
  b.add(new THREE.TorusGeometry(0.15, 0.016, 5, 12), DARK, { pos: [0, 0.86, 0.36], rot: [-0.5, 0, 0] });
  b.add(new THREE.BoxGeometry(0.72, 0.36, 0.42), GEL, { pos: [0, 0.34, 0.95] });
  b.add(new THREE.BoxGeometry(0.74, 0.08, 0.44), '#c9c0a8', { pos: [0, 0.56, 0.95] });
  b.add(new THREE.BoxGeometry(1.1, 0.06, 0.4), '#c9c0a8', { pos: [0, 0.5, -1.05] });
  rail(b, F, [0.04, 0.16, 0.3], 0.2, { join: true });
  outboard(b, 0.64, 2.5, 0.95);
  fender(b, 0.98, 0.58, 0.4);
  return { tint, b, buoy: buoy(F), length: 4.9, keel: 0.26 };
}

/** Petit voilier de croisière côtière, biquille, voile ferlée. */
function sloop() {
  const F = form({ L: 6.6, B: 2.35, keel: -0.28, sheer: [0.98, 0.8, 0.82], plan: 0.95, stern: 0.72, hard: 0.6, rake: 0.75 });
  const [tint, b] = [new Builder(), new Builder()];
  shell(tint, F, { bottom: null, stripe: null, rub: null, fine: FINE });
  skin(b, F, -9, 0.05, '#7d2f2a', { ...FINE, out: 0.012 });
  skin(b, F, 0.05, 0.12, '#274a6e', { ...FINE, m: 1, out: 0.013 });
  skin(b, F, (t) => F.top(t) - 0.05, 9, '#8a6a48', { ...FINE, m: 1, out: 0.02 });
  deck(b, F, 0.004, 0.62, GEL);
  well(b, F, 0.62, 0.95, 0.42, { inset: 0.42, sole: '#9b8465' });
  deck(b, F, 0.95, 1, GEL, 0, 1);
  house(b, { z0: -1.5, z1: 0.72, w0: 0.45, w1: 0.78, y: 0.82, h: 1.24, front: 0.45, lean: 0.1, side: [[0.2, 0.48], [0.56, 0.86]], screen: 0, rear: true, over: 0.01, v: [0.38, 0.8] });
  rig(b, { z: -0.62, y: 1.24, top: 8.2, beam: 1.05, chain: 0.84, stem: [0, 1, -3.2], stern: [0, 0.86, 3.24], r: 0.05 });
  furled(b, -0.56, 1.95, 2.6, 0.11, '#2d4f7c');
  // Foc à enrouleur, avec sa bande anti-soleil.
  b.rod([0, 1.12, -3.13], [0, 7.2, -0.72], 0.045, '#2d4f7c', 0.02, 6);
  rail(b, F, [0.02, 0.12, 0.3, 0.5, 0.7, 0.9, 0.99], 0.5, { low: true, wire: 0.007, join: true });
  b.rod([0, 0.98, 3.05], [0.05, 1.02, 2.0], 0.018, '#9a6b3c', 0.014, 5);
  for (const s of [-1, 1]) {
    b.add(new THREE.CylinderGeometry(0.07, 0.08, 0.12, 8), DARK, { pos: [s * 0.88, 0.94, 1.2] });
    b.add(new THREE.BoxGeometry(0.06, 0.42, 0.9), '#5d2724', { pos: [s * 0.5, -0.36, 0.2], rot: [0, 0, s * 0.22] });
  }
  outboard(b, 0.84, 3.32, 0.72);
  fender(b, 1.17, 0.8, 0.5);
  fender(b, -1.17, 0.8, 0.8);
  return { tint, b, buoy: buoy(F, '#e8622c'), length: 6.6, keel: 0.5 };
}

/** Canot traditionnel en bois, voile tannée roulée sur sa vergue. */
function canot() {
  const F = form({ L: 5.2, B: 1.95, keel: -0.34, sheer: [1.02, 0.66, 0.78], plan: 0.9, stern: 0.62, hard: 0.62, rake: 0.12 });
  const [tint, b] = [new Builder(), new Builder()];
  shell(tint, F, { bottom: null, stripe: null, rub: null, fine: FINE });
  skin(b, F, -9, 0.05, '#6e2b26', { ...FINE, out: 0.012 });
  skin(b, F, (t) => F.top(t) - 0.1, 9, '#e8dfc6', { ...FINE, m: 1, out: 0.022 });
  deck(b, F, 0.004, 0.2, '#a5794a', 0.03);
  well(b, F, 0.2, 0.96, 0.16, { inset: 0.08, inner: '#a5794a', sole: '#8a6440' });
  for (const z of [-1.1, 0.1, 1.3]) b.add(new THREE.BoxGeometry(F.at(z / 5.2 + 0.5 - 0.024, 0.44)[0] * 2 - 0.34, 0.05, 0.24), '#b78955', { pos: [0, 0.46, z] });
  b.rod([0, 0, -0.95], [0, 5.2, -0.62], 0.055, '#a87b48', 0.035, 7);
  // Vergue et voile, amenées le long du bateau sur les bancs.
  b.rod([0.32, 0.62, -1.9], [0.24, 0.72, 2.1], 0.035, '#a87b48', 0.03, 6);
  b.add(loft(steps(8).map((k) => steps(6).map((a) => { const r = 0.12 + 0.035 * Math.sin(k * 14); return [0.29 + Math.sin(a * 6.283) * r, 0.66 + k * 0.08 - Math.cos(a * 6.283) * r * 0.8, -1.6 + k * 3.2]; }))), '#9c4327');
  for (const s of [-1, 1]) b.rod([s * 0.9, 0.7, -0.5], [0, 4.7, -0.65], 0.008, '#c9bd9c', 0.008, 3);
  b.rod([0, 0.98, -2.5], [0, 4.7, -0.65], 0.008, '#c9bd9c', 0.008, 3);
  b.add(new THREE.BoxGeometry(0.05, 1.1, 0.34), '#7a5433', { pos: [0, 0.28, 2.72] });
  b.rod([0, 0.86, 2.72], [0.04, 0.92, 1.75], 0.022, '#b78955', 0.016, 5);
  for (const s of [-1, 1]) b.rod([s * 0.32, 0.52, -0.9], [s * 0.45, 0.52, 1.4], 0.022, '#c9a873', 0.022, 5); // avirons
  return { tint, b, buoy: buoy(F), length: 5.2, keel: 0.34 };
}

/** Semi-rigide : boudin d'un seul tenant, coque en V, console et moteur. */
function ribParts(b, { tube = '#9aa3a8', band = '#c7352a', up = true, seat = true } = {}) {
  const F = form({ L: 5, B: 1.5, keel: -0.24, sheer: [0.55, 0.4, 0.4], hard: 0.4, rake: 0.5 });
  skin(b, F, -9, 9, '#eceeea', { n: 9, m: 4 });
  b.add(new THREE.BoxGeometry(1.3, 0.04, 3.9), '#aeb4b4', { pos: [0, 0.32, 0.45] });
  const path = (o, y) => new THREE.CatmullRomCurve3([[-0.86 - o, 0.42 + y, 2.55], [-0.88 - o, 0.42 + y, 0.8], [-0.86 - o, 0.46 + y, -0.9], [-0.55 - o * 0.8, 0.58 + y, -2.05], [0, 0.68 + y, -2.55 - o], [0.55 + o * 0.8, 0.58 + y, -2.05], [0.86 + o, 0.46 + y, -0.9], [0.88 + o, 0.42 + y, 0.8], [0.86 + o, 0.42 + y, 2.55]].map((p) => new THREE.Vector3(...p)));
  b.add(new THREE.TubeGeometry(path(0, 0), 34, 0.235, 10), tube);
  b.add(new THREE.TubeGeometry(path(0.225, 0), 30, 0.035, 4), '#2b3137');
  for (const s of [-1, 1]) {
    b.add(new THREE.ConeGeometry(0.235, 0.36, 10).rotateX(Math.PI / 2), tube, { pos: [s * 0.86, 0.42, 2.72] });
    b.rod([s * 0.88, 0.42, 1.35], [s * 0.875, 0.44, 0.35], 0.243, band, 0.243, 10);
    for (const z of [-0.7, 0.1, 0.9]) b.add(new THREE.TorusGeometry(0.09, 0.012, 4, 8, Math.PI), '#e8eae6', { pos: [s * 0.88, 0.66, z], rot: [0, Math.PI / 2, 0] });
  }
  house(b, { z0: -0.35, z1: 0.2, w0: 0.3, w1: 0.32, y: 0.34, h: 1.12, front: 0.18, lean: 0.03, color: '#f3f4f0', screen: 0, over: 0.02 });
  quad(b, '#4a5a66', [[-0.3, 1.12, -0.18], [0.3, 1.12, -0.18], [0.24, 1.46, 0], [-0.24, 1.46, 0]]);
  b.add(new THREE.TorusGeometry(0.16, 0.018, 5, 12), DARK, { pos: [0, 1.02, 0.28], rot: [-0.5, 0, 0] });
  if (seat) {
    b.add(new THREE.BoxGeometry(0.5, 0.46, 0.62), '#f3f4f0', { pos: [0, 0.56, 0.98] });
    b.add(new THREE.BoxGeometry(0.44, 0.1, 0.66), DARK, { pos: [0, 0.83, 0.98] });
  }
  // Arceau arrière.
  for (const s of [-1, 1]) b.rod([s * 0.55, 0.4, 2.1], [s * 0.45, 1.75, 2.3], 0.025, ALU, 0.025, 5);
  b.rod([-0.45, 1.75, 2.3], [0.45, 1.75, 2.3], 0.025, ALU, 0.025, 5);
  b.add(new THREE.SphereGeometry(0.05, 6, 5), WHITE, { pos: [0, 1.82, 2.3] });
  outboard(b, 0.62, 2.62, 1, up);
  return F;
}

function mooredRib() {
  const b = new Builder();
  const F = ribParts(b, { tube: '#40474d', band: '#40474d' });
  return { tint: null, b, buoy: buoy(F, '#e8622c'), length: 5.2, keel: 0.24 };
}

const WHITES = ['#f4f5f1', '#f4f5f1', '#eceee8', '#26466b', '#f4f5f1', '#d7e3e8', '#f3ead2', '#7d2b27'];
/** Flotte d'un petit port : proportions relevées à l'œil sur les photos de Port d'Orange. */
export const MOORED = [
  { build: fisher, count: 14, paints: WHITES },
  { build: launch, count: 9, paints: ['#f4f5f1', '#eceee8', '#2f6b86', '#f4f5f1', '#e9d9a9', '#f4f5f1'] },
  { build: sloop, count: 8, paints: ['#f4f5f1', '#1f3d5e', '#f4f5f1', '#f3ead2', '#8a2f2a'] },
  { build: mooredRib, count: 4, paints: [] },
  { build: canot, count: 3, paints: ['#20342f', '#1f3d5e', '#2a2623'] },
];

// --- À quai, le long d'un ponton : formes simples, sans nom ni marque. Dimensions dans berths.js (KINDS) ---

/**
 * Voilier de croisière amarré, voiles ferlées. `lite` : sans filières ni haubans, coque à grosses facettes ; de loin, ou en qualité basse.
 * `lite` valant 'far' : la silhouette seule (coque, rouf, mât), pour les pontons éloignés.
 */
function berthedYacht(L, B, draft, lite) {
  const k = L / 9.6;
  const far = lite === 'far';
  const F = form({ L, B, keel: -0.5 * k, sheer: [1.32 * k, 1.04 * k, 1.02 * k], plan: 0.95, stern: 0.76, hard: 0.6, rake: 1.1 * k });
  const fine = far ? { n: 4, m: 2 } : lite ? { n: 7, m: 3 } : { n: 12, m: 4 };
  const [tint, b] = [new Builder(), new Builder()];
  shell(tint, F, { bottom: null, stripe: null, rub: null, fine });
  skin(b, F, -9, 0.05, '#28384a', { ...fine, out: 0.012 });
  const top = 1.58 * k;
  const mast = { z: -0.1 * L, y: top, top: 1.38 * L };
  if (far) {
    deck(b, F, 0.004, 1, GEL, 0, 3);
    b.add(new THREE.BoxGeometry(0.5 * B, top - 1.0 * k, 0.33 * L), GEL, { pos: [0, (top + 1.0 * k) / 2, -0.05 * L] });
    b.add(new THREE.BoxGeometry(0.16, draft - 0.3, 0.16 * L), '#28384a', { pos: [0, -(draft + 0.3) / 2, 0.02 * L] });
    b.rod([0, mast.y, mast.z], [0, mast.top, mast.z + 0.2], 0.085 * k, ALU, 0.06 * k, 3);
    b.rod([0, top + 0.75, mast.z + 0.1], [0, top + 0.75, mast.z + 0.36 * L], 0.13, '#2d4f7c', 0.13, 3);
    return { tint, b };
  }
  deck(b, F, 0.004, 0.62, GEL, 0.06, lite ? 4 : 7);
  well(b, F, 0.62, 0.95, 0.62 * k, { inset: 0.5 * k, sole: '#b59668', n: lite ? 3 : 7 });
  deck(b, F, 0.95, 1, GEL, 0, 1);
  house(b, { z0: -0.22 * L, z1: 0.115 * L, w0: 0.17 * B, w1: 0.33 * B, y: 1.03 * k, h: top, front: 0.8 * k, lean: 0.13 * k, side: [[0.2, 0.44], [0.5, 0.86]], screen: 0, over: 0.01 });
  // Quille et safran : c'est sur eux que le bateau se pose.
  b.add(new THREE.BoxGeometry(0.16, draft - 0.3, 0.16 * L), '#28384a', { pos: [0, -(draft + 0.3) / 2, 0.02 * L] });
  b.add(new THREE.BoxGeometry(0.06, draft * 0.75, 0.05 * L), '#28384a', { pos: [0, -draft * 0.4, 0.43 * L] });
  if (lite) b.rod([0, mast.y, mast.z], [0, mast.top, mast.z + 0.2], 0.075 * k, ALU, 0.05 * k, 5);
  else {
    rig(b, { ...mast, beam: 0.45 * B, chain: 1.1 * k, stem: [0, 1.34 * k, -0.49 * L], stern: [0, 1.06 * k, 0.49 * L], r: 0.08 * k, wire: 0.01 });
    rail(b, F, [0.012, 0.3, 0.65, 0.995], 0.58, { wire: 0.008, join: true });
    // Génois sur enrouleur.
    b.rod([0, 1.34 * k, -0.48 * L], [0, 1.25 * L, -0.11 * L], 0.05, '#2d4f7c', 0.022, 6);
  }
  furled(b, mast.z + 0.06, top + 0.75, 0.36 * L, 0.13, '#2d4f7c');
  return { tint, b };
}

/** Vedette à timonerie amarrée. Mêmes niveaux que le voilier. */
function berthedMotor(L, B, lite) {
  const k = L / 8.2;
  const far = lite === 'far';
  const F = form({ L, B, keel: -0.45 * k, sheer: [1.42 * k, 1.02 * k, 0.98 * k], hard: 0.38, rake: 1.0 * k, stern: 0.9 });
  const fine = far ? { n: 4, m: 2 } : lite ? { n: 7, m: 3 } : { n: 12, m: 4 };
  const [tint, b] = [new Builder(), new Builder()];
  shell(tint, F, { bottom: null, stripe: null, rub: null, fine });
  skin(b, F, -9, 0.05, '#28384a', { ...fine, out: 0.012 });
  if (far) {
    deck(b, F, 0.004, 1, GEL, 0, 3);
    b.add(new THREE.BoxGeometry(0.68 * B, 1.3 * k, 0.3 * L), GEL, { pos: [0, 1.75 * k, -0.05 * L] });
    b.add(new THREE.BoxGeometry(0.7 * B, 0.5 * k, 0.24 * L), '#33414d', { pos: [0, 1.85 * k, -0.06 * L] });
    return { tint, b };
  }
  skin(b, F, (t) => F.top(t) - 0.06, 9, DARK, { ...fine, m: 1, out: 0.022 });
  deck(b, F, 0.004, 0.55, GEL, 0.05, lite ? 4 : 7);
  well(b, F, 0.55, 0.96, 0.4 * k, { inset: 0.16, n: lite ? 3 : 7 });
  deck(b, F, 0.96, 1, GEL, 0, 1);
  house(b, { z0: -0.2 * L, z1: 0.1 * L, w0: 0.3 * B, w1: 0.38 * B, y: (j) => (j ? 0.42 * k : 1.1 * k), h: 2.4 * k, front: 0.55 * k, side: [[0.08, 0.4], [0.46, 0.92]], screen: 2, rear: true, over: 0.1, v: [0.5, 0.88] });
  if (!lite) {
    house(b, { z0: -0.33 * L, z1: -0.19 * L, w0: 0.2 * B, w1: 0.3 * B, y: 1.16 * k, h: 1.55 * k, front: 0.35 * k, lean: 0.07, screen: 0, over: 0.02 });
    rail(b, F, [0.03, 0.14, 0.3, 0.45], 0.42, { join: true });
    b.rod([0, 2.42 * k, -0.02 * L], [0, 3.4 * k, 0], 0.03, ALU, 0.02, 5);
  }
  return { tint, b };
}

/** Modèles des bateaux amarrés, par type de berths.js. Coque à teinter d'un côté, pont et gréement de l'autre. `lite` : false, true ou 'far'. */
export const BERTH_MODELS = {
  cruiser: (lite) => berthedYacht(9.6, 3.2, 1.45, lite),
  sloop: (lite) => berthedYacht(7.6, 2.7, 1.2, lite),
  motor: (lite) => berthedMotor(8.2, 2.9, lite),
  launch: (lite) => berthedMotor(6.2, 2.4, lite),
};

// --- En route et au travail ---

/** Bateau comité : vedette à timonerie, mouillée au bout de la ligne. */
export function committeeBoat() {
  const b = new Builder();
  const F = form({ L: 9, B: 3, keel: -0.5, sheer: [1.55, 1.08, 1.02], hard: 0.38, rake: 1.1, stern: 0.9 });
  shell(b, F, { color: '#f6f7f4', bottom: '#28384a', stripe: '#c7352a', rub: '#2b343c', fine: { n: 20, m: 6 } });
  skin(b, F, (t) => F.top(t) - 0.42, (t) => F.top(t) - 0.22, '#1c5fa8', { n: 20, m: 1, out: 0.012, t0: 0.05 });
  deck(b, F, 0.004, 0.56, '#dfe2db');
  well(b, F, 0.56, 0.96, 0.42, { inset: 0.18, sole: '#b59668' });
  deck(b, F, 0.96, 1, '#dfe2db', 0, 1);
  house(b, { z0: -1.9, z1: 0.75, w0: 0.92, w1: 1.12, y: (k) => (k ? 0.5 : 1.15), h: 2.62, front: 0.62, side: [[0.08, 0.36], [0.4, 0.66], [0.7, 0.93]], screen: 3, rear: true, over: 0.12, v: [0.46, 0.88] });
  house(b, { z0: -2.75, z1: -1.7, w0: 0.6, w1: 0.9, y: 1.2, h: 1.6, front: 0.4, lean: 0.08, screen: 0, over: 0.02 });
  b.add(new THREE.BoxGeometry(0.5, 0.05, 0.5), '#3a444c', { pos: [0, 1.67, -2.05] });
  // Toit : radar, feux, bouée couronne, main courante.
  b.rod([0, 2.66, -0.2], [0, 5.6, -0.1], 0.045, ALU, 0.025, 7);
  b.rod([-0.95, 4.5, -0.13], [0.95, 4.5, -0.13], 0.02, ALU, 0.02, 5);
  b.add(new THREE.CylinderGeometry(0.28, 0.3, 0.17, 14), WHITE, { pos: [0, 3.35, -0.42] });
  b.rod([0, 3.2, -0.2], [0, 3.27, -0.42], 0.03, ALU, 0.03, 5);
  b.rod([0.75, 2.66, 0.4], [0.82, 5.1, 0.6], 0.014, WHITE, 0.006, 4);
  for (const s of [-1, 1]) {
    b.rod([s * 0.85, 2.76, -1], [s * 0.85, 2.76, 0.5], 0.016, ALU, 0.016, 4);
    b.add(new THREE.TorusGeometry(0.25, 0.06, 7, 16), '#e8622c', { pos: [s * 1.14, 1.35, 0.3], rot: [0, Math.PI / 2, 0] });
  }
  rail(b, F, [0.015, 0.08, 0.18, 0.3, 0.42, 0.55], 0.62, { low: true, wire: 0.015, join: true });
  // Pavillons du comité, pris dans le vent.
  const flag = (x, y, color, w = 0.85, h = 0.58) => {
    const wave = (u) => 0.09 * u * Math.sin(u * 5);
    b.add(loft(steps(7).map((u) => [[x + wave(u), y, -0.1 + u * w], [x + wave(u) * 0.8, y - h, -0.1 + u * w * 0.98]])), color);
  };
  flag(0.92, 4.46, '#f7b50c');
  flag(-0.92, 4.46, '#d0382b');
  flag(0, 5.55, '#1c5fa8', 0.7, 0.46);
  b.rod([0, 1.05, 4.42], [0, 2.3, 4.75], 0.02, '#a87b48', 0.014, 5);
  for (const [i, c] of ['#1f4e9a', '#f6f7f4', '#d0382b'].entries()) b.add(loft([[[0.02, 2.24, 4.75 + i * 0.22], [0.02, 1.86, 4.67 + i * 0.22]], [[0.05, 2.22, 4.98 + i * 0.22], [0.05, 1.84, 4.9 + i * 0.22]]]), c);
  // Mouillage : câblot qui descend devant l'étrave, taquets, défenses.
  b.rod([0, 1.5, -4.4], [0, -0.3, -7.4], 0.018, '#d8d2bf', 0.018, 4);
  b.rod([0, 1.55, -4.2], [0, 1.52, -4.62], 0.05, '#7b858c', 0.05, 6);
  for (const z of [-0.6, 1.2, 2.9]) for (const s of [-1, 1]) fender(b, s * 1.55, 1, z, s > 0 ? '#1c5fa8' : '#f2f3ef');
  b.add(new THREE.BoxGeometry(1.6, 0.4, 0.45), GEL, { pos: [0, 0.62, 3.95] });
  // L'équipe : à la ligne, au chrono, et un sur la plage avant.
  person(b, [0.62, 0.42, 2.3], -1.2, { jacket: '#d3352b', headgear: 'cap' });
  person(b, [-0.55, 0.42, 1.7], 0.5, { jacket: '#f5b81c', headgear: 'hair', skin: 2 });
  person(b, [0.15, 0.42, 3.2], 2.6, { jacket: '#1c5fa8', headgear: 'beanie', skin: 0 });
  return { hull: b.build(), length: 9 };
}

/** Semi-rigide du moniteur, à l'arrêt près des élèves. */
export function coachBoat() {
  const b = new Builder();
  ribParts(b, { up: false });
  person(b, [0, 0.32, 0.72], 0, { jacket: '#f5b81c', headgear: 'cap' });
  b.capsule([0.52, 0.42, 1.7], [0.52, 0.42, 1.95], 0.16, '#d3352b'); // nourrice
  b.add(new THREE.TorusGeometry(0.17, 0.05, 6, 14), '#d8d2bf', { pos: [-0.4, 0.4, -1.1], rot: [Math.PI / 2, 0, 0] }); // bout de remorquage lové
  return { hull: b.build(), length: 5.3 };
}

/**
 * Vedette de sauvetage de la station de Quiberon, SNS 142 « La Teignouse ».
 * Longueur 14 m et largeur 5 m : valeurs arrondies d'un site de suivi AIS, non officielles.
 * Tirant d'eau, hauteurs, timonerie et mâture : choix de jeu, l'allure seule est contrôlée sur photos.
 * Livrée : avant orange, arrière et arrière de timonerie clairs, œuvres vives sombres.
 */
export function lifeboat() {
  const b = new Builder();
  const [L, B] = [14, 5];
  const [ORANGE, PALE, HULL] = ['#ff5216', '#eef0ec', '#23292e'];
  // Coque relue sur les photos agrandies. Quatre lignes de l'avant à l'arrière : quille, bouchain, arête, livet.
  // - profil d'étrave en « < » : la pointe du pont en avant, la coque rentre jusqu'à l'arête, puis ressort en coin au bouchain,
  //   juste au-dessus de l'eau ; dessous, le fond noir en V plonge vers la quille ;
  // - à l'avant, le pan du bas est une tablette qui regarde vers le haut (bouchain plus large que l'arête), celui du haut s'évase
  //   jusqu'au pont ; vers l'arrière les deux pans deviennent presque verticaux ;
  // - livet droit, haut à l'avant. Proportions à l'œil, aucune cote relevée.
  const KEEL = -0.85;
  const fore = (t, n) => Math.max(0, 1 - t / n);
  const sheer = (t) => 1.25 + 1.2 * (1 - t) ** 1.3;
  const top = (z) => sheer((z + L / 2) / L);
  const chine = (t) => 0.08 + 0.34 * fore(t, 0.45) ** 1.5;
  const edge = (t) => lerp(chine(t), sheer(t), 0.46);
  const low = (t) => KEEL + (chine(0) - KEEL) * fore(t, 0.2) ** 2;
  // Largeur nulle à l'étrave : les deux bords s'y rejoignent, sans fente.
  const half = (t) => (B / 2) * Math.sin(Math.min(1, t * 1.5) * Math.PI * 0.5) ** 0.95 * (t > 0.6 ? 1 - 0.05 * ((t - 0.6) / 0.4) ** 2 : 1);
  const near = (t) => Math.min(1, t * 2.2);
  const lines = (t) => {
    const z = -L / 2 + t * L;
    const tip = fore(t, 0.3) ** 2; // les décrochements d'étrave s'effacent sur le premier tiers
    return [
      [0, low(t), z + 0.25 * fore(t, 0.2) ** 2],
      [half(t) * lerp(0.86, 0.9, near(t)), chine(t), z + 0.05 * tip],
      [half(t) * lerp(0.42, 0.975, near(t)), edge(t), z + 0.95 * tip],
      [half(t), sheer(t), z],
    ];
  };
  const F = {
    L, top: sheer, low, half,
    at(t, y) {
      const P = lines(t);
      const h = clamp(y, P[0][1], P[3][1]);
      const i = h <= P[1][1] ? 0 : h <= P[2][1] ? 1 : 2;
      const k = (h - P[i][1]) / Math.max(1e-6, P[i + 1][1] - P[i][1]);
      return [lerp(P[i][0], P[i + 1][0], k), h, lerp(P[i][2], P[i + 1][2], k)];
    },
  };
  const fine = { n: 22, m: 5 };
  const SPLIT = 0.66; // l'orange s'arrête un peu en arrière de la timonerie
  // Un bordé par pan, pour que les arêtes restent vives : fond noir, pan du bas, pan du haut.
  skin(b, F, -9, chine, HULL, { ...fine, m: 2 });
  for (const [from, to] of [[chine, edge], [edge, 9]]) {
    skin(b, F, from, to, ORANGE, { ...fine, m: 1, t1: SPLIT, transom: false });
    skin(b, F, from, to, PALE, { ...fine, m: 1, n: 10, t0: SPLIT });
  }
  skin(b, F, (t) => F.top(t) - 0.09, 9, HULL, { ...fine, m: 1, out: 0.03 });
  deck(b, F, 0.004, 1, '#c9cdc8', 0.06, 12);
  // Rouf avant, timonerie orange à pare-brise incliné, puis arrière de timonerie clair.
  house(b, { z0: -5.0, z1: -2.5, w0: 0.7, w1: 1.8, y: (j) => top(j ? -2.5 : -5.0) - 0.05, h: 2.42, front: 1.3, lean: 0.22, color: ORANGE, screen: 0, over: 0.02 });
  house(b, { z0: -3.1, z1: 0.9, w0: 1.85, w1: 1.85, y: (j) => top(j ? 0.9 : -3.1) - 0.05, h: 3.6, front: 1.5, back: 0, lean: 0.3, color: ORANGE, side: [[0.3, 0.5], [0.54, 0.74], [0.78, 0.97]], screen: 3, over: 0.06, v: [0.5, 0.9] });
  house(b, { z0: 0.9, z1: 3.1, w0: 1.85, w1: 1.75, y: (j) => top(j ? 3.1 : 0.9) - 0.05, h: 3.56, front: 0, back: 0.2, lean: 0.3, color: PALE, side: [[0.08, 0.46], [0.54, 0.9]], screen: 0, rear: true, over: 0.04, v: [0.5, 0.9] });
  // Mât tripode blanc sur l'arrière de la timonerie : plate-forme, radar, feux et antennes.
  for (const s of [-1, 1]) {
    b.rod([s * 1.05, 3.4, 2.75], [s * 0.38, 5.2, 2.1], 0.07, PALE, 0.05, 6);
    b.rod([s * 1.05, 3.4, 1.35], [s * 0.38, 5.2, 2.1], 0.06, PALE, 0.045, 6);
    b.rod([s * 0.32, 5.25, 2.1], [s * 0.38, 7.3, 2.15], 0.012, WHITE, 0.006, 4);
  }
  b.add(new THREE.BoxGeometry(1.0, 0.07, 0.7), PALE, { pos: [0, 5.22, 2.1] });
  b.add(new THREE.CylinderGeometry(0.34, 0.36, 0.2, 14), WHITE, { pos: [0, 4.55, 1.7] });
  b.rod([0, 5.25, 2.1], [0, 6.5, 2.1], 0.045, PALE, 0.03, 6);
  b.add(new THREE.SphereGeometry(0.07, 8, 6), '#f4f4ee', { pos: [0, 6.56, 2.1] });
  b.rod([-0.6, 5.95, 2.1], [0.6, 5.95, 2.1], 0.018, PALE, 0.018, 4);
  b.rod([0, 3.5, -0.9], [0.02, 5.9, -0.8], 0.012, WHITE, 0.006, 4);
  for (const x of [-0.5, 0.5]) b.add(new THREE.CylinderGeometry(0.09, 0.07, 0.12, 8), ALU, { pos: [x, 3.56, -1.35], rot: [Math.PI / 2, 0, 0] }); // projecteurs
  // Rambarde continue, bouées couronne à l'arrière, radeau et défenses noires d'un bateau à poste.
  rail(b, F, [0.02, 0.08, 0.16, 0.25, 0.35, 0.46, 0.58, 0.7, 0.82, 0.93, 0.995], 0.95, { inset: 0.1, low: true, wire: 0.02, join: true });
  for (const s of [-1, 1]) {
    b.add(new THREE.TorusGeometry(0.28, 0.07, 7, 16), '#e8622c', { pos: [s * 2.15, top(5.4) + 0.55, 5.4], rot: [0, Math.PI / 2, 0] });
    for (const z of [-2.6, -0.6, 1.4, 3.4, 5.2]) fender(b, s * (F.half((z + L / 2) / L) + 0.16), 0.9, z, '#1d2125');
  }
  b.capsule([-0.5, top(-5.6) + 0.3, -5.6], [0.5, top(-5.6) + 0.3, -5.6], 0.26, ORANGE);
  b.add(new THREE.BoxGeometry(1.5, 0.55, 0.9), '#c9cdc8', { pos: [0, top(4.6) + 0.28, 4.6] });
  // Vus sur les photos : radeau blanc en conteneur sur la plage avant, défenses blanches rangées le long de la timonerie,
  // touret et caisses sur le pont arrière.
  b.capsule([1.05, top(-4.3) + 0.32, -4.6], [1.05, top(-4.3) + 0.32, -3.9], 0.3, WHITE);
  for (const z of [-1.2, 0.6, 2.2]) b.capsule([2.05, top(z) + 0.2, z - 0.4], [2.05, top(z) + 0.2, z + 0.4], 0.14, WHITE);
  b.add(new THREE.CylinderGeometry(0.42, 0.42, 0.5, 14), '#9aa1a3', { pos: [-0.9, top(5.6) + 0.45, 5.6], rot: [0, 0, Math.PI / 2] });
  b.add(new THREE.BoxGeometry(0.7, 0.6, 0.7), '#e8622c', { pos: [1.1, top(5.7) + 0.3, 5.7] });
  // Marquage de coque : bandes posées sur le bordé, à habiller d'une image à deux lignes (« SNS 142 » en haut, « SNSM » en bas).
  const [pos, uv, idx] = [[], [], []];
  const band = (side, t0, t1, drop, tall, row) => {
    const n = 6;
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      const t = side > 0 ? lerp(t1, t0, u) : lerp(t0, t1, u); // l'image se lit de gauche à droite sur chaque bord
      for (const k of [0, 1]) {
        const [x, y, z] = F.at(t, F.top(t) - drop - (1 - k) * tall);
        pos.push(side * (x + 0.035), y, z);
        uv.push(u, row + k * 0.5);
      }
      if (!i) continue;
      const o = pos.length / 3 - 4;
      idx.push(o, o + 2, o + 1, o + 1, o + 2, o + 3);
    }
  };
  for (const side of [-1, 1]) {
    band(side, 0.2, 0.37, 0.24, 0.44, 0.5);
    band(side, 0.52, 0.645, 0.22, 0.46, 0);
  }
  const marks = new THREE.BufferGeometry();
  marks.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  marks.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  marks.setAttribute('color', new THREE.Float32BufferAttribute(pos.map(() => 1), 3));
  marks.setIndex(idx);
  marks.computeVertexNormals();
  return { hull: b.build(), marks, length: L };
}

/** Voilier de croisière en route sous grand-voile et génois. */
export function cruiser(color, canvas) {
  const [b, sails] = [new Builder(), new Builder()];
  const F = form({ L: 10.5, B: 3.35, keel: -0.55, sheer: [1.4, 1.12, 1.1], plan: 0.95, stern: 0.76, hard: 0.6, rake: 1.2 });
  shell(b, F, { color, bottom: '#28384a', stripe: color === '#f6f7f4' ? '#274a6e' : '#f3f2ea', rub: '#8a6a48', fine: { n: 20, m: 6 } });
  deck(b, F, 0.004, 0.62, '#d8c298', 0.08);
  well(b, F, 0.62, 0.95, 0.72, { inset: 0.55, sole: '#b59668', inner: '#f0f1ec' });
  deck(b, F, 0.95, 1, '#d8c298', 0, 1);
  house(b, { z0: -2.3, z1: 1.2, w0: 0.55, w1: 1.1, y: 1.12, h: 1.68, front: 0.9, lean: 0.14, color: '#f6f7f4', side: [[0.2, 0.42], [0.47, 0.66], [0.71, 0.88]], screen: 0, rear: true, over: 0.01, v: [0.36, 0.78] });
  // Capote, barre à roue, winchs, coffres.
  b.add(loft(steps(5).map((k) => steps(6).map((a) => [Math.cos(a * Math.PI) * 1.02, 1.55 + Math.sin(a * Math.PI) ** 0.6 * lerp(0.35, 0.72, k), 0.6 + k * 0.95]))), '#2d4f7c');
  b.add(new THREE.TorusGeometry(0.42, 0.02, 6, 20), ALU, { pos: [0, 1.38, 3.7], rot: [-0.18, 0, 0] });
  b.rod([0, 0.72, 3.62], [0, 1.4, 3.66], 0.07, '#f0f1ec', 0.05, 8);
  for (const s of [-1, 1]) for (const z of [1.7, 2.7]) b.add(new THREE.CylinderGeometry(0.08, 0.1, 0.17, 9), '#59646e', { pos: [s * 1.28, 1.25, z] });
  rail(b, F, [0.012, 0.07, 0.2, 0.35, 0.5, 0.65, 0.8, 0.93, 0.995], 0.62, { low: true, wire: 0.009, join: true });
  const mast = { z: -1.05, y: 1.68, top: 14.4 };
  rig(b, { ...mast, beam: 1.5, chain: 1.16, stem: [0, 1.42, -5.15], stern: [0, 1.14, 5.18], r: 0.085, wire: 0.011 });
  b.rod([0, 2.45, -1], [0.75, 2.5, 3.5], 0.065, ALU, 0.055, 8);
  b.rod([0.75, 2.46, 3.4], [0.1, 1.2, 3.1], 0.012, '#d3352b', 0.012, 4);
  // Voiles : laizes à peine contrastées, bande anti-soleil au génois.
  const laps = (n) => Array.from({ length: n }, (_, i) => (i % 2 ? canvas : new THREE.Color(canvas).multiplyScalar(0.94).getStyle()));
  cloth(sails, [[0, 2.62, -0.92], [0.75, 2.62, 3.45], [0.24, 14.1, -0.35], [0, 14.2, -0.72]], 0.34, laps(9), { roach: 0.42, nu: 9 });
  cloth(sails, [[0, 1.75, -4.95], [1.05, 1.95, 0.1], [0.1, 12.9, -1.0], [0, 13, -1.06]], 0.42, laps(9), { roach: -0.22, nu: 9 });
  b.add(loft(steps(14).map((v) => { const p = mix([1.05, 1.95, 0.1], [0.1, 12.9, -1], v); p[2] -= 0.22 * Math.sin(Math.PI * v); return [[p[0] + 0.012, p[1], p[2] + 0.02], [p[0] * 0.95 + 0.03, p[1], p[2] - 0.3 * (1 - v * 0.7)]]; })), '#2d4f7c');
  person(b, [0.3, 0.72, 4.15], 0.1, { jacket: '#1c5fa8', headgear: 'cap' });
  person(b, [-0.95, 1.16, 2.5], -1.5, { jacket: '#d3352b', headgear: 'hair', skin: 0, sit: true });
  return { hull: b.build(), sails: sails.build(), length: 10.5 };
}

// --- À terre ---

const cache = new Map();
/** Chaque modèle n'est construit qu'une fois, puis recopié. */
function keep(key, make) {
  if (!cache.has(key)) { const b = new Builder(); make(b); cache.set(key, b.build()); }
  return cache.get(key);
}

const wheel = (b, x, y, z, r = 0.27) => {
  b.add(new THREE.CylinderGeometry(r, r, 0.15, 14).rotateZ(Math.PI / 2), '#1c1e20', { pos: [x, y, z] });
  b.add(new THREE.CylinderGeometry(r * 0.5, r * 0.5, 0.165, 10).rotateZ(Math.PI / 2), '#aeb6ba', { pos: [x, y, z] });
};

/** Mise à l'eau : timon, essieu, berceau. */
function trolley(b, L, half, lift) {
  b.rod([0, 0.34, L * 0.24], [0, 0.42, -L * 0.62], 0.032, ALU, 0.032, 6);
  b.rod([-0.28, 0.42, -L * 0.62], [0.28, 0.42, -L * 0.62], 0.024, DARK, 0.024, 5);
  b.rod([-half, 0.27, L * 0.12], [half, 0.27, L * 0.12], 0.03, ALU, 0.03, 6);
  for (const s of [-1, 1]) {
    wheel(b, s * half, 0.27, L * 0.12);
    b.rod([0, 0.36, -L * 0.2], [s * half * 0.72, 0.3, L * 0.12], 0.025, ALU, 0.025, 5);
    b.add(new THREE.BoxGeometry(0.1, 0.07, 0.5), DARK, { pos: [s * half * 0.55, lift - 0.02, L * 0.12], rot: [0, 0, s * 0.3] });
  }
}

const raised = (F, up) => ({ ...F, top: (t) => F.top(t) + up, low: (t) => F.low(t) + up, at: (t, y) => { const p = F.at(t, y - up); p[1] += up; return p; } });

/** Dériveur sur sa mise à l'eau. `cover` : couleur du taud, ou null pour un cockpit ouvert. */
export const dinghy = (color, L, mast, cover) => keep(`d${color}${L}${mast}${cover}`, (b) => {
  const F = raised(form({ L, B: L * 0.36, keel: 0, sheer: [0.62, 0.5, 0.46], plan: 0.85, stern: 0.8, hard: 0.42, rake: 0.18 }), 0.42);
  trolley(b, L, L * 0.17, 0.44);
  shell(b, F, { color, bottom: null, stripe: null, rub: '#59646e', fine: { n: 11, m: 5 } });
  const z = -L * 0.16;
  const boom = 1.5;
  if (cover) {
    // Taud tendu sur la bôme, qui retombe par-dessus le livet.
    const tent = steps(12, 0.01, 1).map((t) => {
      const [x, y, zz] = F.at(t, F.top(t));
      const ridge = lerp(y + 0.06, mast ? boom : y + 0.2, Math.sin(Math.min(1, t * 1.5) * Math.PI * 0.5) * (t > 0.85 ? 0.9 : 1));
      return [-1.04, -1.03, -0.62, -0.3, 0, 0.3, 0.62, 1.03, 1.04].map((k, i) => {
        const fall = Math.abs(k) > 1.035 ? -0.13 - 0.03 * Math.sin(t * 40) : 0;
        const a = Math.min(1, Math.abs(k));
        return [k * (x + 0.02), y + fall + (ridge - y) * (1 - a) ** 1.25 + 0.012 * Math.sin(t * 55 + i), zz + (t > 0.99 ? 0.05 : 0)];
      });
    });
    b.add(loft(tent), cover);
    const end = tent.at(-1);
    b.add(loft([end, end.map(([x, , z]) => [x, end[0][1], z])]), cover); // rabat arrière
    for (const t of [0.35, 0.6, 0.85]) { const [x, y, zz] = F.at(t, F.top(t) - 0.12); for (const s of [-1, 1]) b.rod([s * (x + 0.03), y, zz], [s * 0.12, 0.42, zz], 0.006, '#dfe3e0', 0.006, 3); }
  } else {
    deck(b, F, 0.006, 0.34, GEL);
    well(b, F, 0.34, 1, 0.62, { inset: 0.24 });
    b.add(new THREE.BoxGeometry(0.1, 0.34, L * 0.24), GEL, { pos: [0, 0.72, L * 0.04] });
    b.add(new THREE.BoxGeometry(L * 0.22, 0.03, 0.16), '#d8dcd6', { pos: [0, 0.86, L * 0.12] });
    b.rod([0, 0.95, L * 0.5], [0, 1, L * 0.24], 0.014, DARK, 0.014, 5);
  }
  if (!mast) return;
  rig(b, { z, y: 0.9, top: mast, beam: L * 0.165, chain: 0.95, stem: [0, 1.02, -L * 0.47], r: 0.032, spreader: 0.5, wire: 0.005 });
  if (!cover) b.rod([0, boom, z], [0, boom + 0.02, L * 0.42], 0.028, ALU, 0.026, 6);
});

/** Catamaran de sport. `sail` : voiles hautes, claires et sans pression. */
export const catamaran = (color, L = 5.1, { trolleyed = true, sail = null, mast = 8.2 } = {}) => keep(`c${color}${L}${trolleyed}${sail}${mast}`, (b) => {
  const up = trolleyed ? 0.42 : 0.04;
  const F = raised(form({ L, B: 0.44, keel: 0, sheer: [0.52, 0.48, 0.4], plan: 0.55, stern: 0.7, hard: 0.55, rake: -0.12 }), up);
  const top = up + 0.5;
  for (const s of [-1, 1]) {
    const h = new Builder();
    skin(h, F, -9, 9, color, { n: 10, m: 5 });
    skin(h, F, (t) => F.top(t) - 0.12, (t) => F.top(t) - 0.06, '#2b3137', { n: 10, m: 1, out: 0.004, transom: false });
    deck(h, F, 0.004, 1, color === '#eef0ed' ? '#dfe3e0' : color, 0.03);
    b.merge(h.build(), new THREE.Matrix4().makeTranslation(s * 1.05, 0, 0));
    // Safran relevé.
    b.add(new THREE.BoxGeometry(0.03, 0.2, 0.72), DARK, { pos: [s * 1.05, top + 0.12, L * 0.5 + 0.38], rot: [0.35, 0, 0] });
    b.rod([s * 1.05, top + 0.06, L * 0.5], [s * 0.98, top + 0.1, L * 0.5 - 0.95], 0.014, ALU, 0.014, 5);
    b.add(new THREE.BoxGeometry(0.06, 0.012, 1.6), '#4a545c', { pos: [s * 0.4, top + 0.06, 0.62] }); // sangle
  }
  b.rod([-0.98, top + 0.1, L * 0.5 - 0.95], [0.98, top + 0.1, L * 0.5 - 0.95], 0.013, ALU, 0.013, 5);
  for (const z of [-0.45, 1.65]) b.rod([-1.2, top + 0.03, z], [1.2, top + 0.03, z], 0.045, ALU, 0.045, 8);
  b.add(loft(steps(4).map((u) => steps(4).map((v) => [lerp(-0.86, 0.86, v), top + 0.03 - 0.035 * Math.sin(Math.PI * u) * Math.sin(Math.PI * v), lerp(-0.42, 1.62, u)]))), '#272e35');
  if (trolleyed) {
    for (const s of [-1, 1]) { wheel(b, s * 1.05, 0.25, 0.35, 0.25); b.add(new THREE.BoxGeometry(0.34, 0.07, 0.4), DARK, { pos: [s * 1.05, 0.46, 0.35] }); }
    b.rod([-1.05, 0.25, 0.35], [1.05, 0.25, 0.35], 0.035, ALU, 0.035, 6);
  }
  b.rod([0, top + 0.05, -0.45], [0, mast, -0.2], 0.05, '#2a3138', 0.035, 7);
  const hound = [0, mast * 0.72, -0.27];
  for (const s of [-1, 1]) {
    b.rod([s * 1.08, top, 0.2], hound, 0.006, WIRE, 0.006, 3);
    b.rod([s * 1.05, top + 0.02, -L * 0.42], [0, top + 1.1, -L * 0.3], 0.006, WIRE, 0.006, 3);
  }
  b.rod([0, top + 1.1, -L * 0.3], hound, 0.006, WIRE, 0.006, 3);
  if (!sail) return;
  const [low, high, jib] = sail.split(',');
  cloth(b, [[0, top + 0.55, -0.36], [0.42, top + 0.6, 1.75], [0.22, mast - 0.2, 0.62], [0, mast - 0.1, -0.2]], 0.16, [low, low, low, high], { roach: 0.32 });
  cloth(b, [[0, top + 1.1, -L * 0.3], [0.28, top + 0.65, -0.5], [0.02, mast * 0.71, -0.28], [0, mast * 0.71, -0.3]], 0.1, [jib, jib, jib]);
  for (const v of [0.3, 0.52, 0.72, 0.9]) { const y = lerp(top + 0.58, mast - 0.15, v); b.rod([0.05, y, -0.3 + v * 0.1], [lerp(0.42, 0.22, v) + 0.05, y + 0.02, lerp(1.75, 0.62, v) + 0.32 * Math.sin(Math.PI * v)], 0.012, '#e9ebe6', 0.012, 3); }
});

/** Quillard de sport sur sa remorque. */
export const keelboat = (color, mast) => keep(`k${color}${mast}`, (b) => {
  const F = raised(form({ L: 7.6, B: 2.45, keel: -0.12, sheer: [0.82, 0.7, 0.66], plan: 0.9, stern: 0.82, hard: 0.55, rake: 0.5 }), 1.25);
  shell(b, F, { color, bottom: '#28384a', stripe: '#c33a2c', line: 1.36, rub: null, fine: { n: 14, m: 5 } });
  deck(b, F, 0.004, 0.5, GEL, 0.07);
  well(b, F, 0.5, 1, 1.5, { inset: 0.3 });
  house(b, { z0: -1.7, z1: 0.1, w0: 0.45, w1: 0.72, y: 1.95, h: 2.26, front: 0.6, lean: 0.1, side: [[0.35, 0.85]], screen: 0, rear: true, over: 0.01, v: [0.3, 0.75] });
  // Quille et bulbe, remorque à deux essieux et chandelles.
  b.add(new THREE.BoxGeometry(0.07, 0.95, 0.6), '#3a444c', { pos: [0, 0.75, 0.1] });
  b.add(new THREE.SphereGeometry(1, 10, 7), '#3a444c', { pos: [0, 0.34, 0.15], scale: [0.14, 0.13, 0.75] });
  for (const s of [-1, 1]) {
    b.rod([s * 0.62, 0.42, 2.9], [s * 0.62, 0.42, -2.4], 0.05, '#8f979c', 0.05, 5);
    b.rod([s * 0.62, 0.42, -2.4], [0, 0.42, -4.2], 0.05, '#8f979c', 0.05, 5);
    for (const z of [0.7, 1.5]) wheel(b, s * 0.95, 0.32, z, 0.32);
    for (const z of [-1.7, 2.1]) { b.rod([s * 0.62, 0.42, z], [s * 0.72, 1.3, z], 0.035, '#8f979c', 0.035, 5); b.add(new THREE.BoxGeometry(0.1, 0.3, 0.3), DARK, { pos: [s * 0.72, 1.34, z], rot: [0, 0, -s * 0.6] }); }
  }
  for (const z of [-1.7, 0.7, 1.5, 2.9]) b.rod([-0.95, 0.4, z], [0.95, 0.4, z], 0.045, '#8f979c', 0.045, 5);
  if (mast) {
    rig(b, { z: -0.75, y: 2.26, top: mast, beam: 1.1, chain: 1.95, stem: [0, 2.05, -3.6], stern: [0, 1.95, 3.78], r: 0.055 });
    furled(b, -0.68, 2.95, 2.9, 0.12, '#24507f');
  } else b.rod([0, 2.5, -4.3], [0, 2.35, 4.6], 0.05, ALU, 0.045, 6); // mât couché sur le pont
});

/** Semi-rigide sur remorque, ou à flot. */
export const rib = (tube, wheels) => keep(`r${tube}${wheels}`, (b) => {
  const h = new Builder();
  ribParts(h, { tube, band: tube === '#c7452f' ? '#e9ebe8' : tube });
  b.merge(h.build(), new THREE.Matrix4().makeTranslation(0, wheels ? 0.62 : 0, 0));
  if (!wheels) return;
  b.rod([0, 0.36, 2], [0, 0.4, -3.6], 0.045, '#8f979c', 0.045, 5);
  b.rod([-0.85, 0.3, 0.7], [0.85, 0.3, 0.7], 0.04, '#8f979c', 0.04, 5);
  for (const s of [-1, 1]) { wheel(b, s * 0.85, 0.3, 0.7, 0.3); b.rod([s * 0.42, 0.42, 2.2], [s * 0.42, 0.42, -1.2], 0.045, DARK, 0.045, 5); }
});

/** Annexe retournée, fond en l'air. */
export const tender = (color, L) => keep(`t${color}${L}`, (b) => {
  const F = form({ L, B: L * 0.44, keel: 0, sheer: [0.52, 0.44, 0.42], plan: 0.7, stern: 0.8, hard: 0.38, rake: 0.2 });
  const h = new Builder();
  shell(h, F, { color, bottom: null, stripe: null, rub: '#e9ebe6', fine: { n: 9, m: 4 } });
  h.rod([0, -0.015, -L * 0.3], [0, -0.015, L * 0.5], 0.025, '#59646e', 0.025, 4);
  for (const s of [-1, 1]) h.rod([s * L * 0.09, 0.02, -L * 0.1], [s * L * 0.09, 0.02, L * 0.48], 0.015, '#59646e', 0.015, 4);
  b.merge(h.build(), new THREE.Matrix4().makeRotationZ(Math.PI).setPosition(0, 0.46, 0));
});

/** Planche ou kayak rangé sur un râtelier. */
export const slim = (color) => keep(`s${color}`, (b) => {
  const F = form({ L: 3.7, B: 0.68, keel: 0, sheer: [0.34, 0.24, 0.28], plan: 0.75, stern: 0.2, hard: 0.5, rake: 0.1 });
  skin(b, F, -9, 9, color, { n: 12, m: 4 });
  deck(b, F, 0.004, 1, color, 0.03, 10);
  b.add(new THREE.CapsuleGeometry(0.19, 0.6, 3, 10).rotateX(Math.PI / 2), DARK, { pos: [0, 0.24, 0.1], scale: [1, 0.22, 1] });
});

/** Optimist de l'école sur le sable. @param pram {hull, inside, rim} coque du vrai modèle, simplifiée */
export const optimist = (color, rigged, pram) => keep(`o${color}${rigged}`, (b) => {
  const up = (y) => new THREE.Matrix4().makeTranslation(0, y, 0);
  b.add(pram.hull, color, { matrix: up(0.12) });
  b.add(pram.inside, GEL, { matrix: up(0.12) });
  b.add(pram.rim, '#2a333c', { matrix: up(0.12) });
  b.add(new THREE.BoxGeometry(0.92, 0.024, 0.17), '#b98a55', { pos: [0, 0.41, -0.67] });
  b.add(new THREE.BoxGeometry(0.055, 0.3, 0.36), GEL, { pos: [0, 0.2, -0.2] });
  b.add(new THREE.BoxGeometry(0.98, 0.2, 0.024), GEL, { pos: [0, 0.2, 0] });
  for (const s of [-1, 1]) b.capsule([s * 0.39, 0.25, 0.14], [s * 0.36, 0.26, 0.76], 0.085, '#f4f5f1');
  if (!rigged) return;
  const alu = (p, q, r) => b.rod(p, q, r, ALU, r, 7);
  alu([0, 0.08, -0.675], [0, 2.42, -0.57], 0.022);
  alu([0, 0.63, -0.64], [0.36, 0.66, 1.36], 0.018);
  alu([0.02, 1.12, -0.62], [0.46, 3.02, 0.56], 0.014);
  cloth(b, [[0.01, 0.7, -0.6], [0.36, 0.76, 1.32], [0.45, 2.98, 0.54], [0.02, 2.32, -0.55]], 0.09, ['#f7f8f4', '#f1f2ec', '#f7f8f4', '#f1f2ec'], { nu: 6, seam: 2 });
  b.add(new THREE.CircleGeometry(0.13, 14), '#2468a2', { pos: [0.4, 2.2, 0.05], rot: [0, Math.PI / 2 - 0.25, 0] });
  b.rod([0.34, 0.65, 1.2], [0.05, 0.2, 0.1], 0.006, '#d9dcd6', 0.006, 3);
});
