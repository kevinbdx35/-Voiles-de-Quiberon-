// Vrai sens du vent et vraie marée, dans tous les modes. Sans Three.js ni DOM.
import { buildCourse } from './race.js';
import { DEG, clamp, lerp } from './util.js';

const NEED = 1.7; // eau voulue autour des bouées d'une régate (m)
const AROUND = 28; // rayon vérifié autour de chaque bouée (m)
const STEP = 25;

/** 1 quand le vent vient du large, 0 quand il vient de terre : la plage regarde l'est. */
export const onshore = (dir) => 0.5 + 0.5 * Math.cos((dir - 98) * DEG);

/** Points à garder à flot, dans le repère du parcours. */
function footprint(course) {
  const list = [course.start.a, course.start.b, ...course.steps.flatMap((s) => (s.p ? [s.p] : [s.a, s.b]))];
  const { x, z } = course.start.center;
  list.push({ x: x - course.up.x * 14, z: z - course.up.z * 14 }); // la flotte attend sous la ligne
  return list.flatMap((p) => [p, ...Array.from({ length: 8 }, (_, i) => ({ x: p.x + Math.sin((i * Math.PI) / 4) * AROUND, z: p.z - Math.cos((i * Math.PI) / 4) * AROUND }))]);
}

/** Centre le plus proche de l'habituel où toute la régate garde de l'eau et reste à l'écart des balises. */
function floatingCenter(def, level) {
  const course = buildCourse(def);
  const points = footprint(course);
  const { shore } = course;
  const tries = [];
  for (let dx = -100; dx <= 900; dx += STEP) for (let dz = -300; dz <= 300; dz += STEP) tries.push([dx, dz]);
  tries.sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
  shore.tide = level;
  const ok = ([dx, dz]) => points.every((p) => shore.depth(p.x + dx, p.z + dz) >= NEED)
    && shore.marks.every((m) => points.every((p) => Math.hypot(m.x - p.x - dx, m.z - p.z - dz) > 12));
  const found = tries.find(ok);
  return found ? [def.center[0] + found[0], def.center[1] + found[1]] : def.center;
}

/**
 * Parcours tourné face au vrai vent.
 * @param dir direction réelle d'où vient le vent (degrés), @param level plus bas niveau de la mer pendant la régate (m)
 * @param race vrai pour un parcours à bouées ; en navigation libre le plan d'eau ne bouge pas
 */
export function realCourse(def, { dir, level = 0, race = true }) {
  // `seed` garde le même relief aux côtes imaginaires, qui tournent avec le parcours.
  const real = { ...def, windFrom: dir, seed: def.seed ?? def.windFrom };
  if (!def.place) return real;
  // Lieu réel : le soleil ne tourne pas avec le vent, et la terre hache le vent mais aplatit l'eau.
  real.sun = { ...def.sun, azimuth: def.windFrom + def.sun.azimuth - dir };
  const sea = onshore(dir);
  real.puff = lerp(1.45, 0.7, sea);
  real.chop = lerp(0.6, 1, sea);
  if (race) real.center = floatingCenter(real, level);
  return real;
}

/** Plus bas niveau attendu d'ici vingt minutes, arrondi au quart de mètre inférieur. */
export function lowestSoon(tide, now = Date.now()) {
  if (!tide) return 0;
  return clamp(Math.floor(Math.min(tide.at(now), tide.at(now + 20 * 60e3)) * 4) / 4, -3.25, 3);
}
