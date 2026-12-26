import { el, escapeHtml } from './dom.js';
import { formatTime } from '../util.js';

export class Results {
  constructor(root, { onRestart, onMenu }) {
    this.root = el(`
      <section class="screen results" aria-label="Résultats">
        <div class="panel wide">
          <h2 data-f="title"></h2>
          <p class="lede" data-f="lede"></p>
          <table>
            <thead><tr><th>Pos.</th><th>Navigateur</th><th>Temps</th><th>Pénalités</th><th>Total</th><th>Écart</th></tr></thead>
            <tbody></tbody>
          </table>
          <div class="row">
            <button type="button" class="btn primary" data-a="restart">Recommencer</button>
            <button type="button" class="btn" data-a="menu">Retour au menu</button>
          </div>
        </div>
      </section>`);
    root.append(this.root);
    this.body = this.root.querySelector('tbody');
    this.root.querySelector('[data-a=restart]').addEventListener('click', onRestart);
    this.root.querySelector('[data-a=menu]').addEventListener('click', onMenu);
  }

  show({ race, player, mode, record, previous }) {
    this.key = '';
    this.context = { race, player, mode, record, previous };
    this.update();
    this.root.classList.add('open');
    this.root.querySelector('[data-a=restart]').focus({ preventScroll: true });
  }

  hide() {
    this.root.classList.remove('open');
  }

  update() {
    const { race, player, mode, record, previous } = this.context;
    const rows = race.results();
    const waiting = rows.some((r) => !r.finished && !r.dnf);
    const key = rows.map((r) => `${r.racer.name}${r.total}${r.dnf}`).join();
    if (key === this.key) return;
    this.key = key;
    const total = player.finishTime + player.penalty;
    const ordinal = player.position === 1 ? '1re' : `${player.position}e`;
    const title = mode === 'race'
      ? (player.position === 1 ? 'Victoire !' : `${ordinal} place`)
      : mode === 'trial' ? (record ? 'Nouveau record !' : 'Contre-la-montre terminé') : 'Entraînement terminé';
    this.root.querySelector('[data-f=title]').textContent = title;
    let lede = `Votre temps : ${formatTime(total)}`;
    if (player.penalty) lede += `, dont ${player.penalty} s de pénalités`;
    lede += '.';
    if (previous) lede += record ? ` Ancien record : ${formatTime(previous)}.` : ` Record à battre : ${formatTime(previous)}.`;
    if (waiting) lede += ' Les derniers concurrents finissent leur course.';
    this.root.querySelector('[data-f=lede]').textContent = lede;
    this.body.innerHTML = rows.map((r) => `
      <tr class="${r.racer === player ? 'me' : ''}">
        <td>${r.finished ? r.position : '-'}</td>
        <td><i style="background:${escapeHtml(r.racer.look.hull)}"></i>${escapeHtml(r.racer.name)}<small>${escapeHtml(r.racer.label || '')}</small></td>
        <td>${r.dnf ? 'Abandon' : r.finished ? formatTime(r.time) : 'En course'}</td>
        <td>${r.penalty ? `+${r.penalty} s` : '0 s'}</td>
        <td>${r.finished ? formatTime(r.total) : '-'}</td>
        <td>${r.gap === null ? '-' : r.gap === 0 ? 'Premier' : `+${r.gap.toFixed(1)} s`}</td>
      </tr>`).join('');
  }
}
