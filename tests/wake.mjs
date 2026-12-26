// Sillages : une signature par bateau. Sans WebGL.
import assert from 'node:assert/strict';
import { WakeMap, WAKES } from '../src/wake.js';

const MODELS = { optimist: { half: 1 }, fusion: { half: 1.5 }, topaz: { half: 2, hullX: 0.96 }, j80: { half: 3.3 }, birdyfish: { half: 1.95, foilX: 1.45 } };
function run(id, speed, heel = 0, seconds = 20, flight = 0) {
  const model = { ...MODELS[id], wake: WAKES[id] };
  const map = new WakeMap(64);
  const trail = map.addTrail();
  const s = { x: 0, z: 0, u: speed, v: 0, heading: 0, heel, flight, windSide: 1 };
  for (let t = 0; t < seconds; t += 1 / 60) { s.z -= speed * 1.75 / 60; map.updateTrail(trail, s, 1 / 60, model); }
  const lanes = trail.lanes.filter((l) => l.mesh.visible).map((l) => {
    const rows = [];
    for (let i = 0; i < l.pos.count; i += 2) {
      const [a, b] = [l.pos.array[i * 3], l.pos.array[i * 3 + 3]];
      if (l.info.array[i * 3 + 2] > 0 && l.info.array[i * 3] < 1) rows.push({ mid: (a + b) / 2, width: b - a, z: l.pos.array[i * 3 + 2] - s.z, flat: l.style.array[i * 3 + 2], phase: l.wave.array[i * 3] });
    }
    assert.ok([...l.pos.array, ...l.wave.array].every(Number.isFinite));
    return rows;
  }).filter((r) => r.length);
  return { lanes, map, trail };
}
const reach = (r) => r.lanes[0].at(-1).z;

const opti = run('optimist', 2);
const j80 = run('j80', 2.7);
assert.ok(reach(j80) > reach(opti) * 2, `traînée du J/80 ${reach(j80)} contre ${reach(opti)}`);
assert.ok(Math.abs(j80.lanes[0].at(-1).phase * 2 * Math.PI * 2.7 ** 2 / 9.81 - (reach(j80) - 0.95 * 3.3)) < 2, "longueur d'onde");
const cat = run('topaz', 4);
assert.equal(cat.lanes.length, 2);
assert.ok(Math.abs(cat.lanes[1][0].mid - cat.lanes[0][0].mid - 1.92) < 1e-3, 'une trace sous chaque coque');
assert.ok(cat.lanes.every((l) => l.at(-1).width < 1.7), 'traces fines, jamais confondues');
const flying = run('topaz', 5, 0.35);
assert.equal(flying.lanes.length, 1, 'la coque qui vole ne marque plus');
assert.ok(flying.lanes[0][0].mid > 0, 'gîte à tribord : la coque tribord porte');
assert.equal(run('fusion', 2).lanes[0][0].flat, 0);
assert.equal(run('fusion', 4).lanes[0][0].flat, 1);
assert.equal(run('optimist', 0.2).lanes.length, 0, "à l'arrêt, pas de sillage");
const mids = (r) => r.lanes.map((l) => l[0].mid);
assert.ok(mids(run('birdyfish', 2)).every((m) => Math.abs(m) < 1e-3), 'posé : une seule trace, celle de la coque');
const foiling = run('birdyfish', 8, 0, 20, 1);
assert.ok(Math.abs(mids(foiling)[1] - mids(foiling)[0] - 2.9) < 1e-3, 'en vol : un filet par foil');
assert.ok(foiling.lanes.every((l) => l[0].width < 0.6 && l.at(-1).width < 2), 'filets fins, jamais confondus');
opti.map.clear();
assert.equal(opti.map.scene.children.length, 1);
console.log('sillages ok');
