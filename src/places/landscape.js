// Décor de Kerbourgnec : relief, bourg, école de voile, bateaux sur le sable et horizon de la baie.
import * as THREE from 'three';
import { Builder } from '../geometry.js';
import { hazeMaterial } from '../haze.js';
import { makeRng, lerp, smoothstep, clamp } from '../util.js';
import { createSeamark } from '../seamarks.js';
import { BeachLife } from '../beach.js';
import { BOX, EYE, HOUSES, TREES, ROCKS, REEFS, LANDMARKS, HORIZON } from './kerbourgnec.data.js';
import { ROCKY_GRID } from './foreshore.data.js';
import { TOWN_HOUSES, TOWN_LOTS, TOWN_PAVILIONS, TOWN_ROADS, TOWN_TREES } from './haliguen-town.data.js';
import { APPROACH_GRID, PORT_GRID } from './haliguen.data.js';
import { coast, elevation, isExtension, lookout, onStage, rockyAt, shoreFor, staged } from './kerbourgnec.js';
import { covered, portHaliguen } from './haliguen.js';
import { Pontoons } from './pontoons.js';
import { basinLevel, basinSheet } from './basin.js';
import { Fleet } from './fleet.js';
import { TEIGNOUSE, createTeignouse } from './teignouse.js';
import { LEDGES, WOOD_PINES, fort, furniture, greenery, roads } from './surroundings.js';
import { pramShell } from '../boat.js';
import { catamaran, lifeboat, optimist } from './boats.js';
import { PONTOONS } from './pontoons.data.js';
import { lift } from './berths.js';
import { Moorings, isBlock, isPort, portOrange } from './orange.js';
import { CAMPUS_PINES, begRohu, begRohuSign, isCampus, isYard } from './begrohu.js';

const noise = (x, z) => Math.sin(x * 0.021 + 1.3) * Math.sin(z * 0.017 + 0.4) * 0.5 + Math.sin(x * 0.053 - z * 0.041) * 0.3 + Math.sin(x * 0.13 + z * 0.17) * 0.2;

const groundAt = elevation;

/** Axe à pas serré entre a et b, qui s'élargit ensuite jusqu'aux bords. */
function axis(lo, hi, a, b, step, max) {
  const v = [];
  for (let x = a; x <= b; x += step) v.push(x);
  for (let x = b, s = step; x < hi;) { s = Math.min(max, s * 1.14); x += s; v.push(x); }
  for (let x = a, s = step; x > lo;) { s = Math.min(max, s * 1.14); x -= s; v.unshift(x); }
  return v;
}

/** Resserre un axe entre a et b, pour un relief plus précis autour de Beg Rohu et de Port d'Orange. */
const refine = (v, a, b, step) => v.flatMap((x, i) => {
  const gap = (v[i + 1] ?? x) - x;
  const n = x + gap > a && x < b ? Math.max(1, Math.ceil(gap / step)) : 1;
  return Array.from({ length: n }, (_, k) => x + (gap * k) / n);
});

function terrain(material) {
  const xs = refine(refine(axis(BOX[0], BOX[1], -8, 96, 4, 14), 500, 700, 7), -160, -8, 7);
  const zs = refine(refine(axis(BOX[2], BOX[3], -80, 80, 5, 18), 350, 520, 7), -850, -690, 6);
  return sheet(material, xs, zs);
}

const lattice = ([x0, z0, step, nx, nz]) => [Array.from({ length: nx }, (_, i) => x0 + i * step), Array.from({ length: nz }, (_, j) => z0 + j * step)];

/** Côte jusqu'à Port-Haliguen, aux mailles du relevé : 20 m, puis 5 m dans le port. Sans le bourg. */
function extension(material, under) {
  const [px, pz] = lattice(PORT_GRID);
  const inPort = (x, z) => x > px[0] && x < px.at(-1) && z > pz[0] && z < pz.at(-1);
  return [
    sheet(material, ...lattice(APPROACH_GRID), (x, z) => isExtension(x, z) && !inPort(x, z)),
    sheet(material, px, pz, undefined, under),
  ];
}

/** Nappe de relief. `keep` reçoit le centre d'une maille et dit s'il faut la dessiner ; `under`, la hauteur à ne pas dépasser sous un ouvrage. */
function sheet(material, xs, zs, keep = () => true, under = null) {
  const nx = xs.length;
  const pos = [];
  const colors = [];
  const turf = []; // teinte de l'herbe et part d'herbe, par sommet
  const c = new THREE.Color();
  const bare = new THREE.Color();
  const wet = new THREE.Color('#a8946c');
  const weed = new THREE.Color('#6f6f4c');
  const dry = new THREE.Color('#eadcb6');
  const rock = new THREE.Color('#88857b');
  const ledge = new THREE.Color('#978a70');
  const kelp = new THREE.Color('#57533a');
  const grass = new THREE.Color('#7d9158');
  const lawn = new THREE.Color('#5f7a45');
  const path = new THREE.Color('#d8cba8'); // haut de plage : sable sec, plus pâle que l'estran, sans tirer sur le gris
  const tar = new THREE.Color('#99968e');
  const paved = new THREE.Color('#c9c0ad');
  for (const z of zs) for (const x of xs) {
    const h = elevation(x, z);
    const { d, sand } = coast(x, z);
    const n = noise(x * 2.3, z * 2.3);
    pos.push(x, Math.min(h + (h > 0.4 ? (1 - sand) * n * 0.5 : 0), under?.get(pos.length / 3) ?? Infinity), z);
    // Estran découvert à marée basse : sable gorgé d'eau et plaques d'algues.
    c.copy(wet).lerp(weed, smoothstep(0.2, -0.8, h) * clamp(0.3 + noise(x * 3.1, z * 1.7) * 0.75, 0, 0.75)).lerp(dry, smoothstep(0.3, 1.5, h)).lerp(rock, (1 - sand) * 0.85);
    // Fond du port : goémon échoué par grandes plaques.
    if (x > -110 && x < 60 && z > -800 && z < -712) c.lerp(weed, smoothstep(0.6, -0.3, h) * clamp(0.45 + noise(x * 5, z * 4) * 1.1, 0, 0.9));
    for (let i = 0; d < 0 && i < REEFS.length; i += 3) c.lerp(rock, smoothstep(24, 14, Math.hypot(x - REEFS[i], z - REEFS[i + 1])));
    // Plateaux rocheux : granit clair en haut, goémon brun en bas.
    c.lerp(ledge, rockyAt(x, z) * 0.85 * smoothstep(-1.6, -0.2, h)).lerp(kelp, rockyAt(x, z) * 0.8 * smoothstep(-0.2, -1.6, h));
    c.lerp(path, smoothstep(5, 8, d) * sand);
    // L'herbe n'entre pas dans la couleur du sommet : le matériau la pose avec un bord net et irrégulier,
    // au lieu du fondu large d'une maille. Aux sommets, la teinte reste exactement celle d'avant.
    // Terre-plein de Port-Haliguen : derrière les quais, le sol est revêtu sur une centaine de mètres, puis l'herbe reprend
    // entre les maisons. Largeur et teinte interprétées d'après les vues aériennes, sans mesure.
    const apron = x > PORT_GRID[0] && x < PORT_GRID[0] + PORT_GRID[2] * (PORT_GRID[3] - 1) && z > PORT_GRID[1] && z < PORT_GRID[1] + PORT_GRID[2] * (PORT_GRID[4] - 1) ? (1 - sand) * smoothstep(95, 70, d) * smoothstep(2700, 2760, z) : 0; // pas au nord de la digue de Castéro : la côte y est naturelle
    c.lerp(paved, apron * smoothstep(2, 8, d));
    bare.copy(c);
    const green = smoothstep(12, 17, d) * (1 - apron);
    const mown = smoothstep(18, 60, d) * clamp(0.5 + n * 0.7, 0, 1) * (1 - apron);
    c.lerp(grass, green).lerp(lawn, mown);
    const knoll = x > 628 && x < 705 && z > 402 && z < 480 ? smoothstep(5.5, 8, h) : 0; // butte du fort
    c.lerp(grass, knoll);
    const cover = isYard(x, z) ? 0 : 1 - (1 - green) * (1 - mown) * (1 - knoll);
    if (isYard(x, z)) bare.copy(tar);
    colors.push(bare.r, bare.g, bare.b);
    if (cover > 0.001) turf.push((c.r - bare.r * (1 - cover)) / cover, (c.g - bare.g * (1 - cover)) / cover, (c.b - bare.b * (1 - cover)) / cover, cover);
    else turf.push(grass.r, grass.g, grass.b, 0);
  }
  const index = [];
  for (let j = 0; j < zs.length - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const k = j * nx + i;
    const top = Math.max(pos[k * 3 + 1], pos[k * 3 + 4], pos[(k + nx) * 3 + 1], pos[(k + nx) * 3 + 4]);
    if (top > -3.6 && keep((xs[i] + xs[i + 1]) / 2, (zs[j] + zs[j + 1]) / 2)) index.push(k, k + nx, k + 1, k + 1, k + nx, k + nx + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.setAttribute('turf', new THREE.Float32BufferAttribute(turf, 4));
  g.setIndex(index);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, material);
  const find = (v, x) => {
    let [lo, hi] = [0, v.length - 2];
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (v[mid] <= x) lo = mid; else hi = mid - 1; }
    return lo;
  };
  /** Hauteur exacte du relief dessiné : routes et haies le suivent sans le traverser. */
  m.userData.height = (x, z) => {
    const [i, j] = [find(xs, x), find(zs, z)];
    const u = clamp((x - xs[i]) / (xs[i + 1] - xs[i]), 0, 1);
    const v = clamp((z - zs[j]) / (zs[j + 1] - zs[j]), 0, 1);
    const [a, b, d, e] = [0, 1, nx, nx + 1].map((k) => pos[(j * nx + i + k) * 3 + 1]);
    return u + v < 1 ? a + (b - a) * u + (d - a) * v : e + (d - e) * (1 - u) + (b - e) * (1 - v);
  };
  return m;
}

/** Toit à deux pans, faîtage selon x, pour une emprise 1 x 1 et une hauteur 1. */
function gable() {
  const p = [[-0.5, 0, 0.5], [0.5, 0, 0.5], [0.5, 1, 0], [-0.5, 1, 0], [0.5, 0, -0.5], [-0.5, 0, -0.5]];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 1, 2, 0, 2, 3, 4, 5, 3, 4, 3, 2, 1, 4, 2, 5, 0, 3].flatMap((i) => p[i]), 3));
  g.computeVertexNormals();
  return g;
}

/** Muret de pierre ou haie, côté mer, là où aucune maison voisine ne gêne. */
function garden(b, box, i, at, rot, L, W, side, rng) {
  const kind = rng();
  const far = W / 2 + 4 + rng() * 2;
  if (kind > 0.75) return;
  const [cx, , cz] = at(0, side * far, 0);
  for (let k = 0; k < HOUSES.length; k += 6) if (k !== i && Math.hypot(HOUSES[k] - cx, HOUSES[k + 1] - cz) < (L + Math.max(HOUSES[k + 2], HOUSES[k + 3])) / 2 + 1.5) return;
  if (coast(cx, cz).d < 9 || Math.hypot(cx, cz) < 30) return;
  const hedge = kind > 0.45;
  const n = Math.ceil((L + 4) / 3);
  const len = (L + 4) / n;
  for (let k = 0; k < n; k++) {
    const p = (k + 0.5) * len - (L + 4) / 2;
    const [x, , z] = at(p, side * far, 0);
    const tall = hedge ? 1.3 + rng() * 0.35 : 0.95;
    b.add(box, hedge ? ['#4c6238', '#556b3d', '#43593a'][(rng() * 3) | 0] : ['#aaa08f', '#b3a998', '#9d9484'][(rng() * 3) | 0],
      { pos: [x, groundAt(x, z) + tall / 2 - 0.3, z], rot, scale: [len + 0.05, tall + 0.6, hedge ? 0.9 : 0.4] });
  }
}

function houses(town) {
  const rng = makeRng(29);
  const box = new THREE.BoxGeometry(1, 1, 1);
  const roof = gable();
  const pick = (list) => list[(rng() * list.length) | 0];
  for (let i = 0; i < HOUSES.length; i += 6) {
    const [x, z, L, W, a, church] = HOUSES.slice(i, i + 6);
    // Bâtiments de Beg Rohu : modelés à part, le tirage au sort des autres maisons reste le même.
    const b = isCampus(x, z) ? new Builder() : town;
    const y = groundAt(x, z);
    const rot = [0, -a, 0];
    const u = [Math.cos(a), Math.sin(a)];
    const v = [-u[1], u[0]];
    const at = (p, q, h) => [x + u[0] * p + v[0] * q, y + h, z + u[1] * p + v[1] * q];
    const area = L * W;
    const port = area >= 45 && isPort(x, z);
    const tower = isBlock(x, z);
    const low = church ? 9 : area < 45 ? 2.5 : (rng() < 0.55 ? 3 : 5.4);
    const wall = tower ? 13.4 : port ? 5.4 : low;
    const rise = church ? 7 : clamp(W * 0.52, 1.4, 5);
    const slate = church ? '#454c56' : pick(['#4b535e', '#535b65', '#444c57', '#5d646c']);
    const white = church ? '#a9a294' : pick(['#f4f2ea', '#f1efe6', '#e6dfcf', '#eee9dc', '#b3a998', '#e9d9bd', '#dcdcd6', '#e8d3c4']);
    b.add(box, tower ? '#a5a096' : white, { pos: at(0, 0, wall / 2 - 1), rot, scale: [L, wall + 2, W] });
    if (tower) b.add(box, '#6d6f70', { pos: at(0, 0, wall + 0.2), rot, scale: [L + 0.4, 0.5, W + 0.4] });
    else b.add(roof, slate, { pos: at(0, 0, wall), rot, scale: [L + 0.5, rise, W + 0.7] });
    if (church) {
      b.add(box, white, { pos: at(L / 2, 0, 9), rot, scale: [6, 20, 6] });
      b.add(new THREE.ConeGeometry(4.2, 15, 4).rotateY(Math.PI / 4), slate, { pos: at(L / 2, 0, 26.5), rot });
      continue;
    }
    if (area < 45) continue;
    // Souches de cheminée aux pignons, à la bretonne.
    for (const s of rng() < 0.6 ? [-1, 1] : [1]) if (!tower) b.add(box, '#a39a8a', { pos: at(s * (L / 2 - 0.5), 0, wall + rise + 0.2), rot, scale: [0.7, 1.7, 1.1] });
    if (port) windows(b, box, at, rot, L, W, wall, ['#2f6ea3', '#e9ebe8', '#55748a'][i % 3]);
    if (Math.hypot(x - 40, z) > 420) continue;
    b.add(box, '#a59c8b', { pos: at(0, 0, 0.1), rot, scale: [L + 0.12, 0.9, W + 0.12] }); // soubassement de pierre
    garden(b, box, i, at, rot, L, W, v[0] >= 0 ? 1 : -1, rng);
    const shutter = pick(['#2f6ea3', '#3f86a8', '#e9ebe8', '#55748a', '#8f3b34']);
    windows(b, box, at, rot, L, W, wall, shutter);
  }
}

/**
 * Bourg de Port-Haliguen : les maisons bretonnes de Kerbourgnec, plus des immeubles et des hangars à toit plat.
 * Emprises d'OpenStreetMap ; hauteurs et teintes interprétées, la source ne les donne pas.
 * Loin du rivage, les maisons se passent de souches de cheminée : on ne les distingue plus depuis l'eau.
 */
function harbourTown(town) {
  const rng = makeRng(53);
  const box = new THREE.BoxGeometry(1, 1, 1);
  const roof = gable();
  const pick = (list) => list[(rng() * list.length) | 0];
  for (let i = 0; i < TOWN_HOUSES.length; i += 6) {
    const [x, z, L, W, a, kind] = TOWN_HOUSES.slice(i, i + 6);
    // Tirages faits pour tous, avant tout tri : écarter un bâtiment ne change pas l'allure des autres.
    const [tall, storey, slate, white, grey, twin] = [rng() < 0.45, (rng() * 3) | 0, pick(['#4b535e', '#535b65', '#444c57', '#5d646c']), pick(['#f4f2ea', '#f1efe6', '#e6dfcf', '#eee9dc', '#e9d9bd', '#dcdcd6']), pick(['#b9b6ad', '#c9c5ba', '#a9aaa6']), rng() < 0.6];
    const d = coast(x, z).d;
    if (d < 1 || kind === 3) continue; // les pavillons du port sont dessinés à part, avec leur vrai contour
    const y = groundAt(x, z);
    const rot = [0, -a, 0];
    const u = [Math.cos(a), Math.sin(a)];
    const v = [-u[1], u[0]];
    const at = (p, q, h) => [x + u[0] * p + v[0] * q, y + h, z + u[1] * p + v[1] * q];
    if (kind) {
      const wall = kind === 1 ? 8.4 + storey * 2.8 : 3.4;
      town.add(box, kind === 1 ? white : grey, { pos: at(0, 0, wall / 2 - 1), rot, scale: [L, wall + 2, W] });
      town.add(box, '#6d6f70', { pos: at(0, 0, wall + 0.15), rot, scale: [L + 0.4, 0.4, W + 0.4] });
      // Immeubles : un bandeau sombre de baies et de balcons par étage, sur les deux longues façades.
      if (kind === 1) for (const side of [-1, 1]) for (let f = 1.7; f < wall - 1; f += 2.8) town.add(box, '#3d4852', { pos: at(0, side * (W / 2 + 0.03), f), rot, scale: [L - 1.4, 1.25, 0.1] });
      continue;
    }
    const small = L * W < 45;
    const wall = small ? 2.5 : tall ? 5.4 : 3;
    const rise = clamp(W * 0.52, 1.4, 5);
    town.add(box, white, { pos: at(0, 0, wall / 2 - 1), rot, scale: [L, wall + 2, W] });
    town.add(roof, slate, { pos: at(0, 0, wall), rot, scale: [L + 0.5, rise, W + 0.7] });
    if (!small && d < 250) for (const side of twin ? [-1, 1] : [1]) town.add(box, '#a39a8a', { pos: at(side * (L / 2 - 0.5), 0, wall + rise + 0.2), rot, scale: [0.7, 1.7, 1.1] });
  }
}

/**
 * Pavillons du port au bord du bassin du Mané : la capitainerie et le bâtiment des commerces, bas et à toit plat.
 * Contours d'OpenStreetMap ; la source ne les nomme pas, ils sont reconnus sur le plan du port. Hauteur, débord du toit,
 * baies, toiture plantée et panneaux solaires interprétés d'après une vue aérienne, sans mesure.
 */
function pavilions(town) {
  const box = new THREE.BoxGeometry(1, 1, 1);
  for (const [kind, ...p] of TOWN_PAVILIONS) {
    const P = Array.from({ length: p.length / 2 }, (_, i) => [p[i * 2], p[i * 2 + 1]]);
    const n = P.length;
    const turn = Math.sign(P.reduce((s, [x, z], i) => s + x * P[(i + 1) % n][1] - P[(i + 1) % n][0] * z, 0));
    // Normale de chaque côté, tournée vers l'intérieur.
    const inward = P.map(([x, z], i) => {
      const [dx, dz] = [P[(i + 1) % n][0] - x, P[(i + 1) % n][1] - z];
      const l = Math.hypot(dx, dz) || 1;
      return [(-dz / l) * turn, (dx / l) * turn, l, Math.atan2(dz, dx)];
    });
    const inset = (d) => P.map(([x, z], i) => {
      const [a, b] = [inward[(i + n - 1) % n], inward[i]];
      const k = d / Math.max(0.3, 1 + a[0] * b[0] + a[1] * b[1]);
      return [x + (a[0] + b[0]) * k, z + (a[1] + b[1]) * k];
    });
    const [cx, cz] = [P.reduce((s, q) => s + q[0], 0) / n, P.reduce((s, q) => s + q[1], 0) / n];
    const y = groundAt(cx, cz);
    const slab = (outline, lo, hi, color) => town.add(new THREE.ExtrudeGeometry(new THREE.Shape(outline.map(([x, z]) => new THREE.Vector2(x, -z))), { depth: hi - lo, bevelEnabled: false }).rotateX(-Math.PI / 2), color, { pos: [0, lo, 0] });
    slab(P, y - 2, y + 3.3, '#ece8de');
    slab(inset(-0.6), y + 3.3, y + 3.7, '#f3f2ee'); // rive blanche du toit, en débord
    slab(inset(0.5), y + 3.7, y + 3.78, kind ? '#d9d8d2' : '#7f7a5c'); // toiture plantée sur les commerces
    inward.forEach(([nx, nz, l, a], i) => {
      if (l < 6) return;
      const [mx, mz] = [(P[i][0] + P[(i + 1) % n][0]) / 2, (P[i][1] + P[(i + 1) % n][1]) / 2];
      town.add(box, '#33424d', { pos: [mx - nx * 0.04, y + 1.45, mz - nz * 0.04], rot: [0, -a, 0], scale: [l - 1.6, 2.1, 0.12] });
    });
    if (kind) {
      const long = inward.reduce((best, e) => (e[2] > best[2] ? e : best));
      town.add(box, '#27425f', { pos: [cx, y + 3.84, cz], rot: [0, -long[3], 0], scale: [long[2] * 0.7, 0.12, 4] });
    }
  }
}

/** Fenêtres à volets sur les deux longs côtés. */
function windows(b, box, at, rot, L, W, wall, shutter) {
  const n = Math.max(1, Math.min(L > 20 ? 7 : 4, Math.floor(L / 3.6)));
  for (const side of [-1, 1]) for (let f = 1.5; f < wall; f += 2.6) for (let k = 0; k < n; k++) {
    const p = ((k + 0.5) / n - 0.5) * (L - 1);
    b.add(box, shutter, { pos: at(p, side * (W / 2 + 0.02), f), rot, scale: [1.9, 1.25, 0.08] });
    b.add(box, '#26323d', { pos: at(p, side * (W / 2 + 0.05), f), rot, scale: [1, 1.2, 0.08] });
  }
}

// Façade est de l'école : milieu, direction et normale vers la mer.
const FACADE = { x: 0.5, z: -1.5, a: Math.atan2(23, 3) };
const front = (along, out) => [
  FACADE.x + Math.cos(FACADE.a) * along + Math.sin(FACADE.a) * out,
  FACADE.z + Math.sin(FACADE.a) * along - Math.cos(FACADE.a) * out,
];

/** Emprise réelle du bâtiment ; façades, enseigne et couleurs sont interprétées. */
function school(b) {
  const y = groundAt(-3, 0) - 0.1;
  const plan = [[-1, -13], [-10, -12], [-10, -9], [-9, -9], [-7, 4], [-12, 5], [-12, 12], [2, 10]];
  const shape = new THREE.Shape(plan.map(([x, z]) => new THREE.Vector2(x, z)));
  b.add(new THREE.ExtrudeGeometry(shape, { depth: 4.6, bevelEnabled: false }).rotateX(Math.PI / 2), '#f6f5f0', { pos: [0, y + 3.6, 0] });
  const box = new THREE.BoxGeometry(1, 1, 1);
  const roof = gable();
  const rot = [0, -FACADE.a, 0];
  const put = (along, out, h, scale, color) => {
    const [x, z] = front(along, out);
    b.add(box, color, { pos: [x, y + h, z], rot, scale });
  };
  // Longue toiture d'ardoise qui descend bas au-dessus de la terrasse.
  const [mx, mz] = front(0, -4.1);
  b.add(roof, '#59636c', { pos: [mx, y + 2.95, mz], rot, scale: [24.8, 3.9, 12.6] });
  b.add(roof, '#59636c', { pos: [-9, y + 3.35, 8.4], rot: [0, 0.1, 0], scale: [8, 2.4, 7.8] });
  put(0, 2.18, 2.98, [24.8, 0.16, 0.1], '#f7f7f3');
  // Grande baie ouverte du club-house, menuiseries blanches et bar au fond.
  put(-5.6, 0.04, 1.35, [8.6, 2.5, 0.1], '#22282d');
  put(-5.6, 0.1, 0.62, [5.2, 1.05, 0.1], '#8a5f3c');
  put(-5.6, 0.14, 1.18, [5.4, 0.08, 0.14], '#d9c9a8');
  put(-5.6, 0.12, 2.62, [9, 0.18, 0.16], '#ffffff');
  for (const p of [-10, -7.9, -3.3, -1.2]) put(p, 0.12, 1.32, [0.16, 2.6, 0.16], '#ffffff');
  put(1.6, 0.06, 1.15, [1.2, 2.3, 0.1], '#2468a2');
  // Garage à voiles et fenêtres.
  put(5, 0.06, 1.3, [3.4, 2.6, 0.1], '#e9ecea');
  for (const h of [0.55, 1.1, 1.65, 2.2]) put(5, 0.12, h, [3.3, 0.04, 0.06], '#bcc4c6');
  put(9.3, 0.05, 1.6, [2.3, 1.35, 0.1], '#ffffff');
  put(9.3, 0.08, 1.6, [2.05, 1.12, 0.1], '#2b3a47');
  // Terrasse carrelée, muret, puis cale jusqu'à la mer.
  const [tx, tz] = front(0, 3.4);
  b.add(box, '#a5604d', { pos: [tx, y - 0.42, tz], rot, scale: [27, 1, 6.8] });
  put(-8, 6.7, 0.25, [11, 0.6, 0.3], '#d8d3c6');
  put(8.6, 6.7, 0.25, [9.8, 0.6, 0.3], '#d8d3c6');
  for (const [p, o] of [[-9, 3.6], [-6.4, 4.6], [-3.6, 3.7]]) {
    put(p, o, 0.75, [1.3, 0.07, 0.8], '#f1efe8');
    put(p, o, 0.38, [0.12, 0.75, 0.12], '#7b8288');
    for (const q of [-0.95, 0.95]) put(p + q, o, 0.45, [0.42, 0.06, 0.42], '#2468a2');
  }
  // La cale épouse la plage, par dalles, et descend sous l'eau.
  for (let x = 6; x < 84; x += 6) {
    const [p, q] = [groundAt(x, 1) + 0.1, groundAt(x + 6, 1) + 0.1];
    b.add(box, '#aaa497', { pos: [x + 3, (p + q) / 2 - 0.12, 1], rot: [0, 0, Math.atan2(q - p, 6)], scale: [6.1, 0.3, 5] });
  }
  // Mâts de pavillons ; le tissu flotte dans beach.js.
  const poles = [];
  [[-10.5, ['#1f4e9a', '#f6f7f4', '#d0382b']], [10.5, ['#17202a', '#f6f7f4', '#17202a']]].forEach(([p, stripes]) => {
    const [x, z] = front(p, 5.6);
    b.rod([x, y, z], [x, y + 8, z], 0.06, '#e8ebea', 0.035);
    poles.push({ x, y: y + 7.3, z, stripes });
  });
  // Guidon du club, sur un mât au faîte du toit.
  const [gx, gz] = front(6.5, -4.1);
  b.rod([gx, y + 6.2, gz], [gx, y + 12, gz], 0.06, '#e8ebea', 0.035);
  b.add(new THREE.SphereGeometry(0.09, 8, 6), '#d9b13b', { pos: [gx, y + 12.05, gz] });
  poles.push({ x: gx, y: y + 10.95, z: gz });
  return { y, poles };
}

function sign(y) {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#f6f5f0';
  g.fillRect(0, 0, 1024, 128);
  g.fillStyle = '#1b527f';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '800 82px "Archivo Variable", Arial, sans-serif';
  g.fillText('SRSP  ÉCOLE DE VOILE', 512, 70, 980);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(9.6, 1.2), new THREE.MeshStandardMaterial({ map, roughness: 0.8 }));
  const [x, z] = front(2, 2.3);
  m.position.set(x, y + 3.72, z);
  m.rotation.y = Math.PI - FACADE.a;
  return m;
}

let pram = null;

/** Pose un bateau à plat sur la pente du sable. */
function ashore(b, geometry, x, z, turn) {
  const slope = Math.atan2(groundAt(x + 1.2, z) - groundAt(x - 1.2, z), 2.4);
  b.merge(geometry, new THREE.Matrix4().makeRotationZ(slope).multiply(new THREE.Matrix4().makeRotationY(turn)).setPosition(x, groundAt(x, z), z));
}

/** Bateaux de l'école sur le sable, remontés de `up` mètres quand la mer est haute. */
function beachLife(b, up) {
  const rng = makeRng(5);
  pram ??= pramShell();
  const hulls = ['#f5b81c', '#eef0ec', '#1c5fa8', '#d3352b', '#eef0ec', '#1fa3a3', '#ee6a24', '#eef0ec', '#1f7a55'];
  hulls.forEach((h, i) => ashore(b, optimist(h, i % 3 !== 2, pram), 46 - up + (i % 2) * 3.4 + rng() * 0.6, -9 - i * 3.3, -Math.PI / 2 + (rng() - 0.5) * 0.24));
  for (let i = 0; i < 6; i++) ashore(b, catamaran('#f4f5f1', 4.6, { trolleyed: false, mast: 7.4, sail: i % 3 !== 1 ? '#1f66c4,#e0442c,#c93a2c' : null }), 45 - up + rng() * 2, 11 + i * 4.4, -Math.PI / 2 + (rng() - 0.5) * 0.16);
}

/** Bloc de granit : arêtes cassées, jamais deux fois la même forme. */
function boulder(rng) {
  const g = new THREE.IcosahedronGeometry(1, 1);
  const p = g.attributes.position;
  const bumps = Array.from({ length: 5 }, () => [new THREE.Vector3(rng() - 0.5, rng() - 0.5, rng() - 0.5).normalize(), 0.62 + rng() * 0.3]);
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    // Pans de fracture : ce qui dépasse d'un plan est ramené dessus.
    for (const [n, d] of bumps) v.addScaledVector(n, -Math.max(0, v.dot(n) - d) * 0.9);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

/** @returns `perches` : sommets des blocs du rivage, où les goélands se posent ; `feet` : emprise des blocs de Beg Rohu */
function rocks(b) {
  const rng = makeRng(17);
  const perches = [];
  const shapes = Array.from({ length: 6 }, (_, i) => boulder(makeRng(400 + i)));
  const stone = new THREE.DodecahedronGeometry(1, 0);
  const top = new THREE.Vector3();
  const block = (x, z, s) => {
    put(x, z, s, shapes[(rng() * 6) | 0]);
    const p = b.parts.at(-1).attributes.position;
    let best = 0;
    for (let i = 1; i < p.count; i++) if (p.getY(i) > p.getY(best)) best = i;
    top.fromBufferAttribute(p, best);
    perches.push({ x: top.x, y: top.y, z: top.z });
  };
  const tints = ['#8b877c', '#7a776e', '#989287', '#6c6a62'];
  const put = (x, z, s, shape = stone) => b.add(shape, tints[(rng() * 4) | 0], { pos: [x, groundAt(x, z) + s * 0.12, z], rot: [rng() * 3, rng() * 3, rng() * 3], scale: [s * (0.8 + rng() * 0.7), s * 0.62, s] });
  for (let i = 0; i < ROCKS.length; i += 2) {
    const x = ROCKS[i];
    const z = ROCKS[i + 1];
    if (elevation(x, z) > -3.2) for (let k = 0; k < 4; k++) block(x + (rng() - 0.5) * 12, z + (rng() - 0.5) * 12, 0.9 + rng() * 2.2);
  }
  // Roches de la carte, au sommet mesuré : un pied et quelques blocs, découverts à marée basse.
  for (let i = 0; i < REEFS.length; i += 3) {
    b.add(new THREE.CylinderGeometry(0.7, 6.8, 4, 9), tints[(i / 3) % 4], { pos: [REEFS[i], REEFS[i + 2] / 100 - 2.05, REEFS[i + 1]] });
  }
  for (let i = 0; i < REEFS.length; i += 3) for (let k = 0; k < 7; k++) {
    const s = 0.5 + rng() * 0.6;
    b.add(stone, tints[k % 4], { pos: [REEFS[i] + (rng() - 0.5) * 2.4, REEFS[i + 2] / 100 - 0.45 + rng() * 0.15, REEFS[i + 1] + (rng() - 0.5) * 2.4], rot: [rng() * 3, rng() * 3, rng() * 3], scale: [s * 1.3, s * 0.5, s] });
  }
  // Plateaux rocheux de l'estran, une dalle par maille du relevé.
  {
    const chips = Array.from({ length: 5 }, (_, i) => {
      const g = new THREE.IcosahedronGeometry(1, 0);
      const p = g.attributes.position;
      const r = makeRng(700 + i);
      const seen = {};
      for (let k = 0; k < p.count; k++) {
        const s = (seen[[p.getX(k), p.getY(k), p.getZ(k)].map((v) => v.toFixed(2))] ??= 0.75 + r() * 0.5);
        p.setXYZ(k, p.getX(k) * s, p.getY(k) * s, p.getZ(k) * s);
      }
      g.computeVertexNormals();
      return g;
    });
    const r = makeRng(71);
    const [x0, z0, step, nx, nz] = ROCKY_GRID;
    for (let k = 0; k < nx * nz; k++) {
      const x = x0 + ((k % nx) + 0.5) * step;
      const z = z0 + (((k / nx) | 0) + 0.5) * step;
      if (rockyAt(x, z) < 0.99 || r() < 0.22) continue;
      const [px, pz] = [x + (r() - 0.5) * 3.4, z + (r() - 0.5) * 3.4];
      const h = groundAt(px, pz);
      const s = 2 + r() * 1.9;
      const color = h < -0.9 + r() * 0.6 ? ['#77704f', '#857b5a'][(r() * 2) | 0] : ['#c4b596', '#b3a485', '#cfc1a4', '#a89c86'][(r() * 4) | 0];
      b.add(chips[(r() * 5) | 0], color, { pos: [px, h + 0.02, pz], rot: [(r() - 0.5) * 0.3, r() * 6, (r() - 0.5) * 0.3], scale: [s * 1.25, 0.35 + r() * 0.5, s] });
    }
  }
  const feet = []; // emprise au sol des blocs de la pointe : x, z, demi-longueur, demi-largeur, orientation
  // Pointe de Beg Rohu et criques rocheuses.
  for (let i = 0; i < 1500; i++) {
    const x = 300 + rng() * 420;
    const z = 300 + rng() * 500;
    const c = coast(x, z);
    if (c.sand < 0.5 && c.d > -7 && c.d < 7) {
      const s = 1.4 + rng() * 3;
      put(x, z, s);
      feet.push([x, z, s * 0.95, s * 0.95, 0]);
    }
  }
  for (const [x, z, s] of LEDGES) {
    const shape = shapes[(rng() * 6) | 0];
    const tint = ['#93897a', '#857c6e', '#a09584'][(rng() * 3) | 0];
    const rot = [(rng() - 0.5) * 0.36, rng() * 6, (rng() - 0.5) * 0.36];
    b.add(shape, tint, { pos: [x, groundAt(x, z) - s * 0.12, z], rot, scale: [s * 1.7, s * 0.42, s * 1.25] });
    feet.push([x, z, s * 1.45, s * 1.05, rot[1]]);
  }
  return { perches, feet };
}

/** Pin maritime : tronc nu et houppier étalé, hauteur 2 pour une largeur de 2. */
function pine() {
  const b = new Builder();
  const clump = new THREE.IcosahedronGeometry(1, 0);
  b.rod([0, 0, 0], [0.12, 1.3, 0.05], 0.09, '#c9a98a', 0.05, 5);
  for (const [x, y, z, w, h, t] of [[0, 1.5, 0, 0.8, 0.42, 1], [0.55, 1.3, 0.2, 0.55, 0.32, 0.86], [-0.5, 1.25, -0.25, 0.6, 0.34, 0.8], [0.05, 1.22, 0.55, 0.5, 0.3, 0.9], [0.1, 1.8, -0.1, 0.45, 0.26, 1.1]]) {
    b.add(clump, new THREE.Color(t, t, t), { pos: [x, y, z], rot: [x * 2, y * 3, z], scale: [w, h, w] });
  }
  return b.build();
}

/** Arbre vu de loin : la masse du houppier seule, 20 triangles au lieu de 120. Le tronc et les touffes n'y font plus un pixel. */
function pineFar() {
  const b = new Builder();
  b.add(new THREE.IcosahedronGeometry(1, 0), new THREE.Color(0.93, 0.93, 0.93), { pos: [0.03, 1.5, 0.05], rot: [0, 4.5, 0], scale: [1.1, 0.52, 1.1] });
  return b.build();
}

/**
 * Arbres, par carrés de 1 200 m : un carré hors champ n'est pas dessiné. D'un seul tenant, les 966 arbres l'étaient toujours.
 * Quand le plus proche arbre d'un carré est à plus de FINE_RANGE, le carré passe à l'arbre simplifié.
 */
function trees(material) {
  // Les arbres de Port-Haliguen viennent en dernier : le tirage au sort des autres reste le même.
  const spots = [...TREES, ...CAMPUS_PINES, ...WOOD_PINES, ...TOWN_TREES];
  const n = spots.length / 2;
  const rng = makeRng(83);
  const geometry = pine();
  const coarse = pineFar();
  const o = new THREE.Object3D();
  const cells = new Map();
  for (let i = 0; i < n; i++) {
    const x = spots[i * 2];
    const z = spots[i * 2 + 1];
    const s = 3 + rng() * 2.6;
    o.position.set(x, groundAt(x, z) - 0.3, z);
    o.scale.set(s, s * (0.8 + rng() * 0.45), s);
    o.rotation.y = rng() * 6;
    o.updateMatrix();
    const key = `${Math.floor(x / 1200)}/${Math.floor(z / 1200)}`;
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push([o.matrix.clone(), new THREE.Color('#3a5233').offsetHSL((rng() - 0.5) * 0.04, 0, (rng() - 0.5) * 0.06)]);
  }
  const group = new THREE.Group();
  group.name = 'arbres';
  for (const list of cells.values()) {
    const [m, far] = [geometry, coarse].map((g) => {
      const mesh = new THREE.InstancedMesh(g, material, list.length);
      list.forEach(([matrix, color], i) => { mesh.setMatrixAt(i, matrix); mesh.setColorAt(i, color); });
      mesh.computeBoundingSphere();
      return mesh;
    });
    const { center, radius } = m.boundingSphere;
    const lod = new THREE.LOD();
    lod.position.copy(center);
    for (const mesh of [m, far]) mesh.position.copy(center).negate(); // les places restent dans le repère du lieu
    lod.addLevel(m, 0);
    lod.addLevel(far, FINE_RANGE + radius, 0.03);
    group.add(lod);
  }
  return group;
}

/** Côtes lointaines (Carnac, La Trinité, Quiberon) relevées sur la carte, distances resserrées. */
function horizon(material) {
  const colors = [];
  const index = [];
  const rows = [[0, 0], [12, 0.1], [70, 0.55], [260, 1]];
  const tint = ['#d9cba4', '#8d9a72', '#5e7550', '#4f6748'].map((h) => new THREE.Color(h));
  // La côte modelée jusqu'à Port-Haliguen remplace ici sa silhouette.
  const ring = HORIZON.map((r, k) => {
    const a = (k * Math.PI) / 360;
    const [x, z] = [EYE[0] + Math.sin(a) * r, EYE[1] - Math.cos(a) * r];
    return { r: isExtension(x, z) ? 0 : r, x, z, a, modelled: isExtension(x, z), rise: 1 };
  });
  // Elle s'abaisse sur 8° en rejoignant la côte modelée, plutôt que de finir en falaise.
  ring.forEach((p, k) => {
    for (let n = 1; n <= 16; n++) if (ring[(k + n) % ring.length].modelled || ring.at(k - n).modelled) { p.rise = n / 17; break; }
  });
  const position = new THREE.Float32BufferAttribute(ring.length * rows.length * 3, 3);
  /** Pose la silhouette autour du point d'où on la regarde. */
  const face = ([ex, ez]) => ring.forEach(({ r, x, z, a, rise }, k) => {
    const away = r ? Math.hypot(x - ex, z - ez) : 0;
    const [ux, uz] = away ? [(x - ex) / away, (z - ez) / away] : [Math.sin(a), -Math.cos(a)];
    const near = staged(away);
    const tall = 20 + (near / 1500) * 14 + 9 * Math.sin(k * 0.31) + 6 * Math.sin(k * 0.83 + 1) + 4 * Math.sin(k * 1.9);
    rows.forEach(([back, h], j) => {
      const d = near + back;
      position.setXYZ(k * rows.length + j, ex + ux * d, r ? h * tall * rise - 0.5 + (j ? 1.5 : 0) : -5, ez + uz * d);
    });
  });
  face(EYE);
  ring.forEach(({ r }, k) => {
    for (const t of tint) colors.push(t.r, t.g, t.b);
    const next = ring[(k + 1) % ring.length].r;
    if (!r || !next || (Math.abs(next - r) > 0.3 * r && Math.min(r, next) < 1400)) return;
    const q = ((k + 1) % ring.length) * rows.length;
    for (let j = 0; j < rows.length - 1; j++) {
      const p = k * rows.length + j;
      index.push(p, q + j, p + 1, q + j, q + j + 1, p + 1);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', position);
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, material);
  m.frustumCulled = false;
  m.userData.face = (eye) => { face(eye); position.needsUpdate = true; };
  return m;
}

/** Amers portés sur la carte : tours visibles de loin. */
function landmarks(b) {
  for (const [x, z, h] of LANDMARKS) {
    const y = Math.max(elevation(x, z), 8) - 1;
    b.add(new THREE.CylinderGeometry(2.6, 3.4, h * 0.7, 12), '#d9d4c6', { pos: [x, y + h * 0.35, z] });
    b.add(new THREE.CylinderGeometry(3.4, 3, h * 0.12, 12), '#8f8a7c', { pos: [x, y + h * 0.76, z] });
  }
}

function depthMap([cx, cz]) {
  const [x0, z0, w, h, cell] = [-200, -1750, 3696, 5448, 8];
  const nx = w / cell;
  const nz = h / cell;
  const data = new Uint8Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) data[j * nx + i] = clamp((3 - elevation(x0 + (i + 0.5) * cell, z0 + (j + 0.5) * cell)) / 12, 0, 1) * 255;
  const texture = new THREE.DataTexture(data, nx, nz, THREE.RedFormat);
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  return { texture, rect: [x0 - cx, z0 - cz, 1 / w, 1 / h] };
}

/**
 * Ombre de contact des blocs de Beg Rohu sur le sable : sans elle, le granit semble posé sur la plage.
 * Une maille d'un mètre, 1 sous un bloc, qui s'efface à deux mètres de son bord.
 */
function contactMap(feet, [cx, cz]) {
  const [x0, z0, w, h] = [290, 290, 448, 520];
  const data = new Uint8Array(w * h);
  for (const [x, z, long, wide, turn] of feet) {
    const reach = Math.max(long, wide) + 2.5;
    const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
    for (let j = Math.max(0, Math.floor(z - reach - z0)); j < Math.min(h, z + reach - z0); j++) for (let i = Math.max(0, Math.floor(x - reach - x0)); i < Math.min(w, x + reach - x0); i++) {
      const [dx, dz] = [x0 + i + 0.5 - x, z0 + j + 0.5 - z];
      const q = Math.hypot((dx * cos - dz * sin) / long, (dx * sin + dz * cos) / wide);
      const v = smoothstep(2, -0.5, (q - 1) * Math.min(long, wide)) * 255;
      if (v > data[j * w + i]) data[j * w + i] = v;
    }
  }
  const texture = new THREE.DataTexture(data, w, h, THREE.RedFormat);
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  return { texture, rect: new THREE.Vector4(x0 - cx, z0 - cz, 1 / w, 1 / h) };
}

/**
 * Rues et parkings du bourg de Port-Haliguen, lus par le matériau du relief : aucun triangle de plus.
 * Maille de 2 m ; chaque maille garde sa distance au bord de la chaussée (0,5 sur le bord, 3 m de part et d'autre),
 * ce qui rend un bord net malgré la maille. Axes et contours d'OpenStreetMap ; largeurs interprétées.
 */
function roadMap([cx, cz]) {
  const [x0, z0, cell, w, h, reach] = [1060, 2320, 2, 682, 690, 3];
  const data = new Uint8Array(w * h);
  const span = (lo, hi, o, n) => [Math.max(0, Math.floor((lo - o) / cell)), Math.min(n - 1, Math.ceil((hi - o) / cell))];
  const away = (x, z, ax, az, bx, bz) => {
    const dx = bx - ax;
    const dz = bz - az;
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
    return Math.hypot(x - ax - dx * t, z - az - dz * t);
  };
  /** `inside(x, z)` : distance au bord, positive sur la chaussée. */
  const paint = (xa, xb, za, zb, inside) => {
    const [i0, i1] = span(xa - reach, xb + reach, x0, w);
    const [j0, j1] = span(za - reach, zb + reach, z0, h);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const v = clamp(0.5 + inside(x0 + (i + 0.5) * cell, z0 + (j + 0.5) * cell) / (2 * reach), 0, 1) * 255;
      if (v > data[j * w + i]) data[j * w + i] = v;
    }
  };
  for (const [width, ...p] of TOWN_ROADS) for (let k = 0; k < p.length - 2; k += 2) {
    const [ax, az, bx, bz] = [p[k], p[k + 1], p[k + 2], p[k + 3]];
    paint(Math.min(ax, bx) - width / 2, Math.max(ax, bx) + width / 2, Math.min(az, bz) - width / 2, Math.max(az, bz) + width / 2, (x, z) => width / 2 - away(x, z, ax, az, bx, bz));
  }
  for (const p of TOWN_LOTS) {
    const [xs, zs] = [p.filter((_, k) => k % 2 === 0), p.filter((_, k) => k % 2 === 1)];
    paint(Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs), (x, z) => {
      let best = Infinity;
      let within = false;
      for (let k = 0, q = xs.length - 1; k < xs.length; q = k++) {
        best = Math.min(best, away(x, z, xs[q], zs[q], xs[k], zs[k]));
        if ((zs[q] > z) !== (zs[k] > z) && x < xs[q] + ((xs[k] - xs[q]) * (z - zs[q])) / (zs[k] - zs[q])) within = !within;
      }
      return within ? best : -best;
    });
  }
  const texture = new THREE.DataTexture(data, w, h, THREE.RedFormat);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter; // sans paliers, les rues scintillent vues de la mer
  texture.generateMipmaps = true;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  return { texture, rect: new THREE.Vector4(x0 - cx, z0 - cz, 1 / (w * cell), 1 / (h * cell)) };
}

/** Nappe d'eau retenue du Mané et du vieux port : géométrie à plat, place dans le repère du parcours, hauteur au-dessus de la mer. */
function basinWater([cx, cz]) {
  const { points, index } = basinSheet();
  const position = new Float32Array((points.length / 2) * 3);
  for (let i = 0; i < points.length / 2; i++) position.set([points[i * 2], 0, points[i * 2 + 1]], i * 3);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  geometry.boundingSphere.radius += 2; // les vagues
  return { geometry, at: [-cx, -cz], lift: (tide) => basinLevel(tide) - tide };
}

/** Distance (m) au-delà de laquelle les petites pièces d'un carré ne sont plus dessinées : à 1,5 km, une fenêtre fait moins d'un pixel. */
const FINE_RANGE = 1500;

/**
 * Fusionne les pièces d'un assembleur par carrés de `size` m, un objet par carré : un carré hors champ n'est pas dessiné.
 * D'un seul tenant, tout l'ensemble l'était à chaque image, d'un bout à l'autre de la côte.
 * `fine` : les pièces plus petites que cette diagonale (fenêtres, souches, haies, mobilier) forment un objet à part dans chaque carré,
 * qui disparaît quand la plus proche d'entre elles est à plus de FINE_RANGE de la caméra. Les murs et les toits restent.
 */
function tiles(builder, material, size = 1200, fine = 0) {
  const cells = new Map();
  const at = new THREE.Vector3();
  for (const g of builder.parts) {
    g.computeBoundingBox();
    g.boundingBox.getCenter(at);
    const small = g.boundingBox.getSize(new THREE.Vector3()).length() < fine;
    const key = `${Math.floor(at.x / size)}/${Math.floor(at.z / size)}/${small}`;
    if (!cells.has(key)) cells.set(key, Object.assign(new Builder(), { small }));
    cells.get(key).parts.push(g);
  }
  builder.parts = [];
  const group = new THREE.Group();
  for (const b of cells.values()) {
    const mesh = new THREE.Mesh(b.build(), material);
    if (!b.small) { group.add(mesh); continue; }
    mesh.geometry.computeBoundingSphere();
    const { center, radius } = mesh.geometry.boundingSphere;
    const lod = new THREE.LOD();
    lod.position.copy(center);
    mesh.position.copy(center).negate(); // la géométrie reste dans le repère du lieu
    lod.addLevel(mesh, 0);
    lod.addLevel(new THREE.Object3D(), FINE_RANGE + radius, 0.03);
    group.add(lod);
  }
  return group;
}

/** Assemble le décor dans le repère du parcours. `detail` est ignoré par les reflets. */
export function createKerbourgnec(def, sky, quality) {
  const land = hazeMaterial(sky);
  const contact = { uContact: { value: null }, uContactRect: { value: new THREE.Vector4() }, uRoads: { value: null }, uRoadRect: { value: new THREE.Vector4() } };
  const shoreline = hazeMaterial(sky, {}, 'sand', contact);
  const granite = hazeMaterial(sky, { flatShading: true, side: THREE.DoubleSide }, 'rock');
  const solid = hazeMaterial(sky, { flatShading: true, side: THREE.DoubleSide });
  const relief = terrain(shoreline);
  const { height } = relief.userData;
  const town = new Builder();
  houses(town);
  // Le bourg de Port-Haliguen a son propre objet : hors champ, il n'est pas dessiné. Fusionné aux maisons de l'école, il l'était toujours.
  const harbour = new Builder();
  harbourTown(harbour);
  pavilions(harbour);
  begRohu(town, groundAt);
  fort(town, height);
  furniture(town, height);
  const reef = new Builder();
  portOrange(town, reef, height);
  const stones = rocks(reef);
  const perches = stones.perches.map((p) => ({ x: p.x - def.center[0], y: p.y, z: p.z - def.center[1] }));
  {
    const { texture, rect } = contactMap(stones.feet, def.center);
    contact.uContact.value = texture;
    contact.uContactRect.value.copy(rect);
    shoreline.addEventListener('dispose', () => texture.dispose()); // rendue avec le relief, au changement de plan d'eau
  }
  {
    const { texture, rect } = roadMap(def.center);
    contact.uRoads.value = texture;
    contact.uRoadRect.value.copy(rect);
    shoreline.addEventListener('dispose', () => texture.dispose());
  }
  landmarks(town);
  const club = new Builder();
  const { y, poles } = school(club);
  const folk = new BeachLife(sky, poles);
  const life = new THREE.Mesh(new THREE.BufferGeometry(), solid);
  // Ni oyat dans une maison, ni sur le terre-plein de Beg Rohu, ni dans Port d'Orange.
  const open = (x, z) => {
    if (isYard(x, z) || isPort(x, z)) return false;
    for (let i = 0; i < HOUSES.length; i += 6) if (Math.hypot(x - HOUSES[i], z - HOUSES[i + 1]) < Math.hypot(HOUSES[i + 2], HOUSES[i + 3]) / 2 + 1.5) return false;
    return true;
  };
  const detail = [folk.group, roads(sky, height), ...greenery(sky, height, open), tiles(town, solid, 1200, 3), new THREE.Mesh(harbour.build(), solid), new THREE.Mesh(club.build(), solid), tiles(reef, granite), life, sign(y), begRohuSign(sky), trees(hazeMaterial(sky, { flatShading: true }))];
  // Tout ce qui tient au sol bouge avec la marée : l'eau, elle, reste au niveau zéro du jeu.
  const ground = new THREE.Group();
  const under = covered();
  const pontoons = new Pontoons(solid, def.center, under);
  ground.add(relief, ...extension(shoreline, under), ...portHaliguen(granite, solid), pontoons.piles, ...detail);
  const far = new THREE.Group();
  const skyline = horizon(land);
  const lighthouse = createTeignouse(sky, onStage(TEIGNOUSE.x, TEIGNOUSE.z));
  far.add(skyline, lighthouse);
  let eye = EYE;
  /** Garde l'horizon à sa place quand le bateau quitte l'ancien plan d'eau. Rend le point de vue s'il a bougé. */
  const follow = (x, z) => {
    const next = lookout(x + def.center[0], z + def.center[1]);
    if (next === eye || (next !== EYE && Math.hypot(next[0] - eye[0], next[1] - eye[1]) < 1)) return null;
    eye = next;
    skyline.userData.face(eye);
    [lighthouse.position.x, lighthouse.position.z] = onStage(TEIGNOUSE.x, TEIGNOUSE.z, eye);
    return eye;
  };
  for (const o of [ground, far]) o.position.set(-def.center[0], 0, -def.center[1]);
  const marks = shoreFor(def.center).marks.map((m) => createSeamark(m, solid));
  const moorings = new Moorings(sky, def.center, def.windFrom);
  const fleet = new Fleet(sky, def.center, quality, pontoons.floor); // bateaux amarrés de Port-Haliguen : décor, hors des reflets
  // Vedette de sauvetage SNS 142, à couple du ponton de la Baie, côté darse (demande du projet, d'après le plan du port).
  // Le poste le long du ponton n'est pas documenté : 40 m après son bout nord, étrave vers la passe, est un choix de jeu.
  const sns = lifeboat();
  const rescue = new THREE.Mesh(sns.hull, hazeMaterial(sky, { roughness: 0.6, side: THREE.DoubleSide }));
  {
    // Lettres blanches de la coque, dessinées une fois : numéro en haut de l'image, sigle en bas.
    const sheet = document.createElement('canvas');
    [sheet.width, sheet.height] = [512, 256];
    const pen = sheet.getContext('2d');
    Object.assign(pen, { fillStyle: '#ffffff', textAlign: 'center', textBaseline: 'middle' });
    pen.font = '700 96px Archivo, Arial, sans-serif';
    pen.fillText('SNS 142', 256, 66, 490);
    pen.font = '800 112px Archivo, Arial, sans-serif';
    pen.fillText('SNSM', 256, 194, 490);
    const map = new THREE.CanvasTexture(sheet);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    rescue.add(new THREE.Mesh(sns.marks, hazeMaterial(sky, { roughness: 0.6, side: THREE.DoubleSide, map, transparent: true, alphaTest: 0.4 })));
    const bay = PONTOONS.find(({ id }) => id === 'porigo-bay');
    const [[ax, az], [bx, bz]] = bay.path;
    const [dx, dz] = [(bx - ax) / bay.length, (bz - az) / bay.length];
    const off = bay.width.range[0] / 2 + 2.5 + 0.35; // demi-ponton, demi-largeur de la vedette, défenses
    const [x, z] = [ax + dx * 40 - dz * off, az + dz * 40 + dx * off];
    rescue.name = 'vedette SNS 142';
    rescue.userData.berth = { floor: elevation(x, z), draft: 0.85 };
    rescue.position.set(x - def.center[0], 0, z - def.center[1]);
    rescue.rotation.y = Math.atan2(dx, dz);
  }
  let up = null;
  let pathLevel = Infinity;
  const setTide = (level) => {
    rescue.position.y = lift(rescue.userData.berth, level);
    ground.position.y = -level;
    moorings.setTide(level);
    pontoons.setTide(level);
    fleet.setTide(level);
    for (const m of marks) if (m.userData.fixed) m.position.y = -level;
    // Le bas de la colonie, à 63 m, reste au sec.
    let dry = 63;
    while (dry > 36 && elevation(dry, 0) < level + 0.35) dry -= 1;
    if (Math.abs(level - pathLevel) > 0.12) { folk.setTide(level, 63 - dry); pathLevel = level; }
    if (up === 63 - dry) return;
    up = 63 - dry;
    const b = new Builder();
    beachLife(b, up);
    life.geometry.dispose();
    life.geometry = b.build();
  };
  setTide(0);
  return { objects: [ground, far, ...marks, ...pontoons.meshes, pontoons.station, ...moorings.meshes, ...fleet.meshes, fleet.floats, rescue], detail: [...detail, ...moorings.meshes, ...fleet.meshes, fleet.floats, rescue], fleet, marks, moorings, perches, folk, setTide, vessels: [{ x: rescue.position.x, z: rescue.position.z, heading: -rescue.rotation.y, length: sns.length }], follow, shore: depthMap(def.center), basin: basinWater(def.center) };
}
