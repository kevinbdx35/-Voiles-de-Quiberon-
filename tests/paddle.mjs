// Paddle et kayak : vitesse, glisse, dérive, équilibre et demi-tour. Sans DOM.
import assert from 'node:assert/strict';
import { KNOT } from '../src/config.js';
import { CLASSES, classOf } from '../src/classes.js';
import { CRUISE, createBoatState, speedKnots, startRighting, stepBoat, toggleSpi } from '../src/physics.js';
import { wrap } from '../src/util.js';

const DT = 1 / 60;
const make = (cls, over) => createBoatState({ cls, ...over });
/** @returns vitesse moyenne (nœuds) sur la seconde moitié */
function paddle(s, seconds, { wind = 0, dir = 0, pace = CRUISE, helm = 0, brace = 0, emit } = {}) {
  let sum = 0;
  let n = 0;
  for (let t = 0; t < seconds; t += DT) {
    Object.assign(s, { paceWant: pace, rudderInput: typeof helm === 'function' ? helm(s) : helm, brace });
    stepBoat(s, { speed: wind * KNOT, dir }, DT, emit);
    if (t > seconds / 2) { sum += speedKnots(s); n++; }
  }
  return sum / n;
}
const straight = (h) => (s) => Math.max(-0.2, Math.min(0.2, wrap(h - s.heading) * 2 - s.r));

assert.equal(classOf({ type: 'kayak', crew: '2' }), 'kayak');
assert.equal(classOf({ type: 'kayak', crew: '1' }), 'kayak1');
assert.equal(classOf({ type: 'paddle', crew: '1' }), 'paddle');

const range = { paddle: [2.2, 3, 2.9, 3.8], kayak1: [2.6, 3.4, 3.5, 4.4], kayak: [2.9, 3.6, 3.8, 4.6] };
for (const cls of ['paddle', 'kayak1', 'kayak']) {
  const easy = paddle(make(cls), 30);
  const hard = paddle(make(cls), 24, { pace: 1 });
  const head = paddle(make(cls), 40, { wind: 12, helm: straight(0) });
  const tail = paddle(make(cls), 40, { wind: 12, dir: Math.PI, helm: straight(0) });
  const gale = paddle(make(cls), 40, { wind: 16.5, pace: 1, helm: straight(0) });
  console.log(cls.padEnd(7), `tranquille ${easy.toFixed(1)} nd, effort ${hard.toFixed(1)}, face à 12 nd ${head.toFixed(1)}, dos à 12 nd ${tail.toFixed(1)}, effort face à 16,5 nd ${gale.toFixed(1)}`);
  const [a, b, c, d] = range[cls];
  assert.ok(easy > a && easy < b && hard > c && hard < d, `${cls} : vitesse`);
  assert.ok(head < easy && tail > easy && head > 0.8 && gale > 0.8, `${cls} : effet du vent`);

  // Sans vent et sans changer de cap, le cap moyen ne dérive pas.
  const s = make(cls);
  paddle(s, 40);
  assert.ok(Math.abs(s.heading) < 0.35, `${cls} : va à peu près droit (${s.heading.toFixed(2)})`);
  // Lâcher la pagaie : il glisse puis s'arrête ; freiner arrête plus vite, puis recule.
  const glide = structuredClone(s);
  paddle(glide, 4, { pace: 0 });
  assert.ok(glide.u > 0.15 && glide.u < s.u, `${cls} : glisse`);
  paddle(s, 8, { pace: -0.5, brace: 1 });
  assert.ok(s.u < -0.05, `${cls} : recule`);
  // Tourne sur place des deux côtés, sans vitesse.
  for (const helm of [-1, 1]) {
    const p = make(cls);
    paddle(p, 4, { pace: 0, helm });
    assert.ok(p.heading * helm > 0.8 && Math.abs(p.u) < 0.3, `${cls} : pivote ${p.heading.toFixed(2)}`);
  }
  // Le vent de travers fait dériver sous le vent.
  const drift = make(cls);
  paddle(drift, 20, { wind: 12, dir: Math.PI / 2, pace: 0, helm: straight(0) });
  assert.ok(drift.x < -1.5, `${cls} : dérive ${drift.x.toFixed(1)} m`);
  assert.equal(toggleSpi(drift), null);

  // Essoufflé après un long effort, il récupère à allure tranquille.
  const tired = make(cls);
  paddle(tired, 90, { pace: 1 });
  assert.ok(tired.breath < 0.2 && tired.pace < 0.95, `${cls} : souffle ${tired.breath.toFixed(2)}`);
  paddle(tired, 40);
  assert.ok(tired.breath > 0.7);
}

// Équilibre. Naviguer droit, même de travers par bonne brise, ne fait pas tomber.
const falls = (cls, wind, opts) => {
  let n = 0;
  const s = make(cls);
  paddle(s, opts.seconds ?? 60, { wind, dir: Math.PI / 2, emit: (e) => { if (e === 'capsize') n++; }, ...opts });
  return { n, s };
};
for (const cls of ['paddle', 'kayak1', 'kayak']) for (const wind of [8, 12, 16.5]) assert.equal(falls(cls, wind, { helm: straight(0) }).n, 0, `${cls} tombe tout droit par ${wind} nd`);
// Des virages à fond, sans ralentir, mettent le paddle à l'eau dès 12 nœuds. Pas par petit temps, ni en pliant les jambes.
const hard = { pace: 1, helm: 1, seconds: 25 };
assert.equal(falls('paddle', 5, hard).n, 0, 'paddle stable par petit temps');
assert.ok(falls('paddle', 12, hard).n > 0, 'paddle : chute en virage');
assert.equal(falls('paddle', 12, { ...hard, pace: 0.2, brace: 1 }).n, 0, 'jambes pliées, il tient');
assert.equal(falls('kayak', 12, hard).n, 0, 'le kayak double est plus stable');
assert.ok(falls('kayak1', 23, hard).n > 0, 'un kayak se retourne aussi, par vent fort');

// Remonter : à l'arrêt, même cap, sans eau à écoper.
for (const [cls, wind] of [['paddle', 14], ['kayak1', 23]]) {
  const { s } = falls(cls, wind, { ...hard, seconds: 25 });
  assert.ok(s.capsized);
  paddle(s, 3, { wind });
  if (cls === 'paddle') assert.ok(Math.abs(s.heel) < 0.1, 'la planche reste à plat');
  else assert.ok(Math.abs(s.heel) > 2.6, 'le kayak est retourné');
  const { heading } = s;
  startRighting(s);
  paddle(s, CLASSES[cls].righting + 0.1, { wind: 6 });
  assert.ok(!s.capsized && s.swamp === 0 && Math.abs(wrap(s.heading - heading)) < 0.4 && s.grip > 0.9, `${cls} : remonté`);
}
console.log('paddle et kayak ok');
