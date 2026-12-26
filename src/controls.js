// Clavier, souris et tactile, ramenés à un même état d'intentions.
import { clamp, wrap, approach } from './util.js';
import { steerTo } from './ai/navigation.js';
import { CLASSES } from './classes.js';
import { CRUISE } from './physics.js';

const KEYS = {
  z: 'power', w: 'power', arrowup: 'power',
  s: 'ease', arrowdown: 'ease',
  q: 'port', a: 'port', arrowleft: 'port',
  d: 'starboard', arrowright: 'starboard',
};
const ACTIONS = { e: 'trim', ' ': 'tack', c: 'camera', m: 'chart', g: 'spi', l: 'lamp', r: 'reset', escape: 'pause' };

/** Course du pouce, en pixels, entre le repos et toute la barre. */
const HELM_TRAVEL = 64;

/**
 * Glissement du pouce -> position du curseur, de -1 (bâbord) à 1 (tribord).
 * `room` : place restante jusqu'au bord gauche de l'écran, pour que toute la barre reste accessible.
 */
export function helmDrag(dx, room = HELM_TRAVEL) {
  return clamp(dx / (dx < 0 ? clamp(room, 16, HELM_TRAVEL) : HELM_TRAVEL), -1, 1);
}

/** Position du curseur -> ordre de barre : doux au début, toute la barre au bout. */
export function helmCurve(p) {
  const a = Math.abs(p);
  return a < 0.04 ? 0 : Math.sign(p) * a ** 1.6;
}

export class Controls {
  constructor(canvas, onAction) {
    this.held = new Map(); // code physique -> intention
    this.touch = new Set();
    this.helm = null; // barre progressive : ordre de -1 à 1, ou null si personne ne la tient
    this.onAction = onAction;
    this.enabled = false;
    this.steer = 0;
    this.maneuver = null;
    this.auto = true;

    window.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const key = e.key.toLowerCase();
      if (key === 'escape') return void (!e.repeat && onAction('pause'));
      if (!this.enabled) return;
      if (KEYS[key]) {
        this.held.set(e.code, KEYS[key]);
        e.preventDefault();
      } else if (ACTIONS[key]) {
        e.preventDefault();
        if (!e.repeat) onAction(ACTIONS[key]);
      }
    });
    window.addEventListener('keyup', (e) => this.held.delete(e.code));
    window.addEventListener('blur', () => this.release());

    let pointer = null;
    canvas.addEventListener('pointerdown', (e) => {
      if (pointer) return;
      pointer = { id: e.pointerId, x: e.clientX, y: e.clientY };
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (pointer?.id !== e.pointerId) return;
      this.onDrag?.(e.clientX - pointer.x, e.clientY - pointer.y);
      pointer.x = e.clientX;
      pointer.y = e.clientY;
    });
    const end = (e) => { if (pointer?.id === e.pointerId) pointer = null; };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); this.onWheel?.(e.deltaY); }, { passive: false });
  }

  /** Branche les boutons tactiles portant data-hold ou data-act. */
  bindTouch(root) {
    root.querySelectorAll('[data-hold]').forEach((b) => {
      const name = b.dataset.hold;
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        b.setPointerCapture(e.pointerId);
        this.touch.add(name);
        b.classList.add('on');
      });
      const up = () => { this.touch.delete(name); b.classList.remove('on'); };
      for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(t, up);
      b.addEventListener('contextmenu', (e) => e.preventDefault());
    });
    this.bindHelm(root.querySelector('.helm'));
    root.querySelectorAll('[data-act]:not(.hud-buttons *)').forEach((b) => b.addEventListener('click', () => this.enabled && this.onAction(b.dataset.act)));
  }

  /** Barre progressive : on pose le pouce n'importe où sur la piste, puis on glisse. */
  bindHelm(track) {
    if (!track) return;
    let grip = null;
    const show = (p) => {
      track.style.setProperty('--p', p.toFixed(3));
      track.setAttribute('aria-valuenow', Math.round(p * 100));
    };
    track.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (grip) return;
      grip = { id: e.pointerId, x: e.clientX };
      track.setPointerCapture(e.pointerId);
      track.classList.add('on');
      this.helm = 0;
    });
    track.addEventListener('pointermove', (e) => {
      if (grip?.id !== e.pointerId) return;
      const p = helmDrag(e.clientX - grip.x, grip.x - 5);
      this.helm = helmCurve(p);
      show(p);
    });
    this.dropHelm = () => {
      grip = null;
      this.helm = null;
      track.classList.remove('on');
      show(0);
    };
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) track.addEventListener(t, (e) => grip?.id === e.pointerId && this.dropHelm());
    track.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  /** Ordre de barre demandé, tous moyens confondus. */
  get wantedHelm() {
    return (this.is('starboard') ? 1 : 0) - (this.is('port') ? 1 : 0) || this.helm || 0;
  }

  release() {
    this.held.clear();
    this.touch.clear();
    this.dropHelm?.();
  }

  is(name) {
    if (this.touch.has(name)) return true;
    for (const v of this.held.values()) if (v === name) return true;
    return false;
  }

  /** Lance un virement assisté au près, ou un empannage assisté aux allures portantes. */
  startManeuver(s) {
    if (s.capsized || this.maneuver) return null;
    if (CLASSES[s.cls].paddle) {
      // Demi-tour sur place, du côté où l'on tourne déjà.
      this.maneuver = { type: 'about', target: wrap(s.heading + Math.PI), way: Math.sign(s.r) || 1, time: 0, settle: 0 };
      return 'about';
    }
    const twa = Math.abs(s.twa);
    const upwind = twa < Math.PI * 0.55;
    const side = -s.windSide;
    this.maneuver = { type: upwind ? 'tack' : 'gybe', angle: upwind ? 0.8 : Math.max(2.15, Math.min(twa, 2.6)), side, time: 0, settle: 0 };
    return this.maneuver.type;
  }

  /** Traduit les intentions en ordres de barre et d'écoute. */
  apply(s, dt) {
    const want = this.wantedHelm;
    // Un pouce simplement posé sur la barre n'interrompt pas un virement assisté.
    if (Math.abs(want) > 0.1) this.maneuver = null;

    if (this.maneuver) {
      const m = this.maneuver;
      m.time += dt;
      const about = m.type === 'about';
      const target = about ? m.target : wrap(s.windDir - m.side * m.angle);
      const err = wrap(target - s.heading);
      // Imposer le sens de rotation : par l'avant pour virer, par l'arrière pour empanner.
      const through = about ? m.way : m.type === 'tack' ? -m.side : m.side;
      s.rudderInput = Math.abs(err) > 0.5 && (about || s.windSide !== m.side) ? through : steerTo(s, target, 2.6);
      m.settle = Math.abs(err) < 0.09 ? m.settle + dt : 0;
      if (m.settle > 0.35 || m.time > (about ? 14 : 9)) this.maneuver = null;
      this.steer = 0;
    } else {
      this.steer = approach(this.steer, want, (want ? 6 : 9) * dt);
      s.rudderInput = this.steer;
    }

    const power = this.is('power');
    const ease = this.is('ease');
    if (CLASSES[s.cls].paddle) {
      // Assisté : on pagaie tranquillement sans rien toucher. Manuel : seulement quand on le demande.
      const about = this.maneuver?.type === 'about';
      s.paceWant = ease ? -0.5 : power ? 1 : about ? 0.15 : this.auto ? CRUISE : 0;
      s.brace = approach(s.brace, ease ? 1 : 0, 2.5 * dt);
      s.power = this.basePower;
      return;
    }
    s.hikeBoost = power ? 1 : 0;
    s.spiEase = approach(s.spiEase, ease ? 1 : 0, 2.5 * dt);
    if (this.auto) {
      // Réglage assisté : correct sans intervention, optimal quand on borde activement.
      // Empannage assisté : l'écoute est reprise pour que la bôme passe en douceur.
      // Empannage à la barre : l'aide n'en reprend qu'une partie, et rien si on choque.
      const swinging = Math.abs(s.twa) > 2.3 && s.rudderInput * s.windSide < 0;
      // Catamaran : on choque un peu quand la coque monte trop ou que les étraves plongent, sauf si on borde.
      // Quillard : on choque quand il se couche. Foils : on navigue à plat.
      const C = CLASSES[s.cls];
      const relief = C.foil && !power ? clamp((Math.abs(s.heel) - 0.2 + 0.1 * s.flight) * 1.8, 0, 0.7) : C.keel && !power ? clamp((Math.abs(s.heel) - 0.4) * 1.8, 0, 0.7) : C.cat && !power ? clamp((Math.abs(s.heel) - 0.2) * 1.7, 0, 0.6) + clamp((s.dive - 0.3) * 1.2, 0, 0.8) : 0;
      const goal = ease ? 1.48 : this.maneuver?.type === 'gybe' ? Math.min(s.optimal, 0.45) : swinging ? Math.min(s.optimal, 0.85) : s.optimal + (power ? 0 : 0.055) + relief;
      s.sheetTarget += (goal - s.sheetTarget) * (1 - Math.exp(-(power ? 6 : 3) * dt));
      s.power = this.basePower * (power ? 1.04 : 0.98);
    } else {
      if (power) s.sheetTarget -= 0.55 * dt;
      if (ease) s.sheetTarget += 0.7 * dt;
      s.sheetTarget = clamp(s.sheetTarget, 0.1, 1.48);
      s.power = this.basePower * 1.05;
    }
    // Choquer en grand sert aussi de frein : l'équipier traîne la main et la pale.
    if (ease && this.auto) s.u *= Math.exp(-0.32 * dt);
  }

  basePower = 1;
}
