// Balades à objectifs : étapes, marée accélérée et ligne de carnet. Sans Three.js ni DOM.
import { CLASSES } from './classes.js';
import { clamp, formatMinutes, wrap } from './util.js';

export const OUTING_COURSE = 'kerbourgnec'; // toutes les balades partent devant l'école

// [est, sud] depuis l'école : sert aux étapes comme aux aperçus du menu.
const START = [262, -34];
const OURS = [411, -388];
const KERRET = [79, -1131];
const NOIRES = [1302, 1126];
const CAPE = [850, 330]; // au large de la pointe, entre Pierres Noires et l'école
const BUOY_F = [572, -12];
const SCHOOL = [120, 0];
const ORANGE = [112, -851]; // au large du bout du môle de Port d'Orange
const ROCKS = [320, -430]; // au large des roches qui bordent la côte entre le port et l'école
// Route validée sur le relevé, de Pierres Noires à l'avant-port : elle passe à l'est des roches et de SE Olibarte.
const NORTH = [1302, 1056]; // au nord de Pierres Noires
const OFFING = [1950, 1650];
const EAST = [2200, 2200];
const TURN = [2140, 2540];
const APPROACH = [2092, 2640]; // devant la passe de Port-Haliguen
const PASS = [2074, 2723]; // entre les deux feux
const OUTER_HARBOUR = [2046, 2778]; // avant-port, à une cinquantaine de mètres des premiers pontons
const ROCK = { x: 417, z: -374 }; // tête de roche de l'Ours de Kerbourgnec
const ROCK_TOP = -0.38; // m, par rapport à la mi-marée
const SCHOOL_REACH = 35;
const EBB_MARGIN = 1.2; // eau perdue depuis la mi-marée quand l'arrivée n'a plus de fond (m)

export const OUTINGS = {
  orange: {
    id: 'orange',
    title: "Port d'Orange",
    summary: "Passez au large des roches, allez jusqu'au bout du môle, puis rentrez à l'école. Environ 1,8\u00a0km.",
    brief: "jusqu'au môle, puis retour",
    route: [START, ROCKS, ORANGE, ROCKS, SCHOOL],
  },
  beacons: {
    id: 'beacons',
    title: 'Tour des balises',
    summary: "L'Ours de Kerbourgnec, l'Ours de Kerret et Pierres Noires, puis retour à l'école. Environ 5,5 km.",
    brief: 'trois balises, puis retour',
    route: [START, OURS, KERRET, NOIRES, CAPE, SCHOOL],
  },
  ebb: {
    id: 'ebb',
    title: 'Avant la basse mer',
    summary: "La mer descend. Virez la bouée F et rentrez tant qu'il reste de l'eau devant l'école.",
    brief: 'virez la bouée F, vite de retour',
    route: [START, BUOY_F, SCHOOL],
  },
  reef: {
    id: 'reef',
    title: "L'Ours à découvert",
    summary: "Attendez que la roche sorte de l'eau, faites-en le tour sans la toucher, puis rentrez.",
    brief: 'la roche sort quand la mer descend',
    route: [START, OURS, SCHOOL],
  },
  haliguen: {
    id: 'haliguen',
    title: 'De port en port',
    summary: "Un aller simple : le môle de Port d'Orange, le large de la pointe, Pierres Noires, puis l'avant-port de Port-Haliguen. Environ 5,2\u00a0km, de 15 à 45\u00a0min selon le bateau.",
    brief: "Port d'Orange, puis Port-Haliguen",
    far: true, // ouvre le second plan d'eau
    route: [START, ROCKS, ORANGE, ROCKS, CAPE, NORTH, OFFING, EAST, TURN, APPROACH, PASS, OUTER_HARBOUR],
  },
};

// Temps pour virer la bouée F et rentrer, par 12 nœuds de vent (s).
const EBB_TIME = { paddle: 640, kayak: 490, optimist: 480, fusion: 400, topaz: 440, j80: 360, birdyfish: 300 };

/** Marée d'une balade : une descente de six heures jouée en quelques minutes, puis l'étale. */
class FastTide {
  constructor(race, high, low, duration) {
    Object.assign(this, { race, high, low, duration });
  }

  level(t) {
    const k = clamp(t / this.duration, 0, 1);
    return (this.high + this.low) / 2 + ((this.high - this.low) / 2) * Math.cos(Math.PI * k);
  }

  at() {
    return this.level(this.race.time);
  }

  /** Durée écoulée quand la mer atteint `level` en descendant. */
  when(level) {
    const c = (level - (this.high + this.low) / 2) / ((this.high - this.low) / 2);
    return (Math.acos(clamp(c, -1, 1)) / Math.PI) * this.duration;
  }

  label() {
    const left = this.duration - this.race.time;
    return left > 0 ? `Descend, basse mer dans ${formatMinutes(left)}` : 'Basse mer, étale';
  }
}

export class Outing {
  /** @param emit (type, payload) : 'outingStep', 'outingDone' ou 'outingFailed' */
  constructor(id, race, { knots = 12, emit = () => {} } = {}) {
    Object.assign(this, { id, race, emit });
    Object.assign(this, { index: 0, done: false, failed: false, capsizes: 0, touches: 0, turned: 0, tide: null });
    const { shore, def } = race.course;
    const { cls } = race.racers[0].state;
    this.draft = CLASSES[cls].draft;
    this.brief = OUTINGS[id].brief;
    this.far = !!OUTINGS[id].far;
    const [cx, cz] = def.center;
    this.rock = { x: ROCK.x - cx, z: ROCK.z - cz };
    race.homeDepth = this.draft + 0.5;
    if (id === 'ebb') {
      this.tide = new FastTide(race, 1.4, -2.4, 1);
      this.setWind(knots);
      // L'arrivée est un point fixe, que la mer finit par quitter : son fond se compte depuis la mi-marée,
      // quelle que soit la marée du moment (`depth` la contient, on l'annule).
      race.homeFixed = shore.offshore(30 - cx, -cz, this.draft + EBB_MARGIN + shore.tide);
    }
    if (id === 'reef') this.tide = new FastTide(race, 0.3, -2, 300);
    // Aller simple : l'arrivée n'est plus l'école, et la marée ne la déplace pas.
    if (id === 'haliguen') race.home = { name: 'Port-Haliguen', ...this.at(OUTER_HARBOUR), fixed: true };
    this.steps = this.build();
  }

  /** Un point [est, sud] depuis l'école, dans le repère de la course. */
  at([x, z]) {
    const { origin } = this.race.course.shore;
    return { x: x + origin.x, z: z + origin.z };
  }

  /** Plus de temps par petit temps, et par vent fort où l'on dessale. */
  setWind(knots) {
    if (this.id !== 'ebb') return;
    const { cls } = this.race.racers[0].state;
    // À la pagaie, c'est le vent fort qui ralentit, pas le petit temps.
    const pace = CLASSES[cls].paddle ? clamp(1 + (knots - 12) * 0.08, 0.8, 1.9) : knots > 14 ? 1.3 : clamp(12 / Math.max(knots, 1), 1, 2.2);
    this.limit = EBB_TIME[cls.replace('1', '')] * pace;
    this.tide.duration = 1;
    this.tide.duration = this.limit / this.tide.when(-EBB_MARGIN);
  }

  build() {
    const school = { name: 'École de voile', hint: 'Rentrez au bord de la plage', spot: () => this.race.home, check: (s) => this.near(s, this.race.home, SCHOOL_REACH) };
    if (this.id === 'beacons') {
      const [cx, cz] = this.race.course.def.center;
      const cape = { x: CAPE[0] - cx, z: CAPE[1] - cz };
      return [
        this.mark('Ours de Kerbourgnec', 'Passez à moins de 70 m, sans toucher'),
        this.mark('Ours de Kerret', 'Passez à moins de 70 m, sans toucher'),
        this.mark('Pierres Noires', 'Passez au nord de la bouée', 'north'),
        { name: 'Large de la pointe', hint: 'Des roches débordent : passez au large', spot: () => cape, check: (s) => this.near(s, cape, 90) || s.z < cape.z - 60 },
        school,
      ];
    }
    if (this.id === 'orange') {
      const { origin } = this.race.course.shore;
      const rocks = { x: ROCKS[0] + origin.x, z: ROCKS[1] + origin.z };
      const head = { x: ORANGE[0] + origin.x, z: ORANGE[1] + origin.z };
      const offing = (beyond) => ({ name: 'Large des roches', hint: 'Des roches bordent la côte : passez au large', spot: () => rocks, check: (s) => this.near(s, rocks, 70) || beyond(s) });
      return [
        offing((s) => s.z < rocks.z - 60),
        { name: "Port d'Orange", hint: 'Passez à moins de 50 m du bout du môle', say: "Port d'Orange, vous y êtes. Demi-tour, en passant au large des roches", spot: () => head, check: (s) => this.near(s, head, this.reach(head, 50)) },
        offing((s) => s.z > rocks.z + 60),
        school,
      ];
    }
    if (this.id === 'haliguen') return this.passage();
    if (this.id === 'ebb') return [this.mark('F', 'Passez à moins de 30 m, puis demi-tour', null, 30), school];
    const spot = () => this.rock;
    return [
      { name: 'Ours de Kerbourgnec', hint: 'Approchez à moins de 120 m', say: 'Vous y êtes. Attendez que la mer descende', spot, check: (s) => this.near(s, this.rock, 120) },
      {
        name: 'Ours de Kerbourgnec', say: "La roche est sortie de l'eau. Faites-en le tour", spot,
        hint: () => (this.dry >= 0 ? `La roche dépasse de ${Math.round(this.dry * 10) * 10} cm` : 'La roche est encore couverte'),
        check: (s) => this.dry >= 0.8 && this.near(s, this.rock, 120),
      },
      {
        name: 'Tour de la roche', say: "Tour bouclé. Rentrez à l'école", spot,
        hint: () => `Restez à moins de 120 m : ${Math.min(99, Math.round((Math.abs(this.turned) / 6.1) * 100))} %`,
        check: (s) => this.circle(s),
      },
      school,
    ];
  }

  /** « De port en port » : un point de passage manqué de peu ne bloque pas la suite, sauf le môle et l'arrivée. */
  passage() {
    const [rocks, head, cape, east, approach] = [ROCKS, ORANGE, CAPE, EAST, APPROACH].map((p) => this.at(p));
    const { home } = this.race;
    const via = (name, hint, p, r, beyond) => ({ name, hint, spot: () => p, check: (s) => this.near(s, p, r) || beyond(s) });
    const offing = (beyond) => via('Large des roches', 'Des roches bordent la côte : passez au large', rocks, 70, beyond);
    return [
      offing((s) => s.z < rocks.z - 60),
      { name: "Port d'Orange", hint: 'Passez à moins de 50 m du bout du môle', say: "Port d'Orange, c'est fait. Cap au sud, en passant au large des roches", spot: () => head, check: (s) => this.near(s, head, this.reach(head, 50, 700)) },
      offing((s) => s.z > rocks.z + 60),
      via('Large de la pointe', 'Des roches débordent : passez au large', cape, 90, (s) => s.z > cape.z + 60),
      this.mark('Pierres Noires', 'Passez au nord de la bouée', 'north', 110), // plus large qu'au « Tour des balises » : au près par vent fort, les bords passent loin
      via('Large de Port-Haliguen', 'Des roches bordent la côte : gardez le large', east, 150, (s) => s.z > east.z + 100),
      via('Entrée du port', 'Feu rouge à gauche, feu vert à droite', approach, 45, (s) => this.near(s, home, 110)),
      { name: 'Avant-port', hint: 'Entrez entre les deux feux, sans toucher les digues', spot: () => home, check: (s) => this.near(s, home, 22) },
    ];
  }

  mark(name, hint, side = null, radius = 70) {
    const m = this.race.course.shore.marks.find((x) => x.name === name);
    const label = name === 'F' ? 'Bouée F' : name;
    return { name: label, hint, spot: () => m, check: (s) => this.near(s, m, this.reach(m, radius)) && !(side === 'north' && s.z > m.z) };
  }

  near(s, p, r) {
    return Math.hypot(p.x - s.x, p.z - s.z) < r;
  }

  /** Distance de passage : élargie quand la mer est trop basse pour ce bateau près de la balise. */
  reach(m, radius, most = 260) {
    const { shore } = this.race.course;
    for (let r = radius - 25; r < most; r += 15) {
      let wet = 0;
      for (let a = 0; a < 12; a++) if (shore.depth(m.x + Math.sin(a * 0.5236) * r, m.z - Math.cos(a * 0.5236) * r) > this.draft + 0.4) wet++;
      if (wet >= 5) return r + 25;
    }
    return most + 25;
  }

  /** Hauteur de roche hors de l'eau (m), négative si elle est couverte. */
  get dry() {
    return ROCK_TOP - this.race.course.shore.tide;
  }

  circle(s) {
    const a = Math.atan2(s.x - this.rock.x, s.z - this.rock.z);
    if (this.near(s, this.rock, 125)) {
      if (this.angle != null) this.turned += wrap(a - this.angle);
      this.angle = a;
    } else this.angle = null;
    return Math.abs(this.turned) > 6.1;
  }

  get over() {
    return this.done || this.failed;
  }

  get step() {
    return this.steps[Math.min(this.index, this.steps.length - 1)];
  }

  get goal() {
    const { name, spot } = this.step;
    const p = this.over ? this.race.home : spot();
    return { name: this.over ? this.race.home.name : name, x: p.x, z: p.z };
  }

  get hint() {
    const { hint } = this.step;
    return typeof hint === 'function' ? hint() : hint;
  }

  /** Temps avant que l'arrivée manque d'eau (s), ou null. */
  get left() {
    return this.limit && !this.over ? Math.max(0, this.limit - this.race.time) : null;
  }

  update() {
    if (this.over || !this.race.running) return;
    const s = this.race.racers[0].state;
    if (this.left === 0) {
      this.failed = true;
      this.emit('outingFailed', { outing: this });
      return;
    }
    if (s.capsized || !this.step.check(s)) return;
    const passed = this.step;
    this.index++;
    this.done = this.index === this.steps.length;
    this.emit(this.done ? 'outingDone' : 'outingStep', { outing: this, passed, next: this.step });
  }

  /** Ligne du carnet de bord. */
  entry(wind) {
    const { race } = this;
    const { cls } = race.racers[0].state;
    return {
      outing: this.id, done: this.done, time: Math.round(race.time), distance: Math.round(race.distance),
      capsizes: this.capsizes, touches: this.touches, boat: cls, wind: Math.round(wind), date: Date.now(),
    };
  }
}

export const incidents = ({ capsizes, touches }) => {
  const plural = (n, word) => `${n} ${word}${n > 1 ? 's' : ''}`;
  return [capsizes && plural(capsizes, 'dessalage'), touches && plural(touches, 'contact')].filter(Boolean).join(', ') || 'Sans incident';
};
