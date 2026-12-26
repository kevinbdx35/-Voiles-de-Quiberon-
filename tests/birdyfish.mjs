// Birdyfish : décollage, vitesses, décrochage des foils, retombée dans les virements, code 0. Avec les vraies commandes.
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
const rad = (deg) => (deg * Math.PI) / 180;

assert.equal(classOf({ type: 'birdyfish', crew: '1' }), 'birdyfish', 'toujours à deux');

const steady = (deg, knots, spi = false) => {
  const a = rad(deg);
  const s = createBoatState({ cls: 'birdyfish', heading: -a, u: 2, spiWant: spi, spi: +spi, spiSide: -1 });
  const c = controls();
  let shake = 0;
  let took = 0;
  for (let i = 0; i < 60 * 50 && !s.capsized; i++) {
    c.apply(s, STEP);
    s.rudderInput = steerTo(s, -a);
    stepBoat(s, { speed: knots * KNOT, dir: 0 }, STEP);
    if (!took && s.flight > 0.5) took = kn(s);
    if (i > 2400) shake = Math.max(shake, Math.abs(s.heelRate));
  }
  assert.ok(!s.capsized, `${deg}° ${knots} nd`);
  return { speed: kn(s), flight: s.flight, took, shake };
};

// Chiffres du constructeur : décollage par 8 nœuds de vent au travers, à 8 nœuds de vitesse ; 15 à 20 nœuds en vol ; 27 au plus.
assert.equal(steady(90, 5, true).flight, 0, 'pas de vol par petit temps');
const first = steady(90, 8, true);
assert.ok(first.flight > 0.95 && first.took > 6.8 && first.took < 9, `décollage à ${first.took.toFixed(1)} nd`);
for (const [deg, knots] of [[90, 12], [110, 12], [90, 15], [110, 15]]) {
  const r = steady(deg, knots);
  assert.ok(r.flight > 0.95 && r.speed > 15 && r.speed < 22, `${deg}° ${knots} nd : ${r.speed}`);
  assert.ok(r.shake < 0.25, `assiette tranquille, ${deg}° ${knots} nd : ${r.shake.toFixed(2)}`);
}
for (const spi of [false, true]) for (const deg of [110, 130]) assert.ok(steady(deg, 22, spi).speed < 27.5);
assert.ok(steady(45, 12).flight < 0.1, 'au près serré, il reste posé');

// Sorties d'une minute dans un vent irrégulier.
const outing = (deg, knots, hold, code = false) => {
  const r = { capsized: 0, stalls: 0, flying: 0, steps: 0 };
  for (let k = 0; k < 12; k++) {
    const wind = new Wind(0, knots, 0.8);
    wind.time = k * 19;
    const s = createBoatState({ cls: 'birdyfish', heading: -rad(deg), u: 2, spiWant: code, spi: +code, spiSide: -1 });
    const c = controls();
    if (hold) c.touch.add(hold);
    for (let i = 0; i < 3600 && !s.capsized; i++) {
      wind.update(STEP);
      const v = wind.sample(s.x, s.z);
      c.apply(s, STEP);
      s.rudderInput = steerTo(s, v.dir - rad(deg));
      stepBoat(s, v, STEP, (type) => { if (type === 'splash') r.stalls++; });
      assert.ok(Number.isFinite(s.x + s.heel + s.flight));
      r.steps++;
      if (s.flight > 0.8) r.flying++;
    }
    r.capsized += s.capsized;
  }
  r.share = r.flying / r.steps;
  return r;
};
const calm = outing(100, 12);
assert.ok(calm.capsized === 0 && calm.stalls <= 2 && calm.share > 0.6, JSON.stringify(calm));
const forced = outing(75, 17, 'power');
assert.ok(forced.stalls >= 6, `bordé à fond dans la brise, il décroche : ${JSON.stringify(forced)}`);
const reckless = outing(90, 17, 'power', true);
assert.ok(reckless.capsized >= 6, `bordé à fond sous code 0 : ${reckless.capsized}/12`);
assert.equal(outing(90, 17, null, true).capsized, 0, 'code 0 bien réglé');
assert.equal(outing(75, 17, 'ease').capsized, 0, 'choquer sauve');
console.log(`Travers par 12 nd : en vol ${(calm.share * 100).toFixed(0)} % du temps ; bordé à fond par 17 nd : ${forced.stalls} décrochages, ${forced.capsized}/12 dessalages ; avec le code 0 : ${reckless.capsized}/12`);

// Virement et empannage à la barre espace : il retombe en virant, puis repart.
for (const knots of [7, 13]) for (const from of [0.85, 2.2]) for (let k = 0; k < 6; k++) {
  const wind = new Wind(0, knots, 0.6);
  wind.time = k * 13;
  const s = createBoatState({ cls: 'birdyfish', heading: -from, u: 2 });
  const c = controls();
  let done = false;
  for (let i = 0; i < 60 * 30 && !done; i++) {
    wind.update(STEP);
    if (i === 600) assert.ok(c.startManeuver(s));
    c.apply(s, STEP);
    if (i < 600) s.rudderInput = steerTo(s, -from);
    stepBoat(s, wind.sample(s.x, s.z), STEP);
    if (i > 600 && !c.maneuver) done = true;
  }
  assert.ok(done && !s.capsized && s.windSide === -1, `manœuvre ${from} par ${knots} nd`);
}

// Redressement, foils posés ; code 0 refusé au près, déroulé dès le travers.
const s = createBoatState({ cls: 'birdyfish', heading: -1.2, windDir: 0, capsized: true, heel: 1.6, flight: 1 });
startRighting(s);
for (let i = 0; i < 60 * CLASSES.birdyfish.righting + 5; i++) stepBoat(s, { speed: 5, dir: 0 }, STEP);
assert.ok(!s.capsized && s.flight === 0 && s.stall === 0);
assert.equal(toggleSpi(createBoatState({ cls: 'birdyfish', twa: 0.8 })), 'early');
assert.equal(toggleSpi(createBoatState({ cls: 'birdyfish', twa: 1.5 })), 'up');
assert.ok(steady(90, 10, true).speed > steady(90, 10).speed || steady(110, 10, true).speed > steady(110, 10).speed, 'gain du code 0');
console.log('Birdyfish : ok');
