// Bateaux amarrés de Port-Haliguen (essai : pontons H et I de Castéro) : disposition, emprises, marée, contact et passages. Sans DOM.
// La disposition est une interprétation : ce test vérifie sa cohérence avec le reste du port, pas sa fidélité à un relevé.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { COURSES } from '../src/config.js';
import { CLASSES } from '../src/classes.js';
import { FreeSail, freeWaters } from '../src/free.js';
import { addWorldVelocity, createBoatState, startRighting } from '../src/physics.js';
import { steerTo } from '../src/ai/navigation.js';
import { createRacer } from '../src/race.js';
import { Simulation } from '../src/simulation.js';
import { Wind } from '../src/wind.js';
import { inBasin } from '../src/places/basin.js';
import { BERTHED, Berthed, CHANNEL, CLOSE, GAP, KINDS, SLIP, afloat, lift, moored } from '../src/places/berths.js';
import { BERTH_MODELS } from '../src/places/boats.js';
import { Docks } from '../src/places/docks.js';
import { Fleet } from '../src/places/fleet.js';
import { PILES } from '../src/places/haliguen.data.js';
import { covered } from '../src/places/haliguen.js';
import { Harbour } from '../src/places/harbour.js';
import { Barrier } from '../src/places/mane.js';
import { PONTOONS } from '../src/places/pontoons.data.js';
import { DRAWN, PILE_RADIUS, axes, legs, seabed, widthOf } from '../src/places/pontoons.js';
import { PassPilot } from './pilot.mjs';

function TIDES_ALL() { return [-3.15, 0, 2.74]; }
const def = COURSES.kerbourgnec;
const [CX, CZ] = def.center;
const [LOW, HIGH] = [-3.15, 2.74];
const { boats, rows, closures, floats } = moored();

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

assert.deepEqual(BERTHED, ['castero-h', 'castero-i'], "l'essai ne garnit que H et I");
assert.ok(boats.every((b) => BERTHED.includes(b.pontoon)), 'un bateau est amarré ailleurs que sur H ou I');
for (const id of BERTHED) for (const side of [-1, 1]) assert.ok(boats.filter((b) => b.pontoon === id && b.side === side).length >= 20, `${id}, côté ${side} : presque vide`);
const kinds = new Set(boats.map((b) => b.kind));
assert.equal(kinds.size, KINDS.length, 'tous les types sont présents');
assert.ok(new Set(boats.map((b) => b.paint)).size >= 6, 'teintes variées');
assert.ok(new Set(boats.map((b) => b.length)).size >= 4, 'tailles variées');
const print = createHash('sha256').update(JSON.stringify(boats.map((b) => [b.pontoon, b.side, b.kind, b.paint, Math.round(b.x * 1000), Math.round(b.z * 1000), Math.round(b.heading * 1e4)]))).digest('hex').slice(0, 16);
const EXPECTED = { count: 148, print: '8333bd0bf495ba61' };
if (process.env.EMPREINTE) console.log('empreinte', boats.length, print);
else {
  assert.equal(boats.length, EXPECTED.count, 'le nombre de bateaux a changé');
  assert.equal(print, EXPECTED.print, 'la disposition a changé');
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
for (const kind of KINDS) for (const lite of [false, true]) {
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

// Le dessin : deux objets par type, une instance par bateau, à la hauteur voulue.
const fleet = new Fleet(null, [CX, CZ], 'high', floor);
assert.equal(fleet.meshes.length, KINDS.length * 2, 'deux objets dessinés par type');
assert.equal(fleet.meshes.reduce((n, m) => n + m.count, 0), boats.length * 2);
assert.ok(fleet.meshes.every((m) => m.isInstancedMesh && !m.castShadow && !m.receiveShadow), 'instances sans ombre portée');
const triangles = () => fleet.meshes.reduce((n, m) => n + ((m.geometry.index ?? m.geometry.attributes.position).count / 3) * m.count, 0);
const heights = (m) => m.userData.boats.map((_, i) => m.instanceMatrix.array[i * 16 + 13]);
for (const tide of [HIGH, LOW, 0]) {
  fleet.setTide(tide);
  for (const m of fleet.meshes) heights(m).forEach((y, i) => {
    const b = m.userData.boats[i];
    assert.ok(Math.abs(y - lift(b, tide)) < 1e-5, `dessin à ${y} m pour ${lift(b, tide)} m, marée ${tide}`);
    assert.ok(Math.abs(m.instanceMatrix.array[i * 16 + 12] - (b.x - CX)) < 1e-3 && Math.abs(m.instanceMatrix.array[i * 16 + 14] - (b.z - CZ)) < 1e-3, 'un bateau dessiné ailleurs que prévu');
  });
}
// De loin, le modèle allégé ; au pied des pontons, le complet ; en qualité basse, toujours l'allégé ; de l'école, rien.
const kept = [...fleet.meshes];
const AT = { school: { position: { x: 0, z: 0 } }, entrance: { position: { x: 2078 - CX, z: 2712 - CZ } }, lane: { position: { x: 1950 - CX, z: 2790 - CZ } } };
fleet.update(AT.entrance);
assert.ok(fleet.meshes.every((m) => m.visible) && fleet.lite, "à l'entrée du port : dessinée, en modèle allégé");
const light = triangles();
fleet.update(AT.lane);
assert.ok(!fleet.lite, 'dans une allée : modèle complet');
const full = triangles();
assert.ok(light < full * 0.5, `modèle allégé : ${light} triangles pour ${full}`);
fleet.build('low');
assert.equal(triangles(), light, 'qualité basse : modèle allégé même de près');
fleet.build('high');
assert.equal(triangles(), full);
assert.deepEqual(fleet.meshes, kept, 'ni la distance ni la qualité ne changent les objets, seulement leur contenu');
fleet.update(AT.school);
assert.ok(fleet.meshes.every((m) => !m.visible), "de l'école, la flotte n'est pas dessinée");

// --- 4. Contact : les emprises suivent le dessin ---

const berthed = new Berthed([0, 0]);
const docks = new Docks([0, 0]);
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
const KIND = { gap: 'creux entre deux rangées', pocket: 'poche contre une barre en T', end: "fond d'allée" };
const shutName = (c) => `fermeture ${closures.indexOf(c) + 1} (${KIND[c.kind]}, ${c.pontoon.slice(-1).toUpperCase()} ${c.side < 0 ? 'gauche' : 'droite'}, ${(c.along * 2).toFixed(1)} m)`;
assert.deepEqual(closures.map((c) => c.kind).sort(), ['end', 'end', 'gap', 'gap', 'pocket', 'pocket', 'pocket'], 'les fermetures ont changé');
for (const c of closures) {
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
const lines = closures.filter((c) => c.kind === 'end');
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
assert.equal(floats.length, lines.reduce((n, c) => n + floats.filter((f) => inside(c, f.x, f.z, 1e-6)).length, 0), 'un flotteur hors de toute fermeture');
for (const tide of TIDES_ALL()) for (const f of floats) {
  const y = afloat(f, tide);
  assert.ok(y >= 0 && y - 0.12 >= floor(f.x, f.z) - tide - 1e-9, 'un flotteur sous le fond');
  if (tide >= 0) assert.equal(y, 0, 'un flotteur doit flotter');
}
assert.equal(fleet.floats.count, floats.length);
assert.ok(fleet.floats.isInstancedMesh && !fleet.floats.castShadow, 'flotteurs : un seul objet, sans ombre portée');
fleet.setTide(LOW);
floats.forEach((f, i) => assert.ok(Math.abs(fleet.floats.instanceMatrix.array[i * 16 + 13] - afloat(f, LOW)) < 1e-5 && Math.abs(fleet.floats.instanceMatrix.array[i * 16 + 12] - (f.x - CX)) < 1e-3));
fleet.update(AT.school);
assert.ok(!fleet.floats.visible, "de l'école, les flotteurs ne sont pas dessinés");

// Un J/80 lancé droit sur une rangée s'arrête au bord, et le jeu le dit.
{
  const target = rows.reduce((a, r) => (r.along > a.along ? r : a));
  const out = { x: target.x - target.dz * target.side * (target.across + 30), z: target.z + target.dx * target.side * (target.across + 30) };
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
const normal = (r) => [-r.dz * r.side, r.dx * r.side];
for (const r of [...rows, ...closures]) for (let k = 0; k <= 20; k++) {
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
    if (!corner) narrow = Math.min(narrow, t);
    break;
  }
}
assert.ok(narrow >= CHANNEL, `une allée ne laisse que ${narrow} m d'eau devant une rangée, pour ${CHANNEL} m voulus`);

// Un J/80 remonte chacune des trois allées qui bordent H et I jusqu'au fond, fait demi-tour et ressort, par quatre vents.
const LANES = {
  'G-H': [[1985, 2755], [1945, 2740], [1893, 2767], [1793, 2833]],
  'H-I': [[1995, 2775], [1977, 2780], [1914, 2807], [1825, 2853]],
  'I-J': [[2005, 2830], [1985, 2836], [1913, 2856], [1842, 2884]],
};
let [tours, bumps, slow] = [0, 0, 0];
for (const [name, lane] of Object.entries(LANES)) for (const from of [0, 90, 180, 270]) {
  const course = freeWaters(def);
  course.shore.tide = 0;
  const wind = new Wind();
  wind.set(from, 10, 0.3);
  const s = createBoatState({ cls: 'j80', x: 2015 - CX, z: 2805 - CZ, heading: wind.dir + 1.4, windDir: wind.dir });
  let hits = 0;
  const race = new FreeSail(course, [createRacer(s, { name: 'Vous', look: {} })], (t, e) => { if (t === 'berth' && e.moored) hits++; });
  // Le barreur voit les bateaux amarrés comme les autres obstacles.
  const walls = [race.harbour, race.docks, race.berthed];
  const rank = (p) => (p ? (p.inside ? -1 : p.d) : Infinity);
  const seen = Object.create(race, { harbour: { value: {
    cx: race.harbour.cx, cz: race.harbour.cz,
    touch: (...a) => walls.map((w) => w.touch(...a)).reduce((p, q) => (rank(q) < rank(p) ? q : p)),
    solid: (x, z) => race.harbour.solid(x, z) || race.docks.solid(x, z) || race.berthed.solid(x, z),
  } } });
  const route = [...lane, ...lane.slice(0, -1).reverse()];
  const pilot = new PassPilot(seen, route, route.map(() => 9));
  const sim = new Simulation({ wind, race, pilots: [{ update: (dt) => pilot.update(s, dt) }] });
  race.harbour.touch(0, 0, 0, 0);
  race.start();
  while (!pilot.done && race.time < 480) sim.update(1 / 30);
  assert.ok(pilot.done, `J/80, allée ${name}, vent ${from}° : arrêté au point ${pilot.index} sur ${route.length}`);
  tours++;
  bumps += hits;
  slow = Math.max(slow, race.time);
}

// --- 6. Pontons ET bateaux amarrés actifs : chocs, appuis et dégagements, avec les sept bateaux du joueur ---
// Mêmes lancers, mêmes marées et même répartition que tests/docks.mjs, qui éprouve les pontons seuls.

const ALL = ['optimist', 'fusion', 'topaz', 'j80', 'birdyfish', 'paddle', 'kayak'];
const PLAYERS = process.argv.length > 2 ? process.argv.slice(2) : ALL;
const EVERY = !!process.env.COMPLET;
const TIDES = [LOW, 0, HIGH];
const RELEASE = 30; // dégagement (s)
const pieces = [...rows, ...closures];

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
const name = (k) => (k.kind ? shutName(k) : rowName(k));
/** Point d'une emprise : `s` le long du ponton depuis son milieu, `o` vers le large depuis le bord du ponton. */
const onRow = (r, s, o) => [r.x + r.dx * s - r.dz * r.side * (o - r.across), r.z + r.dz * s + r.dx * r.side * (o - r.across)];

/** Milieu de la partie d'une façade qui donne sur l'eau : une fermeture appuyée sur un ponton le recouvre un peu. */
const mouth = (r) => {
  const open = [];
  for (let s = -r.along; s <= r.along; s += 0.05) if (!docks.solid(...onRow(r, s, r.across * 2 + 0.5))) open.push(s);
  return (open[0] + open.at(-1)) / 2;
};

// Chocs lancés sur chacune des rangées et sur chacune des fermetures, de face, vite et de biais une fois sur deux.
assert.equal(rows.length, 16, 'le nombre de rangées a changé');
const struck = new Set();
const shots = [];
for (const cls of PLAYERS) {
  const { length, draft } = CLASSES[cls];
  let [hits, tried] = [0, 0];
  TIDES.forEach((tide, t) => pieces.forEach((r, k) => {
    if (!EVERY && (k + ALL.indexOf(cls)) % 3 !== t) return;
    const face = onRow(r, mouth(r), r.across * 2);
    const way = toward(onRow(r, mouth(r), r.across * 2 + 1), face);
    const [ux, uz] = [Math.sin(way), -Math.cos(way)];
    const far = length / 2 + 2;
    const at = [face[0] - ux * far, face[1] - uz * far];
    // Une bouche plus étroite qu'une coque en travers (fond d'allée, entre rangée et ponton) se vise dans l'axe, sans biais :
    // seule la largeur de la coque doit y tenir au départ.
    const narrow = r.along * 2 < 6;
    if (depth(tide, ...at) < draft + 0.3 || !clear(...at, narrow ? CLASSES[cls].radius + 0.3 : length / 2 + 0.3)) return;
    tried++;
    const skew = narrow ? 0 : ((k + t) % 3 - 1) * 0.5;
    const run = sail(cls, tide, at, way + skew, way + 1.75, 14, 3 + ((k + t) % 2) * 3, steer(way + skew));
    for (let i = 0; i < 8 * 30; i++) run.step();
    assert.equal(run.inside, 0, `${cls}, ${name(r)}, marée ${tide} : la coque entre dans une emprise ou un ponton`);
    // Arrêté par la façade : la rangée, ou la fermeture qui la prolonge.
    if (run.moored) hits++;
    // Touchée : pour une fermeture, c'est elle qui doit répondre, pas sa voisine.
    if (r.kind ? run.shut.has(r.kind) : run.moored) struck.add(r);
  }));
  assert.ok(hits > tried * 0.8, `${cls} : ${hits} chocs sur ${tried}`);
  shots.push(`${cls} ${hits}/${tried}`);
}
if (PLAYERS.length === ALL.length) assert.deepEqual(pieces.filter((r) => !struck.has(r)).map(name), [], 'des rangées ou des fermetures ne sont jamais touchées');

// Les barres de H et I (face extérieure et bouts) et les bouts de ponton restés accessibles arrêtent toujours le bateau :
// c'est le ponton qui répond. Un bout de ponton désormais fermé est éprouvé plus haut, avec sa fermeture.
const reached = new Set();
const shutEnds = [];
const ends = BERTHED.flatMap((id) => {
  const letter = id.slice(-1).toUpperCase();
  // Une barre a deux tronçons, de part et d'autre du ponton qu'elle termine : une visée au milieu de chacun, côté large, et une à chaque vrai bout.
  const bars = decks.filter((d) => d.id === `${id}-bar`);
  const main = decks.filter((d) => d.id === id).sort((a, b) => b.along - a.along)[0];
  const list = [];
  for (const bar of bars) {
    // Côté large de la barre : à l'opposé du ponton qu'elle termine.
    const out = Math.sign((bar.x - main.x) * -bar.dz + (bar.z - main.z) * bar.dx);
    list.push({ name: `barre de ${letter}, face extérieure`, x: bar.x, z: bar.z, nx: -bar.dz * out, nz: bar.dx * out, gap: bar.across });
    for (const e of [-1, 1]) {
      const tip = [bar.x + bar.dx * bar.along * e, bar.z + bar.dz * bar.along * e];
      if (decks.some((d) => d !== bar && inside(d, tip[0] + bar.dx * e * 0.3, tip[1] + bar.dz * e * 0.3))) continue; // la jonction des deux tronçons, pas un bout
      list.push({ name: `barre de ${letter}, bout ${bar.dz * e < 0 ? 'nord' : 'sud'}`, x: tip[0], z: tip[1], nx: bar.dx * e, nz: bar.dz * e, gap: 0 });
    }
  }
  assert.equal(list.length, 4, `barre de ${letter} : deux faces et deux bouts attendus`);
  // Le bout nu du ponton, entre la dernière rangée et la barre, de chaque côté, s'il n'est pas fermé.
  for (const side of [-1, 1]) {
    const last = rows.filter((r) => r.pontoon === id && r.side === side).map((r) => (r.x - main.x) * main.dx + (r.z - main.z) * main.dz + r.along).reduce((a, b) => Math.max(a, b), -Infinity);
    const s = (last + main.along) / 2;
    const end = { name: `bout de ${letter}, ${side < 0 ? 'gauche' : 'droite'}`, x: main.x + main.dx * s, z: main.z + main.dz * s, nx: -main.dz * side, nz: main.dx * side, gap: main.across };
    if (berthed.solid(end.x + end.nx * (end.gap + 1), end.z + end.nz * (end.gap + 1))) shutEnds.push(end.name);
    else list.push(end);
  }
  return list;
});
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

// Plus aucun creux ouvert sous le seuil le long de H et I : partout où il reste de l'eau entre les bateaux et le ponton,
// on a au moins CLOSE mètres le long du ponton entre deux obstacles (rangée, fermeture, ponton, barre, digue).
harbour.touch(0, 0, 0, HIGH);
const blocked = (x, z) => berthed.solid(x, z) || docks.solid(x, z) || harbour.solid(x, z);
let tightest = [Infinity, ''];
for (const k of decks.filter((d) => BERTHED.includes(d.id))) for (const side of [-1, 1]) {
  for (let s = -k.along; s <= k.along; s += 0.5) for (const o of [1, 3, 5, 7, 9]) {
    const at = [k.x + k.dx * s - k.dz * side * (k.across + o), k.z + k.dz * s + k.dx * side * (k.across + o)];
    if (blocked(...at)) continue;
    // La largeur se mesure le long du ponton : à un coude doux, la mesure tourne avec lui au lieu de buter sur son propre ponton.
    const free = [-1, 1].map((way) => {
      let [x, z, ux, uz, t] = [at[0], at[1], k.dx * way, k.dz * way, 0];
      while (t < CLOSE + 2) {
        const [px, pz] = [x + ux * 0.1, z + uz * 0.1];
        if (blocked(px, pz)) {
          const bend = !berthed.solid(px, pz) && decks.find((d) => d.id === k.id && inside(d, px, pz) && Math.abs(ux * d.dx + uz * d.dz) > 0.5);
          if (!bend) break;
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
    if (width < tightest[0]) tightest = [width, `${k.id} ${side < 0 ? 'gauche' : 'droite'}, à ${(s + k.along).toFixed(1)} m du début du tronçon et ${o} m du bord, en ${at.map((v) => v.toFixed(1))}`];
  }
}
assert.ok(tightest[0] >= CLOSE, `un creux de ${tightest[0].toFixed(1)} m reste ouvert : ${tightest[1]}`);

// Poussé contre une rangée, dans un angle entre rangée et ponton, dans une place ouverte ou au fond de l'allée H-I : on se dégage.
// Les endroits sont ceux d'avant les fermetures. Celui qui tombe maintenant dans une zone fermée est déplacé juste devant elle, jamais retiré.
const longest = [...rows].sort((a, b) => b.along - a.along);
const before = [];
// Contre la face des deux plus longues rangées.
for (const r of longest.slice(0, 2)) before.push([`contre la ${rowName(r)}`, onRow(r, 0, r.across * 2 + 3), toward(onRow(r, 0, r.across * 2 + 3), onRow(r, 0, 0))]);
// Dans l'angle que fait un bout de rangée avec son ponton, là où le ponton continuait nu.
for (const r of rows) for (const e of [-1, 1]) {
  const spot = onRow(r, e * (r.along + 2.2), 2.6);
  if (!clearBefore(...spot, 1.2)) continue;
  before.push([`angle au bout ${e < 0 ? 'amont' : 'aval'} de la ${rowName(r)}`, spot, toward(spot, onRow(r, e * r.along, 0))]);
}
// Dans une place ouverte : un creux entre deux rangées du même bord, où l'on pouvait entrer jusqu'au ponton.
const gaps = [];
for (const a of rows) for (const b of rows) {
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
// Et un appui de face contre chaque fermeture.
for (const c of closures) pins.push([`contre la ${shutName(c)}`, onRow(c, mouth(c), c.across * 2 + 3), toward(onRow(c, mouth(c), c.across * 2 + 3), onRow(c, mouth(c), 0))]);
assert.equal(pins.length, before.length + closures.length, 'un appui a été perdu');

const pressed = new Set();
const releases = [];
for (const cls of PLAYERS) {
  const { draft, paddle, length } = CLASSES[cls];
  let slow = [0, ''];
  let count = 0;
  for (const tide of TIDES) for (const [what, spot, h] of pins) {
    // Les longues coques partent d'un peu plus loin, pour ne pas commencer dans l'ouvrage.
    const back0 = Math.max(0, length / 2 - 1.5);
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
    since = run.race.time;
    const p = { x: run.s.x, z: run.s.z };
    while (run.race.time < since + RELEASE + 1 && Math.hypot(run.s.x - p.x, run.s.z - p.z) < length + 3) run.step();
    const time = run.race.time - since;
    assert.equal(run.inside, 0, `${cls}, ${what}, marée ${tide} : la coque entre dans une emprise ou un ponton`);
    assert.ok(time <= RELEASE, `${cls}, ${what}, marée ${tide} : pris plus de ${RELEASE} s`);
    if (time > slow[0]) slow = [time, what];
  }
  assert.ok(count >= pins.length, `${cls} : ${count} appuis seulement pour ${pins.length} endroits`);
  releases.push(`${cls} ${count} appuis, ${Math.round(slow[0])} s au plus (${slow[1]})`);
}
if (PLAYERS.length === ALL.length) {
  assert.deepEqual(pins.map(([n]) => n).filter((n) => !pressed.has(n)), [], 'des endroits ne sont jamais atteints');
  assert.deepEqual(unreached, [], 'des barres ou des bouts de H et I ne sont plus touchés');
}

console.log(`${boats.length} bateaux amarrés sur ${BERTHED.length} pontons, ${rows.length} emprises, ${vacant} places vides ; au plus à ${deepest.toFixed(1)} m de l'axe`);
console.log(`écarts : ${nearDeck.toFixed(2)} m d'un ponton, ${nearBoat.toFixed(2)} m entre bateaux, ${nearPile.toFixed(2)} m d'un pieu ; ${Math.round(spare)} m² d'emprise sans coque`);
console.log(`marée basse : ${aground} bateaux posés, quille au plus ${Math.max(0, sunk).toFixed(2)} m sous le point le plus haut du fond ; dessin ${full} triangles de près, ${light} de loin ou en qualité basse`);
console.log(`passages : ${narrow} m d'eau libre au moins entre une rangée et ce qui lui fait face ; J/80 : ${tours} allers-retours, ${bumps} contacts avec un bateau amarré, ${Math.round(slow)} s au plus`);
console.log(`${closures.length} fermetures : ${closures.map((c) => `${KIND[c.kind]} ${c.pontoon.slice(-1).toUpperCase()} ${(c.along * 2).toFixed(1)} m`).join(', ')} ; ${floats.length} flotteurs ; creux le plus étroit resté ouvert : ${tightest[0] > CLOSE + 2 ? `plus de ${CLOSE + 2}` : tightest[0].toFixed(1)} m`);
console.log(`chocs sur les ${rows.length} rangées et les ${closures.length} fermetures, aucune traversée : ${shots.join(', ')}`);
console.log(`barres et bouts de H et I touchés : ${[...reached].join(' ; ')}${shutEnds.length ? ` ; désormais fermés : ${shutEnds.join(', ')}` : ''}`);
console.log(`${pins.length} appuis, dont ${moved.length} déplacés devant une fermeture et ${closures.length} contre les fermetures :`);
for (const line of moved) console.log(`  déplacé : ${line}`);
for (const line of releases) console.log(`  ${line}`);
