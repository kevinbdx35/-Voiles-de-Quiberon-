// Topaz 16 : vitesse, coque levée, étraves qui plongent, virements lents, redressement. Avec les vraies commandes.
import assert from 'node:assert/strict';
import { Wind } from '../src/wind.js';
import { createBoatState, stepBoat, startRighting, toggleSpi } from '../src/physics.js';
import { steerTo } from '../src/ai/navigation.js';
import { CLASSES, classOf } from '../src/classes.js';
import { KNOT } from '../src/config.js';

globalThis.window = { addEventListener() {} };
const { Controls } = await import('../src/controls.js');
const STEP = 1 / 60;
const controls = () => new Controls({ addEventListener() {} }, () => {});
const kn = (s) => Math.hypot(s.u, s.v) / KNOT;

assert.equal(classOf({ type: 'topaz', crew: '2' }), 'topaz');
assert.equal(classOf({ type: 'topaz', crew: '1' }), 'topaz1');
assert.equal(classOf({ type: 'fusion', crew: '1' }), 'fusion1');
assert.equal(classOf({ type: 'optimist', crew: '1' }), 'optimist');
assert.equal(classOf({ type: 'inconnu' }), 'optimist');

const steady = (cls, deg, knots, spi = false) => {
  const a = (deg * Math.PI) / 180;
  const s = createBoatState({ cls, heading: -a, u: 2, spiWant: spi, spi: +spi, spiSide: -1 });
  const c = controls();
  for (let i = 0; i < 60 * 40 && !s.capsized; i++) {
    c.apply(s, STEP);
    s.rudderInput = steerTo(s, -a);
    stepBoat(s, { speed: knots * KNOT, dir: 0 }, STEP);
  }
  assert.ok(!s.capsized, `${cls} ${deg}° ${knots} nd`);
  return kn(s);
};
for (const knots of [8, 12]) for (const deg of [60, 90, 120]) {
  const [cat, duo] = [steady('topaz', deg, knots), steady('fusion', deg, knots)];
  assert.ok(cat > duo * 1.3 && cat < knots * 1.15, `${deg}° ${knots} nd : ${cat} contre ${duo}`);
}
assert.ok(steady('topaz', 120, 12, true) > steady('topaz', 120, 12) * 1.12, 'gain du spi');
console.log(`Travers par 12 nd : Topaz ${steady('topaz', 90, 12).toFixed(1)} nd, Fusion ${steady('fusion', 90, 12).toFixed(1)} nd`);

// Douze sorties d'une minute dans un vent irrégulier.
const outing = (cls, deg, knots, hold) => {
  const r = { capsized: 0, bows: 0, flying: 0, steps: 0 };
  const a = (deg * Math.PI) / 180;
  for (let k = 0; k < 12; k++) {
    const wind = new Wind(0, knots, 0.8);
    wind.time = k * 19;
    const s = createBoatState({ cls, heading: -a, u: 2 });
    const c = controls();
    if (hold) c.touch.add(hold);
    for (let i = 0; i < 3600 && !s.capsized; i++) {
      wind.update(STEP);
      const v = wind.sample(s.x, s.z);
      c.apply(s, STEP);
      s.rudderInput = steerTo(s, v.dir - a);
      stepBoat(s, v, STEP);
      assert.ok(Number.isFinite(s.x + s.heel + s.dive));
      r.steps++;
      if (Math.abs(s.heel) > 0.15) r.flying++;
    }
    r.capsized += s.capsized;
    r.bows += s.pitchpole;
  }
  return r;
};
const calm = outing('topaz', 90, 12);
assert.equal(calm.capsized, 0, 'travers, bonne conduite');
const fresh = outing('topaz', 50, 16.5);
assert.ok(fresh.capsized <= 1 && fresh.flying > fresh.steps * 0.2, `la coque se lève (${((fresh.flying / fresh.steps) * 100).toFixed(0)} %)`);
const forced = outing('topaz', 115, 16.5, 'power');
assert.ok(forced.bows >= 6, `voile bordée au largue, vent fort : ${forced.bows}/12 enfournements`);
assert.equal(outing('topaz', 115, 16.5, 'ease').capsized, 0, 'choquer sauve');
console.log(`Près, bonne brise : coque levée ${((fresh.flying / fresh.steps) * 100).toFixed(0)} % du temps ; largue bordé à fond : ${forced.bows}/12 enfournements`);

// Virement et empannage à la barre espace : plus lents que le Fusion, mais toujours réussis.
const turn = (cls, from, knots) => {
  let time = 0;
  for (let k = 0; k < 8; k++) {
    const wind = new Wind(0, knots, 0.6);
    wind.time = k * 13;
    const s = createBoatState({ cls, heading: -from, u: 2 });
    const c = controls();
    let done = 0;
    for (let i = 0; i < 60 * 30; i++) {
      wind.update(STEP);
      if (i === 600) assert.ok(c.startManeuver(s));
      c.apply(s, STEP);
      if (i < 600) s.rudderInput = steerTo(s, -from);
      if (i > 600 && !c.maneuver && !done) { done = (i - 600) * STEP; assert.equal(s.windSide, -1, `${cls} : changement d'amure`); }
      stepBoat(s, wind.sample(s.x, s.z), STEP);
      if (done) break;
    }
    assert.ok(done && !s.capsized, `${cls} manœuvre ${from}`);
    time += done / 8;
  }
  return time;
};
for (const knots of [6, 12]) {
  const [cat, duo] = [turn('topaz', 0.85, knots), turn('fusion', 0.85, knots)];
  assert.ok(cat > duo * 1.1, `virement ${cat.toFixed(1)} s contre ${duo.toFixed(1)} s`);
  turn('topaz', 2.4, knots);
  turn('topaz1', 0.85, knots);
}

// Redressement, sans eau à bord ; le spi se refuse au près et s'envoie au portant.
const s = createBoatState({ cls: 'topaz', heading: -1.2, windDir: 0, capsized: true, pitchpole: true, heel: 1.6, dive: 1 });
startRighting(s);
for (let i = 0; i < 60 * CLASSES.topaz.righting + 5; i++) stepBoat(s, { speed: 5, dir: 0 }, STEP);
assert.ok(!s.capsized && !s.pitchpole && s.swamp === 0 && s.dive < 0.1);
assert.equal(toggleSpi(createBoatState({ cls: 'topaz', twa: 0.8 })), 'early');
assert.equal(toggleSpi(createBoatState({ cls: 'topaz', twa: 2.2 })), 'up');
console.log('Topaz : ok');
