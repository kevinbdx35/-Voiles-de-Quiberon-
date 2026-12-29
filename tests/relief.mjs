// Relief de Port-Haliguen : les 41 points soulevés par un pieu et les 19 soulevés par le mur du Mané sont réparés, et rien d'autre ne bouge.
// Références du commit 58cfd90 pour les pieux ; le mur est contrôlé dans tests/mane.mjs. Sans DOM.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import * as data from '../src/places/haliguen.data.js';
import { elevation, surveyed } from '../src/places/kerbourgnec.js';
import { PONTOONS } from '../src/places/pontoons.data.js';

const { PORT, PORT_GRID: [x0, z0, step, nx, nz], PORT_REPAIRED, PORT_WALLED, PORT_HOLES, PILES } = data;
const rank = (x, z) => ((z - z0) / step) * nx + (x - x0) / step;
const digest = (v) => createHash('sha256').update(JSON.stringify(v)).digest('hex');

// [x, z, altitude d'origine, altitude corrigée], en cm pour les altitudes.
const REPAIRED = [
  [2070, 2850, 60, -431], [2075, 2850, 393, -307], [2090, 2870, 96, -243], [2105, 2895, 328, -400], [2125, 2915, 56, -201],
  [2065, 2920, 181, -402], [2075, 2930, -76, -390], [2080, 2930, 156, -386], [2090, 2930, 290, -408], [2070, 2955, 314, -376],
  [2095, 2965, 268, -403], [2105, 2975, 148, -398], [2110, 2975, 465, -403], [2120, 2975, 277, -416], [2065, 2980, 373, -366],
  [2100, 2995, 76, -379], [2100, 3000, 176, -375], [2055, 3005, 99, -348], [2055, 3010, 294, -358], [2140, 3010, 141, -407],
  [2015, 3025, 183, -232], [2090, 3025, 374, -363], [2130, 3030, -268, -384], [2135, 3030, -257, -389], [2045, 3035, 55, -328],
  [2050, 3035, 417, -326], [2130, 3035, 209, -379], [2045, 3040, -260, -312], [2050, 3040, -126, -323], [2080, 3055, 43, -325],
  [2040, 3060, 66, -278], [2080, 3060, 404, -304], [2120, 3060, 161, -344], [2125, 3060, -175, -362], [2075, 3080, -12, -303],
  [2115, 3085, 91, -315], [2115, 3090, -147, -308], [2100, 3110, -199, -283], [2105, 3110, 8, -282], [2100, 3115, -199, -278],
  [2105, 3115, 234, -286],
];
// Pied ou sommet d'un ouvrage, pris un temps pour des restes de pontons : [x, z, altitude en cm].
const KEPT = [
  [1750, 2845, -112], [1755, 2850, -200], [2040, 2875, -167], [2045, 2875, 416], [2050, 2875, 416], [2050, 2880, 414],
  [2155, 2960, -40], [2160, 2970, -184], [1865, 3005, -148], [1870, 3005, -196], [2020, 3005, 420], [1865, 3060, -22],
  [2155, 3090, -185],
];
// Petites bosses immergées près des pontons, d'origine inconnue : [x, z, altitude du jeu en mm].
const BUMPS = [
  [1697, 2770, -2360], [1698, 2761, -537], [1708, 2793, -2850], [1713, 2792, -2716], [1716, 2793, -2731], [1717, 2786, -2647], [1721, 2741, -1081],
  [1721, 2784, -2755], [1726, 2779, -2717], [1727, 2736, -1495], [1734, 2771, -3059], [1735, 2769, -3132], [1740, 2722, -604], [1743, 2717, -27],
  [1746, 2716, -499], [1749, 2713, -594], [1759, 2704, -1105], [1793, 2898, -2648], [1794, 2904, 1261], [1796, 2906, 1677], [1799, 2884, -3296],
  [1859, 2891, -3166], [1878, 2662, -3676], [1887, 2930, -3204], [1895, 2931, -3404], [1895, 2955, -3080], [1898, 2956, -3102], [1899, 2961, -3149],
  [1904, 2966, -3154], [1907, 2969, -3264], [1909, 2970, -3276], [1915, 2969, -3508], [1921, 2670, -996], [2116, 2907, -2640], [2148, 2947, -2218],
  [2150, 2951, -2618], [2162, 3080, -122],
];

// 1. Les 41 points : coordonnées, valeurs d'origine et valeurs corrigées.
assert.equal(REPAIRED.length, 41);
assert.deepEqual(PORT_REPAIRED, REPAIRED.map(([x, z, was]) => [rank(x, z), was]));
for (const [x, z, was, now] of REPAIRED) {
  assert.equal(PORT[rank(x, z)], now, `point corrigé ${x}, ${z}`);
  assert.ok(now < was, `la correction creuse, elle ne comble pas : ${x}, ${z}`);
}

// 2. Tout le reste : sans les points réparés, puis avec leurs valeurs d'origine, le relief est celui du relevé.
assert.equal(PORT_WALLED.length, 19);
const mended = new Set([...PORT_REPAIRED, ...PORT_WALLED].map(([k]) => k));
assert.equal(mended.size, 60, 'un point est réparé deux fois');
assert.equal(digest(PORT.filter((_, k) => !mended.has(k))), '93161d3a88826e82f0898e06c66ec2c1f8e566651cda076fbf2da8eab47a3ac9', 'un point hors liste a changé');
const before = [...PORT];
for (const [k, was] of [...PORT_REPAIRED, ...PORT_WALLED]) before[k] = was;
assert.equal(digest(before), '7d2b06f68829aa26f4e40e10d2f0bef1620b9230e1b2e48ca2137c139205a36b', "le relief d'origine n'est plus restituable");
assert.equal(digest([data.APPROACH, data.PORT_HOLES, data.APPROACH_HOLES, data.COAST]), '1304a825eb27fb1cf8c0300ac9a1b63a0435af0495b112975b7e6ff432ab2f66', "l'approche, les trous ou la côte ont changé");

// 3 et 4. Points conservés.
assert.equal(KEPT.length, 13);
for (const [x, z, h] of KEPT) assert.equal(PORT[rank(x, z)], h, `point d'ouvrage ${x}, ${z}`);
assert.equal(BUMPS.length, 37);
for (const [x, z, h] of BUMPS) assert.equal(Math.round(elevation(x, z) * 1000), h, `bosse ${x}, ${z}`);

// 5. Autour des points corrigés, ce qui sort de l'eau à mi-marée tient à un ouvrage ou à la terre.
const isolated = (h) => {
  const seen = new Map();
  const size = (k) => {
    if (seen.has(k)) return seen.get(k).size;
    const group = new Set([k]);
    for (const q of group) for (const d of [-nx - 1, -nx, -nx + 1, -1, 1, nx - 1, nx, nx + 1]) if (h[q + d] > -60) group.add(q + d);
    for (const q of group) seen.set(q, group);
    return group.size;
  };
  const list = new Set();
  for (const k of mended) for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) if (h[k + j * nx + i] > -60 && size(k + j * nx + i) < 50) list.add(k + j * nx + i);
  return list.size;
};
assert.ok(isolated(before) > 20, 'le contrôle ne voit pas les pics du relevé');
assert.equal(isolated(PORT), 0, "il reste un pic isolé hors de l'eau");

// 6. Aucune sonde sur un point corrigé ni dans les mailles qui s'y appuient ; ailleurs, elles restent.
for (const [x, z] of REPAIRED) for (const [i, j] of [[0, 0], [-4, -4], [4, -4], [-4, 4], [4, 4]]) assert.ok(!surveyed(x + i, z + j), `sonde en ${x + i}, ${z + j}`);
const holes = new Set(PORT_HOLES);
let blind = 0;
for (let j = 8; j < nz - 9; j++) for (let i = 8; i < nx - 9; i++) {
  const corners = [0, 1, nx, nx + 1].map((d) => j * nx + i + d);
  const seen = surveyed(x0 + (i + 0.5) * step, z0 + (j + 0.5) * step);
  assert.equal(seen, !corners.some((k) => holes.has(k) || mended.has(k)), `sonde de la maille ${i}, ${j}`);
  if (!seen) blind++;
}
assert.ok(blind > 100);

// 7. Digues, quais et épis.
assert.equal(digest([data.WORKS, data.QUAYS, data.SPURS, data.DEFLECTORS, data.PIERS]), '2c0176a432864b6a9a43b1bb5bc66076384024885e53894053e46c73ed47914a', 'un ouvrage a changé');

// Les pieux restent connus : chacun près de son ponton, et le point du relief le plus proche est corrigé.
assert.equal(PILES.length, 25);
for (const [x, z, , on] of PILES) {
  const { path } = PONTOONS.find((p) => p.id === on);
  const gap = Math.min(...path.slice(1).map(([c, d], i) => {
    const [a, b] = path[i];
    const t = Math.max(0, Math.min(1, ((x - a) * (c - a) + (z - b) * (d - b)) / ((c - a) ** 2 + (d - b) ** 2)));
    return Math.hypot(x - a - t * (c - a), z - b - t * (d - b));
  }));
  assert.ok(gap < 3, `pieu ${x}, ${z} à ${gap.toFixed(1)} m de ${on}`);
  assert.ok(mended.has(rank(Math.round(x / step) * step, Math.round(z / step) * step)), `le pieu ${x}, ${z} soulève encore le relief`);
}
console.log(`relief : ${REPAIRED.length} points réparés sous les pieux, ${PORT_WALLED.length} sous le mur du Mané, ${PORT.length - mended.size} inchangés, ${KEPT.length} points d'ouvrage et ${BUMPS.length} bosses conservés, ${PILES.length} pieux connus`);
