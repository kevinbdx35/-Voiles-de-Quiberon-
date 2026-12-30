// Spi asymétrique du Fusion, du Topaz et du J/80 : amuré sur un bout-dehors, calculé dans le repère du bateau.
// Fusion : 8,8 m² d'après la fiche du spi Fusion II (Marçon Yachting) ; contour, sigle et hauteur relevés sur ses photos.
import * as THREE from 'three';
import { stretchBetween } from './geometry.js';
import { clamp, damp, lerp } from './util.js';
import { membraneFilm } from './textures.js';
import { COLS, CUTS, ROWS, clewAt, rowAt, shapeKite } from './kite.js';

export const FUSION = { look: 'lime', cut: 'fusion', tack: [0, 0.58, -2.51], head: [0, 4.42, -0.51], bag: [0, 0.5, -1.05], size: 1, clew: [-1.05, -1.6], foot: 0.3, lead: [0.62, 0.42, 1.25], pole: { length: 1.35, radius: 0.025, color: '#cdd4d8', y: 0.5, slide: 0.75 } };

/**
 * Spi noir du Topaz, coutures d'après le plan 3D de la voile : laizes tombant de la têtière jusqu'à une couture à
 * mi-hauteur, puis laizes rayonnant de l'amure et de l'écoute vers une couture centrale.
 */
function blackTexture() {
  const [W, H] = [768, 1536];
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#22262b';
  g.fillRect(0, 0, W, H);
  g.lineWidth = 2.5;
  g.strokeStyle = 'rgba(165,175,185,0.34)';
  const belt = H * 0.54;
  const mid = (k) => [W * (0.5 + 0.06 * k), belt + (H - belt) * k]; // couture centrale du bas
  const panel = (points, light) => {
    g.beginPath();
    points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.closePath();
    g.fillStyle = light ? 'rgba(120,130,140,0.12)' : 'rgba(0,0,0,0.13)';
    g.fill();
    g.stroke();
  };
  for (let i = 0; i < 6; i++) panel([[W * (0.4 + i / 30), 0], [(W * i) / 6, belt], [(W * (i + 1)) / 6, belt], [W * (0.4 + (i + 1) / 30), 0]], i % 2);
  for (const x of [0, W]) {
    // De chaque coin : deux laizes vers la couture de mi-hauteur, trois vers la couture centrale.
    const ends = [[x, belt], [x + (W / 2 - x) * 0.5, belt], mid(0), mid(0.36), mid(0.7), mid(1)];
    for (let i = 0; i < ends.length - 1; i++) panel([[x, H], ends[i], ends[i + 1]], i % 2);
  }
  g.lineWidth = 5;
  g.beginPath();
  g.moveTo(0, belt);
  g.lineTo(W, belt);
  g.stroke();
  // Renforts des trois coins et pastilles d'affalage.
  g.lineWidth = 3;
  for (const [x, y] of [[0, H], [W, H], [W / 2, 0]]) for (const r of [60, 95]) {
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.stroke();
  }
  for (const [x, y] of [[0.52, 0.22], [0.42, 0.66]]) for (const r of [44, 28]) {
    g.beginPath();
    g.arc(W * x, H * y, r, 0, 7);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// Spis de la flotte de J/80 : une teinte, ou des bandes de la têtière à la bordure [couleur, bas de la bande].
const J80_SPIS = {
  red: '#e23a2a', white: '#f1f0ea', yellow: '#f6c21c', blue: '#2466b4', green: '#2c9a62',
  multi: [['#2466b4', 0.35], ['#f6c21c', 0.5], ['#f1f0ea', 0.6], ['#e23a2a', 1]],
};

/** Grand spi du J/80 : laizes rayonnant depuis les trois coins. `fill` : voir J80_SPIS. */
function plainTexture(fill) {
  const c = document.createElement('canvas');
  c.width = 768;
  c.height = 1280;
  const g = c.getContext('2d');
  const [W, H] = [c.width, c.height];
  // Les bandes suivent les coutures horizontales, peintes du bas vers le haut.
  for (const [color, y] of typeof fill === 'string' ? [[fill, 1]] : [...fill].reverse()) {
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(0, H * y);
    g.quadraticCurveTo(W / 2, H * (y + 0.05), W, H * y);
    g.lineTo(W, 0);
    g.fill();
  }
  g.strokeStyle = 'rgba(40,40,50,0.2)';
  g.lineWidth = 2;
  for (const [x, y, from, to, r] of [[0, H, -1.5, -0.08, 640], [W, H, Math.PI + 0.08, Math.PI + 1.5, 640], [W / 2, -20, 0.35, Math.PI - 0.35, 420]]) for (let i = 0; i < 11; i++) {
    const a = from + ((to - from) * i) / 10;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
    g.stroke();
  }
  for (const y of [0.35, 0.5, 0.6]) {
    g.beginPath();
    g.moveTo(0, H * y);
    g.quadraticCurveTo(W / 2, H * (y + 0.05), W, H * y);
    g.stroke();
  }
  g.strokeStyle = 'rgba(30,36,60,0.7)';
  g.lineWidth = 8;
  g.strokeRect(0, 0, W, H);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Code 0 du Birdyfish : la même membrane que ses voiles, coins et bordure noirs. */
function membraneTexture() {
  const [W, H] = [768, 1280];
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  membraneFilm(g, W, H, 0.7);
  g.strokeStyle = g.fillStyle = '#14181c';
  g.lineWidth = 16;
  g.strokeRect(0, 0, W, H);
  g.lineWidth = 5;
  for (const y of [0.34, 0.66]) {
    g.beginPath();
    g.moveTo(0, H * y);
    g.lineTo(W, H * (y + 0.015));
    g.stroke();
  }
  for (const [x, y, rx, ry] of [[0, H, 120, 90], [W, H, 150, 110], [W / 2, 0, W, 60]]) {
    g.beginPath();
    g.ellipse(x, y, rx, ry, 0, 0, 7);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

const LOOKS = { membrane: membraneTexture, black: blackTexture, lime: texture, ...Object.fromEntries(Object.entries(J80_SPIS).map(([k, fill]) => [k, () => plainTexture(fill)])) };

function texture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 1024;
  const g = c.getContext('2d');
  // Tout jaune fluo. Le guindant est à gauche de la toile, la têtière en haut.
  const [LIME, DARK, SEAM] = ['#d2f226', '#18220f', 'rgba(70,95,10,0.28)'];
  g.fillStyle = LIME;
  g.fillRect(0, 0, 512, 1024);
  g.strokeStyle = SEAM;
  g.lineWidth = 2;
  for (const y of [190, 360, 560, 760, 900]) {
    g.beginPath();
    g.moveTo(0, y);
    g.quadraticCurveTo(256, y + 60, 512, y);
    g.stroke();
  }
  g.beginPath();
  g.moveTo(290, 0);
  g.lineTo(180, 1024);
  g.stroke();
  // Renforts des trois coins, puis pastilles d'affalage.
  const glow = (x, y, rad, color) => {
    const f = g.createRadialGradient(x, y, 0, x, y, rad);
    f.addColorStop(0, color);
    f.addColorStop(0.55, color);
    f.addColorStop(1, 'rgba(240,220,0,0)');
    g.fillStyle = f;
    g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  };
  for (const [x, y] of [[0, 1024], [512, 1024], [256, 0]]) glow(x, y, 120, 'rgba(226,216,0,0.6)');
  for (const [x, y] of [[270, 205], [180, 690]]) { glow(x, y, 52, 'rgba(236,214,0,0.75)'); glow(x, y, 15, 'rgba(240,160,0,0.9)'); }
  // Sigle de la série.
  g.strokeStyle = DARK;
  g.lineJoin = 'round';
  g.lineWidth = 48;
  g.beginPath();
  g.moveTo(352, 414);
  g.lineTo(128, 424);
  g.quadraticCurveTo(92, 428, 86, 470);
  g.lineTo(68, 600);
  g.stroke();
  g.lineWidth = 42;
  g.beginPath();
  g.moveTo(326, 488);
  g.lineTo(84, 500); // la barre du F rejoint le montant
  g.stroke();
  g.strokeStyle = 'rgba(40,70,20,0.8)';
  g.lineWidth = 9;
  g.strokeRect(0, 0, 512, 1024);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export class Gennaker {
  constructor(spec = null) {
    const o = (this.spec = { ...FUSION, ...spec });
    [this.tack, this.top, this.bag] = [o.tack, o.head, o.bag].map((p) => new THREE.Vector3(...p));
    this.cut = CUTS[o.cut];
    const n = (COLS + 1) * (ROWS + 1);
    this.position = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    const uv = [];
    const index = [];
    for (let j = 0; j <= ROWS; j++) for (let i = 0; i <= COLS; i++) {
      uv.push(i / COLS, rowAt(j));
      const a = j * (COLS + 1) + i;
      if (i < COLS && j < ROWS) index.push(a, a + 1, a + COLS + 1, a + 1, a + COLS + 2, a + COLS + 1);
    }
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', this.position);
    this.geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    this.geometry.setIndex(index);
    const map = (LOOKS[o.tint] ?? LOOKS[o.look])(); // `tint` : couleur propre à un bateau de la flotte
    // Nylon léger : la lumière traverse largement.
    this.material = new THREE.MeshStandardMaterial({ map, side: THREE.DoubleSide, transparent: !!o.clear, depthWrite: !o.clear, roughness: 0.6, emissive: '#dfe9f2', emissiveMap: map, emissiveIntensity: 0.45, envMapIntensity: 0.6 });
    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    const pole = o.pole || FUSION.pole;
    this.pole = new THREE.Mesh(new THREE.CylinderGeometry(pole.radius * 0.8, pole.radius, pole.length, 12).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: pole.color, roughness: 0.35, metalness: 0.5 }));
    this.pole.castShadow = true;
    this.group = new THREE.Group();
    this.group.add(this.mesh);
    if (o.pole) this.group.add(this.pole);
    if (o.furler) {
      // Emmagasineur : la voile reste à poste, enroulée sur son guindant.
      this.roll = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.03, 1, 10), new THREE.MeshStandardMaterial({ color: '#3a434b', roughness: 0.7 }));
      this.roll.castShadow = true;
      stretchBetween(this.roll, this.tack, this.top);
      this.group.add(this.roll);
    }
    this.clew = new THREE.Vector3();
    this.lead = new THREE.Vector3();
    this.side = 1;
    this.fill = 0;
    this.group.visible = false;
    this.head = new THREE.Vector3();
  }

  /** @param s état physique (spi, spiFill, spiSide, awa, aws) */
  update(dt, s, time) {
    const k = s.spi;
    const { tack: TACK, top: HEAD, bag: BAG } = this;
    const { furler } = this.spec;
    this.mesh.visible = k > 0.01;
    this.group.visible = furler || this.mesh.visible;
    if (furler) this.roll.scale.x = this.roll.scale.z = lerp(1, 0.25, k);
    if (!this.mesh.visible) return;
    this.side = damp(this.side, s.spiSide, 5, dt);
    this.fill = damp(this.fill, s.spiFill, 5, dt);
    const up = furler ? 1 : clamp((k - 0.25) / 0.75, 0, 1); // le bout-dehors sort d'abord
    const out = clamp(k / 0.25, 0, 1);
    const { pole } = this.spec;
    if (pole) this.pole.position.set(TACK.x, pole.y, TACK.z + pole.length / 2 + (1 - out) * pole.slide);
    const { clew, head, side, fill } = this;
    const deep = clamp((Math.abs(s.twa) - 1.5) / 1.1, 0, 1);
    head.lerpVectors(BAG, HEAD, up);
    clew.fromArray(clewAt(this.spec, side, deep));
    clew.x += (1 - fill) * Math.sin(time * 9) * 0.12;
    clew.y += (1 - fill) * Math.sin(time * 7.3) * 0.14;
    clew.lerpVectors(BAG, clew, up);
    const tackZ = lerp(BAG.z, TACK.z, out);
    shapeKite(this.position.array, {
      cut: this.cut, tack: [TACK.x * out, TACK.y, tackZ], head: head.toArray(), clew: clew.toArray(),
      side, fill, up, deep, flap: (1 - fill) * up * clamp(s.aws / 7, 0.4, 1.2), time,
    });
    if (furler && k < 1) {
      // Elle se déroule du guindant vers l'écoute.
      const p = this.position.array;
      for (let q = 0; q < p.length; q += (COLS + 1) * 3) for (let i = 1; i <= COLS; i++) for (let a = 0; a < 3; a++) p[q + i * 3 + a] = lerp(p[q + a], p[q + i * 3 + a], k);
      clew.lerpVectors(TACK, clew, k);
    }
    this.position.needsUpdate = true;
    this.geometry.computeVertexNormals();
    this.lead.set((side < 0 ? -1 : 1) * this.spec.lead[0], this.spec.lead[1], this.spec.lead[2]);
  }

  dispose() {
    this.geometry.dispose();
    this.material.map.dispose();
    this.material.dispose();
    this.roll?.geometry.dispose();
    this.roll?.material.dispose();
    this.pole.geometry.dispose();
    this.pole.material.dispose();
  }
}
