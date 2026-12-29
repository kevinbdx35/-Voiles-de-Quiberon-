// Pontons de Port-Haliguen : bons éléments, au bon endroit, à flot à toute marée, sans reconstruire la géométrie. Sans DOM.
import assert from 'node:assert/strict';
import { MeshBasicMaterial } from 'three';
import { PILES } from '../src/places/haliguen.data.js';
import { covered } from '../src/places/haliguen.js';
import { PONTOONS } from '../src/places/pontoons.data.js';
import { DRAWN, FREEBOARD, Pontoons, SHIFT, axis, legs, seabed, widthOf } from '../src/places/pontoons.js';

// Castéro et Porigo en entier ; ni le Mané, ni le vieux port.
assert.equal(DRAWN.length, 29);
assert.equal(DRAWN.filter((p) => p.kind === 'bar').length, 10);
assert.ok(DRAWN.every((p) => p.area === 'castero' || p.area === 'porigo'));
for (const p of PONTOONS) if (p.area === 'castero' || p.area === 'porigo') assert.ok(DRAWN.includes(p), `${p.id} manque`);

// Les largeurs restent dans les fourchettes relevées, et une barre prend celle de son ponton.
for (const p of DRAWN) {
  const { width } = p.kind === 'bar' ? PONTOONS.find((q) => q.id === p.on) : p;
  const w = widthOf(p);
  if (width) assert.ok(w >= width.range[0] && w <= width.range[1], `largeur de ${p.id}`);
}

// Le dessin suit les tracés : décalé de 3 m au plus le long des quais, identique ailleurs.
for (const p of DRAWN) axis(p).forEach(([x, z], i) => {
  const gap = Math.hypot(x - p.path[i][0], z - p.path[i][1]);
  assert.ok(gap <= (SHIFT[p.id] ? 3.6 : 0), `${p.id} est dessiné à ${gap.toFixed(1)} m de son tracé`);
});
for (const id of Object.keys(SHIFT)) assert.ok(DRAWN.some((p) => p.id === id), `décalage orphelin : ${id}`);

// Une barre touche son ponton.
const reach = ([px, pz], path) => Math.min(...path.slice(1).map(([x, z], i) => {
  const [a, b] = path[i];
  const t = Math.max(0, Math.min(1, ((px - a) * (x - a) + (pz - b) * (z - b)) / ((x - a) ** 2 + (z - b) ** 2)));
  return Math.hypot(px - a - (x - a) * t, pz - b - (z - b) * t);
}));
for (const p of DRAWN) if (p.kind === 'bar') assert.ok(reach(p.path[1], axis(PONTOONS.find((q) => q.id === p.on))) < 1, `${p.id} est détachée`);

const floor = seabed(covered());
const pontoons = new Pontoons(new MeshBasicMaterial(), [0, 0], covered());
const heights = () => pontoons.meshes.map((m) => Float32Array.from(m.geometry.attributes.position.array));
const rest = heights();
assert.ok(rest.every((a) => Math.abs(a.reduce((m, v, i) => (i % 3 === 1 ? Math.max(m, v) : m), 0) - FREEBOARD) < 1e-5), 'pont à la hauteur prévue');

// À flot, rien n'est renvoyé à la carte graphique ; à basse mer, seule la hauteur change.
const versions = () => pontoons.meshes.map((m) => m.geometry.attributes.position.version);
const before = versions();
for (const level of [0.4, 2.74, 1, -0.5]) pontoons.setTide(level);
assert.deepEqual(versions(), before, 'la marée renvoie une géométrie qui flotte');
pontoons.setTide(-3.15);
heights().forEach((a, m) => a.forEach((v, i) => assert.ok(i % 3 === 1 ? v >= rest[m][i] - 1e-6 : v === rest[m][i])));
pontoons.setTide(0);
heights().forEach((a, m) => a.forEach((v, i) => assert.ok(Math.abs(v - rest[m][i]) < 1e-5, 'le ponton ne revient pas à flot')));

// À aucune marée un ouvrage ou le fond ne passe au-dessus du pont.
for (const level of [-3.15, -2, -1, 0, 2.74]) {
  pontoons.setTide(level);
  for (const m of pontoons.meshes) {
    const p = m.geometry.attributes.position;
    for (let i = 0; i < p.count; i += 3) {
      const at = (f) => (f(i) + f(i + 1) + f(i + 2)) / 3;
      const [x, y, z] = [at((k) => p.getX(k)), at((k) => p.getY(k)), at((k) => p.getZ(k))];
      if (m.geometry.attributes.normal.getY(i) < 0.9 || y < FREEBOARD - 0.02) continue; // le dessus du pont seulement
      assert.ok(y + level > floor(x, z), `marée ${level} : le ponton est enfoui en ${x.toFixed(0)}, ${z.toFixed(0)}`);
    }
  }
}

// Un pieu par relevé, planté dans le fond et plus haut que le ponton à pleine mer.
const poles = pontoons.piles.geometry;
poles.computeBoundingBox();
assert.equal(poles.attributes.position.count % PILES.length, 0);
const size = poles.attributes.position.count / PILES.length;
PILES.forEach(([x, z, top], k) => {
  const [xs, ys, zs] = [0, 1, 2].map((c) => Array.from({ length: size }, (_, i) => poles.attributes.position.array[(k * size + i) * 3 + c]));
  assert.ok(Math.max(...ys) >= Math.max(top / 100, 2.74 + FREEBOARD) - 1e-4 && Math.min(...ys) < floor(x, z));
  assert.ok(xs.every((v) => Math.abs(v - x) < 0.3) && zs.every((v) => Math.abs(v - z) < 0.3), `pieu ${x}, ${z} déplacé`);
});

const metres = DRAWN.reduce((s, p) => s + legs(axis(p), widthOf(p)).reduce((t, [a, b, c, d]) => t + Math.hypot(c - a, d - b), 0), 0);
console.log(`pontons : ${DRAWN.length} éléments, ${Math.round(metres)} m, ${PILES.length} pieux, à flot ou posés de -3,15 à +2,74 m`);
