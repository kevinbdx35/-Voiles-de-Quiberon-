// Affiche la polaire de vitesse émergente du modèle physique.
import { createBoatState, stepBoat, speedKnots } from '../src/physics.js';
import { KNOT } from '../src/config.js';
import { wrap } from '../src/util.js';
for (const kn of [8, 12, 16.5, 20]) {
  const row = [];
  for (const deg of [30, 35, 40, 45, 50, 60, 75, 90, 110, 135, 150, 170]) {
    const s = createBoatState({ cls: process.argv[2] ?? 'optimist', heading: -deg * Math.PI / 180, u: 1 });
    const h = s.heading;
    let maxHeel = 0;
    for (let i = 0; i < 60 * 40; i++) {
      s.rudderInput = Math.max(-1, Math.min(1, wrap(h - s.heading) * 3 - s.r));
      s.sheetTarget = s.optimal;
      stepBoat(s, { speed: kn * KNOT, dir: 0 }, 1 / 60);
      if (i > 600) maxHeel = Math.max(maxHeel, Math.abs(s.heel));
    }
    const cog = Math.atan2(-s.v, s.u);
    row.push(`${deg}:${speedKnots(s).toFixed(1)}kt/${(maxHeel * 57.3).toFixed(0)}°${s.capsized ? 'X' : ''}/o${(s.optimal*57.3).toFixed(0)}/lw${(cog*57.3).toFixed(0)}`);
  }
  console.log(kn + 'kt ', row.join('  '));
}
// Temps d'accélération et virement
const s = createBoatState({ cls: process.argv[2] ?? 'optimist', heading: -45 * Math.PI / 180 });
const w = { speed: 12 * KNOT, dir: 0 };
const log = [];
for (let i = 0; i < 60 * 16; i++) {
  s.sheetTarget = s.optimal;
  const h = i < 600 ? -0.785 : 0.785;
  s.rudderInput = Math.max(-1, Math.min(1, wrap(h - s.heading) * 3 - s.r));
  stepBoat(s, w, 1 / 60, (e) => log.push(e));
  if (i % 30 === 0) log.push(`${(i / 60).toFixed(1)}s ${speedKnots(s).toFixed(1)} h${(s.heading*57.3).toFixed(0)}`);
}
console.log(log.join(' | '));
