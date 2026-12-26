import * as THREE from 'three';
import { clamp, damp, dampAngle, lerp } from './util.js';

export const VIEWS = [
  { id: 'chase', label: 'Poursuite' },
  { id: 'far', label: 'Vue de régate' },
  { id: 'helm', label: 'À la barre' },
];

export class CameraRig {
  constructor(camera) {
    this.camera = camera;
    this.view = 0;
    this.zoom = 1;
    this.yaw = 0; // orbite manuelle, recentrée automatiquement
    this.tilt = 0;
    this.idle = 0;
    this.heading = 0;
    this.pos = new THREE.Vector3();
    this.look = new THREE.Vector3();
    this.wantPos = new THREE.Vector3();
    this.wantLook = new THREE.Vector3();
    this.snap = true;
    this.shift = 0;
  }

  next() {
    this.view = (this.view + 1) % VIEWS.length;
    this.yaw = this.tilt = 0;
    return VIEWS[this.view];
  }

  drag(dx, dy) {
    this.yaw -= dx * 0.005;
    this.tilt = clamp(this.tilt + dy * 0.004, -0.35, 0.8);
    this.idle = 0;
  }

  wheel(delta) {
    this.zoom = clamp(this.zoom * Math.exp(delta * 0.001), 0.55, 2.4);
  }

  reset(heading) {
    this.heading = heading;
    this.yaw = this.tilt = 0;
    this.snap = true;
  }

  /** Suit un bateau selon la vue choisie. */
  follow(boat, s, dt) {
    this.idle += dt;
    if (this.idle > 2.2) {
      this.yaw = dampAngle(this.yaw, 0, 1.6, dt);
      this.tilt = damp(this.tilt, 0, 1.6, dt);
    }
    this.heading = this.snap ? s.heading : dampAngle(this.heading, s.heading, 2.1, dt);
    const speed = Math.hypot(s.u, s.v);
    const id = VIEWS[this.view].id;
    const a = this.heading + this.yaw;
    const fx = Math.sin(a);
    const fz = -Math.cos(a);
    let fov = 52;
    let rate = 7;
    if (id === 'chase') {
      // Sur écran vertical, reculer pour garder toute la voile dans le cadre.
      const portrait = clamp(1.25 / this.camera.aspect, 1, 1.75);
      const k = boat.model.chase ?? boat.model.scale;
      const d = 6.6 * this.zoom * portrait * (1 + (k - 1) * 0.75);
      const h = (2.75 * (1 + (k - 1) * 0.4) + this.tilt * 6) * lerp(1, this.zoom, 0.7) * lerp(1, portrait, 0.6);
      // Léger décalage au vent : la voile ne cache pas la route.
      const off = s.windSide * 0.9 * this.zoom;
      this.wantPos.set(s.x - fx * d - fz * off, boat.y * 0.45 + Math.max(0.7, h), s.z - fz * d + fx * off);
      this.wantLook.set(s.x + fx * 3.2, 1.25 * (1 + (k - 1) * 0.7) + boat.y * 0.3, s.z + fz * 3.2);
      fov = 52 + Math.min(speed * 2.2, 15);
    } else if (id === 'far') {
      const d = 30 * this.zoom;
      this.wantPos.set(s.x - fx * d, (21 + this.tilt * 26) * this.zoom, s.z - fz * d);
      this.wantLook.set(s.x + fx * 13, 0, s.z + fz * 13);
      rate = 3.5;
      fov = 50;
    } else {
      const side = clamp(boat.sailor.side, -1, 1);
      const rx = Math.cos(s.heading);
      const rz = Math.sin(s.heading);
      const bx = Math.sin(s.heading);
      const bz = -Math.cos(s.heading);
      const { seat, eye = { out: 0.25, aft: 0.28, up: 0.81 } } = boat.model;
      const out = seat.x + eye.out;
      const aft = seat.z + eye.aft;
      const up = seat.y + eye.up;
      this.wantPos.set(s.x + rx * side * out - bx * aft, boat.y + up, s.z + rz * side * out - bz * aft);
      if (boat.model.trapeze) {
        // Au trapèze, la vue suit la tête du barreur, un peu en dehors pour voir devant l'équipier.
        boat.sailor.head.getWorldPosition(this.wantPos);
        const o = side * 0.4;
        this.wantPos.set(this.wantPos.x + rx * o - bx * 0.2, this.wantPos.y + 0.42, this.wantPos.z + rz * o - bz * 0.2);
      }
      this.wantLook.set(this.wantPos.x + fx * 10, boat.y + 0.75 - this.tilt * 6, this.wantPos.z + fz * 10);
      rate = 18;
      fov = 66;
    }
    this.apply(fov, rate, dt);
    // Ne jamais passer sous la surface.
    if (this.camera.position.y < 0.5) this.camera.position.y = 0.5;
  }

  /** Pose libre, utilisée par les menus et la présentation du circuit. */
  pose(px, py, pz, lx, ly, lz, fov, rate, dt) {
    this.wantPos.set(px, py, pz);
    this.wantLook.set(lx, ly, lz);
    this.apply(fov, rate, dt);
  }

  apply(fov, rate, dt) {
    if (this.snap) {
      this.pos.copy(this.wantPos);
      this.look.copy(this.wantLook);
      this.snap = false;
    } else {
      const k = 1 - Math.exp(-rate * dt);
      this.pos.lerp(this.wantPos, k);
      this.look.lerp(this.wantLook, 1 - Math.exp(-rate * 1.25 * dt));
    }
    const c = this.camera;
    c.position.copy(this.pos);
    c.up.set(0, 1, 0);
    c.lookAt(this.look);
    c.fov = damp(c.fov, fov, 3, dt);
    c.updateProjectionMatrix();
  }

  /** Décale le sujet dans le cadre, en fraction de l'écran, pour laisser la place aux menus. */
  frame(x, y, dt, w, h) {
    this.fx = damp(this.fx ?? x, x, 5, dt);
    this.fy = damp(this.fy ?? y, y, 5, dt);
    if (Math.abs(this.fx) < 0.002 && Math.abs(this.fy) < 0.002) this.camera.clearViewOffset();
    else this.camera.setViewOffset(w, h, -this.fx * w, this.fy * h, w, h);
  }
}
