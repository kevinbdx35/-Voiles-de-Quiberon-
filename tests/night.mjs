// Feux de nuit : rythmes, secteurs, portées. Sans DOM.
import assert from 'node:assert/strict';
import { lit, sailingLight, seen } from '../src/lights.js';
import { LIGHTS } from '../src/places/lights.data.js';
import { MARKS } from '../src/places/kerbourgnec.data.js';

const by = (name) => LIGHTS.find((l) => l.name.includes(name));
function flashes(light) {
  let n = 0;
  for (let t = 0, was = lit(light, -0.01); t < light.period - 0.005; t += 0.01) { const now = lit(light, t); if (now && !was) n++; was = now; }
  return n;
}
for (const l of LIGHTS) {
  assert.equal(flashes(l), l.character === 'Q+LFl' ? 7 : l.group, l.name);
  for (const t of [0.1, 1.3, 2.2]) assert.equal(lit(l, t), lit(l, t + l.period * 40), 'rythme régulier');
  // Les secteurs ne se chevauchent pas.
  for (let b = 0.25; b < 360; b += 0.5) assert.ok(l.sectors.filter(([a, c]) => (a < c ? b >= a && b < c : b >= a || b < c)).length <= 1, `${l.name} ${b}`);
}
// Depuis l'école : La Teignouse et le môle sud-est en rouge, le môle nord-ouest en vert ; les bouées du sud sont trop loin.
assert.equal(seen(by('La Teignouse'), 260, 0).color, 'red');
assert.equal(seen(by('sud-est'), 260, 0).color, 'red');
assert.equal(seen(by('nord-ouest'), 260, 0).color, 'green');
assert.equal(seen(by('Basse Nouvelle'), 260, 0), null);
assert.equal(seen(by('Basse Nouvelle'), 1302, 1126)?.color, 'red', 'visible depuis Pierres Noires');
// Secteur blanc de La Teignouse : relevée au 036.
const t = by('La Teignouse');
const a = (36 * Math.PI) / 180;
assert.equal(seen(t, t.x - Math.sin(a) * 5000, t.z + Math.cos(a) * 5000).color, 'white');
// Aucun feu inventé sur les balises proches.
for (const [x, z, , , name] of MARKS) assert.ok(LIGHTS.every((l) => Math.hypot(l.x - x, l.z - z) > 300), name);
assert.equal(sailingLight(0, 0.5), 'green');
assert.equal(sailingLight(0, -0.5), 'red');
assert.equal(sailingLight(6, 6 - 2 * Math.PI + 0.3), 'green');
assert.equal(sailingLight(1, 1 + Math.PI), 'white');
console.log('nuit ok');
