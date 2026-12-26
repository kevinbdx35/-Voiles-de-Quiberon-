// Forme des spis, sans Three.js ni DOM : la même toile sert au rendu et au calcul de surface.
import { lerp } from './util.js';

export const COLS = 18;
export const ROWS = 24;
/** Hauteur de chaque rang, 0 en bas et 1 en têtière : plus serrés en haut, où la toile tourne vite. */
export const rowAt = (j) => 1 - (1 - j / ROWS) ** 1.5;

/**
 * Coupe de chaque spi, en fraction de sa hauteur. peak : hauteur des épaules ; square : plus petit, plus carrées ;
 * round : rond du guindant vers l'avant ; leech : chute portée vers l'avant ; spread : ampleur sous le vent ;
 * draft : creux ; roach : rond de la bordure ; turn : guindant qui tourne au vent, au largue.
 * Silhouettes relevées sur des photos des trois bateaux sous spi, ampleur réglée sur la surface réelle.
 */
export const CUTS = {
  fusion: { peak: 0.68, square: 0.43, round: 0.29, leech: 0.02, spread: 0.17, draft: 0.3, roach: 0.07, turn: 0.16 },
  topaz: { peak: 0.55, square: 0.75, round: 0.17, leech: 0, spread: 0.13, draft: 0.21, roach: 0.08 },
  j80: { peak: 0.63, square: 0.62, round: 0.23, leech: 0.1, spread: 0.2, draft: 0.31, roach: 0.07 },
  // Code 0 : presque un grand foc, guindant tendu et peu de creux.
  birdyfish: { peak: 0.45, square: 1, round: 0.015, leech: 0, spread: 0.075, draft: 0.14, roach: 0.03, turn: 0.02 },
};

const bulge = (v, peak, square) => Math.max(0, Math.sin(Math.PI * v ** (Math.log(0.5) / Math.log(peak)))) ** square;

/**
 * Remplit `p` (x, y, z par point) dans le repère du bateau.
 * @param o {cut, tack, head, clew: [x,y,z], side: -1..1, fill, up, deep: 0..1, flap, time}
 */
export function shapeKite(p, { cut, tack, head, clew, side, fill, up, deep, flap = 0, time = 0 }) {
  const lee = side < 0 ? -1 : 1;
  const abs = Math.abs(side);
  const H = Math.max(0.01, head[1] - tack[1]);
  const puff = (0.35 + 0.65 * fill) * up;
  const cx = clew[0] - tack[0];
  const cz = clew[2] - tack[2];
  const len = Math.hypot(cx, cz) || 1;
  for (let j = 0, q = 0; j <= ROWS; j++) {
    const v = rowAt(j);
    const b = bulge(v, cut.peak, cut.square);
    const c = bulge(v, cut.peak - 0.06, cut.square);
    // Au largue, le guindant tourne au vent et toute la toile se dégage de la grand-voile.
    const lx = lerp(tack[0], head[0], v) + lee * H * b * puff * abs * (cut.round * 0.3 - (cut.turn ?? 0.13) * deep);
    const ly = lerp(tack[1], head[1], v);
    const lz = lerp(tack[2], head[2], v) - cut.round * H * b * up;
    const ex = lerp(clew[0], head[0], v) + lee * cut.spread * H * c * puff * abs;
    const ey = lerp(clew[1], head[1], v);
    const ez = lerp(clew[2], head[2], v) - (cut.leech + 0.03 * deep) * H * c * puff;
    // Le creux suit la corde de chaque hauteur, adoucie par celle de la bordure.
    const dx = (ex - lx) + cx * 0.4;
    const dz = (ez - lz) + cz * 0.4;
    const d = Math.hypot(dx, dz) || len;
    const nx = (lee * dz) / d;
    const nz = (-lee * dx) / d;
    const depth = cut.draft * (0.45 + 0.55 * fill) * up * Math.hypot(ex - lx, ez - lz);
    for (let i = 0; i <= COLS; i++, q += 3) {
      const u = i / COLS;
      const w = Math.sin(Math.PI * u ** 0.8) ** 0.85 * depth;
      const wave = flap * (0.09 * Math.sin(u * 9 - time * 13 + v * 5) + 0.05 * Math.sin(v * 15 + time * 17)) * Math.sin(Math.PI * v) + 0.008 * u * Math.sin(time * 11 + v * 9);
      p[q] = lerp(lx, ex, u) + nx * (w + wave);
      p[q + 1] = lerp(ly, ey, u) + w * 0.12 * (1 - v) - Math.sin(Math.PI * u) * (1 - v) ** 2 * cut.roach * H * up;
      p[q + 2] = lerp(lz, ez, u) + nz * (w + wave);
    }
  }
}

/** Point d'écoute, d'un bord à l'autre ; plus on descend vers le vent arrière, plus il avance. */
export function clewAt(spec, side, deep) {
  const S = spec.size;
  return [side * lerp(1.32, 1.6, deep) * S, spec.tack[1] + spec.foot + 0.16 * S * deep, lerp(spec.tack[2] + 0.21, lerp(spec.clew[0], spec.clew[1], deep), Math.abs(side))];
}

/** Surface de toile (m²), spi plein. */
export function kiteArea(spec, deep = 0.4) {
  const p = new Float32Array((COLS + 1) * (ROWS + 1) * 3);
  shapeKite(p, { cut: CUTS[spec.cut], tack: spec.tack, head: spec.head, clew: clewAt(spec, 1, deep), side: 1, fill: 1, up: 1, deep });
  const at = (j, i) => { const q = (j * (COLS + 1) + i) * 3; return [p[q], p[q + 1], p[q + 2]]; };
  const tri = (a, b, c) => {
    const [u, w] = [b, c].map((k) => k.map((v, n) => v - a[n]));
    return Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) / 2;
  };
  let sum = 0;
  for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) sum += tri(at(j, i), at(j, i + 1), at(j + 1, i)) + tri(at(j, i + 1), at(j + 1, i + 1), at(j + 1, i));
  return sum;
}
