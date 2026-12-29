// Vieux phare de Port-Haliguen : au bon endroit, à la hauteur mesurée, aux dimensions annoncées, raccordé au môle sans y toucher,
// sans contact ni feu, hors d'atteinte des bateaux. Sans DOM.
import assert from 'node:assert/strict';
import { PORT_GRID, QUAYS } from '../src/places/haliguen.data.js';
import { breakwater, solids } from '../src/places/haliguen.js';
import { elevation } from '../src/places/kerbourgnec.js';
import { BASE, DOOR, HEIGHT, HEIGHT_TRUST, PLATFORM, SHAPE, SITE, TRUST } from '../src/places/lighthouse.data.js';
import { LEVELS, lighthouseParts } from '../src/places/lighthouse.js';
import { LIGHTS } from '../src/places/lights.data.js';
import { Barrier } from '../src/places/mane.js';

const HIGH = 2.74; // plus haute mer (m)
const near = (a, b, tol = 1e-6) => Math.abs(a - b) < tol;

// --- Données : ce qui est établi, ce qui est estimé ---
assert.deepEqual([SITE.x, SITE.z, SITE.diameter, SITE.trust], [1920.1, 3060.7, 3.2, 'documented']);
assert.deepEqual([PLATFORM.top, PLATFORM.trust], [4, 'measured']);
assert.equal(HEIGHT, 12);
assert.equal(HEIGHT_TRUST.trust, 'estimated', 'la hauteur doit rester annoncée comme estimée');
assert.equal(BASE.trust, 'estimated');
assert.equal(SHAPE.trust, 'observed');
assert.equal(DOOR.trust, 'estimated');
for (const t of [SITE, PLATFORM, HEIGHT_TRUST, SHAPE, BASE, DOOR]) assert.ok(t.trust in TRUST);
assert.ok(near(Object.values(SHAPE).reduce((s, p) => s + (p.tall ?? 0), 0), 1), 'les parts de hauteur ne font pas la tour entière');

// --- Dimensions du dessin ---
const pieces = lighthouseParts().map(([g, tint, { pos }]) => {
  g.computeBoundingBox();
  const { min, max } = g.boundingBox;
  return { tint, x: pos[0], z: pos[2], low: pos[1] + min.y, high: pos[1] + max.y, reach: Math.hypot(pos[0] - SITE.x, pos[2] - SITE.z) + Math.max(max.x - min.x, max.z - min.z) / 2 };
});
const base = pieces[0];
const tower = pieces.slice(1);
assert.ok(near(base.high, PLATFORM.top), 'le dessus du soubassement n\'est pas à la hauteur mesurée');
assert.ok(near(Math.min(...tower.map((p) => p.low)), PLATFORM.top), 'la tour ne part pas de la plate-forme');
assert.ok(near(Math.max(...tower.map((p) => p.high)), PLATFORM.top + HEIGHT), 'le sommet du dôme n\'est pas à la hauteur annoncée');
assert.ok(near(PLATFORM.top + HEIGHT, 16), 'sommet attendu à 16,0 m au-dessus de la mi-marée');
assert.ok(near(LEVELS.dome[1], 16, 1e-9) && near(LEVELS.plinth[0], 4));
assert.ok(PLATFORM.top > HIGH + 1, 'le pied de la tour doit rester hors de l\'eau');
// Le fût a le diamètre documenté à son pied ; rien de la tour ne sort du soubassement.
const shaft = lighthouseParts()[2][0];
assert.ok(near(shaft.parameters.radiusBottom * 2, SITE.diameter) && near(shaft.parameters.radiusTop * 2, SITE.diameter * SHAPE.shaft.wide[1]));
for (const p of tower) assert.ok(p.reach <= BASE.radius + 1e-6, 'une pièce de la tour dépasse du soubassement');
for (const p of pieces) assert.ok(near(p.x, SITE.x, 2.7) && near(p.z, SITE.z, 2.7));
// Ni boule, ni girouette : rien au-dessus du dôme.
assert.equal(pieces.filter((p) => p.high > LEVELS.dome[1] + 1e-6).length, 0);
const triangles = lighthouseParts().reduce((s, [g]) => s + (g.index ? g.index.count : g.attributes.position.count) / 3, 0);
assert.ok(triangles < 1200, `phare trop lourd : ${triangles} triangles`);

// --- Raccord : le soubassement rejoint le môle dessiné, et le môle n'a pas été modifié pour cela ---
const mole = QUAYS.find((q) => q.name === 'môle du vieux port');
const drawn = (() => {
  const g = breakwater(mole).toNonIndexed();
  const p = g.attributes.position;
  return (x, z) => {
    let best = -Infinity;
    for (let i = 0; i < p.count; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => [p.getX(i + k), p.getY(i + k), p.getZ(i + k)]);
      const den = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
      if (Math.abs(den) < 1e-9) continue;
      const u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / den;
      const v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / den;
      if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
      best = Math.max(best, u * a[1] + v * b[1] + (1 - u - v) * c[1]);
    }
    return best;
  };
})();
assert.ok(near(drawn(SITE.x, SITE.z), 1.5, 0.3), `le môle dessiné a changé sous le phare : ${drawn(SITE.x, SITE.z).toFixed(2)} m`);
const rim = Array.from({ length: 72 }, (_, k) => (k / 72) * Math.PI * 2).map((a) => [SITE.x + Math.sin(a) * BASE.radius, SITE.z + Math.cos(a) * BASE.radius]);
// Aucun jour sous le soubassement : son pied est sous le môle dessiné et sous le relief, tout autour.
for (const [x, z] of rim) assert.ok(base.low < Math.min(elevation(x, z), drawn(x, z) === -Infinity ? 0 : drawn(x, z)) - 0.5, 'jour sous le soubassement');
// Il touche le haut du môle : d'un côté au moins, le môle dessiné arrive à moins de 0,5 m sous la plate-forme.
const joined = rim.filter(([x, z]) => drawn(x, z) > PLATFORM.top - 0.5).length;
assert.ok(joined >= 4, `le soubassement ne rejoint pas le haut du môle (${joined} points sur 72)`);
// Et il ne le recouvre pas : le môle dessiné ne dépasse nulle part la plate-forme sous lui.
for (const [x, z] of rim) assert.ok(drawn(x, z) < PLATFORM.top + 0.15, 'le môle dessiné dépasse la plate-forme');

// --- Ni contact, ni feu ---
// Les ouvrages solides restent ceux des données : digues, épis et quais, nommés, sans rien du phare.
const works = solids();
assert.equal(works.length, 20, 'la liste des ouvrages solides a changé');
assert.ok(works.every((w) => w.name && !/phare/i.test(w.name)));
for (const w of works) {
  w.geometry.computeBoundingBox();
  assert.ok(w.geometry.boundingBox.max.y < LEVELS.shaft[1], `${w.name} : un ouvrage solide monte à la hauteur du phare`);
}
assert.equal(LIGHTS.filter((l) => Math.hypot(l.x - SITE.x, l.z - SITE.z) < 150).length, 0, 'un feu a été ajouté au vieux phare');

// --- Hors d'atteinte : l'eau qu'un bateau peut gagner à la plus haute mer reste loin du phare ---
{
  const [GX, GZ, STEP, NX, NZ] = PORT_GRID;
  const [W, H] = [(NX - 1) * STEP + 1, (NZ - 1) * STEP + 1];
  const reached = new Uint8Array(W * H);
  const barrier = new Barrier([0, 0]);
  const open = (i, j) => elevation(GX + i, GZ + j) < HIGH && !barrier.solid(GX + i, GZ + j);
  const todo = [[1950 - GX, 2985 - GZ]];
  reached[todo[0][1] * W + todo[0][0]] = 1;
  let closest = Infinity;
  while (todo.length) {
    const [i, j] = todo.pop();
    closest = Math.min(closest, Math.hypot(GX + i - SITE.x, GZ + j - SITE.z));
    for (const [a, b] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) {
      if (a < 0 || b < 0 || a >= W || b >= H || reached[b * W + a] || !open(a, b)) continue;
      reached[b * W + a] = 1;
      todo.push([a, b]);
    }
  }
  assert.ok(closest > 30, `un bateau approche le phare à ${closest.toFixed(1)} m : il lui faudrait un contact`);
  console.log(`vieux phare : pied à ${PLATFORM.top} m, sommet à ${PLATFORM.top + HEIGHT} m (hauteur estimée), ${triangles} triangles, raccordé au môle sur ${joined} points, bateau le plus proche à ${Math.round(closest)} m`);
}
