// Bilan d'une balade, inscrit au carnet de bord.
import { el } from './dom.js';
import { OUTINGS, incidents } from '../outings.js';
import { CLASSES } from '../classes.js';
import { formatMinutes } from '../util.js';

export const formatKm = (m) => `${(m / 1000).toFixed(1).replace('.', ',')} km`;

export class Report {
  constructor(root, { onRestart, onContinue, onMenu }) {
    this.root = el(`
      <section class="screen results report" aria-label="Bilan de la balade" aria-hidden="true" inert>
        <div class="panel">
          <h2 data-f="title"></h2>
          <p class="lede" data-f="lede"></p>
          <dl class="stats">
            <div><dt>Temps</dt><dd data-f="time"></dd></div>
            <div><dt>Distance</dt><dd data-f="distance"></dd></div>
            <div><dt>Bateau</dt><dd data-f="boat"></dd></div>
            <div><dt>Incidents</dt><dd data-f="incidents"></dd></div>
          </dl>
          <div class="row">
            <button type="button" class="btn primary" data-a="restart">Recommencer</button>
            <button type="button" class="btn" data-a="continue">Rester en mer</button>
            <button type="button" class="btn" data-a="menu">Retour au menu</button>
          </div>
        </div>
      </section>`);
    root.append(this.root);
    for (const [a, fn] of [['restart', onRestart], ['continue', onContinue], ['menu', onMenu]]) this.root.querySelector(`[data-a=${a}]`).addEventListener('click', fn);
  }

  get open() {
    return this.root.classList.contains('open');
  }

  show({ entry, previous, record }) {
    const set = (k, v) => { this.root.querySelector(`[data-f=${k}]`).textContent = v; };
    const { title } = OUTINGS[entry.outing];
    const boat = CLASSES[entry.boat].name;
    set('title', entry.done ? title : 'Trop tard');
    set('lede', !entry.done ? "La mer s'est retirée avant votre retour. Partez plus tôt vers l'école, ou choisissez un bateau plus rapide."
      : previous === null ? `Première réussite en ${boat}, inscrite au carnet de bord.`
        : record ? `Nouveau record en ${boat}. L'ancien : ${formatMinutes(previous)}.` : `Votre record en ${boat} reste ${formatMinutes(previous)}.`);
    set('time', formatMinutes(entry.time));
    set('distance', formatKm(entry.distance));
    set('boat', boat);
    set('incidents', incidents(entry));
    this.toggle(true);
    this.root.querySelector('[data-a=restart]').focus({ preventScroll: true });
  }

  hide() {
    this.toggle(false);
  }

  toggle(on) {
    this.root.classList.toggle('open', on);
    this.root.inert = !on;
    this.root.setAttribute('aria-hidden', !on);
  }
}
