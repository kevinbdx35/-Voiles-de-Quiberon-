// Contact avec les ouvrages de Port-Haliguen : la géométrie dessinée, coupée au niveau de l'eau. Aucune donnée propre, aucun effet sur les fonds.
import { solids } from './haliguen.js';

const CELL = 4; // maille de recherche (m)
const BODY = 0.1; // la carène touche un peu sous la flottaison (m)
const DRIFT = 0.02; // marée : la coupe est refaite au-delà de cet écart (m)
const DEEP = 12; // recherche de la sortie pour un bateau pris dans un ouvrage (m)

const key = (i, j) => i * 100003 + j;

/** Range un élément dans toutes les mailles que couvre son emprise. */
function file(grid, item, x0, z0, x1, z1) {
  for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) {
    for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) {
      const k = key(i, j);
      if (grid.has(k)) grid.get(k).push(item);
      else grid.set(k, [item]);
    }
  }
}

/** Triangles des ouvrages, tels qu'ils sont dessinés : [ax, ay, az, bx, by, bz, cx, cy, cz], et leur emprise. */
function load() {
  const list = [];
  const rims = []; // bords libres du maillage : ils peuvent finir au-dessus de l'eau
  const grid = new Map();
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  solids().forEach(({ geometry }, work) => {
    const { array } = geometry.attributes.position;
    const { index } = geometry;
    const sides = new Map();
    for (let i = 0; i < index.count; i += 3) {
      const p = [0, 1, 2].flatMap((k) => { const v = index.getX(i + k) * 3; return [array[v], array[v + 1], array[v + 2]]; });
      const t = { p, work, low: Math.min(p[1], p[4], p[7]), high: Math.max(p[1], p[4], p[7]) };
      const b = [Math.min(p[0], p[3], p[6]), Math.min(p[2], p[5], p[8]), Math.max(p[0], p[3], p[6]), Math.max(p[2], p[5], p[8])];
      list.push(t);
      for (const k of [0, 1, 2]) {
        const [a, b] = [index.getX(i + k), index.getX(i + ((k + 1) % 3))];
        const id = Math.min(a, b) * 1e6 + Math.max(a, b);
        if (!sides.delete(id)) sides.set(id, [a, b]);
      }
      file(grid, t, ...b);
      for (const k of [0, 1]) { box[k] = Math.min(box[k], b[k]); box[k + 2] = Math.max(box[k + 2], b[k + 2]); }
    }
    for (const [a, b] of sides.values()) rims.push({ work, a: [...array.slice(a * 3, a * 3 + 3)], b: [...array.slice(b * 3, b * 3 + 3)] });
    geometry.dispose();
  });
  return { list, rims, grid, box };
}

let shared = null; // les mêmes triangles pour toutes les parties

export class Harbour {
  constructor([cx, cz]) {
    shared ??= load(); // au départ, pour ne pas saccader en arrivant au port
    Object.assign(this, { cx, cz, level: null, edges: null });
  }

  /** Vrai si un ouvrage sort de l'eau en ce point (repère de l'école). `but` : ouvrage à ignorer. */
  solid(x, z, but = -1) {
    for (const { p, work, high } of shared.grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) ?? []) {
      if (work === but || high <= this.level) continue;
      const d = (p[3] - p[0]) * (p[8] - p[2]) - (p[6] - p[0]) * (p[5] - p[2]);
      if (Math.abs(d) < 1e-6) continue; // face verticale
      const m = ((x - p[0]) * (p[8] - p[2]) - (p[6] - p[0]) * (z - p[2])) / d;
      const n = ((p[3] - p[0]) * (z - p[2]) - (x - p[0]) * (p[5] - p[2])) / d;
      if (m >= 0 && n >= 0 && m + n <= 1 && p[1] + m * (p[4] - p[1]) + n * (p[7] - p[1]) > this.level) return true;
    }
    return false;
  }

  /** Ligne d'eau des ouvrages : un segment par triangle traversé, et les bords libres restés au-dessus de l'eau. */
  cut(level) {
    this.level = level;
    this.edges = new Map();
    const add = (work, s) => file(this.edges, { s, work }, Math.min(s[0], s[2]), Math.min(s[1], s[3]), Math.max(s[0], s[2]), Math.max(s[1], s[3]));
    for (const { p, work, low, high } of shared.list) {
      if (low > level || high <= level) continue;
      const s = [];
      for (let a = 0; a < 9; a += 3) {
        const b = (a + 3) % 9;
        if ((p[a + 1] > level) === (p[b + 1] > level)) continue;
        const t = (level - p[a + 1]) / (p[b + 1] - p[a + 1]);
        s.push(p[a] + t * (p[b] - p[a]), p[a + 2] + t * (p[b + 2] - p[a + 2]));
      }
      add(work, s);
    }
    for (const { work, a, b } of shared.rims) {
      const at = (p, q) => {
        const t = p[1] > level ? 0 : (level - p[1]) / (q[1] - p[1]);
        return [p[0] + t * (q[0] - p[0]), p[2] + t * (q[2] - p[2])];
      };
      if (Math.max(a[1], b[1]) > level) add(work, [...at(a, b), ...at(b, a)]);
    }
  }

  /** Point de la ligne d'eau le plus proche, à moins de `reach`. `open` : écarte ceux qu'un autre ouvrage recouvre. */
  nearest(x, z, reach, open = false) {
    let best = null;
    let d = reach;
    const seen = open ? new Set() : null;
    for (let i = Math.floor((x - reach) / CELL); i <= Math.floor((x + reach) / CELL); i++) {
      for (let j = Math.floor((z - reach) / CELL); j <= Math.floor((z + reach) / CELL); j++) {
        for (const e of this.edges.get(key(i, j)) ?? []) {
          if (seen?.has(e)) continue;
          seen?.add(e);
          const [ax, az, bx, bz] = e.s;
          const [dx, dz] = [bx - ax, bz - az];
          const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
          const [px, pz] = [ax + dx * t, az + dz * t];
          const r = Math.hypot(x - px, z - pz);
          if (r >= d || (open && this.solid(px, pz, e.work))) continue;
          d = r;
          best = { x: px, z: pz, d: r };
        }
      }
    }
    return best;
  }

  /**
   * Contact d'un disque avec les ouvrages, dans le repère du jeu : point touché, ou null.
   * `inside` : le centre est déjà dans l'ouvrage, le point est la sortie la plus proche.
   */
  touch(gx, gz, radius, tide) {
    const [x, z] = [gx + this.cx, gz + this.cz];
    const [x0, z0, x1, z1] = shared.box;
    if (x < x0 - radius || x > x1 + radius || z < z0 - radius || z > z1 + radius) return null;
    const level = tide - BODY;
    if (this.level === null || Math.abs(level - this.level) > DRIFT) this.cut(level);
    const inside = this.solid(x, z);
    const p = this.nearest(x, z, inside ? DEEP : radius, inside);
    return p && { x: p.x - this.cx, z: p.z - this.cz, d: p.d, inside };
  }
}
