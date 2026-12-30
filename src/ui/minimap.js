// Carte du parcours, orientée vent en haut.
import { clamp } from '../util.js';
import { markColors } from '../seamarks.js';
import { BARRIER, GATE } from '../places/mane.data.js';
const RED = '#e5402f';
const YELLOW = '#f7b90f';
const ORANGE = '#f47a2a';

function fitCanvas(canvas) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  const g = canvas.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  return { g, w, h };
}

function projector(course, w, h, pad) {
  const pts = course.buoys.map((b) => [b.x * course.right.x + b.z * course.right.z, b.x * course.up.x + b.z * course.up.z]);
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const x0 = Math.min(...xs) - 14;
  const x1 = Math.max(...xs) + 14;
  const y0 = Math.min(...ys) - 14;
  const y1 = Math.max(...ys) + 8;
  const k = Math.min((w - pad * 2) / (x1 - x0), (h - pad * 2) / (y1 - y0));
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const f = (x, z) => [w / 2 + (x * course.right.x + z * course.right.z - cx) * k, h / 2 - (x * course.up.x + z * course.up.z - cy) * k];
  f.k = k;
  return f;
}

function drawRoute(g, course, P, from = 0, alpha = 0.55) {
  g.strokeStyle = `rgba(243,245,241,${alpha})`;
  g.lineWidth = 1.5;
  g.setLineDash([4, 4]);
  g.beginPath();
  const start = from === 0 ? course.start.center : course.steps[from - 1].center;
  g.moveTo(...P(start.x, start.z));
  for (let i = from; i < course.steps.length; i++) {
    const s = course.steps[i];
    if (s.kind === 'mark') {
      // La route s'écarte du bon côté de la bouée.
      const o = 7;
      const a = P(s.p.x + s.ray1.x * o, s.p.z + s.ray1.z * o);
      const m = P(s.p.x + (s.incoming.x - s.outgoing.x) * o * 0.9, s.p.z + (s.incoming.z - s.outgoing.z) * o * 0.9);
      const b = P(s.p.x + s.ray2.x * o, s.p.z + s.ray2.z * o);
      g.lineTo(...a);
      g.quadraticCurveTo(...m, ...b);
    } else g.lineTo(...P(s.center.x, s.center.z));
  }
  g.stroke();
  g.setLineDash([]);
}

// Fond de carte marine : terre ocre, estran vert, petits fonds de plus en plus clairs.
const CHART = { x: -420, z: -1720, w: 3920, h: 5418, cell: 7 };
const TINTS = [[2.6, [201, 178, 118]], [0, [142, 166, 122]], [-0.85, [150, 201, 214]], [-2, [96, 160, 194]], [-4, [52, 112, 156]], [-Infinity, [27, 74, 114]]];
let chart = null; // {levels, canvas, tide}

const ROCK_TINT = [112, 108, 92]; // rochers découverts

function chartImage(shore) {
  const tide = Math.round(shore.tide * 10) / 10;
  if (chart?.tide === tide) return chart.canvas;
  const { x, z, w, h, cell } = CHART;
  if (!chart) {
    const canvas = document.createElement('canvas');
    canvas.width = w / cell;
    canvas.height = Math.floor(h / cell);
    const levels = new Float32Array(canvas.width * canvas.height);
    const rocky = new Uint8Array(levels.length);
    const kept = new Float32Array(levels.length); // niveau sous lequel l'eau ne descend pas : celui de la retenue dans les bassins fermés
    const low = { ...shore, tide: -100 };
    for (let j = 0, k = 0; j < canvas.height; j++) for (let i = 0; i < canvas.width; i++, k++) {
      const [px, pz] = [x + (i + 0.5) * cell + shore.origin.x, z + (j + 0.5) * cell + shore.origin.z];
      levels[k] = shore.level(px, pz) - shore.depth(px, pz);
      kept[k] = low.level(px, pz);
      rocky[k] = shore.rocky(x + (i + 0.5) * cell + shore.origin.x, z + (j + 0.5) * cell + shore.origin.z) ? 1 : 0;
    }
    chart = { canvas, levels, rocky, kept };
  }
  // La terre ferme garde sa teinte ; l'estran et les fonds suivent la marée.
  const g = chart.canvas.getContext('2d');
  const img = g.createImageData(chart.canvas.width, chart.canvas.height);
  const { levels, rocky, kept } = chart;
  for (let k = 0, o = 0; k < levels.length; k++, o += 4) {
    const water = Math.max(tide, kept[k]);
    let t = 0;
    if (levels[k] < TINTS[0][0]) for (t = 1; levels[k] - water < TINTS[t][0];) t++;
    const rgb = rocky[k] && levels[k] > water ? ROCK_TINT : TINTS[t][1];
    img.data[o] = rgb[0];
    img.data[o + 1] = rgb[1];
    img.data[o + 2] = rgb[2];
    img.data[o + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  chart.tide = tide;
  return chart.canvas;
}

function drawLand(g, course, P) {
  const { shore } = course;
  if (!shore) return;
  const image = chartImage(shore);
  const x = CHART.x + shore.origin.x;
  const z = CHART.z + shore.origin.z;
  const o = P(x, z);
  const u = P(x + CHART.cell, z);
  const v = P(x, z + CHART.cell);
  g.save();
  g.transform(u[0] - o[0], u[1] - o[1], v[0] - o[0], v[1] - o[1], o[0], o[1]);
  // Hors du relevé : la presqu'île à l'ouest, le large à l'est.
  const far = 2000;
  g.fillStyle = `rgb(${TINTS[0][1]})`;
  g.fillRect(-far, -far, far + 1, image.height + 2 * far);
  g.fillStyle = `rgb(${TINTS[TINTS.length - 1][1]})`;
  g.fillRect(image.width - 1, -far, far, image.height + 2 * far);
  g.drawImage(image, 0, 0);
  g.restore();
}

/** Mur et porte fermée du Mané : le tracé de la barrière, le même à toute marée, et les deux montants de la porte. */
function drawSill(g, { x, z }, P) {
  const at = ([a, b]) => P(a + x, b + z);
  g.lineCap = 'round';
  for (const [color, width] of [['rgba(13,27,41,0.9)', 4.5], [RED, 2.2]]) {
    g.beginPath();
    BARRIER.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](...at(p)));
    g.strokeStyle = color;
    g.lineWidth = width;
    g.stroke();
  }
  g.fillStyle = '#f3f5f1';
  for (const p of GATE.path) {
    const [u, v] = at(p);
    g.fillRect(u - 1.5, v - 1.5, 3, 3);
  }
  g.lineCap = 'butt';
}

const LABEL_FONT = '650 13px "Archivo Variable", Arial, sans-serif';

/** Symboles simplifiés du balisage (système IALA région A). */
function drawMarks(g, course, P, large) {
  const s = large ? 6 : 3.4;
  for (const m of course.shore?.marks ?? []) {
    const [x, y] = P(m.x, m.z);
    const colors = markColors(m);
    const height = (s * 2.6) / colors.length;
    g.fillStyle = '#0d1b29';
    g.fillRect(x - s * 0.7 - 1, y - s * 1.3 - 1, s * 1.4 + 2, s * 2.6 + 2);
    colors.forEach((c, i) => { g.fillStyle = c; g.fillRect(x - s * 0.7, y - s * 1.3 + i * height, s * 1.4, height); });
    if (!large) continue;
    // Le nom passe à gauche du symbole s'il sortirait de la carte.
    g.font = LABEL_FONT;
    const w = g.measureText(m.name).width;
    label(g, m.name, x + s + 9 + w > g.canvas.clientWidth ? x - s - 5 - w : x + s + 5, y);
  }
}

function label(g, text, x, y, color = '#ffffff') {
  g.font = LABEL_FONT;
  g.textBaseline = 'middle';
  g.lineWidth = 3.5;
  g.strokeStyle = 'rgba(13,27,41,0.85)';
  g.lineJoin = 'round';
  g.strokeText(text, x, y);
  g.fillStyle = color;
  g.fillText(text, x, y);
}

/** Hauteur d'eau du moment, en mètres. */
function drawSoundings(g, w, h, course, s, k) {
  const step = 120 * Math.ceil(36 / k / 120); // au moins 36 px entre deux sondes
  g.font = '500 11px "Archivo Variable", Arial, sans-serif';
  g.textAlign = 'center';
  g.fillStyle = 'rgba(243,245,241,0.72)';
  const x0 = Math.ceil((s.x - w / 2 / k) / step) * step;
  const z0 = Math.ceil((s.z - h / 2 / k) / step) * step;
  for (let z = z0; z < s.z + h / 2 / k; z += step) for (let x = x0; x < s.x + w / 2 / k; x += step) {
    const d = course.shore.depth(x, z);
    // Pas de sonde sous le nom d'une balise.
    if (course.shore.marks.some((m) => Math.abs(m.z - z) * k < 14 && (x - m.x) * k > -18 && (x - m.x) * k < 40 + m.name.length * 8)) continue;
    if (d > 0.5 && course.shore.surveyed(x, z)) g.fillText(d.toFixed(1).replace('.', ','), w / 2 + (x - s.x) * k, h / 2 + (z - s.z) * k);
  }
  g.textAlign = 'start';
}

function drawBuoys(g, course, P, next) {
  const line = (l, color, width) => {
    g.strokeStyle = color;
    g.lineWidth = width;
    g.beginPath();
    g.moveTo(...P(l.a.x, l.a.z));
    g.lineTo(...P(l.b.x, l.b.z));
    g.stroke();
  };
  line(course.start, 'rgba(243,245,241,0.75)', 1.5);
  const last = course.steps[course.steps.length - 1];
  line(last, 'rgba(243,245,241,0.95)', 2.5);
  for (const b of course.buoys) {
    const [x, y] = P(b.x, b.z);
    const r = b.role === 'mark' ? 4.5 : 2.6;
    if (next?.includes(b)) {
      g.strokeStyle = '#f3f5f1';
      g.lineWidth = 1.8;
      g.beginPath();
      g.arc(x, y, r + 4, 0, 7);
      g.stroke();
    }
    g.fillStyle = b.color === 'red' ? RED : b.color === 'orange' ? ORANGE : YELLOW;
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.fill();
  }
}

function drawBoat(g, x, y, heading, color, size, outline) {
  g.save();
  g.translate(x, y);
  g.rotate(heading);
  g.beginPath();
  g.moveTo(0, -size);
  g.lineTo(size * 0.62, size * 0.8);
  g.lineTo(-size * 0.62, size * 0.8);
  g.closePath();
  g.fillStyle = color;
  g.fill();
  g.strokeStyle = outline;
  g.lineWidth = 1.4;
  g.stroke();
  g.restore();
}

/** Limite du plan d'eau ; s'il y en a deux, seulement leur contour commun. */
function drawLimit(g, { radius, extra }, P) {
  if (!extra) return g.arc(...P(0, 0), radius * P.k, 0, Math.PI * 2);
  const d = Math.hypot(extra.x, extra.z);
  const toward = Math.atan2(extra.z, extra.x);
  const open = (r, other) => Math.acos((d * d + r * r - other * other) / (2 * d * r));
  const a = open(radius, extra.radius);
  const b = open(extra.radius, radius);
  g.arc(...P(0, 0), radius * P.k, toward + a, toward - a + Math.PI * 2);
  g.arc(...P(extra.x, extra.z), extra.radius * P.k, toward + Math.PI + b, toward + Math.PI - b + Math.PI * 2);
  g.closePath();
}

export class Minimap {
  constructor(canvas) {
    this.canvas = canvas;
  }

  draw(race, player, wind) {
    const { g, w, h } = fitCanvas(this.canvas);
    if (race.free) return this.drawFree(g, w, h, race, player, wind);
    const course = race.course;
    const P = projector(course, w, h, 12);
    const base = Math.atan2(course.up.x, -course.up.z);
    drawLand(g, course, P);
    drawMarks(g, course, P, this.large);
    drawRoute(g, course, P, player.finished ? 0 : player.step, 0.5);
    drawBuoys(g, course, P, player.started ? course.steps[player.step].buoys : course.start.buoys);
    for (const r of race.racers) {
      if (r === player) continue;
      const [x, y] = P(r.state.x, r.state.z);
      drawBoat(g, x, y, r.state.heading - base, r.look.hull, 5, 'rgba(13,27,41,0.9)');
    }
    const [x, y] = P(player.state.x, player.state.z);
    drawBoat(g, x, y, player.state.heading - base, player.look.hull, 7.5, '#f3f5f1');
    drawWind(g, wind.dir - base);
  }

  /** Navigation libre : nord en haut, carte centrée sur le bateau, trace et bateaux voisins. */
  drawFree(g, w, h, race, player, wind) {
    const s = player.state;
    const k = Math.min(w, h) / (this.large ? 1500 : 520);
    const P = (x, z) => [w / 2 + (x - s.x) * k, h / 2 + (z - s.z) * k];
    P.k = k;
    drawLand(g, race.course, P);
    if (this.large && race.course.shore) drawSoundings(g, w, h, race.course, s, k);
    if (race.barrier) drawSill(g, race.course.shore.origin, P);
    g.lineJoin = 'round';
    g.beginPath();
    race.trace.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](...P(p.x, p.z)));
    g.lineTo(w / 2, h / 2);
    g.strokeStyle = 'rgba(243,245,241,0.7)';
    g.lineWidth = 1.5;
    g.stroke();
    g.beginPath();
    drawLimit(g, race, P);
    g.setLineDash([4, 5]);
    g.strokeStyle = 'rgba(243,245,241,0.4)';
    g.stroke();
    g.setLineDash([]);
    for (const v of race.vessels) drawBoat(g, ...P(v.x, v.z), v.heading, '#aebac4', 5, 'rgba(13,27,41,0.9)');
    drawMarks(g, race.course, P, this.large);
    if (race.outing && !race.outing.over) this.drawGoal(g, w, h, P(race.goal.x, race.goal.z));
    const [x, y] = P(race.home.x, race.home.z);
    g.fillStyle = '#f7b90f';
    g.fillRect(clamp(x, 5, w - 5) - 4, clamp(y, 5, h - 5) - 4, 8, 8);
    if (this.large) label(g, race.home.name, clamp(x, 5, w - 90) + 9, clamp(y, 5, h - 5), '#f7b90f');
    drawBoat(g, w / 2, h / 2, s.heading, player.look.hull, 7.5, '#f3f5f1');
    drawWind(g, wind.dir);
  }

  /** Cercle sur l'étape en cours, ramené au bord de la carte dans sa direction quand elle est plus loin. */
  drawGoal(g, w, h, [x, y]) {
    const dx = x - w / 2;
    const dy = y - h / 2;
    const k = Math.min(1, (w / 2 - 12) / Math.abs(dx || 1), (h / 2 - 12) / Math.abs(dy || 1));
    g.strokeStyle = YELLOW;
    g.lineWidth = 2;
    g.setLineDash([3, 4]);
    g.beginPath();
    g.moveTo(w / 2, h / 2);
    g.lineTo(w / 2 + dx * k, h / 2 + dy * k);
    g.stroke();
    g.setLineDash([]);
    g.lineWidth = 2.5;
    g.beginPath();
    g.arc(w / 2 + dx * k, h / 2 + dy * k, this.large ? 13 : 8, 0, 7);
    g.stroke();
  }
}

/** Flèche en haut à gauche, dans le sens où souffle le vent. */
function drawWind(g, angle) {
  g.save();
  g.translate(20, 20);
  g.rotate(angle + Math.PI);
  g.fillStyle = '#f3f5f1';
  g.beginPath();
  g.moveTo(0, -10);
  g.lineTo(5.5, 0);
  g.lineTo(1.6, 0);
  g.lineTo(1.6, 10);
  g.lineTo(-1.6, 10);
  g.lineTo(-1.6, 0);
  g.lineTo(-5.5, 0);
  g.fill();
  g.restore();
}

/** Aperçu statique pour l'écran de choix du parcours. */
export function drawCoursePreview(canvas, course) {
  const { g, w, h } = fitCanvas(canvas);
  if (!w) return;
  // Cadré sur le parcours seul : en petit, le tracé reste lisible. La plage n'apparaît que si elle est dans le cadre.
  const P = projector(course, w, h, 12);
  drawLand(g, course, P);
  drawRoute(g, course, P, 0, 0.85);
  drawBuoys(g, course, P, null);
}

/** Aperçu d'un plan d'eau : nord en haut, départ, balises de danger et limite. `sail` : la navigation libre sur ce lieu. */
export function drawWaterPreview(canvas, sail) {
  const { course, home, radius, extra } = sail;
  const { g, w, h } = fitCanvas(canvas);
  if (!w) return;
  const { shore } = course;
  const beacons = (shore?.marks ?? []).filter((m) => m.kind !== 'buoy_special_purpose');
  // Deux plans d'eau : le cadre prend toute leur hauteur, du nord du premier au sud du second.
  const [north, south] = extra ? [Math.min(-radius, extra.z - extra.radius), Math.max(radius, extra.z + extra.radius)] : [-radius, radius];
  const [west, east] = extra ? [Math.min(-radius, extra.x - extra.radius), Math.max(radius, extra.x + extra.radius)] : [-radius, radius];
  // Sur la vraie côte, la limite remplit la hauteur : le cadre s'arrête avant le bord nord et sud du relevé.
  const k = shore ? h / ((south - north) * 1.015) : Math.min(w, h) / (radius * 2.12);
  // Carte trop étroite pour toute la limite : elle se cale sur la côte, les balises et le second plan d'eau.
  const xs = [home, ...beacons, ...(extra ? [extra] : [])].map((p) => p.x);
  const cx = shore && w < (east - west) * k ? (Math.min(...xs) - 300 + Math.max(...xs)) / 2 : (west + east) / 2;
  const cz = (north + south) / 2;
  const P = (x, z) => [w / 2 + (x - cx) * k, h / 2 + (z - cz) * k];
  P.k = k;
  g.fillStyle = `rgb(${TINTS[TINTS.length - 1][1]})`;
  g.fillRect(0, 0, w, h);
  drawLand(g, course, P);
  g.strokeStyle = 'rgba(243,245,241,0.85)';
  g.lineWidth = 1.5;
  g.setLineDash([4, 4]);
  g.beginPath();
  drawLimit(g, sail, P);
  g.stroke();
  g.setLineDash([]);
  g.fillStyle = RED;
  for (const m of beacons) { g.beginPath(); g.arc(...P(m.x, m.z), 3, 0, 7); g.fill(); }
  const [x, y] = P(home.x, home.z);
  g.fillStyle = YELLOW;
  g.fillRect(x - 4, y - 4, 8, 8);
}

/** Aperçu d'une balade : nord en haut, trajet conseillé et étapes. `route` : [est, sud] depuis l'école. */
export function drawOutingPreview(canvas, course, route) {
  const { g, w, h } = fitCanvas(canvas);
  if (!w) return;
  const { origin } = course.shore;
  const xs = route.map((p) => p[0]);
  const zs = route.map((p) => p[1]);
  const span = Math.max(Math.max(...xs) - Math.min(...xs) + 160, ((Math.max(...zs) - Math.min(...zs) + 160) * w) / h);
  const k = w / span;
  const cx = (Math.max(...xs) + Math.min(...xs)) / 2 + origin.x;
  const cz = (Math.max(...zs) + Math.min(...zs)) / 2 + origin.z;
  const P = (x, z) => [w / 2 + (x - cx) * k, h / 2 + (z - cz) * k];
  drawLand(g, course, P);
  const pts = route.map(([x, z]) => P(x + origin.x, z + origin.z));
  g.strokeStyle = 'rgba(243,245,241,0.85)';
  g.lineWidth = 1.5;
  g.setLineDash([4, 4]);
  g.beginPath();
  pts.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](...p));
  g.stroke();
  g.setLineDash([]);
  g.fillStyle = YELLOW;
  for (const [x, y] of pts.slice(1)) { g.beginPath(); g.arc(x, y, 3.5, 0, 7); g.fill(); }
}
