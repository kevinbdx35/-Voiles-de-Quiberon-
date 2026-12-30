// Parcours, validation des bouées, collisions, pénalités et classement.
// Ce module ne connaît ni Three.js ni le DOM : il est testable dans Node.
import { DEG, clamp } from './util.js';
import { shoreFor } from './places/kerbourgnec.js';
import { RACE_RADIUS, MAX_RACE_TIME } from './config.js';
import { CLASSES } from './classes.js';
import { collideBoats, collideRound, speedKnots } from './physics.js';

const RAY_LENGTH = 70;
/** Échelle des distances de manœuvre d'un parcours : 1 pour les dériveurs, plus pour une série à longue coque. */
const sizeOf = (def) => Math.max(1, CLASSES[def.cls ?? 'optimist'].length / 3.8);
export const MARK_RADIUS = 0.62;

const sub = (a, b) => ({ x: a.x - b.x, z: a.z - b.z });
const add = (a, d, k = 1) => ({ x: a.x + d.x * k, z: a.z + d.z * k });
const norm = (v) => {
  const l = Math.hypot(v.x, v.z) || 1;
  return { x: v.x / l, z: v.z / l };
};
const rightOf = (d) => ({ x: -d.z, z: d.x });
const dot = (a, b) => a.x * b.x + a.z * b.z;
const cross = (a, b) => a.x * b.z - a.z * b.x;
export const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

/** Transforme une définition de config.js en géométrie dans le repère du monde. */
export function buildCourse(def) {
  const up = { x: Math.sin(def.windFrom * DEG), z: -Math.cos(def.windFrom * DEG) };
  const right = rightOf(up);
  const mid = def.mid ?? 85; // recentre la zone de course sur l'origine
  const at = ([r, u]) => ({ x: right.x * r + up.x * (u - mid), z: right.z * r + up.z * (u - mid) });

  const line = (pos, half, dir) => {
    const c = at(pos);
    const across = rightOf(dir);
    return { center: c, a: add(c, across, -half), b: add(c, across, half), dir, half };
  };

  const start = { kind: 'gate', name: 'Ligne de départ', ...line([0, def.start.y], def.start.half, up) };
  const steps = def.steps.map((s) =>
    s.kind === 'gate'
      ? { ...s, ...line(s.at, s.half, s.down ? { x: -up.x, z: -up.z } : up) } // `down` : porte sous le vent, franchie en descendant
      : { ...s, center: at(s.at), p: at(s.at) });
  const f = def.finish;
  const finishDir = f.up ? up : f.side === 'right' ? right : { x: -up.x, z: -up.z };
  steps.push({ kind: 'finish', name: "Ligne d'arrivée", ...line(f.at, f.half, finishDir) });

  // Règle de la ficelle : une bouée est contournée quand on franchit, dans le bon sens de
  // rotation, le rayon d'entrée puis le rayon de sortie issus de la bouée, du bon côté.
  steps.forEach((s, i) => {
    if (s.kind !== 'mark') return;
    const prev = i ? steps[i - 1].center : start.center;
    const next = steps[i + 1].center;
    const side = s.leave === 'port' ? 1 : -1;
    s.sense = -side; // signe du produit vectoriel attendu
    s.incoming = norm(sub(s.p, prev));
    s.outgoing = norm(sub(next, s.p));
    const r1 = rightOf(s.incoming);
    const r2 = rightOf(s.outgoing);
    s.ray1 = { x: r1.x * side, z: r1.z * side };
    s.ray2 = { x: r2.x * side, z: r2.z * side };
  });

  // Obstacles flottants (une bouée utilisée deux fois n'existe qu'une fois sur l'eau).
  const buoys = [];
  const put = (p, color, role, label) => {
    if (!buoys.some((b) => dist(b, p) < 1)) buoys.push({ x: p.x, z: p.z, color, role, label, steps: [] });
    return buoys.find((b) => dist(b, p) < 1);
  };
  start.buoys = [put(start.a, 'yellow', 'start', 'D'), put(start.b, 'red', 'start', 'D')];
  let n = 0;
  for (const s of steps) {
    if (s.kind === 'mark') s.buoys = [put(s.p, s.color, 'mark', String(++n))];
    else if (s.kind === 'gate') s.buoys = [put(s.a, s.color, 'gate', s.labels?.[0] ?? 'P'), put(s.b, s.color, 'gate', s.labels?.[1] ?? 'P')];
    else s.buoys = [put(s.a, 'red', 'finish', 'A'), put(s.b, 'yellow', 'finish', 'A')];
  }

  // Distance restante à partir de chaque étape, pour le classement.
  const after = new Array(steps.length).fill(0);
  for (let i = steps.length - 2; i >= 0; i--) after[i] = after[i + 1] + dist(steps[i].center, steps[i + 1].center);
  const length = after[0] + dist(start.center, steps[0].center);

  const shore = def.place ? shoreFor(def.center) : null;
  return { id: def.id, shore, def, up, right, start, steps, buoys, after, length, size: sizeOf(def) };
}

function crossSegment(p, q, a, b) {
  const r = sub(q, p);
  const s = sub(b, a);
  const den = cross(r, s);
  if (Math.abs(den) < 1e-9) return null;
  const t = cross(sub(a, p), s) / den;
  const u = cross(sub(a, p), r) / den;
  return t >= 0 && t < 1 ? { t, u } : null;
}

/** Le déplacement p->q franchit-il le rayon issu de m ? Renvoie -1 / +1 (sens) ou 0. */
function crossRay(p, q, m, dir) {
  const hit = crossSegment(p, q, m, add(m, dir, RAY_LENGTH));
  if (!hit || hit.u < 0 || hit.u > 1) return 0;
  return Math.sign(cross(dir, sub(q, p)));
}

export function createRacer(state, info) {
  return {
    state, ...info,
    step: 0, phase: 0, started: false,
    missed: false, recover: false, finished: false, dnf: false,
    finishTime: null, penalty: 0, penalties: [],
    remaining: Infinity, position: 0,
    outside: false, aground: false, penaltyCooldown: 0,
    splits: [],
  };
}

/** Écart d'un point au-delà d'un cercle, ou null s'il est dedans. */
export function past(s, x, z, radius) {
  const d = Math.hypot(s.x - x, s.z - z);
  return d > radius ? { by: d - radius, x: (s.x - x) / d, z: (s.z - z) / d } : null;
}

export class Race {
  /** @param emit (type, payload) reçoit les événements de course */
  constructor(course, racers, emit = () => {}) {
    this.course = course;
    this.racers = racers;
    this.emit = emit;
    this.time = 0;
    this.running = false;
    this.contacts = new Map(); // paire en contact -> instant où le contact est oublié
    this.clock = 0;
    this.radius = course.def.radius ?? RACE_RADIUS;
    this.size = course.size ?? 1;
    this.rank();
  }

  start() {
    this.running = true;
    this.time = 0;
    for (const r of this.racers) r.state.held = false;
  }

  get done() {
    return this.racers.every((r) => r.finished || r.dnf);
  }

  /** À appeler après la physique, avec les positions précédentes de chaque bateau. */
  update(dt, previous) {
    this.clock += dt;
    if (this.running) {
      this.time += dt;
      this.racers.forEach((r, i) => {
        r.penaltyCooldown = Math.max(0, r.penaltyCooldown - dt);
        if (!r.finished && !r.dnf) this.track(r, previous[i], dt);
      });
      if (this.time > (this.course.def.maxTime ?? MAX_RACE_TIME)) {
        for (const r of this.racers) if (!r.finished) r.dnf = true;
      }
    }
    this.collide();
    this.bounds(dt);
    this.rank();
  }

  track(r, prev, dt) {
    const s = r.state;
    const now = { x: s.x, z: s.z };
    if (!r.started) {
      const h = crossSegment(prev, now, this.course.start.a, this.course.start.b);
      if (h && h.u >= 0 && h.u <= 1 && dot(sub(now, prev), this.course.start.dir) > 0) r.started = true;
      return;
    }
    const step = this.course.steps[r.step];
    // Une fois revenu assez loin en amont, on peut retenter le passage.
    const along = dot(sub(now, step.center), step.kind === 'mark' ? step.incoming : step.dir);
    if (r.recover && along < -8.5) r.recover = false;
    if (step.kind === 'mark') {
      if (r.phase === 0 && along > 2.5 && dot(sub(now, step.p), step.ray1) < 0) r.recover = true;
      if (r.phase === 0) {
        const c = crossRay(prev, now, step.p, step.ray1);
        if (c === step.sense) {
          r.phase = 1;
          r.missed = false;
          r.recover = false;
        } else {
          const wrong = { x: -step.ray1.x, z: -step.ray1.z };
          if (crossRay(prev, now, step.p, wrong) && dot(sub(now, prev), step.incoming) > 0 && dist(now, step.p) < 45) this.miss(r, step);
        }
      }
      if (r.phase === 1) {
        if (crossRay(prev, now, step.p, step.ray2) === step.sense) this.advance(r, step, dt);
        else if (crossRay(prev, now, step.p, step.ray1) === -step.sense) r.phase = 0; // tour défait
      }
      return;
    }
    const h = crossSegment(prev, now, step.a, step.b);
    if (step.down && r.phase === 1) {
      // Porte sous le vent : après l'avoir franchie, on remonte en contournant l'une de ses deux marques, jamais entre elles.
      if (!h || dot(sub(now, prev), step.dir) >= 0) return;
      if (h.u < 0 || h.u > 1) return this.advance(r, step, dt * (1 - h.t));
      r.phase = 0;
      return this.miss(r, step, true);
    }
    if (!h || dot(sub(now, prev), step.dir) <= 0) return;
    if (h.u >= 0 && h.u <= 1 && step.down) {
      r.phase = 1;
      r.missed = false;
      r.recover = false;
    } else if (h.u >= 0 && h.u <= 1) this.advance(r, step, dt * (1 - h.t));
    else if (h.u > -2.2 && h.u < 3.2) this.miss(r, step);
  }

  /** @param back porte sous le vent remontée entre ses marques */
  miss(r, step, back = false) {
    r.recover = true;
    if (r.missed) return;
    r.missed = true;
    this.emit('missed', { racer: r, step, back });
  }

  advance(r, step, overshoot) {
    r.missed = false;
    r.recover = false;
    r.phase = 0;
    r.splits.push(this.time);
    if (step.kind === 'finish') {
      r.finished = true;
      r.finishTime = this.time - overshoot;
      this.rank();
      this.emit('finish', { racer: r });
      return;
    }
    r.step++;
    this.emit('rounded', { racer: r, step, next: this.course.steps[r.step] });
  }

  penalize(r, seconds, reason) {
    if (r.finished || r.dnf || r.penaltyCooldown > 0 || !this.running) return false;
    r.penalty += seconds;
    r.penalties.push({ seconds, reason, time: this.time });
    r.penaltyCooldown = 5;
    this.emit('penalty', { racer: r, seconds, reason });
    return true;
  }

  /** Règles simplifiées : tribord prioritaire, puis bateau sous le vent, puis bateau rattrapé. */
  atFault(ra, rb) {
    const a = ra.state;
    const b = rb.state;
    if (a.windSide !== b.windSide) return a.windSide === -1 ? ra : rb;
    const rel = { x: b.x - a.x, z: b.z - a.z };
    const fa = { x: Math.sin(a.heading), z: -Math.cos(a.heading) };
    const fb = { x: Math.sin(b.heading), z: -Math.cos(b.heading) };
    if (dot(rel, fa) > 1.3 && dot(rel, fb) > 1.3) return ra; // a est derrière b
    if (dot(rel, fa) < -1.3 && dot(rel, fb) < -1.3) return rb;
    return dot(rel, this.course.up) > 0 ? rb : ra; // le bateau au vent doit s'écarter
  }

  collide() {
    // Un contact qui dure (ou rebondit) ne compte qu'une fois.
    const fresh = (key) => {
      const isNew = !(this.contacts.get(key) > this.clock);
      this.contacts.set(key, this.clock + 1.5);
      return isNew;
    };
    const list = this.racers;
    for (let i = 0; i < list.length; i++) {
      const ra = list[i];
      for (let j = i + 1; j < list.length; j++) {
        const rb = list[j];
        const impact = collideBoats(ra.state, rb.state);
        if (!impact) continue;
        if (!fresh(`${i}-${j}`)) continue;
        this.emit('collision', { a: ra, b: rb, impact });
        if (impact > 0.35) {
          const guilty = this.atFault(ra, rb);
          this.penalize(guilty, impact > 2 ? 5 : 3, 'Collision');
        }
      }
      this.course.buoys.forEach((b, k) => {
        const impact = collideRound(ra.state, b.x, b.z, MARK_RADIUS);
        if (!impact) return;
        if (!fresh(`${i}b${k}`)) return;
        this.emit('buoyHit', { racer: ra, buoy: b, impact });
        this.penalize(ra, 5, 'Bouée touchée');
      });
    }
  }

  /** Hauts-fonds : la dérive touche, le bateau ralentit et glisse vers l'eau profonde. */
  beach(r, dt) {
    const s = r.state;
    const depth = (x, z) => this.course.shore.depth(x, z);
    const water = depth(s.x, s.z);
    r.water = water;
    const { draft: deep, foil } = CLASSES[s.cls];
    const draft = deep - (foil ? foil.rise * s.flight : 0); // en vol, les foils plongent moins
    const shallow = clamp((draft - water) / draft, 0, 1.6);
    if (shallow > 0) {
      const out = norm({ x: depth(s.x + 2, s.z) - depth(s.x - 2, s.z), z: depth(s.x, s.z + 2) - depth(s.x, s.z - 2) });
      const grip = Math.exp(-1.8 * shallow * dt);
      s.u *= grip;
      s.v *= grip;
      s.x += out.x * shallow * 3.2 * dt;
      s.z += out.z * shallow * 3.2 * dt;
      if (!r.aground) this.emit('aground', { racer: r });
      r.aground = true;
    } else if (water > draft + 0.3) r.aground = false;
  }

  /** Sortie du plan d'eau : distance au-delà de la limite et direction du large, ou null à l'intérieur. */
  beyond(s) {
    return past(s, 0, 0, this.radius);
  }

  bounds(dt) {
    for (const r of this.racers) {
      const s = r.state;
      const out = this.beyond(s);
      if (out) {
        // Ralentit franchement et ramène vers la zone.
        s.u *= Math.exp(-0.7 * dt);
        const pull = clamp(out.by * 0.35, 0, 5) * dt;
        s.x -= out.x * pull;
        s.z -= out.z * pull;
      }
      if (out && !r.outside) this.emit('outside', { racer: r });
      r.outside = !!out;
      if (this.course.shore) this.beach(r, dt);
    }
  }

  /** Point que le bateau doit viser maintenant (guidage joueur et base de l'IA). */
  target(r, radius = 3.2) {
    if (!r.started) return this.throughLine(r.state, this.course.start, radius);
    const step = this.course.steps[r.step];
    if (step.kind !== 'mark') return r.phase === 1 ? this.aroundGate(r.state, step, radius) : this.throughLine(r.state, step, radius, r.recover);
    const k = this.size;
    if (r.phase === 0) {
      // Bouée manquée : repartir franchement en amont, du bon côté, pour reprendre de l'élan.
      if (r.recover) return add(add(step.p, step.incoming, -13 * k), step.ray1, 7 * k);
      return add(add(step.p, step.ray1, radius), step.incoming, 1.4 * k);
    }
    // Contournement : viser un point en avance sur le cercle autour de la bouée.
    const rel = norm(sub(r.state, step.p));
    const ccw = step.sense < 0;
    const angleTo = (v) => {
      const a = Math.atan2(cross(rel, v), dot(rel, v)) * (ccw ? -1 : 1);
      return a < -0.4 ? a + Math.PI * 2 : a;
    };
    const left = angleTo(step.ray2);
    if (left < 0.6) return add(add(step.p, step.ray2, radius), step.outgoing, 2.5 * k);
    const adv = Math.min(left, 0.85) * (ccw ? -1 : 1);
    const c = Math.cos(adv);
    const n = Math.sin(adv);
    return { x: step.p.x + (rel.x * c - rel.z * n) * radius * 1.1, z: step.p.z + (rel.x * n + rel.z * c) * radius * 1.1 };
  }

  /** Porte sous le vent franchie : s'écarter vers la marque la plus proche, puis repartir au vent par son extérieur. */
  aroundGate(s, gate, radius) {
    const m = dist(s, gate.a) < dist(s, gate.b) ? gate.a : gate.b;
    const out = norm(sub(m, gate.center));
    const wide = dot(sub(s, m), out);
    const clear = radius * 1.6;
    if (wide < clear * 0.75) return add(add(m, out, clear), gate.dir, radius * 1.2);
    return add(add(m, out, Math.max(wide, clear)), gate.dir, -6 * this.size);
  }

  /** Segment à traverser pour valider l'étape en cours (null pendant un contournement). */
  opening(r) {
    const line = r.started ? this.course.steps[r.step] : this.course.start;
    if (r.recover || r.phase === 1) return null;
    const k = this.size;
    if (line.kind === 'mark') return [add(line.p, line.ray1, 1.9 * k), add(line.p, line.ray1, 10 * k)];
    const across = norm(sub(line.b, line.a));
    return [add(line.a, across, 2.2 * k), add(line.b, across, -2.2 * k)];
  }

  throughLine(s, line, margin, recover = false) {
    const across = norm(sub(line.b, line.a));
    const rel = sub(s, line.center);
    // Ligne dépassée sans être franchie : repasser derrière avant de revenir.
    if (recover || dot(rel, line.dir) > 0) {
      const w = clamp(dot(rel, across), -(line.half - margin), line.half - margin);
      return add(add(line.center, across, w * 0.5), line.dir, -12);
    }
    const w = clamp(dot(sub(s, line.center), across), -(line.half - margin), line.half - margin);
    return add(add(line.center, across, w), line.dir, 2);
  }

  rank() {
    for (const r of this.racers) {
      if (r.finished || r.dnf) continue;
      const step = this.course.steps[r.step];
      let d = r.started ? 0 : dist(r.state, this.course.start.center) + this.course.length - this.course.after[0];
      if (r.started) {
        d = step.kind === 'mark'
          ? dist(r.state, step.p) + (r.phase === 0 ? 6 : 0)
          : Math.max(0, -dot(sub(r.state, step.center), step.dir));
      }
      r.remaining = d + this.course.after[r.step];
    }
    const total = (r) => r.finishTime + r.penalty;
    const order = [...this.racers].sort((a, b) => {
      if (a.finished && b.finished) return total(a) - total(b);
      if (a.finished !== b.finished) return a.finished ? -1 : 1;
      if (a.dnf !== b.dnf) return a.dnf ? 1 : -1;
      return a.remaining - b.remaining;
    });
    order.forEach((r, i) => { r.position = i + 1; });
    this.order = order;
  }

  progress(r) {
    if (r.finished) return 1;
    return clamp(1 - r.remaining / this.course.length, 0, 1);
  }

  results() {
    const total = (r) => (r.finished ? r.finishTime + r.penalty : null);
    const first = this.order[0]?.finished ? total(this.order[0]) : null;
    return this.order.map((r) => ({
      racer: r, position: r.position, time: r.finishTime, penalty: r.penalty,
      total: total(r), gap: r.finished && first != null ? total(r) - first : null,
      dnf: r.dnf, finished: r.finished,
    }));
  }
}

/** Positions de départ décalées, juste sous la ligne, tribord amure au près. */
export function startGrid(course, count, rng) {
  const k = course.size ?? 1; // les longues coques s'espacent davantage
  const gap = Math.min(6 * k, (course.start.half * 2 - 8) / Math.max(1, count - 1));
  return Array.from({ length: count }, (_, i) => {
    const across = (i - (count - 1) / 2) * gap + 4;
    const back = (6 + (i % 2) * 2.4 + rng() * 1.2) * k;
    const c = add(add(course.start.center, course.right, across), course.up, -back);
    return { x: c.x, z: c.z, heading: course.def.windFrom * DEG - 0.85 };
  });
}

export { speedKnots };
