// Soleil réel à Quiberon : hauteurs de midi, lever, coucher et lumière minimale. Sans réseau.
import assert from 'node:assert/strict';
import { daySun, isDark, sunAt } from '../src/sun.js';

const noon = (day) => { let best = { elevation: -90 }; for (let t = day; t < day + 86400e3; t += 60e3) { const s = sunAt(t); if (s.elevation > best.elevation) best = { ...s, t }; } return best; };
// À midi solaire : 90° - latitude ± inclinaison de la Terre, plein sud.
for (const [day, height] of [[Date.UTC(2026, 5, 21), 65.92], [Date.UTC(2026, 11, 21), 19.05], [Date.UTC(2026, 2, 20), 42.5]]) {
  const s = noon(day);
  assert.ok(Math.abs(s.elevation - height) < 0.25, `${s.elevation}`);
  assert.ok(Math.abs(s.azimuth - 180) < 1);
}
// Le matin à l'est, le soir à l'ouest.
const day = Date.UTC(2026, 5, 21);
assert.ok(sunAt(day + 8 * 3600e3).azimuth < 120 && sunAt(day + 18 * 3600e3).azimuth > 250);
// Aux équinoxes, le jour dure un peu plus de douze heures.
let lit = 0;
for (let t = Date.UTC(2026, 2, 20); t < Date.UTC(2026, 2, 21); t += 60e3) if (sunAt(t).elevation > -0.83) lit++;
assert.ok(lit > 725 && lit < 740, `${lit} min`);
assert.ok(isDark(Date.UTC(2026, 11, 26, 22)) && !isDark(Date.UTC(2026, 11, 26, 12)));
for (let h = 0; h < 48; h++) assert.ok(daySun(Date.UTC(2026, 11, 26, h)).elevation >= 3.5, 'jamais trop sombre de jour');
assert.ok(daySun(Date.UTC(2026, 11, 26, 20)).azimuth > 200, 'le soir, lumière du couchant');
assert.ok(daySun(Date.UTC(2026, 11, 26, 6)).azimuth < 160, 'avant l\'aube, lumière du levant');
console.log('Soleil réel : hauteurs, orientation et durée du jour justes.');
