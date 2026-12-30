// Bateaux amarrés de Port-Haliguen (darse de Castéro, pontons D à L) : disposition, emprises, fermetures, marée, contact et passages. Sans DOM.
// La disposition est une interprétation : ce test vérifie sa cohérence avec le reste du port, pas sa fidélité à un relevé.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { COURSES } from '../src/config.js';
import { OUTINGS } from '../src/outings.js';
import { CLASSES } from '../src/classes.js';
import { FreeSail, freeWaters } from '../src/free.js';
import { addWorldVelocity, createBoatState, startRighting } from '../src/physics.js';
import { steerTo } from '../src/ai/navigation.js';
import { createRacer, startGrid } from '../src/race.js';
import { Simulation } from '../src/simulation.js';
import { Wind } from '../src/wind.js';
import { inBasin } from '../src/places/basin.js';
import { BERTHED, PORIGO, Berthed, CHANNEL, CLOSE, GAP, KINDS, LINK, SHUT, SLIP, afloat, lift, moored } from '../src/places/berths.js';
import { BERTH_MODELS } from '../src/places/boats.js';
import { Docks } from '../src/places/docks.js';
import { BUDGET, Fleet } from '../src/places/fleet.js';
import { PILES } from '../src/places/haliguen.data.js';
import { covered } from '../src/places/haliguen.js';
import { Harbour } from '../src/places/harbour.js';
import { Barrier } from '../src/places/mane.js';
import { PONTOONS } from '../src/places/pontoons.data.js';
import { DRAWN, PILE_RADIUS, axes, legs, seabed, widthOf } from '../src/places/pontoons.js';
import { PassPilot } from './pilot.mjs';

function TIDES_ALL() { return [-3.15, 0, 2.74]; }
const laps = [];
let lapAt = performance.now();
/** Durée de chaque partie du test : npm test doit tenir dans le quart d'heure du déploiement. */
const lap = (what) => { laps.push(`${what} ${((performance.now() - lapAt) / 1000).toFixed(0)} s`); lapAt = performance.now(); if (process.env.CHRONO) console.error(laps.at(-1)); };
const def = COURSES.kerbourgnec;
const [CX, CZ] = def.center;
const [LOW, HIGH] = [-3.15, 2.74];
const { boats, rows, closures, floats } = moored();
/** Rangées que le joueur peut approcher ; les autres sont derrière la ligne d'une allée fermée. */
const open = rows.filter((r) => !r.shut);
/** Lignes des allées fermées, et autres fermetures (creux, poches, fonds d'allée). */
const walls = closures.filter((c) => c.kind === 'lane');
const cuts = closures.filter((c) => c.kind === 'link');
const plugs = closures.filter((c) => c.kind !== 'lane' && c.kind !== 'link');
const letter = (id) => id.replace('castero-', '').toUpperCase();

// --- Géométrie : rectangles orientés ---

const corners = ({ x, z, dx, dz, along, across }) => [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([a, b]) => [x + dx * along * a - dz * across * b, z + dz * along * a + dx * across * b]);
/** Écart entre deux rectangles orientés sur leurs axes séparateurs (m) ; négatif s'ils se recouvrent. */
function apart(p, q) {
  const [a, b] = [corners(p), corners(q)];
  let best = -Infinity;
  for (const [ux, uz] of [[p.dx, p.dz], [-p.dz, p.dx], [q.dx, q.dz], [-q.dz, q.dx]]) {
    const span = (pts) => pts.map(([x, z]) => x * ux + z * uz);
    const [s, t] = [span(a), span(b)];
    best = Math.max(best, Math.min(...t) - Math.max(...s), Math.min(...s) - Math.max(...t));
  }
  return best;
}
const inside = (k, x, z, slack = 0) => Math.abs((x - k.x) * k.dx + (z - k.z) * k.dz) <= k.along + slack && Math.abs((z - k.z) * k.dx - (x - k.x) * k.dz) <= k.across + slack;
/** Points répartis sur la coque d'un bateau. */
const hull = (b, n = 4, m = 2) => Array.from({ length: (2 * n + 1) * (2 * m + 1) }, (_, i) => {
  const [u, v] = [(i % (2 * n + 1)) / n - 1, Math.floor(i / (2 * n + 1)) / m - 1];
  return [b.x + b.rect.dx * b.rect.along * u - b.rect.dz * b.rect.across * v, b.z + b.rect.dz * b.rect.along * u + b.rect.dx * b.rect.across * v];
});

/** Tous les tronçons dessinés, barres en T comprises, recalculés ici depuis pontoons.js. */
const decks = DRAWN.flatMap((p) => axes(p).flatMap((path) => legs(path, widthOf(p))).map(([x0, z0, x1, z1]) => {
  const n = Math.hypot(x1 - x0, z1 - z0);
  return { id: p.id, kind: p.kind, x: (x0 + x1) / 2, z: (z0 + z1) / 2, dx: (x1 - x0) / n, dz: (z1 - z0) / n, along: n / 2, across: widthOf(p) / 2 };
}));

/** Vrai si le bateau est amarré à ce tronçon : en travers de lui, et le long de sa longueur. */
const onLeg = (b, k) => Math.abs(b.rect.dx * k.dx + b.rect.dz * k.dz) < 1e-9 && Math.abs((b.x - k.x) * k.dx + (b.z - k.z) * k.dz) <= k.along;

// --- 1. Disposition : la même à chaque partie ---

assert.deepEqual(BERTHED, ['castero-h', 'castero-i', 'castero-d', 'castero-e', 'castero-f', 'castero-g', 'castero-j', 'castero-k', 'castero-l'], 'seule la darse de Castéro est garnie, H et I en tête');
assert.deepEqual(PORIGO, ['porigo-a', 'porigo-b', 'porigo-c'], 'au Porigo, seuls A, B et C sont garnis, après Castéro');
assert.ok(boats.every((b) => BERTHED.includes(b.pontoon) || PORIGO.includes(b.pontoon)), 'un bateau est amarré ailleurs que sur un ponton de Castéro ou sur A, B, C du Porigo');
assert.ok(PORIGO.every((id) => { const p = PONTOONS.find((q) => q.id === id); return p.area === 'porigo' && p.kind === 'pontoon' && p.berths.left && p.berths.right; }));
for (const id of PORIGO) for (const side of [-1, 1]) assert.ok(boats.filter((b) => b.pontoon === id && b.side === side).length >= 10, `${id}, côté ${side} : presque vide`);
// Rien sur le quai, le ponton de la digue ouest, les barres en T, ni au Mané ou au vieux port.
assert.ok(BERTHED.every((id) => { const p = PONTOONS.find((q) => q.id === id); return p.area === 'castero' && p.kind === 'pontoon' && p.berths; }));
assert.ok(!BERTHED.includes('castero-breakwater') && !BERTHED.includes('castero-quay'));
for (const id of BERTHED) for (const [side, reach] of [[-1, PONTOONS.find((q) => q.id === id).berths.left], [1, PONTOONS.find((q) => q.id === id).berths.right]]) {
  const n = boats.filter((b) => b.pontoon === id && b.side === side).length;
  if (reach) assert.ok(n >= 20, `${id}, côté ${side} : presque vide (${n})`);
  else assert.equal(n, 0, `${id}, côté ${side} : des bateaux là où le relevé n'en porte pas`);
}
assert.equal(boats.filter((b) => b.pontoon === 'castero-d' && b.side === -1).length, 0, "D n'a des bateaux que d'un côté");
const kinds = new Set(boats.map((b) => b.kind));
assert.equal(kinds.size, KINDS.length, 'tous les types sont présents');
assert.ok(new Set(boats.map((b) => b.paint)).size >= 6, 'teintes variées');
assert.ok(new Set(boats.map((b) => b.length)).size >= 4, 'tailles variées');
const printOf = (list) => createHash('sha256').update(JSON.stringify(list.map((b) => [b.pontoon, b.side, b.kind, b.paint, Math.round(b.x * 1000), Math.round(b.z * 1000), Math.round(b.heading * 1e4)]))).digest('hex').slice(0, 16);
const first = boats.filter((b) => b.pontoon === 'castero-h' || b.pontoon === 'castero-i');
const print = printOf(boats);
// H et I : exactement la disposition de l'essai (51df3b6). Le reste : celle de cette version.
const EXPECTED = { first: { count: 148, print: '8333bd0bf495ba61' }, count: 618, print: '7a16fc1e3a9c6f1a', all: { count: 750, print: 'cbda0153a880d944' } };
assert.equal(first.length, EXPECTED.first.count, 'le nombre de bateaux de H et I a changé');
assert.equal(printOf(first), EXPECTED.first.print, 'la disposition de H et I a changé');
assert.deepEqual(boats.slice(0, first.length), first, 'H et I sont garnis les premiers');
if (process.env.EMPREINTE) console.log('empreinte', boats.length, print);
else {
  // Castéro : la disposition de la 1.14.0, inchangée par l'ajout du Porigo, qui vient après elle.
  const castero = boats.filter((b) => BERTHED.includes(b.pontoon));
  assert.deepEqual(boats.slice(0, castero.length), castero, 'Castéro est garni avant le Porigo');
  assert.equal(castero.length, EXPECTED.count, 'le nombre de bateaux de Castéro a changé');
  assert.equal(printOf(castero), EXPECTED.print, 'la disposition de Castéro a changé');
  assert.equal(boats.length, EXPECTED.all.count, 'le nombre de bateaux a changé');
  assert.equal(print, EXPECTED.all.print, 'la disposition a changé');
}
assert.equal(moored(), moored(), 'la disposition est calculée une seule fois');
assert.equal(moored(seabed(covered())).boats, boats, 'un autre fond ne la recalcule pas');

// Places vides : des trous d'au moins une largeur de bateau dans les rangées.
let vacant = 0;
for (const id of BERTHED) for (const side of [-1, 1]) {
  for (const k of decks.filter((d) => d.id === id)) {
    const along = boats.filter((b) => b.pontoon === id && b.side === side && onLeg(b, k)).map((b) => [(b.x - k.x) * k.dx + (b.z - k.z) * k.dz, b.beam]).sort((p, q) => p[0] - q[0]);
    for (let i = 1; i < along.length; i++) {
      const free = along[i][0] - along[i - 1][0] - (along[i][1] + along[i - 1][1]) / 2;
      assert.ok(free >= SLIP - 1e-6, `${id} : deux voisins à ${free.toFixed(2)} m`);
      if (free > SLIP + 2.4) vacant++;
    }
  }
}
assert.ok(vacant >= 8, `${vacant} places vides seulement`);

// --- 2. Aucun chevauchement, et dans l'emprise `berths` ---

const MARGIN = 0.3;
let [nearDeck, nearBoat, nearPile] = [Infinity, Infinity, Infinity];
boats.forEach((b, i) => {
  for (const d of decks) nearDeck = Math.min(nearDeck, apart(b.rect, d));
  for (let j = 0; j < i; j++) nearBoat = Math.min(nearBoat, apart(b.rect, boats[j].rect));
  for (const [px, pz] of PILES) nearPile = Math.min(nearPile, apart(b.rect, { x: px, z: pz, dx: 1, dz: 0, along: 0, across: 0 }) - PILE_RADIUS);
});
assert.ok(nearDeck >= MARGIN, `un bateau à ${nearDeck.toFixed(2)} m d'un ponton ou d'une barre en T`);
assert.ok(nearBoat >= MARGIN, `deux bateaux à ${nearBoat.toFixed(2)} m`);
assert.ok(nearPile >= MARGIN, `un bateau à ${nearPile.toFixed(2)} m d'un pieu`);

const harbour = new Harbour([0, 0]);
const barrier = new Barrier([0, 0]);
for (const tide of [LOW, 0, HIGH]) {
  harbour.touch(0, 0, 0, tide);
  for (const b of boats) for (const [x, z] of hull(b)) {
    assert.ok(!harbour.solid(x, z), `${b.pontoon} : un bateau sur une digue, un épi ou un quai, marée ${tide}`);
    assert.ok(!barrier.solid(x, z) && !inBasin(x, z), `${b.pontoon} : un bateau sur le mur ou dans un bassin fermé`);
  }
}

let deepest = 0;
for (const b of boats) {
  const p = PONTOONS.find((q) => q.id === b.pontoon);
  const leg = decks.filter((d) => d.id === b.pontoon).find((d) => onLeg(b, d));
  assert.ok(leg, 'un bateau dépasse du bout de son ponton');
  // Perpendiculaire au ponton, étrave vers le large ou vers le ponton.
  assert.ok(Math.abs(b.rect.dx * leg.dx + b.rect.dz * leg.dz) < 1e-9, 'un bateau est de travers');
  assert.ok(Math.abs(Math.abs(Math.sin(b.heading) * b.rect.dx - Math.cos(b.heading) * b.rect.dz) - 1) < 1e-9, 'le cap ne suit pas la coque');
  // `berths` : de l'axe au bout des bateaux, pour 90 % de la longueur.
  const off = (b.z - leg.z) * leg.dx - (b.x - leg.x) * leg.dz;
  assert.equal(Math.sign(off), b.side);
  const reach = Math.abs(off) + b.length / 2;
  assert.ok(reach <= (b.side < 0 ? p.berths.left : p.berths.right) + 1e-6, `${b.pontoon} : un bateau va à ${reach.toFixed(1)} m de l'axe`);
  assert.ok(Math.abs(Math.abs(off) - b.length / 2 - leg.across - GAP) < 1e-6, 'un bateau est décollé de son ponton');
  deepest = Math.max(deepest, reach);
}

// Le dessin tient dans l'emprise de son type, et sa quille est bien à son tirant d'eau.
for (const kind of KINDS) for (const lite of [false, true, 'far']) {
  const { tint, b } = BERTH_MODELS[kind.id](lite);
  const [g, h] = [tint.build(), b.build()];
  g.computeBoundingBox();
  h.computeBoundingBox();
  const box = g.boundingBox.union(h.boundingBox);
  assert.ok(Math.max(-box.min.x, box.max.x) <= kind.beam / 2 + 0.03, `${kind.id} : plus large que sa place`);
  assert.ok(Math.max(-box.min.z, box.max.z) <= kind.length / 2 + 0.03, `${kind.id} : plus long que sa place`);
  assert.ok(Math.abs(box.min.y + kind.draft) < 0.02, `${kind.id} : quille à ${box.min.y.toFixed(2)} m pour un tirant d'eau de ${kind.draft}`);
}

// --- 3. Marée : à flot comme les pontons, posés là où le fond les rattrape ---

const floor = seabed(covered());
let [aground, sunk] = [0, 0];
for (const tide of [HIGH, 0, LOW]) {
  for (const b of boats) {
    const y = lift(b, tide);
    // Le sol du jeu descend de `tide` ; l'eau reste à zéro.
    const ground = Math.max(...hull(b).map(([x, z]) => floor(x, z))) - tide;
    const keel = y - b.draft;
    assert.ok(y >= 0, 'un bateau sous sa flottaison');
    assert.ok(keel >= ground - 0.15, `${b.pontoon}, marée ${tide} : quille ${(ground - keel).toFixed(2)} m dans le fond`);
    sunk = Math.max(sunk, ground - keel);
    if (y > 0) {
      assert.ok(Math.abs(keel - (b.floor - tide)) < 1e-9, 'un bateau posé ne touche pas le fond');
      if (tide === LOW) aground++;
    }
  }
  if (tide >= 0) assert.ok(boats.every((b) => lift(b, tide) === 0), `marée ${tide} : tous doivent flotter`);
}

// Le dessin : par type et par niveau de détail, deux objets ; une instance par bateau, dans un seul niveau à la fois, à la hauteur voulue.
const fleet = new Fleet(null, [CX, CZ], 'high', floor);
const TIERS = ['far', 'lite', 'full'];
assert.equal(fleet.meshes.length, KINDS.length * TIERS.length * 2, 'deux objets dessinés par type et par niveau');
assert.ok(fleet.meshes.every((m) => m.isInstancedMesh && !m.castShadow && !m.receiveShadow), 'instances sans ombre portée');
const count = (m) => (m.geometry.index ?? m.geometry.attributes.position).count / 3;
const triangles = () => fleet.meshes.reduce((n, m) => n + count(m) * m.count, 0);
const drawn = (tier) => fleet.meshes.filter((m) => m.name.endsWith(` ${tier}`)).reduce((n, m) => n + m.count, 0) / 2;
const heights = (m) => m.userData.boats.map((_, i) => m.instanceMatrix.array[i * 16 + 13]);
const whole = () => {
  assert.equal(fleet.meshes.reduce((n, m) => n + m.count, 0), boats.length * 2, 'chaque bateau est dessiné une fois, coque et pont');
  assert.equal(new Set(fleet.meshes.filter((m, i) => i % 2 === 0).flatMap((m) => m.userData.boats)).size, boats.length, 'un bateau manque ou est dessiné deux fois');
  for (const m of fleet.meshes) assert.equal(m.userData.boats.length, m.count);
};
const AT = { school: { position: { x: 0, z: 0 } }, entrance: { position: { x: 2078 - CX, z: 2712 - CZ } }, lane: { position: { x: 1950 - CX, z: 2790 - CZ } } };
const spots = [AT.entrance, AT.lane, { position: { x: 1893 - CX, z: 2767 - CZ } }, { position: { x: 1918 - CX, z: 2902 - CZ } }, { position: { x: 1900 - CX, z: 2670 - CZ } }];
for (const tide of [HIGH, LOW, 0]) for (const spot of spots) {
  fleet.update(spot);
  fleet.setTide(tide);
  whole();
  for (const m of fleet.meshes) heights(m).forEach((y, i) => {
    const b = m.userData.boats[i];
    assert.ok(Math.abs(y - lift(b, tide)) < 1e-5, `dessin à ${y} m pour ${lift(b, tide)} m, marée ${tide}`);
    assert.ok(Math.abs(m.instanceMatrix.array[i * 16 + 12] - (b.x - CX)) < 1e-3 && Math.abs(m.instanceMatrix.array[i * 16 + 14] - (b.z - CZ)) < 1e-3, 'un bateau dessiné ailleurs que prévu');
  });
}
// De loin, la silhouette seule ; au pied d'une rangée, le modèle complet pour elle et non pour toute la flotte ; en qualité basse, jamais le complet ; de l'école, rien.
const kept = [...fleet.meshes];
fleet.update(AT.school);
fleet.update(AT.entrance);
assert.ok(fleet.meshes.every((m) => m.visible === m.count > 0) && drawn('far') === boats.length, "à l'entrée du port : dessinée, en silhouettes");
const light = triangles();
fleet.update(AT.lane);
const tierOf = (id, side) => fleet.groups.find((g) => g.pontoon === id && g.side === side)?.tier;
assert.ok(fleet.groups.some((g) => g.pontoon === 'castero-h' && g.tier === 'full') && fleet.groups.some((g) => g.pontoon === 'castero-i' && g.tier === 'full'), "dans l'allée H-I : modèle complet sur les rangées qui la bordent");
for (const id of ['castero-d', 'castero-e', 'castero-l']) for (const side of [-1, 1]) assert.notEqual(tierOf(id, side), 'full', `${id} : modèle complet alors qu'on est dans l'allée H-I`);
assert.ok(drawn('full') > 0 && drawn('full') < boats.length / 2 && drawn('far') > boats.length / 3, 'le détail se choisit par rangée, pas pour toute la flotte');
const full = triangles();
assert.ok(light < full * 0.5, `silhouettes : ${light} triangles pour ${full} de près`);
fleet.build('low');
assert.equal(drawn('full'), 0, 'qualité basse : jamais le modèle complet');
whole();
const low = triangles();
assert.ok(low < full);
fleet.build('high');
assert.equal(triangles(), full);
assert.deepEqual(fleet.meshes, kept, 'ni la distance ni la qualité ne changent les objets, seulement leur contenu');
// Partout dans le port, le dessin reste sous son plafond : les silhouettes de tous, plus BUDGET.
let dearest = [0, ''];
for (let x = 1660; x <= 2100; x += 8) for (let z = 2620; z <= 3000; z += 8) {
  // Deux passages : le second part de l'état laissé par le premier, marge de maintien comprise.
  for (const [ox, oz] of [[0, 0], [6, 3]]) fleet.update({ position: { x: x + ox - CX, z: z + oz - CZ } });
  if (triangles() > dearest[0]) dearest = [triangles(), `${x},${z}`];
}
assert.ok(dearest[0] <= light + BUDGET, `${dearest[0]} triangles de bateaux en ${dearest[1]}, pour ${light + BUDGET} au plus`);
// Tout se libère au changement de plan d'eau : chaque modèle, affiché ou non, les instances et la matière.
{
  const gone = new Fleet(null, [CX, CZ], 'high', floor);
  let freed = 0;
  const all = [...gone.meshes, gone.floats];
  for (const m of all) { m.geometry.addEventListener('dispose', () => freed++); m.addEventListener('dispose', () => freed++); }
  gone.material.addEventListener('dispose', () => freed++);
  gone.dispose();
  assert.equal(freed, all.length * 2 + 1, 'la flotte ne libère pas tout ce qu\'elle a envoyé à la carte graphique');
}
fleet.update(AT.school);
assert.ok(fleet.meshes.every((m) => !m.visible), "de l'école, la flotte n'est pas dessinée");

// --- 4. Contact : les emprises suivent le dessin ---

const berthed = new Berthed([0, 0]);
const docks = new Docks([0, 0]);
const [berthed0, docks0] = [() => berthed, () => docks];
for (const b of boats) {
  const row = rows.find((r) => r.pontoon === b.pontoon && r.side === b.side && corners(b.rect).every(([x, z]) => inside(r, x, z, 1e-6)));
  assert.ok(row, `${b.pontoon} : un bateau dépasse de l'emprise de sa rangée`);
  assert.ok(berthed.solid(b.x, b.z), 'on traverserait un bateau');
}
let spare = 0;
for (const r of rows) {
  const mine = boats.filter((b) => b.pontoon === r.pontoon && b.side === r.side && inside(r, b.x, b.z));
  assert.ok(mine.length, 'une emprise sans bateau');
  // Du bord du ponton au bout du plus long bateau, pas plus loin.
  const long = Math.max(...mine.map((b) => b.length));
  assert.ok(Math.abs(r.across * 2 - GAP - long) < 1e-6, `emprise de ${(r.across * 2).toFixed(1)} m pour des bateaux de ${long} m`);
  // D'un bord de place à l'autre : jamais au-delà du premier et du dernier bateau.
  const ends = mine.map((b) => (b.x - r.x) * r.dx + (b.z - r.z) * r.dz);
  const far = mine.reduce((m, b) => Math.max(m, b.beam), 0) / 2 + SLIP;
  assert.ok(-r.along >= Math.min(...ends) - far && r.along <= Math.max(...ends) + far, 'une emprise déborde de sa rangée');
  // Collée à son ponton, sans mordre sur un autre ni sur une barre en T.
  for (const d of decks) {
    const gap = apart(r, d);
    if (d.id === r.pontoon) assert.ok(gap > -1e-6 || d.kind !== 'bar', 'une emprise mord sur son ponton');
    else assert.ok(gap >= 0, `l'emprise de ${r.pontoon} mord sur ${d.id}`);
  }
  for (const q of rows) if (q !== r && !(q.pontoon === r.pontoon && q.side === r.side)) assert.ok(apart(r, q) > 0, 'deux emprises se recouvrent');
  spare += r.along * 2 * r.across * 2 - mine.reduce((s, b) => s + b.length * b.beam, 0);
}

// Fermetures : des emprises sans bateau qui bouchent les creux trop étroits pour un demi-tour. Un choix de jeu.
const KIND = { gap: 'creux entre deux rangées', pocket: 'poche contre une barre en T', end: "fond d'allée", lane: "ligne d'allée fermée", link: 'ligne de passage fermé' };
const shutName = (c) => (c.kind === 'lane' ? `ligne de l'allée ${c.lane} (${(c.along * 2).toFixed(1)} m)` : c.kind === 'link' ? `ligne du passage, ${c.lane} (${(c.along * 2).toFixed(1)} m)` : `fermeture ${closures.indexOf(c) + 1} (${KIND[c.kind]}, ${letter(c.pontoon)} ${c.side < 0 ? 'gauche' : 'droite'}, ${(c.along * 2).toFixed(1)} m)`);
const tally = (list) => Object.fromEntries(Object.keys(KIND).map((k) => [k, list.filter((c) => c.kind === k).length]));
// H et I gardent leurs sept fermetures de l'essai ; les autres pontons ouverts ont les leurs, par la même règle.
assert.deepEqual(tally(closures.filter((c) => c.pontoon === 'castero-h' || c.pontoon === 'castero-i')), { gap: 2, pocket: 3, end: 2, lane: 0, link: 1 }, 'les fermetures de H et I ont changé');
if (process.env.EMPREINTE) console.log('fermetures', JSON.stringify(tally(closures)));
else {
  // Castéro garde ses fermetures ; le Porigo ajoute les siennes, sans allée ni passage fermé.
  assert.deepEqual(tally(closures.filter((c) => !PORIGO.includes(c.pontoon))), { gap: 3, pocket: 7, end: 4, lane: 5, link: 1 }, 'les fermetures de Castéro ont changé');
  assert.deepEqual(tally(closures.filter((c) => PORIGO.includes(c.pontoon))), { gap: 6, pocket: 4, end: 3, lane: 0, link: 0 }, 'les fermetures du Porigo ont changé');
}
for (const c of plugs) {
  assert.ok(c.along * 2 < CLOSE, `${shutName(c)} : plus large que le seuil`);
  assert.ok(!boats.some((b) => apart(b.rect, c) < 0), `${shutName(c)} : un bateau dedans`);
  // Elle prolonge la façade de ses voisines : collée à une rangée du même bord, jamais plus profonde qu'elle, donc rien n'avance dans le chenal.
  const beside = rows.filter((r) => r.pontoon === c.pontoon && r.side === c.side && Math.abs(r.dx * c.dx + r.dz * c.dz) > 0.999 && Math.abs(apart(r, c)) < 1e-6);
  assert.ok(beside.length >= (c.kind === 'gap' ? 2 : 1), `${shutName(c)} : pas adossée à ses rangées voisines`);
  assert.ok(beside.every((r) => c.across <= r.across + 1e-6), `${shutName(c)} : dépasse la façade de sa voisine`);
  assert.ok(beside.some((r) => Math.abs(c.across - r.across) < 1e-6), `${shutName(c)} : en retrait de toutes ses voisines`);
  for (const q of [...rows, ...closures]) if (q !== c) assert.ok(apart(c, q) > -1e-6, `${shutName(c)} : recouvre une autre emprise`);
  // Une poche s'appuie sur la face intérieure de la barre, sans jamais atteindre son axe : la face extérieure et les bouts restent libres.
  for (const d of decks.filter((k) => k.kind === 'bar')) {
    assert.ok(apart(c, d) > -d.across, `${shutName(c)} : dépasse l'axe de la barre ${d.id}`);
    for (const e of [-1, 1]) for (const [u, v] of [[e * (d.along + 0.3), 0], [e * (d.along - 0.5), d.across + 0.3], [e * (d.along - 0.5), -d.across - 0.3]]) {
      assert.ok(!inside(c, d.x + d.dx * u - d.dz * v, d.z + d.dz * u + d.dx * v), `${shutName(c)} : couvre un bout de la barre ${d.id}`);
    }
  }
}
// Les fonds d'allée fermés se voient : une ligne de flotteurs sur leur face, qui suit la marée et se pose sans s'enfoncer.
const lines = plugs.filter((c) => c.kind === 'end');
for (const c of lines) {
  const mine = floats.filter((f) => Math.abs(Math.abs((f.z - c.z) * c.dx - (f.x - c.x) * c.dz) - c.across) < 1e-6 && Math.abs((f.x - c.x) * c.dx + (f.z - c.z) * c.dz) <= c.along + 1e-6);
  assert.ok(mine.length >= 2, `${shutName(c)} : ${mine.length} flotteurs`);
  const at = mine.map((f) => (f.x - c.x) * c.dx + (f.z - c.z) * c.dz).sort((a, b) => a - b);
  // La ligne barre toute la partie en eau : chaque bout est au bout de la fermeture ou au ras d'un ponton, jamais dessus.
  for (const f of mine) assert.ok(!docks.solid(f.x, f.z) && !boats.some((k) => inside(k.rect, f.x, f.z)), `${shutName(c)} : un flotteur sur un ponton ou dans un bateau`);
  for (const end of [at[0], at.at(-1)]) {
    const [x, z] = [c.x + c.dx * end + c.dz * c.side * -c.across, c.z + c.dz * end + c.dx * c.side * c.across];
    assert.ok(Math.abs(Math.abs(end) - c.along) < 1e-6 || docks.touch(x, z, 0.6), `${shutName(c)} : la ligne ne va pas d'un bord à l'autre`);
  }
  for (let i = 1; i < at.length; i++) assert.ok(at[i] - at[i - 1] <= 1.5, 'flotteurs trop espacés pour se lire comme une ligne');
}
// Les cinq allées fermées : une ligne droite entre les points convenus, visible d'un bord à l'autre.
const CLOSED = ['D-E', 'E-F', 'F-G', 'J-K', 'K-L'];
assert.deepEqual(SHUT.map((l) => l.name), CLOSED);
assert.deepEqual(walls.map((w) => w.lane), CLOSED);
const endsOf = (w) => [[w.x - w.dx * w.along, w.z - w.dz * w.along], [w.x + w.dx * w.along, w.z + w.dz * w.along]];
const pathOf = (id) => PONTOONS.find((q) => q.id === id).path;
harbour.touch(0, 0, 0, HIGH);
for (const w of walls) {
  const [a, b] = endsOf(w);
  const mine = floats.filter((f) => f.lane === w.lane);
  // Ni bateau, ni rangée dessus ; elle ne couvre pas la face extérieure des barres en T.
  assert.ok(!boats.some((k) => apart(k.rect, w) < MARGIN), `${shutName(w)} : un bateau dessus`);
  assert.ok(w.across * 2 <= 1 + 1e-9 && w.across * 2 >= 0.9, `${shutName(w)} : une ligne, pas une zone`);
  // Le côté du large est bien dehors : de là, on voit l'avant-port.
  const out = [w.x - w.dz * w.side * 6, w.z + w.dx * w.side * 6];
  assert.ok(!berthed0().solid(...out) && !docks0().solid(...out) && !harbour.solid(...out), `${shutName(w)} : pas d'eau libre devant`);
  // Des flotteurs sur toute la partie en eau, jamais sur un ponton, ni plus espacés que 2 m.
  assert.ok(mine.length >= 8, `${shutName(w)} : ${mine.length} flotteurs`);
  const at = mine.map((f) => (f.x - w.x) * w.dx + (f.z - w.z) * w.dz).sort((p, q) => p - q);
  for (const f of mine) assert.ok(Math.abs((f.z - w.z) * w.dx - (f.x - w.x) * w.dz) < 1e-6 && !docks0().solid(f.x, f.z), `${shutName(w)} : un flotteur hors de la ligne ou sur un ponton`);
  for (let i = 1; i < at.length; i++) assert.ok(at[i] - at[i - 1] <= 2, `${shutName(w)} : flotteurs trop espacés pour se lire comme une ligne`);
  const first = [w.x + w.dx * at[0], w.z + w.dz * at[0]];
  // D'un bord à l'autre : le premier flotteur est au ras du ponton d'où part la ligne, le dernier au ras du ponton ou de la digue où elle finit.
  assert.ok((at[0] + w.along <= 2 || docks0().touch(...first, 2.5)) && (w.along - at.at(-1) <= 2 || docks0().touch(w.x + w.dx * at.at(-1), w.z + w.dz * at.at(-1), 2.5) || harbour.solid(w.x + w.dx * (at.at(-1) + 2), w.z + w.dz * (at.at(-1) + 2)) || floor(w.x + w.dx * (at.at(-1) + 2), w.z + w.dz * (at.at(-1) + 2)) > HIGH - 0.5), `${shutName(w)} : la ligne de flotteurs s'arrête avant le bord`);
  if (w.lane === 'D-E') {
    // Tracé A : du dernier coude de E, au bout, perpendiculaire à E, jusqu'à la digue.
    assert.deepEqual(a, pathOf('castero-e')[2]);
    assert.deepEqual(a, [1878, 2664]);
    const [p, q] = [pathOf('castero-e')[1], pathOf('castero-e')[2]];
    assert.ok(Math.abs(w.dx * (q[0] - p[0]) + w.dz * (q[1] - p[1])) < 1e-9, 'la ligne D-E est perpendiculaire à E');
    assert.ok(harbour.solid(...b), 'la ligne D-E va jusque dans la digue');
    assert.ok(w.along * 2 > 25 && w.along * 2 < 40);
  }
  if (w.lane === 'E-F') { assert.deepEqual(a, pathOf('castero-e')[3]); assert.deepEqual(b, pathOf('castero-f-bar')[0]); }
  if (w.lane === 'F-G') { assert.deepEqual(a, pathOf('castero-f-bar')[2]); assert.deepEqual(b, pathOf('castero-g-bar')[0]); }
  // De la barre de J à la barre de K, puis de la barre de K au bout de L.
  if (w.lane === 'J-K') { assert.deepEqual(a, pathOf('castero-j-bar')[2]); assert.deepEqual(b, pathOf('castero-k-bar')[0]); }
  if (w.lane === 'K-L') { assert.deepEqual(a, pathOf('castero-k-bar')[2]); assert.deepEqual(b, pathOf('castero-l').at(-1)); }
}
// Le passage derrière la racine de H et I : pontoons.data.js y signale une liaison non recensée (OpenStreetMap 810560753), absente du jeu.
// Une ligne de flotteurs le ferme, de la racine à l'accès du quai. Ni ponton dessiné, ni donnée ajoutée.
assert.equal(cuts.length, 1);
assert.match(PONTOONS.find((q) => q.id === 'castero-i').notes, /810560753/);
assert.ok(!PONTOONS.some((q) => q.osm === 810560753), 'la liaison non recensée ne doit pas devenir un ponton');
for (const w of cuts) {
  const [a, b] = endsOf(w);
  assert.deepEqual(a, pathOf(LINK.from[0])[LINK.from[1]]);
  assert.deepEqual(a, pathOf('castero-i')[0], 'H et I partent de la même racine');
  const quay = pathOf('castero-quay');
  const onQuay = quay.slice(1).some((q, i) => { const p = quay[i]; const n = Math.hypot(q[0] - p[0], q[1] - p[1]); const t = ((b[0] - p[0]) * (q[0] - p[0]) + (b[1] - p[1]) * (q[1] - p[1])) / n; return t > -1e-6 && t < n + 1e-6 && Math.abs((b[0] - p[0]) * (q[1] - p[1]) - (b[1] - p[1]) * (q[0] - p[0])) / n < 1e-6; });
  assert.ok(onQuay, "la ligne du passage finit sur l'accès du quai");
  assert.ok(w.along * 2 > 10 && w.along * 2 < 20, 'la ligne du passage fait la longueur de la liaison signalée, à quelques mètres près');
  assert.ok(w.across * 2 <= 1 + 1e-9 && w.across * 2 >= 0.9, `${shutName(w)} : une ligne, pas une zone`);
  assert.ok(!boats.some((k) => apart(k.rect, w) < MARGIN), `${shutName(w)} : un bateau dessus`);
  const mine = floats.filter((f) => f.lane === w.lane);
  assert.ok(mine.length >= 4, `${shutName(w)} : ${mine.length} flotteurs`);
  const at = mine.map((f) => (f.x - w.x) * w.dx + (f.z - w.z) * w.dz).sort((p, q) => p - q);
  for (const f of mine) assert.ok(Math.abs((f.z - w.z) * w.dx - (f.x - w.x) * w.dz) < 1e-6 && !docks0().solid(f.x, f.z), `${shutName(w)} : un flotteur hors de la ligne ou sur un ponton`);
  for (let i = 1; i < at.length; i++) assert.ok(at[i] - at[i - 1] <= 2, `${shutName(w)} : flotteurs trop espacés pour se lire comme une ligne`);
}
assert.equal(floats.length, [...lines, ...walls, ...cuts].reduce((n, c) => n + floats.filter((f) => inside(c, f.x, f.z, 1e-6)).length, 0), 'un flotteur hors de toute fermeture');
for (const tide of TIDES_ALL()) for (const f of floats) {
  const y = afloat(f, tide);
  assert.ok(y >= 0 && y - 0.12 >= floor(f.x, f.z) - tide - 1e-9, 'un flotteur sous le fond');
  // Là où il y a de l'eau, il flotte ; au pied de la digue, que la mer découvre, il repose sur le fond.
  if (floor(f.x, f.z) - tide < -0.12) assert.equal(y, 0, 'un flotteur doit flotter');
  else assert.ok(f.lane === 'D-E' || tide < 0, 'un flotteur à sec hors du pied de la digue');
}
assert.equal(fleet.floats.count, floats.length);
assert.ok(fleet.floats.isInstancedMesh && !fleet.floats.castShadow, 'flotteurs : un seul objet, sans ombre portée');
fleet.setTide(LOW);
floats.forEach((f, i) => assert.ok(Math.abs(fleet.floats.instanceMatrix.array[i * 16 + 13] - afloat(f, LOW)) < 1e-5 && Math.abs(fleet.floats.instanceMatrix.array[i * 16 + 12] - (f.x - CX)) < 1e-3));
fleet.update(AT.school);
assert.ok(!fleet.floats.visible, "de l'école, les flotteurs ne sont pas dessinés");

// Un J/80 lancé droit sur une rangée s'arrête au bord, et le jeu le dit.
{
  const target = open.reduce((a, r) => (r.along > a.along ? r : a));
  // Départ au milieu du chenal que la rangée laisse devant elle : plus loin, on partirait dans la rangée d'en face.
  const out = { x: target.x - target.dz * target.side * (target.across + CHANNEL / 2), z: target.z + target.dx * target.side * (target.across + CHANNEL / 2) };
  assert.ok(!berthed.solid(out.x, out.z) && !berthed.touch(out.x, out.z, 4));
  const course = freeWaters(def);
  course.shore.tide = 0;
  const wind = new Wind();
  const toward = Math.atan2(target.x - out.x, -(target.z - out.z));
  wind.set(((toward * 180) / Math.PI + 180 + 110) % 360, 12, 0.3); // vent de travers
  const s = createBoatState({ cls: 'j80', x: out.x - CX, z: out.z - CZ, heading: toward, windDir: wind.dir });
  let said = 0;
  const race = new FreeSail(course, [createRacer(s, { name: 'Vous', look: {} })], (t, e) => { if (t === 'berth' && e.moored) said++; });
  const sim = new Simulation({ wind, race, pilots: [{ update: () => { s.heading = toward; } }] });
  race.harbour.touch(0, 0, 0, 0);
  race.start();
  const { circles } = CLASSES.j80;
  let deep = 0;
  for (let i = 0; i < 30 * 40; i++) {
    sim.update(1 / 30);
    for (const o of circles) {
      const [x, z] = [s.x + CX + Math.sin(s.heading) * o, s.z + CZ - Math.cos(s.heading) * o];
      for (const b of boats) if (inside(b.rect, x, z)) deep++;
    }
  }
  assert.ok(said > 0, "le J/80 n'a pas touché la rangée visée");
  assert.equal(deep, 0, 'le J/80 est entré dans un bateau amarré');
}

// --- 5. Passages libres ---

/** Distance d'un point à la rangée la plus proche (m). */
const toRow = (x, z) => { const p = berthed.touch(x, z, 500); return p ? (p.inside ? -p.d : p.d) : Infinity; };
// L'arrivée de « De port en port » (un cercle de 22 m), la passe, son approche et le départ des allées restent dégagés.
for (const [name, x, z, clear] of [['arrivée de la balade', 2046, 2778, 22 + 30], ['passe', 2074, 2723, 100], ['approche', 2092, 2640, 100], ["départ dans l'avant-port", 2015, 2805, 20]]) {
  assert.ok(toRow(x, z) > clear, `${name} : une rangée à ${toRow(x, z).toFixed(0)} m, pour ${clear} m voulus`);
}
// Entre deux rangées qui se font face, ou entre une rangée et le ponton, le quai ou la digue d'en face, le chenal reste libre.
// Un angle rentrant de ponton, où deux rangées se rejoignent, n'est pas un passage : il n'est pas compté.
let narrow = Infinity;
let narrowAt = '';
const normal = (r) => [-r.dz * r.side, r.dx * r.side];
for (const r of [...open, ...plugs]) for (let k = 0; k <= 20; k++) {
  const s = (k / 10 - 1) * (r.along - 0.2);
  const [nx, nz] = normal(r);
  const edge = [r.x + r.dx * s + nx * r.across, r.z + r.dz * s + nz * r.across];
  for (let t = 0.25; t < CHANNEL + 15; t += 0.25) {
    const [x, z] = [edge[0] + nx * t, edge[1] + nz * t];
    const row = [...rows, ...closures].find((q) => q !== r && inside(q, x, z));
    const deck = decks.find((d) => inside(d, x, z));
    if (!row && !deck && !harbour.solid(x, z)) continue;
    // Angle : une emprise qui ne fait pas face, le ponton de la rangée, ou un ponton que le regard longe au lieu de le croiser (barre en T, ponton voisin d'un fond d'allée).
    const corner = row ? normal(row)[0] * nx + normal(row)[1] * nz > -0.5 : !!deck && (deck.id === r.pontoon || Math.abs(nx * deck.dx + nz * deck.dz) > 0.5);
    if (!corner && t < narrow) [narrow, narrowAt] = [t, `${r.kind ? shutName(r) : `rangée de ${letter(r.pontoon)} ${r.side < 0 ? 'gauche' : 'droite'}`}, en ${edge.map((v) => v.toFixed(1))}, face à ${row ? (row.kind ? shutName(row) : `une rangée de ${letter(row.pontoon)}`) : deck ? `ponton ${deck.id}` : 'un ouvrage'}`];
    break;
  }
}
assert.ok(narrow >= CHANNEL, `une allée ne laisse que ${narrow} m d'eau devant une rangée, pour ${CHANNEL} m voulus : ${narrowAt}`);

lap('disposition, dessin, marée, fermetures');
// Les trois allées restées ouvertes (G-H, H-I, I-J) : de l'avant-port au fond, demi-tour, et retour en 480 s au plus, le barreur voyant
// les bateaux amarrés comme les autres obstacles. Par défaut : le J/80 par les quatre vents à mi-marée (tests/lanes.mjs y fait passer les
// autres bateaux, par tirage). COMPLET=1 : les sept bateaux, par quatre vents et à trois marées.
// Seuls cas écartés, et listés : pas assez d'eau pour le bateau (tirant d'eau + 0,3 m en chaque point de la route, comme tests/lanes.mjs).
// Aucun cas n'est écarté pour avoir déjà échoué en 1.13.0 sans bateaux amarrés : il n'y en a pas.
const ALL = ['optimist', 'fusion', 'topaz', 'j80', 'birdyfish', 'paddle', 'kayak'];
const EVERY = !!process.env.COMPLET;
const LANES = {
  'G-H': [[1985, 2755], [1945, 2740], [1893, 2767], [1793, 2833]],
  'H-I': [[1995, 2775], [1977, 2780], [1914, 2807], [1825, 2853]],
  'I-J': [[2005, 2830], [1985, 2836], [1913, 2856], [1842, 2884]],
};
const LANE_LIMIT = 480; // s
const laneCases = [];
for (const [name] of Object.entries(LANES)) {
  if (EVERY) for (const cls of ALL) for (const tide of TIDES_ALL()) for (const from of [0, 90, 180, 270]) laneCases.push([cls, name, from, tide]);
  else for (const from of [0, 90, 180, 270]) laneCases.push(['j80', name, from, 0]);
}
let [tours, bumps, slow] = [0, 0, 0];
const laneDry = [];
for (const [cls, name, from, tide] of laneCases) {
  const lane = LANES[name];
  const course = freeWaters(def);
  course.shore.tide = tide;
  if (lane.some(([x, z]) => course.shore.depth(x - CX, z - CZ) < CLASSES[cls].draft + 0.3)) { laneDry.push(`${cls} ${name} à ${tide} m`); continue; }
  const wind = new Wind();
  wind.set(from, 10, 0.3);
  const s = createBoatState({ cls, x: 2015 - CX, z: 2805 - CZ, heading: wind.dir + 1.4, windDir: wind.dir });
  let hits = 0;
  const race = new FreeSail(course, [createRacer(s, { name: 'Vous', look: {} })], (t, e) => { if (t === 'berth' && e.moored) hits++; });
  // Le barreur voit les bateaux amarrés comme les autres obstacles.
  const seenWalls = [race.harbour, race.docks, race.berthed];
  const rank = (p) => (p ? (p.inside ? -1 : p.d) : Infinity);
  const seen = Object.create(race, { harbour: { value: {
    cx: race.harbour.cx, cz: race.harbour.cz,
    touch: (...a) => seenWalls.map((w) => w.touch(...a)).reduce((p, q) => (rank(q) < rank(p) ? q : p)),
    solid: (x, z) => race.harbour.solid(x, z) || race.docks.solid(x, z) || race.berthed.solid(x, z),
  } } });
  const route = [...lane, ...lane.slice(0, -1).reverse()];
  const pilot = new PassPilot(seen, route, route.map(() => 9));
  const sim = new Simulation({ wind, race, pilots: [{ update: (dt) => pilot.update(s, dt) }] });
  race.harbour.touch(0, 0, 0, tide);
  race.start();
  while (!pilot.done && race.time < LANE_LIMIT) sim.update(1 / 30);
  assert.ok(pilot.done, `${cls}, allée ${name}, vent ${from}°, marée ${tide} : arrêté au point ${pilot.index} sur ${route.length}`);
  tours++;
  bumps += hits;
  slow = Math.max(slow, race.time);
}
assert.ok(tours >= (EVERY ? 150 : 12), `${tours} allers-retours seulement`);
if (EVERY) assert.ok(laneDry.every((d) => d.endsWith(`${LOW} m`)), "une allée ouverte n'est à sec qu'à marée basse");

lap('allées ouvertes');
// --- 5 bis. Accès : ce que l'on atteint depuis l'avant-port, ce qui reste fermé, et où partent les sorties ---
// La darse est découpée en cases de 0,5 m ; on la remplit de proche en proche depuis l'avant-port, sans jamais passer en diagonale.
const OUTER = [2046, 2778]; // avant-port : arrivée de la balade « De port en port » (outings.js)
const BOX = [1660, 2600, 2200, 3150]; // Castéro et le Porigo
const CELL = 0.5;
const [GW, GH] = [Math.round((BOX[2] - BOX[0]) / CELL), Math.round((BOX[3] - BOX[1]) / CELL)];
const cellOf = (x, z) => (x < BOX[0] || z < BOX[1] || x >= BOX[2] || z >= BOX[3] ? -1 : Math.floor((z - BOX[1]) / CELL) * GW + Math.floor((x - BOX[0]) / CELL));
const [WATER, HARD, REACHED] = [0, 1, 2];
/** État de chaque case : eau non atteinte, obstacle, ou eau atteinte. `water` : eau voulue (m) ; `hull` : rayon de coque (m) ; `solids` : obstacles. */
const layers = new Map(); // chaque obstacle n'est lu qu'une fois par case
function layer(key, test) {
  if (!layers.has(key)) {
    const grid = new Float32Array(GW * GH);
    for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) grid[j * GW + i] = +test(BOX[0] + (i + 0.5) * CELL, BOX[1] + (j + 0.5) * CELL);
    layers.set(key, grid);
  }
  return layers.get(key);
}
function flood(tide, water, hull, solids) {
  harbour.touch(0, 0, 0, tide);
  const bed = layer('fond', floor);
  const grids = solids.map((w) => layer(w === harbour ? `ouvrages ${tide}` : w === docks ? 'pontons' : 'emprises', (x, z) => w.solid(x, z)));
  const hard = new Uint8Array(GW * GH);
  for (let c = 0; c < GW * GH; c++) if (bed[c] > tide - water || grids.some((g) => g[c])) hard[c] = HARD;
  let state = hard;
  const n = Math.round(hull / CELL);
  if (n) {
    state = new Uint8Array(GW * GH);
    for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) if (hard[j * GW + i]) for (let a = -n; a <= n; a++) for (let b = -n; b <= n; b++) {
      const [u, v] = [i + a, j + b];
      if (a * a + b * b <= n * n && u >= 0 && v >= 0 && u < GW && v < GH) state[v * GW + u] = HARD;
    }
  }
  const start = cellOf(...OUTER);
  assert.equal(state[start], WATER, "l'avant-port doit être en eau");
  const queue = [start];
  state[start] = REACHED;
  while (queue.length) {
    const c = queue.pop();
    const [i, j] = [c % GW, Math.floor(c / GW)];
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const [u, v] = [i + a, j + b];
      if (u < 0 || v < 0 || u >= GW || v >= GH || state[v * GW + u] !== WATER) continue;
      state[v * GW + u] = REACHED;
      queue.push(v * GW + u);
    }
  }
  return state;
}
const stateAt = (grid, x, z) => { const c = cellOf(x, z); return c < 0 ? -1 : grid[c]; };
// 1. À pleine mer, un simple point : c'est le cas le plus favorable à une entrée.
const sea = flood(HIGH, 0.05, 0, [harbour, docks, berthed]);
const seaBare = flood(HIGH, 0.05, 0, [harbour, docks]); // sans bateaux amarrés ni fermetures : l'état de la 1.13.0
const facing = (r, d) => [r.x - r.dz * r.side * (r.across + d), r.z + r.dx * r.side * (r.across + d)];
// Devant chaque rangée d'une allée fermée, l'eau n'est pas atteinte ; devant chaque rangée ouverte, elle l'est.
for (const r of rows) assert.equal(stateAt(sea, ...facing(r, 1)), r.shut ? WATER : REACHED, `rangée de ${letter(r.pontoon)} ${r.side < 0 ? 'gauche' : 'droite'} : ${r.shut ? 'on peut y entrer' : 'on ne peut plus y aller'}`);
// L'eau retirée au joueur : les cinq allées fermées, et rien d'autre qu'un recoin où aucune coque n'entrait.
const lost = new Uint8Array(GW * GH);
for (let c = 0; c < GW * GH; c++) if (sea[c] === WATER && seaBare[c] === REACHED) lost[c] = 1;
const zones = [];
for (let c = 0; c < GW * GH; c++) {
  if (lost[c] !== 1) continue;
  const zone = { cells: 0, lanes: new Set(), x: 0, z: 0 };
  const queue = [c];
  lost[c] = 2;
  while (queue.length) {
    const k = queue.pop();
    const [i, j] = [k % GW, Math.floor(k / GW)];
    zone.cells++;
    zone.x += BOX[0] + (i + 0.5) * CELL;
    zone.z += BOX[1] + (j + 0.5) * CELL;
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const q = (j + b) * GW + i + a;
      if (i + a >= 0 && j + b >= 0 && i + a < GW && j + b < GH && lost[q] === 1) { lost[q] = 2; queue.push(q); }
    }
  }
  zones.push(zone);
}
const laneArea = new Map();
for (const lane of SHUT) {
  // Chaque allée fermée est une seule zone, d'un seul tenant, devant toutes ses rangées.
  const mine = rows.filter((r) => r.shut && lane.sides.some(([id, side]) => id === r.pontoon && side === r.side));
  assert.ok(mine.length >= 2, `allée ${lane.name} : ${mine.length} rangées`);
  const seed = cellOf(...facing(mine[0], 1));
  assert.equal(lost[seed], 2);
  // Marque la zone de cette allée en la reparcourant depuis sa première rangée.
  const tag = 10 + SHUT.indexOf(lane);
  const queue = [seed];
  lost[seed] = tag;
  let cells = 0;
  while (queue.length) {
    const k = queue.pop();
    cells++;
    const [i, j] = [k % GW, Math.floor(k / GW)];
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const q = (j + b) * GW + i + a;
      if (i + a >= 0 && j + b >= 0 && i + a < GW && j + b < GH && lost[q] === 2) { lost[q] = tag; queue.push(q); }
    }
  }
  laneArea.set(lane.name, cells * CELL * CELL);
  for (const r of mine) assert.equal(lost[cellOf(...facing(r, 1))], tag, `allée ${lane.name} : une rangée hors de sa zone`);
  assert.ok(laneArea.get(lane.name) > 1000, `allée ${lane.name} : ${laneArea.get(lane.name)} m² fermés seulement`);
}
// Ce qui reste hors des cinq allées : des recoins entre une emprise et un ponton, trop petits pour une coque et où l'on n'entrait pas.
assert.equal(zones.filter((zone) => [...laneArea.values()].includes(zone.cells * CELL * CELL)).length, SHUT.length, 'chaque allée fermée est une zone à part');
// Et pour une coque : la plus petite (0,4 m de rayon pour le paddle, arrondi à une case), à pleine mer, avec et sans bateaux amarrés.
const smallSea = flood(HIGH, 0.05, 0.5, [harbour, docks, berthed]);
const smallBare = flood(HIGH, 0.05, 0.5, [harbour, docks]);
const shutOff = new Uint8Array(GW * GH);
for (let c = 0; c < GW * GH; c++) if (smallSea[c] === WATER && smallBare[c] === REACHED && lost[c] < 10) shutOff[c] = 1;
const dead = [];
for (let c = 0; c < GW * GH; c++) {
  if (shutOff[c] !== 1) continue;
  const part = { cells: 0, x: 0, z: 0 };
  const queue = [c];
  shutOff[c] = 2;
  while (queue.length) {
    const k = queue.pop();
    const [i, j] = [k % GW, Math.floor(k / GW)];
    part.cells++;
    part.x += BOX[0] + (i + 0.5) * CELL;
    part.z += BOX[1] + (j + 0.5) * CELL;
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const q = (j + b) * GW + i + a;
      if (i + a >= 0 && j + b >= 0 && i + a < GW && j + b < GH && shutOff[q] === 1) { shutOff[q] = 2; queue.push(q); }
    }
  }
  dead.push({ area: part.cells * CELL * CELL, x: part.x / part.cells, z: part.z / part.cells });
}
dead.sort((p, q) => q.area - p.area);
// Hors des cinq allées, une petite coque ne perd que des culs-de-sac plus étroits que le seuil des creux, où elle ne tournait pas :
// le plus grand est le bout de la bande entre le quai et son ponton d'accès, au pied de K (2,5 m de large).
assert.ok(dead.every((d) => d.area < 25) && dead.reduce((n, d) => n + d.area, 0) < 50, `eau retirée à une petite coque hors des allées fermées : ${dead.map((d) => `${d.area} m² en ${d.x.toFixed(0)}, ${d.z.toFixed(0)}`).join(' ; ')}`);
// 2. À mi-marée, une coque de 1,5 m de rayon et 0,5 m d'eau : ce qui doit rester atteignable l'est vraiment, pas seulement par un point.
const hullSea = flood(0, 0.5, 1.5, [harbour, docks, berthed]);
const deckOf = (id) => decks.filter((d) => d.id === id);
const beside = (d, side, off) => [d.x - d.dz * side * (d.across + off), d.z + d.dx * side * (d.across + off)];
const reachable = {};
// Le ponton de la digue ouest, des deux côtés.
for (const d of deckOf('castero-breakwater')) for (const side of [-1, 1]) reachable[`ponton de la digue ouest, ${side < 0 ? 'gauche' : 'droite'}`] = beside(d, side, 3);
// L'extérieur de chaque barre du bout : le côté opposé au ponton qu'elle termine.
for (const id of ['f', 'g', 'h', 'i', 'j', 'k']) {
  const main = deckOf(`castero-${id}`).sort((p, q) => q.along - p.along)[0];
  deckOf(`castero-${id}-bar`).forEach((bar, n) => {
    const out = Math.sign((bar.x - main.x) * -bar.dz + (bar.z - main.z) * bar.dx);
    reachable[`extérieur de la barre de ${id.toUpperCase()}, tronçon ${n + 1}`] = beside(bar, out, 3);
  });
}
// Le côté de L qui donne vers le Mané : devant chacune de ses rangées ouvertes.
const lOpen = open.filter((r) => r.pontoon === 'castero-l');
assert.ok(lOpen.length >= 2 && lOpen.every((r) => r.side === 1), 'L garde ses rangées ouvertes du côté du Mané');
lOpen.forEach((r, n) => { reachable[`L côté Mané, rangée ${n + 1}`] = facing(r, 3); });
// Les deux côtés du passage fermé derrière la racine de H et I : le fond de G-H et celui de I-J, sans piège.
for (const w of cuts) for (const side of [-1, 1]) reachable[`passage fermé, côté ${side < 0 ? 'I-J' : 'G-H'}`] = beside(w, side, 3);
for (const [what, at] of Object.entries(reachable)) assert.equal(stateAt(hullSea, ...at), REACHED, `${what} : plus atteignable depuis l'avant-port (${at.map((v) => v.toFixed(0))})`);
assert.equal(Object.keys(reachable).length, 2 + 12 + lOpen.length + 2);
{
  // Le côté G-H de la ligne du passage est bien dans le fond de G-H, l'autre dans celui de I-J.
  const [w] = cuts;
  const g = decks.filter((d) => d.id === 'castero-g').sort((p, q) => q.along - p.along)[0];
  const j = decks.filter((d) => d.id === 'castero-j').sort((p, q) => q.along - p.along)[0];
  const near = (p, d) => Math.hypot(p[0] - d.x, p[1] - d.z);
  assert.ok(near(beside(w, 1, 3), g) < near(beside(w, -1, 3), g) && near(beside(w, -1, 3), j) < near(beside(w, 1, 3), j));
}
// 3. Départs, balades et reprises : jamais dans une zone fermée, ni dans une emprise.
const shutAt = (x, z) => berthed.solid(x, z) || stateAt(sea, x, z) === WATER;
let startsSeen = 0;
for (const [id, d] of Object.entries(COURSES)) {
  // Seuls les parcours tracés sur la vraie côte partagent le repère du port.
  if (d.place !== 'kerbourgnec') continue;
  const [cx, cz] = d.center;
  const course = freeWaters(d);
  for (const count of [1, 6]) for (let seed = 1; seed <= 8; seed++) {
    let t = seed * 2654435761 % 4294967296;
    const rng = () => { t = (t * 1664525 + 1013904223) % 4294967296; return t / 4294967296; };
    for (const g of startGrid(course, count, rng)) {
      assert.ok(!shutAt(g.x + cx, g.z + cz), `parcours ${id} : un départ dans une zone fermée, en ${(g.x + cx).toFixed(0)}, ${(g.z + cz).toFixed(0)}`);
      startsSeen++;
    }
  }
}
assert.ok(startsSeen >= 100);
let outingPoints = 0;
for (const o of Object.values(OUTINGS)) for (const [x, z] of o.route) {
  assert.ok(!shutAt(x, z), `balade ${o.id} : un point de passage dans une zone fermée, en ${x}, ${z}`);
  outingPoints++;
}
// La seule balade qui entre au port finit dans l'avant-port, en eau atteinte par une coque.
assert.deepEqual(OUTINGS.haliguen.route.at(-1), OUTER);
assert.equal(stateAt(hullSea, ...OUTER), REACHED);
assert.ok(OUTINGS.haliguen.route.filter(([x, z]) => cellOf(x, z) >= 0).every(([x, z]) => stateAt(sea, x, z) === REACHED));
// Une reprise rejoue le même départ : le jeu ne garde aucune position de bateau d'une partie à l'autre.
const gameSource = readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
assert.match(gameSource, /restart: \(\) => this\.start\(this\.mode, this\.outing\?\.id\)/, 'la reprise ne rejoue plus le départ');
const storeSource = readFileSync(new URL('../src/store.js', import.meta.url), 'utf8');
assert.ok(!/heading|\bx:|\bz:/.test(storeSource), 'le profil garde une position de bateau');

lap('accès');
// --- 6. Pontons ET bateaux amarrés actifs : chocs, appuis et dégagements, avec les sept bateaux du joueur ---
// Mêmes lancers, mêmes marées et même répartition que tests/docks.mjs, qui éprouve les pontons seuls.

const PLAYERS = process.argv.length > 2 ? process.argv.slice(2) : ALL;
const TIDES = [LOW, 0, HIGH];
const RELEASE = 30; // dégagement (s)
// Les rangées des allées fermées sont derrière une ligne que rien ne franchit (5 bis) : on éprouve les rangées ouvertes, toutes les
// fermetures, et l'envers de chaque ligne (côté allée pour une ligne d'allée, côté I-J pour celle du passage).
const backs = [...walls, ...cuts].map((w) => ({ ...w, side: -w.side, back: w }));
const pieces = [...open, ...closures, ...backs];
/** La ligne D-E et celle du passage se jouent des deux côtés, aux trois marées, pour chaque bateau ; le reste, une marée tournante, comme à l'essai. */
const always = (r) => (r.back ?? r).lane === 'D-E' || (r.back ?? r).kind === 'link';

/** Une sortie, pontons et bateaux amarrés actifs ; positions dans le repère de l'école. `slip` : vitesse donnée au départ (m/s). */
function sail(cls, tide, [x, z], heading, from, knots, slip, control) {
  const course = freeWaters(def);
  course.shore.tide = tide;
  const wind = new Wind();
  wind.set((((from * 180) / Math.PI) % 360 + 360) % 360, knots, 0.5);
  const s = createBoatState({ cls, x: x - CX, z: z - CZ, heading, windDir: wind.dir });
  if (slip) addWorldVelocity(s, Math.sin(heading) * slip, -Math.cos(heading) * slip);
  const run = { s, hits: 0, moored: 0, dock: 0, shut: new Set(), inside: 0 };
  const race = (run.race = new FreeSail(course, [createRacer(s, { name: 'Vous', look: {} })], (t, e) => { if (t !== 'berth') return; run.hits++; if (e.moored) run.moored++; if (e.dock) run.dock++; if (e.shut) run.shut.add(e.shut); }));
  assert.ok(race.docks && race.berthed, 'pontons et bateaux amarrés doivent être actifs');
  const sim = new Simulation({ wind, race, pilots: [{ update: (dt) => (s.capsized ? startRighting(s) : control(s, run, dt)) }] });
  race.start();
  const { circles, radius } = CLASSES[cls];
  run.step = () => {
    sim.update(1 / 30);
    // Aucun point de l'axe de la coque, d'un bout à l'autre, n'entre dans un ponton, une rangée ou une fermeture.
    const end = circles.at(-1) + radius - 0.25;
    for (let k = -6; k <= 6; k++) {
      const [px, pz] = [s.x + CX + (Math.sin(s.heading) * end * k) / 6, s.z + CZ - (Math.cos(s.heading) * end * k) / 6];
      if (docks.solid(px, pz) || berthed.solid(px, pz)) run.inside++;
    }
  };
  return run;
}
const steer = (h) => (s) => { s.rudderInput = steerTo(s, h, 2.2); s.sheetTarget = s.optimal; };
const depth = (tide, x, z) => { const c = freeWaters(def); c.shore.tide = tide; return c.shore.depth(x - CX, z - CZ); };
const shore = new FreeSail(freeWaters(def), [createRacer(createBoatState({ cls: 'optimist', x: 0, z: 0, heading: 0, windDir: 0 }), { name: '', look: {} })], () => {});
const clear = (x, z, r) => !docks.touch(x, z, r) && !berthed.touch(x, z, r) && !shore.harbour.touch(x - CX, z - CZ, r, 0);
/** Comme `clear`, mais en ne comptant que les rangées de bateaux : l'état d'avant les fermetures. */
const nearRect = (k, x, z, r) => { const [a, b] = [Math.abs((x - k.x) * k.dx + (z - k.z) * k.dz) - k.along, Math.abs((z - k.z) * k.dx - (x - k.x) * k.dz) - k.across]; return Math.hypot(Math.max(a, 0), Math.max(b, 0)) < r; };
const clearBefore = (x, z, r) => !docks.touch(x, z, r) && !rows.some((k) => nearRect(k, x, z, r)) && !shore.harbour.touch(x - CX, z - CZ, r, 0);
/** Cap qui mène du point a au point b. */
const toward = (a, b) => Math.atan2(b[0] - a[0], a[1] - b[1]);
const rowName = (r) => `rangée ${rows.indexOf(r) + 1} (${r.pontoon.slice(-1).toUpperCase()}, ${r.side < 0 ? 'gauche' : 'droite'})`;
const name = (k) => (k.back ? `${shutName(k.back)}, à l'envers` : k.kind ? shutName(k) : rowName(k));
/** Point d'une emprise : `s` le long du ponton depuis son milieu, `o` vers le large depuis le bord du ponton. */
const onRow = (r, s, o) => [r.x + r.dx * s - r.dz * r.side * (o - r.across), r.z + r.dz * s + r.dx * r.side * (o - r.across)];

/** Milieu de la partie d'une façade qui donne sur l'eau : une fermeture appuyée sur un ponton le recouvre un peu. */
const mouth = (r) => {
  const open = [];
  for (let s = -r.along; s <= r.along; s += 0.05) if (!docks.solid(...onRow(r, s, r.across * 2 + 0.5))) open.push(s);
  return (open[0] + open.at(-1)) / 2;
};

// Chocs lancés sur chacune des rangées et sur chacune des fermetures, de face, vite et de biais une fois sur deux.
{
  const west = (list) => list.filter((k) => !PORIGO.includes(k.pontoon));
  assert.deepEqual([west(rows).length, west(open).length, west(closures).length], [50, 29, 20], 'le nombre de rangées ou de fermetures de Castéro a changé');
  assert.deepEqual([rows.length, open.length, closures.length], [67, 46, 33], 'le nombre de rangées ou de fermetures a changé');
}
const dryShots = new Set();
const struck = new Set();
const launched = new Set(); // emprises devant lesquelles une coque a pu être posée
const lineA = new Set(); // la ligne D-E, touchée par quel bateau, à quelle marée, de quel côté
const shots = [];
for (const cls of PLAYERS) {
  const { length, draft } = CLASSES[cls];
  let [hits, tried] = [0, 0];
  TIDES.forEach((tide, t) => pieces.forEach((r, k) => {
    // Par défaut : trois bateaux par emprise, chacun à une marée ; d'une emprise à l'autre, chaque bateau joue les trois marées.
    if (!EVERY && !always(r) && ((k + ALL.indexOf(cls)) % 3 !== t || (k + ALL.indexOf(cls)) % ALL.length > 2)) return;
    // Une bouche plus étroite qu'une coque en travers (fond d'allée, entre rangée et ponton) se vise dans l'axe, sans biais :
    // seule la largeur de la coque doit y tenir au départ.
    const narrow = r.along * 2 < 6;
    const far = length / 2 + 2;
    const need = narrow ? CLASSES[cls].radius + 0.3 : length / 2 + 0.3;
    // Visée au milieu de la bouche ; si la coque n'y tient pas au départ (une barre en T longe la bouche, une autre emprise la borde),
    // on se décale le long de la façade, au plus près du milieu.
    const mid = mouth(r);
    let aim = mid;
    if (depth(tide, ...onRow(r, mid, r.across * 2 + far)) >= draft + 0.3) for (let d = 0; d <= Math.min(r.along * 2, 6); d += 0.5) {
      const ok = [mid + d, mid - d].find((q) => Math.abs(q) <= r.along - 0.15 && clear(...onRow(r, q, r.across * 2 + far), need));
      if (ok !== undefined) { aim = ok; break; }
    }
    const face = onRow(r, aim, r.across * 2);
    const way = toward(onRow(r, aim, r.across * 2 + 1), face);
    const [ux, uz] = [Math.sin(way), -Math.cos(way)];
    const at = [face[0] - ux * far, face[1] - uz * far];
    if (depth(tide, ...at) < draft + 0.3) { if ((r.back ?? r).lane === 'D-E') dryShots.add(`${cls} à ${tide} m${r.back ? ", à l'envers" : ''}`); return; }
    if (!clear(...at, need)) return;
    tried++;
    launched.add(r);
    // De quel côté de l'emprise part-on ? Le centre du bateau n'en change jamais : rien ne traverse.
    const sideOf = (x, z) => Math.sign((z - r.z) * r.dx - (x - r.x) * r.dz);
    const from0 = sideOf(...at);
    const skew = narrow ? 0 : ((k + t) % 3 - 1) * 0.5;
    const run = sail(cls, tide, at, way + skew, way + 1.75, 14, 3 + ((k + t) % 2) * 3, steer(way + skew));
    for (let i = 0; i < 8 * 30; i++) {
      run.step();
      if (r.kind === 'lane' || r.kind === 'link') assert.equal(sideOf(run.s.x + CX, run.s.z + CZ), from0, `${cls}, ${name(r)}, marée ${tide} : le bateau a traversé la ligne`);
    }
    assert.equal(run.inside, 0, `${cls}, ${name(r)}, marée ${tide} : la coque entre dans une emprise ou un ponton`);
    // Arrêté par la façade : la rangée, ou la fermeture qui la prolonge.
    if (run.moored) hits++;
    // Touchée : pour une fermeture, c'est elle qui doit répondre, pas sa voisine.
    if (r.kind ? run.shut.has(r.kind) : run.moored) struck.add(r);
    if (r.lane === 'D-E' && r.kind === 'lane' && run.shut.has('lane')) lineA.add(`${cls} ${tide}${r.back ? ' envers' : ''}`);
  }));
  assert.ok(hits > tried * 0.8, `${cls} : ${hits} chocs sur ${tried}`);
  shots.push(`${cls} ${hits}/${tried}`);
}
// Toute emprise devant laquelle une coque tient est touchée. Celle qu'aucune coque n'approche, enfermée entre ses voisines, est listée.
const sealed = pieces.filter((r) => !launched.has(r));
if (PLAYERS.length === ALL.length) assert.deepEqual(pieces.filter((r) => launched.has(r) && !struck.has(r)).map(name), [], 'des rangées ou des fermetures ne sont jamais touchées');
assert.ok(sealed.every((r) => r.kind && r.kind !== 'lane' && r.kind !== 'link'), `inapprochable : ${sealed.map(name).join(' ; ')}`);

lap('chocs');
// Les barres en T (face extérieure et bouts) et les bouts de ponton restés accessibles arrêtent toujours le bateau : c'est le ponton
// qui répond. Une visée d'où une coque ne peut plus venir (derrière une ligne, dans une emprise, sur le départ d'une ligne) est
// listée comme fermée ; les autres doivent toutes être touchées.
const reached = new Set();
const shutEnds = [];
const BARS = PONTOONS.filter((q) => q.kind === 'bar' && BERTHED.includes(q.on));
assert.deepEqual(BARS.map((q) => q.id), ['castero-f-bar', 'castero-g-bar', 'castero-h-bar', 'castero-i-bar', 'castero-j-bar-inner', 'castero-j-bar', 'castero-k-bar']);
const ends = BERTHED.flatMap((id) => {
  const letter = id.slice(-1).toUpperCase();
  // Une barre a deux tronçons, de part et d'autre du ponton qu'elle termine : une visée au milieu de chacun, côté large, et une à chaque vrai bout.
  const main = decks.filter((d) => d.id === id).sort((a, b) => b.along - a.along)[0];
  const list = [];
  for (const q of BARS.filter((k) => k.on === id)) {
    const title = q.id.endsWith('inner') ? `barre intermédiaire de ${letter}` : `barre de ${letter}`;
    const before = list.length;
    for (const bar of decks.filter((d) => d.id === q.id)) {
      // Côté large de la barre : à l'opposé du ponton qu'elle termine.
      const out = Math.sign((bar.x - main.x) * -bar.dz + (bar.z - main.z) * bar.dx);
      list.push({ name: `${title}, face extérieure`, x: bar.x, z: bar.z, nx: -bar.dz * out, nz: bar.dx * out, gap: bar.across });
      for (const e of [-1, 1]) {
        const tip = [bar.x + bar.dx * bar.along * e, bar.z + bar.dz * bar.along * e];
        if (decks.some((d) => d !== bar && inside(d, tip[0] + bar.dx * e * 0.3, tip[1] + bar.dz * e * 0.3))) continue; // la jonction des deux tronçons, pas un bout
        list.push({ name: `${title}, bout ${bar.dz * e < 0 ? 'nord' : 'sud'}`, x: tip[0], z: tip[1], nx: bar.dx * e, nz: bar.dz * e, gap: 0 });
      }
    }
    assert.equal(list.length - before, 4, `${title} : deux faces et deux bouts attendus`);
  }
  // Le bout nu du ponton, entre la dernière rangée et la barre, de chaque côté, s'il n'est pas fermé.
  for (const side of [-1, 1]) {
    // Seulement les rangées du grand tronçon : celles d'un autre tronçon (L tourne après le sien) se projetteraient au-delà de son bout.
    const last = rows.filter((r) => r.pontoon === id && r.side === side && Math.abs(r.dx * main.dx + r.dz * main.dz) > 0.99).map((r) => (r.x - main.x) * main.dx + (r.z - main.z) * main.dz + r.along).reduce((a, b) => Math.max(a, b), -Infinity);
    if (last === -Infinity) continue; // pas de bateaux de ce côté
    const s = (last + main.along) / 2;
    list.push({ name: `bout de ${letter}, ${side < 0 ? 'gauche' : 'droite'}`, x: main.x + main.dx * s, z: main.z + main.dz * s, nx: -main.dz * side, nz: main.dx * side, gap: main.across });
  }
  // Fermée : une emprise au pied de la visée, ou un point de départ qu'une coque n'atteint pas depuis l'avant-port.
  return list.filter((end) => {
    const shut = berthed.solid(end.x + end.nx * (end.gap + 1), end.z + end.nz * (end.gap + 1)) || stateAt(hullSea, end.x + end.nx * (end.gap + 3), end.z + end.nz * (end.gap + 3)) !== REACHED;
    if (shut) shutEnds.push(end.name);
    return !shut;
  });
});
// L'extérieur de chaque barre du bout reste une visée ouverte, et ceux de H et I gardent leurs bouts.
for (const l of ['F', 'G', 'H', 'I', 'J', 'K']) assert.equal(ends.filter((e) => e.name === `barre de ${l}, face extérieure`).length, 2, `barre de ${l} : sa face extérieure n'est plus une visée`);
for (const l of ['H', 'I']) assert.equal(ends.filter((e) => e.name.startsWith(`barre de ${l}, bout`)).length, 2, `barre de ${l} : un bout n'est plus une visée`);
for (const cls of PLAYERS) {
  const { length, draft } = CLASSES[cls];
  TIDES.forEach((tide, t) => ends.forEach(({ name: what, x, z, nx, nz, gap }, k) => {
    if (!EVERY && (k + ALL.indexOf(cls)) % 3 !== t) return;
    const far = gap + length / 2 + 2;
    const at = [x + nx * far, z + nz * far];
    const way = toward(at, [x, z]);
    if (depth(tide, ...at) < draft + 0.3 || !clear(...at, length / 2 + 0.3)) return;
    const run = sail(cls, tide, at, way, way + 1.75, 14, 3 + ((k + t) % 2) * 3, steer(way));
    for (let i = 0; i < 8 * 30; i++) run.step();
    assert.equal(run.inside, 0, `${cls}, ${what}, marée ${tide} : la coque entre dans le ponton`);
    if (run.dock) reached.add(what);
  }));
}
const unreached = [...new Set(ends.map((e) => e.name))].filter((n) => !reached.has(n));

// Plus aucun creux ouvert sous le seuil le long des neuf pontons, là où le joueur peut aller : partout où il reste de l'eau entre les bateaux et le ponton,
// on a au moins CLOSE mètres le long du ponton entre deux obstacles (rangée, fermeture, ponton, barre, digue).
harbour.touch(0, 0, 0, HIGH);
const blocked = (x, z) => berthed.solid(x, z) || docks.solid(x, z) || harbour.solid(x, z);
let tightest = [Infinity, ''];
let recess = Infinity;
for (const k of decks.filter((d) => BERTHED.includes(d.id))) for (const side of [-1, 1]) {
  for (let s = -k.along; s <= k.along; s += 0.5) for (const o of [1, 3, 5, 7, 9]) {
    const at = [k.x + k.dx * s - k.dz * side * (k.across + o), k.z + k.dz * s + k.dx * side * (k.across + o)];
    // Dans une emprise, derrière la ligne d'une allée fermée, ou là où même la plus petite coque n'entre pas : la bande de 1,2 m entre
    // le quai et son ponton d'accès, à la racine de J et de K, existait telle quelle en 1.13.0.
    if (blocked(...at) || stateAt(smallSea, ...at) !== REACHED) continue;
    // La largeur se mesure le long du ponton : à un coude doux, la mesure tourne avec lui au lieu de buter sur son propre ponton.
    const stops = [];
    const free = [-1, 1].map((way) => {
      let [x, z, ux, uz, t] = [at[0], at[1], k.dx * way, k.dz * way, 0];
      while (t < CLOSE + 2) {
        const [px, pz] = [x + ux * 0.1, z + uz * 0.1];
        if (blocked(px, pz)) {
          const bend = !berthed.solid(px, pz) && decks.find((d) => d.id === k.id && inside(d, px, pz) && Math.abs(ux * d.dx + uz * d.dz) > 0.5);
          if (!bend) { stops.push(berthed.solid(px, pz) ? null : decks.find((d) => inside(d, px, pz))?.id); break; }
          const turn = Math.sign(ux * bend.dx + uz * bend.dz);
          [ux, uz] = [bend.dx * turn, bend.dz * turn];
          if (blocked(x + ux * 0.1, z + uz * 0.1)) break;
          continue;
        }
        [x, z, t] = [px, pz, t + 0.1];
      }
      return t;
    });
    const width = free[0] + free[1];
    // Entre les deux barres en T de J (castero-j-bar-inner et castero-j-bar), au-delà des bateaux : la forme des pontons, pas un creux laissé par les rangées.
    if (stops.length === 2 && [...stops].sort().join() === 'castero-j-bar,castero-j-bar-inner') { if (width < CLOSE) recess = Math.min(recess, width); continue; }
    if (width < tightest[0]) tightest = [width, `${k.id} ${side < 0 ? 'gauche' : 'droite'}, à ${(s + k.along).toFixed(1)} m du début du tronçon et ${o} m du bord, en ${at.map((v) => v.toFixed(1))}`];
  }
}
assert.ok(tightest[0] >= CLOSE, `un creux de ${tightest[0].toFixed(1)} m reste ouvert : ${tightest[1]}`);

lap('barres, bouts et creux');
// Poussé contre une rangée, dans un angle entre rangée et ponton, dans une place ouverte ou au fond de l'allée H-I : on se dégage.
// Les endroits sont ceux d'avant les fermetures. Celui qui tombe maintenant dans une zone fermée est déplacé juste devant elle, jamais retiré.
const longest = [...open].sort((a, b) => b.along - a.along);
const before = [];
// Contre la face des deux plus longues rangées.
for (const r of longest.slice(0, 2)) before.push([`contre la ${rowName(r)}`, onRow(r, 0, r.across * 2 + 3), toward(onRow(r, 0, r.across * 2 + 3), onRow(r, 0, 0))]);
// Dans l'angle que fait un bout de rangée avec son ponton, là où le ponton continuait nu.
for (const r of open) for (const e of [-1, 1]) {
  const spot = onRow(r, e * (r.along + 2.2), 2.6);
  if (!clearBefore(...spot, 1.2)) continue;
  // Derrière la ligne d'une allée fermée (un bout de rangée ouverte y donne parfois) : plus personne n'y va, 5 bis le prouve.
  if (stateAt(sea, ...spot) === WATER) continue;
  before.push([`angle au bout ${e < 0 ? 'amont' : 'aval'} de la ${rowName(r)}`, spot, toward(spot, onRow(r, e * r.along, 0))]);
}
// Dans une place ouverte : un creux entre deux rangées du même bord, où l'on pouvait entrer jusqu'au ponton.
const gaps = [];
for (const a of open) for (const b of open) {
  if (a === b || a.pontoon !== b.pontoon || a.side !== b.side || Math.abs(a.dx * b.dx + a.dz * b.dz) < 0.999) continue;
  const s = (b.x - a.x) * a.dx + (b.z - a.z) * a.dz;
  const width = s - a.along - b.along;
  if (width < 2.5 || width > 14) continue;
  const mid = onRow(a, a.along + width / 2, 0);
  if (rows.some((q) => inside(q, ...onRow(a, a.along + width / 2, 2)))) continue;
  gaps.push({ a, width, mid });
}
for (const g of gaps) {
  const spot = onRow(g.a, g.a.along + g.width / 2, Math.min(g.a.across * 2, 5));
  if (clearBefore(...spot, 0.5)) before.push([`place ouverte de ${g.width.toFixed(1)} m après la ${rowName(g.a)}`, spot, toward(spot, g.mid)]);
}
// Au fond de l'allée H-I, vers l'angle aigu des deux pontons.
before.push(["fond de l'allée H-I", [1822, 2858], toward([1822, 2858], [1805, 2894])]);
assert.ok(before.filter(([n]) => n.startsWith('angle')).length >= 4 && gaps.length >= 1, `appuis trouvés : ${before.map(([n]) => n).join(' ; ')}`);

const moved = [];
const pins = before.map(([what, spot, h]) => {
  const c = closures.find((k) => nearRect(k, ...spot, 1.2));
  if (!c) return [what, spot, h];
  // Juste devant la fermeture, au droit de l'endroit d'origine, cap sur lui.
  const s = Math.max(-c.along + 0.3, Math.min(c.along - 0.3, (spot[0] - c.x) * c.dx + (spot[1] - c.z) * c.dz));
  const at = onRow(c, s, c.across * 2 + 3);
  moved.push(`${what} → devant la ${shutName(c)}`);
  return [`${what}, déplacé devant la ${shutName(c)}`, at, toward(at, onRow(c, s, 0))];
});
// Et un appui de face contre chaque fermeture ; contre la ligne du passage, des deux côtés : ni le fond de G-H, ni celui de I-J ne piège.
for (const c of [...closures, ...backs.filter((k) => k.kind === 'link')]) pins.push([`contre la ${name(c)}`, onRow(c, mouth(c), c.across * 2 + 3), toward(onRow(c, mouth(c), c.across * 2 + 3), onRow(c, mouth(c), 0))]);
assert.equal(pins.length, before.length + closures.length + 1, 'un appui a été perdu');
// Le coin entre la ligne D-E, la digue et le ponton de la digue ouest : aussi loin dans chacun de ses deux angles que le bateau flotte.
const lineDE = walls.find((w) => w.lane === 'D-E');
const breakwater = decks.filter((d) => d.id === 'castero-breakwater')[0];
const corners2 = [
  // L'angle de la ligne et de la digue : le long de la ligne, côté large, en revenant de la digue.
  { what: 'coin de la ligne D-E et de la digue', from: (t) => onRow(lineDE, lineDE.along - t, lineDE.across * 2 + 2.5), aim: [lineDE.x + lineDE.dx * lineDE.along, lineDE.z + lineDE.dz * lineDE.along] },
  // L'angle de la digue et du ponton de la digue ouest, du côté de la ligne : le long du ponton, en revenant de sa racine.
  { what: 'coin de la digue et du ponton de la digue ouest', from: (t) => { const side = Math.sign((lineDE.z - breakwater.z) * breakwater.dx - (lineDE.x - breakwater.x) * breakwater.dz); return [breakwater.x + breakwater.dx * (-breakwater.along + t) - breakwater.dz * side * (breakwater.across + 2.5), breakwater.z + breakwater.dz * (-breakwater.along + t) + breakwater.dx * side * (breakwater.across + 2.5)]; }, aim: [breakwater.x - breakwater.dx * breakwater.along, breakwater.z - breakwater.dz * breakwater.along] },
];
assert.ok(harbour.solid(...corners2[0].aim) && Math.hypot(corners2[1].aim[0] - 1893, corners2[1].aim[1] - 2646) < 1e-6, 'les deux angles du coin sont bien ceux de la digue');
for (const c of corners2) pins.push([c.what, null, null, c]);
/** Appuis joués aux trois marées par chaque bateau : la ligne D-E, son coin et le passage. Les autres : trois bateaux, un par marée ; COMPLET=1 les joue tous. */
const fullPin = (what) => EVERY || /D-E|digue|passage/.test(what);

const pressed = new Set();
const releases = [];
const cornerDry = new Set();
const cornerRuns = new Set();
for (const cls of PLAYERS) {
  const { draft, paddle, length } = CLASSES[cls];
  let slow = [0, ''];
  let count = 0;
  let planned = 0;
  for (const [t, tide] of TIDES.entries()) for (const [k, [what, spot0, h0, corner]] of pins.entries()) {
    if (!fullPin(what) && ALL.indexOf(cls) !== (k + t * 2) % ALL.length) continue; // un bateau différent à chacune des trois marées
    planned++;
    let [spot, h] = [spot0, h0];
    if (corner) {
      // Au plus près de l'angle où ce bateau a assez d'eau à cette marée, et où sa coque tient.
      for (let d = 1; d <= 25 && !spot; d += 0.5) {
        const p = corner.from(d);
        if (depth(tide, ...p) >= draft + 0.3 && clear(...p, CLASSES[cls].radius + 0.3)) spot = p;
      }
      if (!spot) { cornerDry.add(`${cls}, ${what}, à ${tide} m`); continue; }
      h = toward(spot, corner.aim);
    }
    // Les longues coques partent d'un peu plus loin, pour ne pas commencer dans l'ouvrage.
    const back0 = corner ? 0 : Math.max(0, length / 2 - 1.5);
    const at = [spot[0] - Math.sin(h) * back0, spot[1] + Math.cos(h) * back0];
    if (docks.solid(...at) || berthed.solid(...at) || depth(tide, ...at) < draft + 0.3) continue;
    const from = h + 1.75;
    const back = h + Math.PI;
    const ways = [back, from + Math.PI / 2, from - Math.PI / 2, from + 2.2, from - 2.2].filter((w) => paddle || Math.cos(w - from) < 0.6).sort((p, q) => Math.cos(q - back) - Math.cos(p - back));
    let since = null;
    const run = sail(cls, tide, at, h, from, 14, 0, (s, r) => steer(since === null ? h : ways[Math.min(ways.length - 1, Math.floor((r.race.time - since) / 10))])(s));
    // Dix secondes à pousser, puis on demande à repartir.
    while (run.race.time < 22 && !(run.hits && run.race.time > 10)) run.step();
    if (!run.hits) continue; // poussé ailleurs par le vent
    count++;
    pressed.add(what);
    if (corner) cornerRuns.add(`${cls} ${tide} ${what}`);
    since = run.race.time;
    const p = { x: run.s.x, z: run.s.z };
    while (run.race.time < since + RELEASE + 1 && Math.hypot(run.s.x - p.x, run.s.z - p.z) < length + 3) run.step();
    const time = run.race.time - since;
    assert.equal(run.inside, 0, `${cls}, ${what}, marée ${tide} : la coque entre dans une emprise ou un ponton`);
    assert.ok(time <= RELEASE, `${cls}, ${what}, marée ${tide} : pris plus de ${RELEASE} s`);
    if (time > slow[0]) slow = [time, what];
  }
  // Même exigence qu'à l'essai, où chaque endroit se jouait aux trois marées : un appui au moins pour trois tentatives prévues.
  assert.ok(count >= planned / 3, `${cls} : ${count} appuis seulement pour ${planned} tentatives prévues`);
  releases.push(`${cls} ${count} appuis, ${Math.round(slow[0])} s au plus (${slow[1]})`);
}
if (PLAYERS.length === ALL.length) {
  assert.deepEqual(pins.map(([n]) => n).filter((n) => !pressed.has(n)), [], 'des endroits ne sont jamais atteints');
  assert.deepEqual(unreached, [], 'des barres ou des bouts de ponton ne sont plus touchés');
  assert.deepEqual(pieces.filter((r) => (r.back ?? r).lane === 'D-E' && !struck.has(r)).map(name), [], "la ligne D-E n'est pas touchée des deux côtés");
}

lap('appuis');
console.log(`durées : ${laps.join(', ')}`);
console.log(`${boats.length} bateaux amarrés sur ${BERTHED.length} pontons, ${rows.length} emprises, ${vacant} places vides ; au plus à ${deepest.toFixed(1)} m de l'axe`);
console.log(`écarts : ${nearDeck.toFixed(2)} m d'un ponton, ${nearBoat.toFixed(2)} m entre bateaux, ${nearPile.toFixed(2)} m d'un pieu ; ${Math.round(spare)} m² d'emprise sans coque`);
console.log(`marée basse : ${aground} bateaux posés, quille au plus ${Math.max(0, sunk).toFixed(2)} m sous le point le plus haut du fond ; dessin ${full} triangles de près, ${light} de loin ou en qualité basse`);
console.log(`passages : ${narrow} m d'eau libre au moins entre une rangée et ce qui lui fait face `);
console.log(`allées ouvertes G-H, H-I et I-J${EVERY ? ', sept bateaux, quatre vents, trois marées' : ' (J/80 par quatre vents)'} : ${tours} allers-retours, ${bumps} contacts avec un bateau amarré, ${Math.round(slow)} s au plus${laneDry.length ? ` ; pas assez d'eau : ${laneDry.length} cas (${[...new Set(laneDry.map((d) => d.replace(/ (G-H|H-I|I-J)/, '')))].join(', ')})` : ''}`);
console.log(`accès depuis l'avant-port : fermé ${SHUT.map((l) => `${l.name} ${Math.round(laneArea.get(l.name))} m²`).join(', ')} ; hors de ces allées, ${dead.length} culs-de-sac retirés à une petite coque, ${dead.reduce((n, d) => n + d.area, 0)} m² en tout, ${dead[0]?.area ?? 0} m² au plus (en ${dead[0]?.x.toFixed(0)}, ${dead[0]?.z.toFixed(0)}) ; ${Object.keys(reachable).length} endroits atteints par une coque ; ${startsSeen} départs et ${outingPoints} points de balade hors des zones fermées`);
console.log(`${closures.length} fermetures : ${closures.map((c) => `${KIND[c.kind]} ${c.pontoon.slice(-1).toUpperCase()} ${(c.along * 2).toFixed(1)} m`).join(', ')} ; ${floats.length} flotteurs ; creux le plus étroit resté ouvert : ${tightest[0] > CLOSE + 2 ? `plus de ${CLOSE + 2}` : tightest[0].toFixed(1)} m${recess < CLOSE ? ` ; entre les deux barres en T de J, au-delà des bateaux, ${recess.toFixed(1)} m (forme des pontons)` : ''}`);
console.log(`chocs sur les ${open.length} rangées ouvertes, les ${closures.length} fermetures et l'envers des ${backs.length} lignes, aucune traversée : ${shots.join(', ')}`);
if (sealed.length) console.log(`emprises qu'aucune coque n'approche, enfermées entre leurs voisines : ${sealed.map(name).join(' ; ')}`);
console.log(`ligne D-E touchée ${[...lineA].filter((k) => !k.endsWith('envers')).length} fois du large et ${[...lineA].filter((k) => k.endsWith('envers')).length} fois de l'allée${dryShots.size ? ` ; pas assez d'eau pour : ${[...dryShots].join(', ')}` : ''}`);
console.log(`barres et bouts de ponton touchés : ${[...reached].join(' ; ')}${shutEnds.length ? ` ; désormais fermés : ${shutEnds.join(', ')}` : ''}`);
console.log(`${pins.length} appuis, dont ${moved.length} déplacés devant une fermeture, ${closures.length + 1} contre les fermetures et ${corners2.length} dans le coin de la digue (${cornerRuns.size} dégagements${cornerDry.size ? ` ; pas assez d'eau : ${[...cornerDry].join(' ; ')}` : ''}) :`);
for (const line of moved) console.log(`  déplacé : ${line}`);
for (const line of releases) console.log(`  ${line}`);
