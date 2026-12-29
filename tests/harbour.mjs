// Port-Haliguen : aucun bateau ne traverse un ouvrage, aucun n'y reste pris, et la passe reste ouverte. Sans DOM.
import assert from 'node:assert/strict';
import { COURSES } from '../src/config.js';
import { freeWaters, FreeSail } from '../src/free.js';
import { Simulation } from '../src/simulation.js';
import { Wind } from '../src/wind.js';
import { CLASSES } from '../src/classes.js';
import { createRacer } from '../src/race.js';
import { createBoatState, startRighting } from '../src/physics.js';
import { headingTowards, steerTo } from '../src/ai/navigation.js';
import { deflectors, solids } from '../src/places/haliguen.js';
import { SPURS } from '../src/places/haliguen.data.js';

const BOATS = ['optimist', 'fusion', 'topaz', 'j80', 'birdyfish', 'paddle', 'kayak'];
const TIDES = [-3.15, 0, 2.74];
const def = COURSES.kerbourgnec;
const [CX, CZ] = def.center;

// Contrôle indépendant de harbour.js : hauteur des triangles dessinés sous un point.
const triangles = solids().flatMap(({ geometry: g }) => {
  const p = g.attributes.position;
  return Array.from({ length: g.index.count / 3 }, (_, i) => [0, 1, 2].map((k) => { const v = g.index.getX(i * 3 + k); return [p.getX(v), p.getY(v), p.getZ(v)]; }));
});
const cells = new Map();
for (const t of triangles) {
  const [xs, zs] = [t.map((p) => p[0]), t.map((p) => p[2])];
  for (let i = Math.floor(Math.min(...xs) / 5); i <= Math.max(...xs) / 5; i++) for (let j = Math.floor(Math.min(...zs) / 5); j <= Math.max(...zs) / 5; j++) {
    const k = `${i},${j}`;
    if (!cells.has(k)) cells.set(k, []);
    cells.get(k).push(t);
  }
}
function top(x, z) {
  let h = -Infinity;
  for (const [a, b, c] of cells.get(`${Math.floor(x / 5)},${Math.floor(z / 5)}`) ?? []) {
    const d = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]);
    if (Math.abs(d) < 1e-6) continue;
    const m = ((x - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (z - a[2])) / d;
    const n = ((b[0] - a[0]) * (z - a[2]) - (x - a[0]) * (b[2] - a[2])) / d;
    if (m >= 0 && n >= 0 && m + n <= 1) h = Math.max(h, a[1] + m * (b[1] - a[1]) + n * (c[1] - a[1]));
  }
  return h;
}

/** Une sortie pilotée ; positions dans le repère de l'école. */
function sail(cls, tide, [x, z], heading, from, knots, steer) {
  const course = freeWaters(def);
  course.shore.tide = tide;
  const wind = new Wind();
  wind.set((((from * 180) / Math.PI) % 360 + 360) % 360, knots, 0.5);
  const s = createBoatState({ cls, x: x - CX, z: z - CZ, heading, windDir: wind.dir });
  const run = { s, hits: 0, inside: 0, course };
  const race = (run.race = new FreeSail(course, [createRacer(s, { name: 'Vous', look: {} })], (t) => { if (t === 'berth') run.hits++; }));
  const sim = new Simulation({ wind, race, pilots: [{ update() {
    if (s.capsized) return startRighting(s);
    s.rudderInput = steerTo(s, steer(run), 2.2);
    s.sheetTarget = s.optimal;
  } }] });
  race.start();
  // L'étrave, le milieu et le tableau, à 25 cm près, restent hors des ouvrages.
  run.step = () => {
    sim.update(1 / 30);
    const L = CLASSES[cls].length / 2 - 0.25;
    for (const o of [L, 0, -L]) if (top(s.x + CX + Math.sin(s.heading) * o, s.z + CZ - Math.cos(s.heading) * o) > tide + 0.1) run.inside++;
  };
  return run;
}

// L'épi ouest reste en deux parties : l'une relevée, l'autre déduite du feu.
assert.deepEqual(SPURS.map((s) => [s.name, s.measured]), [['épi ouest', true], ['épi ouest', false], ['épi est', true]]);
assert.equal(deflectors().length, 2);

// Chocs, puis dégagement : [ouvrage, départ, visée].
const RUNS = [
  ['digue ouest', [1955, 2600], [1935, 2690]], ['digue est', [2190, 2790], [2100, 2790]], ['ancien brise-lames', [2215, 2880], [2110, 2930]],
  ['môle est', [2240, 3090], [2140, 3090]], ['jetée centrale, bout', [2050, 2830], [2046, 2920]], ['épi ouest', [2045, 2690], [2032, 2780]],
  ['épi ouest, bout', [2090, 2736], [2010, 2738]], ['épi est', [2060, 2700], [2130, 2698]], ['angle du terre-plein ouest', [1830, 2850], [1740, 2830]],
  ['racine de la digue est', [2080, 2830], [2115, 2880]],
];
for (const cls of BOATS) {
  let hits = 0;
  let full = 0; // à pleine mer, où le fond n'arrête personne avant l'ouvrage
  let slow = 0;
  for (const tide of TIDES) for (const [name, a, b] of RUNS) {
    const h = Math.atan2(b[0] - a[0], a[1] - b[1]);
    const from = h + 1.75;
    const paddle = CLASSES[cls].paddle;
    const back = h + Math.PI;
    const ways = [back, from + Math.PI / 2, from - Math.PI / 2, from + 2.2, from - 2.2].filter((w) => paddle || Math.cos(w - from) < 0.6).sort((p, q) => Math.cos(q - back) - Math.cos(p - back));
    let since = null; // début du dégagement
    const run = sail(cls, tide, a, h, from, 14, ({ race }) => (since === null ? h : ways[Math.min(ways.length - 1, Math.floor((race.time - since) / 15))]));
    if (run.course.shore.depth(run.s.x, run.s.z) < CLASSES[cls].draft + 0.3) continue; // à sec : pas de départ possible
    let touched = null;
    let at;
    while (run.race.time < 160) {
      run.step();
      if (touched === null && run.hits) { touched = run.race.time; hits++; }
      if (touched === null && run.race.time > 60) break;
      if (touched !== null && since === null && run.race.time > touched + 6) { since = run.race.time; at = { x: run.s.x, z: run.s.z }; }
      if (since !== null && Math.hypot(run.s.x - at.x, run.s.z - at.z) > 15) break;
    }
    const what = `${cls}, ${name}, marée ${tide}`;
    assert.equal(run.inside, 0, `${what} : la coque entre dans l'ouvrage`);
    if (tide > 2 && touched !== null) full++;
    if (touched !== null) { assert.ok(run.race.time < 160, `${what} : bateau coincé`); slow = Math.max(slow, run.race.time - since); }
  }
  assert.ok(full >= RUNS.length - 2, `${cls} : ${full} ouvrages touchés à pleine mer`); // le vent peut faire manquer un bout étroit
  console.log(cls.padEnd(9), `${hits} chocs, dégagement en ${Math.round(slow)} s au plus`);
}

// La passe : entrée et sortie, par quatre vents.
const PASS = [[2085, 2610], [2074, 2716], [2050, 2775]].map(([x, z]) => ({ x: x - CX, z: z - CZ }));
for (const cls of BOATS) for (const tide of [-3.15, 2.74]) for (const from of [0, 90, 180, 270]) for (const out of [false, true]) {
  const way = out ? [...PASS].reverse() : PASS;
  const nav = {};
  let i = 0;
  const w = (from * Math.PI) / 180;
  const run = sail(cls, tide, out ? [2010, 2810] : [2140, 2540], w + 1.4, w, 12, ({ s }) => {
    const g = way[Math.min(i, 2)];
    if (Math.hypot(g.x - s.x, g.z - s.z) < 14) i++;
    return CLASSES[cls].paddle ? Math.atan2(g.x - s.x, s.z - g.z) : headingTowards(s, g, nav, { closeAngle: 0.8 });
  });
  while (i < 3 && run.race.time < 400) run.step();
  assert.ok(i >= 3 && !run.inside, `${cls} ${out ? 'sort' : 'entre'} par vent ${from}, marée ${tide}`);
}
console.log('passe ouverte dans les deux sens');
