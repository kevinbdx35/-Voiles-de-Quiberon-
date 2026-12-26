// Plage de Kerbourgnec, Saint-Pierre-Quiberon : rivage, relief, fonds et balisage, sans Three.js ni DOM.
import { COAST, SANDY, EYE, BEACH_GRID, BEACH, LAND_GRID, LAND, SEA_GRID, SEA, REEFS, MARKS } from './kerbourgnec.data.js';
import { clamp, lerp } from '../util.js';

const N = COAST.length / 2;

/** Distance signée au trait de côte (positive à terre) et part de sable du rivage voisin. */
export function coast(x, z) {
  let best = Infinity;
  let sand = 1;
  let land = false;
  for (let i = 1; i < N; i++) {
    const ax = COAST[i * 2 - 2];
    const az = COAST[i * 2 - 1];
    const bx = COAST[i * 2];
    const bz = COAST[i * 2 + 1];
    const dx = bx - ax;
    const dz = bz - az;
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
    const d = (x - ax - dx * t) ** 2 + (z - az - dz * t) ** 2;
    if (d < best) {
      best = d;
      sand = lerp(SANDY[i - 1], SANDY[i], t);
    }
    // La terre s'étend vers l'ouest : on compte les traversées à l'est du point.
    if ((az > z) !== (bz > z) && x < ax + (dx * (z - az)) / dz) land = !land;
  }
  return { d: Math.sqrt(best) * (land ? 1 : -1), sand };
}

/** Profondeur supposée hors du relevé (m), jamais affichée comme une sonde. */
export const UNCHARTED = 10.5;

const bilinear = ([x0, z0, step, nx, nz], h, x, z) => {
  const u = (x - x0) / step;
  const v = (z - z0) / step;
  if (u < 0 || v < 0 || u >= nx - 1 || v >= nz - 1) return null;
  const i = Math.floor(u);
  const j = Math.floor(v);
  const k = j * nx + i;
  return lerp(lerp(h[k], h[k + 1], u - i), lerp(h[k + nx], h[k + nx + 1], u - i), v - j) / 100;
};

/** Altitude du sol ou du fond (m) par rapport au niveau moyen de la mer. */
export function elevation(x, z) {
  let h = bilinear(BEACH_GRID, BEACH, x, z) ?? bilinear(LAND_GRID, LAND, x, z) ?? (x < LAND_GRID[0] ? 8 : bilinear(SEA_GRID, SEA, x, z) ?? -UNCHARTED);
  // Roches de la carte : [x, z, sommet en cm], au sommet mesuré.
  for (let i = 0; i < REEFS.length; i += 3) {
    const d = Math.hypot(x - REEFS[i], z - REEFS[i + 1]);
    if (d < 8) h = Math.max(h, REEFS[i + 2] / 100 - Math.max(0, d - 0.6) * 0.65);
  }
  return h;
}

/** Position dans le décor : les côtes lointaines y sont rapprochées, les feux suivent la même règle. */
export function onStage(x, z) {
  const dx = x - EYE[0];
  const dz = z - EYE[1];
  const r = Math.hypot(dx, dz);
  const k = r > 1500 ? ((1500 + (r - 1500) * 0.4) * 0.965) / r : 1;
  return [EYE[0] + dx * k, EYE[1] + dz * k];
}

/** Lieu exprimé dans le repère d'un parcours centré en `center`. */
export function shoreFor([cx, cz]) {
  return {
    tide: 0, // niveau de l'eau par rapport à la mi-marée (m)
    depth(x, z) { return this.tide - elevation(x + cx, z + cz); },
    /** Premier point assez profond en allant vers le large (l'est), à partir de (x, z). */
    offshore(x, z, need, radius = 0) {
      const ok = (px) => {
        if (this.depth(px, z) < need) return false;
        for (let a = 0; radius && a < 6.28; a += 0.4) if (this.depth(px + Math.cos(a) * radius, z + Math.sin(a) * radius) < need) return false;
        return true;
      };
      let px = x;
      while (px - x < 900 && !ok(px)) px += 4;
      return px;
    },
    marks: MARKS.map(([x, z, kind, category, name]) => ({ x: x - cx, z: z - cz, kind, category, name: name.replace('Kerbougnec', 'Kerbourgnec') })),
    origin: { x: -cx, z: -cz },
  };
}
