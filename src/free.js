// Navigation libre : mêmes bateaux et même vent, sans parcours, chrono limite ni pénalité.
import { Race, buildCourse, dist, past } from './race.js';
import { collideRound } from './physics.js';

export const FREE_RADIUS = 650; // rayon du plan d'eau (m)
const TRACE_STEP = 6; // un point de trace tous les 6 m
const TRACE_MAX = 1500;

/** Le lieu d'un parcours, débarrassé de ses bouées. */
export function freeWaters(def) {
  return { ...buildCourse(def), buoys: [] };
}

export class FreeSail extends Race {
  constructor(course, racers, emit) {
    super(course, racers, emit);
    this.free = true;
    this.radius = course.def.freeRadius ?? FREE_RADIUS;
    this.distance = 0;
    this.trace = [];
    this.outing = null; // balade à objectifs en cours
    this.vessels = []; // bateaux au mouillage ou en route : {x, z, heading, length}
    const [cx, cz] = course.def.center || [0, 0];
    const { beyond } = course.def;
    this.annex = beyond ? { x: beyond.at[0] - cx, z: beyond.at[1] - cz, radius: beyond.radius } : null;
    this.home = course.def.place
      ? { name: 'École de voile', x: 86 - cx, z: -cz }
      : { name: 'Point de départ', x: course.start.center.x, z: course.start.center.z };
  }

  /** Second plan d'eau, ouvert en navigation libre. Les balades gardent leur limite. */
  get extra() {
    return this.outing ? null : this.annex;
  }

  /** On reste dans l'un ou l'autre des deux plans d'eau, qui se recouvrent ; dehors, le plus proche rappelle le bateau. */
  beyond(s) {
    const main = super.beyond(s);
    const { extra } = this;
    if (!main || !extra) return main;
    const other = past(s, extra.x, extra.z, extra.radius);
    return !other || other.by < main.by ? other : main;
  }

  /** L'école se rejoint au bord de l'eau, qui avance et recule avec la marée. */
  setTide() {
    const [cx, cz] = this.course.def.center;
    const { shore } = this.course;
    this.home.x = this.homeFixed ?? (shore.tide || this.homeDepth ? shore.offshore(30 - cx, -cz, this.homeDepth ?? 0.5) : 86 - cx);
  }

  get done() {
    return false;
  }

  update(dt, previous) {
    this.clock += dt;
    const s = this.racers[0].state;
    if (this.running) {
      this.time += dt;
      this.distance += dist(s, previous[0]);
      const last = this.trace[this.trace.length - 1];
      if (!last || dist(s, last) > TRACE_STEP) {
        this.trace.push({ x: s.x, z: s.z });
        if (this.trace.length > TRACE_MAX) this.trace.shift();
      }
    }
    this.collide();
    this.bounds(dt);
    this.outing?.update();
  }

  collide() {
    const s = this.racers[0].state;
    const marks = this.course.shore?.marks ?? [];
    marks.forEach((m) => {
      const impact = collideRound(s, m.x, m.z, 0.6);
      if (!impact) return;
      const fresh = !(this.contacts.get(m.name) > this.clock);
      this.contacts.set(m.name, this.clock + 1.5);
      if (fresh) this.emit('bump', { racer: this.racers[0], vessel: m, impact });
    });
    this.vessels.forEach((v, i) => {
      if (Math.hypot(v.x - s.x, v.z - s.z) > v.length + 4) return;
      // Une coque longue : cinq disques alignés.
      for (let k = -2; k <= 2; k++) {
        const along = (k * v.length) / 5.4;
        const impact = collideRound(s, v.x + Math.sin(v.heading) * along, v.z - Math.cos(v.heading) * along, 1.25);
        if (!impact) continue;
        const fresh = !(this.contacts.get(i) > this.clock);
        this.contacts.set(i, this.clock + 1.5);
        if (fresh) this.emit('bump', { racer: this.racers[0], vessel: v, impact });
      }
    });
  }

  penalize() {
    return false;
  }

  /** Prochain but : l'étape de la balade, sinon le retour à l'école. */
  get goal() {
    return this.outing?.goal ?? this.home;
  }

  target() {
    return this.goal;
  }

  rank() {
    this.order = this.racers;
  }
}
