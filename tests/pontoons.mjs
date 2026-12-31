// Pontons de Port-Haliguen : bons éléments, au bon endroit, à flot à toute marée, sans reconstruire la géométrie. Sans DOM.
import assert from 'node:assert/strict';
import { MeshBasicMaterial } from 'three';
import { PILES } from '../src/places/haliguen.data.js';
import { covered } from '../src/places/haliguen.js';
import { PONTOONS } from '../src/places/pontoons.data.js';
import { DRAWN, FREEBOARD, PIECES, Pontoons, REACHABLE, SHIFT, START, axes, axis, legs, seabed, widthOf } from '../src/places/pontoons.js';

// Castéro et Porigo en entier ; au Mané et au vieux port, quatre pontons, sans contact, dont un dessiné en partie.
const CLOSED = ['mane-rim', 'mane-middle', 'old-middle', 'old-rim'];
assert.equal(DRAWN.length, 34);
assert.equal(DRAWN.filter((p) => p.kind === 'bar').length, 10);
assert.deepEqual(DRAWN.filter((p) => p.area !== 'castero' && p.area !== 'porigo').map((p) => p.id), CLOSED);
assert.deepEqual(DRAWN.filter((p) => !REACHABLE.includes(p)).map((p) => p.id), CLOSED, 'un ponton des bassins fermés est devenu solide');
assert.equal(REACHABLE.length, 30);
// En attente : le ponton devant la digue, de largeur inconnue.
for (const id of ['mane-sill']) assert.ok(!DRAWN.some((p) => p.id === id) && PONTOONS.find((p) => p.id === id).width === null, `${id} ne doit pas être dessiné`);
assert.deepEqual(CLOSED.map((id) => widthOf(PONTOONS.find((p) => p.id === id))), [3.25, 3.25, 2.35, 2.55]);
// Pourtour du vieux port : largeur toujours inconnue dans les données ; le dessin prend la valeur par défaut, une estimation.
assert.equal(PONTOONS.find((p) => p.id === 'old-rim').width, null);
for (const p of PONTOONS) if (p.area === 'castero' || p.area === 'porigo') assert.ok(DRAWN.includes(p), `${p.id} manque`);

// Les largeurs restent dans les fourchettes relevées, et une barre prend celle de son ponton.
for (const p of DRAWN) {
  const { width } = p.kind === 'bar' ? PONTOONS.find((q) => q.id === p.on) : p;
  const w = widthOf(p);
  if (width) assert.ok(w >= width.range[0] && w <= width.range[1], `largeur de ${p.id}`);
}

// Le dessin suit les tracés : décalé de 3 m au plus le long des quais, identique ailleurs.
// Un ponton central part de son pourtour : son dessin commence 3 m plus loin sur son propre tracé, et nulle part ailleurs.
for (const p of DRAWN) if (!PIECES[p.id]) axis(p).forEach(([x, z], i) => {
  const gap = Math.hypot(x - p.path[i][0], z - p.path[i][1]);
  if (START[p.id] && !i) {
    const [[a, b], [c, d]] = p.path;
    assert.ok(Math.abs(gap - START[p.id]) < 1e-9 && Math.abs((x - a) * (d - b) - (z - b) * (c - a)) < 1e-9, `${p.id} ne commence pas sur son tracé`);
    return;
  }
  // Le pourtour du Mané tourne à angle droit : son sommet d'angle s'écarte de 3 m des deux côtés à la fois, soit 4,2 m en diagonale.
  assert.ok(gap <= (SHIFT[p.id] ? (p.id === 'mane-rim' ? 3 * Math.SQRT2 + 0.01 : 3.6) : 0), `${p.id} est dessiné à ${gap.toFixed(1)} m de son tracé`);
});
for (const id of Object.keys(SHIFT)) assert.ok(DRAWN.some((p) => p.id === id), `décalage orphelin : ${id}`);
for (const id of Object.keys(START)) assert.ok(CLOSED.includes(id) && START[id] <= 3 && !SHIFT[id], `départ raccourci inattendu : ${id}`);

// Une barre touche son ponton.
const reach = ([px, pz], path) => Math.min(...path.slice(1).map(([x, z], i) => {
  const [a, b] = path[i];
  const t = Math.max(0, Math.min(1, ((px - a) * (x - a) + (pz - b) * (z - b)) / ((x - a) ** 2 + (z - b) ** 2)));
  return Math.hypot(px - a - (x - a) * t, pz - b - (z - b) * t);
}));
// Mesuré au tracé lui-même, et non à ses sommets, aucun point dessiné n'en est à plus de 3 m.
for (const p of DRAWN) if (SHIFT[p.id]) for (const q of axes(p).flat()) assert.ok(reach(q, p.path) <= 3.001, `${p.id} est dessiné à ${reach(q, p.path).toFixed(2)} m de son tracé`);
for (const p of DRAWN) if (p.kind === 'bar') assert.ok(reach(p.path[1], axis(PONTOONS.find((q) => q.id === p.on))) < 1, `${p.id} est détachée`);

const floor = seabed(covered());

// Tronçons dessinés : seul le pourtour du vieux port est dessiné en partie. Rive ouest (tronçon 1) et rive est (tronçons 6 à 9),
// chaque sommet à 3 m de celui du tracé ou moins de 3,6 m aux angles ; les tronçons 2 à 5 ne portent aucun dessin.
assert.deepEqual(PIECES, { 'old-rim': [[0, 1], [5, 9]] });
{
  const rim = PONTOONS.find((p) => p.id === 'old-rim');
  const drawn = axes(rim);
  assert.equal(rim.path.length, 10);
  assert.deepEqual(drawn.map((a) => a.length), [2, 5]);
  PIECES['old-rim'].forEach(([from], k) => drawn[k].forEach(([x, z], i) => {
    const gap = Math.hypot(x - rim.path[from + i][0], z - rim.path[from + i][1]);
    assert.ok(gap >= 2.99 && gap <= 3.6, `pourtour du vieux port : sommet ${from + i} dessiné à ${gap.toFixed(2)} m du tracé`);
  }));
  const run = (path) => path.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - path[i][0], q[1] - path[i][1]), 0);
  const whole = run(rim.path);
  const kept = PIECES['old-rim'].reduce((s, [from, to]) => s + run(rim.path.slice(from, to + 1)), 0);
  assert.ok(Math.abs(whole - 255) < 6 && Math.abs(kept - 155) < 3, `${kept.toFixed(0)} m dessinés sur ${whole.toFixed(0)}`);
  // Rien n'est dessiné le long des tronçons 2 à 5, à plus d'une largeur de leurs extrémités communes avec les tronçons voisins.
  const skipped = rim.path.slice(1, 6);
  for (const a of drawn) for (const [x0, z0, x1, z1] of legs(a, widthOf(rim))) for (let t = 0; t <= 1; t += 0.05) {
    const q = [x0 + (x1 - x0) * t, z0 + (z1 - z0) * t];
    if (Math.hypot(q[0] - skipped[0][0], q[1] - skipped[0][1]) < 6 || Math.hypot(q[0] - skipped.at(-1)[0], q[1] - skipped.at(-1)[1]) < 6) continue;
    assert.ok(reach(q, skipped) > 3.6, `dessin sur un tronçon en attente en ${q.map((v) => v.toFixed(0))}`);
  }
  // Soulèvements acceptés : quelques mètres aux extrémités, jamais plus de 0,8 m au-dessus de l'eau retenue (-0,07 m).
  const floorAt = seabed(covered());
  let high = -Infinity;
  let touching = 0;
  let total = 0;
  for (const a of drawn) for (const [x0, z0, x1, z1] of legs(a, widthOf(rim))) {
    const n = Math.hypot(x1 - x0, z1 - z0);
    for (let s = 0; s <= n; s += 0.5) {
      const h = Math.max(...[-0.5, 0, 0.5].map((o) => floorAt(x0 + ((x1 - x0) / n) * s - ((z1 - z0) / n) * o * 2.55, z0 + ((z1 - z0) / n) * s + ((x1 - x0) / n) * o * 2.55)));
      high = Math.max(high, h);
      total++;
      if (h > -0.45) touching++;
    }
  }
  assert.ok(high < 0.35 && touching / total < 0.1, `pourtour du vieux port : fond jusqu'à ${high.toFixed(2)} m, ${Math.round((touching / total) * 100)} % posés`);
  console.log(`pourtour du vieux port : ${kept.toFixed(0)} m dessinés sur ${whole.toFixed(0)}, largeur par défaut ${widthOf(rim)} m (estimée), ${Math.round((touching / total) * 100)} % posés, fond au plus à ${high.toFixed(2).replace('.', ',')} m`);
}

// Bassins fermés : les trois pontons entiers flottent sur toute leur longueur à mi-marée, et le central du Mané rejoint son pourtour.
for (const id of CLOSED.filter((c) => !PIECES[c])) {
  const p = PONTOONS.find((q) => q.id === id);
  const w = widthOf(p);
  for (const [x0, z0, x1, z1] of legs(axis(p), w)) {
    const n = Math.hypot(x1 - x0, z1 - z0);
    for (let s = 0; s <= n; s += 0.5) for (const o of [-0.5, 0, 0.5]) {
      const [x, z] = [x0 + ((x1 - x0) / n) * s - ((z1 - z0) / n) * o * w, z0 + ((z1 - z0) / n) * s + ((x1 - x0) / n) * o * w];
      assert.ok(floor(x, z) < -0.3, `${id} repose sur le fond à mi-marée en ${x.toFixed(0)}, ${z.toFixed(0)} : ${floor(x, z).toFixed(1)} m`);
    }
  }
}
{
  const rim = PONTOONS.find((p) => p.id === 'mane-rim');
  const from = axis(PONTOONS.find((p) => p.id === 'mane-middle'))[0];
  assert.ok(reach(from, axis(rim)) < widthOf(rim) / 2, 'le ponton central du Mané ne touche pas son pourtour');
}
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

// À aucune marée un ouvrage ou le fond ne passe au-dessus du pont. Les pontons des bassins fermés montent avec l'eau retenue (position.y).
for (const level of [-3.15, -2, -1, -0.12, -0.07, -0.02, 0, 2.74]) {
  pontoons.setTide(level);
  for (const m of pontoons.meshes) {
    const p = m.geometry.attributes.position;
    for (let i = 0; i < p.count; i += 3) {
      const at = (f) => (f(i) + f(i + 1) + f(i + 2)) / 3;
      const [x, y, z] = [at((k) => p.getX(k)), at((k) => p.getY(k)), at((k) => p.getZ(k))];
      if (m.geometry.attributes.normal.getY(i) < 0.9 || y < FREEBOARD - 0.02) continue; // le dessus du pont seulement
      assert.ok(y + m.position.y + level > floor(x, z), `marée ${level} : le ponton est enfoui en ${x.toFixed(0)}, ${z.toFixed(0)}`);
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

const metres = DRAWN.reduce((s, p) => s + axes(p).flatMap((a) => legs(a, widthOf(p))).reduce((t, [a, b, c, d]) => t + Math.hypot(c - a, d - b), 0), 0);
console.log(`pontons : ${DRAWN.length} éléments, ${Math.round(metres)} m, ${PILES.length} pieux, à flot ou posés de -3,15 à +2,74 m`);
