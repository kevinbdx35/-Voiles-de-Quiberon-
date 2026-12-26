// Météo réelle : lecture des réponses, bornes de jeu, hors-ligne, vent qui tourne. Sans réseau.
import assert from 'node:assert/strict';
import { LiveWeather, readWeather, weatherDetail, weatherToast, windFromText } from '../src/weather.js';
import { Wind } from '../src/wind.js';
import { KNOT } from '../src/config.js';

const reply = (knots, dir, gust, cloud = 50, code = 2) => ({ current: { time: '2026-12-25T22:30', temperature_2m: 12.2, wind_speed_10m: knots, wind_direction_10m: dir, wind_gusts_10m: gust, cloud_cover: cloud, weather_code: code } });
const sea = (h) => ({ current: { wave_height: h } });

const usual = readWeather(reply(12, 217, 17, 100, 3), sea(1.64));
assert.equal(usual.time, '22:30');
assert.ok(!usual.limited && usual.played === 12 && usual.sky === 'couvert' && usual.gray > 0.7);
assert.equal(weatherToast(usual), 'Météo de 22:30 : 12 nd de sud-ouest, rafales 17.');
assert.match(weatherDetail(usual), /vagues 1,6 m au large/);

const storm = readWeather(reply(45, 270, 70, 100, 95), sea(6));
assert.ok(storm.limited && storm.played * (1.1 + 0.24 * storm.puff) <= 24.01 && storm.chop <= 1.6);
const calm = readWeather(reply(0, 0, 0, 0, 0), null);
assert.ok(calm.limited && calm.played === 4 && calm.waves === null && calm.gray === 0);
for (const w of [usual, storm, calm]) for (const k of ['dir', 'played', 'puff', 'chop', 'gray', 'cloud']) assert.ok(Number.isFinite(w[k]), k);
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
assert.ok(run(gale, 8).blow < 1.02, 'un grain ne dépasse pas la limite des dériveurs');
console.log('Pluie, grains et brume : ok');
