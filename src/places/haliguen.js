// Digues, quais et épis de Port-Haliguen, d'après les coupes du relevé à 1 m (Litto3D, 2018-2019). Rien ici ne change les fonds.
import * as THREE from 'three';
import { Builder, cap, loft } from '../geometry.js';
import { PORT_GRID, QUAYS, SPURS, WORKS } from './haliguen.data.js';
import { LIGHTS } from './lights.data.js';
import { elevation } from './kerbourgnec.js';
import { lighthouseParts } from './lighthouse.js';
import { maneParts } from './mane.js';

const HEM = 0.5; // ourlet enfoui au pied des ouvrages : largeur (m)
const STONE = '#8f8a7e';
const PLAIN = '#a9a8a3'; // épis : teinte neutre, leur parement n'est pas connu

// Feux de la passe. Seules leur position et leur couleur sont documentées (lights.data.js) : la forme, les dimensions,
// les teintes et la hauteur de la lanterne sont ESTIMÉES, pour que l'entrée se reconnaisse de jour. Ce n'est pas un relevé.
// Ils ne font pas partie de solids() : aucun contact, et la passe garde sa largeur.
const PASS_LIGHTS = [
  { name: 'Port-Haliguen, môle sud-est', spur: 'épi est', color: '#c9302a' },
  { name: 'Port-Haliguen, môle nord-ouest', spur: 'épi ouest', color: '#1f9a58' },
];
/** Hauteur du foyer (m, par rapport à la mi-marée), estimée : la lumière de nuit sort de là. */
export const LANTERN = 10;
const SHAFT = 0.65; // rayon du fût (m), estimé
/** Vrai pour un feu qui a son support dessiné dans la passe. */
export const onPassLight = (name) => PASS_LIGHTS.some((l) => l.name === name);

/** Support et lanterne de chaque feu, posés sur la crête de leur épi : [géométrie, teinte, position]. */
function passLights() {
  const parts = [];
  for (const { name, spur, color } of PASS_LIGHTS) {
    const { x, z } = LIGHTS.find((l) => l.name === name);
    const base = SPURS.find((s) => s.name === spur).top / 100;
    const drum = (r0, r1, y0, y1, tint, sides = 12) => parts.push([new THREE.CylinderGeometry(r1, r0, y1 - y0, sides), tint, [x, (y0 + y1) / 2, z]]);
    drum(SHAFT + 0.1, SHAFT + 0.1, base - 0.2, base + 0.3, '#8d8c86'); // socle
    drum(SHAFT, SHAFT - 0.07, base + 0.3, 6.4, '#e9ebe7'); // fût blanc
    drum(SHAFT - 0.07, SHAFT - 0.1, 6.4, LANTERN - 0.95, color); // haut du fût, à la couleur du feu
    drum(SHAFT + 0.35, SHAFT + 0.35, LANTERN - 0.95, LANTERN - 0.8, '#3b4146'); // galerie
    drum(SHAFT, SHAFT, LANTERN - 0.8, LANTERN + 0.7, color); // lanterne
    drum(SHAFT + 0.12, 0.08, LANTERN + 0.7, LANTERN + 1.35, '#3b4146'); // toit
  }
  return parts;
}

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

/** Un objet par digue, pour écarter celles qui sont hors champ, un pour tous les quais et un pour les deux épis, leurs feux, le mur du Mané et le vieux phare. */
export function portHaliguen(stone, plain) {
  const walls = new Builder();
  for (const d of deflectors()) for (const g of deflector(d)) walls.add(g, PLAIN);
  for (const [g, tint, pos] of passLights()) walls.add(g, tint, { pos });
  // Mur et porte du Mané : hors de solids(), car noyés ils ne couperaient plus rien. Leur barrière est dans mane.js.
  for (const [g, tint, place] of maneParts()) walls.add(g, tint, place);
  // Vieux phare : décor seul, hors de solids(). Aucun bateau ne l'atteint, derrière la barrière du Mané.
  for (const [g, tint, place] of lighthouseParts()) walls.add(g, tint, place);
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
