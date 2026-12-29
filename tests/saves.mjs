// Anciennes sauvegardes : le menu a changé, les profils existants doivent se relire sans rien perdre.
import assert from 'node:assert/strict';
import { COURSES, EVENTS, WATERS, eventOf, waterOf } from '../src/config.js';

let stored = null;
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => stored, setItem: (k, v) => { stored = v; } } });
const { Store } = await import('../src/store.js');

const profile = (mode) => ({
  version: 2,
  settings: { quality: 'high', difficulty: 'hard', guide: false, gusts: false, autoTrim: false, fullscreen: false, helm: 'arrows', volumes: { master: 0.3, ambient: 0.1, effects: 0.5 } },
  selection: { course: 'sprint', wind: 'strong', mode, time: 'day' },
  boat: { type: 'j80', hull: '#123456', number: '42' },
  best: { 'race:sprint:strong': 71.4, 'trial:baie:medium': 188.2, 'free:kerbourgnec:medium': 12, 'outing:orange:j80': 600 },
  log: [{ outing: 'orange', boat: 'j80', done: true, time: 600, distance: 2400, date: 1766000000000, wind: 12, capsizes: 0, touches: 1 }, { outing: 'reef', boat: 'optimist', done: false, time: 900, distance: 1500, date: 1765000000000, wind: 8 }],
});

// Avant, « Navigation libre » se choisissait dans l'écran des parcours : ce mode a pu être sauvegardé.
for (const mode of ['free', 'slalom', '', 'constructor', '__proto__', 'toString', null, 7, undefined]) {
  stored = JSON.stringify(profile(mode));
  const before = JSON.parse(stored);
  const store = new Store();
  assert.equal(eventOf(store.selection.mode), 'race', `« Régater » doit proposer « Course » pour le mode ${JSON.stringify(mode)}`);
  assert.ok(EVENTS[eventOf(store.selection.mode)], 'l\'épreuve proposée existe');
  // Rien d'autre ne bouge : records, carnet, bateau, réglages, parcours, vent et moment.
  assert.deepEqual(store.best, before.best);
  assert.deepEqual(store.log, before.log);
  assert.deepEqual(store.settings, before.settings);
  for (const k of ['type', 'hull', 'number']) assert.equal(store.boat[k], before.boat[k]);
  for (const k of ['course', 'wind', 'time']) assert.equal(store.selection[k], before.selection[k]);
  // Et la sauvegarde suivante les réécrit tels quels.
  store.save();
  const after = JSON.parse(stored);
  assert.deepEqual(after.best, before.best);
  assert.deepEqual(after.log, before.log);
  assert.deepEqual(after.settings, before.settings);
}

// Les trois épreuves, elles, sont gardées telles quelles.
for (const mode of Object.keys(EVENTS)) assert.equal(eventOf(mode), mode);
assert.deepEqual(Object.keys(EVENTS), ['race', 'trial', 'training']);

// Le plan d'eau de « Naviguer » a sa propre valeur : la baie pour un ancien profil ou une valeur inconnue.
const withWater = (selection) => {
  stored = JSON.stringify({ ...profile('race'), selection: { ...profile('race').selection, ...selection } });
  return new Store();
};
const unknown = ['offshore', 'kerbourgnec', '', 'constructor', '__proto__', null, 7, [], {}].map((water) => [{ water }, 'bay']);
for (const [selection, water] of [[{}, 'bay'], ...unknown, ...Object.keys(WATERS).map((id) => [{ water: id }, id])]) {
  const store = withWater(selection);
  const label = `plan d'eau sauvegardé : ${JSON.stringify(selection)}`;
  const before = profile('race');
  // Vrai à la lecture, et encore après une sauvegarde relue.
  store.save();
  for (const s of [store, new Store()]) {
    assert.equal(s.selection.water, water, label);
    for (const k of ['course', 'wind', 'mode', 'time']) assert.equal(s.selection[k], before.selection[k], label);
    for (const k of ['best', 'log', 'settings']) assert.deepEqual(s[k], before[k], label);
    for (const k of Object.keys(before.boat)) assert.equal(s.boat[k], before.boat[k], label);
  }
}
stored = null;
assert.equal(new Store().selection.water, 'bay', 'un nouveau joueur part de la baie');
for (const [id, w] of Object.entries(WATERS)) {
  assert.equal(waterOf(id), id);
  assert.ok(COURSES[w.course], `${w.name} s'appuie sur un lieu qui existe`);
  // Il se garde d'une session à l'autre, sans toucher au parcours, ni l'inverse.
  const store = withWater({ water: id });
  assert.equal(store.selection.water, id);
  assert.equal(store.selection.course, 'sprint');
  store.selection.course = 'baie';
  store.save();
  const again = new Store();
  assert.deepEqual([again.selection.water, again.selection.course], [id, 'baie']);
  assert.deepEqual(again.best, profile('race').best);
  assert.deepEqual(again.log, profile('race').log);
}

console.log('Les anciennes sauvegardes se relisent : « Régater » propose « Course », rien n\'est perdu.');
