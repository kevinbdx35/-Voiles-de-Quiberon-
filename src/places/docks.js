// Contact avec les pontons flottants qu'un bateau peut atteindre (REACHABLE) et leurs pieux : l'emprise exacte de leur dessin dans pontoons.js. Aucune donnée propre.
// La marée ne change pas cette emprise : un ponton flotte, ou repose sur le fond, donc son pont dépasse toujours de l'eau
// d'au moins FREEBOARD. Un pieu dépasse à toute marée. Aucun bateau ne passe donc ni dessus, ni dessous.
import { PILES } from './haliguen.data.js';
import { PILE_RADIUS, REACHABLE, axis, legs, widthOf } from './pontoons.js';

/** Tronçons droits : départ, direction, longueur et demi-largeur (m), dans le repère de l'école. */
export const DECKS = REACHABLE.flatMap((p) => {
  const width = widthOf(p);
  return legs(axis(p), width).map(([x, z, u, v]) => {
    const length = Math.hypot(u - x, v - z);
    return { id: p.id, x, z, dx: (u - x) / length, dz: (v - z) / length, length, half: width / 2 };
  });
});

const REACH = 12; // au-delà, un point n'est près d'aucun ponton (m)
const box = DECKS.reduce(([a, b, c, d], { x, z, dx, dz, length }) => [
  Math.min(a, x, x + dx * length), Math.min(b, z, z + dz * length), Math.max(c, x, x + dx * length), Math.max(d, z, z + dz * length),
], [Infinity, Infinity, -Infinity, -Infinity]);

/** Place d'un point dans un tronçon : le long, puis en travers. */
const local = (k, x, z) => [(x - k.x) * k.dx + (z - k.z) * k.dz, (z - k.z) * k.dx - (x - k.x) * k.dz];
const world = (k, s, o) => ({ x: k.x + k.dx * s - k.dz * o, z: k.z + k.dz * s + k.dx * o });
const within = (k, x, z) => {
  const [s, o] = local(k, x, z);
  return s > 0 && s < k.length && Math.abs(o) < k.half;
};

export class Docks {
  constructor([cx, cz]) {
    Object.assign(this, { cx, cz });
  }

  /** Vrai sur un ponton ou un pieu (repère de l'école). */
  solid(x, z) {
    return DECKS.some((k) => within(k, x, z)) || PILES.some(([px, pz]) => Math.hypot(x - px, z - pz) < PILE_RADIUS);
  }

  /** Même contrat que Harbour.touch : contact d'un disque, dans le repère du jeu, ou null. */
  touch(gx, gz, radius) {
    const [x, z] = [gx + this.cx, gz + this.cz];
    const far = Math.max(REACH, radius);
    if (x < box[0] - far || x > box[2] + far || z < box[1] - far || z > box[3] + far) return null;
    let best = null;
    const keep = (p, d, inside) => { if (!best || d < best.d) best = { x: p.x - this.cx, z: p.z - this.cz, d, inside }; };
    const under = DECKS.filter((k) => within(k, x, z));
    if (under.length) {
      // Déjà dessus : le bord le plus proche qu'aucun autre tronçon ne recouvre.
      for (const k of under) {
        const [s, o] = local(k, x, z);
        for (const p of [world(k, s, -k.half), world(k, s, k.half), world(k, 0, o), world(k, k.length, o)]) {
          if (!DECKS.some((q) => q !== k && within(q, p.x, p.z))) keep(p, Math.hypot(p.x - x, p.z - z), true);
        }
      }
      return best;
    }
    for (const k of DECKS) {
      const [s, o] = local(k, x, z);
      const p = world(k, Math.max(0, Math.min(k.length, s)), Math.max(-k.half, Math.min(k.half, o)));
      const d = Math.hypot(p.x - x, p.z - z);
      if (d < radius) keep(p, d, false);
    }
    for (const [px, pz] of PILES) {
      const n = Math.hypot(x - px, z - pz);
      const d = Math.abs(n - PILE_RADIUS);
      if (n - PILE_RADIUS < radius && n > 1e-4) keep({ x: px + ((x - px) / n) * PILE_RADIUS, z: pz + ((z - pz) / n) * PILE_RADIUS }, d, n < PILE_RADIUS);
    }
    return best;
  }
}
