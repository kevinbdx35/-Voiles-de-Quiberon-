// Mur submersible et porte du Mané : la ligne est fermée d'un quai à l'autre, aucun bateau n'entre dans le bassin, à aucune marée,
// et celui qui la heurte s'en dégage. Le relief ne porte plus le mur. Sans DOM.
import assert from 'node:assert/strict';
import { COURSES } from '../src/config.js';
import { FreeSail, freeWaters } from '../src/free.js';
import { Simulation } from '../src/simulation.js';
import { Wind } from '../src/wind.js';
import { createRacer } from '../src/race.js';
import { createBoatState } from '../src/physics.js';
import { PORT, PORT_GRID, PORT_REPAIRED, PORT_WALLED } from '../src/places/haliguen.data.js';
import { Harbour } from '../src/places/harbour.js';
import { elevation, surveyed } from '../src/places/kerbourgnec.js';
import { BARRIER, ESTIMATED, GATE, JOINT, WALL } from '../src/places/mane.data.js';
import { Barrier, SPANS, maneParts } from '../src/places/mane.js';
import { PassPilot } from './pilot.mjs';

const BOATS = ['optimist', 'fusion', 'topaz', 'j80', 'birdyfish', 'paddle', 'kayak'];
const TIDES = [-3.15, 0, 2.74];
const RELEASE = 20; // dégagement (s)
const def = COURSES.kerbourgnec;
const [CX, CZ] = def.center;
const along = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
/** Distance signée à la ligne : positive du côté du bassin, au sud. */
const side = (x, z) => {
  let best = null;
  for (const k of SPANS) {
    const s = Math.max(0, Math.min(k.length, (x - k.x) * k.dx + (z - k.z) * k.dz));
    const [px, pz] = [k.x + k.dx * s, k.z + k.dz * s];
    const d = Math.hypot(x - px, z - pz);
    if (!best || d < best.d) best = { d, o: (z - k.z) * k.dx - (x - k.x) * k.dz };
  }
  return Math.sign(best.o) * best.d;
};

// --- Données : ce qui est mesuré, ce qui est estimé ---
assert.equal(WALL.trust, 'measured');
assert.equal(GATE.trust, 'estimated');
assert.equal(JOINT.trust, 'estimated');
assert.deepEqual(BARRIER.slice(1, 3), WALL.path, 'la barrière suit le mur mesuré');
assert.ok(Math.abs(Math.hypot(GATE.path[1][0] - GATE.path[0][0], GATE.path[1][1] - GATE.path[0][1]) - GATE.width) < 0.1, 'largeur de la porte');
for (const p of [...GATE.path, ...JOINT.path, ...WALL.path]) assert.ok(Math.abs(side(...p)) < 0.3, `le dessin sort de la barrière en ${p}`);

// --- La ligne est fermée d'un quai à l'autre, même à la plus haute mer ---
{
  const barrier = new Barrier([0, 0]);
  const harbour = new Harbour([0, 0]);
  harbour.cut(TIDES[2]);
  for (const end of [BARRIER[0], BARRIER.at(-1)]) assert.ok(harbour.solid(...end), `le bout ${end} n'est pas dans un quai à pleine mer`);
  for (let i = 1; i < BARRIER.length; i++) for (let t = 0; t <= 1; t += 0.002) {
    const [x, z] = along(BARRIER[i - 1], BARRIER[i], t);
    assert.ok(barrier.solid(x, z) || harbour.solid(x, z) || t === 0 || t === 1, `brèche en ${x.toFixed(1)}, ${z.toFixed(1)}`);
  }
  // Le dessin tient dans la barrière : mur, raccord et porte ne sont pas plus larges qu'elle.
  for (const [g, , { pos }] of maneParts()) {
    g.computeBoundingBox();
    const { min, max } = g.boundingBox;
    assert.ok(Math.abs(side(pos[0], pos[2])) < 0.3, 'une pièce est hors de la ligne');
    assert.ok(Math.min(max.z - min.z, max.x - min.x) <= ESTIMATED.thick + 1e-6, 'une pièce est plus épaisse que la barrière');
    assert.ok(pos[1] + (max.y - min.y) / 2 <= ESTIMATED.postTop + 1e-6);
  }
}

// --- Relief : le mur n'y est plus, et rien d'autre n'a bougé (tests/relief.mjs le vérifie point par point) ---
{
  const [x0, z0, step, nx] = PORT_GRID;
  assert.equal(PORT_WALLED.length, 19);
  const piles = new Set(PORT_REPAIRED.map(([k]) => k));
  for (const [k, was] of PORT_WALLED) {
    const [x, z] = [x0 + (k % nx) * step, z0 + Math.floor(k / nx) * step];
    assert.ok(!piles.has(k));
    assert.ok(PORT[k] < was && PORT[k] < -200, `le point ${x}, ${z} n'est pas creusé`);
    assert.ok(Math.abs(side(x, z)) < 9, `le point ${x}, ${z} est loin du mur`);
    assert.ok(!surveyed(x, z), `sonde sur le point interpolé ${x}, ${z}`);
  }
  for (let t = 0; t <= 1; t += 0.02) {
    const [x, z] = along(...WALL.path, t * 0.72); // plus à l'est, les mailles de 5 m s'appuient sur le musoir, à 3 m de là
    assert.ok(elevation(x, z) < -1.5, `le relief porte encore le mur en ${x.toFixed(0)}, ${z.toFixed(0)} : ${elevation(x, z).toFixed(2)} m`);
  }
}

// --- Aucun bateau n'entre, à aucune marée ; après un heurt, il se dégage ---
const START = [1950, 2985]; // dans l'avant-port
const AIMS = { porte: along(...GATE.path, 0.5), mur: along(...WALL.path, 0.45), musoir: along(...WALL.path, 0.9) };
const blind = (pilot) => Object.assign(pilot, { room: () => Infinity, away: () => null }); // il fonce sans regarder ni le fond, ni les ouvrages

function rush(cls, tide, aim, from, knots) {
  const course = freeWaters(def);
  course.shore.tide = tide;
  const wind = new Wind();
  wind.set(from, knots, 0.5);
  const s = createBoatState({ cls, x: START[0] - CX, z: START[1] - CZ, heading: 3.4, windDir: wind.dir });
  let hits = 0;
  let other = 0; // heurts annoncés autrement que comme ceux du mur
  const race = new FreeSail(course, [createRacer(s, { name: 'Vous', look: {} })], (t, e) => { if (t === 'berth') { hits++; if (!e.sill || e.dock) other++; } });
  // Au-delà du but, deux points au fond du bassin : s'il passait, il irait jusqu'au bout.
  const pilot = blind(new PassPilot(race, [aim, [aim[0] - 8, aim[1] + 22], [1870, 3045]], [0, 0, 6]));
  const back = blind(new PassPilot(race, [[1955, 2990], [1975, 2960]], [6, 6]));
  let deepest = -Infinity; // plus loin atteint du côté du bassin
  let struck = null;
  let freed = null;
  const sim = new Simulation({ wind, race, pilots: [{ update: (dt) => ((struck !== null && race.time > struck + 6 ? back : pilot).update(s, dt)) }] });
  race.start();
  while (race.time < 150 && freed === null) {
    sim.update(1 / 30);
    const d = side(s.x + CX, s.z + CZ);
    deepest = Math.max(deepest, d);
    // Seuls comptent les heurts contre la ligne : à basse mer, un quillard échoué loin d'elle peut toucher un autre ouvrage.
    if (hits && struck === null && d > -8) struck = race.time;
    if (struck === null) hits = other = 0;
    // Six secondes contre le mur, puis demi-tour : dégagé à 10 m de la ligne.
    if (struck !== null && race.time > struck + 6 && d < -10) freed = race.time - struck - 6;
  }
  return { deepest, struck, freed, other };
}

let runs = 0;
for (const cls of BOATS) {
  let struck = 0;
  let slowest = 0;
  TIDES.forEach((tide, k) => Object.entries(AIMS).forEach(([name, aim], a) => {
    const [from, knots] = [[270, 12], [0, 16.5], [315, 20]][(k + a) % 3];
    const r = rush(cls, tide, aim, from, knots);
    const what = `${cls} vers ${name}, marée ${tide}, vent ${from}° à ${knots} nd`;
    runs++;
    assert.ok(r.deepest < 0, `${what} : passé de ${r.deepest.toFixed(1)} m du côté du bassin`);
    if (r.struck === null) return;
    if (name === 'mur') assert.equal(r.other, 0, `${what} : heurt du mur annoncé comme celui d'un autre ouvrage`);
    struck++;
    assert.ok(r.freed !== null && r.freed < RELEASE, `${what} : pas dégagé en ${RELEASE} s`);
    slowest = Math.max(slowest, r.freed);
  }));
  assert.ok(struck > 0, `${cls} : aucun essai n'a touché la barrière`);
  console.log(cls.padEnd(9), `9 essais, aucun passage, ${struck} heurts, dégagement en ${Math.round(slowest)} s au plus`);
}
console.log(`mané : barrière fermée d'un quai à l'autre, ${PORT_WALLED.length} points du relief libérés du mur, ${runs} essais sans entrée dans le bassin`);
