// Plage de Kerbourgnec, Saint-Pierre-Quiberon : rivage, relief, fonds et balisage, sans Three.js ni DOM.
import { BOX, COAST, SANDY, EYE, BEACH_GRID, BEACH, LAND_GRID, LAND, SEA_GRID, SEA, REEFS, MARKS } from './kerbourgnec.data.js';
import { ROCKY, ROCKY_GRID } from './foreshore.data.js';
import * as haliguen from './haliguen.data.js';
import { waterLevel } from './basin.js';
import { COURSES } from '../config.js';
import { clamp, lerp, smoothstep } from '../util.js';

const { APPROACH_GRID, APPROACH, PORT_GRID, PORT } = haliguen;
const { center: [CX, CZ], freeRadius: RADIUS } = COURSES.kerbourgnec;

// Trait de côte d'un seul tenant, du sud de Port-Haliguen au nord de Port d'Orange.
const LINE = [...haliguen.COAST.flat(), ...COAST];
const SAND = [...haliguen.SANDY, ...SANDY];
const N = LINE.length / 2;

/** Distance signée au trait de côte (positive à terre) et part de sable du rivage voisin. */
export function coast(x, z) {
  let best = Infinity;
  let sand = 1;
  let land = false;
  for (let i = 1; i < N; i++) {
    const ax = LINE[i * 2 - 2];
    const az = LINE[i * 2 - 1];
    const bx = LINE[i * 2];
    const bz = LINE[i * 2 + 1];
    const dx = bx - ax;
    const dz = bz - az;
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
    const d = (x - ax - dx * t) ** 2 + (z - az - dz * t) ** 2;
    if (d < best) {
      best = d;
      sand = lerp(SAND[i - 1], SAND[i], t);
    }
    // La terre s'étend vers l'ouest : on compte les traversées à l'est du point.
    if ((az > z) !== (bz > z) && x < ax + (dx * (z - az)) / dz) land = !land;
  }
  return { d: Math.sqrt(best) * (land ? 1 : -1), sand };
}

/** Profondeur supposée hors du relevé (m), jamais affichée comme une sonde. */
export const UNCHARTED = 10.5;

const bilinear = ([x0, z0, step, nx, nz], h, x, z) => {
  const u = (x - x0) / step;
  const v = (z - z0) / step;
  if (u < 0 || v < 0 || u >= nx - 1 || v >= nz - 1) return null;
  const i = Math.floor(u);
  const j = Math.floor(v);
  const k = j * nx + i;
  return lerp(lerp(h[k], h[k + 1], u - i), lerp(h[k + nx], h[k + nx + 1], u - i), v - j) / 100;
};

// Môle de Port d'Orange : axe de la terre vers le large, demi-largeur et hauteur du quai (m).
export const MOLE = { a: [28, -704], b: [87, -821], half: 3.1, top: 3.7 };
/** Bord du quai d'Orange, d'est en ouest. */
export const QUAY = [[26, -712], [-23, -732.5], [-78, -747.5], [-134, -762.6], [-152, -770]];

/** Distance à l'axe du môle et avancement le long de celui-ci (0 à terre, 1 au bout). */
export function moleAt(x, z) {
  const { a, b } = MOLE;
  const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
  const t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz), 0, 1);
  return { d: Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t), t };
}

/** Le relevé, trop lâche, étale le môle en butte et le quai en pente : le fond et la chaussée sont rétablis. */
function port(x, z, h) {
  if (x < -150 || x > 115 || z > -690 || z < -850) return h;
  const { d, t } = moleAt(x, z);
  if (t > 0 && d < 26) h = Math.min(h, t < 0.4 ? lerp(3.4, -0.7, t / 0.4) : lerp(-0.7, -2.1, (t - 0.4) / 0.6));
  for (let i = 1; i < QUAY.length; i++) {
    const [[u, w], [p, q]] = [QUAY[i - 1], QUAY[i]];
    if (x > u || x < p) continue;
    const edge = lerp(w, q, (x - u) / (p - u));
    if (z > edge + 6 && z < edge + 34) h = Math.max(h, 3.95);
  }
  return h;
}

const within = ([x0, z0, step, nx, nz], x, z) => x >= x0 && z >= z0 && x < x0 + step * (nx - 1) && z < z0 + step * (nz - 1);

/** Vrai là où le relevé de Port-Haliguen prolonge l'ancien terrain. */
export const isExtension = (x, z) => within(APPROACH_GRID, x, z) && !within(LAND_GRID, x, z);

/** Relevé de Port-Haliguen et de son approche : 20 m, puis 5 m dans le port, raccordés sur 40 m. */
function southern(x, z) {
  const h = bilinear(APPROACH_GRID, APPROACH, x, z);
  const port = bilinear(PORT_GRID, PORT, x, z);
  if (port === null) return h;
  const [x0, z0, step, nx, nz] = PORT_GRID;
  return lerp(h, port, clamp(Math.min(x - x0, z - z0, x0 + step * (nx - 1) - x, z0 + step * (nz - 1) - z) / 40, 0, 1));
}

/**
 * Part de ce relevé dans l'altitude. Nulle dans l'ancien plan d'eau, dont les fonds ne changent pas ;
 * elle monte sur 150 m au-delà, sur 40 m au bord de l'ancien terrain et sur 100 m aux bords nord et est du relevé.
 */
function share(x, z) {
  if (!within(APPROACH_GRID, x, z)) return 0;
  const [x0, z0, step, nx] = APPROACH_GRID;
  const w = smoothstep(RADIUS, RADIUS + 150, Math.hypot(x - CX, z - CZ)) * clamp(Math.min(z - z0, x0 + step * (nx - 1) - x) / 100, 0, 1);
  if (!within(LAND_GRID, x, z)) return w;
  const [u0, v0, s, nu, nv] = LAND_GRID;
  return w * clamp(1 - Math.min(u0 + s * (nu - 1) - x, v0 + s * (nv - 1) - z) / 40, 0, 1);
}

/** Relevé d'origine. À l'ouest et au sud de son terrain, la presqu'île : altitude supposée, à terre seulement. */
function northern(x, z) {
  const inland = x < LAND_GRID[0] || (x < APPROACH_GRID[0] && z >= BOX[3]);
  return bilinear(BEACH_GRID, BEACH, x, z) ?? bilinear(LAND_GRID, LAND, x, z) ?? (inland ? 8 : bilinear(SEA_GRID, SEA, x, z) ?? -UNCHARTED);
}

const holes = [[PORT_GRID, new Set([...haliguen.PORT_HOLES, ...[...haliguen.PORT_REPAIRED, ...haliguen.PORT_WALLED].map(([k]) => k)])], [APPROACH_GRID, new Set(haliguen.APPROACH_HOLES)]];

/** Faux là où le fond est supposé, comblé d'après ses voisins ou réparé sous un pieu ou sous le mur du Mané : la carte n'y écrit pas de sonde. */
export function surveyed(x, z) {
  const w = share(x, z);
  if (w < 1 && !within(LAND_GRID, x, z) && !within(SEA_GRID, x, z)) return false;
  return !w || !holes.some(([grid, set]) => {
    if (!within(grid, x, z)) return false;
    const k = Math.floor((z - grid[1]) / grid[2]) * grid[3] + Math.floor((x - grid[0]) / grid[2]);
    return set.has(k) || set.has(k + 1) || set.has(k + grid[3]) || set.has(k + grid[3] + 1);
  });
}

/** Altitude du sol ou du fond (m) par rapport au niveau moyen de la mer. */
export function elevation(x, z) {
  const w = share(x, z);
  let h = w < 1 ? northern(x, z) : 0;
  if (w) h = lerp(h, southern(x, z), w);
  // Roches de la carte : [x, z, sommet en cm], au sommet mesuré.
  for (let i = 0; i < REEFS.length; i += 3) {
    const d = Math.hypot(x - REEFS[i], z - REEFS[i + 1]);
    if (d < 8) h = Math.max(h, REEFS[i + 2] / 100 - Math.max(0, d - 0.6) * 0.65);
  }
  return port(x, z, h);
}

const rocky = (() => {
  const cells = new Uint8Array(ROCKY_GRID[3] * ROCKY_GRID[4]);
  for (let i = 0, k = 0; i < ROCKY.length; i += 2) {
    k += ROCKY[i];
    cells.fill(1, k, k + ROCKY[i + 1]);
    k += ROCKY[i + 1];
  }
  return cells;
})();

/** Part de rochers de l'estran autour d'un point, de 0 (sable) à 1. */
export function rockyAt(x, z) {
  const [x0, z0, step, nx, nz] = ROCKY_GRID;
  const u = (x - x0) / step - 0.5;
  const v = (z - z0) / step - 0.5;
  if (u < 0 || v < 0 || u >= nx - 1 || v >= nz - 1) return 0;
  const [i, j] = [Math.floor(u), Math.floor(v)];
  const k = j * nx + i;
  return lerp(lerp(rocky[k], rocky[k + 1], u - i), lerp(rocky[k + nx], rocky[k + nx + 1], u - i), v - j);
}

/** Distance à laquelle le décor montre un lieu : au-delà de 1 500 m, il est rapproché. */
export const staged = (r) => (r > 1500 ? 1500 + (r - 1500) * 0.4 : r);

/** Point d'où l'horizon est rapproché. Fixe dans l'ancien plan d'eau, il rejoint ensuite le bateau en route vers Port-Haliguen. */
export function lookout(x, z) {
  const k = smoothstep(RADIUS, RADIUS + 1350, Math.hypot(x - CX, z - CZ));
  return k ? [lerp(EYE[0], x, k), lerp(EYE[1], z, k)] : EYE;
}

/** Position dans le décor : les côtes lointaines y sont rapprochées, les feux suivent la même règle. */
export function onStage(x, z, eye = EYE) {
  if (isExtension(x, z)) return [x, z]; // la vraie côte est modelée à sa place
  const dx = x - eye[0];
  const dz = z - eye[1];
  const r = Math.hypot(dx, dz);
  const k = r > 1500 ? (staged(r) * 0.965) / r : 1;
  return [eye[0] + dx * k, eye[1] + dz * k];
}

const WALL = MOLE.half + 1.4; // demi-largeur du môle, plus un peu d'étrave

/** Lieu exprimé dans le repère d'un parcours centré en `center`. */
export function shoreFor([cx, cz]) {
  return {
    tide: 0, // niveau de l'eau par rapport à la mi-marée (m)
    depth(x, z) {
      const { d } = moleAt(x + cx, z + cz);
      const h = elevation(x + cx, z + cz);
      // Le môle arrête les bateaux : un mur dont la pente repousse vers l'eau.
      return this.level(x, z) - (d < WALL ? Math.max(h, MOLE.top + WALL - d) : h);
    },
    /** Niveau de l'eau en un point : la marée, sauf dans l'eau retenue des bassins de Port-Haliguen (basin.js). */
    level(x, z) { return waterLevel(x + cx, z + cz, this.tide); },
    /** Vrai si le fond vient d'une mesure, et non d'une supposition. */
    surveyed: (x, z) => surveyed(x + cx, z + cz),
    rocky: (x, z) => rockyAt(x + cx, z + cz) > 0.5,
    /** Vrai contre le môle de Port d'Orange. */
    wall(x, z) { return moleAt(x + cx, z + cz).d < WALL + 1.5; },
    /** Premier point assez profond en allant vers le large (l'est), à partir de (x, z). */
    offshore(x, z, need, radius = 0) {
      const ok = (px) => {
        if (this.depth(px, z) < need) return false;
        for (let a = 0; radius && a < 6.28; a += 0.4) if (this.depth(px + Math.cos(a) * radius, z + Math.sin(a) * radius) < need) return false;
        return true;
      };
      let px = x;
      while (px - x < 900 && !ok(px)) px += 4;
      return px;
    },
    /**
     * Comme `offshore`, pour un bateau du décor : il lui faut aussi une eau sans rochers, sur tout le cercle qu'il parcourt.
     * Le vent réel fait tourner ces bateaux autour du parcours : sans cela, par vent de nord, l'un d'eux tournait dans les roches de Beg Rohu.
     */
    searoom(x, z, need, radius = 0) {
      const reef = (px, pz) => rockyAt(px + cx, pz + cz) > 0.15; // dès le bord des roches, pas seulement en leur cœur
      const ok = (px) => {
        if (this.depth(px, z) < need || reef(px, z)) return false;
        for (let a = 0; radius && a < 6.29; a += 2 / radius) { // un point tous les 2 m
          const [qx, qz] = [px + Math.cos(a) * radius, z + Math.sin(a) * radius];
          // Les roches se tiennent à une longueur de bateau du cercle : le voilier ne les frôle pas.
          if (this.depth(qx, qz) < need || reef(qx, qz) || reef(px + Math.cos(a) * (radius + 14), z + Math.sin(a) * (radius + 14))) return false;
        }
        return true;
      };
      let px = x;
      while (px - x < 1600 && !ok(px)) px += 4; // parti de l'intérieur des terres, il faut pouvoir traverser la presqu'île
      return px;
    },
    marks: MARKS.map(([x, z, kind, category, name]) => ({ x: x - cx, z: z - cz, kind, category, name: name.replace('Kerbougnec', 'Kerbourgnec') })),
    origin: { x: -cx, z: -cz },
  };
}
