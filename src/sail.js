// Voile souple : une grille déformée chaque image par le creux, le vrillage et le faseyement.
import * as THREE from 'three';
import { stretchBetween } from './geometry.js';
import { createSailTexture } from './textures.js';
import { damp, clamp } from './util.js';

// Cadre de projection de la texture de la voile à livarde (m) : le numéro reste horizontal.
export const SPRIT_FRAME = [2.1, 2.62];
// La livarde part du mât et passe sur tribord de la voile.
const SPRIT_HEEL = [0.03, 0.42];
const SPRIT_X = 0.038;

const COLS = 18;
const ROWS = 18;

// Coins dans le plan du mât : [distance derrière le mât, hauteur au-dessus de la bôme].
const SHAPES = {
  // Voile triangulaire.
  triangle: { tack: [0.05, 0.04], clew: [1.98, 0.09], peak: [0.1, 2.36], throat: [0.05, 2.36], roach: 0.13 },
  // Voile à livarde des Optimist : guindant de 1,70 m, pic bien plus haut que le mât, 3,3 m².
  // Fusion : 5,25 m² sans lattes, enroulable autour du mât. `frame` : cadre de la texture (m).
  fusion: { tack: [0.04, 0.05], clew: [2.17, 0.1], peak: [0.13, 4.18], throat: [0.03, 4.2], roach: 0.27, frame: [2.4, 4.4], camber: 0.8 },
  // Foc de 1,75 m² : [distance derrière l'étai, hauteur le long de l'étai].
  jib: { tack: [0.01, 0.06], clew: [1.12, 0.56], peak: [0.05, 3.16], throat: [0.01, 3.16], roach: -0.03, frame: [1.25, 3.3], camber: 1 },
  // Topaz 16 : 11,58 m² sans bôme, tête large et chute très ronde ; foc de 2,67 m². `film` : toile transparente.
  topaz: { tack: [0.05, 0.02], clew: [2.34, 0.26], peak: [0.62, 6.38], throat: [0.05, 6.5], roach: 0.34, frame: [2.5, 6.6], camber: 0.62, film: true },
  topazJib: { tack: [0.01, 0.08], clew: [1.16, 0.3], peak: [0.05, 4.62], throat: [0.01, 4.66], roach: -0.02, frame: [1.25, 4.8], camber: 0.9, film: true, jib: true },
  // J/80 : grand-voile de 21 m² (P 9,14 m, E 3,81 m) et solent de 14 m². `cloth` : dacron blanc.
  j80: { tack: [0.07, 0.07], clew: [3.8, 0.12], peak: [0.2, 9.12], throat: [0.06, 9.14], roach: 0.46, frame: [4.2, 9.4], camber: 0.72, cloth: true },
  j80Jib: { tack: [0.02, 0.12], clew: [2.9, 1.16], peak: [0.08, 9.3], throat: [0.02, 9.32], roach: -0.05, frame: [3.1, 9.5], camber: 0.85, cloth: true, jib: true },
  // Birdyfish : 9,7 m² à tête carrée et 4,3 m². `membrane` : film gris transparent, lattes et renforts noirs.
  birdyfish: { tack: [0.06, 0.05], clew: [2.13, 0.12], peak: [1.12, 5.3], throat: [0.05, 5.42], roach: 0.2, frame: [2.4, 5.6], camber: 0.6, film: true, membrane: true },
  birdyfishJib: { tack: [0.01, 0.1], clew: [1.62, 0.34], peak: [0.07, 4.88], throat: [0.01, 4.92], roach: 0.06, frame: [1.8, 5.1], camber: 0.75, film: true, membrane: true, jib: true },
  sprit: { tack: [0.05, 0.04], clew: [1.98, 0.1], peak: [1.2, 2.55], throat: [0.05, 1.72], roach: 0.045 },
};

export class Sail {
  constructor({ shape = 'triangle', number, color }) {
    this.shape = SHAPES[shape];
    this.sprit = shape === 'sprit';
    const frame = this.sprit ? SPRIT_FRAME : this.shape.frame;
    const depth = 0.15 * (this.shape.camber ?? 1);
    const n = (COLS + 1) * (ROWS + 1);
    this.base = new Float32Array(n * 2);
    this.weights = new Float32Array(n * 3); // creux, vrillage, bord libre
    this.spar = new Float32Array(n * 2); // position le long de la livarde, écart à celle-ci
    const uv = new Float32Array(n * 2);
    const index = [];
    const { tack, clew, peak, throat, roach } = this.shape;
    for (let j = 0; j <= ROWS; j++) {
      const v = j / ROWS;
      for (let i = 0; i <= COLS; i++) {
        const u = i / COLS;
        const k = j * (COLS + 1) + i;
        const lx = tack[0] + (throat[0] - tack[0]) * v;
        const ly = tack[1] + (throat[1] - tack[1]) * v;
        const bulge = Math.sin(v * Math.PI) * roach;
        const rx = clew[0] + (peak[0] - clew[0]) * v + bulge;
        const ry = clew[1] + (peak[1] - clew[1]) * v + bulge * 0.3;
        this.base[k * 2] = lx + (rx - lx) * u;
        this.base[k * 2 + 1] = ly + (ry - ly) * u;
        const chord = rx - lx;
        // Creux maximal à 40 % de la corde, nul au guindant et presque nul à la chute.
        const profile = Math.sin(Math.PI * u ** 0.76) * (0.55 + 0.45 * Math.sin(Math.PI * Math.min(1, v * 0.9 + 0.12)));
        this.weights[k * 3] = profile * chord * depth;
        this.weights[k * 3 + 1] = u * chord * v;
        this.weights[k * 3 + 2] = u * chord;
        const z = this.base[k * 2];
        const y = this.base[k * 2 + 1];
        uv[k * 2] = frame ? z / frame[0] : u;
        uv[k * 2 + 1] = frame ? y / frame[1] : v;
        const sz = peak[0] - SPRIT_HEEL[0];
        const sy = peak[1] - SPRIT_HEEL[1];
        const along = clamp(((z - SPRIT_HEEL[0]) * sz + (y - SPRIT_HEEL[1]) * sy) / (sz * sz + sy * sy), 0, 1);
        this.spar[k * 2] = along;
        this.spar[k * 2 + 1] = Math.hypot(z - SPRIT_HEEL[0] - sz * along, y - SPRIT_HEEL[1] - sy * along);
        if (i < COLS && j < ROWS) {
          const a = k;
          const b = k + 1;
          const c = k + COLS + 1;
          index.push(a, b, c, b, c + 1, c);
        }
      }
    }
    this.geometry = new THREE.BufferGeometry();
    this.position = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute('position', this.position);
    this.geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    this.geometry.setIndex(index);

    const make = (side, mirror) => {
      const map = createSailTexture({ number, color, sprit: this.sprit && { ...this.shape, frame: SPRIT_FRAME }, panel: this.shape.frame && { ...this.shape, jib: shape === 'jib' || this.shape.jib } }, mirror);
      return new THREE.MeshStandardMaterial({
        map, side, roughness: this.shape.film ? 0.35 : 0.82, metalness: 0, transparent: !!this.shape.film,
        // Toile translucide : une part de lumière traverse toujours.
        emissive: '#dfe9f2', emissiveMap: map, emissiveIntensity: 0.4, envMapIntensity: 0.7,
      });
    };
    this.materials = [make(THREE.FrontSide, false), make(THREE.BackSide, true)];
    this.group = new THREE.Group();
    this.materials.forEach((m, i) => {
      const mesh = new THREE.Mesh(this.geometry, m);
      mesh.castShadow = i === 0;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.group.add(mesh);
    });
    if (this.sprit) {
      this.pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.011, 0.014, 1, 9),
        new THREE.MeshStandardMaterial({ color: '#c3cbd1', roughness: 0.35, metalness: 0.55 }));
      this.pole.castShadow = true;
      this.group.add(this.pole);
      this.heel = new THREE.Vector3(SPRIT_X, SPRIT_HEEL[1], SPRIT_HEEL[0]);
      this.peak = new THREE.Vector3();
    }
    // Une seule passe d'ombre, visible des deux côtés.
    this.materials[0].shadowSide = THREE.DoubleSide;
    this.camber = 0;
    this.flutter = 0;
    this.update(0.016, { lee: 1, fill: 0.6, luff: 0, wind: 6, time: 0 });
  }

  /** @param o {lee: côté sous le vent ±1, fill 0..1, luff 0..1, wind m/s, time} */
  update(dt, o) {
    this.camber = damp(this.camber, o.lee * (0.25 + o.fill) * (1 - o.luff * 0.75), 6, dt);
    this.flutter = damp(this.flutter, o.luff, 8, dt);
    const p = this.position.array;
    const amp = this.flutter * clamp(o.wind / 9, 0.15, 1.1);
    const t = o.time * (9 + o.wind * 0.9);
    const twist = this.camber * 0.12;
    const breathe = 1 + Math.sin(o.time * 2.3) * 0.04;
    const last = this.base.length / 2 - 1;
    const peakX = this.weights[last * 3 + 1] * twist;
    for (let k = 0, n = last + 1; k < n; k++) {
      const z = this.base[k * 2];
      const y = this.base[k * 2 + 1];
      const free = this.weights[k * 3 + 2];
      let x = this.weights[k * 3] * this.camber * breathe + this.weights[k * 3 + 1] * twist;
      // Faseyement : ondes qui courent du guindant vers la chute.
      if (amp > 0.01) {
        x += amp * free * 0.13 * Math.sin(z * 5.2 - t + y * 1.6);
        x += amp * free * 0.05 * Math.sin(z * 11 - t * 1.7 - y * 3.1);
      }
      // Légère vibration permanente de la chute.
      x += free * 0.006 * Math.sin(t * 1.4 + y * 7);
      if (this.sprit) {
        // Sur le « mauvais bord », la toile vient s'appuyer sur la livarde et marque un pli.
        const limit = SPRIT_X * (1 - this.spar[k * 2]) + peakX * this.spar[k * 2] - 0.016 + this.spar[k * 2 + 1] * 0.42;
        if (x > limit - 0.03) x = limit - 0.03 * Math.exp(-(x - limit + 0.03) / 0.03);
      }
      p[k * 3] = x;
      p[k * 3 + 1] = y;
      p[k * 3 + 2] = z;
    }
    if (this.sprit) {
      this.peak.set(p[last * 3] + 0.012, p[last * 3 + 1] + 0.02, p[last * 3 + 2] + 0.01);
      stretchBetween(this.pole, this.heel, this.peak);
    }
    this.position.needsUpdate = true;
    this.geometry.computeVertexNormals();
  }

  /** Point d'écoute, dans le repère de la voile. */
  corner(out) {
    return out.fromArray(this.position.array, COLS * 3);
  }

  dispose() {
    this.geometry.dispose();
    this.pole?.geometry.dispose();
    this.pole?.material.dispose();
    this.materials.forEach((m) => { m.map.dispose(); m.dispose(); });
  }
}

/** Fanion de tête de mât. */
export class Pennant {
  constructor(color) {
    const n = 9;
    this.n = n;
    this.geometry = new THREE.BufferGeometry();
    this.attr = new THREE.BufferAttribute(new Float32Array(n * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute('position', this.attr);
    const index = [];
    for (let i = 0; i < n - 1; i++) {
      const a = i * 2;
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    this.geometry.setIndex(index);
    this.mesh = new THREE.Mesh(this.geometry, new THREE.MeshStandardMaterial({
      color, side: THREE.DoubleSide, roughness: 0.8, emissive: color, emissiveIntensity: 0.25,
    }));
    this.mesh.frustumCulled = false;
    this.update(0, 6);
  }

  update(time, wind) {
    const a = this.attr.array;
    for (let i = 0; i < this.n; i++) {
      const u = i / (this.n - 1);
      const x = Math.sin(u * 7 - time * (8 + wind)) * 0.05 * u * (0.5 + wind / 12);
      const droop = -u * u * Math.max(0, 0.16 - wind * 0.02);
      const h = 0.055 * (1 - u * 0.92);
      a.set([x, droop + h, u * 0.42, x, droop - h, u * 0.42], i * 6);
    }
    this.attr.needsUpdate = true;
    this.geometry.computeVertexNormals();
  }
}
