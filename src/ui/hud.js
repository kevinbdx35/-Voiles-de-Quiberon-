import { EASE_KEY, RIGHTING, el, icon, setText, escapeHtml } from './dom.js';
import { Minimap } from './minimap.js';
import { clamp, formatMinutes, formatTime, toDegrees360, wrap, DEG } from '../util.js';
import { KNOT } from '../config.js';
import { CLASSES } from '../classes.js';
import { speedKnots, SHEET_MIN, SHEET_MAX } from '../physics.js';

const fr = (v, d = 1) => v.toFixed(d).replace('.', ',');

// Angle au vent maximal de chaque allure (degrés).
const ALLURES = [[36, 'face au vent'], [58, 'près'], [80, 'petit largue'], [100, 'travers'], [155, 'largue'], [181, 'vent arrière']];

const TOUCH = `
  <div class="touch" aria-label="Commandes tactiles">
    <div class="helm" role="slider" tabindex="0" aria-label="Barre : glissez à gauche ou à droite" aria-valuemin="-100" aria-valuemax="100" aria-valuenow="0">
      ${icon('left')}<i></i>${icon('right')}
    </div>
    <div class="touch-group arrows">
      <button type="button" data-hold="port" aria-label="Tourner à bâbord">${icon('left')}</button>
      <button type="button" data-hold="starboard" aria-label="Tourner à tribord">${icon('right')}</button>
    </div>
    <div class="touch-group">
      <button type="button" data-act="reset" aria-label="Replacer le bateau">${icon('reset')}</button>
      <button type="button" data-act="tack" aria-label="Virement assisté">${icon('tack')}</button>
      <button type="button" data-hold="ease" aria-label="Choquer, ralentir">${icon('down')}</button>
      <button type="button" data-hold="power" aria-label="Border, accélérer">${icon('up')}</button>
    </div>
  </div>`;

const sideText = (b) => (Math.abs(b) < 0.5 ? 'devant' : Math.abs(b) > 2.6 ? 'derrière' : b > 0 ? 'à droite' : 'à gauche');

export class Hud {
  constructor(root, onAction) {
    this.root = el(`
      <section class="hud" hidden aria-label="Instruments de course">
        <div class="hud-rank">
          <p class="rank"><b data-f="pos">1</b><span data-f="total">/6</span></p>
          <ol class="board" data-f="board"></ol>
          <ul class="tasks" data-f="tasks" hidden></ul>
        </div>

        <div class="hud-next">
          <span class="next-arrow" data-f="arrow">${icon('nav')}</span>
          <div class="next-text">
            <p class="next-name" data-f="next"></p>
            <p class="next-hint" data-f="hint"></p>
          </div>
          <p class="next-dist"><b data-f="dist">0</b> m</p>
          <div class="pips" data-f="pips"></div>
        </div>

        <div class="hud-time">
          <p class="time" data-f="time">0:00.0</p>
          <p class="time-sub" data-f="sub"></p>
          <p class="time-tide" data-f="tide"></p>
          <div class="hud-buttons">
            <button type="button" class="hud-spi" data-act="spi" data-f="spi" aria-pressed="false" aria-label="Hisser ou affaler le spi" hidden>${icon('spi')}</button>
            <button type="button" class="hud-lamp" data-act="lamp" data-f="lamp" aria-pressed="true" aria-label="Allumer ou éteindre la lampe" hidden>${icon('lamp')}</button>
            <button type="button" data-act="camera" aria-label="Changer de caméra">${icon('camera')}</button>
            <button type="button" data-act="pause" aria-label="Pause">${icon('pause')}</button>
          </div>
        </div>

        <div class="toast" role="status" aria-live="polite"><p data-f="toast"></p></div>
        <p class="count" data-f="count" aria-live="assertive"></p>
        <div class="marker" data-f="marker"><span></span></div>

        <button type="button" class="hud-map" data-act="chart" aria-label="Agrandir ou réduire la carte"><canvas data-f="map"></canvas></button>

        <div class="hud-inst">
          <p class="status" data-f="status"></p>
          <div class="inst">
            <canvas class="dial" data-f="dial" aria-label="Angle du vent par rapport au bateau"></canvas>
            <div class="inst-main">
              <p class="speed"><b data-f="speed">0,0</b><span>nœuds</span></p>
              <dl>
                <div><dt>Cap</dt><dd data-f="heading">0°</dd></div>
                <div><dt>Angle vent</dt><dd data-f="angle">0°</dd></div>
                <div><dt data-f="windMode">Vent</dt><dd data-f="wind">0 nd</dd></div>
              </dl>
            </div>
            <div class="trim" data-f="trim">
              <div class="trim-track"><i class="trim-zone" data-f="zone"></i><i class="trim-now" data-f="sheet"></i></div>
              <span data-f="mode">Auto</span>
            </div>
          </div>
        </div>
        ${TOUCH}
      </section>`);
    root.append(this.root);
    this.f = {};
    this.root.querySelectorAll('[data-f]').forEach((n) => { this.f[n.dataset.f] = n; });
    this.map = new Minimap(this.f.map);
    this.toastBox = this.root.querySelector('.toast');
    this.root.querySelectorAll('.hud-buttons [data-act]').forEach((b) => b.addEventListener('click', () => onAction(b.dataset.act)));
    this.slow = 0;
    this.toastUntil = 0;
    this.toastPriority = 0;
    this.clock = 0;
    this.statusHold = 0;
  }

  toggleChart(v = !this.map.large) {
    this.map.large = v;
    this.root.classList.toggle('is-chart', v);
    this.slow = 0;
  }

  /** Annonce des risées qui arrivent. */
  gusts = true;

  /** Barre tactile : 'slider' (progressive) ou 'arrows'. */
  setHelm(kind) {
    this.root.dataset.helm = kind === 'arrows' ? 'arrows' : 'slider';
  }

  show(v) {
    this.root.hidden = !v;
  }

  begin({ race, player, mode, best }) {
    this.race = race;
    this.player = player;
    this.mode = mode;
    this.best = best;
    this.root.dataset.mode = mode;
    this.toggleChart(false);
    this.root.toggleAttribute('data-outing', !!race.outing);
    this.f.pips.innerHTML = (race.outing ?? race.course).steps.map(() => '<i></i>').join('');
    this.f.board.innerHTML = '';
    this.rows = null;
    this.slow = 0;
    this.toastUntil = 0;
    this.toastBox.classList.remove('on');
    setText(this.f.count, '');
    setText(this.f.total, `/${race.racers.length}`);
    setText(this.f.status, '');
    const { spi, paddle } = CLASSES[player.state.cls];
    this.paddle = paddle;
    this.root.toggleAttribute('data-paddle', !!paddle);
    this.f.trim.setAttribute('aria-label', paddle ? 'Souffle' : 'Réglage de voile');
    for (const [name, sail, blade] of [['tack', 'Virement assisté', 'Demi-tour'], ['ease', 'Choquer, ralentir', 'Freiner, reculer'], ['power', 'Border, accélérer', 'Pagayer plus fort']]) {
      this.root.querySelector(`.touch [data-act=${name}], .touch [data-hold=${name}]`).setAttribute('aria-label', paddle ? blade : sail);
    }
    this.f.spi.hidden = !spi;
    this.f.spi.innerHTML = icon(spi?.code ? 'code' : 'spi');
    this.f.spi.setAttribute('aria-label', spi?.code ? 'Dérouler ou rouler le code 0' : 'Hisser ou affaler le spi');
  }

  /** @param kind info | good | warn, @param priority un message plus important n'est pas écrasé */
  toast(text, kind = 'info', seconds = 2.6, priority = 1) {
    if (this.clock < this.toastUntil && priority < this.toastPriority) return;
    this.toastPriority = priority;
    this.toastUntil = this.clock + seconds;
    this.toastBox.dataset.kind = kind;
    setText(this.f.toast, text);
    this.toastBox.classList.add('on');
  }

  countdown(n) {
    if (this.f.count.__v === n) return;
    setText(this.f.count, n);
    this.f.count.classList.toggle('go', n === 'Partez !');
    // Relance l'impulsion sans toucher à la mise en page.
    this.f.count.getAnimations().forEach((a) => a.cancel());
    if (n && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.f.count.animate(
        [{ transform: 'translate(-50%, -50%) scale(1.18)', opacity: 0 }, { transform: 'translate(-50%, -50%) scale(1)', opacity: 1 }],
        { duration: 220, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
    }
  }

  update(dt, { wind, auto, target, marker, guide }) {
    const { race, player, f } = this;
    const s = player.state;
    this.clock += dt;
    if (this.clock > this.toastUntil) this.toastBox.classList.remove('on');

    // Éléments fluides : à chaque image, par transform uniquement.
    const step = race.course.steps[player.step];
    const bearing = Math.atan2(target.x - s.x, -(target.z - s.z));
    f.arrow.style.transform = `rotate(${(wrap(bearing - s.heading) / DEG + 45).toFixed(1)}deg)`;
    const y = (a) => (1 - (clamp(a, SHEET_MIN, SHEET_MAX) - SHEET_MIN) / (SHEET_MAX - SHEET_MIN)) * 100;
    f.sheet.style.transform = `translateY(${(this.paddle ? (1 - s.breath) * 100 : y(s.sheet) * 0.96).toFixed(1)}%)`;
    f.zone.style.transform = `translateY(${(y(s.optimal) * 0.86).toFixed(1)}%)`;
    this.root.dataset.trim = Math.abs(s.sheet - s.optimal) < 0.12 ? 'good' : 'off';
    if (marker && guide) {
      f.marker.style.transform = `translate(${marker.x.toFixed(1)}px, ${marker.y.toFixed(1)}px)`;
      f.marker.classList.add('on');
    } else f.marker.classList.remove('on');

    setText(f.time, formatTime(player.finished ? player.finishTime : race.time));

    this.slow -= dt;
    if (this.slow > 0) return;
    this.slow = 0.1;
    this.drawDial(s);
    this.map.draw(race, player, wind);
    setText(f.speed, fr(speedKnots(s)));
    setText(f.heading, `${toDegrees360(s.heading)}°`);
    setText(f.angle, `${Math.round(Math.abs(s.twa) / DEG)}° ${s.twa >= 0 ? 'Tb' : 'Bb'}`);
    setText(f.wind, `${Math.round(s.tws / KNOT)} nd`);
    setText(f.mode, this.paddle ? 'Souffle' : auto ? 'Auto' : 'Manuel');
    setText(f.pos, String(player.position));
    f.spi.setAttribute('aria-pressed', String(s.spiWant));

    setText(f.tide, race.free && this.tide ? this.tide : '');
    if (race.free) this.drawFree(s);
    else this.drawCourse(wind, bearing, step);
    this.updateStatus(s, wind);
  }

  /** Allure, retour vers le point de départ et distance parcourue. */
  drawFree(s) {
    const { race, f } = this;
    const deg = Math.abs(s.twa) / DEG;
    const { goal, outing } = race;
    setText(f.next, goal.name);
    setText(f.dist, String(Math.round(Math.hypot(goal.x - s.x, goal.z - s.z))));
    f.dist.parentElement.style.visibility = '';
    const water = this.player.water;
    const allure = this.paddle ? (deg < 50 ? 'vent de face' : deg < 130 ? 'vent de travers' : 'vent dans le dos') : ALLURES.find(([max]) => deg < max)[1];
    if (outing && !outing.over) setText(f.hint, outing.hint);
    else setText(f.hint, `${allure[0].toUpperCase()}${allure.slice(1)}${water == null ? '' : `, fond ${fr(Math.max(0, water))}\u00a0m`}`);
    this.root.classList.remove('is-missed');
    const d = race.distance;
    const left = outing?.left;
    const run = `Parcouru ${d < 1000 ? `${Math.round(d / 10) * 10} m` : `${fr(d / 1000)} km`}`;
    setText(f.sub, left != null ? `Reste ${formatMinutes(left)}` : run);
    f.sub.classList.toggle('bad', left != null && left < 60);
    if (outing) [...f.pips.children].forEach((p, i) => { p.className = i < outing.index ? 'done' : i === outing.index ? 'now' : ''; });
  }

  drawCourse(wind, bearing, step) {
    const { race, player, f } = this;
    const s = player.state;
    const center = player.started ? step.center : race.course.start.center;
    setText(f.next, player.finished ? 'Course terminée' : player.started ? step.name : 'Ligne de départ');
    setText(f.dist, String(Math.round(Math.hypot(center.x - s.x, center.z - s.z))));
    const rel = Math.abs(wrap(bearing - wind.dir));
    f.dist.parentElement.style.visibility = player.finished ? 'hidden' : '';
    let hint = '';
    if (player.finished) hint = '';
    else if (player.recover || player.missed) hint = 'Revenez la contourner';
    else if (!player.started) hint = 'Franchissez la ligne au signal';
    else if (rel < 0.68) hint = 'Face au vent : tirez des bords';
    else if (player.started && step.kind === 'mark') hint = step.leave === 'port' ? 'À laisser à bâbord (gauche)' : 'À laisser à tribord (droite)';
    else hint = 'Passez entre les deux bouées';
    setText(f.hint, hint);
    this.root.classList.toggle('is-missed', !!(player.missed || player.recover));
    [...f.pips.children].forEach((p, i) => {
      p.className = player.finished || i < player.step ? 'done' : i === player.step ? 'now' : '';
    });
    const pen = player.penalty ? `Pénalités +${player.penalty} s` : '';
    setText(f.sub, pen || (this.best ? `Record ${formatTime(this.best)}` : ''));
    f.sub.classList.toggle('bad', !!pen);
    if (this.mode === 'race') this.drawBoard();
  }

  drawBoard() {
    const { race, f, player } = this;
    if (!this.rows) {
      this.rows = new Map(race.racers.map((r) => {
        const li = el(`<li><i style="background:${escapeHtml(r.look.hull)}"></i><span class="who">${escapeHtml(r.name)}</span><span class="pen"></span></li>`);
        if (r === player) li.classList.add('me');
        f.board.append(li);
        return [r, li];
      }));
    }
    race.order.forEach((r, i) => {
      const li = this.rows.get(r);
      li.style.transform = `translateY(${i * 100}%)`;
      setText(li.lastElementChild, r.finished ? formatTime(r.finishTime + r.penalty) : r.penalty ? `+${r.penalty} s` : '');
    });
  }

  updateStatus(s, wind) {
    const deg = Math.abs(s.twa) / DEG;
    const kn = speedKnots(s);
    let text = '';
    let kind = '';
    let next = null;
    if (s.held) text = 'Prêt au départ';
    else if (this.paddle) [text, kind] = this.paddleStatus(s, wind);
    else if (s.capsized) [text, kind] = [s.righting ? 'Redressement en cours' : `Dessalé : ${RIGHTING} pour redresser`, 'warn'];
    else if (s.broach) [text, kind] = ['Départ au lof : choquez en grand', 'warn'];
    else if (s.dive > 0.35) [text, kind] = [s.spi ? 'Les étraves plongent : abattez et choquez' : 'Les étraves plongent : choquez', 'warn'];
    else if (s.spi > 0 && s.spi < 1) text = CLASSES[s.cls].spi.code ? (s.spiWant ? 'On déroule le code 0' : 'On roule le code 0') : s.spiWant ? 'On hisse le spi' : 'On affale le spi';
    else if (s.stall) [text, kind] = ['Le foil décroche : choquez', 'warn'];
    else if (s.spi && CLASSES[s.cls].spi.code && s.spiFill < 0.35 && deg < 90) [text, kind] = ['Trop près du vent pour le code 0 : abattez', 'warn'];
    else if (s.spi && !CLASSES[s.cls].spi.code && deg < 85 && s.spiFill < 0.5) [text, kind] = ['Trop près du vent pour le spi : abattez', 'warn'];
    else if (s.spi && Math.abs(s.heel) > (CLASSES[s.cls].keel ? 0.55 : 0.42)) [text, kind] = ['Trop de gîte : abattez', 'warn'];
    else if (s.spi && deg > 163) text = `${CLASSES[s.cls].spi.code ? 'Code 0' : 'Spi'} déventé : lofez un peu`;
    else if (s.maneuver === 'tack') text = 'Virement en cours';
    else if (s.maneuver === 'gybe') text = 'Empannage';
    else if (deg < 32 && kn < 2) [text, kind] = ['Face au vent : abattez', 'warn'];
    else if (Math.abs(s.heel) > (CLASSES[s.cls].keel ? 0.55 : CLASSES[s.cls].foil ? 0.3 : 0.42)) [text, kind] = ['Trop de gîte : choquez', 'warn'];
    else if (CLASSES[s.cls].cat && Math.abs(s.heel) > 0.15) [text, kind] = ['Coque levée', 'good'];
    else if (s.swamp > 0.15) [text, kind] = ["Bateau plein d'eau : on écope", 'warn'];
    else if (s.luff > 0.6) [text, kind] = ['La voile faseye : bordez', 'warn'];
    else if (s.shadow > 0.12) [text, kind] = ['Dévent : cherchez du vent frais', 'warn'];
    else if (wind.patch(s.x, s.z) > 0.45) text = 'Risée : ça pousse';
    else if (this.gusts && (next = wind.incoming(s))) text = `Risée dans ${Math.ceil(next.eta)} s, ${sideText(next.bearing)}`;
    else if (s.flight > 0.8) [text, kind] = ['En vol', 'good'];
    else if (s.tws < wind.baseSpeed * 0.8) text = 'Vent faible';
    else if (kn > Math.min(4.6, (s.tws / KNOT) * 0.35) && Math.abs(s.sheet - s.optimal) < 0.12) [text, kind] = ['Bonne allure', 'good'];
    // Évite le clignotement : un message reste au moins 0,8 s.
    if (text !== this.f.status.__v && this.clock > this.statusHold) {
      setText(this.f.status, text);
      this.f.status.dataset.kind = kind;
      this.statusHold = this.clock + 0.8;
    }
  }

  /** À la pagaie : l'équilibre, le souffle, puis le vent. */
  paddleStatus(s, wind) {
    const { stands } = this.paddle;
    let next = null;
    if (s.capsized) return [s.righting ? 'On remonte à bord' : `À l'eau : ${RIGHTING} pour remonter`, 'warn'];
    if (s.grip < 0.75) return [stands ? `Équilibre : pliez les jambes (${EASE_KEY})` : `Équilibre : ralentissez (${EASE_KEY})`, 'warn'];
    if (s.breath < 0.12) return ['À bout de souffle : relâchez', 'warn'];
    if (s.brace > 0.5) return [s.u < -0.1 ? 'En arrière' : 'On freine', ''];
    if (wind.patch(s.x, s.z) > 0.45) return ['Risée : tenez bon', ''];
    if (this.gusts && (next = wind.incoming(s))) return [`Risée dans ${Math.ceil(next.eta)} s, ${sideText(next.bearing)}`, ''];
    if (s.pace > 0.85) return ['Effort soutenu', 'good'];
    if (s.tws > 4 && Math.abs(s.twa) > 2.3) return ['Le vent vous pousse', 'good'];
    if (s.tws > 4 && Math.abs(s.twa) < 0.8) return ['Vent de face : ça freine', ''];
    return ['', ''];
  }

  drawDial(s) {
    const c = this.f.dial;
    const size = c.clientWidth;
    if (!size) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (c.width !== Math.round(size * dpr)) c.width = c.height = Math.round(size * dpr);
    const g = c.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, size, size);
    g.translate(size / 2, size / 2);
    const R = size / 2 - 3;
    // Secteur interdit autour du lit du vent.
    if (!this.paddle) {
      g.fillStyle = 'rgba(229,64,47,0.42)';
      g.beginPath();
      g.moveTo(0, 0);
      g.arc(0, 0, R, s.twa - Math.PI / 2 - 0.62, s.twa - Math.PI / 2 + 0.62);
      g.fill();
    }
    g.strokeStyle = 'rgba(243,245,241,0.35)';
    g.lineWidth = 1.5;
    g.beginPath();
    g.arc(0, 0, R, 0, 7);
    g.stroke();
    for (let a = 0; a < 12; a++) {
      g.save();
      g.rotate((a * Math.PI) / 6);
      g.fillStyle = 'rgba(243,245,241,0.6)';
      g.fillRect(-0.75, -R, 1.5, a % 3 ? 4 : 7);
      g.restore();
    }
    // Coque vue de dessus et bôme.
    const L = R * 0.5;
    g.fillStyle = 'rgba(243,245,241,0.9)';
    if (this.paddle) {
      g.beginPath();
      g.ellipse(0, 0, L * 0.26, L * 1.1, 0, 0, 7);
      g.fill();
      return this.drawWind(g, s, R);
    }
    g.beginPath();
    g.moveTo(-L * 0.24, -L);
    g.lineTo(L * 0.24, -L);
    g.quadraticCurveTo(L * 0.56, 0, L * 0.4, L);
    g.lineTo(-L * 0.4, L);
    g.quadraticCurveTo(-L * 0.56, 0, -L * 0.24, -L);
    g.fill();
    g.strokeStyle = '#0d1b29';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(0, -L * 0.55);
    g.lineTo(Math.sin(s.boom) * L * 1.5, -L * 0.55 + Math.cos(s.boom) * L * 1.5);
    g.stroke();
    this.drawWind(g, s, R);
  }

  /** Vent apparent. */
  drawWind(g, s, R) {
    g.rotate(s.awa);
    g.fillStyle = '#f7b90f';
    g.beginPath();
    g.moveTo(0, -R * 0.56);
    g.lineTo(6.5, -R * 0.96);
    g.lineTo(-6.5, -R * 0.96);
    g.fill();
  }

  setTasks(list) {
    this.f.tasks.hidden = !list;
    if (!list) return;
    this.f.tasks.innerHTML = list.map((t) => `<li class="${t.done ? 'done' : t.now ? 'now' : ''}">${t.done ? icon('check') : ''}<span>${escapeHtml(t.text)}</span></li>`).join('');
  }
}
