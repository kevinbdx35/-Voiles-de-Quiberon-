// Pontons et pieux de Port-Haliguen : seuls les pontons qu'un bateau peut atteindre sont solides, et tous le sont ;
// leur emprise est celle du dessin, aucune coque n'y entre, aucune n'y reste prise,
// et les allées se parcourent. Sans DOM. `node tests/docks.mjs optimist j80` ne joue que ces bateaux ;
// COMPLET=1 joue chaque obstacle à chaque marée, au lieu d'une marée par bateau et par obstacle.
import assert from 'node:assert/strict';
import { MeshBasicMaterial } from 'three';
import { COURSES } from '../src/config.js';
import { FreeSail, freeWaters } from '../src/free.js';
import { Simulation } from '../src/simulation.js';
import { Wind } from '../src/wind.js';
import { CLASSES } from '../src/classes.js';
import { createRacer } from '../src/race.js';
import { addWorldVelocity, createBoatState, startRighting } from '../src/physics.js';
import { steerTo } from '../src/ai/navigation.js';
import { DECKS, Docks } from '../src/places/docks.js';
import { PILES, PORT_GRID } from '../src/places/haliguen.data.js';
import { covered } from '../src/places/haliguen.js';
import { elevation } from '../src/places/kerbourgnec.js';
import { Barrier } from '../src/places/mane.js';
import { PONTOONS } from '../src/places/pontoons.data.js';
import { DRAWN, FREEBOARD, PILE_RADIUS, Pontoons, REACHABLE, axis, legs, widthOf } from '../src/places/pontoons.js';
import { PassPilot } from './pilot.mjs';

const ALL = ['optimist', 'fusion', 'topaz', 'j80', 'birdyfish', 'paddle', 'kayak'];
const BOATS = process.argv.length > 2 ? process.argv.slice(2) : ALL;
const FULL = !!process.env.COMPLET;
const TIDES = [-3.15, 0, 2.74];
const RELEASE = 30; // dégagement (s)
const def = COURSES.kerbourgnec;
const [CX, CZ] = def.center;
const docks = new Docks([0, 0]);

// --- Eau qu'un bateau peut atteindre à la plus haute mer : de proche en proche depuis l'avant-port, sans franchir ni terre, ni barrière du Mané ---
const [GX, GZ, STEP, NX, NZ] = PORT_GRID;
const [W, H] = [(NX - 1) * STEP + 1, (NZ - 1) * STEP + 1];
const reached = new Uint8Array(W * H);
{
  const barrier = new Barrier([0, 0]);
  const open = (i, j) => elevation(GX + i, GZ + j) < TIDES[2] && !barrier.solid(GX + i, GZ + j);
  const todo = [[1950 - GX, 2985 - GZ]];
  assert.ok(open(...todo[0]));
  reached[todo[0][1] * W + todo[0][0]] = 1;
  while (todo.length) {
    const [i, j] = todo.pop();
    for (const [a, b] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) {
      if (a < 0 || b < 0 || a >= W || b >= H || reached[b * W + a] || !open(a, b)) continue;
      reached[b * W + a] = 1;
      todo.push([a, b]);
    }
  }
}
/** Vrai si un bateau peut venir à moins de `near` mètres de ce point. */
const reachable = (x, z, near = 1) => {
  const [i, j] = [Math.round(x - GX), Math.round(z - GZ)];
  assert.ok(i >= near && j >= near && i < W - near && j < H - near, `point hors du port : ${x}, ${z}`);
  for (let b = -near; b <= near; b++) for (let a = -near; a <= near; a++) if (reached[(j + b) * W + i + a]) return true;
  return false;
};
/** Points de l'emprise d'un ponton, tous les mètres : son axe et ses deux bords. */
const footprint = (p, path = axis(p)) => legs(path, widthOf(p)).flatMap(([x, z, u, v]) => {
  const n = Math.hypot(u - x, v - z);
  const [dx, dz, half] = [(u - x) / n, (v - z) / n, widthOf(p) / 2];
  return Array.from({ length: Math.ceil(n) + 1 }, (_, s) => Math.min(s, n)).flatMap((s) => [-half, 0, half].map((o) => [x + dx * s - dz * o, z + dz * s + dx * o]));
});

// --- Solide : exactement ce qu'un bateau peut atteindre ---
{
  assert.deepEqual([...new Set(DECKS.map((k) => k.id))], REACHABLE.map((p) => p.id), 'les contacts ne sont pas ceux des pontons accessibles');
  assert.ok(REACHABLE.every((p) => DRAWN.includes(p)), 'un ponton solide n\'est pas dessiné');
  // Tout ponton accessible est solide : aucun ponton dessiné qu'un bateau peut toucher n'est laissé sans contact.
  for (const p of REACHABLE) assert.ok(footprint(p).some(([x, z]) => reachable(x, z, 2)), `${p.id} : annoncé accessible, mais aucun bateau ne l'atteint`);
  // Tout ponton dessiné sans contact est entièrement derrière la barrière fermée du Mané.
  const closed = DRAWN.filter((p) => !REACHABLE.includes(p));
  for (const p of closed) for (const [x, z] of footprint(p)) assert.ok(!reachable(x, z, 2), `${p.id} est dessiné sans contact, mais un bateau l'atteint en ${x.toFixed(0)}, ${z.toFixed(0)}`);
  // Le contrôle distingue bien les deux cas, sur les tracés du recensement : quatre pontons derrière la barrière, un devant.
  const behind = (id) => footprint(PONTOONS.find((p) => p.id === id), PONTOONS.find((p) => p.id === id).path).every(([x, z]) => !reachable(x, z, 2));
  for (const id of ['mane-rim', 'mane-middle', 'old-middle', 'old-rim']) assert.ok(behind(id), `${id} devrait être hors d'atteinte`);
  assert.ok(!behind('mane-sill'), 'le ponton devant la digue est du côté ouvert');
  console.log(`pontons : ${DRAWN.length} dessinés, ${REACHABLE.length} accessibles et solides, ${closed.length} derrière la barrière`);
}

// --- L'emprise est celle du dessin, à toute marée ---
{
  const drawn = new Pontoons(new MeshBasicMaterial(), [0, 0], covered());
  // Le dessus du pont, repéré à flot ; ses hauteurs sont relues à chaque marée.
  const faces = drawn.meshes.flatMap((m) => {
    const { position: p, normal: n } = m.geometry.attributes;
    return Array.from({ length: p.count / 3 }, (_, i) => [p, i * 3]).filter(([, i]) => n.getY(i) > 0.9 && p.getY(i) > FREEBOARD - 1e-4);
  });
  const tops = () => faces.map(([p, i]) => [0, 1, 2].map((k) => [p.getX(i + k), p.getY(i + k), p.getZ(i + k)]));
  const area = (t) => Math.abs((t[1][0] - t[0][0]) * (t[2][2] - t[0][2]) - (t[2][0] - t[0][0]) * (t[1][2] - t[0][2])) / 2;
  for (const tide of TIDES) {
    drawn.setTide(tide);
    const list = tops();
    // Tout le pont dessiné arrête les coques, et rien de plus : même surface, tronçon par tronçon.
    // Un pont hors d'atteinte, derrière la barrière, est dessiné sans contact : il ne compte pas ici.
    const centre = (t) => [(t[0][0] + t[1][0] + t[2][0]) / 3, (t[0][2] + t[1][2] + t[2][2]) / 3];
    const open = list.filter((t) => docks.solid(...centre(t)) || reachable(...centre(t), 2));
    for (const t of open) assert.ok(docks.solid(...centre(t)), 'pont accessible dessiné sans contact');
    const size = DECKS.reduce((s, k) => s + k.length * k.half * 2, 0);
    assert.ok(Math.abs(open.reduce((s, t) => s + area(t), 0) - size) < size * 1e-3, `marée ${tide} : l'emprise n'est pas celle du dessin`);
    assert.ok(list.every((t) => t.every((p) => p[1] >= FREEBOARD - 1e-4)), 'un pont sous l\'eau');
    assert.ok(PILES.every(([x, z]) => docks.solid(x, z)));
  }
  drawn.piles.geometry.computeBoundingBox();
  assert.ok(drawn.piles.geometry.boundingBox.max.y > Math.max(...TIDES));
  // Le long d'un ponton, la distance est celle du bord, sans marge ajoutée.
  for (const k of DECKS) for (const side of [-1, 1]) {
    const [s, o] = [k.length / 2, side * (k.half + 0.3)];
    const [x, z] = [k.x + k.dx * s - k.dz * o, k.z + k.dz * s + k.dx * o];
    if (DECKS.some((q) => q !== k && Math.hypot(q.x - x, q.z - z) < 6) || docks.solid(x, z)) continue;
    assert.ok(docks.touch(x, z, 0.301) && docks.touch(x, z, 0.301).d < 0.3001);
  }
}

/** Une sortie ; positions dans le repère de l'école. `slip` : vitesse donnée au départ (m/s). */
function sail(cls, tide, [x, z], heading, from, knots, slip, control) {
  const course = freeWaters(def);
  course.shore.tide = tide;
  const wind = new Wind();
  wind.set((((from * 180) / Math.PI) % 360 + 360) % 360, knots, 0.5);
  const s = createBoatState({ cls, x: x - CX, z: z - CZ, heading, windDir: wind.dir });
  if (slip) addWorldVelocity(s, Math.sin(heading) * slip, -Math.cos(heading) * slip);
  const run = { s, hits: 0, inside: 0 };
  const race = (run.race = new FreeSail(course, [createRacer(s, { name: 'Vous', look: {} })], (t, e) => { if (t === 'berth' && e.dock) run.hits++; }));
  race.berthed = null; // ce fichier éprouve les pontons seuls : les bateaux amarrés, qui en cachent certains, sont éprouvés avec eux dans tests/berths.mjs
  const sim = new Simulation({ wind, race, pilots: [{ update: (dt) => (s.capsized && !run.pilot ? startRighting(s) : control(s, run, dt)) }] });
  race.start();
  const { circles, radius } = CLASSES[cls];
  run.step = () => {
    sim.update(1 / 30);
    // Aucun point de l'axe de la coque, d'un bout à l'autre, n'entre dans un ponton ; ni aucun pieu dans la coque.
    const end = circles.at(-1) + radius - 0.25;
    for (let k = -6; k <= 6; k++) {
      const [px, pz] = [s.x + CX + (Math.sin(s.heading) * end * k) / 6, s.z + CZ - (Math.cos(s.heading) * end * k) / 6];
      if (docks.solid(px, pz)) run.inside++;
    }
  };
  return run;
}
const steer = (h) => (s) => { s.rudderInput = steerTo(s, h, 2.2); s.sheetTarget = s.optimal; };
const depth = (tide, x, z) => { const c = freeWaters(def); c.shore.tide = tide; return c.shore.depth(x - CX, z - CZ); };
const free = (x, z, r) => !docks.touch(x, z, r) && !shore.harbour.touch(x - CX, z - CZ, r, 0);
const shore = new FreeSail(freeWaters(def), [createRacer(createBoatState({ cls: 'optimist', x: 0, z: 0, heading: 0, windDir: 0 }), { name: '', look: {} })], () => {});

// --- Chocs lancés sur chaque ponton, chaque barre et chaque pieu ---
const targets = [
  ...REACHABLE.flatMap((p) => {
    const k = DECKS.filter((q) => q.id === p.id).sort((a, b) => b.length - a.length)[0];
    return [0.35, 0.65].map((f, i) => ({ name: p.id, x: k.x + k.dx * k.length * f, z: k.z + k.dz * k.length * f, way: Math.atan2(k.dx, -k.dz) + (i ? -1 : 1) * Math.PI / 2, gap: k.half }));
  }),
  ...PILES.map(([x, z, , id]) => {
    // Côté eau du pieu : dans le sens opposé à son ponton.
    const p = [0, 0.8, 1.6, 2.4, 3.2, 4, 4.8, 5.6].map((a) => ({ a, d: docks.touch(x + Math.sin(a) * 6, z - Math.cos(a) * 6, 12)?.d ?? 12 })).sort((q, r) => r.d - q.d)[0];
    return { name: `pieu de ${id}`, x, z, way: p.a + Math.PI, gap: PILE_RADIUS };
  }),
];
const touchedAt = new Set();
for (const cls of BOATS) {
  const { length, draft } = CLASSES[cls];
  let hits = 0;
  let tried = 0;
  TIDES.forEach((tide, t) => targets.forEach(({ name, x, z, way, gap }, k) => {
    if (!FULL && (k + ALL.indexOf(cls)) % 3 !== t) return;
    const [ux, uz] = [Math.sin(way), -Math.cos(way)];
    const far = gap + length / 2 + 2;
    const at = [x - ux * far, z - uz * far];
    if (depth(tide, ...at) < draft + 0.3 || !free(...at, length / 2 + 0.3)) return;
    tried++;
    // Vite et de biais une fois sur deux : c'est là qu'une coque passerait.
    const skew = ((k + t) % 3 - 1) * 0.5;
    const run = sail(cls, tide, at, way + skew, way + 1.75, 14, 3 + ((k + t) % 2) * 3, steer(way + skew));
    for (let i = 0; i < 8 * 30; i++) run.step();
    assert.equal(run.inside, 0, `${cls}, ${name}, marée ${tide} : la coque entre dans le ponton`);
    if (run.hits) { hits++; touchedAt.add(name); }
  }));
  assert.ok(hits > tried * 0.8, `${cls} : ${hits} chocs sur ${tried}`);
  console.log(cls.padEnd(9), `${hits} chocs sur ${tried} lancers, aucune traversée`);
}
// Ce pieu est entre son ponton et la jetée : aucun bateau n'a la place d'y prendre de l'élan.
if (BOATS.length === ALL.length) assert.deepEqual([...new Set(targets.map((t) => t.name))].filter((name) => !touchedAt.has(name)), ['pieu de porigo-mole-east']);

// --- Pris contre un ponton ou dans un angle : [endroit, départ, cap qui y pousse] ---
const PINS = [
  ['angle aigu de H et I', [1815, 2878], 3.6], ['coude de K et L', [1897, 2934], 4.4], ['coin de L', [1908, 2962], 3.9], ['coin de E', [1874, 2674], 0.8],
  ['barre de F', [1893, 2688], 0.9], ['barre de H', [1957, 2754], 0.8], ['entre les barres de J', [1970, 2863], 3.1], ['barre de I', [1984, 2811], 2.0],
  ['liaison A-B', [2048, 3060], 3.7], ['liaison B-C', [2098, 3092], 2.8], ['barre de A', [2071, 2930], 0.4], ['barre de B', [2102, 2976], 0.5],
  ['pieu de B', [2087, 3026], 1.6], ['ponton de la digue ouest', [1905, 2668], 0.9], ['ponton de la Baie', [2125, 2932], 0.9], ['ponton pêche', [2148, 3085], 1.9],
  ['môle central est', [2036, 2960], 4.9], ['accès du quai', [1752, 2838], 3.9],
];
for (const cls of BOATS) {
  const { draft, paddle } = CLASSES[cls];
  let slow = [0, ''];
  let count = 0;
  for (const tide of TIDES) for (const [name, spot, h] of PINS) {
    // Les longues coques partent d'un peu plus loin, pour ne pas commencer dans l'ouvrage.
    const back0 = Math.max(0, CLASSES[cls].length / 2 - 1.5);
    const at = [spot[0] - Math.sin(h) * back0, spot[1] + Math.cos(h) * back0];
    if (docks.solid(...at) || depth(tide, ...at) < draft + 0.3) continue;
    const from = h + 1.75;
    const back = h + Math.PI;
    const ways = [back, from + Math.PI / 2, from - Math.PI / 2, from + 2.2, from - 2.2].filter((w) => paddle || Math.cos(w - from) < 0.6).sort((p, q) => Math.cos(q - back) - Math.cos(p - back));
    let since = null;
    const run = sail(cls, tide, at, h, from, 14, 0, (s, r) => steer(since === null ? h : ways[Math.min(ways.length - 1, Math.floor((r.race.time - since) / 10))])(s));
    // Dix secondes à pousser contre l'ouvrage, puis on demande à repartir.
    while (run.race.time < 22 && !(run.hits && run.race.time > 10)) run.step();
    if (!run.hits) continue; // poussé ailleurs par le vent
    count++;
    since = run.race.time;
    const p = { x: run.s.x, z: run.s.z };
    while (run.race.time < since + RELEASE + 1 && Math.hypot(run.s.x - p.x, run.s.z - p.z) < CLASSES[cls].length + 3) run.step();
    const time = run.race.time - since;
    assert.equal(run.inside, 0, `${cls}, ${name}, marée ${tide} : la coque entre dans le ponton`);
    assert.ok(time <= RELEASE, `${cls}, ${name}, marée ${tide} : pris plus de ${RELEASE} s`);
    if (time > slow[0]) slow = [time, name];
  }
  assert.ok(count >= PINS.length, `${cls} : ${count} appuis seulement`);
  console.log(cls.padEnd(9), `${count} appuis, dégagement en ${Math.round(slow[0])} s au plus (${slow[1]})`);
}

// --- Loin des pontons, un heurt sur une digue, un épi ou un quai donne exactement le même mouvement qu'avant ---
for (const [name, a, b] of [['digue est', [2190, 2790], [2100, 2790]], ['épi ouest', [2045, 2690], [2032, 2780]], ['épi est', [2060, 2700], [2130, 2698]], ['digue ouest', [1955, 2600], [1935, 2690]]]) {
  const h = Math.atan2(b[0] - a[0], a[1] - b[1]);
  const [avec, sans] = [true, false].map((keep) => {
    const run = sail(BOATS[0], 2.74, a, h, h + 1.75, 14, 2, steer(h));
    let walls = 0;
    const { emit } = run.race;
    run.race.emit = (t, e) => { if (t === 'berth') walls++; emit(t, e); };
    if (!keep) run.race.docks = null;
    for (let i = 0; i < 40 * 30 && !(keep && run.hits); i++) run.step();
    return { x: run.s.x, z: run.s.z, heading: run.s.heading, walls, docks: run.hits, time: run.race.time };
  });
  assert.ok(avec.walls && !avec.docks, `${name} : ouvrage manqué`);
  assert.deepEqual(avec, sans, `${name} : le contact a changé`);
}
console.log('digues, épis et quais : mouvement identique avec et sans pontons');
