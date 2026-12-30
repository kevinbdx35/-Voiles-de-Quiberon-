// Pilote automatique d'un concurrent : perçoit, décide, puis agit sur la barre et
// l'écoute. Il utilise exactement la même physique que le joueur.
import { clamp, wrap } from '../util.js';
import { startRighting } from '../physics.js';
import { CLASSES } from '../classes.js';
import { avoid, headingTowards, reaches, steerTo } from './navigation.js';
import { shouldTack } from './strategy.js';

export class Opponent {
  constructor(racer, profile, race, rng) {
    this.racer = racer;
    // Longue coque : on contourne plus large, et on se croise de bien plus loin (réglé sur six J/80 : 2 contacts par course).
    // Fusion, 3,6 m : mêmes contournements que l'Optimist, croisements deux fois plus larges (2 contacts par course aussi).
    const k = race.size ?? 1;
    const wide = k > 1 ? k * 2.2 : CLASSES[racer.state.cls].length > 3 ? 2 : 1;
    this.p = wide === 1 ? profile : { ...profile, berth: profile.berth * wide, rounding: profile.rounding * k, corridor: profile.corridor * k, keep: k };
    this.race = race;
    this.rng = rng;
    this.nav = { tack: 1, direct: false, downSide: 0 };
    this.sinceTack = 0;
    this.sinceThink = rng() * profile.think;
    this.shadowTime = 0;
    this.desired = racer.state.heading;
    this.clock = rng() * 100;
    this.delay = profile.startDelay * (0.7 + rng() * 0.6);
    this.corridor = this.p.corridor * (0.75 + rng() * 0.5);
    this.stuck = { best: Infinity, time: 0 };
    this.trimBias = 0;
  }

  update(dt) {
    const s = this.racer.state;
    this.clock += dt;
    if (s.capsized) {
      if (s.capsizeTime > 2.5) startRighting(s);
      return;
    }
    if (!this.race.running || this.delay > 0) {
      if (this.race.running) this.delay -= dt;
      s.sheetTarget = 1.2; // voile choquée, bateau en attente
      s.rudderInput = steerTo(s, wrap(s.windDir - 0.85), 1.5);
      return;
    }
    if (this.racer.finished) return this.cruise();

    this.sinceTack += dt;
    this.sinceThink += dt;
    this.shadowTime = s.shadow > 0.08 ? this.shadowTime + dt : Math.max(0, this.shadowTime - dt * 2);
    if (this.sinceThink >= this.p.think) {
      this.sinceThink = 0;
      this.think();
    }
    this.watchStuck(dt);

    // Spi : envoyé une fois bien abattu, affalé avant de remonter au vent.
    const { spi } = CLASSES[s.cls];
    if (spi && !spi.code) s.spiWant = Math.abs(s.twa) > (s.spiWant ? 1.6 : 2.05) && Math.abs(s.heel) < 0.6;

    const wobble = Math.sin(this.clock * 0.9) * Math.sin(this.clock * 0.37 + 1) * this.p.wobble;
    s.rudderInput = steerTo(s, this.desired + wobble, this.p.helm);
    this.trim(dt);
    // Empannage soigné : barre douce et écoute reprise avant que la bôme passe.
    const stern = Math.PI - Math.abs(s.twa);
    if (stern < 1 && s.rudderInput * s.windSide < 0) {
      s.rudderInput = clamp(s.rudderInput, -0.45, 0.45);
      if (stern < 0.6) s.sheetTarget = Math.min(s.sheetTarget, 0.45);
    }
  }

  think() {
    const s = this.racer.state;
    const race = this.race;
    const step = race.course.steps[this.racer.step];
    const marking = this.racer.started && step.kind === 'mark';
    const target = race.target(this.racer, this.p.rounding);
    const tackBefore = this.nav.tack;
    let heading = headingTowards(s, target, this.nav, this.p);

    // Au louvoyage : si une amure passe déjà dans l'ouverture, la prendre et s'y tenir.
    const opening = this.nav.direct ? null : race.opening(this.racer);
    const track = (tack) => s.windDir - tack * (this.p.closeAngle + 0.08);
    const laying = opening && reaches(s, track(this.nav.tack), opening) !== null;
    if (opening && !laying && this.sinceTack > 4 && reaches(s, track(-this.nav.tack), opening, 3) !== null) {
      this.nav.tack *= -1;
      heading = wrap(s.windDir - this.nav.tack * this.p.closeAngle);
    } else if (!this.nav.direct && !laying) {
      const range = Math.hypot(target.x - s.x, target.z - s.z);
      // Écart latéral par rapport à l'axe du vent passant par la cible.
      const lateral = -Math.sin(this.nav.rel) * range;
      const context = {
        tack: this.nav.tack,
        lateral,
        sinceTack: this.sinceTack,
        shift: wrap(s.windDir - race.course.def.windFrom * (Math.PI / 180)),
        shadowTime: this.shadowTime,
        corridor: Math.max(3, Math.min(this.corridor, range * 0.55)),
      };
      if (shouldTack(context, this.p)) {
        this.nav.tack *= -1;
        this.corridor = this.p.corridor * (0.7 + this.rng() * 0.6);
        heading = wrap(s.windDir - this.nav.tack * this.p.closeAngle);
      }
    }
    if (this.nav.tack !== tackBefore) {
      this.sinceTack = 0;
      this.shadowTime = 0;
    }
    const others = race.racers.map((r) => r.state);
    this.desired = avoid(s, heading, others, race.course.buoys, this.p, marking ? step.buoys[0] : null);
    this.trimBias = (this.rng() * 2 - 1) * this.p.trimError;
  }

  trim(dt) {
    const s = this.racer.state;
    let sheet = s.optimal + this.trimBias;
    // Survente : choquer pour garder le bateau à plat.
    const over = Math.abs(s.heel) - 0.3;
    if (over > 0) sheet += over * 1.8;
    s.sheetTarget += (clamp(sheet, 0.1, 1.48) - s.sheetTarget) * (1 - Math.exp(-3 * dt));
  }

  /** Filet de sécurité : si aucun progrès depuis longtemps, changer d'amure puis se dégager. */
  watchStuck(dt) {
    const r = this.racer;
    if (r.remaining < this.stuck.best - 1.5) {
      this.stuck.best = r.remaining;
      this.stuck.time = 0;
      return;
    }
    this.stuck.time += dt;
    if (this.stuck.time > 34) {
      this.stuck.time = 14;
      this.stuck.best = r.remaining;
      this.nav.tack *= -1;
      this.nav.direct = false;
      this.sinceTack = 0;
    }
  }

  /** Après l'arrivée : dégager la ligne sur une allure tranquille. */
  cruise() {
    const s = this.racer.state;
    const d = Math.hypot(s.x, s.z);
    let h = s.windDir - s.windSide * 1.9;
    if (d > 190) h = Math.atan2(-s.x, s.z);
    const others = this.race.racers.map((r) => r.state);
    s.rudderInput = steerTo(s, avoid(s, h, others, this.race.course.buoys, this.p, null), 1.8);
    s.sheetTarget = Math.min(1.4, s.optimal + 0.25);
  }
}
