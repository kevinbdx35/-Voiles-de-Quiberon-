// Dessalage : un Optimist bien mené tient, les grosses fautes par vent fort le couchent.
import { Wind } from '../src/wind.js';
import { createBoatState, stepBoat, startRighting } from '../src/physics.js';
import { steerTo } from '../src/ai/navigation.js';

const STEP = 1 / 60;
const RUNS = 24;
const trim = (s, extra) => { s.sheetTarget += (s.optimal + extra - s.sheetTarget) * 0.05; };
const gybes = (s, i, sheet) => {
  s.rudderInput = steerTo(s, s.windDir - (Math.floor(i / 600) % 2 ? -2.6 : 2.6));
  s.sheetTarget = sheet;
};
const CASES = [
  ['Près, on choque dans les risées', 0.8, (s) => { s.hikeBoost = 1; trim(s, Math.max(0, Math.abs(s.heel) - 0.35) * 3); }, 16.5, 0, 0],
  ['Travers bien réglé', 1.57, (s) => trim(s, 0), 16.5, 0, 0],
  ['Empannages, écoute longue, petite brise', 2.6, (s, i) => gybes(s, i, 1.45), 8, 0, 10], // rare, mais possible
  ['Empannages, écoute longue, vent fort', 2.6, (s, i) => gybes(s, i, 1.45), 16.5, 2, RUNS],
  ['Fusion à deux, travers bien réglé', 1.57, (s) => trim(s, 0), 16.5, 0, 0, 'fusion'],
  ['Fusion à deux, on choque dans les risées', 0.8, (s) => { s.hikeBoost = 1; trim(s, Math.max(0, Math.abs(s.heel) - 0.35) * 3); }, 16.5, 0, 0, 'fusion'],
  ['Fusion en solo, écoute bloquée au près', 0.8, (s) => { s.sheetTarget = 0.1; }, 16.5, 6, RUNS, 'fusion1'],
];
let failed = 0;
for (const [name, twa, act, knots, min, max, cls = 'optimist'] of CASES) {
  let count = 0;
  for (let k = 0; k < RUNS; k++) {
    const wind = new Wind(0, knots, 1.45);
    wind.time = k * 17;
    const s = createBoatState({ cls, heading: -twa, u: 2 });
    for (let i = 0; i < 3600 && !s.capsized; i++) {
      wind.update(STEP);
      const v = wind.sample(s.x, s.z);
      s.rudderInput = steerTo(s, v.dir - twa);
      act(s, i);
      stepBoat(s, v, STEP);
    }
    count += s.capsized;
  }
  const ok = count >= min && count <= max;
  failed += !ok;
  console.log(`${ok ? 'ok   ' : 'ÉCHEC'} ${name} (${knots} nd) : ${count}/${RUNS} dessalages`);
}

// Vraies commandes du jeu, réglage assisté : la conduite calme tient, les fautes répétées font dessaler.
globalThis.window = { addEventListener() {} };
const { Controls } = await import('../src/controls.js');
const KEYS = [
  ['petits coups de barre', (c, i) => { if (i % 240 < 20) c.touch.add(i % 480 < 240 ? 'port' : 'starboard'); }, 0, 0],
  ['virements et empannages à la barre espace', (c, i, b) => { if (i % 480 === 60) c.startManeuver(b); }, 0, 0],
  ['barre bloquée, voile choquée', (c) => { c.touch.add('ease'); c.touch.add('starboard'); }, 11, 12, 25],
];
for (const cls of ['optimist', 'fusion']) for (const [name, act, min, max, limit = 90] of KEYS) {
  let count = 0;
  for (let k = 0; k < 12; k++) {
    const wind = new Wind(98, 12, 0.7);
    wind.time = k * 23;
    const b = createBoatState({ cls, heading: 0.9, u: 2 });
    const c = new Controls({ addEventListener() {} }, () => {});
    for (let i = 0; i < limit * 60 && !b.capsized; i++) {
      wind.update(STEP);
      c.touch.clear();
      act(c, i, b);
      c.apply(b, STEP);
      stepBoat(b, wind.sample(b.x, b.z), STEP);
    }
    count += b.capsized;
  }
  const ok = count >= min && count <= max;
  failed += !ok;
  console.log(`${ok ? 'ok   ' : 'ÉCHEC'} ${cls}, ${name} (12 nd) : ${count}/12 dessalages`);
}

// Redressement : le bateau se relève plein d'eau, puis se vide.
const s = createBoatState({ heading: -1.2, windDir: 0, capsized: true, heel: 1.6 });
startRighting(s);
let up = 0;
for (let i = 0; i < 60 * 30; i++) {
  stepBoat(s, { speed: 5, dir: 0 }, STEP);
  s.sheetTarget = s.optimal;
  if (!s.capsized && !up) up = i * STEP;
  if (up && i * STEP < up + 0.1 && s.swamp < 0.5) failed++;
}
if (!up || s.capsized || s.swamp > 0.01) failed++;
console.log(`Redressement en ${up.toFixed(1)} s, eau restante après 30 s : ${s.swamp.toFixed(2)}`);

// Vitesses par 12 nœuds au travers : le Fusion doit devancer l'Optimist, sans excès.
const reach = (cls) => {
  const b = createBoatState({ cls, heading: -1.57, u: 1 });
  for (let i = 0; i < 60 * 40; i++) {
    b.rudderInput = steerTo(b, -1.57);
    b.sheetTarget = b.optimal;
    stepBoat(b, { speed: 12 * 0.5144, dir: 0 }, STEP);
  }
  return Math.hypot(b.u, b.v) / 0.5144;
};
const [opti, duo] = [reach('optimist'), reach('fusion')];
if (!(duo > opti * 1.08 && duo < opti * 1.5)) failed++;
console.log(`Travers par 12 nd : Optimist ${opti.toFixed(1)} nd, Fusion ${duo.toFixed(1)} nd`);
process.exit(failed ? 1 : 0);
