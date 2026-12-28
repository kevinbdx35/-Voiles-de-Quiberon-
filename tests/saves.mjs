// Anciennes sauvegardes : le menu a changé, les profils existants doivent se relire sans rien perdre.
import assert from 'node:assert/strict';
import { EVENTS, eventOf } from '../src/config.js';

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

console.log('Les anciennes sauvegardes se relisent : « Régater » propose « Course », rien n\'est perdu.');
