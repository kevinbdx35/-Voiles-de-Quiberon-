// Bouées gonflables, fanions de ligne et flèches de contournement.
import * as THREE from 'three';
import { Builder } from './geometry.js';
import { createLabelTexture } from './textures.js';

const COLORS = { red: ['#d8301f', '#f4f5f1'], yellow: ['#f7b50c', '#1d2a36'], orange: ['#f26a1b', '#f4f5f1'] };

const smooth = (pts) => new THREE.LatheGeometry(new THREE.SplineCurve(pts.map((p) => new THREE.Vector2(...p))).getPoints(36), 28);

function markGeometry(color) {
  const [main, band] = COLORS[color];
  const b = new Builder();
  // Cylindre gonflable boudiné, comme les marques de parcours officielles.
  b.add(smooth([[0.01, -0.3], [0.45, -0.28], [0.6, -0.12], [0.62, 0.2], [0.56, 0.36], [0.6, 0.55], [0.55, 0.8], [0.58, 1.0], [0.5, 1.28], [0.3, 1.45], [0.01, 1.48]]), main);
  b.add(new THREE.CylinderGeometry(0.592, 0.606, 0.13, 28, 1, true), band, { pos: [0, 0.56, 0], scale: [1.02, 1, 1.02] });
  b.add(new THREE.TorusGeometry(0.09, 0.02, 6, 14), '#1d2a36', { pos: [0, 1.52, 0] });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    b.add(new THREE.TorusGeometry(0.075, 0.014, 5, 10, Math.PI), '#1d2a36', { pos: [Math.cos(a) * 0.6, 0.2, Math.sin(a) * 0.6], rot: [0, -a + Math.PI / 2, 0] });
  }
  return b.build();
}

function poleGeometry(color) {
  const [main, band] = COLORS[color];
  const b = new Builder();
  b.add(smooth([[0.01, -0.3], [0.38, -0.24], [0.56, 0.0], [0.5, 0.26], [0.26, 0.42], [0.06, 0.5], [0.01, 0.51]]), main);
  b.add(new THREE.TorusGeometry(0.55, 0.045, 8, 26), band, { pos: [0, 0.04, 0], rot: [Math.PI / 2, 0, 0] });
  b.rod([0, 0.4, 0], [0, 2.7, 0], 0.024, '#dfe3e0', 0.018);
  b.add(new THREE.SphereGeometry(0.04, 10, 8), main, { pos: [0, 2.72, 0] });
  return b.build();
}

const cache = {};
const geometry = (kind, color) => (cache[kind + color] ??= kind === 'mark' ? markGeometry(color) : poleGeometry(color));
let material = null;

export class Buoy {
  constructor(info) {
    this.info = info;
    this.group = new THREE.Group();
    const pole = info.role !== 'mark';
    material ??= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, envMapIntensity: 0.9 });
    const body = new THREE.Mesh(geometry(pole ? 'pole' : 'mark', info.color), material);
    body.castShadow = body.receiveShadow = true;
    this.group.add(body);
    if (pole) {
      const [main, band] = COLORS[info.color];
      const tex = info.role === 'finish' ? checker() : createLabelTexture(info.label, main, band);
      this.flagGeo = new THREE.PlaneGeometry(0.82, 0.54, 10, 3).translate(0.41, 0, 0);
      this.flagBase = this.flagGeo.attributes.position.array.slice();
      this.flag = new THREE.Mesh(this.flagGeo, new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide, roughness: 0.85, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.18 }));
      this.flag.position.y = 2.38;
      this.flag.castShadow = true;
      this.group.add(this.flag);
    } else {
      for (const a of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
        const [main, band] = COLORS[info.color];
        const label = new THREE.Mesh(
          new THREE.CylinderGeometry(0.6, 0.585, 0.38, 8, 1, true, -0.34, 0.68),
          new THREE.MeshStandardMaterial({ map: createLabelTexture(info.label, main, band === '#1d2a36' ? band : '#ffffff'), roughness: 0.42, envMapIntensity: 0.9 }));
        label.position.y = 0.88;
        label.rotation.y = a;
        this.group.add(label);
      }
    }
    this.group.position.set(info.x, 0, info.z);
    this.kick = { x: 0, z: 0 };
  }

  /** Secousse visuelle quand un bateau la touche. */
  hit(dx, dz) {
    this.kick.x += dz * 0.35;
    this.kick.z -= dx * 0.35;
  }

  update(waves, windDir, windSpeed, time, dt) {
    const { x, z } = this.info;
    const h = waves.height(x, z);
    this.group.position.y = h - 0.06;
    this.kick.x *= Math.exp(-1.6 * dt);
    this.kick.z *= Math.exp(-1.6 * dt);
    const wob = Math.cos(time * 5);
    this.group.rotation.x = (waves.height(x, z - 0.8) - waves.height(x, z + 0.8)) * 0.55 + this.kick.x * wob;
    this.group.rotation.z = (waves.height(x + 0.8, z) - waves.height(x - 0.8, z)) * 0.55 + this.kick.z * wob;
    if (this.flag) {
      // Le tissu part sous le vent (axe local +X).
      this.flag.rotation.y = -(windDir + Math.PI) + Math.PI / 2;
      const a = this.flagGeo.attributes.position;
      for (let i = 0; i < a.count; i++) {
        const u = this.flagBase[i * 3];
        a.setZ(i, Math.sin(u * 6.5 - time * (5 + windSpeed)) * 0.085 * u);
        a.setY(i, this.flagBase[i * 3 + 1] - u * u * Math.max(0, 0.3 - windSpeed * 0.035));
      }
      a.needsUpdate = true;
      this.flagGeo.computeVertexNormals();
    }
  }

  dispose() {
    this.group.traverse((o) => {
      if (!o.isMesh || o.material === material) return;
      o.geometry.dispose();
      o.material.map?.dispose();
      o.material.dispose();
    });
    this.group.removeFromParent();
  }
}

let checkerTex = null;
function checker() {
  if (checkerTex) return checkerTex;
  const c = document.createElement('canvas');
  c.width = 96;
  c.height = 64;
  const g = c.getContext('2d');
  for (let y = 0; y < 4; y++) for (let x = 0; x < 6; x++) {
    g.fillStyle = (x + y) % 2 ? '#14243a' : '#f4f5f1';
    g.fillRect(x * 16, y * 16, 16, 16);
  }
  checkerTex = new THREE.CanvasTexture(c);
  checkerTex.colorSpace = THREE.SRGBColorSpace;
  checkerTex.dispose = () => {}; // partagée entre les bouées
  return checkerTex;
}

const CHEVRONS = 9;

/** Chevrons flottants qui dessinent la trajectoire correcte autour de la prochaine marque. */
export class RouteGuide {
  constructor() {
    const s = new THREE.Shape();
    s.moveTo(0, 0.62);
    s.lineTo(0.62, -0.1);
    s.lineTo(0.62, -0.52);
    s.lineTo(0, 0.14);
    s.lineTo(-0.62, -0.52);
    s.lineTo(-0.62, -0.1);
    s.closePath();
    const g = new THREE.ShapeGeometry(s).rotateX(-Math.PI * 0.3);
    this.mesh = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ color: '#ffc83a', transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }), CHEVRONS);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
    this.dummy = new THREE.Object3D();
    this.points = [];
  }

  /** @param step étape du parcours à matérialiser (ou null) */
  set(step, incomingFrom) {
    this.points = [];
    this.mesh.visible = !!step;
    if (!step) return;
    const push = (x, z, h) => this.points.push({ x, z, h });
    if (step.kind === 'mark') {
      const a0 = Math.atan2(step.ray1.z, step.ray1.x);
      let a1 = Math.atan2(step.ray2.z, step.ray2.x);
      // Repère écran : z vers le sud, un angle croissant tourne dans le sens horaire.
      const dir = step.sense;
      while ((a1 - a0) * dir < 0) a1 += dir * Math.PI * 2;
      const span = Math.min(Math.abs(a1 - a0), Math.PI * 1.6) + 0.9;
      const r = 3.6;
      for (let i = 0; i < CHEVRONS; i++) {
        const a = a0 + dir * (-0.5 + (span * i) / (CHEVRONS - 1));
        push(step.p.x + Math.cos(a) * r, step.p.z + Math.sin(a) * r, Math.atan2(-Math.sin(a) * dir, -Math.cos(a) * dir));
      }
    } else {
      const n = 5;
      const h = Math.atan2(step.dir.x, -step.dir.z);
      for (let i = 0; i < n; i++) {
        const k = (i - (n - 1) / 2) / (n - 1);
        push(step.center.x + (step.b.x - step.a.x) * k * 0.7, step.center.z + (step.b.z - step.a.z) * k * 0.7, h);
      }
    }
  }

  update(waves, time) {
    if (!this.mesh.visible) return;
    this.mesh.count = this.points.length;
    this.points.forEach((p, i) => {
      const d = this.dummy;
      const pulse = 0.5 + 0.5 * Math.sin(time * 3.4 - i * 0.75);
      d.position.set(p.x, waves.height(p.x, p.z) + 0.42 + pulse * 0.1, p.z);
      d.rotation.set(0, -p.h, 0);
      d.scale.setScalar(0.78 + pulse * 0.3);
      d.updateMatrix();
      this.mesh.setMatrixAt(i, d.matrix);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
