// J/80 : vitesses comparées au guide J/Boats, quillard qui ne chavire pas, départ au lof, virements.
import assert from 'node:assert/strict';
import { Wind } from '../src/wind.js';
import { createBoatState, stepBoat } from '../src/physics.js';
import { steerTo } from '../src/ai/navigation.js';
import { classOf } from '../src/classes.js';
import { KNOT } from '../src/config.js';

globalThis.window = { addEventListener() {} };
const { Controls } = await import('../src/controls.js');
const STEP = 1 / 60;
const controls = () => new Controls({ addEventListener() {} }, () => {});
const kn = (s) => Math.hypot(s.u, s.v) / KNOT;
const rad = (d) => (d * Math.PI) / 180;

assert.equal(classOf({ type: 'j80', crew: '1' }), 'j80', 'toujours en équipage');

// Vent, angle, spi, vitesse lue sur le diagramme du guide (nœuds).
const GUIDE = [[8, 45, 0, 4.6], [12, 45, 0, 5.5], [16, 45, 0, 5.9], [8, 90, 0, 6.5], [12, 90, 0, 7.2], [16, 90, 0, 7.7], [8, 120, 1, 6.2], [12, 120, 1, 7.4], [16, 120, 1, 8.1], [8, 140, 1, 5.5], [12, 140, 1, 6.5], [16, 140, 1, 7.8]];
let sum = 0;
for (const [knots, deg, spi, want] of GUIDE) {
  const s = createBoatState({ cls: 'j80', heading: -rad(deg), u: 2.5, spi, spiWant: !!spi, spiSide: -1 });
  const c = controls();
  for (let i = 0; i < 60 * 45; i++) {
    c.apply(s, STEP);
    s.rudderInput = steerTo(s, -rad(deg));
    stepBoat(s, { speed: knots * KNOT, dir: 0 }, STEP);
  }
  assert.ok(Math.abs(kn(s) - want) < 0.8, `${knots} nd à ${deg}° : ${kn(s).toFixed(1)} contre ${want}`);
  sum += Math.abs(kn(s) - want);
}
console.log(`Écart moyen avec le guide : ${(sum / GUIDE.length).toFixed(2)} nd`);

// Dix sorties d'une minute dans un vent irrégulier.
const outing = (deg, knots, spi, hold) => {
  const r = { broach: 0, heel: 0, stuck: 0 };
  for (let k = 0; k < 10; k++) {
    const wind = new Wind(0, knots, 0.8);
    wind.time = k * 19;
    const s = createBoatState({ cls: 'j80', heading: -rad(deg), u: 2.5, spi: +spi, spiWant: spi, spiSide: -1 });
    const c = controls();
    if (hold) c.touch.add(hold);
    let down = 0;
    for (let i = 0; i < 3600; i++) {
      wind.update(STEP);
      const v = wind.sample(s.x, s.z);
      c.apply(s, STEP);
      s.rudderInput = steerTo(s, v.dir - rad(deg));
      stepBoat(s, v, STEP, (e) => { if (e === 'broach') r.broach++; });
      assert.ok(Number.isFinite(s.x + s.heel) && !s.capsized && s.swamp === 0, 'un quillard ne chavire pas');
      r.heel = Math.max(r.heel, Math.abs(s.heel));
      down = s.broach ? down + STEP : 0;
      r.stuck = Math.max(r.stuck, down);
    }
  }
  return r;
};
const wise = outing(135, 16.5, true);
assert.equal(wise.broach, 0, 'spi au largue, bonne conduite');
const pushed = outing(90, 16.5, true, 'power');
assert.ok(pushed.broach >= 5, `spi trop serré et bordé : ${pushed.broach} départs au lof`);
assert.ok(pushed.stuck < 12, `il se redresse seul (${pushed.stuck.toFixed(1)} s)`);
assert.ok(pushed.heel < 1.4);
assert.equal(outing(90, 16.5, true, 'ease').broach, 0, 'choquer évite le départ au lof');
assert.equal(outing(45, 20, false).broach, 0, 'près sans spi');
console.log(`Spi serré et bordé par 16,5 nd : ${pushed.broach} départs au lof en 10 sorties, couché ${pushed.stuck.toFixed(1)} s au plus`);

// Virement et empannage à la barre espace, avec et sans spi.
for (const [from, knots, spi] of [[0.8, 6, false], [0.8, 12, false], [0.8, 16.5, false], [2.4, 8, true], [2.4, 16.5, true]]) {
  const s = createBoatState({ cls: 'j80', heading: -from, u: 2.5, spi: +spi, spiWant: spi, spiSide: -1 });
  const c = controls();
  let done = 0;
  for (let i = 0; i < 60 * 40 && !done; i++) {
    if (i === 900) assert.ok(c.startManeuver(s));
    c.apply(s, STEP);
    if (i < 900) s.rudderInput = steerTo(s, -from);
    stepBoat(s, { speed: knots * KNOT, dir: 0 }, STEP);
    if (i > 900 && !c.maneuver) done = (i - 900) * STEP;
  }
  assert.ok(done > 1.5 && done < 9 && s.windSide === -1 && kn(s) > 1, `manœuvre ${from} par ${knots} nd : ${done.toFixed(1)} s`);
}
console.log('J/80 : ok');
