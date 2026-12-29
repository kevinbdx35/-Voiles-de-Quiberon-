// Eau retenue du Mané et du vieux port : où elle est, à quel niveau, et la nappe qui la dessine. Sans Three.js ni DOM.
// Les données sont dans basin.data.js ; la ligne qui ferme les bassins est celle de mane.data.js.
import { OUTLINES, RETAINED } from './basin.data.js';
import { BARRIER, ESTIMATED, GATE } from './mane.data.js';

const MARGIN = 2; // le plan est précis à quelques mètres : la nappe déborde d'autant sous les quais (m)
const STEP = 2; // maille de la nappe dessinée (m)
const NEAR = 12; // en deçà, un point se situe par rapport à la barrière (m)
const INSIDE = [1850, 3045]; // un point du bassin du Mané, pour savoir de quel côté de la barrière est l'eau retenue

const spans = BARRIER.slice(1).map(([u, v], i) => {
  const [x, z] = BARRIER[i];
  const length = Math.hypot(u - x, v - z);
  const k = { x, z, dx: (u - x) / length, dz: (v - z) / length, length };
  k.side = Math.sign((INSIDE[1] - z) * k.dx - (INSIDE[0] - x) * k.dz);
  return k;
});
const along = (k, x, z) => (x - k.x) * k.dx + (z - k.z) * k.dz;
const gate = GATE.path.map(([x, z]) => along(spans[0], x, z));

/** Place d'un point par rapport à la barrière : tronçon le plus proche, distance, abscisse, et écart vers le bassin (m). */
function facing(x, z) {
  let best = null;
  for (const k of spans) {
    const s = Math.max(0, Math.min(k.length, along(k, x, z)));
    const d = Math.hypot(x - k.x - k.dx * s, z - k.z - k.dz * s);
    if (!best || d < best.d) best = { k, s, d, o: ((z - k.z) * k.dx - (x - k.x) * k.dz) * k.side };
  }
  // Face intérieure du mur, ou de la porte, plus mince.
  const leaf = best.k === spans[0] && best.s > gate[0] && best.s < gate[1];
  best.face = (ESTIMATED.thick / 2) * (leaf ? 0.6 : 1);
  return best;
}

const within = (path, x, z) => {
  let inside = false;
  let near = Infinity;
  for (let i = 0; i < path.length - 1; i++) {
    const [[a, b], [u, v]] = [path[i], path[i + 1]];
    if ((b > z) !== (v > z) && x < ((u - a) * (z - b)) / (v - b) + a) inside = !inside;
    const t = Math.max(0, Math.min(1, ((x - a) * (u - a) + (z - b) * (v - b)) / ((u - a) ** 2 + (v - b) ** 2 || 1)));
    near = Math.min(near, Math.hypot(x - a - t * (u - a), z - b - t * (v - b)));
  }
  return inside || near < MARGIN;
};

const all = OUTLINES.flatMap(({ path }) => path);
const X0 = Math.floor(Math.min(...all.map((p) => p[0]))) - MARGIN - 1;
const Z0 = Math.floor(Math.min(...all.map((p) => p[1]))) - MARGIN - 1;
const W = Math.ceil(Math.max(...all.map((p) => p[0]))) + MARGIN + 1 - X0;
const H = Math.ceil(Math.max(...all.map((p) => p[1]))) + MARGIN + 1 - Z0;

// Mailles de 1 m dont le centre est dans un des deux contours, et du côté du bassin par rapport à la barrière.
const held = new Uint8Array(W * H);
for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
  const [x, z] = [X0 + i + 0.5, Z0 + j + 0.5];
  if (!OUTLINES.some(({ path }) => within(path, x, z))) continue;
  const f = facing(x, z);
  held[j * W + i] = f.d > NEAR || f.o >= f.face ? 1 : 0;
}

/** Emprise des mailles : [x, z, largeur, hauteur], dans le repère de l'école. */
export const BASIN_GRID = [X0, Z0, W, H];

/** Vrai dans l'eau retenue (repère de l'école). */
export function inBasin(x, z) {
  const [i, j] = [Math.floor(x - X0), Math.floor(z - Z0)];
  return i >= 0 && j >= 0 && i < W && j < H && held[j * W + i] === 1;
}

/** Niveau de l'eau retenue pour une marée donnée : la mer dès qu'elle passe le mur, la retenue sinon. Continu. */
export const basinLevel = (tide) => Math.max(tide, RETAINED.level);

/** Niveau de l'eau en un point : celui du bassin dans l'eau retenue, la marée partout ailleurs. */
export const waterLevel = (x, z, tide) => (tide < RETAINED.level && inBasin(x, z) ? RETAINED.level : tide);

/**
 * Nappe d'eau retenue, à plat : sommets [x, z, x, z…] et triangles, dans le repère de l'école.
 * Les mailles s'arrêtent sur la face intérieure du mur et de la porte : rien ne dépasse du côté de la mer.
 */
export function basinSheet() {
  const at = new Map();
  const points = [];
  const corner = (i, j) => {
    const key = j * (W + 1) + i;
    if (!at.has(key)) {
      let [x, z] = [X0 + i, Z0 + j];
      const f = facing(x, z);
      if (f.d <= NEAR && f.o < f.face) {
        const { k, s, face } = f;
        [x, z] = [k.x + k.dx * s - k.dz * face * k.side, k.z + k.dz * s + k.dx * face * k.side];
      }
      at.set(key, points.length / 2);
      points.push(x, z);
    }
    return at.get(key);
  };
  const index = [];
  const wet = (i, j) => i < W && j < H && held[j * W + i] === 1;
  for (let j = 0; j < H; j += STEP) for (let i = 0; i < W; i += STEP) {
    if (!wet(i, j) && !wet(i + 1, j) && !wet(i, j + 1) && !wet(i + 1, j + 1)) continue;
    const [a, b, c, d] = [corner(i, j), corner(i + STEP, j), corner(i, j + STEP), corner(i + STEP, j + STEP)];
    index.push(a, c, b, b, c, d);
  }
  return { points, index };
}
