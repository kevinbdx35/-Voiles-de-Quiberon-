// Pontons flottants des deux darses de Port-Haliguen : dessin seul, aucun contact. Tracés et largeurs : pontoons.data.js.
// Teintes, épaisseur, hauteur et pieux sont interprétés. Catways et passerelles, dont la position n'est pas relevée, ne sont pas dessinés.
import * as THREE from 'three';
import { Builder } from '../geometry.js';
import { PILES, PORT_GRID } from './haliguen.data.js';
import { solids } from './haliguen.js';
import { elevation } from './kerbourgnec.js';
import { PONTOONS } from './pontoons.data.js';

/** Hauteur du pont au-dessus de l'eau (m). Estimée : aucune source ne la donne. */
export const FREEBOARD = 0.5;
/** Largeur (m) d'un accès dont la largeur est inconnue. Estimée : milieu de la fourchette des pontons voisins. */
const WIDTH = 2.55;
const DECK = 0.18; // épaisseur du platelage (m), estimée
const DRAFT = 0.7; // flotteurs sous l'eau (m), estimés : assez pour ne pas se montrer dans un creux
const SPAN = 4; // longueur d'un tronçon (m), pour épouser le fond à basse mer
/** Hauteur minimale des pieux (m) : le lidar n'en a parfois touché que le flanc, et un pieu dépasse le ponton à pleine mer. Estimée, comme le rayon. */
const PILE_TOP = 3.9;
export const PILE_RADIUS = 0.2;
const DRY = 1e-3;

const TIMBER = '#c4b697';
const FLOAT = '#4d5352';
const STEEL = '#5c6366';

/** Le Mané et le vieux port restent fermés : leurs pontons ne sont pas dessinés. */
export const DRAWN = PONTOONS.filter(({ area }) => area === 'castero' || area === 'porigo');

/**
 * Décalage du dessin vers l'eau (m), au début et à la fin du tracé ; positif : à droite du sens de parcours.
 * Les tracés sont précis à 2 ou 3 m, les quais à 1 m : sans cela, ces pontons entreraient dans les murs. Les données restent intactes.
 */
export const SHIFT = {
  'castero-d': [1.5, 0],
  'castero-quay': [-1.5, -1.5],
  'porigo-bay': [0, 2],
  'porigo-fishing': [0.5, 0.5],
  'porigo-mole-east': [-1.5, -1.5],
  'porigo-mole-west': [3, 3],
};

const middle = ({ width }) => width && (width.range[0] + width.range[1]) / 2;

/** Largeur dessinée : milieu de la fourchette ; une barre prend celle de son ponton. */
export const widthOf = (p) => middle(p) ?? middle(PONTOONS.find(({ id }) => id === p.on) ?? {}) ?? WIDTH;

/** Axe dessiné : le tracé des données, décalé vers l'eau le long des quais. */
export function axis({ id, path }) {
  const [from, to] = SHIFT[id] ?? [0, 0];
  if (!from && !to) return path;
  const unit = path.slice(1).map(([x, z], i) => {
    const [dx, dz] = [x - path[i][0], z - path[i][1]];
    const n = Math.hypot(dx, dz);
    return [dx / n, dz / n, n];
  });
  const total = unit.reduce((s, u) => s + u[2], 0);
  let along = 0;
  return path.map(([x, z], i) => {
    const [a, b] = [unit[Math.max(0, i - 1)], unit[Math.min(unit.length - 1, i)]];
    const s = from + ((to - from) * along) / total;
    along += unit[i]?.[2] ?? 0;
    // À un angle, le point suit la bissectrice, sans jamais partir en pointe.
    const [nx, nz] = [-(a[1] + b[1]), a[0] + b[0]];
    const k = s / Math.max(1, (nx * nx + nz * nz) / 2);
    return [x + nx * k, z + nz * k];
  });
}

/** Tronçons droits [x0, z0, x1, z1], prolongés aux angles juste assez pour fermer le coin extérieur. */
export function legs(path, width) {
  const turn = path.map((p, i) => {
    if (!i || i === path.length - 1) return 0;
    const a = Math.atan2(p[1] - path[i - 1][1], p[0] - path[i - 1][0]);
    const b = Math.atan2(path[i + 1][1] - p[1], path[i + 1][0] - p[0]);
    const t = Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a)));
    return (width / 2) * Math.min(1, Math.tan(Math.min(t, 3) / 2));
  });
  return path.slice(1).map(([x, z], i) => {
    const [u, v] = path[i];
    const n = Math.hypot(x - u, z - v);
    const [dx, dz] = [(x - u) / n, (z - v) / n];
    return [u - dx * turn[i], v - dz * turn[i], x + dx * turn[i + 1], z + dz * turn[i + 1]];
  });
}

/** Hauteur de ce qui est dessiné sous un point : relief abaissé sous les ouvrages (`under`, de covered()), et ouvrages. */
export function seabed(under) {
  const [x0, z0, step, nx] = PORT_GRID;
  const cells = new Map();
  for (const { geometry } of solids()) {
    const { index, attributes: { position: p } } = geometry;
    for (let i = 0; i < index.count; i += 3) {
      const t = [0, 1, 2].flatMap((k) => { const v = index.getX(i + k); return [p.getX(v), p.getY(v), p.getZ(v)]; });
      const [xs, zs] = [[t[0], t[3], t[6]], [t[2], t[5], t[8]]];
      for (let a = Math.floor(Math.min(...xs) / step); a <= Math.max(...xs) / step; a++) for (let b = Math.floor(Math.min(...zs) / step); b <= Math.max(...zs) / step; b++) {
        const k = b * 1e4 + a;
        if (!cells.has(k)) cells.set(k, []);
        cells.get(k).push(t);
      }
    }
    geometry.dispose();
  }
  const known = new Map();
  const corner = (i, j) => {
    const k = j * nx + i;
    if (!known.has(k)) known.set(k, Math.min(elevation(x0 + i * step, z0 + j * step), under.get(k) ?? Infinity));
    return known.get(k);
  };
  return (x, z) => {
    const [u, v] = [(x - x0) / step, (z - z0) / step];
    const [i, j] = [Math.floor(u), Math.floor(v)];
    const [s, t] = [u - i, v - j];
    // Mêmes deux triangles par maille que la nappe de relief de landscape.js.
    const [b, c] = [corner(i + 1, j), corner(i, j + 1)];
    const a = s + t < 1 ? corner(i, j) : corner(i + 1, j + 1);
    let h = s + t < 1 ? a + (b - a) * s + (c - a) * t : a + (c - a) * (1 - s) + (b - a) * (1 - t);
    for (const p of cells.get(Math.floor(z / step) * 1e4 + Math.floor(x / step)) ?? []) {
      const d = (p[3] - p[0]) * (p[8] - p[2]) - (p[6] - p[0]) * (p[5] - p[2]);
      if (Math.abs(d) < 1e-6) continue; // face verticale
      const m = ((x - p[0]) * (p[8] - p[2]) - (p[6] - p[0]) * (z - p[2])) / d;
      const n = ((p[3] - p[0]) * (z - p[2]) - (x - p[0]) * (p[5] - p[2])) / d;
      if (m >= 0 && n >= 0 && m + n <= 1) h = Math.max(h, p[1] + m * (p[4] - p[1]) + n * (p[7] - p[1]));
    }
    return h;
  };
}

/**
 * Un objet par darse, pour écarter celle qui est hors champ, et un pour les pieux.
 * L'eau du jeu reste au niveau zéro : les pontons flottent donc sans bouger, et seuls ceux que le fond rattrape sont soulevés.
 */
export class Pontoons {
  /** @param material matériau terrestre commun ; `under` : relief abaissé sous les ouvrages, de covered() */
  constructor(material, [cx, cz], under) {
    const floor = seabed(under);
    this.level = null;
    this.meshes = ['castero', 'porigo'].map((area) => {
      const b = new Builder();
      const rest = []; // par sommet : niveau de marée sous lequel il touche le fond
      for (const p of DRAWN) if (p.area === area) this.lay(b, p, floor, rest);
      const mesh = new THREE.Mesh(b.build(), material);
      const { position } = mesh.geometry.attributes;
      mesh.name = `pontons ${area}`;
      mesh.position.set(-cx, 0, -cz);
      mesh.geometry.computeBoundingSphere();
      mesh.geometry.boundingSphere.radius += 3; // marge pour les tronçons posés
      const loose = rest.flatMap((at, i) => (at > -4 ? [[i, at, position.getY(i)]] : []));
      mesh.userData = { loose, highest: loose.reduce((m, l) => Math.max(m, l[1]), -Infinity), raised: false };
      return mesh;
    });
    const poles = new Builder();
    for (const [x, z, top] of PILES) {
      const foot = floor(x, z) - 1;
      const head = Math.max(top / 100, PILE_TOP);
      poles.add(new THREE.CylinderGeometry(PILE_RADIUS, PILE_RADIUS, head - foot, 10), STEEL, { pos: [x, (head + foot) / 2, z] });
    }
    this.piles = new THREE.Mesh(poles.build(), material); // plantés dans le fond : ils bougent avec le sol
    this.piles.name = 'pieux';
    this.setTide(0);
  }

  lay(b, p, floor, rest) {
    const width = widthOf(p);
    const spans = legs(axis(p), width).map(([x0, z0, x1, z1]) => {
      const length = Math.hypot(x1 - x0, z1 - z0);
      const [dx, dz] = [(x1 - x0) / length, (z1 - z0) / length];
      const n = Math.max(1, Math.round(length / SPAN));
      // Un tronçon repose sur le point le plus haut qu'il couvre, d'un bord à l'autre.
      const heights = Array.from({ length: n * 4 + 1 }, (_, i) => Math.max(...[-0.5, -0.25, 0, 0.25, 0.5].map((o) => {
        const s = (length * i) / (n * 4);
        return floor(x0 + dx * s - dz * o * width, z0 + dz * s + dx * o * width);
      })));
      const at = Array.from({ length: n + 1 }, (_, i) => Math.max(...heights.slice(Math.max(0, i * 4 - 4), i * 4 + 5)));
      return { x0, z0, x1, z1, length, dx, dz, n, at };
    });
    // Aux angles, les deux tronçons gardent la même hauteur.
    spans.slice(1).forEach((s, i) => { s.at[0] = spans[i].at[spans[i].n] = Math.max(s.at[0], spans[i].at[spans[i].n]); });
    for (const { x0, z0, x1, z1, length, dx, dz, n, at } of spans) {
      const box = (thick, wide, top, color) => {
        const g = new THREE.BoxGeometry(length, thick, wide, n, 1, 1).toNonIndexed();
        const { position } = g.attributes;
        for (let i = 0; i < position.count; i++) rest.push(at[Math.round((position.getX(i) / length + 0.5) * n)] - FREEBOARD + DECK);
        b.add(g, color, { pos: [(x0 + x1) / 2, top - thick / 2, (z0 + z1) / 2], rot: [0, -Math.atan2(dz, dx), 0] });
      };
      box(DECK, width, FREEBOARD, TIMBER);
      box(FREEBOARD - DECK + DRAFT, width - 0.3, FREEBOARD - DECK, FLOAT);
    }
  }

  /** Soulève les tronçons que le fond rattrape. Rien n'est recalculé tant que tout flotte. */
  setTide(level) {
    if (this.level !== null && Math.abs(level - this.level) < 0.01) return;
    this.level = level;
    for (const { geometry, userData: u } of this.meshes) {
      const raised = u.highest > level + DRY;
      if (!raised && !u.raised) continue;
      const { position } = geometry.attributes;
      for (const [i, at, y] of u.loose) position.setY(i, y + Math.max(0, at - level));
      position.needsUpdate = true;
      u.raised = raised;
    }
  }
}
