// Les allées de Castéro et du Porigo aux touches du joueur : de l'avant-port au fond de l'allée, demi-tour, et retour. Sans DOM.
// `node tests/lanes.mjs optimist j80` ne joue que ces bateaux ; COMPLET=1 joue chaque allée par quatre vents et à trois marées.
import assert from 'node:assert/strict';
import { COURSES } from '../src/config.js';
import { FreeSail, freeWaters } from '../src/free.js';
import { Simulation } from '../src/simulation.js';
import { Wind } from '../src/wind.js';
import { CLASSES } from '../src/classes.js';
import { createRacer } from '../src/race.js';
import { createBoatState } from '../src/physics.js';
import { PassPilot } from './pilot.mjs';

const ALL = ['optimist', 'fusion', 'topaz', 'j80', 'birdyfish', 'paddle', 'kayak'];
const BOATS = process.argv.length > 2 ? process.argv.slice(2) : ALL;
const FULL = !!process.env.COMPLET;
const def = COURSES.kerbourgnec;
const [CX, CZ] = def.center;
const START = [2015, 2805]; // dans l'avant-port
const LIMIT = 480; // aller et retour (s)

/** Milieu des allées, de l'entrée au fond, dans le repère de l'école (m). */
const LANES = {
  'D-E': [[1955, 2715], [1918, 2689], [1896, 2666], [1866, 2655], [1800, 2692], [1740, 2747]],
  'E-F': [[1955, 2715], [1918, 2689], [1903, 2672], [1889, 2677], [1850, 2697], [1772, 2758]],
  'F-G': [[1955, 2715], [1930, 2697], [1915, 2706], [1858, 2735], [1773, 2802]],
  'G-H': [[1985, 2755], [1945, 2740], [1893, 2767], [1793, 2833]],
  'H-I': [[1995, 2775], [1977, 2780], [1914, 2807], [1825, 2853]],
  'I-J': [[2005, 2830], [1985, 2836], [1913, 2856], [1842, 2884]],
  'J-K': [[2000, 2885], [1974, 2896], [1918, 2902], [1856, 2921]],
  'K-L': [[1995, 2935], [1971, 2941], [1935, 2945], [1915, 2944]],
  'môle central-A': [[2055, 2845], [2070, 2885], [2057, 2914], [2050, 2960], [2038, 3006]],
  'A-B': [[2055, 2845], [2075, 2885], [2103, 2918], [2094, 2946], [2083, 2977], [2071, 3024]],
  'B-C': [[2055, 2845], [2075, 2885], [2118, 2930], [2131, 2984], [2113, 3015], [2101, 3056]],
  'C-pêche': [[2055, 2845], [2075, 2885], [2162, 3015], [2150, 3050], [2133, 3092]],
};

/**
 * Allées fermées au joueur par une ligne de flotteurs (berths.js) : ce test y éprouve les pontons seuls, bateaux amarrés désactivés.
 * Dans les autres (G-H, H-I, I-J et celles du Porigo), ils restent actifs et le barreur les voit, comme les pontons.
 */
const PONTOONS_ONLY = ['D-E', 'E-F', 'F-G', 'J-K', 'K-L'];

/** Digues, quais, pontons et bateaux amarrés vus par le barreur comme un seul obstacle. */
function lookout(race) {
  const { harbour } = race;
  const walls = [harbour, race.docks, race.berthed].filter(Boolean);
  const rank = (p) => (p ? (p.inside ? -1 : p.d) : Infinity);
  return Object.create(race, { harbour: { value: {
    cx: harbour.cx, cz: harbour.cz,
    touch: (...a) => walls.map((w) => w.touch(...a)).reduce((p, q) => (rank(q) < rank(p) ? q : p)),
    solid: (x, z) => walls.some((w) => w.solid(x, z)),
  } } });
}

/** @returns {{time, hits}} ou null si le fond de l'allée est à sec pour ce bateau */
function tour(cls, lane, from, tide) {
  const course = freeWaters(def);
  course.shore.tide = tide;
  if (lane.some(([x, z]) => course.shore.depth(x - CX, z - CZ) < CLASSES[cls].draft + 0.3)) return null;
  const wind = new Wind();
  wind.set(from, 10, 0.3);
  const s = createBoatState({ cls, x: START[0] - CX, z: START[1] - CZ, heading: wind.dir + 1.4, windDir: wind.dir });
  let hits = 0;
  const race = new FreeSail(course, [createRacer(s, { name: 'Vous', look: {} })], (t) => { if (t === 'berth') hits++; });
  if (PONTOONS_ONLY.includes(Object.keys(LANES).find((k) => LANES[k] === lane))) race.berthed = null;
  const route = [...lane, ...lane.slice(0, -1).reverse()];
  const pilot = new PassPilot(lookout(race), route, route.map(() => 9));
  const sim = new Simulation({ wind, race, pilots: [{ update: (dt) => pilot.update(s, dt) }] });
  race.harbour.touch(0, 0, 0, tide);
  race.start();
  while (!pilot.done && race.time < LIMIT) sim.update(1 / 30);
  assert.ok(pilot.done, `${cls}, allée ${Object.keys(LANES).find((k) => LANES[k] === lane)}, vent ${from}°, marée ${tide} : point ${pilot.index} sur ${route.length}`);
  return { time: race.time, hits };
}

for (const cls of BOATS) {
  const b = ALL.indexOf(cls);
  let [count, hits, slow] = [0, 0, 0];
  const dry = new Set();
  Object.entries(LANES).forEach(([name, lane], k) => {
    // Une allée sur trois par bateau, vent et marée tournants : chaque allée voit au moins deux bateaux.
    const cases = FULL ? [-3.15, 0, 2.74].flatMap((tide) => [0, 90, 180, 270].map((from) => [from, tide])) : (k + b) % 3 ? [] : [[((k + b * 2) % 4) * 90, k % 2 ? 0 : 2.74]];
    for (const [from, tide] of cases) {
      const r = tour(cls, lane, from, tide);
      if (!r) { dry.add(`${name} à ${tide} m`); continue; }
      count++;
      hits += r.hits;
      slow = Math.max(slow, r.time);
    }
  });
  assert.ok(count >= 4, `${cls} : ${count} allées seulement`);
  console.log(cls.padEnd(9), `${count} allers-retours, ${hits} contacts, ${Math.round(slow)} s au plus${dry.size ? ` ; pas assez d'eau : ${[...dry].join(', ')}` : ''}`);
}
