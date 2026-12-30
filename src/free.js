// Navigation libre : mêmes bateaux et même vent, sans parcours, chrono limite ni pénalité.
import { Race, buildCourse, dist, past } from './race.js';
import { addWorldVelocity, collideRound, worldVelocity } from './physics.js';
import { CLASSES } from './classes.js';
import { Berthed } from './places/berths.js';
import { Docks } from './places/docks.js';
import { Harbour } from './places/harbour.js';
import { Barrier } from './places/mane.js';

export const FREE_RADIUS = 650; // rayon du plan d'eau (m)
const TRACE_STEP = 6; // un point de trace tous les 6 m
const TRACE_MAX = 1500;
const PINNED = 4; // immobile contre un ouvrage : au bout de ce temps, l'équipage déborde (s)
const FREEING = 0.03; // sortie d'un ouvrage, sans saut : au plus 3 cm par pas de calcul (1,8 m/s)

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
    this.harbour = beyond ? new Harbour(course.def.center) : null; // digues, épis et quais du second plan d'eau
    this.docks = beyond ? new Docks(course.def.center) : null; // ses pontons flottants et leurs pieux
    this.berthed = beyond ? new Berthed(course.def.center) : null; // les bateaux amarrés à ses pontons
    this.barrier = beyond ? new Barrier(course.def.center) : null; // le mur et la porte du Mané, fermés à toute marée
    this.fend = { x: 0, z: 0, nx: 0, nz: 0, since: 0, last: -9 }; // appui contre un ouvrage : où, dans quel sens, depuis quand
    this.home = course.def.place
      ? { name: 'École de voile', x: 86 - cx, z: -cz }
      : { name: 'Point de départ', x: course.start.center.x, z: course.start.center.z };
  }

  /** Second plan d'eau, ouvert en navigation libre. Les balades gardent leur limite, sauf celle qui va jusqu'au port. */
  get extra() {
    return this.outing && !this.outing.far ? null : this.annex;
  }

  /** Plus grande distance au centre du plan d'eau que l'on peut atteindre (m). */
  get reach() {
    const { extra } = this;
    return extra ? Math.max(this.radius, Math.hypot(extra.x, extra.z) + extra.radius) : this.radius;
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
    if (this.home.fixed) return;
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
    if (this.harbour) this.berth(this.racers[0].state, dt);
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

  /** Digues, épis, quais, pontons, pieux et mur du Mané : toute la coque reste hors de l'ouvrage. */
  berth(s, dt) {
    const { fend } = this;
    const { circles, radius } = CLASSES[s.cls];
    let impact = 0;
    let dock = 0; // part du choc due aux pontons
    let sill = 0; // au mur du Mané
    let moored = 0; // et aux bateaux amarrés
    let shut = null; // ou à une fermeture entre eux : 'gap', 'pocket' ou 'end'
    // Disques resserrés, pour qu'aucun angle vif ne passe entre deux.
    const end = circles.at(-1);
    const n = Math.ceil((2 * end) / (radius * 0.7));
    for (let i = 0; i <= n; i++) for (const wall of [this.harbour, this.docks, this.barrier, this.berthed]) {
      if (!wall) continue;
      const o = end - (i * 2 * end) / n;
      const x = s.x + Math.sin(s.heading) * o;
      const z = s.z - Math.cos(s.heading) * o;
      const p = wall.touch(x, z, radius, this.course.shore.tide);
      if (!p) continue;
      const side = (p.inside ? -1 : 1) / (p.d || 1);
      fend.nx += (x - p.x) * side;
      fend.nz += (z - p.z) * side;
      let hit = 0;
      if (!p.inside) hit = collideRound(s, p.x, p.z, 0, o);
      else if (p.d > 1e-4) {
        const [nx, nz] = [(p.x - x) / p.d, (p.z - z) / p.d];
        const v = worldVelocity(s);
        const vn = v.x * nx + v.z * nz;
        if (vn < 0) addWorldVelocity(s, -nx * vn, -nz * vn);
        s.x += nx * Math.min(FREEING, p.d + radius);
        s.z += nz * Math.min(FREEING, p.d + radius);
        hit = Math.max(-vn, 0.01);
      }
      impact = Math.max(impact, hit);
      if (wall === this.docks) dock = Math.max(dock, hit);
      if (wall === this.barrier) sill = Math.max(sill, hit);
      if (wall === this.berthed && hit >= moored) [moored, shut] = [hit, p.shut];
    }
    if (impact) {
      if (this.clock - fend.last > 2) Object.assign(fend, { x: s.x, z: s.z, since: this.clock });
      fend.last = this.clock;
    }
    this.pushOff(s, dt);
    if (!impact) return;
    const fresh = !(this.contacts.get('harbour') > this.clock);
    this.contacts.set('harbour', this.clock + 1.5);
    if (fresh) this.emit('berth', { racer: this.racers[0], impact, dock: dock > 0 && dock >= impact, sill: sill > 0 && sill >= impact, moored: moored > 0 && moored >= impact, shut: moored > 0 && moored >= impact ? shut : null });
  }

  /** Coincé dans un angle, sans vitesse donc sans barre : l'équipage écarte la coque et la tourne du côté demandé. */
  pushOff(s, dt) {
    const { fend } = this;
    const fade = Math.exp(-2 * dt);
    fend.nx *= fade;
    fend.nz *= fade;
    if (this.clock - fend.last > 2 || s.capsized) return;
    if (Math.hypot(s.x - fend.x, s.z - fend.z) > 2.5) Object.assign(fend, { x: s.x, z: s.z, since: this.clock });
    const n = Math.hypot(fend.nx, fend.nz);
    if (this.clock - fend.since < PINNED || n < 1e-3) return;
    s.x += (fend.nx / n) * 0.7 * dt;
    s.z += (fend.nz / n) * 0.7 * dt;
    const away = Math.sin(s.heading) * fend.nz + Math.cos(s.heading) * fend.nx; // > 0 : le large est à tribord
    const turn = Math.abs(s.rudderInput) > 0.2 ? Math.sign(s.rudderInput) : Math.sign(away);
    if (s.r * turn < 0.5) s.r += turn * 2.5 * dt;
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
