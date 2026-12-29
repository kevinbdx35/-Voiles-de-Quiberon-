// La passe de Port-Haliguen aux touches du joueur : entrées et sorties sans contact, puis reprise après un heurt. Sans DOM.
import assert from 'node:assert/strict';
import { COURSES } from '../src/config.js';
import { freeWaters, FreeSail } from '../src/free.js';
import { Simulation } from '../src/simulation.js';
import { Wind } from '../src/wind.js';
import { createRacer } from '../src/race.js';
import { createBoatState } from '../src/physics.js';
import { PASS, PassPilot } from './pilot.mjs';

const BOATS = ['optimist', 'fusion', 'topaz', 'j80', 'birdyfish', 'paddle', 'kayak'];
const TIDES = [-3.15, 0, 2.74];
const def = COURSES.kerbourgnec;
const [CX, CZ] = def.center;
const IN = [2140, 2540]; // au large, un peu à l'écart de l'axe
const OUT = [2010, 2810]; // dans l'avant-port

/** Un passage. `into` : [x, z] d'un ouvrage que l'on va d'abord heurter. */
function cross(cls, tide, out, from, knots, { into, at = out ? OUT : IN } = {}) {
  const course = freeWaters(def);
  course.shore.tide = tide;
  const wind = new Wind();
  wind.set(from, knots, 0.5);
  const s = createBoatState({ cls, x: at[0] - CX, z: at[1] - CZ, heading: wind.dir + 1.4, windDir: wind.dir });
  let hits = 0;
  const race = new FreeSail(course, [createRacer(s, { name: 'Vous', look: {} })], (t) => { if (t === 'berth') hits++; });
  const route = out ? [...PASS].reverse() : PASS;
  const pilot = new PassPilot(race, route, out ? [14, 12, 16] : undefined);
  const crash = into && new PassPilot(race, [into, into], [0, 0]);
  if (crash) Object.assign(crash, { room: () => Infinity, away: () => null, persist() {}, passed: () => false }); // il ne regarde pas
  const sim = new Simulation({ wind, race, pilots: [{ update: (dt) => (crash && !hits && race.time < 90 ? crash : pilot).update(s, dt) }] });
  race.start();
  while (!pilot.done && race.time < 420) sim.update(1 / 30);
  return { done: pilot.done, hits, time: race.time };
}

// Chaque bateau, à chaque marée, dans les deux sens, par quatre vents sur huit, décalés d'une marée et d'un sens à l'autre, à 12 et 16,5 nd.
for (const cls of BOATS) {
  const slow = [0, 0];
  TIDES.forEach((tide, k) => {
    for (const out of [false, true]) for (let d = ((k + out) % 2) * 45; d < 360; d += 90) {
      const knots = (Math.floor(d / 90) + (k > 1)) % 2 ? 16.5 : 12;
      const r = cross(cls, tide, out, d, knots);
      const what = `${cls} ${out ? 'sort' : 'entre'}, vent ${d}° à ${knots} nd, marée ${tide}`;
      assert.ok(r.done, `${what} : passage manqué`);
      assert.equal(r.hits, 0, `${what} : ouvrage touché`);
      slow[+out] = Math.max(slow[+out], r.time);
    }
  });
  console.log(cls.padEnd(9), `24 passages sans contact, entrée en ${Math.round(slow[0])} s au plus, sortie en ${Math.round(slow[1])} s`);
}

// Un heurt sur chaque épi, puis on reprend sa route.
let bumps = 0;
for (const cls of BOATS) for (const tide of [-3.15, 2.74]) for (const [into, d] of [[[2046, 2737], 90], [[2106, 2712], 45]]) {
  const r = cross(cls, tide, false, d, 12, { into });
  if (r.hits) bumps++;
  assert.ok(r.done, `${cls}, marée ${tide}, vent ${d}° : bateau pris après un heurt`);
}
assert.ok(bumps >= BOATS.length * 3, `${bumps} heurts seulement`);
console.log(`${bumps} heurts, tous suivis d'une entrée`);
