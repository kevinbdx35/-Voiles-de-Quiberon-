// Conversion d'un point à atteindre en cap réalisable par un voilier, et évitement.
import { wrap, headingOf, clamp } from '../util.js';
import { SPEED_SCALE } from '../config.js';

/** Barre proportionnelle-dérivée vers un cap. */
export const steerTo = (s, heading, gain = 2.6) =>
  clamp(wrap(heading - s.heading) * gain - s.r * 0.75, -1, 1);

/**
 * Cap vers la cible en respectant l'angle mort face au vent.
 * nav = {tack, direct} est conservé d'un appel à l'autre (hystérésis).
 */
export function headingTowards(s, target, nav, p) {
  const bearing = headingOf(target.x - s.x, target.z - s.z);
  const rel = wrap(bearing - s.windDir); // position de la cible par rapport au lit du vent
  const abs = Math.abs(rel);
  const close = p.closeAngle;
  nav.rel = rel;
  const leeway = Math.atan2(s.v, Math.max(s.u, 0.6));
  // Marge de layline : la dérive fait perdre quelques degrés par rapport au cap barré.
  if (nav.direct ? abs > close + 0.03 : abs > close + 0.13) {
    nav.direct = true;
    nav.tack = rel > 0 ? -1 : 1;
    const range = Math.hypot(target.x - s.x, target.z - s.z);
    // Vent arrière : lofer un peu est plus rapide que descendre plein vent arrière.
    if (p.downwindAngles && abs > 2.82 && range > 22) {
      const side = nav.downSide || (rel >= 0 ? 1 : -1);
      nav.downSide = Math.PI - abs > 0.3 ? Math.sign(rel) : side;
      return wrap(s.windDir + nav.downSide * 2.68);
    }
    nav.downSide = 0;
    const h = wrap(bearing - leeway);
    // Ne jamais pincer au-delà de l'angle de près, même pour compenser la dérive.
    const angle = wrap(s.windDir - h);
    return Math.abs(angle) < close - 0.03 ? wrap(s.windDir - Math.sign(angle) * (close - 0.03)) : h;
  }
  if (nav.direct || !nav.tack) {
    nav.direct = false;
    nav.tack = s.windSide;
  }
  return wrap(s.windDir - nav.tack * close);
}

const OFFSETS = [0, 0.16, -0.16, 0.34, -0.34, 0.55, -0.55, 0.8, -0.8, 1.15, -1.15];
const HORIZON = [0.5, 1.1, 1.8, 2.7, 3.7];

/** Choisit, autour du cap voulu, le cap le moins risqué vis-à-vis des bateaux et bouées. */
export function avoid(s, desired, others, buoys, p, rounding) {
  const speed = Math.max(Math.hypot(s.u, s.v), 0.7) * SPEED_SCALE;
  let best = desired;
  let bestCost = Infinity;
  for (const off of OFFSETS) {
    const h = desired + off;
    // Le bateau ne pivote pas instantanément : on prédit avec un cap intermédiaire.
    const turn = wrap(h - s.heading);
    let cost = Math.abs(off) * 1.15;
    const offWind = Math.abs(wrap(s.windDir - h));
    if (offWind < p.closeAngle - 0.12) cost += (p.closeAngle - offWind) * 5;
    for (const t of HORIZON) {
      const mean = s.heading + turn * Math.min(1, t / 1.6) * 0.75;
      const x = s.x + Math.sin(mean) * speed * t;
      const z = s.z - Math.cos(mean) * speed * t;
      const weight = 1.25 - t * 0.24;
      for (const o of others) {
        if (o === s) continue;
        const ox = o.x + Math.sin(o.heading) * o.u * SPEED_SCALE * t;
        const oz = o.z - Math.cos(o.heading) * o.u * SPEED_SCALE * t;
        const d = Math.hypot(x - ox, z - oz);
        // Priorité tribord amure : le bateau prioritaire s'écarte beaucoup moins.
        const mustYield = s.windSide === o.windSide || s.windSide === -1;
        const berth = p.berth * (mustYield ? 1.15 : 0.8);
        if (d < berth) cost += weight * (1 - d / berth) * (mustYield ? 7 : 4);
      }
      for (const b of buoys) {
        const d = Math.hypot(x - b.x, z - b.z);
        const keep = (b === rounding ? 1.9 : 2.5) * (p.keep ?? 1);
        if (d < keep) {
          // Déjà collé à la bouée : seul compte le fait de s'en éloigner.
          const now = Math.hypot(s.x - b.x, s.z - b.z);
          cost += weight * (1 - d / keep) * (d < now ? 9 : 2);
        }
      }
    }
    if (cost < bestCost) { bestCost = cost; best = h; }
  }
  return best;
}

/** Distance avant de traverser l'ouverture [a, b] en suivant la route `course`, ou null. */
export function reaches(s, course, opening, lost = 0) {
  const [a, b] = opening;
  const dx = Math.sin(course);
  const dz = -Math.cos(course);
  // Un virement coûte quelques mètres sur l'ancienne route avant de repartir.
  const x = s.x + Math.sin(s.heading) * lost;
  const z = s.z - Math.cos(s.heading) * lost;
  const ex = b.x - a.x;
  const ez = b.z - a.z;
  const den = dx * ez - dz * ex;
  if (Math.abs(den) < 1e-6) return null;
  const t = ((a.x - x) * ez - (a.z - z) * ex) / den;
  const u = ((a.x - x) * dz - (a.z - z) * dx) / den;
  return t > 0 && t < 70 && u >= 0 && u <= 1 ? t : null;
}
