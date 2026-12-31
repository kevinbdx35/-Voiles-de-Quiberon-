// Eau retenue du Mané et du vieux port : données, étendue, continuité, zones ouvertes inchangées, pontons.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import * as THREE from 'three';
import { COURSES } from '../src/config.js';
import { OUTLINES, RETAINED, TRUST } from '../src/places/basin.data.js';
import { BASIN_GRID, basinLevel, basinSheet, inBasin, waterLevel } from '../src/places/basin.js';
import { DECKS } from '../src/places/docks.js';
import { covered } from '../src/places/haliguen.js';
import { elevation, shoreFor } from '../src/places/kerbourgnec.js';
import { WALL } from '../src/places/mane.data.js';
import { Barrier } from '../src/places/mane.js';
import { FREEBOARD, Pontoons } from '../src/places/pontoons.js';

const R = RETAINED.level;

// Données : deux contours fermés repris du plan, 67 points ; le niveau est une hypothèse, calée sur la crête mesurée du mur.
assert.deepEqual(OUTLINES.map((o) => [o.id, o.path.length, o.trust]), [['mane', 32, 'documented'], ['old', 35, 'documented']]);
for (const { id, path } of OUTLINES) assert.deepEqual(path[0], path.at(-1), `${id} n'est pas fermé`);
assert.equal(RETAINED.trust, 'estimated');
assert.ok(TRUST.estimated.includes('hypothèse'));
assert.equal(R, WALL.top, 'la retenue ne correspond plus à la crête mesurée');

// Niveau : jamais sous la retenue, la mer dès qu'elle la dépasse, et sans saut d'un centimètre de marée à l'autre.
let steps = 0;
for (let t = -3.15; t <= 2.74; t += 0.01, steps++) {
  assert.ok(basinLevel(t) >= t && basinLevel(t) >= R);
  if (t >= R) assert.equal(basinLevel(t), t);
  assert.ok(Math.abs(basinLevel(t + 0.01) - basinLevel(t)) <= 0.01 + 1e-12, `saut du niveau à ${t.toFixed(2)} m`);
}
assert.equal(basinLevel(R), R);
assert.ok(basinLevel(R - 1e-6) - (R - 1e-6) < 1e-5 && basinLevel(R + 1e-6) === R + 1e-6);

// Étendue : toute l'eau que la barrière isole est dans la nappe, et aucune eau que la mer atteint n'y est.
const [X0, Z0, W, H] = [1780, 2960, 260, 300];
const barrier = new Barrier([0, 0]);
const fill = (level, sx, sz) => {
  const seen = new Uint8Array(W * H);
  const todo = [[sx - X0, sz - Z0]];
  seen[(sz - Z0) * W + sx - X0] = 1;
  while (todo.length) {
    const [i, j] = todo.pop();
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const [u, v] = [i + a, j + b];
      if (u < 0 || v < 0 || u >= W || v >= H || seen[v * W + u]) continue;
      if (elevation(X0 + u + 0.5, Z0 + v + 0.5) >= level || barrier.solid(X0 + u + 0.5, Z0 + v + 0.5)) continue;
      seen[v * W + u] = 1;
      todo.push([u, v]);
    }
  }
  return seen;
};
const sea = fill(2.74, 1950, 2985);
const kept = fill(R, 1850, 3045);
assert.ok(kept[(3150 - Z0) * W + 1945 - X0], 'les deux bassins ne communiquent plus : une seule nappe ne suffit pas');
let area = 0;
for (let k = 0; k < W * H; k++) {
  const [x, z] = [X0 + (k % W) + 0.5, Z0 + Math.floor(k / W) + 0.5];
  if (kept[k]) {
    area++;
    assert.ok(!sea[k], `l'eau retenue communique avec la mer en ${x}, ${z}`);
    assert.ok(inBasin(x, z) || barrier.solid(x, z) || near(x, z), `eau retenue hors de la nappe en ${x}, ${z}`);
  }
  if (inBasin(x, z) && elevation(x, z) < 2.74) assert.ok(!sea[k], `la nappe couvre de l'eau ouverte en ${x}, ${z}`);
}
/** Contre la barrière, la nappe s'arrête sur la face du mur : à moins de 1 m d'elle, une maille peut rester dehors. */
function near(x, z) {
  for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) if (barrier.solid(x + a, z + b)) return true;
  return false;
}
const [gx, gz, gw, gh] = BASIN_GRID;
assert.ok(gx >= X0 && gz >= Z0 && gx + gw <= X0 + W && gz + gh <= Z0 + H, 'la nappe sort de la zone contrôlée');

// Nappe dessinée : aucun triangle au-dessus d'une eau que la mer atteint, et un poids raisonnable.
const { points, index } = basinSheet();
assert.ok(index.length / 3 < 15000, `${index.length / 3} triangles`);
for (let t = 0; t < index.length; t += 3) {
  const [x, z] = [0, 1].map((c) => (points[index[t] * 2 + c] + points[index[t + 1] * 2 + c] + points[index[t + 2] * 2 + c]) / 3);
  const k = Math.floor(z - Z0) * W + Math.floor(x - X0);
  assert.ok(!(sea[k] && elevation(x, z) < R), `la nappe dépasse du côté de la mer en ${x.toFixed(1)}, ${z.toFixed(1)}`);
}

// Zones ouvertes : hors de la nappe, le niveau est la marée, à toute marée ; au-dessus de la retenue, partout.
// Le fond, lui, ne dépend pas de la marée : profondeur = niveau - fond, comme avant.
const { center } = COURSES.kerbourgnec;
const shore = shoreFor(center);
const TIDES = [-3.15, -2, -1, R - 0.05, R, R + 0.05, 0, 2.74];
let open = 0;
let inside = 0;
for (let z = 2500; z <= 3300; z += 5) for (let x = 1560; x <= 2260; x += 5) {
  const [px, pz] = [x - center[0], z - center[1]];
  shore.tide = 0;
  const ground = shore.level(px, pz) - shore.depth(px, pz);
  for (const tide of TIDES) {
    shore.tide = tide;
    const level = shore.level(px, pz);
    assert.equal(level, waterLevel(x, z, tide));
    assert.ok(Math.abs(level - shore.depth(px, pz) - ground) < 1e-9, `le fond change avec la marée en ${x}, ${z}`);
    if (!inBasin(x, z) || tide >= R) assert.equal(level, tide, `niveau modifié en zone ouverte : ${x}, ${z}, marée ${tide}`);
    else assert.equal(level, R);
  }
  if (inBasin(x, z)) inside++; else open++;
}
shore.tide = 0;
assert.ok(inside > 500 && open > 15000);
// Les sorties à la voile ne passent pas par la nappe : aucun point de la nappe n'est sur l'eau que la mer atteint (vu plus haut).

// Pontons : ceux des bassins fermés suivent l'eau retenue, sans saut ; ceux des darses ne bougent pas.
const pontoons = new Pontoons(new THREE.MeshBasicMaterial(), [0, 0], covered());
const closed = pontoons.meshes.filter((m) => /mane|old/.test(m.name));
const free = pontoons.meshes.filter((m) => /castero|porigo/.test(m.name));
assert.equal(closed.length, 2);
assert.equal(free.length, 2);
let last = null;
for (let t = -3.15; t <= 2.74; t += 0.01) {
  pontoons.setTide(t);
  for (const m of free) assert.equal(m.position.y, 0);
  for (const m of closed) assert.ok(Math.abs(m.position.y - (basinLevel(t) - t)) < 1e-9);
  if (last !== null) assert.ok(Math.abs(closed[0].position.y - last) <= 0.0101, `saut des pontons à ${t.toFixed(2)} m`);
  last = closed[0].position.y;
}
// À basse mer, leur pont est au franc-bord au-dessus de l'eau retenue, et aucun n'est posé sur le fond.
pontoons.setTide(-3.15);
for (const m of closed) {
  m.geometry.computeBoundingBox();
  const top = m.geometry.boundingBox.max.y + m.position.y - 3.15;
  assert.ok(Math.abs(top - (R + FREEBOARD)) < 0.08, `${m.name} : pont à ${top.toFixed(2)} m`);
}
pontoons.setTide(0);

// Collisions : les tronçons solides sont ceux d'avant, au bit près.
assert.equal(DECKS.length, 69); // 67 avant le ponton carburant, dont les deux tronçons s'ajoutent sans toucher aux autres
assert.equal(createHash('sha256').update(JSON.stringify(DECKS)).digest('hex').slice(0, 16), 'd56a22037c2ac0cb', 'les tronçons solides ont changé');

console.log(`eau retenue : ${area} m² derrière la barrière, niveau ${String(R).replace('.', ',')} m (hypothèse), nappe de ${index.length / 3} triangles, ${open} points ouverts inchangés à ${TIDES.length} marées, ${steps} marées sans saut`);
