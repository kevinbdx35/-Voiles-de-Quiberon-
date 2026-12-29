// Mur submersible et porte du Mané : leur dessin, et la barrière qui ferme le bassin à toute marée. Les données sont dans mane.data.js.
import * as THREE from 'three';
import { BARRIER, ESTIMATED, GATE, JOINT, WALL } from './mane.data.js';

const CONCRETE = '#8a8d8a'; // teinte neutre : le matériau du mur n'est pas connu
const LEAF = '#46525c';
const POST = '#5d646b';
const FOOT = -4.6; // sous les fonds voisins : le pied du mur n'est jamais visible

const span = ([[x, z], [u, v]]) => {
  const length = Math.hypot(u - x, v - z);
  return { x, z, dx: (u - x) / length, dz: (v - z) / length, length };
};

/** Mur, raccord, porte fermée et ses deux montants : [géométrie, teinte, { pos, rot }], altitudes par rapport à la mi-marée. */
export function maneParts() {
  const { thick, leafTop, postTop, postSide } = ESTIMATED;
  const slab = (path, top, wide, tint) => {
    const k = span(path);
    const pos = [k.x + (k.dx * k.length) / 2, (top + FOOT) / 2, k.z + (k.dz * k.length) / 2];
    return [new THREE.BoxGeometry(k.length, top - FOOT, wide), tint, { pos, rot: [0, -Math.atan2(k.dz, k.dx), 0] }];
  };
  const gate = span(GATE.path);
  const post = ([x, z]) => [new THREE.BoxGeometry(postSide, postTop - FOOT, postSide), POST, { pos: [x, (postTop + FOOT) / 2, z], rot: [0, -Math.atan2(gate.dz, gate.dx), 0] }];
  return [
    slab([[WALL.path[0][0] - 0.4, WALL.path[0][1] - 0.15], [WALL.path[1][0] + 0.4, WALL.path[1][1] + 0.15]], WALL.top, thick, CONCRETE),
    slab([WALL.path[1], BARRIER[3]], WALL.top, thick, CONCRETE),
    slab(JOINT.path, WALL.top, thick, CONCRETE),
    slab(GATE.path, leafTop, thick * 0.6, LEAF),
    slab([BARRIER[0], GATE.path[0]], WALL.top, thick, CONCRETE),
    ...GATE.path.map(post),
  ];
}

/** Tronçons de la barrière : départ, direction, longueur et demi-largeur (m), dans le repère de l'école. */
export const SPANS = BARRIER.slice(1).map((b, i) => ({ ...span([BARRIER[i], b]), half: ESTIMATED.thick / 2 }));

const local = (k, x, z) => [(x - k.x) * k.dx + (z - k.z) * k.dz, (z - k.z) * k.dx - (x - k.x) * k.dz];
const world = (k, s, o) => ({ x: k.x + k.dx * s - k.dz * o, z: k.z + k.dz * s + k.dx * o });
const within = (k, x, z) => {
  const [s, o] = local(k, x, z);
  return s > 0 && s < k.length && Math.abs(o) < k.half;
};
const REACH = 12; // au-delà, un point n'est pas près de la barrière (m)
const box = [Math.min(...BARRIER.map((p) => p[0])), Math.min(...BARRIER.map((p) => p[1])), Math.max(...BARRIER.map((p) => p[0])), Math.max(...BARRIER.map((p) => p[1]))];

/**
 * La ligne fermée du Mané. La marée n'y change rien : noyé ou non, le mur ne se franchit pas, et la porte reste fermée.
 * Même contrat que Harbour.touch et Docks.touch.
 */
export class Barrier {
  constructor([cx, cz]) {
    Object.assign(this, { cx, cz });
  }

  /** Vrai sur la barrière (repère de l'école). */
  solid(x, z) {
    return SPANS.some((k) => within(k, x, z));
  }

  /** Contact d'un disque, dans le repère du jeu, ou null. `inside` : le centre est dans le mur, le point est le bord le plus proche. */
  touch(gx, gz, radius) {
    const [x, z] = [gx + this.cx, gz + this.cz];
    const far = Math.max(REACH, radius);
    if (x < box[0] - far || x > box[2] + far || z < box[1] - far || z > box[3] + far) return null;
    let best = null;
    const keep = (p, d, inside) => { if (!best || d < best.d) best = { x: p.x - this.cx, z: p.z - this.cz, d, inside }; };
    const under = SPANS.filter((k) => within(k, x, z));
    for (const k of under) {
      const [s, o] = local(k, x, z);
      for (const p of [world(k, s, -k.half), world(k, s, k.half)]) if (!SPANS.some((q) => q !== k && within(q, p.x, p.z))) keep(p, Math.hypot(p.x - x, p.z - z), true);
    }
    if (under.length) return best;
    for (const k of SPANS) {
      const [s, o] = local(k, x, z);
      const p = world(k, Math.max(0, Math.min(k.length, s)), Math.max(-k.half, Math.min(k.half, o)));
      const d = Math.hypot(p.x - x, p.z - z);
      if (d < radius) keep(p, d, false);
    }
    return best;
  }
}
