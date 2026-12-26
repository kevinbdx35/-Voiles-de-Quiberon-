// Paddle et kayak : coques, pagayeurs animés coup par coup. Même interface que Boat pour le jeu et les caméras.
import * as THREE from 'three';
import { Builder, loft, stretchBetween } from './geometry.js';
import { ACCENT, ARM, SKINS, SUIT, bendLimb, headGeometry, mateLook, torsoGeometry } from './sailor.js';
import { CLASSES, classOf } from './classes.js';
import { WAKES } from './wake.js';
import { soakAll } from './wet.js';
import { clamp, damp, lerp, smoothstep } from './util.js';

const SIZE = 1.2; // adultes : le modèle de base est un enfant
const DARK = '#23282e';

/** Coque fermée, faces tournées vers l'extérieur quel que soit le sens des sections. */
function solid(rings) {
  // Bouts refermés : chaque anneau extrême se resserre en un point.
  const point = (r) => r.map(() => [0, (r[0][1] + r[r.length / 2][1]) / 2, r[0][2]]);
  const sections = [point(rings[0]), rings[0], ...rings, rings[rings.length - 1], point(rings[rings.length - 1])];
  const volume = (g) => {
    const p = g.attributes.position;
    const v = [0, 1, 2].map(() => new THREE.Vector3());
    let sum = 0;
    for (let i = 0; i < g.index.count; i += 3) {
      v.forEach((w, k) => w.fromBufferAttribute(p, g.index.array[i + k]));
      sum += v[0].dot(v[1].cross(v[2]));
    }
    return sum;
  };
  const g = loft(sections, { closed: true });
  return volume(g) > 0 ? g : loft(sections, { closed: true, flip: true });
}

/** Demi-section droite [x, y], de la quille au milieu du pont, complétée par symétrie. */
const ring = (half, z) => [...half, ...half.slice(1, -1).reverse().map(([x, y]) => [-x, y])].map(([x, y]) => [x, y, z]);

const stations = (n) => Array.from({ length: n + 1 }, (_, i) => i / n);
/** Les mêmes, plus serrées aux deux bouts. */
const tapered = (n) => stations(n).map((t) => (1 - Math.cos(Math.PI * t)) / 2);

// --- Paddle ---

const BOARD = 3.8;
const boardZ = (t) => (t - 0.5) * BOARD;
const boardHalf = (t) => 0.385 * Math.min(1, Math.sin(Math.PI * Math.min(0.5, (t + 0.004) * 0.78)) ** 0.62) * (t > 0.6 ? 1 - 0.5 * ((t - 0.6) / 0.4) ** 2.4 : 1);
const boardLift = (t) => 0.2 * Math.max(0, 1 - t / 0.42) ** 2.2 + 0.035 * Math.max(0, (t - 0.7) / 0.3) ** 2;
const DECK = 0.095;

function boardGeometry() {
  return solid(tapered(40).map((t) => {
    const w = Math.max(0.012, boardHalf(t));
    const y = boardLift(t);
    const thin = 0.45 + 0.55 * Math.min(1, t / 0.1, (1.02 - t) / 0.08);
    const h = 0.075 * thin;
    const mid = DECK - 0.075 + y;
    return ring([[0, mid - h], [w * 0.7, mid - h], [w * 0.93, mid - h * 0.72], [w, mid], [w * 0.94, mid + h * 0.75], [w * 0.75, mid + h], [0, mid + h]], boardZ(t));
  }));
}

/** Bande posée sur le pont, de t0 à t1, large de `k` fois la planche. */
function deckBand(t0, t1, k0, k1 = k0) {
  return loft(stations(14).map((i) => {
    const t = lerp(t0, t1, i);
    const w = boardHalf(t) * 0.75 * lerp(k0, k1, i);
    const y = DECK + boardLift(t) + 0.004;
    return [[-w, y, boardZ(t)], [0, y, boardZ(t)], [w, y, boardZ(t)]];
  }));
}

function boardDetails() {
  const b = new Builder();
  b.add(deckBand(0.36, 0.93, 0.97), '#4b565f');
  for (let i = 0; i < 5; i++) b.add(new THREE.BoxGeometry(0.008, 0.004, 1.9), '#3b454d', { pos: [(i - 2) * 0.11, DECK + 0.005, 0.42] });
  b.add(new THREE.BoxGeometry(0.44, 0.03, 0.05), '#4b565f', { pos: [0, DECK + 0.045, boardZ(0.92)] }); // cale-pied arrière
  b.capsule([0, DECK + 0.028, -0.09], [0, DECK + 0.028, 0.09], 0.014, DARK); // poignée de portage
  // Filet élastique à l'avant.
  const y = (z) => DECK + boardLift(z / BOARD + 0.5) + 0.012;
  for (const s of [-1, 1]) {
    b.rod([s * 0.2, y(-0.75), -0.75], [-s * 0.18, y(-1.1), -1.1], 0.004, DARK, 0.004, 5);
    b.rod([s * 0.18, y(-1.1), -1.1], [-s * 0.14, y(-1.38), -1.38], 0.004, DARK, 0.004, 5);
    for (const [x, z] of [[0.2, -0.75], [0.18, -1.1], [0.14, -1.38]]) b.add(new THREE.CylinderGeometry(0.014, 0.014, 0.014, 8), DARK, { pos: [s * x, y(z), z] });
  }
  // Leash en spirale, posé à l'arrière, et aileron.
  for (let i = 0; i < 9; i++) b.add(new THREE.TorusGeometry(0.026, 0.006, 5, 12), '#1c5fa8', { pos: [0.05 - i * 0.012, DECK + 0.04, 1.36 + i * 0.022], rot: [0, 0.3, 0] });
  b.add(new THREE.BoxGeometry(0.012, 0.2, 0.16), DARK, { pos: [0, -0.13, 1.42], rot: [0.35, 0, 0] });
  return b.build();
}

// --- Kayak ouvert, une ou deux places ---

/** @param seats abscisses des sièges, @param half demi-longueur, @param wide demi-largeur */
function kayakShape(half, wide, seats) {
  const zAt = (t) => (t * 2 - 1) * half;
  const beam = (t) => wide * Math.max(0.03, Math.sin(Math.PI * clamp(t, 0, 1)) ** 0.66) * (t < 0.5 ? 1 - 0.1 * (1 - t * 2) : 1);
  const sheer = (t) => 0.2 + 0.17 * Math.abs(t * 2 - 1) ** 3 * (t < 0.5 ? 1 : 0.65);
  const keel = (t) => -0.095 + 0.27 * Math.abs(t * 2 - 1) ** 5;
  // Creux des jambes et du siège, un par place.
  const well = (z) => Math.max(...seats.map((c) => smoothstep(c - 1.08, c - 0.86, z) * (1 - smoothstep(c + 0.24, c + 0.4, z))));
  const floor = (t) => lerp(sheer(t) + 0.035 * Math.sin(Math.PI * t), 0.07, well(zAt(t)));
  return { zAt, beam, sheer, keel, floor };
}

function kayakGeometry(half, wide, seats) {
  const k = kayakShape(half, wide, seats);
  return solid(tapered(64).map((t) => {
    const w = k.beam(t);
    const [s, b, f] = [k.sheer(t), k.keel(t), k.floor(t)];
    return ring([[0, b], [w * 0.45, b + 0.012], [w * 0.82, lerp(b, s, 0.3)], [w * 0.98, lerp(b, s, 0.62)], [w, s - 0.03], [w * 0.95, s], [w * 0.8, s + 0.012], [w * 0.68, lerp(s, f, 0.45)], [w * 0.58, f + 0.008], [0, f]], k.zAt(t));
  }));
}

/** Masque : l'eau ne se dessine pas dans les creux. */
function kayakLid(half, wide, seats) {
  const k = kayakShape(half, wide, seats);
  return loft(stations(20).map((t) => [[-k.beam(t) * 0.8, k.sheer(t), k.zAt(t)], [k.beam(t) * 0.8, k.sheer(t), k.zAt(t)]]));
}

function kayakDetails(half, wide, seats) {
  const b = new Builder();
  const k = kayakShape(half, wide, seats);
  const top = (z) => k.floor((z / half + 1) / 2);
  for (const c of seats) {
    // Siège et dossier souples, cale-pieds.
    b.add(new THREE.BoxGeometry(0.4, 0.035, 0.36), DARK, { pos: [0, 0.092, c + 0.02] });
    b.add(new THREE.CapsuleGeometry(0.05, 0.24, 3, 10), DARK, { pos: [0, 0.27, c + 0.21], rot: [0.12, 0, Math.PI / 2], scale: [3.2, 1, 0.5] });
    b.add(new THREE.CapsuleGeometry(0.02, 0.26, 3, 8), '#f7b90f', { pos: [0, 0.4, c + 0.23], rot: [0, 0, Math.PI / 2], scale: [1, 1, 0.6] });
    for (const s of [-1, 1]) {
      b.rod([s * 0.2, 0.32, c + 0.2], [s * (wide * 0.8), 0.21, c - 0.2], 0.007, '#11171d', 0.007, 5);
      for (let i = 0; i < 4; i++) b.add(new THREE.BoxGeometry(0.05, 0.018, 0.014), DARK, { pos: [s * wide * 0.6, 0.1 + i * 0.004, c - 0.62 - i * 0.07] });
    }
  }
  // Trappe avant, élastiques du coffre arrière, poignées aux deux bouts.
  const hatch = seats[0] - 1.02 > -half + 0.45 ? (-half + seats[0] - 0.95) / 2 : -half + 0.45;
  b.add(new THREE.CylinderGeometry(0.1, 0.105, 0.025, 20), DARK, { pos: [0, top(hatch) + 0.012, hatch] });
  const rear = Math.max(...seats) + 0.45;
  const y = 0.265;
  for (const s of [-1, 1]) for (const z of [rear, rear + 0.22]) b.rod([s * wide * 0.62, y, z], [-s * wide * 0.52, y, z + 0.22], 0.005, '#11171d', 0.005, 5);
  for (const end of [-1, 1]) {
    const z = end * (half - 0.1);
    b.add(new THREE.TorusGeometry(0.045, 0.01, 6, 12, Math.PI), DARK, { pos: [0, top(z) - 0.005, z], rot: [0, Math.PI / 2, 0] });
  }
  return b.build();
}

// --- Pagaies : axe le long de Y, face de pale vers Z ---

const DOUBLE = 2.2;
const SINGLE = 1.9;

function blade(b, y, up, w, h, color) {
  b.add(new THREE.SphereGeometry(0.5, 14, 10), color, { pos: [0, y + (up * h) / 2, 0], scale: [w, h, 0.03] });
  b.rod([0, y, 0], [0, y + up * h * 0.62, 0], 0.015, color, 0.007, 7);
}

function doublePaddle() {
  const b = new Builder();
  const end = DOUBLE / 2 - 0.44;
  b.rod([0, -end, 0], [0, end, 0], 0.015, '#2a3138');
  for (const s of [-1, 1]) {
    blade(b, s * end, s, 0.17, 0.45, '#f7b90f');
    b.add(new THREE.TorusGeometry(0.02, 0.007, 6, 12), '#11171d', { pos: [0, s * (end - 0.1), 0], rot: [Math.PI / 2, 0, 0] }); // bague anti-gouttes
  }
  return b.build();
}

/** Origine en bas de la pale. */
function singlePaddle() {
  const b = new Builder();
  blade(b, 0.44, -1, 0.2, 0.44, '#f7b90f');
  b.rod([0, 0.4, 0], [0, SINGLE, 0], 0.015, '#2a3138');
  b.capsule([-0.05, SINGLE, 0], [0.05, SINGLE, 0], 0.017, DARK);
  return b.build();
}

// --- Pagayeur ---

const LEG = 0.39;
const FOOT = 0.17; // écart des pieds sur la planche

function seatedLegs() {
  const b = new Builder();
  b.add(new THREE.SphereGeometry(0.115, 14, 10), SUIT, { pos: [0, 0.055, 0], scale: [1.2, 0.72, 1] });
  for (const s of [-1, 1]) {
    b.capsule([s * 0.075, 0.05, -0.03], [s * 0.125, 0.17, -0.34], 0.056, SUIT);
    b.capsule([s * 0.125, 0.17, -0.34], [s * 0.1, 0.03, -0.64], 0.044, SUIT);
    b.add(new THREE.SphereGeometry(0.05, 8, 6), ACCENT, { pos: [s * 0.125, 0.178, -0.34] });
    b.capsule([s * 0.1, 0.02, -0.66], [s * 0.105, 0.12, -0.69], 0.036, '#11171d');
  }
  return b.build();
}

class Paddler {
  constructor({ skin = 1, headgear = 'cap', jacket = '#d3352b' }, seat, stands, shared) {
    this.seat = seat;
    this.stands = stands;
    this.side = 1; // lu par la caméra
    this.root = new THREE.Group();
    this.material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, envMapIntensity: 0.6 });
    const cloth = (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.72 });
    const skinHex = SKINS[skin] || SKINS[1];
    const [sleeve, glove, forearm] = (this.extra = [cloth(SUIT), cloth('#e8eae6'), cloth(skinHex)]);
    const mesh = (g, m = this.material, parent = this.root) => {
      const o = new THREE.Mesh(g, m);
      o.castShadow = true;
      parent.add(o);
      return o;
    };
    const limb = (r) => new THREE.CapsuleGeometry(r, 0.9, 3, 8).scale(1, 0.95, 1);
    this.body = new THREE.Group();
    this.body.scale.setScalar(SIZE);
    this.root.add(this.body);
    this.legs = [];
    if (stands) {
      mesh(new THREE.SphereGeometry(0.115, 14, 10).scale(1.15, 0.85, 0.95), sleeve, this.body).position.y = 0.05;
      for (const side of [-1, 1]) {
        const foot = mesh(new THREE.CapsuleGeometry(0.045, 0.16, 3, 8).rotateX(Math.PI / 2).scale(1, 0.7, 1), forearm);
        this.legs.push({ side, upper: mesh(limb(0.074), sleeve), lower: mesh(limb(0.054), sleeve), foot });
      }
    } else mesh(seatedLegs(), this.material, this.body);
    this.torso = new THREE.Group();
    this.torso.position.y = 0.07;
    this.torso.rotation.order = 'YXZ';
    this.body.add(this.torso);
    mesh(torsoGeometry(jacket), this.material, this.torso);
    this.head = mesh(headGeometry(skinHex, headgear), this.material, this.torso);
    this.head.position.y = 0.375;
    this.arms = [-1, 1].map((side) => ({ side, upper: mesh(limb(0.036 * SIZE), sleeve), lower: mesh(limb(0.028 * SIZE), forearm), hand: mesh(new THREE.SphereGeometry(0.034 * SIZE, 10, 8), glove) }));
    this.paddle = new THREE.Mesh(stands ? shared.single : shared.double, shared.detail);
    this.paddle.castShadow = true;
    this.paddle.matrixAutoUpdate = false;
    this.root.add(this.paddle);
    this.low = new THREE.Vector3(0.4, 0.2, -0.5); // bas de la pale (paddle)
    this.top = new THREE.Vector3(0.2, 1.6, -0.35);
    this.axis = new THREE.Vector3(stands ? 0 : 1, stands ? 1 : 0, 0);
    this.center = new THREE.Vector3();
    this.tip = new THREE.Vector3(); // pale au travail, dans le repère du bateau
    this.tilt = this.yaw = this.effort = this.bend = 0;
    this.v = Array.from({ length: 7 }, () => new THREE.Vector3());
    this.m = new THREE.Matrix4();
  }

  /** @param swim 0 à bord, 1 dans l'eau du côté `over` */
  update(dt, s, t, swim, over) {
    const helm = clamp(s.rudderInput, -1, 1);
    const work = s.capsized || s.held ? 0 : clamp(Math.max(Math.abs(s.pace), Math.abs(helm) * 0.6) * 1.8, 0, 1);
    this.effort = damp(this.effort, work, 5, dt);
    const phase = s.stroke % 1;
    const pulling = phase < 0.6;
    let q = Math.min(1, phase / 0.6); // 0 : la pale entre devant, 1 : elle sort derrière
    if (s.pace < -0.05) q = 1 - q;
    const [hand, shoulder, elbow, bend, z, x, p] = this.v;

    if (this.stands) this.stand(dt, s, t, phase, q, pulling);
    else this.sit(dt, s, t, helm, q, pulling);
    const { torso, body, axis, center, low } = this;

    // Tombé à l'eau : il flotte à côté, les mains sur le bord, la pagaie posée le long de la coque.
    if (swim > 0.01) {
      const bob = Math.sin(t * 1.7) * 0.03;
      body.position.lerp(p.set(over * 0.78, -0.52 + bob, this.seat.z), swim);
      body.rotation.y = lerp(body.rotation.y, (over * Math.PI) / 2, swim);
      torso.rotation.set(lerp(torso.rotation.x, -0.12, swim), lerp(torso.rotation.y, 0, swim), 0);
      axis.lerp(p.set(0, 0.02, -1), swim).normalize();
      center.lerp(p.set(-over * 0.62, 0.03, this.seat.z), swim);
      low.lerp(p.set(-over * 0.62, 0.03, this.seat.z + 0.9), swim);
    } else body.rotation.y = 0;
    for (const leg of this.legs) for (const part of [leg.upper, leg.lower, leg.foot]) part.visible = swim < 0.3;

    // Pagaie : axe imposé, face de pale tournée vers l'arrière.
    z.set(0, 0, 1).addScaledVector(axis, -axis.z);
    if (z.lengthSq() < 0.05) z.set(0, 1, 0).addScaledVector(axis, -axis.y);
    x.crossVectors(axis, z.normalize());
    const origin = this.stands ? low : center;
    this.paddle.matrix.makeBasis(x, axis, z).setPosition(origin);
    if (this.stands) this.tip.copy(low);
    else this.tip.copy(center).addScaledVector(axis, (s.blade * DOUBLE) / 2 - s.blade * 0.2);

    body.updateMatrix();
    torso.updateMatrix();
    for (const arm of this.arms) {
      if (this.stands) hand.copy(low).addScaledVector(axis, arm.side === s.blade ? 1.3 : SINGLE - 0.01);
      else hand.copy(center).addScaledVector(axis, arm.side * 0.33);
      if (swim > 0.01) hand.lerp(p.set(over * 0.36, 0.13, this.seat.z - over * arm.side * 0.2), swim);
      shoulder.set(arm.side * 0.135, 0.315, 0).applyMatrix4(torso.matrix).applyMatrix4(body.matrix);
      bendLimb(shoulder, hand, ARM * SIZE, ARM * SIZE, bend.set(arm.side * 0.6, -1, 0.2), elbow, arm.hand.position);
      stretchBetween(arm.upper, shoulder, elbow);
      stretchBetween(arm.lower, elbow, arm.hand.position);
    }
    if (swim >= 0.3) return;
    for (const leg of this.legs) {
      hand.set(leg.side * FOOT, DECK + 0.1, 0.06);
      shoulder.set(leg.side * 0.075, 0.03, 0).applyMatrix4(body.matrix);
      bendLimb(shoulder, hand, LEG * SIZE, LEG * SIZE, bend.set(leg.side * 0.3, 0, -1), elbow, p);
      stretchBetween(leg.upper, shoulder, elbow);
      stretchBetween(leg.lower, elbow, p);
      leg.foot.position.set(p.x, DECK + 0.045, p.z - 0.05);
    }
  }

  /** Assis, pagaie double : elle plonge d'un bord puis de l'autre, le buste suit. */
  sit(dt, s, t, helm, q, pulling) {
    const again = Math.abs(helm) > 0.25; // virage : plusieurs coups du même côté
    const e = this.effort;
    const side = s.blade;
    const tilt = pulling ? side * 0.76 : again ? -side * 0.1 : -side * 0.45;
    const reach = (again ? 0.95 : 0.7) * (pulling ? lerp(1, -1, q) : again ? 1 : -1);
    this.tilt = damp(this.tilt, tilt * e, 13, dt);
    this.yaw = damp(this.yaw, side * reach * e, pulling ? 20 : 12, dt);
    const { tilt: a, yaw: y, seat } = this;
    this.axis.set(Math.cos(a) * Math.cos(y), -Math.sin(a), -Math.cos(a) * Math.sin(y));
    this.center.set(-Math.sin(a) * 0.08, seat.y + 0.3 + 0.12 * e, seat.z - 0.4);
    this.body.position.set(0, seat.y, seat.z);
    this.torso.rotation.set(0.06 + 0.1 * e, y * 0.42, -s.heel * 0.6);
    this.head.rotation.set(-0.06, -y * 0.36 + Math.sin(t * 0.45) * 0.12 * (1 - e * 0.6), 0);
  }

  /** Debout, pagaie simple : elle entre loin devant et sort aux pieds ; tous les cinq coups, on change de bord. */
  stand(dt, s, t, phase, q, pulling) {
    const e = this.effort;
    const side = s.blade;
    const back = pulling ? 0 : smoothstep(0.6, 1, phase);
    const wantZ = pulling ? lerp(-0.95, -0.02, q) : lerp(-0.02, -0.95, back);
    const { low, top, axis, v } = this;
    const want = v[6];
    // La main du haut commande : elle se lève pour sortir la pale, qui revient vers l'avant au ras de l'eau.
    this.bend = damp(this.bend, 0.03 + 0.05 * e + 0.17 * s.brace + 0.1 * (1 - s.grip) + (pulling ? 0.07 * e * Math.sin(q * Math.PI) : 0), 8, dt);
    want.set(side * lerp(0.24, pulling ? 0.24 : 0.12, e), lerp(1.9, pulling ? 1.68 : 1.92, e) - this.bend * 0.9, lerp(-0.24, -0.3, e));
    top.lerp(want, 1 - Math.exp(-13 * dt));
    want.set(side * lerp(0.4, pulling ? 0.42 : 0.8, e), top.y - SINGLE * 0.95, lerp(-0.45, wantZ, e));
    want.subVectors(top, want).normalize();
    axis.lerp(want, 1 - Math.exp(-(pulling ? 20 : 13) * dt)).normalize();
    low.copy(top).addScaledVector(axis, -SINGLE);
    const sway = clamp(s.heel, -0.4, 0.4);
    this.body.position.set(-sway * 0.35, DECK + 0.1 + 2 * LEG * SIZE - 0.035 - this.bend, 0.06 + this.bend * 0.35);
    const reach = pulling ? 1 - q : back;
    this.torso.rotation.set(-(0.16 + this.bend * 1.1 + 0.3 * e * reach), side * 0.3 * e * (reach - 0.4), sway * 0.7);
    this.head.rotation.set(-this.torso.rotation.x * 0.7, -this.torso.rotation.y * 0.7 + Math.sin(t * 0.45) * 0.14, 0);
  }

  dispose() {
    this.root.traverse((o) => { if (o !== this.paddle) o.geometry?.dispose(); });
    for (const m of [this.material, ...this.extra]) m.dispose();
  }
}

// --- Modèles ---

const kayakModel = (half, wide, seats, scale, chase) => ({
  geometry: () => ({ hull: kayakGeometry(half, wide, seats), details: kayakDetails(half, wide, seats), lid: kayakLid(half, wide, seats) }),
  seats: seats.map((z) => ({ x: 0, y: 0.1, z })),
  wake: WAKES.kayak,
  half,
  beam: wide,
  scale,
  chase, // poursuite : plus près que le menu
  seat: { x: 0, y: 0.1, z: seats[seats.length - 1] },
  eye: { out: 0, aft: 0.12, up: 0.98 },
});

const MODELS = {
  paddle: {
    geometry: () => ({ hull: boardGeometry(), details: boardDetails(), stripe: deckBand(0.035, 0.3, 0.5, 0.95) }),
    seats: [{ x: 0, y: DECK, z: 0 }],
    stands: true,
    wake: WAKES.paddle,
    half: BOARD / 2,
    beam: 0.385,
    scale: 0.95,
    chase: 0.84,
    seat: { x: 0, y: DECK, z: 0 },
    eye: { out: 0, aft: 0.45, up: 1.95 },
  },
  kayak: kayakModel(2.05, 0.43, [-0.42, 0.88], 1, 0.74),
  kayak1: kayakModel(1.65, 0.39, [0.3], 0.85, 0.64),
};

const geometries = new Map();
let shared = null;

export const isPaddled = (look) => !!CLASSES[classOf(look)].paddle;

export class PaddleBoat {
  constructor(look) {
    this.group = new THREE.Group();
    this.group.rotation.order = 'YXZ';
    this.rain = 0;
    this.wet = { value: 0 };
    this.phase = Math.random() * 10;
    this.time = this.y = this.pitch = this.roll = this.swim = 0;
    this.over = 1;
    this.trail = null;
    this.dips = []; // coups de pagaie à dessiner sur l'eau : {x, z, out}
    this.mark = 0;
    this.v = new THREE.Vector3();
    this.build(look);
  }

  build(look) {
    this.look = look;
    const cls = classOf(look);
    const M = (this.model = MODELS[cls]);
    if (!geometries.has(cls)) geometries.set(cls, M.geometry());
    const G = geometries.get(cls);
    shared ??= {
      single: singlePaddle(), double: doublePaddle(),
      detail: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide, envMapIntensity: 0.8 }),
      lid: new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide }),
    };
    this.hull = new THREE.Group();
    this.crew = new THREE.Group();
    this.group.add(this.hull, this.crew);
    const light = new THREE.Color(look.hull).getHSL({}).l > 0.75;
    this.paint = new THREE.MeshStandardMaterial({ color: look.hull, roughness: M.stands ? 0.4 : 0.5, envMapIntensity: 0.9 });
    this.trim = new THREE.MeshStandardMaterial({ color: light ? '#1c5fa8' : '#f3f5f1', roughness: 0.4, side: THREE.DoubleSide });
    const mesh = (g, m, shadow = true) => {
      const o = new THREE.Mesh(g, m);
      o.castShadow = o.receiveShadow = shadow;
      this.hull.add(o);
      return o;
    };
    mesh(G.hull, this.paint);
    mesh(G.details, shared.detail);
    if (G.stripe) mesh(G.stripe, this.trim).castShadow = false;
    this.lid = G.lid ? mesh(G.lid, shared.lid, false) : null;
    if (this.lid) this.lid.renderOrder = 2;
    // Le joueur est à l'arrière ; l'équipier donne la cadence à l'avant.
    this.paddlers = M.seats.map((seat, i) => new Paddler(i === M.seats.length - 1 ? look.sailor : mateLook(look.sailor), seat, M.stands, shared));
    this.sailor = this.paddlers[this.paddlers.length - 1];
    for (const p of this.paddlers) {
      this.crew.add(p.root);
      soakAll(p.body, this.wet);
    }
  }

  teardown() {
    this.paddlers.forEach((p) => p.dispose());
    this.paint.dispose();
    this.trim.dispose();
    this.group.clear();
  }

  setLook(look) {
    this.teardown();
    this.build(look);
  }

  update(s, waves, dt) {
    this.time += dt;
    const t = this.time + this.phase;
    const M = this.model;
    const C = CLASSES[s.cls];
    const fx = Math.sin(s.heading);
    const fz = -Math.cos(s.heading);
    const h = (f, r) => waves.height(s.x + fx * f - fz * r, s.z + fz * f + fx * r);
    const [bow, stern, port, star] = [h(M.half * 0.8, 0), h(-M.half * 0.8, 0), h(0, -M.beam), h(0, M.beam)];
    // Légers, ils épousent la vague ; chaque coup de pagaie soulève à peine l'avant.
    this.y = damp(this.y, (bow + stern + port + star) / 4, 11, dt);
    this.pitch = damp(this.pitch, Math.atan2(bow - stern, 1.6 * M.half) * 0.9 + s.drive * 0.00012, 8, dt);
    this.roll = damp(this.roll, Math.atan2(star - port, 2 * M.beam) * 0.4 * (s.capsized ? 0 : 1), 7, dt);
    this.group.position.set(s.x, this.y + 0.02, s.z);
    this.group.rotation.set(this.pitch, -s.heading, 0);
    this.hull.rotation.z = -s.heel + this.roll;

    // Chute : vite dans l'eau ; à la remontée, il se hisse une fois la coque à l'endroit.
    if (s.capsized && this.swim < 0.05) this.over = Math.sign(s.heel) || 1;
    const climbing = s.righting > 0 && s.righting < C.righting * 0.45;
    this.swim = damp(this.swim, s.capsized && !climbing ? 1 : 0, s.capsized && !climbing ? 5 : 3.2, dt);
    if (this.swim < 0.002) this.swim = 0;
    this.crew.rotation.z = (-clamp(s.heel, -0.4, 0.4) * (M.stands ? 0.4 : 1) + this.roll) * (1 - this.swim);
    if (this.lid) this.lid.visible = Math.abs(s.heel) < 0.7;
    const target = s.capsized ? 1 : this.rain;
    this.wet.value = damp(this.wet.value, target, target > this.wet.value ? (s.capsized ? 3 : 0.25) : 0.03, dt);
    for (const p of this.paddlers) p.update(dt, s, t, this.swim, this.over);

    // La pale entre dans l'eau, puis en ressort en laissant un remous.
    const phase = s.stroke % 1;
    const stage = s.capsized || this.sailor.effort < 0.2 ? 0 : phase < 0.1 ? 0 : phase < 0.55 ? 1 : 2;
    if (stage !== this.mark) {
      this.mark = stage;
      if (stage) for (const p of this.paddlers) {
        const { x, z } = p.tip;
        this.dips.push({ x: s.x + Math.cos(s.heading) * x + Math.sin(s.heading) * -z, z: s.z + Math.sin(s.heading) * x - Math.cos(s.heading) * -z, out: stage === 2 });
      }
    }
  }

  dispose() {
    this.teardown();
    this.group.removeFromParent();
  }
}
