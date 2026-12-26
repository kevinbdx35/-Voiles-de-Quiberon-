// Textures générées au démarrage : aucun fichier externe, aucune question de licence.
import * as THREE from 'three';
import { makeRng } from './util.js';

function tileableNoise(size, cells, seed) {
  const rng = makeRng(seed);
  const grid = Float32Array.from({ length: cells * cells }, () => rng());
  const out = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const fy = (y / size) * cells;
    const y0 = Math.floor(fy);
    let ty = fy - y0;
    ty = ty * ty * ty * (ty * (ty * 6 - 15) + 10);
    const r0 = (y0 % cells) * cells;
    const r1 = ((y0 + 1) % cells) * cells;
    for (let x = 0; x < size; x++) {
      const fx = (x / size) * cells;
      const x0 = Math.floor(fx);
      let tx = fx - x0;
      tx = tx * tx * tx * (tx * (tx * 6 - 15) + 10);
      const a = x0 % cells;
      const b = (x0 + 1) % cells;
      const top = grid[r0 + a] + (grid[r0 + b] - grid[r0 + a]) * tx;
      const bot = grid[r1 + a] + (grid[r1 + b] - grid[r1 + a]) * tx;
      out[y * size + x] = top + (bot - top) * ty;
    }
  }
  return out;
}

function fbm(size, base, octaves, seed, gain = 0.5) {
  const out = new Float32Array(size * size);
  let amp = 1;
  let sum = 0;
  for (let o = 0; o < octaves; o++) {
    const n = tileableNoise(size, base << o, seed + o * 31);
    for (let i = 0; i < out.length; i++) out[i] += n[i] * amp;
    sum += amp;
    amp *= gain;
  }
  for (let i = 0; i < out.length; i++) out[i] /= sum;
  return out;
}

function stretch(f) {
  let min = Infinity;
  let max = -Infinity;
  for (const v of f) { if (v < min) min = v; if (v > max) max = v; }
  for (let i = 0; i < f.length; i++) f[i] = (f[i] - min) / (max - min);
  return f;
}

function cellular(size, cells, seed) {
  const rng = makeRng(seed);
  const pts = Array.from({ length: cells * cells }, () => [rng(), rng()]);
  const out = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const fx = (x / size) * cells;
      const fy = (y / size) * cells;
      const cx = Math.floor(fx);
      const cy = Math.floor(fy);
      let d1 = 9;
      let d2 = 9;
      for (let j = -1; j <= 1; j++) {
        for (let i = -1; i <= 1; i++) {
          const p = pts[((cy + j + cells) % cells) * cells + ((cx + i + cells) % cells)];
          const d = Math.hypot(cx + i + p[0] - fx, cy + j + p[1] - fy);
          if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
        }
      }
      out[y * size + x] = d2 - d1; // 0 sur les parois des cellules
    }
  }
  return out;
}

function dataTexture(size, fill) {
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) fill(i, data, i * 4);
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

/** RG : pente des vaguelettes, B : hauteur, A : résille d'écume. */
export function createWaterTexture(size = 256) {
  const h = stretch(fbm(size, 6, 5, 11, 0.55));
  const foamA = cellular(size, 9, 5);
  const foamB = cellular(size, 21, 9);
  // Crêtes pincées : plus proches de vraies rides que du bruit doux.
  for (let i = 0; i < h.length; i++) h[i] = 1 - Math.abs(h[i] * 2 - 1) ** 0.8;
  const at = (x, y) => h[((y + size) % size) * size + ((x + size) % size)];
  return dataTexture(size, (i, d, o) => {
    const x = i % size;
    const y = (i / size) | 0;
    const dx = (at(x + 1, y) - at(x - 1, y)) * 5;
    const dy = (at(x, y + 1) - at(x, y - 1)) * 5;
    // Pente adoucie sans jamais l'écrêter : un plafond ferait des plaques planes, pâles sur l'eau.
    const soft = 1 / Math.sqrt(1 + dx * dx + dy * dy);
    d[o] = 128 + dx * soft * 127;
    d[o + 1] = 128 + dy * soft * 127;
    d[o + 2] = h[i] * 255;
    const lace = Math.max(0, 1 - foamA[i] * 3.2) * 0.65 + Math.max(0, 1 - foamB[i] * 3) * 0.5;
    d[o + 3] = Math.min(1, lace) * 255;
  });
}

/** R : grandes masses nuageuses, G : détail. */
export function createCloudTexture(size = 256) {
  const big = stretch(fbm(size, 4, 6, 77, 0.52));
  const fine = stretch(fbm(size, 9, 5, 101, 0.55));
  return dataTexture(size, (i, d, o) => {
    d[o] = big[i] * 255;
    d[o + 1] = fine[i] * 255;
    d[o + 2] = 0;
    d[o + 3] = 255;
  });
}

/** Toile de voile : coutures, renforts et numéro. `mirror` pour l'envers. */
export function createSailTexture(options, mirror) {
  if (options.panel?.membrane) return membraneSailTexture(options, mirror);
  if (options.panel?.film) return filmSailTexture(options, mirror);
  if (options.panel?.cloth) return clothSailTexture(options, mirror);
  if (options.panel) return panelSailTexture(options, mirror);
  return options.sprit ? spritSailTexture(options, mirror) : triangleSailTexture(options, mirror);
}

/** Fond de membrane : film gris bleuté et sa trame de fils croisés. */
export function membraneFilm(g, W, H, alpha = 0.58) {
  g.fillStyle = `rgba(140,164,184,${alpha})`;
  g.fillRect(0, 0, W, H);
  g.lineWidth = 1;
  for (const [step, slope, tone] of [[11, 0.3, 'rgba(40,56,70,0.26)'], [11, -0.3, 'rgba(40,56,70,0.26)'], [34, 1.1, 'rgba(230,238,244,0.35)'], [34, -1.1, 'rgba(230,238,244,0.35)']]) {
    g.strokeStyle = tone;
    g.beginPath();
    for (let i = -H * 1.2; i < W + H * 1.2; i += step) { g.moveTo(i, 0); g.lineTo(i + H * slope, H); }
    g.stroke();
  }
}

/** Voiles du Birdyfish : membrane transparente, lattes noires sur toute la largeur, renforts noirs aux coins. */
function membraneSailTexture({ number, color, panel }, mirror) {
  const [fw, fh] = panel.frame;
  const H = 1536;
  const W = Math.round((H * fw) / fh);
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  const px = W / fw;
  const P = ([x, y]) => [x * px, H - y * px];
  const { clew, peak, throat, tack, roach } = panel;
  const leech = (v) => {
    const b = Math.sin(v * Math.PI) * roach;
    return [clew[0] + (peak[0] - clew[0]) * v + b, clew[1] + (peak[1] - clew[1]) * v + b * 0.3];
  };
  const luff = (v) => [tack[0] + (throat[0] - tack[0]) * v, tack[1] + (throat[1] - tack[1]) * v];
  const BLACK = '#14181c';
  membraneFilm(g, W, H);
  g.strokeStyle = BLACK;
  g.fillStyle = BLACK;
  g.lineJoin = 'round';
  // Lattes.
  g.lineWidth = (panel.jib ? 0.022 : 0.035) * px;
  for (const v of panel.jib ? [0.36, 0.66] : [0.2, 0.44, 0.66, 0.85]) {
    g.beginPath();
    g.moveTo(...P(luff(v)));
    g.lineTo(...P(leech(v - 0.012)));
    g.stroke();
  }
  // Fourreau du guindant, bordure, chute et têtière.
  const edge = (points, width) => {
    g.lineWidth = width * px;
    g.beginPath();
    points.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](...P(p)));
    g.stroke();
  };
  edge([throat, tack], panel.jib ? 0.06 : 0.13);
  edge([tack, clew], 0.07);
  edge(Array.from({ length: 21 }, (_, i) => leech(i / 20)), 0.05);
  edge([peak, throat], 0.09);
  // Renforts ronds aux coins.
  for (const [[x, y], rx, ry] of [[clew, 0.24, panel.jib ? 0.36 : 0.44], [tack, 0.18, 0.26], [throat, 0.16, panel.jib ? 0.4 : 0.3]]) {
    g.beginPath();
    g.ellipse(...P([x, y]), rx * px, ry * px, 0, 0, 7);
    g.fill();
  }
  const mark = (text, [x, y], size, style, max) => {
    g.save();
    g.translate(...P([x, y]));
    if (mirror) g.scale(-1, 1);
    g.fillStyle = style;
    g.font = `800 ${size * px}px "Archivo Variable", "Arial Narrow", Arial, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, 0, 0, max * px);
    g.restore();
  };
  if (panel.jib) {
    // Fenêtre de visibilité.
    g.lineWidth = 0.02 * px;
    g.strokeRect(...P([0.42, 1.02]), 0.72 * px, 0.24 * px);
  } else {
    // Panneau noir en tête, nom de la série en rose.
    const [a, b] = [luff(0.985), leech(0.985)];
    g.beginPath();
    for (const [i, p] of [[a[0] + 0.12, a[1]], b, [leech(0.87)[0], leech(0.87)[1]], [a[0] + 0.12, luff(0.875)[1]]].entries()) g[i ? 'lineTo' : 'moveTo'](...P(p));
    g.fill();
    mark('BIRDYFISH', [0.68, 4.98], 0.17, '#e8337f', 0.82);
    if (number) mark(String(number).slice(0, 5), [1.0, 3.12], 0.4, color, 1);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Voiles du Topaz : film transparent, bandes de lattes orange et grand panneau orange partant de l'écoute. */
function filmSailTexture({ number, color, panel }, mirror) {
  const [fw, fh] = panel.frame;
  const H = panel.jib ? 1024 : 1536;
  const W = Math.round((H * fw) / fh);
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  const px = W / fw;
  const P = ([x, y]) => [x * px, H - y * px];
  const { clew, peak, throat, tack, roach } = panel;
  const leech = (v) => {
    const b = Math.sin(v * Math.PI) * roach;
    return [clew[0] + (peak[0] - clew[0]) * v + b, clew[1] + (peak[1] - clew[1]) * v + b * 0.3];
  };
  const luff = (v) => [tack[0] + (throat[0] - tack[0]) * v, tack[1] + (throat[1] - tack[1]) * v];
  const ORANGE = '#ff7a1c';
  g.fillStyle = 'rgba(214,226,232,0.4)';
  g.fillRect(0, 0, W, H);
  // Trame du film.
  g.strokeStyle = 'rgba(60,76,88,0.16)';
  g.lineWidth = 1;
  g.beginPath();
  for (let i = -H; i < W + H; i += 13) { g.moveTo(i, 0); g.lineTo(i + H * 0.45, H); g.moveTo(i, 0); g.lineTo(i - H * 0.45, H); }
  g.stroke();
  // Grand panneau orange, de l'écoute vers le guindant.
  g.fillStyle = 'rgba(255,122,28,0.93)';
  g.beginPath();
  if (panel.jib) {
    g.moveTo(...P(luff(0.56)));
    g.quadraticCurveTo(...P([0.42, 1.7]), ...P([0.5, 0.1]));
    g.lineTo(...P([0.95, 0.2]));
    g.quadraticCurveTo(...P([0.55, 1.7]), ...P(luff(0.6)));
  } else {
    g.moveTo(...P(clew));
    g.quadraticCurveTo(...P([1.5, 2.1]), ...P(luff(0.74)));
    g.lineTo(...P(luff(0.36)));
    g.quadraticCurveTo(...P([1.1, 1.7]), ...P([clew[0] - 0.22, clew[1] - 0.02]));
  }
  g.fill();
  // Bandes de lattes.
  g.strokeStyle = ORANGE;
  g.lineWidth = (panel.jib ? 0.055 : 0.085) * px;
  for (const v of panel.jib ? [0.13, 0.36, 0.62] : [0.15, 0.29, 0.43, 0.57, 0.71, 0.84, 0.93]) {
    const [a, b] = [luff(v - 0.01), leech(v)];
    g.beginPath();
    g.moveTo(...P(a));
    g.quadraticCurveTo(...P([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 0.05]), ...P(b));
    g.stroke();
  }
  // Fourreau de mât, chute, bordure et têtière.
  g.lineWidth = 0.1 * px;
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(...P(throat));
  g.lineTo(...P(tack));
  g.lineTo(...P(clew));
  for (let i = 1; i <= 20; i++) g.lineTo(...P(leech(i / 20)));
  g.closePath();
  g.stroke();
  if (!panel.jib) {
    g.fillStyle = 'rgba(240,243,242,0.9)';
    g.beginPath();
    for (const [i, p] of [luff(0.955), leech(0.955), peak, throat].entries()) g[i ? 'lineTo' : 'moveTo'](...P(p));
    g.fill();
  }
  const mark = (text, x, y, size, style, max) => {
    g.save();
    g.translate(...P([x, y]));
    if (mirror) g.scale(-1, 1);
    g.fillStyle = style;
    g.font = `800 ${size * px}px "Archivo Variable", "Arial Narrow", Arial, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, 0, 0, max * px);
    g.restore();
  };
  if (!panel.jib) {
    mark('16CX', 0.62, 5.12, 0.36, 'rgba(24,30,36,0.85)', 0.85);
    if (number) mark(String(number).slice(0, 5), 1.24, mirror ? 3.14 : 3.28, 0.38, color, 0.95);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Voiles du J/80 : tissu blanc, coutures, lattes et bandes de visualisation du creux. */
function clothSailTexture({ number, color, panel }, mirror) {
  const [fw, fh] = panel.frame;
  const H = 1536;
  const W = Math.round((H * fw) / fh);
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  const px = W / fw;
  const P = ([x, y]) => [x * px, H - y * px];
  const { clew, peak, throat, tack, roach } = panel;
  const luff = (v) => [tack[0] + (throat[0] - tack[0]) * v, tack[1] + (throat[1] - tack[1]) * v];
  const leech = (v) => {
    const b = Math.sin(v * Math.PI) * roach;
    return [clew[0] + (peak[0] - clew[0]) * v + b, clew[1] + (peak[1] - clew[1]) * v + b * 0.3];
  };
  const mix = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
  const line = (a, b, sag, style, width) => {
    const m = mix(a, b, 0.5);
    g.strokeStyle = style;
    g.lineWidth = width * px;
    g.beginPath();
    g.moveTo(...P(a));
    g.quadraticCurveTo(...P([m[0], m[1] + sag]), ...P(b));
    g.stroke();
  };
  g.fillStyle = '#f1f3ef';
  g.fillRect(0, 0, W, H);
  // Laizes horizontales, puis renforts rayonnants aux points de tire.
  for (let v = 0.07; v < 0.98; v += 0.083) line(luff(v), leech(v), 0, 'rgba(70,86,100,0.3)', 0.012);
  for (const [corner, a, b, r] of [[clew, luff(0.25), leech(0.5), 1.5], [tack, clew, luff(0.6), 1.1], [throat, luff(0.6), leech(0.6), 1.3]]) {
    for (let i = 0; i <= 5; i++) {
      const to = mix(a, b, i / 5);
      const d = Math.hypot(to[0] - corner[0], to[1] - corner[1]);
      line(corner, mix(corner, to, r / d), 0, 'rgba(70,86,100,0.26)', 0.01);
    }
  }
  for (const v of panel.jib ? [0.22, 0.45, 0.68] : [0.27, 0.52, 0.76]) line(luff(v), leech(v), -0.1, '#1c4f93', 0.03);
  // Goussets de lattes, depuis la chute.
  for (const v of panel.jib ? [0.33, 0.58, 0.8] : [0.17, 0.38, 0.6, 0.82]) line(mix(leech(v), luff(v), v > 0.8 && !panel.jib ? 1 : 0.42), leech(v), 0, 'rgba(110,124,136,0.55)', 0.055);
  // Ourlets.
  g.strokeStyle = 'rgba(90,106,120,0.5)';
  g.lineWidth = 0.05 * px;
  g.beginPath();
  g.moveTo(...P(throat));
  g.lineTo(...P(tack));
  g.lineTo(...P(clew));
  for (let i = 1; i <= 24; i++) g.lineTo(...P(leech(i / 24)));
  g.stroke();
  const mark = (text, x, y, size, max) => {
    g.save();
    g.translate(...P([x, y]));
    if (mirror) g.scale(-1, 1);
    g.fillStyle = color;
    g.font = `800 ${size * px}px "Archivo Variable", "Arial Narrow", Arial, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, 0, 0, max * px);
    g.restore();
  };
  if (!panel.jib) {
    // Les deux faces ne se superposent pas : le numéro tribord est le plus haut.
    const low = mirror ? 0 : 0.62;
    mark('J/80', 0.72, 7.35, 0.46, 0.95);
    mark('FRA', 1.2, 5.25 + low * 1.9 - 0.3, 0.46, 1.5);
    if (number) mark(String(number).slice(0, 5), 1.3, 4.72 + low * 1.9 - 0.3, 0.46, 1.7);
  } else {
    g.fillStyle = 'rgba(150,190,215,0.55)';
    g.beginPath();
    for (const [i, p] of [[0.25, 1.3], [0.95, 1.55], [0.9, 2.3], [0.25, 2.1]].entries()) g[i ? 'lineTo' : 'moveTo'](...P(p));
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Voiles bicolores du Fusion, dessinées à plat et à l'échelle : bleu en haut, jaune fluo près de l'écoute. */
function panelSailTexture({ number, color, panel }, mirror) {
  const [fw, fh] = panel.frame;
  const H = panel.jib ? 768 : 1024;
  const W = Math.round((H * fw) / fh);
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  const px = W / fw;
  const P = ([x, y]) => [x * px, H - y * px];
  const { tack, clew, peak, throat, roach } = panel;
  const leech = (v) => [clew[0] + (peak[0] - clew[0]) * v + Math.sin(v * Math.PI) * roach, clew[1] + (peak[1] - clew[1]) * v];
  const [BLUE, NAVY, LIME, TEAL] = ['#1e86d2', '#1566b4', '#cdf01e', '#1c8fc4'];
  const [cx, cy] = P(clew);
  g.fillStyle = BLUE;
  g.fillRect(0, 0, W, H);
  if (panel.jib) {
    // Foc : large bande fluo le long de l'étai, bleu vers la chute.
    g.fillStyle = LIME;
    g.beginPath();
    g.moveTo(...P([0, 0]));
    g.lineTo(...P([0, throat[1] + 0.1]));
    g.lineTo(...P([0.02, throat[1]]));
    g.quadraticCurveTo(...P([0.34, 1.75]), ...P([0.6, 0]));
    g.fill();
    g.fillStyle = TEAL;
    g.fillRect(0, 0, 0.035 * px, H);
  } else {
    // Grand-voile : quart d'ellipse fluo centré sur le point d'écoute.
    g.fillStyle = LIME;
    g.beginPath();
    g.ellipse(cx, cy, 1.68 * px, 2.05 * px, 0, 0, Math.PI * 2);
    g.fill();
    // Fourreau de mât, puis bande de ris qui traverse le bas de la voile.
    g.fillStyle = NAVY;
    g.fillRect(0, 0, 0.13 * px, H);
    g.strokeStyle = BLUE;
    g.lineWidth = 0.035 * px;
    g.beginPath();
    g.moveTo(...P([0, 0.5]));
    g.quadraticCurveTo(...P([1.1, 0.46]), ...P([2.3, 0.68]));
    g.stroke();
    // Renforts de chute bleu foncé, cousus en pastille.
    g.strokeStyle = g.fillStyle = '#174a9c';
    g.lineWidth = 0.035 * px;
    for (const v of [0.6, 0.8]) {
      const [x, y] = P(leech(v));
      const [ex, ey] = [x - 0.3 * px, y + 0.1 * px];
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(ex, ey);
      g.stroke();
      g.beginPath();
      g.arc(ex, ey, 0.045 * px, 0, Math.PI * 2);
      g.fill();
    }
  }
  // Coutures rayonnant de l'écoute et de la tête.
  g.strokeStyle = 'rgba(20,40,60,0.26)';
  g.lineWidth = 1.5;
  const [hx, hy] = P(peak);
  const size = clew[0] - tack[0];
  for (let i = 0; i < 6; i++) {
    const a = Math.PI + 0.04 + i * 0.27;
    g.beginPath();
    g.moveTo(cx, cy);
    g.lineTo(cx + Math.cos(a) * size * 0.93 * px, cy + Math.sin(a) * size * 0.93 * px);
    g.stroke();
  }
  for (const v of [0.3, 0.44, 0.58, 0.72, 0.86]) {
    const [x, y] = P(leech(v));
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(0, y - (panel.jib ? 0.1 : -0.12) * px);
    g.stroke();
  }
  // Renforts d'angle et ourlets.
  g.fillStyle = 'rgba(16,36,60,0.2)';
  for (const [x, y] of [[cx, cy], P(tack), [hx, hy]]) for (const r of [0.1, 0.17]) {
    g.beginPath();
    g.arc(x, y, r * px, 0, Math.PI * 2);
    g.fill();
  }
  g.strokeStyle = 'rgba(16,36,60,0.45)';
  g.lineWidth = 0.028 * px;
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(...P(tack));
  g.lineTo(cx, cy);
  for (let i = 1; i <= 16; i++) g.lineTo(...P(leech(i / 16)));
  g.stroke();
  if (number) {
    g.save();
    // Les deux faces décalées en hauteur, comme le veut la règle.
    g.translate(...P([1.3, mirror ? 1.2 : 1.32]));
    if (mirror) g.scale(-1, 1);
    g.fillStyle = color;
    g.font = `800 ${0.4 * px}px "Archivo Variable", "Arial Narrow", Arial, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(String(number).slice(0, 5), 0, 0, 1.25 * px);
    g.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Voile à livarde dessinée à l'échelle : la toile est projetée à plat, sans déformation. */
function spritSailTexture({ number, color, sprit }, mirror) {
  const [fw, fh] = sprit.frame;
  const W = 768;
  const H = Math.round((W * fh) / fw);
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  const P = ([x, y]) => [(x / fw) * W, H - (y / fh) * H];
  const px = W / fw; // pixels par mètre
  const { tack, clew, peak, throat, roach } = sprit;
  const leech = (v) => {
    const b = Math.sin(v * Math.PI) * roach;
    return [clew[0] + (peak[0] - clew[0]) * v + b, clew[1] + (peak[1] - clew[1]) * v + b * 0.3];
  };
  g.fillStyle = '#f5f6f3';
  g.fillRect(0, 0, W, H);

  // Laizes perpendiculaires à la chute, comme sur une coupe horizontale classique.
  const lx = peak[0] - clew[0];
  const ly = peak[1] - clew[1];
  const len = Math.hypot(lx, ly);
  const dir = [-ly / len, lx / len]; // vers le guindant
  for (let i = 0; i <= 8; i++) {
    const a = leech(i / 7.4);
    const b = [a[0] + dir[0] * 2.4, a[1] + dir[1] * 2.4];
    if (i % 2) {
      const n = leech((i + 1) / 7.4);
      g.fillStyle = 'rgba(60,82,104,0.045)';
      g.beginPath();
      g.moveTo(...P([a[0] + 0.1, a[1]]));
      g.lineTo(...P(b));
      g.lineTo(...P([n[0] + dir[0] * 2.4, n[1] + dir[1] * 2.4]));
      g.lineTo(...P([n[0] + 0.1, n[1]]));
      g.fill();
    }
    g.strokeStyle = 'rgba(70,88,106,0.36)';
    g.lineWidth = 1.4;
    for (const o of [0, 0.016]) {
      g.beginPath();
      g.moveTo(...P([a[0] - dir[0] * 0.1, a[1] + o - dir[1] * 0.1]));
      g.lineTo(...P([b[0], b[1] + o]));
      g.stroke();
    }
  }
  // Renforts en éventail aux quatre coins.
  for (const corner of [tack, clew, peak, throat]) {
    const [x, y] = P(corner);
    for (const r of [0.13, 0.2, 0.27]) {
      g.fillStyle = 'rgba(112,130,146,0.15)';
      g.beginPath();
      g.arc(x, y, r * px, 0, Math.PI * 2);
      g.fill();
    }
  }
  // Goussets de lattes sur la chute.
  for (const v of [0.27, 0.51, 0.75]) {
    const a = leech(v);
    const b = [a[0] + dir[0] * 0.44, a[1] + dir[1] * 0.44];
    g.lineCap = 'round';
    for (const [w, s] of [[0.05, 'rgba(84,102,120,0.42)'], [0.04, '#eceee9'], [0.012, 'rgba(84,102,120,0.3)']]) {
      g.strokeStyle = s;
      g.lineWidth = w * px;
      g.beginPath();
      g.moveTo(...P(a));
      g.lineTo(...P(b));
      g.stroke();
    }
  }
  // Ourlets sur le contour réel, puis œillets du guindant et de la bordure.
  g.strokeStyle = 'rgba(88,106,124,0.55)';
  g.lineWidth = 0.032 * px;
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(...P(tack));
  g.lineTo(...P(clew));
  for (let i = 1; i <= 16; i++) g.lineTo(...P(leech(i / 16)));
  g.lineTo(...P(throat));
  g.closePath();
  g.stroke();
  const eyelet = (p) => {
    g.fillStyle = '#7d8a96';
    g.beginPath();
    g.arc(...P(p), 0.013 * px, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#2a333c';
    g.beginPath();
    g.arc(...P(p), 0.006 * px, 0, Math.PI * 2);
    g.fill();
  };
  for (let i = 0; i < 8; i++) eyelet([tack[0] + 0.022, 0.1 + i * 0.225]);
  for (let i = 0; i < 8; i++) eyelet([0.2 + i * 0.235, tack[1] + 0.026 + i * 0.007]);

  // Lettres de nationalité puis numéro ; décalés en hauteur d'une face à l'autre.
  const mark = (text, x, y, size) => {
    g.save();
    g.translate(...P([x, y]));
    // L'envers est vu retourné : on y dessine le texte en miroir pour qu'il se lise.
    if (mirror) g.scale(-1, 1);
    g.font = `800 ${size * px}px "Archivo Variable", "Arial Narrow", Arial, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, 0, 0, 1.12 * px);
    g.restore();
  };
  g.fillStyle = color;
  const drop = mirror ? 0.1 : 0;
  mark('FRA', 0.8, 1.55 - drop, 0.27);
  mark(String(number || '1').slice(0, 5), 0.82, 1.22 - drop, 0.36);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Dessine une laize de toile, coutures, renforts et numéro. `mirror` pour l'envers. */
function triangleSailTexture({ number, color }, mirror) {
  const W = 512;
  const H = 640;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  // x : guindant (0) vers chute (W) côté tribord ; y : tête (0) vers bordure (H).
  g.fillStyle = '#f4f5f2';
  g.fillRect(0, 0, W, H);
  // Très légères nuances entre laizes, puis coutures doubles.
  for (let i = 0; i < 7; i++) {
    const y = (i * H) / 7;
    g.fillStyle = i % 2 ? 'rgba(60,80,100,0.035)' : 'rgba(255,255,255,0.4)';
    g.fillRect(0, y, W, H / 7);
    g.strokeStyle = 'rgba(70,88,106,0.32)';
    g.lineWidth = 1.2;
    for (const o of [0, 5]) {
      g.beginPath();
      g.moveTo(0, y + o);
      g.lineTo(W, y + o - 12);
      g.stroke();
    }
  }
  // Renforts d'angle.
  g.fillStyle = 'rgba(120,136,150,0.2)';
  for (const [x, y] of [[0, H], [W, H], [0, 0], [W, 0]]) {
    for (const r of [44, 70]) {
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }
  }
  // Ourlets.
  g.strokeStyle = 'rgba(90,106,122,0.5)';
  g.lineWidth = 5;
  g.strokeRect(2, 2, W - 4, H - 4);

  const mark = (text, x, y, size, squeeze = 1) => {
    g.save();
    g.translate(x, y);
    // L'envers est vu retourné : on y dessine le texte en miroir pour qu'il se lise.
    g.scale(mirror ? -squeeze : squeeze, 1);
    g.font = `800 ${size}px "Archivo Variable", "Arial Narrow", Arial, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, 0, 0);
    g.restore();
  };
  g.fillStyle = color;
  // Une voile triangulaire se rétrécit vers la tête : compenser l'étirement horizontal.
  const wide = 1.7;
  const cx = W * 0.45;
  mark('FRA', cx, H * 0.5, 74, wide);
  mark(String(number || '1').slice(0, 5), cx, H * 0.64, 104, 1.32);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export function createSprayTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.35, 'rgba(255,255,255,0.75)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

export function createLabelTexture(text, bg, fg) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = bg;
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = fg;
  g.font = '800 92px "Archivo Variable", Arial, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 64, 70);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
