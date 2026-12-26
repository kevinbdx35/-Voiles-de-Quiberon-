// Spi du Fusion : gain au portant, frein au près, risque au lof, hisser, affaler, empanner.
import assert from 'node:assert/strict';
import { Wind } from '../src/wind.js';
import { createBoatState, stepBoat, startRighting, toggleSpi } from '../src/physics.js';
import { steerTo } from '../src/ai/navigation.js';
import { KNOT } from '../src/config.js';

const STEP = 1 / 60;
const steady = (deg, knots, spi, cls = 'fusion') => {
  const a = (deg * Math.PI) / 180;
  const s = createBoatState({ cls, heading: -a, u: 1.5, spiWant: spi, spi: spi ? 1 : 0, spiSide: -1 });
  let heel = 0;
  for (let i = 0; i < 60 * 45 && !s.capsized; i++) {
    s.rudderInput = steerTo(s, -a);
    s.sheetTarget = s.optimal;
    stepBoat(s, { speed: knots * KNOT, dir: 0 }, STEP);
    heel = Math.max(heel, Math.abs(s.heel));
  }
  return { kn: Math.hypot(s.u, s.v) / KNOT, heel, fill: s.spiFill, capsized: s.capsized };
};
for (const knots of [8, 12, 16.5]) {
  console.log(`${knots} nd`, [50, 70, 90, 110, 130, 150, 175].map((d) => { const [a, b] = [steady(d, knots, false), steady(d, knots, true)]; return `${d}° ${a.kn.toFixed(1)}>${b.capsized ? 'X' : b.kn.toFixed(1)} (g ${b.heel.toFixed(2)})`; }).join('  '));
}
for (const knots of [8, 12]) for (const d of [120, 135, 150]) {
  const [a, b] = [steady(d, knots, false), steady(d, knots, true)];
  assert.ok(!b.capsized && b.kn > a.kn * 1.1 && b.kn < a.kn * 1.7, `gain à ${d}°, ${knots} nd : ${a.kn} ${b.kn}`);
}
const near = steady(50, 12, true);
assert.ok(near.fill < 0.1 && near.kn < steady(50, 12, false).kn, 'au près, il bat et freine');

// Commande : refusé au près, hissé au portant, jamais sur l'Optimist.
assert.equal(toggleSpi(createBoatState({ cls: 'optimist', twa: 2.3 })), null);
assert.equal(toggleSpi(createBoatState({ cls: 'fusion', twa: 0.8 })), 'early');

const outing = (cls, knots, act, seconds = 60, puff = 0.7) => {
  let count = 0;
  for (let k = 0; k < 12; k++) {
    const wind = new Wind(0, knots, puff);
    wind.time = k * 19;
    const s = createBoatState({ cls, heading: -2.2, u: 1.5, twa: 2.2 });
    for (let i = 0; i < seconds * 60 && !s.capsized; i++) {
      wind.update(STEP);
      s.sheetTarget = s.optimal;
      act(s, i / 60);
      stepBoat(s, wind.sample(s.x, s.z), STEP);
    }
    count += s.capsized;
  }
  return count;
};
const hoist = (s, t) => { if (t > 2 && !s.spiWant && t < 2.1) toggleSpi(s); };
const run = (s, t) => { hoist(s, t); s.rudderInput = steerTo(s, -2.3); };
const gybe = (s, t) => { hoist(s, t); const side = Math.floor(t / 12) % 2 ? 1 : -1; s.rudderInput = Math.max(-0.5, Math.min(0.5, steerTo(s, side * 2.5))); if (Math.abs(s.twa) > 2.6) s.sheetTarget = 0.5; };
const luffUp = (s, t) => { hoist(s, t); s.rudderInput = steerTo(s, t < 12 ? -2.3 : -1.25); };
const cases = [
  ['à deux, portant, jolie brise', outing('fusion', 12, run), 0, 0],
  ['en solo, portant, petite brise', outing('fusion1', 8, run), 0, 0],
  ['à deux, empannages en douceur', outing('fusion', 12, gybe), 0, 1],
  ['à deux, on lofe sous spi, bonne brise', outing('fusion', 16.5, luffUp, 40, 1.2), 4, 12],
];
for (const [name, n, min, max] of cases) {
  console.log(`${name} : ${n}/12 dessalages`);
  assert.ok(n >= min && n <= max, name);
}

// Cycle complet, puis dessalage : le spi est rangé au redressement.
const s = createBoatState({ cls: 'fusion', heading: -2.3, u: 1.5, twa: 2.3 });
const go = (sec) => { for (let i = 0; i < sec * 60; i++) { s.rudderInput = s.capsized ? 0 : steerTo(s, -2.3); s.sheetTarget = s.optimal; stepBoat(s, { speed: 6, dir: 0 }, STEP); } };
assert.equal(toggleSpi(s), 'up');
go(1.5);
assert.ok(s.spi > 0.3 && s.spi < 0.7);
go(5);
assert.ok(s.spi === 1 && s.spiFill > 0.8 && s.spiSide < 0 === s.windSide > 0);
assert.equal(toggleSpi(s), 'down');
go(3);
assert.ok(s.spi === 0 && s.spiFill === 0);
toggleSpi(s);
go(4);
s.capsized = true;
s.heel = 1.3;
startRighting(s);
go(4);
assert.ok(!s.capsized && !s.spiWant && s.spi === 0);
console.log('Spi : ok');
