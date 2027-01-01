import { el, escapeHtml, icon, TOUCH_ONLY } from './dom.js';
import { drawCoursePreview, drawOutingPreview, drawWaterPreview } from './minimap.js';
import { buildCourse } from '../race.js';
import { FreeSail, freeWaters } from '../free.js';
import { tideDetail } from '../tide.js';
import { SOURCE, conditionsText, staleText, weatherDetail, windFromText } from '../weather.js';
import { isDark } from '../sun.js';
import { version } from '../../package.json';
import { canFill, needsIcon } from './fullscreen.js';
import { COURSES, WATERS, EVENTS, eventOf, WIND_LEVELS, LIVE_WIND, LIVE_FALLBACK, GAME_WIND, DIFFICULTIES, HULL_COLORS, NUMBER_COLORS } from '../config.js';
import { SKINS } from '../sailor.js';
import { formatMinutes, formatTime } from '../util.js';
import { OUTINGS, OUTING_COURSE, incidents } from '../outings.js';
import { CLASSES, classOf } from '../classes.js';
import { formatKm } from './report.js';

const QUALITIES = { low: 'Légère', medium: 'Équilibrée', high: 'Élevée' };
const HEADGEAR = { cap: 'Casquette', beanie: 'Bonnet', helmet: 'Casque', hair: 'Queue de cheval' };
const JACKETS = [['Rouge', '#d3352b'], ['Orange', '#ee6a24'], ['Jaune', '#e9c42f'], ['Bleu', '#1c5fa8'], ['Noir', '#23282d']];

const segmented = (name, options, value) => `
  <div class="seg" role="radiogroup" data-seg="${name}">
    ${Object.entries(options).map(([k, v]) => `<button type="button" role="radio" aria-checked="${k === value}" data-v="${k}">${v.label || v}</button>`).join('')}
  </div>`;
const swatches = (name, list, value) => `
  <div class="swatches" role="radiogroup" data-seg="${name}">
    ${list.map(([label, hex, v = hex]) => `<button type="button" role="radio" aria-checked="${String(v) === String(value)}" data-v="${v}" title="${label}" aria-label="${label}" style="--c:${hex}"></button>`).join('')}
  </div>`;

// Météo, moment et bateau se règlent dans les trois écrans de départ : une seule valeur, montrée partout.
// Météo réelle : tout vient du service. Météo jeu : la force se règle, le sens du vent reste le vrai.
// En régate, la force du jeu garde ses trois crans, auxquels les records sont attachés.
const weatherField = (sel, id) => `
  <div class="field"><span class="label">Météo</span>${segmented('weather', { live: 'Météo réelle', game: 'Météo jeu' }, sel.wind === LIVE_WIND ? 'live' : 'game')}
    <div class="force" data-force>${id === 'courses' ? segmented('wind', WIND_LEVELS, sel.wind) : `
      <label class="label" for="knots-${id}">Force du vent : <b data-knots-text></b></label>
      <input id="knots-${id}" type="range" min="${GAME_WIND.min}" max="${GAME_WIND.max}" step="1" value="${sel.knots}" data-knots />`}
    </div>
    <p class="note" data-live role="status"></p></div>`;
const timeSeg = (value) => segmented('time', { now: 'Heure réelle', day: 'Jour', night: 'Nuit' }, value);
const BOAT_FIELD = `
  <div class="field"><span class="label">Bateau</span>
    <button type="button" class="line" data-go="customize"><b data-boat></b><span class="full">Changer de bateau</span><span class="brief">Changer</span>${icon('caret')}</button></div>`;
const CREDIT = `<p class="credit">Kerbourgnec : rivage, maisons et balisage © contributeurs OpenStreetMap et OpenSeaMap, relief et fonds © <a href="https://doi.org/10.17183/L3D_BZH_2018_2021" target="_blank" rel="noreferrer">Shom - IGN, 2024</a>. Météo réelle : <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a> (CC BY 4.0). Ne pas utiliser pour naviguer.</p>`;

// « Quatre sorties », « Cinq parcours » : le nombre s'écrit en lettres tant qu'il est petit.
const NUMBERS = ['Aucun', 'Un', 'Deux', 'Trois', 'Quatre', 'Cinq', 'Six', 'Sept', 'Huit', 'Neuf', 'Dix'];
const counted = (list, one, many, feminine = false) => {
  const n = Object.keys(list).length;
  const word = n === 0 && feminine ? 'Aucune' : n === 1 && feminine ? 'Une' : NUMBERS[n] ?? String(n);
  return `${word} ${n > 1 ? many : one}`;
};

const COMMANDS = [
  ['Naviguer', [
    [['Z', 'W', '↑'], 'Border et se mettre au rappel : accélérer'],
    [['S', '↓'], "Choquer l'écoute : ralentir"],
    [['Q', 'A', '←'], 'Tourner à bâbord'],
    [['D', '→'], 'Tourner à tribord'],
  ]],
  ['Manœuvrer', [
    [['Espace'], 'Virement de bord ou empannage assisté'],
    [['E'], 'Réglage de voile : automatique ou manuel'],
    [['R'], 'Redresser ou replacer le bateau'],
    [['G'], 'Hisser ou affaler le spi, dérouler ou rouler le code 0 (sauf Optimist)'],
    [['L'], 'Allumer ou éteindre la lampe, la nuit'],
  ]],
  ['Pagayer (paddle, kayak)', [
    [['Z', '↑'], 'Pagayer plus fort, tant que le souffle tient'],
    [['S', '↓'], 'Freiner, reculer, garder son équilibre'],
    [['Espace'], 'Demi-tour sur place'],
    [['E'], 'Pagayer tout seul, ou à la demande'],
    [['R'], "Remonter à bord après une chute"],
  ]],
  ['Observer', [
    [['C'], 'Changer de caméra'],
    [['M'], 'Agrandir la carte'],
    [['Molette'], 'Zoomer'],
    [['Souris'], 'Glisser pour tourner autour du bateau'],
    [['Échap'], 'Pause'],
  ]],
];

/** Étendue d'un plan d'eau, lue sur la navigation libre elle-même. */
function reachOf({ radius, reach }) {
  if (reach > radius) return `Jusqu'à ${(reach / 1000).toFixed(1).replace('.', ',').replace(',0', '')}\u00a0km du départ`;
  return `${radius.toLocaleString('fr-FR').replace(/\s/g, '\u00a0')}\u00a0m autour du départ`;
}

export class Menu {
  /** @param api actions du jeu : start, preview, setting, resume, restart, quit, click */
  constructor(root, store, api) {
    this.store = store;
    this.api = api;
    this.stack = [];
    this.from = []; // bouton qui a ouvert chaque écran : le focus y revient au retour
    this.root = root;
    this.screens = {};
    this.buildHome();
    this.buildSail();
    this.buildCourses();
    this.buildOutings();
    this.buildLogbook();
    this.buildCustomize();
    this.buildOptions();
    this.buildCommands();
    this.buildAbout();
    this.buildPause();
    root.addEventListener('click', (e) => { if (e.target.closest('button')) api.click(); });
    window.addEventListener('keydown', (e) => this.onKey(e));
    window.addEventListener('resize', () => {
      if (this.current === 'sail') this.drawWaters();
      if (this.current === 'courses') this.drawPreviews();
      if (this.current === 'outings') this.drawOutings();
    });
  }

  add(name, html) {
    const node = el(`<section class="screen ${name}" aria-hidden="true" inert>${html}</section>`);
    this.root.append(node);
    this.screens[name] = node;
    node.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => this.open(b.dataset.go)));
    node.querySelectorAll('[data-back]').forEach((b) => b.addEventListener('click', () => this.back()));
    return node;
  }

  /** Associe un groupe radio à un rappel. */
  bindSeg(node, name, fn) {
    const group = node.querySelector(`[data-seg="${name}"]`);
    group.addEventListener('click', (e) => {
      const b = e.target.closest('[data-v]');
      if (!b) return;
      group.querySelectorAll('[data-v]').forEach((x) => x.setAttribute('aria-checked', x === b));
      fn(b.dataset.v);
      this.store.save();
    });
  }

  buildHome() {
    const n = this.add('home', `
      <div class="home-in">
        <h1>Voiles de <br><em>Quiberon</em></h1>
        <nav aria-label="Menu principal">
          <div class="home-main">
            <button type="button" class="btn card primary" data-go="sail">${icon('boat')}
              <span class="card-text"><b>Naviguer</b><span class="card-sub" data-sail></span></span>${icon('caret')}</button>
            <button type="button" class="btn card" data-go="outings">${icon('map')}
              <span class="card-text"><b>Balades</b><span class="card-sub">${counted(OUTINGS, 'sortie', 'sorties', true)}</span></span></button>
            <button type="button" class="btn card" data-go="courses">${icon('flag')}
              <span class="card-text"><b>Régater</b><span class="card-sub">${counted(COURSES, 'parcours', 'parcours')}</span></span></button>
          </div>
          <div class="home-more">
            <button type="button" class="btn small mine" data-go="customize">Mon bateau <span class="sub" data-boat></span></button>
            <button type="button" class="btn small gear" data-go="options" aria-label="Réglages">${icon('gear')}<span class="gear-label">Réglages</span></button>
            <button type="button" class="btn small gear" data-go="about" aria-label="À propos">${icon('info')}<span class="gear-label">À propos</span></button>
          </div>
        </nav>
      </div>
      <p class="version">Version ${version}</p>`);
  }

  /** Navigation libre : le plan d'eau, le bateau, le vent et le moment, puis le départ. */
  buildSail() {
    const sel = this.store.selection;
    // La navigation libre elle-même donne le départ et le rayon : la carte et le texte ne peuvent pas la contredire.
    this.waters = Object.fromEntries(Object.values(WATERS).map((w) => [w.id, new FreeSail(freeWaters(COURSES[w.course]), [])]));
    const n = this.add('sail', `
      <div class="panel setup">
        <div class="setup-list">
          <header class="head">
            <button type="button" class="back" data-back aria-label="Retour">${icon('caret')}</button>
            <h2>Naviguer</h2>
          </header>
          <div class="fold-list" role="radiogroup" aria-label="Plan d'eau" data-seg="water">
            ${Object.values(WATERS).map((w) => `
              <button type="button" class="fold" role="radio" aria-checked="${w.id === sel.water}" data-v="${w.id}">
                <span class="fold-plan"><canvas data-water="${w.id}"></canvas></span>
                <span class="fold-text"><b>${w.name}</b><span class="fold-sum">${w.summary}</span><small class="fold-best">${reachOf(this.waters[w.id])}</small></span>
              </button>`).join('')}
          </div>
        </div>
        <div class="setup-set">
          <div class="fields">
            ${BOAT_FIELD}
            ${weatherField(sel, 'sail')}
            <div class="field"><span class="label">Moment</span>${timeSeg(sel.time)}
              <p class="note" data-night hidden></p></div>
          </div>
          <div class="row sticky">
            <p class="recap" data-recap hidden></p>
            <button type="button" class="btn primary" data-a="go">Larguer les amarres</button>
          </div>
          <p class="note setup-note">Navigation libre : ni bouées, ni chrono, ni pénalités.</p>
          ${CREDIT}
        </div>
      </div>`);
    // Le plan d'eau choisi s'ouvre, l'autre se replie : sa carte se dessine alors, et il reste à l'écran.
    this.bindSeg(n, 'water', (v) => {
      sel.water = v;
      this.api.preview('place');
      this.showLive();
      this.drawWaters();
      n.querySelector(`.fold[data-v="${v}"]`).scrollIntoView({ block: 'nearest' });
    });
    this.watchRecap(n);
    this.bindWeather(n);
    this.bindSeg(n, 'time', (v) => { sel.time = v; this.showNight(); this.showRecap(); });
    n.querySelector('[data-a=go]').addEventListener('click', () => this.api.start('free'));
  }

  drawWaters() {
    this.screens.sail.querySelectorAll('canvas').forEach((c) => drawWaterPreview(c, this.waters[c.dataset.water]));
  }

  /** Lieu (clé de COURSES) de l'écran ouvert, ou de celui d'où il a été ouvert ; sinon celui de « Naviguer ». */
  get place() {
    if (this.stack.includes('courses')) return this.store.selection.course;
    if (this.stack.includes('outings')) return OUTING_COURSE;
    return WATERS[this.store.selection.water].course;
  }

  /** Épreuve choisie dans « Régater ». Une ancienne sauvegarde peut encore dire « free ». */
  get event() {
    return eventOf(this.store.selection.mode);
  }

  buildCourses() {
    const sel = this.store.selection;
    const n = this.add('courses', `
      <div class="panel setup">
        <div class="setup-list">
          <header class="head">
            <button type="button" class="back" data-back aria-label="Retour">${icon('caret')}</button>
            <h2>Régater</h2>
          </header>
          <div class="fold-list" role="radiogroup" aria-label="Parcours" data-seg="course">
            ${Object.values(COURSES).map((c) => `
              <button type="button" class="fold" role="radio" aria-checked="${c.id === sel.course}" data-v="${c.id}">
                <span class="fold-plan"><canvas data-course="${c.id}"></canvas></span>
                <span class="fold-text"><b>${c.name}</b><span class="fold-sum">${c.summary}</span><small class="fold-best" data-best="${c.id}"></small></span>
                <span class="fold-time" data-time="${c.id}"></span>
              </button>`).join('')}
          </div>
        </div>
        <div class="setup-set">
          <div class="fields">
            <div class="field"><span class="label">Épreuve</span>${segmented('mode', EVENTS, this.event)}</div>
            ${weatherField(sel, 'courses')}
            <div class="field"><span class="label">Moment</span>${timeSeg(sel.time)}
              <p class="note" data-night hidden></p></div>
          </div>
          <div class="row sticky">
            <p class="recap" data-recap hidden></p>
            <button type="button" class="btn primary" data-a="go">Prendre le départ</button>
          </div>
          <p class="note setup-note">Les épreuves se font en Optimist ou en Fusion, selon votre bateau. La banane de Port-Haliguen se court en J/80.</p>
          ${CREDIT}
        </div>
      </div>`);
    // Le parcours choisi s'ouvre, les autres se replient : son plan se dessine alors, et il reste à l'écran.
    this.bindSeg(n, 'course', (v) => {
      sel.course = v;
      this.api.preview('place');
      this.showLive();
      this.drawPreviews();
      n.querySelector(`.fold[data-v="${v}"]`).scrollIntoView({ block: 'nearest' });
    });
    this.watchRecap(n);
    this.bindWeather(n);
    this.bindSeg(n, 'wind', (v) => { sel.wind = v; sel.level = v; this.showBests(); this.api.preview('wind'); this.showLive(); this.showRecap(); });
    this.bindSeg(n, 'mode', (v) => { sel.mode = v; this.showBests(); this.showRecap(); });
    this.bindSeg(n, 'time', (v) => { sel.time = v; this.showNight(); this.showRecap(); });
    n.querySelector('[data-a=go]').addEventListener('click', () => this.api.start(this.event));
  }

  /** Sélecteur de météo d'un écran de départ, et réglage de la force en « Météo jeu ». */
  bindWeather(n) {
    const sel = this.store.selection;
    const changed = () => { this.showWeather(); this.showBests(); this.api.preview('wind'); this.showLive(); this.showRecap(); };
    this.bindSeg(n, 'weather', (v) => { sel.wind = v === 'live' ? LIVE_WIND : sel.level; changed(); });
    const slider = n.querySelector('[data-knots]');
    slider?.addEventListener('input', () => { sel.knots = Number(slider.value); changed(); });
    slider?.addEventListener('change', () => this.store.save());
  }

  /** Les trois écrans montrent le même mode et la même force. */
  showWeather() {
    const { wind, knots } = this.store.selection;
    const live = wind === LIVE_WIND;
    for (const b of this.root.querySelectorAll('[data-seg=weather] [data-v]')) b.setAttribute('aria-checked', (b.dataset.v === 'live') === live);
    for (const b of this.root.querySelectorAll('[data-seg=wind] [data-v]')) b.setAttribute('aria-checked', b.dataset.v === wind);
    for (const f of this.root.querySelectorAll('[data-force]')) f.hidden = live;
    for (const t of this.root.querySelectorAll('[data-knots-text]')) t.textContent = `${knots} nd`;
    for (const i of this.root.querySelectorAll('[data-knots]')) {
      i.value = knots;
      i.style.setProperty('--p', `${((knots - GAME_WIND.min) / (GAME_WIND.max - GAME_WIND.min)) * 100}%`);
    }
  }

  /** Météo choisie, en clair : la force du jeu est en nœuds hors régate, en crans en régate. */
  weatherLabel(race) {
    const { wind, knots } = this.store.selection;
    if (wind === LIVE_WIND) return 'Météo réelle';
    return race ? WIND_LEVELS[wind]?.label : `Météo jeu ${knots} nd`;
  }

  /** « Naviguer » annonce le plan d'eau et le vent choisis. */
  showHome() {
    const { water } = this.store.selection;
    const force = (this.weatherLabel(false) ?? '').toLowerCase();
    this.screens.home.querySelector('[data-sail]').textContent = [WATERS[water].name, force].filter(Boolean).join(', ');
  }

  /** Le rappel des choix ne sert que si un réglage est hors de l'écran, derrière le bouton de départ compris. */
  watchRecap(n) {
    if (!('IntersectionObserver' in window)) return;
    const recap = n.querySelector('[data-recap]');
    new IntersectionObserver(([e]) => { recap.hidden = e.intersectionRatio > 0.98; }, { root: n, rootMargin: '0px 0px -76px 0px', threshold: [0, 0.5, 0.98, 1] }).observe(n.querySelector('.fields'));
  }

  /** Rappel des choix au-dessus du bouton de départ. */
  showRecap() {
    const moment = { now: 'Heure réelle', day: 'Jour', night: 'Nuit' }[this.store.selection.time];
    this.screens.courses.querySelector('[data-recap]').textContent = [EVENTS[this.event], this.weatherLabel(true), moment].filter(Boolean).join(', ');
    for (const name of ['sail', 'outings']) this.screens[name].querySelector('[data-recap]').textContent = [CLASSES[this.boatClass].name, this.weatherLabel(false), moment].filter(Boolean).join(', ');
  }

  showNight() {
    const { time } = this.store.selection;
    const dark = time === 'night' || (time === 'now' && isDark());
    const light = time === 'now' ? 'au crépuscule' : 'de jour';
    const lead = time === 'now' ? 'Il fait nuit à Quiberon. ' : '';
    const boat = this.store.boat.type === 'j80' ? '' : `${lead}De nuit, il faut des feux : seul le J/80 en a. Avec votre bateau, vous partirez ${light}.`;
    for (const [name, text] of [['sail', boat], ['courses', `${lead}La nuit ne vaut qu'en navigation libre et en balade. Ici, vous partirez ${light}.`], ['outings', boat]]) {
      const note = this.screens[name].querySelector('[data-night]');
      note.textContent = text;
      note.hidden = !dark || !text;
    }
  }

  /** Annonce le vent et la marée du moment, et où leur force réelle s'applique. */
  async showLive() {
    const screen = this.current;
    const note = this.screens[screen]?.querySelector('[data-live]');
    if (!note) return;
    const free = screen !== 'courses';
    const { place } = this;
    const { wind, knots } = this.store.selection;
    const sea = !!COURSES[place].place;
    const live = wind === LIVE_WIND;
    const usual = WIND_LEVELS[LIVE_FALLBACK].label;
    note.textContent = 'Lecture de la météo...';
    const w = await this.api.weather();
    if (this.current !== screen || this.store.selection.wind !== wind || this.store.selection.knots !== knots || this.place !== place) return;
    if (!live) {
      // Météo jeu : la force est la nôtre, le sens du vent et la marée restent les vrais.
      const tag = document.createElement('b');
      tag.className = 'tag';
      tag.textContent = 'Météo jeu';
      const force = free ? `Force réglée : ${knots} nd.` : `Force : ${WIND_LEVELS[wind].label.toLowerCase()}, ${String(WIND_LEVELS[wind].knots).replace('.', ',')} nd.`;
      const sense = w
        ? `${this.api.weatherDown() ? `${staleText(w)} ` : ''}Sens réel du vent : ${windFromText(w.dir)} (${Math.round(w.dir)}°), données de ${w.time}, source ${SOURCE}.${sea && w.tide ? ` ${tideDetail(w.tide.next())}` : ''}`
        : `Sens réel du vent indisponible (${SOURCE} injoignable) : sens et marée habituels du parcours.`;
      note.replaceChildren(tag, ` ${force} ${sense}`);
      return;
    }
    const stale = w && this.api.weatherDown() ? `${staleText(w)} ` : '';
    if (!w) note.textContent = `Météo réelle indisponible (${SOURCE} injoignable) : vent et marée habituels du parcours${live ? `, « ${usual} »` : ''}.`;
    else if (live && free && sea) {
      // Le mode actif s'annonce en tête, puis viennent les données telles qu'elles ont été reçues.
      const tag = document.createElement('b');
      tag.className = 'tag';
      tag.textContent = 'Météo réelle';
      note.replaceChildren(tag, ` ${stale}${weatherDetail(w)}`);
    } else note.textContent = `${stale}${conditionsText(w, sea)}${live ? ` La force réelle ne vaut qu'en navigation libre dans la Baie de Quiberon : ici, « ${usual} ».` : ''}`;
  }

  showBests() {
    const mode = this.event;
    const wind = WIND_LEVELS[this.store.selection.wind] ? this.store.selection.wind : LIVE_FALLBACK;
    this.screens.courses.querySelectorAll('[data-best]').forEach((b) => {
      const t = this.store.getBest(mode, this.store.raceCourse(b.dataset.best), wind);
      b.textContent = mode === 'training' ? '' : t ? `Record : ${formatTime(t)}` : 'Pas encore de record';
      // Replié, un parcours ne montre que son temps, s'il en a un.
      this.screens.courses.querySelector(`[data-time="${b.dataset.best}"]`).textContent = mode !== 'training' && t ? formatTime(t) : '';
    });
  }

  drawPreviews() {
    this.screens.courses.querySelectorAll('canvas').forEach((c) => drawCoursePreview(c, buildCourse(COURSES[c.dataset.course])));
  }

  buildOutings() {
    const sel = this.store.selection;
    const list = Object.values(OUTINGS);
    let chosen = list[0].id;
    const n = this.add('outings', `
      <div class="panel setup">
        <div class="setup-list">
          <header class="head">
            <button type="button" class="back" data-back aria-label="Retour">${icon('caret')}</button>
            <h2>Balades</h2>
            <button type="button" class="btn small head-link" data-go="logbook">Carnet de bord</button>
          </header>
          <div class="fold-list" role="radiogroup" aria-label="Sorties" data-seg="outing">
            ${list.map((o) => `
              <button type="button" class="fold" role="radio" aria-checked="${o.id === chosen}" data-v="${o.id}">
                <span class="fold-plan"><canvas data-outing="${o.id}"></canvas></span>
                <span class="fold-text"><b>${o.title}</b><span class="fold-sum">${o.summary}</span><small class="fold-best" data-done="${o.id}"></small></span>
                <span class="fold-time" data-time="${o.id}"></span>
              </button>`).join('')}
          </div>
        </div>
        <div class="setup-set">
          <div class="fields">
            ${BOAT_FIELD}
            ${weatherField(sel, 'outings')}
            <div class="field"><span class="label">Moment</span>${timeSeg(sel.time)}
              <p class="note" data-night hidden></p></div>
          </div>
          <div class="row sticky">
            <p class="recap" data-recap hidden></p>
            <button type="button" class="btn primary" data-a="go">Partir</button>
          </div>
          <p class="note setup-note">Départ devant l'école de Kerbourgnec.</p>
          ${CREDIT}
        </div>
      </div>`);
    // La sortie choisie s'ouvre, les autres se replient : son plan se dessine alors, et elle reste à l'écran.
    this.bindSeg(n, 'outing', (v) => {
      chosen = v;
      this.drawOutings();
      n.querySelector(`.fold[data-v="${v}"]`).scrollIntoView({ block: 'nearest' });
    });
    this.watchRecap(n);
    this.bindWeather(n);
    this.bindSeg(n, 'time', (v) => { sel.time = v; this.showNight(); this.showRecap(); });
    n.querySelector('[data-a=go]').addEventListener('click', () => this.api.start('free', chosen));
  }

  get boatClass() {
    return classOf(this.store.boat);
  }

  showOutings() {
    const n = this.screens.outings;
    n.querySelectorAll('[data-done]').forEach((b) => {
      const t = this.store.getBest('outing', b.dataset.done, this.boatClass);
      const done = this.store.log.some((e) => e.outing === b.dataset.done && e.done);
      b.textContent = t ? `Record : ${formatMinutes(t)}` : done ? 'Réussie avec un autre bateau' : 'Pas encore réussie';
      // Repliée, une sortie ne montre que son temps avec le bateau choisi, s'il existe.
      n.querySelector(`[data-time="${b.dataset.done}"]`).textContent = t ? formatMinutes(t) : '';
    });
    this.drawOutings();
  }

  drawOutings() {
    const course = buildCourse(COURSES[OUTING_COURSE]);
    this.screens.outings.querySelectorAll('canvas').forEach((c) => drawOutingPreview(c, course, OUTINGS[c.dataset.outing].route));
  }

  buildLogbook() {
    this.add('logbook', `
      <div class="panel wide solid">
        <header class="head">
          <button type="button" class="back" data-back aria-label="Retour">${icon('caret')}</button>
          <h2>Carnet de bord</h2>
        </header>
        <p class="lede" data-total></p>
        <ol class="log"></ol>
        <div class="row sticky"><button type="button" class="btn primary" data-back>Retour</button></div>
      </div>`);
  }

  showLogbook() {
    const n = this.screens.logbook;
    // Les données enregistrées peuvent être abîmées : seules les lignes lisibles comptent.
    const log = this.store.log.filter((e) => OUTINGS[e.outing] && CLASSES[e.boat] && [e.time, e.distance, e.date, e.wind].every(Number.isFinite));
    const total = log.reduce((sum, e) => sum + e.distance, 0);
    n.querySelector('[data-total]').textContent = log.length
      ? `${log.length} sortie${log.length > 1 ? 's' : ''}, ${formatKm(total)} parcourus.`
      : 'Aucune sortie pour le moment. Votre première balade terminée sera notée ici.';
    n.querySelector('.log').innerHTML = log.slice(0, 20).map((e) => `
      <li>
        <b>${OUTINGS[e.outing].title}</b><b>${e.done ? formatMinutes(e.time) : 'Trop tard'}</b>
        <span>${new Date(e.date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}, ${CLASSES[e.boat].name}, vent ${Math.round(e.wind)} nd${e.night ? ', de nuit' : ''}</span>
        <span>${formatKm(e.distance)}</span>
        <span class="wide">${escapeHtml(incidents({ capsizes: Number(e.capsizes) || 0, touches: Number(e.touches) || 0 }))}</span>
      </li>`).join('');
  }

  buildCustomize() {
    const b = this.store.boat;
    const n = this.add('customize', `
      <div class="panel">
        <header class="head">
          <button type="button" class="back" data-back aria-label="Retour">${icon('caret')}</button>
          <h2>Mon bateau</h2>
        </header>
        <div class="fields">
          <div class="field"><span class="label">Bateau</span>${segmented('type', { optimist: 'Optimist', fusion: 'Fusion Plus', topaz: 'Topaz 16', j80: 'J/80', birdyfish: 'Birdyfish', kayak: 'Kayak', paddle: 'Paddle' }, b.type)}
            <p class="note" data-for="fusion">En navigation libre, en balade et en régate, où toute la flotte passe en Fusion.</p>
            <p class="note" data-for="topaz j80 birdyfish kayak paddle">En navigation libre et en balade. Les courses se font en Optimist ou en Fusion, sauf la banane de Port-Haliguen, courue en J/80.</p></div>
          <div class="field" data-for="fusion topaz kayak"><span class="label" data-crew>Équipage</span>${segmented('crew', { 2: 'À deux', 1: 'En solo' }, String(b.crew))}</div>
          <div class="field"><span class="label">Couleur de coque</span>${swatches('hull', HULL_COLORS.map((c) => [c.name, c.hex]), b.hull)}</div>
          <div class="pair" data-for="optimist fusion topaz j80 birdyfish"><div class="field"><label class="label" for="sail-number">Numéro de voile</label>
            <input id="sail-number" type="text" inputmode="numeric" maxlength="5" autocomplete="off" value="${escapeHtml(b.number)}" /></div>
          <div class="field"><span class="label">Couleur du numéro</span>${swatches('numberColor', NUMBER_COLORS.map((c) => [c.name, c.hex]), b.numberColor)}</div></div>
          <div class="field" data-for="optimist"><span class="label">Voile</span>${segmented('sail', { sprit: 'Optimist, à livarde', triangle: 'Triangulaire' }, b.sail)}</div>
          <div class="field"><span class="label">Couvre-chef</span>${segmented('headgear', HEADGEAR, b.sailor.headgear)}</div>
          <div class="field"><span class="label">Gilet</span>${swatches('jacket', JACKETS, b.sailor.jacket)}</div>
          <div class="field"><span class="label">Peau</span>${swatches('skin', SKINS.map((s, i) => [`Teinte ${i + 1}`, s, i]), b.sailor.skin)}</div>
        </div>
      </div>
      <p class="drag-hint">Glissez pour tourner autour du bateau</p>`);
    const showType = () => {
      const kayak = b.type === 'kayak';
      n.querySelector('[data-crew]').textContent = kayak ? 'Places' : 'Équipage';
      n.querySelectorAll('[data-seg=crew] [data-v]').forEach((x) => { x.textContent = x.dataset.v === '1' ? (kayak ? 'Une place' : 'En solo') : kayak ? 'Deux places' : 'À deux'; });
      const hull = b[`${b.type}Hull`] ?? b.hull;
      n.querySelectorAll('[data-for]').forEach((x) => { x.hidden = !x.dataset.for.split(' ').includes(b.type); });
      n.querySelectorAll('[data-seg=hull] [data-v]').forEach((x) => x.setAttribute('aria-checked', x.dataset.v === hull));
    };
    showType();
    this.bindSeg(n, 'type', (v) => { b.type = v; showType(); this.api.preview('boat'); });
    this.bindSeg(n, 'hull', (v) => { b[`${b.type}Hull` in b ? `${b.type}Hull` : 'hull'] = v; this.api.preview('boat'); });
    for (const k of ['crew', 'numberColor', 'sail']) this.bindSeg(n, k, (v) => { b[k] = v; this.api.preview('boat'); });
    this.bindSeg(n, 'headgear', (v) => { b.sailor.headgear = v; this.api.preview('boat'); });
    this.bindSeg(n, 'jacket', (v) => { b.sailor.jacket = v; this.api.preview('boat'); });
    this.bindSeg(n, 'skin', (v) => { b.sailor.skin = Number(v); this.api.preview('boat'); });
    const input = n.querySelector('#sail-number');
    input.addEventListener('input', () => {
      input.value = input.value.replace(/\D/g, '');
      if (!input.value) return;
      b.number = input.value;
      this.store.save();
      this.api.preview('boat');
    });
    input.addEventListener('blur', () => { input.value = b.number; });
  }

  buildOptions() {
    const s = this.store.settings;
    const slider = (k, label) => `
      <div class="field"><label class="label" for="vol-${k}">${label}</label>
        <input id="vol-${k}" type="range" min="0" max="1" step="0.05" value="${s.volumes[k]}" data-vol="${k}" /></div>`;
    const n = this.add('options', `
      <div class="panel">
        <header class="head">
          <button type="button" class="back" data-back aria-label="Retour">${icon('caret')}</button>
          <h2>Réglages</h2>
          <button type="button" class="btn small head-link" data-go="commands">Commandes</button>
        </header>
        <div class="fields">
          ${slider('master', 'Volume général')}
          ${slider('ambient', 'Vent et vagues')}
          ${slider('effects', 'Manœuvres et signaux')}
          <div class="field"><span class="label">Qualité graphique</span>${segmented('quality', QUALITIES, s.quality)}</div>
          <div class="field"><span class="label">Niveau des adversaires</span>${segmented('difficulty', DIFFICULTIES, s.difficulty)}</div>
          <div class="field"><span class="label">Réglage de voile</span>${segmented('autoTrim', { true: 'Assisté', false: 'Manuel' }, String(s.autoTrim))}</div>
          <div class="field"><span class="label">Flèches de parcours</span>${segmented('guide', { true: 'Affichées', false: 'Masquées' }, String(s.guide))}</div>
          <div class="field"><span class="label">Annonce des risées</span>${segmented('gusts', { true: 'Affichée', false: 'Masquée' }, String(s.gusts))}</div>
          ${TOUCH_ONLY ? `<div class="field"><span class="label">Barre</span>${segmented('helm', { slider: 'Progressive', arrows: 'Flèches' }, s.helm)}</div>` : ''}
          ${canFill ? `<div class="field"><span class="label">Plein écran</span>${segmented('fullscreen', { true: 'Oui', false: 'Non' }, String(s.fullscreen))}</div>` : ''}
          ${needsIcon ? `<div class="field"><span class="label">Plein écran</span><p class="note">Dans Safari : bouton Partager, puis « Sur l'écran d'accueil ». Ouvrez ensuite le jeu avec son icône.</p></div>` : ''}
        </div>
      </div>`);
    n.querySelectorAll('[data-vol]').forEach((i) => {
      const paint = () => i.style.setProperty('--p', `${i.value * 100}%`);
      paint();
      i.addEventListener('input', () => {
        paint();
        s.volumes[i.dataset.vol] = Number(i.value);
        this.store.save();
        this.api.setting('volume', i.dataset.vol);
      });
    });
    this.bindSeg(n, 'quality', (v) => { s.quality = v; this.api.setting('quality'); });
    this.bindSeg(n, 'difficulty', (v) => { s.difficulty = v; this.api.setting('difficulty'); });
    this.bindSeg(n, 'autoTrim', (v) => { s.autoTrim = v === 'true'; this.api.setting('autoTrim'); });
    this.bindSeg(n, 'gusts', (v) => { s.gusts = v === 'true'; this.api.setting('gusts'); });
    if (TOUCH_ONLY) this.bindSeg(n, 'helm', (v) => { s.helm = v; this.api.setting('helm'); });
    if (canFill) this.bindSeg(n, 'fullscreen', (v) => { s.fullscreen = v === 'true'; this.api.setting('fullscreen'); });
    this.bindSeg(n, 'guide', (v) => { s.guide = v === 'true'; this.api.setting('guide'); });
  }

  /** Reflète un réglage changé pendant la course (touche E). */
  syncTrim() {
    this.screens.options.querySelectorAll('[data-seg=autoTrim] [data-v]').forEach((b) => b.setAttribute('aria-checked', b.dataset.v === String(this.store.settings.autoTrim)));
  }

  buildCommands() {
    this.add('commands', `
      <div class="panel wide">
        <header class="head">
          <button type="button" class="back" data-back aria-label="Retour">${icon('caret')}</button>
          <h2>Commandes</h2>
        </header>
        <p class="tip touch-first">Sur cet écran, vous barrez avec les boutons en bas de l'écran. Les touches ci-dessous servent avec un clavier.</p>
        <div class="keys">
          ${COMMANDS.map(([title, list]) => `<div><h3>${title}</h3><dl>${list.map(([k, t]) => `<div><dt>${k.map((x) => `<kbd>${x}</kbd>`).join('')}</dt><dd>${t}</dd></div>`).join('')}</dl></div>`).join('')}
        </div>
        <p class="tip">Un voilier ne remonte pas face au vent : visez 45° d'un côté, puis de l'autre. Sur écran tactile, les mêmes commandes apparaissent en bas de l'écran.</p>
        <div class="row"><button type="button" class="btn primary" data-back>Retour</button></div>
      </div>`);
  }

  /** Mentions obligatoires et crédits. Tout changement de source ou d'hébergeur doit passer aussi par LICENSE. */
  buildAbout() {
    const link = (url, text) => `<a href="${url}" target="_blank" rel="noreferrer">${text}</a>`;
    this.add('about', `
      <div class="panel wide solid">
        <header class="head">
          <button type="button" class="back" data-back aria-label="Retour">${icon('caret')}</button>
          <h2>À propos</h2>
        </header>
        <p class="promise">Ce jeu est gratuit, et il le restera toujours.</p>
        <p>Voiles de Quiberon se joue sans compte, sans achat et sans publicité.</p>
        <div class="facts">
          <div><h3>Pas pour naviguer</h3>
            <p>Les cartes, les profondeurs, la marée et la météo du jeu sont approximatives. Ne vous en servez jamais en mer.</p></div>
          <div><h3>Vos données</h3>
            <p>Vos réglages et votre carnet de bord restent dans ce navigateur. Le jeu ne dépose pas de cookie et ne mesure pas votre visite. L'hébergeur et le service météo reçoivent l'adresse IP de votre appareil, comme pour tout site.</p></div>
          <div><h3>Cartes et météo</h3>
            <p>Rivages, maisons, ports et balisage&nbsp;: ©&nbsp;${link('https://www.openstreetmap.org/copyright', 'contributeurs OpenStreetMap')} et OpenSeaMap (ODbL). Relief et fonds&nbsp;: ©&nbsp;${link('https://doi.org/10.17183/L3D_BZH_2018_2021', 'Shom - IGN, 2024')}. Rochers et pontons&nbsp;: BD ORTHO et BD TOPO ©&nbsp;IGN (Licence Ouverte 2.0). Météo et marée&nbsp;: ${link('https://open-meteo.com/', 'Open-Meteo')} (CC&nbsp;BY&nbsp;4.0).</p></div>
          <div><h3>Sons et outils</h3>
            <p>Sons du spi et du winch&nbsp;: Joseph Sardin, ${link('https://bigsoundbank.com/', 'BigSoundBank')} (CC0). Moteur 3D three.js et icônes Phosphor (MIT), police Archivo (OFL).</p></div>
          <div><h3>Droits</h3>
            <p>©&nbsp;2026 kevinbdx35, tous droits réservés. Les éléments de tiers gardent leur propre licence. ${link('./licences.txt', 'Lire toutes les licences')}</p></div>
          <div><h3>Éditeur et hébergeur</h3>
            <p>Édité à titre non professionnel par kevinbdx35. ${link('https://github.com/kevinbdx35/-Voiles-de-Quiberon-/issues', 'Écrire un message public')}</p>
            <p>Hébergé par GitHub, Inc., 88 Colin P. Kelly Jr. Street, San Francisco, CA 94107, États-Unis.</p></div>
        </div>
        <p class="dedication">Ce jeu est dédié à Camille, Timothée, Apolline et&nbsp;Victoire.</p>
        <div class="row sticky"><button type="button" class="btn primary" data-back>Retour</button></div>
      </div>`);
  }

  buildPause() {
    const n = this.add('pause', `
      <div class="panel slim">
        <h2>Pause</h2>
        <nav>
          <button type="button" class="btn primary" data-a="resume">Reprendre</button>
          <button type="button" class="btn" data-a="restart">Recommencer</button>
          <button type="button" class="btn" data-go="options">Réglages</button>
          <button type="button" class="btn" data-go="commands">Commandes</button>
          <button type="button" class="btn" data-a="quit">Retour au menu</button>
        </nav>
      </div>`);
    for (const a of ['resume', 'restart', 'quit']) n.querySelector(`[data-a=${a}]`).addEventListener('click', () => this.api[a]());
  }

  get current() {
    return this.stack[this.stack.length - 1] || null;
  }

  sync() {
    for (const [k, n] of Object.entries(this.screens)) {
      const on = k === this.current;
      n.classList.toggle('open', on);
      n.inert = !on;
      n.setAttribute('aria-hidden', !on);
    }
    // Le vent et le moment se règlent dans plusieurs écrans : ils montrent la même valeur.
    for (const k of ['course', 'water', 'time']) for (const b of this.root.querySelectorAll(`[data-seg=${k}] [data-v]`)) b.setAttribute('aria-checked', b.dataset.v === this.store.selection[k]);
    this.showWeather();
    for (const b of this.root.querySelectorAll('[data-boat]')) b.textContent = CLASSES[this.boatClass].name;
    this.showNight();
    this.showRecap();
    this.showHome();
    if (this.current === 'sail') this.drawWaters();
    if (this.current === 'outings') this.showOutings();
    if (this.current === 'logbook') this.showLogbook();
    if (this.current === 'courses') { this.showBests(); this.drawPreviews(); }
    this.showLive();
    this.api.screen(this.current);
  }

  open(name) {
    this.stack.push(name);
    this.from[this.stack.length - 1] = document.activeElement;
    this.sync();
    (this.screens[name].querySelector('.btn.primary') ?? this.screens[name].querySelector('.back'))?.focus({ preventScroll: true });
  }

  back() {
    if (this.stack.length < 2) return false;
    const opener = this.from[this.stack.length - 1];
    this.stack.pop();
    this.sync();
    // Le focus revient sur le bouton qui avait ouvert l'écran, s'il est encore à l'écran.
    if (opener && this.screens[this.current]?.contains(opener)) opener.focus({ preventScroll: true });
    return true;
  }

  close() {
    this.stack = [];
    this.from = [];
    this.sync();
  }

  onKey(e) {
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    if (!this.current || !step || e.target.matches('input')) return;
    const items = [...this.screens[this.current].querySelectorAll('button')];
    const i = items.indexOf(document.activeElement);
    const next = items[(i + step + items.length) % items.length];
    next?.focus();
    e.preventDefault();
  }
}
