// Jeune navigateur : assis au vent, il se penche au rappel et tient barre et écoute.
import * as THREE from 'three';
import { Builder, loft, stretchBetween } from './geometry.js';
import { damp, clamp } from './util.js';

export const SKINS = ['#f3cdb0', '#d9a27c', '#a86f4c', '#6b4430'];
export const SUIT = '#1d2a36';
export const ACCENT = '#3a4b5a';

/** L'équipier se distingue du barreur par son gilet et son couvre-chef. */
export const mateLook = (helm) => ({
  skin: (Number(helm.skin) + 1) % 3,
  headgear: helm.headgear === 'hair' ? 'cap' : 'hair',
  jacket: helm.jacket === '#1c5fa8' ? '#d3352b' : '#1c5fa8',
});

export const ARM = 0.235; // bras et avant-bras (m, modèle enfant)
const DIR = new THREE.Vector3();

/** Bras ou jambe en deux segments : place le coude (ou le genou) et la main (ou le pied) au plus près de sa cible. */
export function bendLimb(root, target, L1, L2, bend, joint, end) {
  DIR.subVectors(target, root);
  const d = Math.min(DIR.length(), L1 + L2 - 0.004);
  DIR.normalize();
  const cosA = clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1);
  bend.addScaledVector(DIR, -DIR.dot(bend)).normalize();
  joint.copy(root).addScaledVector(DIR, L1 * cosA).addScaledVector(bend, L1 * Math.sqrt(1 - cosA * cosA));
  end.copy(root).addScaledVector(DIR, d);
}

// --- Gilet d'aide à la flottabilité, coupe de dériveur ---

const DARK = '#1b2127';
const REFLECT = '#dfe5e6';
const mixed = (a, b, k) => a + (b - a) * k;

/** Point du gilet : angle depuis le sternum (0 devant, π dans le dos), hauteur, épaisseur hors du buste. */
function around(angle, y, out) {
  const round = (v) => Math.sign(v) * Math.abs(v) ** 0.78;
  const chest = 1 - 0.16 * clamp((y - 0.27) / 0.11, 0, 1) - 0.05 * clamp((0.14 - y) / 0.08, 0, 1);
  return [round(Math.sin(angle)) * (0.113 * chest + out), y, -round(Math.cos(angle)) * (0.081 * chest + out)];
}

/** Panneau de mousse : bombé au milieu, pincé aux coutures. `from` et `to` : bords (angle) selon la hauteur 0..1. */
function foam(b, color, y0, y1, from, to, thick, { nu = 7, nv = 5, base = 0.006 } = {}) {
  const swell = (k) => Math.min(1, Math.sin(Math.PI * k) * 1.9) ** 0.55;
  const rows = Array.from({ length: nv + 1 }, (_, j) => {
    // Les rangs se resserrent vers les bords, là où la mousse s'arrondit.
    const v = 0.5 - 0.5 * Math.cos((Math.PI * j) / nv);
    return Array.from({ length: nu + 1 }, (_, i) => {
      const u = 0.5 - 0.5 * Math.cos((Math.PI * i) / nu);
      return around(mixed(from(v), to(v), u), mixed(y0, y1, v), base + thick * swell(u) * swell(v));
    });
  });
  b.add(loft(rows), color);
}

function vest(b, jacket) {
  const deep = `#${new THREE.Color(jacket).multiplyScalar(0.62).getHexString()}`;
  const flat = (a) => () => a;
  const WAIST = 0.075;
  const SEAM = 0.2;
  const TOP = 0.372;
  for (const s of [-1, 1]) {
    const mirror = (from, to) => (s > 0 ? [from, to] : [(v) => -to(v), (v) => -from(v)]);
    // Devant : deux panneaux de chaque côté du zip, encolure en V et emmanchure échancrée.
    foam(b, jacket, WAIST, SEAM - 0.002, ...mirror(flat(0.07), flat(1.12)), 0.03);
    foam(b, jacket, SEAM + 0.002, TOP, ...mirror((v) => 0.07 + 0.3 * v ** 2.6, (v) => 1.16 - 0.16 * v ** 0.7), 0.028);
    // Flancs.
    foam(b, DARK, WAIST + 0.006, 0.245, ...mirror(flat(1.08), flat(2.06)), 0.01, { nu: 5, nv: 3, base: 0.008 });
    // Dos : panneau d'épaule.
    foam(b, jacket, SEAM + 0.002, TOP, ...mirror((v) => Math.PI - 1.16 + 0.16 * v ** 0.7, (v) => Math.PI - 0.012 - 0.42 * v ** 3), 0.024);
    // Bretelle épaisse par-dessus l'épaule, bande réfléchissante cousue dessus.
    const strap = (half, lift, color, a0, a1) => b.add(loft(Array.from({ length: 9 }, (_, i) => {
      const a = mixed(a0, a1, i / 8);
      // Les bouts rentrent sous la mousse, devant comme derrière.
      const [y, z] = [0.316 + Math.sin(a) * (0.066 + lift), -Math.cos(a) * (0.074 + lift)];
      return [-1, -0.8, 0, 0.8, 1].map((k) => {
        const edge = Math.abs(k) === 1 ? 0.016 : 0;
        return [s * (0.079 - Math.sin(a) * 0.008) + k * half, y - Math.sin(a) * edge - Math.max(0, k * s) * 0.012, z + Math.cos(a) * edge];
      });
    }), { flip: true }), color);
    strap(0.027, 0.012, jacket, 0.1, Math.PI - 0.1);
    strap(0.014, 0.0145, REFLECT, 0.95, 1.55);
  }
  foam(b, deep, WAIST, SEAM - 0.002, flat(Math.PI - 1.12), flat(Math.PI + 1.12), 0.026, { nu: 9 });
  // Liseré réfléchissant au milieu du dos.
  foam(b, REFLECT, 0.262, 0.28, flat(Math.PI - 0.5), flat(Math.PI + 0.5), 0.0015, { nu: 6, nv: 1, base: 0.0325 });
  // Zip et son curseur.
  b.add(new THREE.BoxGeometry(0.013, 0.205, 0.012), DARK, { pos: [0, 0.18, -0.094] });
  b.add(new THREE.BoxGeometry(0.009, 0.022, 0.008), REFLECT, { pos: [0, 0.262, -0.103] });
  // Sangle de taille, boucle à clip et brin libre.
  const belt = (y) => Array.from({ length: 29 }, (_, i) => around((i / 28) * Math.PI * 2, y, 0.0405));
  b.add(loft([belt(0.112), belt(0.132)]), DARK);
  b.add(new THREE.BoxGeometry(0.044, 0.03, 0.012), '#39424a', { pos: [0, 0.122, -0.124] });
  b.add(new THREE.BoxGeometry(0.018, 0.018, 0.005), '#0f1316', { pos: [0, 0.122, -0.131] });
  b.add(new THREE.BoxGeometry(0.014, 0.05, 0.004), DARK, { pos: [0.036, 0.094, -0.121], rot: [0, 0, 0.18] });
  // Sifflet au bout de sa cordelette, à l'épaule gauche.
  b.rod([-0.07, 0.305, -0.108], [-0.066, 0.262, -0.118], 0.0022, '#f2f3ee', 0.0022, 4);
  b.capsule([-0.074, 0.254, -0.12], [-0.056, 0.254, -0.122], 0.0065, '#f2762b');
}

export function torsoGeometry(jacket) {
  const b = new Builder();
  b.add(new THREE.CapsuleGeometry(0.095, 0.2, 3, 12), SUIT, { pos: [0, 0.18, 0], scale: [1.18, 1, 0.8] });
  vest(b, jacket);
  return b.build();
}

export function headGeometry(skin, headgear) {
  const b = new Builder();
  const hair = ['#5a3b22', '#2b1d14', '#1a1411', '#120e0c'][SKINS.indexOf(skin)] || '#3a281a';
  b.add(new THREE.CylinderGeometry(0.04, 0.045, 0.07, 10), skin, { pos: [0, 0.02, 0] });
  b.add(new THREE.SphereGeometry(0.1, 16, 12), skin, { pos: [0, 0.135, 0], scale: [0.92, 1.1, 0.98] });
  b.add(new THREE.SphereGeometry(0.017, 8, 6), skin, { pos: [0, 0.123, -0.1], scale: [0.85, 1, 1] });
  for (const s of [-1, 1]) {
    b.add(new THREE.SphereGeometry(0.02, 6, 4), skin, { pos: [s * 0.092, 0.13, 0.004], scale: [0.5, 1, 0.8] });
    // Lunettes de soleil.
    b.add(new THREE.SphereGeometry(0.029, 8, 6), '#14181d', { pos: [s * 0.036, 0.15, -0.081], scale: [1.08, 0.78, 0.55] });
    b.add(new THREE.BoxGeometry(0.006, 0.009, 0.09), '#14181d', { pos: [s * 0.088, 0.155, -0.045] });
  }
  b.add(new THREE.BoxGeometry(0.03, 0.007, 0.01), '#14181d', { pos: [0, 0.156, -0.098] });
  b.add(new THREE.CapsuleGeometry(0.005, 0.03, 3, 6), '#a5574c', { pos: [0, 0.084, -0.089], rot: [0, 0, Math.PI / 2] });
  const dome = (r, sy, color, y, z = 0.006) =>
    b.add(new THREE.SphereGeometry(r, 16, 7, 0, Math.PI * 2, 0, Math.PI * 0.52), color, { pos: [0, y, z], scale: [0.98, sy, 1.04] });
  const nape = () => b.add(new THREE.SphereGeometry(0.1, 14, 9), hair, { pos: [0, 0.145, 0.018], scale: [0.98, 0.98, 0.96] });
  if (headgear === 'cap') {
    nape();
    dome(0.107, 1.02, '#f2f3ee', 0.165);
    b.add(new THREE.CylinderGeometry(0.085, 0.09, 0.012, 20, 1, false, Math.PI / 2, Math.PI), '#1c5fa8', { pos: [0, 0.172, -0.062], rot: [0.12, 0, 0], scale: [0.95, 1, 1.05] });
    b.add(new THREE.SphereGeometry(0.012, 8, 6), '#1c5fa8', { pos: [0, 0.275, 0.006] });
  } else if (headgear === 'beanie') {
    nape();
    dome(0.111, 1.22, '#d3352b', 0.155);
    b.add(new THREE.TorusGeometry(0.102, 0.018, 8, 22), '#f2f3ee', { pos: [0, 0.162, 0.006], rot: [Math.PI / 2, 0, 0], scale: [0.98, 1.05, 1.1] });
    b.add(new THREE.SphereGeometry(0.03, 10, 8), '#f2f3ee', { pos: [0, 0.3, 0.006] });
  } else if (headgear === 'helmet') {
    dome(0.121, 1.05, '#f5b81c', 0.142);
    b.add(new THREE.TorusGeometry(0.119, 0.009, 6, 22), '#20272e', { pos: [0, 0.144, 0.006], rot: [Math.PI / 2, 0, 0], scale: [0.98, 1.04, 1] });
    for (const s of [-1, 1]) b.rod([s * 0.1, 0.14, 0], [0, 0.03, -0.055], 0.006, '#20272e', 0.006, 5);
  } else {
    nape();
    dome(0.112, 1.06, hair, 0.15, 0.01);
    b.add(new THREE.SphereGeometry(0.05, 12, 10), hair, { pos: [0, 0.17, 0.12], scale: [0.7, 0.9, 1] });
    b.capsule([0, 0.165, 0.14], [0, 0.03, 0.17], 0.026, hair);
    b.add(new THREE.TorusGeometry(0.026, 0.009, 6, 12), '#f5b81c', { pos: [0, 0.17, 0.135] });
  }
  return b.build();
}

/** Assis sur une coque de catamaran, pieds posés sur le trampoline. */
function flatLegsGeometry() {
  const b = new Builder();
  b.add(new THREE.SphereGeometry(0.115, 14, 10), SUIT, { pos: [0, 0.055, 0], scale: [1.2, 0.72, 1] });
  for (const s of [-1, 1]) {
    b.capsule([s * 0.075, 0.06, -0.03], [s * 0.11, 0.24, -0.27], 0.058, SUIT);
    b.capsule([s * 0.11, 0.24, -0.27], [s * 0.1, 0.055, -0.5], 0.046, SUIT);
    b.add(new THREE.SphereGeometry(0.052, 8, 6), ACCENT, { pos: [s * 0.11, 0.25, -0.275] });
    b.capsule([s * 0.1, 0.045, -0.5], [s * 0.1, 0.04, -0.6], 0.04, '#11171d');
  }
  return b.build();
}

/** Au trapèze : jambes tendues, pieds contre la coque, ceinture de trapèze à la taille. */
const STAND = 0.76;
function standingLegsGeometry() {
  const b = new Builder();
  b.add(new THREE.SphereGeometry(0.115, 14, 10), SUIT, { pos: [0, 0.055, 0], scale: [1.2, 0.8, 0.95] });
  b.add(new THREE.TorusGeometry(0.125, 0.03, 8, 20), '#20272e', { pos: [0, 0.08, 0], rot: [Math.PI / 2, 0, 0], scale: [1.1, 0.9, 1] });
  for (const s of [-1, 1]) {
    b.capsule([s * 0.075, 0.02, 0], [s * 0.1, -0.36, -0.05], 0.06, SUIT);
    b.capsule([s * 0.1, -0.36, -0.05], [s * 0.12, -0.7, 0], 0.046, SUIT);
    b.capsule([s * 0.12, -0.73, 0.02], [s * 0.12, -0.735, -0.1], 0.04, '#11171d');
  }
  return b.build();
}

function legsGeometry() {
  const b = new Builder();
  b.add(new THREE.SphereGeometry(0.115, 14, 10), SUIT, { pos: [0, 0.055, 0], scale: [1.2, 0.72, 1] });
  for (const s of [-1, 1]) {
    // Cuisse vers l'intérieur du cockpit, genou plié, pied sous la sangle.
    b.capsule([s * 0.075, 0.05, -0.03], [s * 0.095, 0.075, -0.31], 0.058, SUIT);
    b.capsule([s * 0.095, 0.075, -0.31], [s * 0.09, -0.19, -0.37], 0.046, SUIT);
    b.add(new THREE.SphereGeometry(0.052, 8, 6), ACCENT, { pos: [s * 0.095, 0.082, -0.315] });
    b.capsule([s * 0.09, -0.215, -0.36], [s * 0.09, -0.225, -0.46], 0.04, '#11171d');
  }
  return b.build();
}

export class Sailor {
  constructor({ skin = 1, headgear = 'cap', jacket = '#d3352b' }, seat = { x: 0.47, y: 0.31, z: 0.34 }, trapeze = null, size = 1) {
    this.seat = { ...seat, x: seat.x / size, y: seat.y / size, z: seat.z / size };
    this.size = size;
    this.trapeze = trapeze;
    this.out = false;
    this.wire = 0; // 0 assis, 1 debout au trapèze
    this.hips = new THREE.Vector3();
    this.root = new THREE.Group();
    this.root.scale.setScalar(size);
    this.material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, envMapIntensity: 0.6 });
    const mesh = (g) => {
      const m = new THREE.Mesh(g, this.material);
      m.castShadow = m.receiveShadow = true;
      return m;
    };
    const skinHex = SKINS[skin] || SKINS[1];
    this.body = new THREE.Group();
    this.root.add(this.body);
    this.legs = mesh(seat.flat ? flatLegsGeometry() : legsGeometry());
    this.body.rotation.order = 'YXZ';
    this.body.add(this.legs);
    if (trapeze) {
      this.stand = mesh(standingLegsGeometry());
      this.body.add(this.stand);
    }
    this.torso = new THREE.Group();
    this.torso.position.y = 0.07;
    this.torso.add(mesh(torsoGeometry(jacket)));
    this.head = mesh(headGeometry(skinHex, headgear));
    this.head.position.y = 0.375;
    this.torso.add(this.head);
    this.body.add(this.torso);

    const sleeve = new THREE.MeshStandardMaterial({ color: SUIT, roughness: 0.75 });
    const glove = new THREE.MeshStandardMaterial({ color: '#e8eae6', roughness: 0.7 });
    const forearm = new THREE.MeshStandardMaterial({ color: skinHex, roughness: 0.65 });
    this.extra = [sleeve, glove, forearm];
    this.arms = [-1, 1].map((side) => {
      const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.036, 0.9, 3, 8).scale(1, 0.95, 1), sleeve);
      const lower = new THREE.Mesh(new THREE.CapsuleGeometry(0.028, 0.9, 3, 8).scale(1, 0.95, 1), forearm);
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.034, 10, 8), glove);
      upper.castShadow = lower.castShadow = true;
      this.root.add(upper, lower, hand);
      return { side, upper, lower, hand };
    });
    this.side = 1;
    this.lean = 0;
    this.v = [0, 1, 2, 3].map(() => new THREE.Vector3());
  }

  /**
   * @param o {side: bord au vent ±1, hike 0..1, turn: barre, luff, time}
   * @param tiller, sheet : positions des deux mains dans le repère du bateau
   */
  update(dt, o, tiller, sheet) {
    const { outward, over = -0.17 } = this.seat; // assis face à la mer ; passage par-dessus le roof
    const facing = outward ? -1 : 1;
    this.side = damp(this.side, o.side, 5.5, dt);
    const p = clamp(this.side, -1, 1);
    const crossing = 1 - Math.abs(p);
    this.lean = damp(this.lean, 0.06 + o.hike * 0.95 + Math.abs(o.turn) * 0.18, 4, dt);
    // Se glisse d'un bord à l'autre en passant accroupi sous la bôme.
    this.body.position.set(p * this.seat.x, this.seat.y + crossing * over, this.seat.z);
    this.body.rotation.y = (facing * p * Math.PI) / 2;
    if (this.trapeze) {
      // Il sort quand il faut vraiment du rappel, et ne rentre qu'une fois le bateau soulagé.
      this.out = crossing < 0.25 && o.hike > (this.out ? 0.22 : 0.5);
      this.wire = damp(this.wire, this.out ? 1 : 0, 4.5, dt);
      const w = this.wire;
      const a = 1.02 + 0.22 * o.hike;
      const [fx, fy] = this.trapeze.foot;
      this.body.position.x += (p * (fx + Math.sin(a) * STAND) - this.body.position.x) * w;
      this.body.position.y += (fy + Math.cos(a) * STAND - this.body.position.y) * w;
      this.body.rotation.x = a * w;
      this.legs.visible = this.legs.visible && w < 0.5;
      this.stand.visible = w >= 0.5;
      this.hips.set(0, 0.1, -0.12).applyEuler(this.body.rotation).add(this.body.position);
    }
    this.torso.rotation.x = this.lean * (1 - crossing) * (1 - 0.85 * this.wire) * (outward ? -0.45 : 1) - crossing * 0.75;
    this.torso.rotation.z = Math.sin(o.time * 1.3) * 0.02 + o.turn * 0.08 * Math.sign(p || 1);
    // La tête compense l'inclinaison et regarde vers l'avant du bateau.
    this.head.rotation.set(-this.torso.rotation.x * 0.7 + 0.04 - this.wire * 0.55, -p * facing * 0.95 + Math.sin(o.time * 0.45) * 0.14, 0, 'YXZ');
    this.body.updateMatrix();
    this.torso.updateMatrix();

    // Face au cockpit, la main arrière tient la barre, l'autre l'écoute.
    const [shoulder, elbow, bend, target] = this.v;
    for (const arm of this.arms) {
      const aft = arm.side * p < 0;
      const hand = target.copy(aft ? tiller : sheet).divideScalar(this.size);
      shoulder.set(arm.side * 0.135, 0.315, 0).applyMatrix4(this.torso.matrix).applyMatrix4(this.body.matrix);
      bendLimb(shoulder, hand, ARM, ARM, bend.set(0, -1, 0.35 * (aft ? 1 : -1)), elbow, arm.hand.position);
      stretchBetween(arm.upper, shoulder, elbow);
      stretchBetween(arm.lower, elbow, arm.hand.position);
    }
  }

  /** Position d'une main dans le repère du bateau : 0 bâbord, 1 tribord du corps. */
  grip(i, out) {
    return out.copy(this.arms[i].hand.position).multiplyScalar(this.size);
  }

  dispose() {
    this.root.traverse((o) => o.geometry?.dispose());
    this.material.dispose();
    this.extra.forEach((m) => m.dispose());
  }
}
