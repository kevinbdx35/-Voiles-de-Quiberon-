// Digues, quais et épis de Port-Haliguen, d'après les coupes du relevé à 1 m (Litto3D, 2018-2019). Rien ici ne change les fonds.
import * as THREE from 'three';
import { Builder, cap, loft } from '../geometry.js';
import { PORT_GRID, QUAYS, SPURS, WORKS } from './haliguen.data.js';
import { elevation } from './kerbourgnec.js';

const HEM = 0.5; // ourlet enfoui au pied des ouvrages : largeur (m)
const STONE = '#8f8a7e';
const PLAIN = '#a9a8a3'; // épis : teinte neutre, leur parement n'est pas connu

/** Points d'un ouvrage, coupe par coupe, du bout vers la terre. */
export const surface = ({ across, sections }) => sections.map(([x, z, nx, nz, ...h]) => across.map((o, i) => [x + nx * o, h[i] / 100, z + nz * o]));

/** Digue ou quai : les coupes reliées entre elles, et un ourlet qui plonge sous le relief voisin. */
export function breakwater(work) {
  const out = (p, q) => {
    const n = Math.hypot(p[0] - q[0], p[2] - q[2]);
    return [p[0] + ((p[0] - q[0]) / n) * HEM, p[1] - 1, p[2] + ((p[2] - q[2]) / n) * HEM];
  };
  const rows = surface(work).map((row) => [out(row[0], row[1]), ...row, out(row.at(-1), row.at(-2))]);
  const end = (row, next) => row.map((p, i) => out(p, next[i]));
  return loft([end(rows[0], rows[1]), ...rows, end(rows.at(-1), rows.at(-2))], { flip: true });
}

/** Tracé de chaque épi, d'un seul tenant : la partie relevée, puis celle qui est déduite du feu. */
export function deflectors() {
  const list = new Map();
  for (const { name, line: [ax, az, bx, bz], top, wide } of SPURS) {
    if (!list.has(name)) list.set(name, { name, path: [[ax, az]], top: top / 100, wide });
    list.get(name).path.push([bx, bz]);
  }
  return [...list.values()];
}

/** Épi, approximatif : un mur simple, de la crête relevée jusque dans le fond. */
export function deflector({ path, top, wide }) {
  const foot = Math.min(...path.map(([x, z]) => elevation(x, z))) - 1;
  const sections = path.map(([x, z], i) => {
    const [a, b] = [path[Math.max(0, i - 1)], path[Math.min(path.length - 1, i + 1)]];
    const n = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const [ox, oz] = [(-(b[1] - a[1]) / n) * wide / 2, ((b[0] - a[0]) / n) * wide / 2];
    return [[x - ox, foot, z - oz], [x - ox, top, z - oz], [x + ox, top, z + oz], [x + ox, foot, z + oz]];
  });
  return [loft(sections, { closed: true, flip: true }), cap(sections[0]), cap(sections.at(-1), true)];
}

/**
 * Sommets du relief à 5 m recouverts par un ouvrage, avec la hauteur à ne pas dépasser.
 * Le relief dessiné y est abaissé pour ne pas percer l'ouvrage ; elevation() reste intacte.
 */
export function covered() {
  const [x0, z0, step, nx] = PORT_GRID;
  const under = new Map();
  for (const work of [...WORKS, ...QUAYS]) {
    const rows = surface(work).slice(0, WORKS.includes(work) ? -3 : undefined); // à la racine d'une digue, le relief reste entier et ferme le raccord
    const edge = [...rows.map((r) => r[0]), ...rows.at(-1), ...rows.map((r) => r.at(-1)).reverse(), ...[...rows[0]].reverse()];
    const inside = (x, z) => {
      let r = false;
      for (let i = 0, j = edge.length - 1; i < edge.length; j = i++) {
        const [a, b] = [edge[i], edge[j]];
        if ((a[2] > z) !== (b[2] > z) && x < ((b[0] - a[0]) * (z - a[2])) / (b[2] - a[2]) + a[0]) r = !r;
      }
      return r;
    };
    const known = new Map();
    // Le long des coupes, tous les mètres et demi : les quatre coins de la maille passent sous l'ouvrage.
    for (let i = 1; i < rows.length; i++) for (let j = 0; j < work.across.length; j++) {
      const [p, q] = [rows[i - 1][j], rows[i][j]];
      const n = Math.ceil(Math.hypot(q[0] - p[0], q[2] - p[2]) / 1.5);
      for (let t = 0; t <= n; t++) {
        const [x, y, z] = p.map((v, k) => v + ((q[k] - v) * t) / n);
        const [a, b] = [Math.floor((x - x0) / step), Math.floor((z - z0) / step)];
        for (const [c, d] of [[a, b], [a + 1, b], [a, b + 1], [a + 1, b + 1]]) {
          const k = d * nx + c;
          if (!known.has(k)) known.set(k, inside(x0 + c * step, z0 + d * step));
          if (known.get(k)) under.set(k, Math.min(y - 0.3, under.get(k) ?? Infinity));
        }
      }
    }
  }
  return under;
}

/** Tous les ouvrages, tels qu'ils sont dessinés : la même géométrie arrête les bateaux (harbour.js). */
export const solids = () => [
  ...[...WORKS, ...QUAYS].map((work) => ({ name: work.name, geometry: breakwater(work) })),
  ...deflectors().flatMap((d) => deflector(d).map((geometry) => ({ name: d.name, geometry }))),
];

/** Un objet par digue, pour écarter celles qui sont hors champ, un pour tous les quais et un pour les deux épis. */
export function portHaliguen(stone, plain) {
  const walls = new Builder();
  for (const d of deflectors()) for (const g of deflector(d)) walls.add(g, PLAIN);
  const meshes = WORKS.map((work) => {
    const m = new THREE.Mesh(new Builder().add(breakwater(work), STONE).build(), stone);
    m.name = work.name;
    return m;
  });
  const quays = new Builder();
  for (const quay of QUAYS) quays.add(breakwater(quay), STONE);
  meshes.push(new THREE.Mesh(quays.build(), stone), new THREE.Mesh(walls.build(), plain));
  meshes.at(-2).name = 'quais';
  meshes.at(-1).name = 'épis';
  return meshes;
}
