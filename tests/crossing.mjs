// « De port en port » : du départ de l'école à l'avant-port de Port-Haliguen, avec chaque bateau. Sans DOM.
// Au large, un pilote simple suit la route conseillée ; la passe se franchit aux touches du joueur (tests/pilot.mjs).
import assert from 'node:assert/strict';
import { COURSES } from '../src/config.js';
import { freeWaters, FreeSail } from '../src/free.js';
import { Outing, OUTINGS, OUTING_COURSE } from '../src/outings.js';
import { Simulation } from '../src/simulation.js';
import { Wind } from '../src/wind.js';
import { CLASSES } from '../src/classes.js';
import { createRacer } from '../src/race.js';
import { CRUISE, createBoatState, startRighting } from '../src/physics.js';
import { wrap } from '../src/util.js';
import { headingTowards, steerTo } from '../src/ai/navigation.js';
import { PASS, PassPilot } from './pilot.mjs';

const def = COURSES[OUTING_COURSE];
const [CX, CZ] = def.center;
const { route } = OUTINGS.haliguen;

function prepare(cls, { tide = 0, from = 98, knots = 12 } = {}) {
  const course = freeWaters(def);
  const { shore } = course;
  shore.tide = tide;
  const wind = new Wind();
  wind.set(from, knots, def.puff);
  const x = shore.offshore(course.start.center.x, course.start.center.z, Math.max(1.5, CLASSES[cls].draft + 0.8));
  const s = createBoatState({ cls, x, z: course.start.center.z, heading: wind.dir - 0.85, windDir: wind.dir, held: true });
  const count = {};
  const say = (t) => { count[t] = (count[t] ?? 0) + 1; };
  const race = new FreeSail(course, [createRacer(s, { name: 'Vous', look: {} })], say);
  const outing = (race.outing = new Outing('haliguen', race, { knots, emit: say }));
  race.setTide();
  return { race, outing, wind, s, count };
}

// Étape de la balade que valide chaque point de la route : une étape acquise plus au large dispense du point.
const STEP = [0, 1, 2, 3, 4, 5, 5, 5];
const LOOK = [8, 16, 25, 35, 47, 60, 75, 92, 110]; // le pilote regarde le fond devant lui (m)

/** Cap tenu au large des hauts-fonds : au près, on vire devant eux ; sinon, on s'écarte du cap voulu juste ce qu'il faut. */
function sounder(s, shore, want, draft, nav, time) {
  const water = (h) => Math.min(...LOOK.map((d) => shore.depth(s.x + Math.sin(h) * d, s.z - Math.cos(h) * d)));
  const need = draft + 0.35;
  if (water(want) > need) return want;
  if (nav?.direct === false && time > (nav.until ?? 0)) {
    nav.tack = -nav.tack;
    nav.until = time + 20;
    want = s.windDir - nav.tack * 0.8;
    if (water(want) > need) return want;
  }
  let best = { h: want, d: -Infinity };
  for (let off = 0; off < 3.2; off += 0.2) for (const side of off ? [1, -1] : [1]) {
    const h = want + side * off;
    if (nav && Math.abs(wrap(h - s.windDir)) < 0.77) continue;
    const d = water(h);
    if (d > need) return h;
    if (d > best.d) best = { h, d };
  }
  return best.h; // aucun cap franc : vers le plus d'eau
}

function cross(cls, options = {}) {
  const { race, outing, wind, s, count } = prepare(cls, options);
  const { knots = 12 } = options;
  // Quand la mer est basse, les points proches de la côte se prennent plus au large.
  const { shore } = race.course;
  const points = route.slice(1, -3).map(([x, z], i) => ({ x: i < 3 ? shore.offshore(x - CX, z - CZ, CLASSES[cls].draft + 0.6) : x - CX, z: z - CZ }));
  const nav = {};
  const paddle = CLASSES[cls].paddle;
  const last = new PassPilot(race, PASS);
  let leg = 0;
  let was = 0;
  let close = false;
  const pilot = { update(dt) {
    if (leg >= points.length) return last.update(s, dt);
    if (s.capsized) return startRighting(s);
    let goal = points[leg];
    // Au môle, l'étape demande d'approcher : on vise alors le but affiché, sondeur à l'œil.
    if (outing.index > STEP[leg]) leg++;
    else if (Math.hypot(goal.x - s.x, goal.z - s.z) < 40) {
      if (leg === 1) close = true;
      else leg++;
    }
    if (leg !== was) { was = leg; close = false; }
    if (close) goal = outing.goal;
    const want = paddle ? Math.atan2(goal.x - s.x, s.z - goal.z) : headingTowards(s, goal, nav, { closeAngle: 0.8 });
    s.rudderInput = steerTo(s, sounder(s, shore, want, CLASSES[cls].draft, paddle ? null : nav, race.time), 2.2);
    s.sheetTarget = s.optimal;
    if (paddle && knots > 14) s.paceWant = s.paceWant === 1 ? (s.breath < 0.15 ? CRUISE : 1) : s.breath > 0.5 ? 1 : CRUISE;
  } };
  const sim = new Simulation({ wind, race, pilots: [pilot] });
  race.start();
  while (!outing.over && race.time < 5400) sim.update(1 / 30);
  const what = `${cls}, vent ${options.from ?? 98}° à ${knots} nd, marée ${options.tide ?? 0}`;
  console.log(what.padEnd(48), outing.done ? 'ok' : `ÉCHEC étape ${outing.index}`, `${Math.round(race.time / 60)} min`, `${Math.round(race.distance)} m`, `ouvrages ${count.berth ?? 0}, fond ${count.aground ?? 0}, limite ${count.outside ?? 0}`);
  assert.ok(outing.done, `${what} : arrivée manquée`);
  assert.equal(count.outingDone, 1);
  assert.equal(count.outingStep, outing.steps.length - 1);
  assert.ok(!count.outside, `${what} : la limite du plan d'eau gêne la route`);
  assert.ok(!count.berth, `${what} : ouvrage touché`);
  assert.ok(!count.aground, `${what} : fond touché`);
  assert.equal(outing.entry(knots).outing, 'haliguen');
}

// Chaque bateau par le vent habituel, puis vents et marées extrêmes répartis entre eux.
const TRIPS = [
  ['optimist'], ['fusion'], ['topaz'], ['j80'], ['birdyfish'], ['paddle'], ['kayak'],
  ['j80', { tide: -3.15, from: 180 }], ['j80', { tide: 2.74, from: 0 }], ['birdyfish', { tide: -3.15, from: 270 }],
  ['optimist', { tide: 2.74, from: 180 }], ['topaz', { tide: -2.4, from: 0 }], ['fusion', { tide: 2.4, from: 270 }],
  ['kayak1', { tide: -3.15, from: 0 }], ['paddle', { tide: 2.74, from: 270 }],
  // Vent fort de face après la pointe : les bords tirés au près passent large de Pierres Noires.
  ['birdyfish', { from: 180, knots: 16.5 }], ['j80', { from: 180, knots: 20 }],
];
for (const [cls, options] of TRIPS) cross(cls, options);

// La marée ne déplace pas l'arrivée, et elle seule ouvre le second plan d'eau.
{
  const { race, outing } = prepare('j80', { tide: -3.15 });
  const at = { ...race.home };
  race.course.shore.tide = 2.74;
  race.setTide();
  assert.deepEqual(race.home, at);
  assert.ok(race.extra, "second plan d'eau ouvert");
  for (const id of Object.keys(OUTINGS)) if (id !== 'haliguen') {
    race.outing = new Outing(id, prepare('j80').race);
    assert.equal(race.extra, null, `${id} garde sa limite`);
  }
  // Longer la digue par l'extérieur ne vaut pas arrivée : à moins de 22 m du but, on est entré.
  race.outing = outing;
  const { check } = outing.steps.at(-1);
  for (const [x, z] of [[2092, 2640], [2074, 2716], [2030, 2720], [2135, 2780]]) assert.ok(!check({ x: x - CX, z: z - CZ }), `dehors en ${x}, ${z}`);
}
console.log('de port en port ok');
