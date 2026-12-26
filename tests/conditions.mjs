// Vrai sens du vent et vraie marée dans tous les modes : parcours tournés et bouées à flot. Sans réseau.
import assert from 'node:assert/strict';
import { COURSES } from '../src/config.js';
import { lowestSoon, onshore, realCourse } from '../src/conditions.js';
import { buildCourse, startGrid } from '../src/race.js';
import { DEG } from '../src/util.js';

let far = 0;
for (const base of Object.values(COURSES)) for (let dir = 0; dir < 360; dir += 15) for (const level of base.place ? [-3.25, -1.5, 0, 2.75] : [0]) {
  const where = `${base.id}, vent ${dir}°, mer ${level} m`;
  const def = realCourse(base, { dir, level });
  const course = buildCourse(def);
  assert.equal(def.windFrom, dir);
  assert.ok(Math.abs(course.up.x - Math.sin(dir * DEG)) < 1e-9 && Math.abs(course.up.z + Math.cos(dir * DEG)) < 1e-9, `${where} : parcours face au vent`);
  assert.ok(Math.abs(course.length - buildCourse(base).length) < 1e-6, `${where} : même longueur`);
  if (!course.shore) continue;
  course.shore.tide = level;
  far = Math.max(far, Math.hypot(def.center[0] - base.center[0], def.center[1] - base.center[1]));
  for (const p of [...course.buoys, ...startGrid(course, 6, () => 0.5)]) assert.ok(course.shore.depth(p.x, p.z) > 1.5, `${where} : bouée ou départ à sec (${course.shore.depth(p.x, p.z).toFixed(1)} m)`);
  // Le soleil d'un lieu réel reste où il est.
  assert.ok(Math.abs(def.windFrom + def.sun.azimuth - base.windFrom - base.sun.azimuth) < 1e-9);
  assert.deepEqual(realCourse(base, { dir, level, race: false }).center, base.center, 'la navigation libre ne déplace pas le plan d\'eau');
}
assert.ok(far > 0 && far < 700, `parcours déplacé de ${far.toFixed(0)} m au plus`);
assert.ok(onshore(98) === 1 && onshore(278) < 1e-9);
assert.equal(lowestSoon(null), 0);
assert.equal(lowestSoon({ at: (t) => 1.1 - t / 60e3 * 0.02 }, 0), 0.5);
console.log(`Vrai vent et vraie marée : parcours tournés et à flot, déplacés de ${far.toFixed(0)} m au plus.`);
