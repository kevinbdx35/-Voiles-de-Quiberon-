import { KNOT } from './config.js';
import { DEG, clamp, damp, wrap } from './util.js';

// Champ de rafales : somme de sinus advectée par le vent. La même fonction existe en
// GLSL, si bien que les risées sombres visibles sur l'eau sont les vraies rafales.
const GUSTS = [
  [0.031, 0.017, 0.21, 0.0],
  [-0.019, 0.043, 0.17, 1.7],
  [0.057, -0.038, 0.33, 4.1],
];

export const GUST_GLSL = /* glsl */ `
float gustField(vec2 p, float t) {
  float g = sin(p.x * 0.031 + p.y * 0.017 - t * 0.21);
  g += sin(p.x * -0.019 + p.y * 0.043 - t * 0.17 + 1.7);
  g += sin(p.x * 0.057 + p.y * -0.038 - t * 0.33 + 4.1);
  return g / 3.0;
}
`;

export class Wind {
  constructor(fromDeg = 0, knots = 12, puff = 1) {
    this.set(fromDeg, knots, puff);
    this.time = 0;
  }

  /** @param puff irrégularité : <1 brise de mer établie, >1 vent de terre haché */
  set(fromDeg, knots, puff = 1) {
    this.puff = puff;
    this.baseDir = fromDeg * DEG; // direction d'où vient le vent
    this.baseSpeed = knots * KNOT;
    this.dir = this.baseDir;
    this.speed = this.baseSpeed;
    this.blockers = [];
    this.target = null;
    this.squall = 1; // coup de vent d'un grain, voir showers.js
  }

  /** Fait évoluer le vent en douceur vers de nouvelles conditions, bateau en route. */
  shift(fromDeg, knots, puff) {
    this.target = { dir: fromDeg * DEG, speed: knots * KNOT, puff };
  }

  update(dt) {
    this.time += dt;
    const t = this.time;
    if (this.target) {
      const { dir, speed, puff } = this.target;
      const turn = wrap(dir - this.baseDir);
      this.baseDir += clamp(turn, -0.03 * dt, 0.03 * dt);
      this.baseSpeed = damp(this.baseSpeed, speed, 0.06, dt);
      this.puff = damp(this.puff, puff, 0.06, dt);
      if (Math.abs(turn) < 0.001 && Math.abs(speed - this.baseSpeed) < 0.02) this.target = null;
    }
    // Oscillations lentes de direction (bascules) et de force.
    this.dir = this.baseDir + (0.1 * Math.sin(t * 0.071 + 0.6) + 0.045 * Math.sin(t * 0.19 + 2.1)) * (0.6 + 0.4 * this.puff);
    this.speed = this.baseSpeed * this.squall * (1 + 0.07 * Math.sin(t * 0.113) + 0.04 * Math.sin(t * 0.31 + 1));
  }

  gust(x, z) {
    let g = 0;
    for (const [kx, kz, w, p] of GUSTS) g += Math.sin(x * kx + z * kz - this.time * w + p);
    return (g / 3) * this.puff;
  }

  /**
   * Vent réel ressenti en un point, dévent des autres voiliers compris.
   * @param self bateau à ignorer dans le calcul du dévent
   */
  sample(x, z, self = null, out = {}) {
    let speed = this.speed * (1 + 0.24 * this.gust(x, z));
    const dir = this.dir + 0.05 * Math.sin(x * 0.021 - z * 0.027 + this.time * 0.09);
    const dx = -Math.sin(dir);
    const dz = Math.cos(dir); // vecteur vers lequel souffle le vent
    let shadow = 0;
    for (const b of this.blockers) {
      if (b === self || b.capsized) continue;
      const rx = x - b.x;
      const rz = z - b.z;
      const along = rx * dx + rz * dz;
      if (along < 0.8 || along > 14) continue;
      const across = Math.abs(rx * -dz + rz * dx);
      const width = 1.1 + along * 0.14;
      if (across < width) {
        shadow = Math.max(shadow, 0.34 * (1 - along / 14) * (1 - across / width) ** 0.5);
      }
    }
    speed *= 1 - shadow;
    out.speed = Math.max(0.4, speed);
    out.dir = dir;
    out.shadow = shadow;
    return out;
  }

  /** Force normalisée 0..1 utilisée par les effets visuels et sonores. */
  get strength() {
    return clamp((this.speed / KNOT - 4) / 16, 0, 1);
  }
}
