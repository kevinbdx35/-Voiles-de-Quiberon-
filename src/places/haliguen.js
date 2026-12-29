// Digues et épis de Port-Haliguen, d'après les coupes du relevé à 1 m (Litto3D, 2018-2019). Rien ici ne change les fonds.
import * as THREE from 'three';
import { Builder, cap, loft } from '../geometry.js';
import { PORT_GRID, SPURS, WORKS } from './haliguen.data.js';
import { elevation } from './kerbourgnec.js';

const HEM = 0.5; // ourlet enfoui au pied des ouvrages : largeur (m)
const STONE = '#8f8a7e';
const PLAIN = '#a9a8a3'; // épis : teinte neutre, leur parement n'est pas connu

/** Points d'un ouvrage, coupe par coupe, du bout vers la terre. */
export const surface = ({ across, sections }) => sections.map(([x, z, nx, nz, ...h]) => across.map((o, i) => [x + nx * o, h[i] / 100, z + nz * o]));

/** Digue : les coupes reliées entre elles, et un ourlet qui plonge sous le relief voisin. */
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
 * Sommets du relief à 5 m recouverts par une digue, avec la hauteur à ne pas dépasser.
 * Le relief dessiné y est abaissé pour ne pas percer l'ouvrage ; elevation() reste intacte.
 */
export function covered() {
  const [x0, z0, step, nx] = PORT_GRID;
  const under = new Map();
  for (const work of WORKS) {
    const rows = surface(work).slice(0, -3); // à la racine, le relief reste entier et ferme le raccord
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
    for (let i = 1; i < rows.length; i++) for (let j = 1; j < work.across.length; j++) {
      const quad = [rows[i][j], rows[i - 1][j], rows[i][j - 1], rows[i - 1][j - 1]];
      const [xs, ys, zs] = [0, 1, 2].map((k) => quad.map((p) => p[k]));
      const low = Math.min(...ys) - 0.3;
      for (let b = Math.ceil((Math.min(...zs) - z0) / step) - 1; b <= (Math.max(...zs) - z0) / step + 1; b++) {
        for (let a = Math.ceil((Math.min(...xs) - x0) / step) - 1; a <= (Math.max(...xs) - x0) / step + 1; a++) {
          const k = b * nx + a;
          if (!known.has(k)) known.set(k, inside(x0 + a * step, z0 + b * step));
          if (known.get(k)) under.set(k, Math.min(low, under.get(k) ?? Infinity));
        }
      }
    }
  }
  return under;
}

/** Un objet par digue, pour écarter celles qui sont hors champ, et un seul pour les deux épis. */
export function portHaliguen(stone, plain) {
  const walls = new Builder();
  for (const d of deflectors()) for (const g of deflector(d)) walls.add(g, PLAIN);
  const meshes = WORKS.map((work) => {
    const m = new THREE.Mesh(new Builder().add(breakwater(work), STONE).build(), stone);
    m.name = work.name;
    return m;
  });
  meshes.push(new THREE.Mesh(walls.build(), plain));
  meshes.at(-1).name = 'épis';
  return meshes;
}
