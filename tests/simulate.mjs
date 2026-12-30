// Test sans navigateur : fait courir les 5 IA sur chaque parcours et chaque force de
// vent, puis vérifie la validation des bouées sur des trajectoires connues.
// Usage : node tests/simulate.mjs [graines=3] [parcours,…] ; les courses sont réparties sur plusieurs threads.
import assert from 'node:assert/strict';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { COURSES, WIND_LEVELS } from '../src/config.js';
import { Wind } from '../src/wind.js';
import { createBoatState, startRighting } from '../src/physics.js';
import { realCourse } from '../src/conditions.js';
import { Race, buildCourse, createRacer, startGrid } from '../src/race.js';
import { Opponent } from '../src/ai/opponent.js';
import { PROFILES } from '../src/ai/strategy.js';
import { FreeSail, freeWaters } from '../src/free.js';
import { headingTowards, steerTo } from '../src/ai/navigation.js';
import { Simulation } from '../src/simulation.js';
import { makeRng, formatTime } from '../src/util.js';

/** @param real {dir, level} : vrai vent et vraie marée, ou null pour les conditions habituelles */
/** @param cls série de toute la flotte, sauf si le parcours impose la sienne */
export function runRace(courseId, knots, seed, fps = 60, spy = null, real = null, cls = 'optimist') {
  const course = buildCourse(real ? realCourse(COURSES[courseId], real) : COURSES[courseId]);
  if (course.shore && real) course.shore.tide = real.level;
  const wind = new Wind(course.def.windFrom, knots, course.def.puff);
  wind.time = seed * 17;
  const rng = makeRng(seed);
  const grid = startGrid(course, 6, rng);
  const stats = { collisions: 0, buoyHits: 0, missed: 0, capsize: 0, tack: 0, gybe: 0 };
  // La sixième place est tenue par un second "rapide" pour obtenir une flotte complète.
  const profiles = [...PROFILES, { ...PROFILES[2], name: 'Joueur' }];
  const racers = profiles.map((p, i) => createRacer(createBoatState({ cls: course.def.cls ?? cls, ...grid[i], power: p.power * 0.95, held: true }), { name: p.name }));
  const race = new Race(course, racers, (t) => {
    if (t === 'collision') stats.collisions++;
    if (t === 'buoyHit') stats.buoyHits++;
    if (t === 'missed') stats.missed++;
    if (t === 'aground') stats.aground = (stats.aground || 0) + 1;
  });
  const pilots = racers.map((r, i) => new Opponent(r, profiles[i], race, rng));
  const sim = new Simulation({ wind, race, pilots, onManeuver: (t) => stats[t]++ });
  for (let i = 0; i < fps; i++) sim.update(1 / fps);
  race.start();
  while (!race.done) { sim.update(1 / fps); spy?.(race, pilots); }
  return { race, stats };
}

function report({ id, level, seed, free, real, cls }) {
  if (free) return { dnf: 0, text: checkFreeSail(id, free) };
  const { race, stats } = runRace(id, WIND_LEVELS[level].knots, seed, seed === 2 || real ? 30 : 60, null, real, cls);
  const line = race.order.map((r) => `${r.name} ${r.dnf ? 'DNF@' + r.step : formatTime(r.finishTime + r.penalty)}${r.penalty ? `(+${r.penalty})` : ''}`);
  const dnf = race.racers.filter((r) => r.dnf).length;
  return { dnf, text: `${dnf ? 'ECHEC' : 'ok   '} ${id}/${level}#${seed}${cls ? ` en ${cls}` : ''}${real ? ` vent ${real.dir}°, mer ${real.level} m` : ''}  ${line.join('  ')}  ${JSON.stringify(stats)}` };
}

if (process.env.SPY) {
  // importé par un script de diagnostic
} else if (!isMainThread) {
  parentPort.on('message', (job) => parentPort.postMessage(report(job)));
} else {
  checkRoundings();
  const seeds = Number(process.argv[2] || 3);
  // Les parcours libres sont les plus longs : ils partent en premier.
  const jobs = [['kerbourgnec', 'optimist'], ['triangle', 'optimist'], ['kerbourgnec', 'fusion']].map(([id, free]) => ({ id, free }));
  for (const id of process.argv[3]?.split(',') ?? ['offshore', 'baie', 'triangle', 'kerbourgnec', 'sprint', 'banane']) for (const level of Object.keys(WIND_LEVELS)) for (let seed = 1; seed <= seeds; seed++) jobs.push({ id, level, seed });
  // Les régates sans série imposée se courent aussi en Fusion, à deux ou en solo.
  if (!process.argv[3]) for (const [id, level, cls] of [['kerbourgnec', 'medium', 'fusion'], ['baie', 'strong', 'fusion'], ['offshore', 'light', 'fusion'], ['sprint', 'medium', 'fusion1'], ['triangle', 'strong', 'fusion1']]) jobs.push({ id, level, seed: 1, cls });
  // Vrai vent, vraie marée : toutes les directions doivent rester courables, à basse mer aussi.
  if (!process.argv[3]) [[10, -3], [70, -1.5], [130, 2.5], [194, -2.5], [235, 0], [300, -3]].forEach(([dir, level], i) => jobs.push({ id: i % 2 ? 'baie' : 'kerbourgnec', level: 'medium', seed: 1, real: { dir, level } }));
  let failures = 0;
  const threads = Math.max(1, Math.min(3, availableParallelism() - 1));
  await Promise.all(Array.from({ length: threads }, () => new Promise((resolve, reject) => {
    const w = new Worker(new URL(import.meta.url));
    const next = () => (jobs.length ? w.postMessage(jobs.shift()) : w.terminate().then(resolve));
    w.on('message', (r) => { failures += r.dnf; console.log(r.text); next(); });
    w.on('error', reject);
    next();
  })));
  assert.equal(failures, 0, `${failures} abandon(s) IA`);
  console.log('Toutes les courses sont terminées par toutes les IA.');
}

// --- Validation des bouées ---
function track(courseId, path, stepIndex) {
  const course = buildCourse(COURSES[courseId]);
  const events = [];
  const r = createRacer(createBoatState(), { name: 't' });
  const race = new Race(course, [r], (t) => events.push(t));
  race.running = true;
  r.started = true;
  r.step = stepIndex;
  const pts = path(course.steps[stepIndex]);
  for (let i = 1; i < pts.length; i++) {
    r.state.x = pts[i].x;
    r.state.z = pts[i].z;
    race.track(r, pts[i - 1], 0.016);
  }
  return { r, events };
}
function around(sign, radius, turns = 1) { return (m) => {
  const base = Math.atan2(m.ray1.z, m.ray1.x);
  const pts = [];
  for (let a = -0.6; a < Math.PI * 1.6 * turns; a += 0.1) {
    const t = base + sign * a;
    pts.push({ x: m.p.x + Math.cos(t) * radius, z: m.p.z + Math.sin(t) * radius });
  }
  return pts;
}; }
// --- Navigation libre : 25 min vers des points au hasard, terre et large compris ---
function checkFreeSail(id, cls) {
    const course = freeWaters(COURSES[id]);
    const wind = new Wind(course.def.windFrom, 14, course.def.puff);
    const rng = makeRng(6);
    const racer = createRacer(createBoatState({ cls, ...startGrid(course, 1, rng)[0], held: true }), { name: 't' });
    const events = {};
    const race = new FreeSail(course, [racer], (t) => { events[t] = (events[t] || 0) + 1; });
    race.vessels = [{ x: 60, z: 0, heading: 0.5, length: 9 }];
    const s = racer.state;
    const nav = {};
    let goal = null;
    let until = 0;
    const sim = new Simulation({ wind, race, pilots: [{ update() {
      if (race.time >= until) {
        const a = rng() * Math.PI * 2;
        goal = { x: Math.cos(a) * race.radius * 1.2, z: Math.sin(a) * race.radius * 1.2 };
        until = race.time + 100;
      }
      s.rudderInput = steerTo(s, headingTowards(s, goal, nav, { closeAngle: 0.8 }));
      s.sheetTarget = s.optimal + Math.max(0, Math.abs(s.heel) - 0.3) * 1.8;
      // Comme un joueur : après un dessalage, il redresse et repart.
      if (s.capsized && s.capsizeTime > 1) startRighting(s);
    } }], onManeuver: (t) => { if (t === 'capsize') events.capsize = (events.capsize || 0) + 1; } });
    race.start();
    let far = 0;
    let shallow = Infinity;
    for (let i = 0; i < 25 * 60 * 30; i++) {
      sim.update(1 / 30);
      far = Math.max(far, Math.hypot(s.x, s.z));
      if (course.shore) shallow = Math.min(shallow, course.shore.depth(s.x, s.z));
    }
    assert.ok(far > 300 && far < race.radius + 25, `${id} : limite du plan d'eau (${far.toFixed(0)} m)`);
    assert.ok(shallow > 0, `${id} : bateau monté au sec (${shallow.toFixed(1)} m)`);
    assert.ok(!racer.dnf && !racer.finished && racer.penalty === 0 && !events.penalty, `${id} : course active`);
    assert.ok(race.time > 1400 && race.distance > 1500, `${id} : le bateau n'avance pas`);
    return `ok    Navigation libre ${id} (${cls}) : ok (${(race.distance / 1000).toFixed(1)} km, ${far.toFixed(0)} m au plus loin${course.shore ? `, ${shallow.toFixed(1)} m d'eau au minimum` : ''}) ${JSON.stringify(events)}`;
}
function checkRoundings() {
for (const id of Object.keys(COURSES)) {
  const course = buildCourse(COURSES[id]);
  course.steps.forEach((s, i) => {
    if (s.kind !== 'mark') return;
    const good = track(id, around(s.sense, 6), i);
    assert.equal(good.r.step, i + 1, `${id} ${s.name} : contournement correct refusé`);
    const bad = track(id, around(-s.sense, 6), i);
    assert.equal(bad.r.step, i, `${id} ${s.name} : contournement à l'envers accepté`);
    // Passage tout près, du mauvais côté : ne doit pas valider et doit avertir.
    const near = track(id, (m) => [-12, -6, -1, 1, 6, 12].map((k) => ({
      x: m.p.x + m.incoming.x * k - m.ray1.x * 1.5, z: m.p.z + m.incoming.z * k - m.ray1.z * 1.5,
    })), i);
    assert.equal(near.r.step, i, `${id} ${s.name} : passage du mauvais côté accepté`);
    assert.ok(near.events.includes('missed'), `${id} ${s.name} : avertissement absent`);
  });
}
// Porte sous le vent : franchie en descendant, puis une de ses marques contournée par l'extérieur.
const gate = (path) => track('banane', (g) => path.map(([w, d]) => ({ x: g.center.x + (g.b.x - g.a.x) / (2 * g.half) * w - g.dir.x * d, z: g.center.z + (g.b.z - g.a.z) / (2 * g.half) * w - g.dir.z * d })), 2);
// [écart depuis le milieu de la porte, hauteur au vent de la ligne]
assert.equal(gate([[0, 10], [0, -10], [30, -10], [30, 10]]).r.step, 3, 'banane Porte 3 : contournement de la marque refusé');
assert.equal(gate([[0, 10], [0, -10], [-30, -10], [-30, 10]]).r.step, 3, "banane Porte 3 : contournement de l'autre marque refusé");
assert.equal(gate([[0, -10], [0, 10], [30, 10], [30, -10]]).r.step, 2, 'banane Porte 3 : franchie en remontant');
assert.equal(gate([[30, 10], [30, -10], [0, -10], [0, 10]]).r.step, 2, 'banane Porte 3 : passage hors de la porte accepté');
const back = gate([[0, 10], [0, -10], [5, 10]]);
assert.ok(back.r.step === 2 && back.events.includes('missed'), 'banane Porte 3 : remontée entre les marques acceptée');
assert.equal(gate([[0, 10], [0, -10], [5, 10], [5, -10], [30, -10], [30, 10]]).r.step, 3, 'banane Porte 3 : reprise après une remontée refusée');
console.log('Validation des bouées : ok');
}
