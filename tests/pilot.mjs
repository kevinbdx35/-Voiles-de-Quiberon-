// Barreur d'essai pour la passe de Port-Haliguen. Il n'a que les commandes du joueur : gauche, droite, virer, border, choquer.
// Le jeu n'a pas de pilote automatique en navigation libre ; celui-ci ne sert qu'aux tests.
import { CLASSES } from '../src/classes.js';
import { SPEED_SCALE } from '../src/config.js';
import { Controls } from '../src/controls.js';
import { startRighting } from '../src/physics.js';
import { clamp, wrap } from '../src/util.js';

/** Route de référence, du large vers l'avant-port, dans le repère de l'école (m). Le deuxième point est au milieu de l'eau libre à basse mer. */
export const PASS = [[2092, 2640], [2074, 2723], [2046, 2778]];
const REACH = [16, 12, 14]; // distance à laquelle un point est tenu pour franchi (m)
const THINK = 0.3; // une décision toutes les 0,3 s
const LOOK = 9; // le barreur regarde 9 s devant
const CALM = 5.5; // près des ouvrages, un barreur ne garde pas toute sa vitesse (m/s)

globalThis.window ??= { addEventListener() {} }; // Controls écoute le clavier

export class PassPilot {
  /** @param route points [x, z] dans le repère de l'école, dans l'ordre de passage */
  constructor(race, route, reach = REACH) {
    const [cx, cz] = race.course.def.center;
    this.race = race;
    this.route = route.map(([x, z]) => ({ x: x - cx, z: z - cz }));
    this.reach = reach;
    this.index = 0;
    this.wait = 0;
    this.key = 0;
    this.pull = false;
    this.tight = false;
    this.still = { x: 1e9, z: 0, time: 0, tries: 0 };
    this.hidden = 0; // temps passé sans voir le point suivant (s)
    this.leaving = false; // on se dégage d'un ouvrage
    this.seen = new Map();
    this.controls = new Controls({ addEventListener() {} }, () => {});
    this.controls.enabled = true;
  }

  get done() { return this.index >= this.route.length; }

  update(s, dt) {
    const c = this.controls;
    c.held.clear();
    if (s.capsized) return void (s.capsizeTime > 2.5 && startRighting(s));
    const goal = this.route[Math.min(this.index, this.route.length - 1)];
    if (!this.done && this.passed(s, goal)) this.index++;
    this.persist(s, dt);
    this.wait -= dt;
    if (this.wait <= 0) {
      this.wait = THINK;
      this.think(s, this.route[Math.min(this.index, this.route.length - 1)]);
    }
    if (this.key) c.held.set('barre', this.key > 0 ? 'starboard' : 'port');
    if (CLASSES[s.cls].paddle) {
      // Vent debout, on force tant qu'il reste du souffle.
      this.pull = s.breath > (this.pull ? 0.15 : 0.5) && Math.cos(s.heading - s.windDir) > 0.3;
      if (this.pull) c.held.set('force', 'power');
    } else if (Math.abs(s.heel) > 0.5 || (this.tight && s.u * SPEED_SCALE > CALM)) c.held.set('ecoute', 'ease');
    c.apply(s, dt);
  }

  /** Rien n'avance près d'un ouvrage : on essaie un autre cap. La route est cachée par un ouvrage : on revient au point précédent. */
  persist(s, dt) {
    const { still } = this;
    still.time += dt;
    const beside = this.race.racers[0].aground || this.race.harbour.touch(s.x, s.z, CLASSES[s.cls].length / 2 + 3, this.race.course.shore.tide);
    if (!beside || Math.hypot(s.x - still.x, s.z - still.z) > 8) Object.assign(still, { x: s.x, z: s.z, time: 0, tries: 0 });
    if (still.time > 12) { still.time = 0; still.tries++; }
    const goal = this.route[Math.min(this.index, this.route.length - 1)];
    this.hidden = this.clear(s, goal) ? 0 : this.hidden + dt;
    if (this.hidden > 6 && this.index > 0) { this.index--; this.hidden = 0; }
  }

  passed(s, goal) {
    if (Math.hypot(goal.x - s.x, goal.z - s.z) < this.reach[this.index]) return true;
    // Dépassé sans être touché : le point suivant suffit, si rien ne le cache.
    const next = this.route[this.index + 1];
    return !!next && (s.x - goal.x) * (next.x - goal.x) + (s.z - goal.z) * (next.z - goal.z) > 0 && this.clear(s, next);
  }

  /** Aucun ouvrage entre deux points. */
  clear(a, b) {
    const { cx, cz } = this.race.harbour;
    const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 2);
    for (let i = 0; i <= n; i++) if (this.race.harbour.solid(a.x + ((b.x - a.x) * i) / n + cx, a.z + ((b.z - a.z) * i) / n + cz)) return false;
    return true;
  }

  /** Contre un ouvrage, on s'en écarte avant de reprendre sa route : direction du large, ou null. */
  away(s, C) {
    const { harbour, course } = this.race;
    let near = null;
    for (const o of [C.circles[0], 0, C.circles.at(-1)]) {
      const x = s.x + Math.sin(s.heading) * o;
      const z = s.z - Math.cos(s.heading) * o;
      const p = harbour.touch(x, z, C.radius + (this.leaving ? 6 : 0.6), course.shore.tide);
      if (p && (!near || p.d < near.d)) near = { d: p.d, x: (x - p.x) * (p.inside ? -1 : 1), z: (z - p.z) * (p.inside ? -1 : 1) };
    }
    this.leaving = !!near;
    return near && Math.atan2(near.x, -near.z);
  }

  /** Marge (m) autour d'un point : distance à l'ouvrage le plus proche, nulle s'il n'y a pas assez d'eau. */
  room(x, z, C) {
    // Au mètre près et gardé en mémoire : le barreur juge à l'œil, et la marée ne bouge pas pendant un essai.
    const k = `${Math.round(x)},${Math.round(z)}`;
    if (!this.seen.has(k)) this.seen.set(k, this.look(Math.round(x), Math.round(z), C));
    return this.seen.get(k);
  }

  look(x, z, C) {
    if (this.race.course.shore.depth(x, z) < C.draft + 0.25) return 0;
    const p = this.race.harbour.touch(x, z, C.length / 2 + 5, this.race.course.shore.tide);
    return p ? (p.inside ? 0 : p.d) : Infinity;
  }

  think(s, goal) {
    const C = CLASSES[s.cls];
    const bearing = Math.atan2(goal.x - s.x, s.z - goal.z);
    const knots = Math.max(Math.hypot(s.u, s.v), C.paddle ? 1 : 1.5) * SPEED_SCALE;
    const keep = C.length / 2 + 4; // passage souhaité au large d'un ouvrage (m)
    let best = { cost: Infinity, h: s.heading };
    this.tight = Math.hypot(this.route[1].x - s.x, this.route[1].z - s.z) < 110;
    const list = [];
    if (C.paddle) for (let a = -Math.PI; a < Math.PI; a += 0.2) list.push(bearing + a);
    else {
      for (const side of [-1, 1]) for (let a = 0.8; a <= 2.9; a += 0.15) list.push(s.windDir + side * a);
      if (Math.abs(wrap(bearing - s.windDir)) > 0.8) list.push(bearing);
    }
    let away = this.away(s, C);
    // Un quart de tour de plus à chaque essai, d'un côté puis de l'autre.
    const { tries } = this.still;
    if (tries) away = (away ?? s.heading) + (tries % 2 ? 1 : -1) * Math.ceil(tries / 2) * 0.8;
    for (const h of list) {
      const off = Math.abs(wrap(h - s.windDir));
      const pace = C.paddle ? 1 : off < 1.2 ? 0.8 : off > 2.6 ? 0.85 : 1;
      let { x, z, heading } = s;
      let cost = 0;
      const turn = Math.abs(wrap(h - s.heading));
      // Un virement ou un empannage coûte de la vitesse : on n'en fait pas pour rien.
      const crosses = !C.paddle && Math.sign(wrap(h - s.windDir)) !== Math.sign(wrap(s.heading - s.windDir));
      if (crosses) cost += 9 + (off > 1.6 ? 8 : 0);
      cost += turn * 1.2;
      for (let t = 0; t < LOOK; t += 0.75) {
        heading += clamp(wrap(h - heading), -0.45, 0.45);
        x += Math.sin(heading) * knots * pace * 0.75;
        z -= Math.cos(heading) * knots * pace * 0.75;
        const lack = keep - this.room(x, z, C);
        if (lack > 0) cost += (lack / keep) * (t < 4 ? 30 : 14) + (lack > 2.5 ? 25 : 0);
      }
      cost = away === null ? cost + Math.hypot(goal.x - x, goal.z - z) : 10 * Math.abs(wrap(h - away)) + turn;
      if (cost < best.cost) best = { cost, h };
    }
    const err = wrap(best.h - s.heading);
    const c = this.controls;
    const across = Math.sign(wrap(best.h - s.windDir)) !== Math.sign(wrap(s.heading - s.windDir));
    if (!C.paddle && !c.maneuver && across && Math.abs(s.twa) < 1.4 && Math.abs(wrap(best.h - s.windDir)) < 1.6) c.startManeuver(s);
    const e = err - s.r * 0.5;
    this.key = c.maneuver ? 0 : Math.abs(e) < 0.1 ? 0 : Math.sign(e);
  }
}
