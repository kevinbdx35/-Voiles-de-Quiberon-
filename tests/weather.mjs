// Météo réelle : lecture des réponses, bornes de jeu, hors-ligne, vent qui tourne. Sans réseau.
import assert from 'node:assert/strict';
import { LiveWeather, readWeather, weatherDetail, weatherToast, windFromText } from '../src/weather.js';
import { Wind } from '../src/wind.js';
import { KNOT } from '../src/config.js';

const reply = (knots, dir, gust, cloud = 50, code = 2) => ({ current: { time: '2026-12-25T22:30', temperature_2m: 12.2, wind_speed_10m: knots, wind_direction_10m: dir, wind_gusts_10m: gust, cloud_cover: cloud, weather_code: code } });
const sea = (h) => ({ current: { wave_height: h } });

const usual = readWeather(reply(12, 217, 17, 100, 3), sea(1.64));
assert.equal(usual.time, '22:30');
assert.ok(usual.knots === 12 && usual.gust === 17 && usual.sky === 'couvert' && usual.gray > 0.7);
assert.equal(weatherToast(usual), 'Météo de 22:30 : 12 nd de sud-ouest, rafales 17.');
assert.match(weatherDetail(usual), /vagues 1,6 m au large/);

const storm = readWeather(reply(45, 270, 70, 100, 95), sea(6));
assert.ok(storm.knots === 45 && storm.gust === 70 && storm.chop <= 1.6, 'la tempête est jouée telle quelle, sans plafond');
assert.equal(weatherToast(storm), "Météo de 22:30 : 45 nd d'ouest, rafales 70, orage.");
const calm = readWeather(reply(0, 0, 0, 0, 0), null);
assert.ok(calm.knots === 0 && calm.waves === null && calm.gray === 0, 'le calme plat aussi');
// Relevé du 1er janvier 2027 à 14 h 45 : 29,3 nd, rafales 57,1 nd. Le jeu en tirait 15 nd.
const blow = readWeather(reply(29.3, 295, 57.1, 55, 2), null);
assert.ok(blow.knots === 29.3 && blow.squall === 1);
// Pointe jouée = vent moyen x grain x (1,1 + 0,249 x irrégularité) : elle suit la rafale annoncée, sans la dépasser.
const peak = (w) => w.knots * w.squall * (1.1 + 0.249 * w.puff);
assert.ok(Math.abs(peak(blow) - 57.1) < 0.1 && Math.abs(peak(usual) - 17) < 0.1 && Math.abs(peak(storm) - 70) < 0.1);
assert.ok(peak(readWeather(reply(4, 0, 30), null)) < 4 * 2.11, 'risées bornées par le modèle');
for (const w of [usual, storm, calm, blow]) for (const k of ['dir', 'knots', 'gust', 'puff', 'squall', 'chop', 'gray', 'cloud']) assert.ok(Number.isFinite(w[k]), k);
// Le vent lu arrive tel quel à la simulation, en m/s (1 nd = 1,852 km/h = 0,5144 m/s).
const real = new Wind(blow.dir, blow.knots, blow.puff);
assert.ok(Math.abs(real.baseSpeed - 29.3 * 1.852 / 3.6) < 0.01);
assert.ok(readWeather(reply(12, 98, 15), sea(1)).chop > readWeather(reply(12, 278, 15), sea(1)).chop, 'eau plus plate par vent de terre');
for (const bad of [null, {}, { current: {} }, reply(NaN, 10, 10)]) assert.throws(() => readWeather(bad));
assert.deepEqual([0, 359, 90, 225, -45].map(windFromText), ['de nord', 'de nord', "d'est", 'de sud-ouest', 'de nord-ouest']);

let calls = 0;
globalThis.fetch = async (url) => { calls++; if (url.includes('marine')) throw new Error('panne'); return { ok: true, json: async () => reply(9, 100, 12) }; };
const live = new LiveWeather();
const [a, b] = await Promise.all([live.load(), live.load()]);
assert.ok(a === b && a.knots === 9 && a.waves === null && calls === 2, 'une seule lecture, même sans les vagues');
await live.load();
assert.equal(calls, 2, 'pas de nouvelle requête avant dix minutes');
globalThis.fetch = async () => { throw new Error('hors ligne'); };
assert.equal(await new LiveWeather().load(), null);
// Panne après une lecture réussie : le dernier sens du vent valide est gardé, et la panne est signalée.
live.stamp = 0;
assert.ok((await live.load()) === a && live.down && live.data.dir === 100, 'dernières données gardées');
assert.match(weatherDetail(a), /^Données de 22:30, source Open-Meteo\. Vent moyen 9 nd d'est \(100°\), rafales 12 nd\./);
globalThis.fetch = async () => ({ ok: false, status: 429 });
assert.equal(await new LiveWeather().load(), null);

const wind = new Wind(350, 8, 1);
wind.shift(20, 15, 0.7);
for (let i = 0, last = wind.baseDir; i < 60 * 180; i++) {
  wind.update(1 / 60);
  assert.ok(Math.abs(wind.baseDir - last) < 0.001, 'le vent tourne sans à-coup');
  last = wind.baseDir;
}
assert.ok(Math.abs(Math.sin(wind.baseDir - (20 * Math.PI) / 180)) < 0.01 && Math.abs(wind.baseSpeed / KNOT - 15) < 0.1);
// Courant réel : lu en nœuds quelle que soit l'unité servie, absent s'il manque ; il emporte le bateau libre, pas le bateau amarré.
const drifting = (v, to, unit) => ({ current: { wave_height: 1, ocean_current_velocity: v, ocean_current_direction: to }, current_units: { ocean_current_velocity: unit } });
const set = readWeather(reply(12, 270, 16), drifting(1.1, 90, 'kn'));
assert.deepEqual(set.current, { knots: 1.1, to: 90 });
assert.ok(Math.abs(readWeather(reply(12, 270, 16), drifting(2.037, 90, 'km/h')).current.knots - 1.1) < 0.001);
assert.equal(readWeather(reply(12, 270, 16), drifting(1.1, 90, 'lieues')).current, null);
assert.equal(usual.current, null);
assert.match(weatherToast(set), /Courant 1,1 nd portant à l'est\.$/);
{
  const { Simulation } = await import('../src/simulation.js');
  const { createBoatState } = await import('../src/physics.js');
  const { SPEED_SCALE } = await import('../src/config.js');
  const sail = (current, held) => {
    const s = createBoatState({ cls: 'optimist', heading: 0, held });
    const race = { racers: [{ state: s, aground: false }], update() {} };
    const sim = new Simulation({ wind: new Wind(270, 0, 0), race, pilots: [], current });
    for (let i = 0; i < 600; i++) sim.update(1 / 60);
    return s;
  };
  const east = (s, out) => { out.x = 1.1 * KNOT; out.z = 0; return out; };
  const [still, carried, moored] = [sail(null, false), sail(east, false), sail(east, true)];
  assert.ok(Math.abs(carried.x - still.x - 1.1 * KNOT * SPEED_SCALE * 10) < 0.01 && Math.abs(carried.z - still.z) < 0.01, 'dérive de 10 s de courant');
  assert.equal(moored.x, sail(null, true).x, 'amarré : pas de dérive');
}
// Mer de coup de vent : rien ne change jusqu'à 20 nd, la houle grossit au-delà.
const { Waves } = await import('../src/waves.js');
const swell = (knots) => { const w = new Wind(270, knots, 1); const s = new Waves(); s.configure(w.baseDir, w.strength, 1, w.gale); return { gale: w.gale, amp: s.k[0].a }; };
assert.ok(swell(8).gale === 0 && swell(16.5).gale === 0 && swell(20).gale === 0);
const flat = new Waves(); flat.configure(new Wind(270, 20, 1).baseDir, 1, 1);
assert.equal(swell(20).amp, flat.k[0].a, 'houle inchangée à 20 nd');
assert.ok(swell(29.3).amp > swell(20).amp * 1.15 && swell(45).amp > swell(29.3).amp && swell(60).amp === swell(45).amp);
console.log('Météo réelle : ok');

// Pluie, grains et brume.
import { Showers } from '../src/showers.js';
const wet = (code, mm, extra = {}) => { const r = reply(12, 230, 20, 95, code); Object.assign(r.current, { interval: 900, precipitation: mm, visibility: 9000 }, extra); return readWeather(r, null); };
assert.ok(wet(3, 0).rain === 0 && !wet(3, 0).showers);
const steady = wet(63, 1);
assert.ok(steady.rain === 4 && !steady.showers && steady.sky === 'pluie');
assert.match(weatherDetail(steady), /Pluie \(4 mm\/h\)/);
assert.equal(weatherToast(steady), 'Météo de 22:30 : 12 nd de sud-ouest, rafales 20, pluie.');
assert.equal(wet(73, 1).rain, 0, 'pas de pluie sous la neige');
assert.match(weatherDetail(wet(45, 0, { visibility: 420 })), /visibilité 400 m/);
assert.equal(readWeather(reply(12, 230, 20, 95, 45), null).visibility, 700);

const run = (w, minutes) => {
  const s = new Showers(() => 0.5);
  s.set(w);
  const seen = { coming: 0, over: 0, max: 0, min: 1, blow: 1, jump: 0 };
  for (let i = 0, last = s.level; i < minutes * 3600; i++) {
    const news = s.update(1 / 60);
    if (news) seen[news]++;
    seen.max = Math.max(seen.max, s.level);
    seen.min = Math.min(seen.min, s.level);
    seen.blow = Math.max(seen.blow, s.blow);
    seen.jump = Math.max(seen.jump, Math.abs(s.level - last));
    last = s.level;
  }
  return seen;
};
const dry = run(wet(3, 0), 5);
assert.ok(dry.max === 0 && dry.blow === 1 && dry.coming === 0);
const rain = run(steady, 5);
assert.ok(rain.min > 0.6 && rain.blow === 1 && rain.coming === 0, 'pluie continue, sans coup de vent');
const squalls = run(wet(81, 1), 12);
assert.ok(squalls.coming >= 3 && squalls.over >= 3 && squalls.min === 0 && squalls.max > 0.6 && squalls.blow > 1.2 && squalls.jump < 0.02);
const gale = readWeather(reply(45, 270, 70, 100, 95), null);
const galeBlow = run(gale, 8).blow;
assert.ok(galeBlow > 1.2 && gale.knots * galeBlow * (1.1 + 0.249 * gale.puff) < 70.5, 'un grain ne dépasse pas la rafale annoncée');
console.log('Pluie, grains et brume : ok');
