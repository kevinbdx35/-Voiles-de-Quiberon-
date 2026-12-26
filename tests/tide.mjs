// Marée réelle : lecture, heures de pleine et basse mer, départ et échouage à tout niveau. Sans réseau.
import assert from 'node:assert/strict';
import { CHART_ZERO, readTide, tideDetail, tideShort } from '../src/tide.js';
import { freeWaters, FreeSail } from '../src/free.js';
import { elevation } from '../src/places/kerbourgnec.js';
import { COURSES } from '../src/config.js';

const HOUR = 3600e3;
const M2 = 12.42 * HOUR;
const start = Date.UTC(2026, 11, 18, 23); // minuit à Paris
const top = start + 8 * 24 * HOUR; // une pleine mer
const local = (t) => new Date(t + HOUR).toISOString().slice(0, 16);
const reply = (served, amp = 2.4, bias = -0.3) => ({
  utc_offset_seconds: 3600,
  current: { time: local(served), wave_height: 1 },
  hourly: {
    time: Array.from({ length: 336 }, (_, i) => local(start + i * HOUR)),
    sea_level_height_msl: Array.from({ length: 336 }, (_, i) => bias + amp * Math.cos(((start + i * HOUR - top) / M2) * 2 * Math.PI)),
  },
});

const tide = readTide(reply(top), top);
assert.ok(Math.abs(tide.at(top) - 2.4) < 0.08, 'pleine mer, biais du modèle retiré');
assert.ok(Math.abs(tide.at(top + M2 / 2) + 2.4) < 0.08);
for (let t = top, last = tide.at(top); t < top + 24 * HOUR; t += 60e3) {
  assert.ok(Math.abs(tide.at(t) - last) < 0.03, 'niveau continu');
  last = tide.at(t);
}
const minutes = (c) => Number(c.slice(0, 2)) * 60 + Number(c.slice(3));
const ebb = tide.next(top + HOUR);
assert.ok(!ebb.rising && Math.abs(minutes(ebb.clock) - minutes(local(top + M2 / 2).slice(11))) <= 15);
const flood = tide.next(top - 2 * HOUR);
assert.ok(flood.rising && Math.abs(flood.height - 5.53) < 0.1 && tideShort(flood).startsWith('Monte, pleine mer'));
assert.match(tideDetail(ebb), /^Marée descendante, basse mer vers \d\d:\d\d \(0,\d m\)\.$/);
// Horloge du joueur déréglée de trois jours : l'heure du service fait foi.
assert.ok(Math.abs(readTide(reply(top), top + 72 * HOUR).at(top + 72 * HOUR) - 2.4) < 0.08);
for (const bad of [null, {}, { hourly: {} }, { hourly: { time: ['x'], sea_level_height_msl: [1] } }]) assert.equal(readTide(bad), null);
const hole = reply(top);
hole.hourly.sea_level_height_msl[5] = null;
assert.equal(readTide(hole), null);

const homes = [];
for (const id of ['kerbourgnec', 'baie']) for (const level of [-3.15, -1.5, 0, 1.5, 2.74]) {
  const course = freeWaters(COURSES[id]);
  const { shore } = course;
  const s = { x: course.start.center.x, z: course.start.center.z, u: 1, v: 0, cls: 'optimist' };
  const mid = shore.depth(s.x, s.z);
  shore.tide = level;
  assert.ok(Math.abs(shore.depth(s.x, s.z) - mid - level) < 1e-9);
  const x = shore.offshore(s.x, s.z, 1.5);
  assert.ok(shore.depth(x, s.z) >= 1.5 && x - s.x < 480 && (level < 0 || x === s.x), `départ ${id} ${level}`);
  const race = new FreeSail(course, [{ state: s }], () => {});
  race.setTide();
  assert.ok(Number.isFinite(race.home.x));
  if (id === 'kerbourgnec') homes.push(race.home.x);
  s.x = x;
  race.beach(race.racers[0], 1 / 60);
  assert.ok(!race.racers[0].aground, 'le départ ne touche pas le fond');
  // Échoué, le bateau glisse vers l'eau profonde.
  s.x = race.home.x - 10;
  for (let i = 0; i < 60 * 60; i++) race.beach(race.racers[0], 1 / 60);
  assert.ok(shore.depth(s.x, s.z) > 0.5, `remis à flot ${id} ${level}`);
}
assert.ok(homes[0] > homes[1] && homes[1] > homes[3] && homes[3] >= homes[4], "le bord de l'eau avance et recule");
// Relevé Shom-IGN : devant l'école, l'estran s'arrête où il doit à basse mer de vive-eau moyenne (0,75 m) et de morte-eau (2,00 m).
const edge = (level) => { let x = 40; while (elevation(x, 0) > level) x += 1; return x; };
assert.ok(edge(0) > 60 && edge(0) < 80, `bord à mi-marée ${edge(0)}`);
assert.ok(edge(2 - CHART_ZERO) < 100, `morte-eau ${edge(2 - CHART_ZERO)}`);
assert.ok(edge(0.75 - CHART_ZERO) > 150 && edge(0.75 - CHART_ZERO) < 200, `vive-eau ${edge(0.75 - CHART_ZERO)}`);
console.log('Marée réelle : ok');
