// Chef d'orchestre : états du jeu, boucle de simulation, caméra et interface.
import * as THREE from 'three';
import { describeMark } from './seamarks.js';
import { FreeSail, freeWaters } from './free.js';
import { COURSES, RACE_BOATS, WATERS, WIND_LEVELS, DIFFICULTIES, COUNTDOWN, KNOT, LIVE_WIND, LIVE_FALLBACK } from './config.js';
import { LiveWeather, conditionsToast, staleText, weatherToast } from './weather.js';
import { lowestSoon, realCourse } from './conditions.js';
import { daySun, isDark } from './sun.js';
import { Showers } from './showers.js';
import { tideShort } from './tide.js';
import { Wind } from './wind.js';
import { Waves } from './waves.js';
import { World } from './scene.js';
import { Boat } from './boat.js';
import { PaddleBoat, isPaddled } from './paddle.js';
import { Buoy, RouteGuide } from './buoy.js';
import { CameraRig, VIEWS } from './camera.js';
import { Controls } from './controls.js';
import { AudioEngine } from './audio.js';
import { Store } from './store.js';
import { Simulation } from './simulation.js';
import { Race, buildCourse, createRacer, startGrid } from './race.js';
import { CLASSES, classOf } from './classes.js';
import { createBoatState, rightBoat, startRighting, speedKnots, toggleSpi } from './physics.js';
import { Opponent } from './ai/opponent.js';
import { PROFILES } from './ai/strategy.js';
import { avoid, steerTo } from './ai/navigation.js';
import { Hud } from './ui/hud.js';
import { fillScreen, leaveScreen } from './ui/fullscreen.js';
import { EASE_KEY, LAMP_KEY, POWER_KEY, RIGHTING, SPI_KEY, CODE_KEY, TOUCH_ONLY } from './ui/dom.js';
import { Menu } from './ui/menu.js';
import { Results } from './ui/results.js';
import { Report } from './ui/report.js';
import { Outing, OUTINGS, OUTING_COURSE } from './outings.js';
import { mastsFrom } from './places/berths.js';
import { inBasin } from './places/basin.js';
import { DEG, clamp, damp, headingOf, lerp, makeRng, smoothstep, wrap } from './util.js';

const INTRO_TIME = 7.5;
const BEACH_INTRO_TIME = 12.5; // l'école, le promeneur, puis le bateau
const OFFLINE = 'Météo réelle indisponible : vent et marée habituels du parcours';
/** Nœuds d'une force du jeu, donnée par son cran ou directement en nœuds. */
const knotsOf = (force) => (typeof force === 'number' ? force : WIND_LEVELS[force].knots);
const fr = (v) => String(Math.round(v * 10) / 10).replace('.', ',');

/** Balade tranquille du bateau affiché derrière les menus. */
class CruisePilot {
  constructor(state, race) {
    this.s = state;
    this.race = race;
    this.side = 1;
  }

  update() {
    const s = this.s;
    const along = s.x * this.race.course.right.x + s.z * this.race.course.right.z;
    if (Math.abs(along) > 95) this.side = Math.sign(along);
    const desired = avoid(s, wrap(s.windDir - this.side * 1.45), [], this.race.course.buoys, { closeAngle: 0.8, berth: 2 }, null);
    s.rudderInput = steerTo(s, desired, 1.6);
    s.sheetTarget = s.optimal;
    if (s.capsized) startRighting(s);
  }
}

const PUDDLE = 2.4; // durée d'un remous de pagaie (s)

export class Game {
  constructor(canvas, root) {
    this.canvas = canvas;
    this.store = new Store();
    this.waves = new Waves();
    this.world = new World(canvas, this.waves, this.store.settings.quality);
    this.rig = new CameraRig(this.world.camera);
    this.audio = new AudioEngine(this.store.settings.volumes);
    this.guide = new RouteGuide();
    this.world.scene.add(this.guide.mesh);
    this.world.hiddenInMirror.push(this.guide.mesh);
    this.boats = [];
    this.buoys = [];
    this.wind = new Wind();
    this.weather = new LiveWeather();
    this.weather.load(); // prêt avant le premier départ
    this.showers = new Showers();
    this.skyKey = '';
    this.state = 'menu';
    this.paused = false;
    this.time = 0;
    this.orbit = 0;
    this.screen = null;
    this.courseKey = '';

    this.controls = new Controls(canvas, (a) => this.action(a));
    this.controls.onDrag = (dx, dy) => {
      if (this.state === 'menu') {
        this.orbit -= dx * 0.008;
        // Le geste est compris : la consigne s'efface.
        if (Math.abs(this.orbit) > 0.25) document.querySelector('.drag-hint')?.classList.add('is-done');
      }
      else this.rig.drag(dx, dy);
    };
    this.controls.onWheel = (d) => this.state !== 'menu' && this.rig.wheel(d);

    this.hud = new Hud(root, (a) => this.action(a));
    this.controls.bindTouch(this.hud.root);
    this.hud.setHelm(this.store.settings.helm);
    this.hud.gusts = this.store.settings.gusts;
    this.results = new Results(root, { onRestart: () => this.start(this.mode), onMenu: () => this.toMenu() });
    this.report = new Report(root, { onRestart: () => this.start('free', this.outing.id), onContinue: () => this.keepSailing(), onMenu: () => this.toMenu() });
    this.menu = new Menu(root, this.store, {
      weather: () => this.weather.load(),
      weatherDown: () => this.weather.down,
      start: (mode, outing) => this.start(mode, outing),
      preview: (what) => this.preview(what),
      setting: (name, key) => this.setting(name, key),
      resume: () => { if (this.store.settings.fullscreen) fillScreen(); this.pause(false); },
      restart: () => this.start(this.mode, this.outing?.id),
      quit: () => this.toMenu(),
      click: () => { this.audio.unlock(); this.audio.play('click'); },
      screen: (name) => { this.screen = name; this.follow(); },
    });

    this.onResize = () => this.world.resize(window.innerWidth, window.innerHeight);
    window.addEventListener('resize', this.onResize);
    this.onResize();
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.pause(true); });
    window.addEventListener('pointerdown', () => this.audio.unlock());
    window.addEventListener('keydown', (e) => {
      this.audio.unlock();
      if (this.state === 'intro' && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); this.skipIntro(); }
    });
    canvas.addEventListener('click', () => this.state === 'intro' && this.skipIntro());
    this.toMenu();
  }

  // --- Mise en place ---

  /**
   * @param windLevel force du jeu : un cran de `WIND_LEVELS`, ou des nœuds
   * @param real conditions réelles : le parcours tourne face au vrai vent. Null derrière les menus et hors ligne.
   */
  setCourse(id, windLevel, free = false, real = null) {
    const base = COURSES[id];
    const def = real ? realCourse(base, { dir: real.dir, level: lowestSoon(real.tide), race: !free }) : base;
    this.course = free ? freeWaters(def) : buildCourse(def);
    const live = real && this.isLive ? real : null; // force, ciel et pluie réels en plus
    this.wind.set(def.windFrom, live?.knots ?? knotsOf(windLevel), live?.puff ?? def.puff);
    this.waves.configure(def.windFrom * DEG, this.wind.strength, live?.chop ?? def.chop, this.wind.gale);
    this.buoys.forEach((b) => b.dispose());
    this.buoys = this.course.buoys.map((info) => {
      const b = new Buoy(info);
      this.world.actors.add(b.group);
      return b;
    });
    const key = `${id}/${def.windFrom}/${def.center ?? ''}`;
    if (this.courseKey !== key) {
      this.world.applyCourse(def);
      this.courseKey = key;
      this.skyKey = '';
    }
    this.setSky(def, live);
    this.setTide(real?.tide ?? null);
  }

  /** Niveau de la mer : marée réelle, ou mi-marée si `tide` est null. */
  setTide(tide, underway = false) {
    const { shore } = this.course;
    this.tide = tide;
    this.tideCheck = this.time;
    this.hud.tide = tide && shore ? tide.label?.() ?? tideShort(tide.next()) : '';
    if (!shore) return;
    shore.tide = tide ? tide.at() : 0;
    this.world.setTide(shore, underway);
  }

  /** Force de vent réglée ; « Météo réelle » a une force de repli pour les courses et le hors-ligne. */
  get windLevel() {
    const { wind } = this.store.selection;
    return WIND_LEVELS[wind] ? wind : LIVE_FALLBACK;
  }

  /**
   * Force de la « Météo jeu » : réglée en nœuds en navigation libre et en balade, par crans en régate.
   * « Météo réelle » sans données réelles retombe sur le cran de repli.
   */
  gameForce(free) {
    const { wind, knots } = this.store.selection;
    return free && wind !== LIVE_WIND ? knots : this.windLevel;
  }

  /**
   * Courant réel à l'endroit d'un bateau, en m/s, ou null. Il ne vaut qu'en météo réelle, comme la force du vent.
   * Le modèle donne une seule valeur pour la baie. Choix de jeu, pas une mesure : il s'efface sur les petits
   * fonds (nul sous 2 m d'eau, entier au-delà de 8 m) et dans l'eau retenue des bassins.
   */
  currentAt(s, out) {
    const c = this.isLive ? this.liveOn?.current : null;
    const { shore, def } = this.course;
    if (!c || !shore) return null;
    const open = smoothstep(2, 8, shore.depth(s.x, s.z));
    if (open <= 0 || inBasin(s.x + def.center[0], s.z + def.center[1])) return null;
    const v = c.knots * KNOT * open;
    out.x = Math.sin(c.to * DEG) * v;
    out.z = -Math.cos(c.to * DEG) * v;
    return out;
  }

  /** La force, le ciel et la pluie réels ne valent que pour la navigation libre, sur le vrai plan d'eau. Le sens du vent et la marée, partout. */
  get isLive() {
    return this.store.selection.wind === LIVE_WIND && this.mode === 'free' && !!this.course.def.place;
  }

  /** La nuit ne vaut qu'en navigation libre et en balade, avec le J/80 : lui seul porte des feux de route. */
  get isNight() {
    return this.state !== 'menu' && this.mode === 'free' && this.dark && this.store.boat.type === 'j80';
  }

  /** Nuit choisie, ou nuit réelle. Fixé au départ : la nuit ne tombe pas d'un coup en pleine sortie. */
  readClock() {
    const { time } = this.store.selection;
    this.dark = time === 'night' || (time === 'now' && isDark());
  }

  setSky(def, weather) {
    this.showers.set(weather);
    this.skyCheck = this.time;
    this.skyWeather = weather;
    const sun = this.state !== 'menu' && this.store.selection.time === 'now' ? daySun() : null;
    const key = `${weather ? `${weather.time}/${weather.dir}/${weather.cloud}/${weather.sky}/${weather.visibility}` : ''}${this.isNight ? '/nuit' : sun ? `/${Math.round(sun.elevation * 2)}/${Math.round(sun.azimuth / 2)}` : ''}`;
    if (key === this.skyKey) return;
    this.world.applySky(def, weather, this.isNight, sun);
    this.skyKey = key;
  }

  /** Pendant une longue sortie, le vent et la marée suivent leur évolution réelle. */
  async refresh() {
    const { race } = this;
    this.liveCheck = this.time;
    const w = await this.weather.load();
    if (w && this.weather.down && race === this.race && this.state === 'racing' && !this.staleTold) {
      this.staleTold = true;
      this.hud.toast(staleText(w), 'warn', 6, 2);
    }
    if (!w || race !== this.race || this.state !== 'racing' || this.liveOn === w) return;
    this.staleTold = false;
    if (!this.outing?.tide) this.tide = w.tide ?? this.tide;
    this.liveOn = w;
    // Une régate garde son vent : ses bouées sont mouillées pour lui.
    if (!race.free) return;
    if (this.isLive) this.setSky(this.course.def, w);
    this.wind.shift(w.dir, this.isLive ? w.knots : this.wind.baseSpeed / KNOT, this.isLive ? w.puff : this.wind.puff);
    if (this.isLive) this.hud.toast(weatherToast(w), 'info', 5, 2);
  }

  /** Navigation libre : à marée basse, le départ recule vers le large pour garder de l'eau sous la dérive. */
  float() {
    const { shore, start } = this.course;
    const s = this.player.state;
    this.setBack = shore.offshore(s.x, s.z, Math.max(1.5, CLASSES[s.cls].draft + 0.8)) - s.x;
    s.x += this.setBack;
    start.center.x += this.setBack;
    this.race.setTide();
    // Partir au près sur l'amure qui mène vers l'eau profonde.
    const depth = (h) => shore.depth(s.x + Math.sin(h) * 60, s.z - Math.cos(h) * 60);
    s.heading = [-0.85, 0.85].map((a) => wrap(this.wind.baseDir + a)).sort((a, b) => depth(b) - depth(a))[0];
  }

  clearBoats() {
    this.boats.forEach((b) => b.dispose());
    this.boats = [];
    this.puddles = [];
    this.world.wake.clear();
  }

  addBoat(look, player) {
    const boat = isPaddled(look) ? new PaddleBoat(look) : new Boat(look, { player });
    this.world.actors.add(boat.group);
    this.world.dim(boat.group);
    boat.trail = this.world.wake.addTrail();
    this.boats.push(boat);
    return boat;
  }

  /** Bateau choisi par le joueur. Les régates et l'entraînement se courent en Optimist ou en Fusion, sauf sur un parcours qui impose sa série. */
  get playerLook() {
    const look = structuredClone(this.store.boat);
    const { cls } = this.course.def;
    // Au menu, le parcours qui impose sa série la montre déjà.
    if (this.state === 'menu' ? cls && this.menu.stack.includes('courses') : this.mode !== 'free') look.type = cls ?? (RACE_BOATS.includes(look.type) ? look.type : 'optimist');
    look.hull = look[`${look.type}Hull`] ?? look.hull;
    return look;
  }

  toMenu() {
    this.state = 'menu';
    this.outing = null;
    this.reportWait = 0; // un bilan en attente ne doit pas s'ouvrir au menu
    this.report.hide();
    this.paused = false;
    this.controls.enabled = false;
    this.controls.release();
    this.hud.show(false);
    this.results.hide();
    this.guide.set(null);
    this.menu.stack = ['home'];
    this.backdrop();
    this.menu.sync();
  }

  /** Au menu, le décor suit le lieu de l'écran ouvert. */
  follow() {
    if (this.state === 'menu' && this.menu.place !== this.course.def.id) this.backdrop();
  }

  /** Lieu et bateau montrés derrière le menu. */
  backdrop() {
    this.setCourse(this.menu.place, this.gameForce(this.menu.current !== 'courses'));
    this.clearBoats();
    const c = this.course.start.center;
    const up = this.course.up;
    const back = this.course.def.menuBack ?? 45;
    const look = this.playerLook;
    const state = createBoatState({ cls: classOf(look), x: c.x - up.x * back, z: c.z - up.z * back, heading: this.wind.dir - 1.45, u: 1.8, boom: -0.6 });
    this.player = createRacer(state, { name: 'Vous', look });
    this.race = new Race(this.course, [this.player]);
    this.sim = new Simulation({ wind: this.wind, race: this.race, pilots: [new CruisePilot(state, this.race)] });
    this.addBoat(look, true);
    this.rig.snap = true;
    this.orbit = 0;
  }

  /** @param outing balade à objectifs (clé d'OUTINGS), en navigation libre ; `settled` : la météo a déjà répondu */
  start(mode = 'race', outing = null, settled = false) {
    if (this.store.settings.fullscreen && !settled) fillScreen();
    this.mode = mode;
    this.state = 'intro';
    this.outing = null;
    this.menu.close();
    this.results.hide();
    this.report.hide();
    this.paused = false;
    const free = mode === 'free';
    const water = WATERS[this.store.selection.water];
    const course = outing ? OUTING_COURSE : free ? water.course : this.store.selection.course;
    const wind = this.windLevel;
    const { difficulty, autoTrim } = this.store.settings;
    const real = this.weather.data;
    this.readClock();
    this.setCourse(course, this.gameForce(free), free, real);
    this.clearBoats();
    this.controls.release();
    this.controls.maneuver = null;
    this.controls.auto = autoTrim;

    const rng = makeRng((Date.now() ^ (performance.now() * 1000)) >>> 0);
    const solo = mode !== 'race';
    const grid = startGrid(this.course, solo ? 1 : 6, rng);
    // Le joueur part au milieu de la ligne, les adversaires autour de lui dans un ordre variable.
    const slot = solo ? 0 : 2;
    const others = grid.filter((_, i) => i !== slot);
    for (let i = others.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [others[i], others[j]] = [others[j], others[i]];
    }
    const look = this.playerLook;
    this.player = createRacer(createBoatState({ cls: classOf(look), ...grid[slot], held: true, windDir: this.wind.dir }), { name: 'Vous', label: '', look });
    const racers = [this.player];
    const profiles = solo ? [] : PROFILES;
    const SPIS = ['white', 'yellow', 'multi', 'blue', 'green']; // spi de chaque adversaire en J/80 ; le joueur garde le rouge
    profiles.forEach((p, i) => {
      const hull = p.hull.toLowerCase() === look.hull.toLowerCase() ? '#7a4fa0' : p.hull;
      const l = { type: look.type, crew: look.crew, spi: look.type === 'j80' ? SPIS[i] : null, hull, number: p.number, numberColor: '#14243a', sail: look.sail, sailor: p.sailor };
      const state = createBoatState({ cls: classOf(l), ...others[i], held: true, windDir: this.wind.dir, power: p.power * DIFFICULTIES[difficulty].power });
      racers.push(createRacer(state, { name: p.name, label: p.label, look: l, profile: p }));
    });
    this.race = new (free ? FreeSail : Race)(this.course, racers, (t, e) => this.onRace(t, e));
    this.setBack = 0;
    if (outing) this.prepareOuting(outing);
    if (real && free && this.course.shore) this.float();
    this.pilots = racers.slice(1).map((r) => new Opponent(r, r.profile, this.race, rng));
    const human = { update: (dt) => this.drive(dt) };
    this.sim = new Simulation({ wind: this.wind, race: this.race, pilots: [human, ...this.pilots], onManeuver: (t, r) => this.onManeuver(t, r), current: (s, out) => this.currentAt(s, out) });
    racers.forEach((r, i) => this.addBoat(r.look, i === 0));

    this.best = this.store.getBest(mode, free ? course : this.store.raceCourse(course), wind);
    this.hud.begin({ race: this.race, player: this.player, mode, best: this.best });
    this.hud.f.windMode.textContent = real && this.isLive ? 'Vent réel' : 'Vent jeu';
    this.hud.f.lamp.hidden = !this.isNight;
    this.setLamp(true);
    this.hud.show(true);
    this.hud.root.classList.add('is-intro');
    this.hud.root.classList.remove('is-paused');
    this.tutorial = mode === 'training' ? createTutorial(this.store.settings.helm) : null;
    this.hud.setTasks(this.tutorial?.view() ?? null);
    this.state = 'intro';
    this.introTime = this.course.def.intro ? BEACH_INTRO_TIME : INTRO_TIME;
    if (this.course.def.intro) this.world.folk?.pause(this.introTime);
    this.clock = 0;
    this.lastCount = null;
    this.guide.set(null);
    this.rig.view = 0;
    this.rig.zoom = 1;
    this.rig.reset(this.player.state.heading);
    this.controls.enabled = false;
    if (outing) this.hud.toast(`${OUTINGS[outing].title} : ${this.outing.brief}`, 'info', this.introTime - 0.5, 1);
    else {
      const place = free ? `Navigation libre : ${water.name}` : this.course.def.name;
      // Le mode de météo s'annonce au départ, avec la force jouée quand elle est réglée.
      const weather = real && this.isLive ? 'Météo réelle' : `Météo jeu, ${fr(this.wind.baseSpeed / KNOT)} nd`;
      this.hud.toast(real ? `${place}. ${weather}. ${conditionsToast(real, !!this.course.shore)}` : `${place}. ${weather}, sens habituel du parcours`, 'info', this.introTime - 0.5, 1);
    }
    this.liveOn = real;
    this.liveCheck = this.time;
    this.reportWait = 0;
    this.awaiting = null;
    if (settled || this.weather.fresh) return;
    // Conditions absentes ou périmées : le départ attend la réponse, puis tout se met en place d'un coup.
    const { race } = this;
    this.awaiting = race;
    this.hud.toast('Lecture du vent et de la marée...', 'info', 7, 1);
    this.weather.load().then((w) => {
      if (this.awaiting === race) this.awaiting = null;
      if (race !== this.race || this.state !== 'intro') return;
      if (!w && !real) return void this.hud.toast(OFFLINE, 'warn', 5, 2);
      const skipped = this.clock >= this.introTime;
      this.start(mode, outing, true);
      if (skipped) this.skipIntro();
      if (this.weather.down) this.hud.toast(staleText(w), 'warn', 6, 2);
    });
  }

  /** Branche la balade sur la sortie, et sa marée si elle en a une. */
  prepareOuting(id) {
    const { shore } = this.course;
    this.outing = new Outing(id, this.race, { knots: this.wind.baseSpeed / KNOT, emit: (t, e) => this.onOuting(t, e) });
    this.race.outing = this.outing;
    const { tide } = this.outing;
    if (tide) {
      // Les bateaux au mouillage prennent d'emblée une place où ils flotteront à basse mer.
      shore.tide = tide.low;
      this.world.setTide(shore, false);
      this.setTide(tide, true);
    }
    this.race.setTide();
  }

  onOuting(type, { outing, passed, next }) {
    if (type === 'outingStep') {
      this.audio.play('mark');
      this.hud.toast(passed.say ?? `${passed.name} : c'est fait. Cap sur : ${next.name}`, 'good', 5, 3);
      return;
    }
    const entry = { ...outing.entry(this.wind.baseSpeed / KNOT), night: this.isNight };
    this.outcome = { entry, ...this.store.logOuting(entry) };
    this.reportWait = 2.6;
    this.audio.play(outing.done ? 'finish' : 'missed');
    this.hud.toast(outing.done ? 'Balade terminée !' : "La mer s'est retirée : trop tard pour rentrer", outing.done ? 'good' : 'warn', 4, 5);
  }

  /** Bilan refermé : la sortie continue en navigation libre. */
  keepSailing() {
    this.report.hide();
    this.paused = false;
    this.controls.enabled = true;
    this.hud.root.classList.remove('is-paused');
  }

  showReport() {
    this.reportWait = 0;
    if (!this.outing) return; // plus de balade en cours : pas de bilan
    this.paused = true;
    this.controls.release();
    this.controls.enabled = false;
    this.hud.toggleChart(false);
    this.hud.root.classList.add('is-paused');
    this.report.show(this.outcome);
  }

  skipIntro() {
    if (this.state === 'intro') this.clock = Math.max(this.clock, this.introTime);
  }

  drive(dt) {
    const s = this.player.state;
    if (this.player.finished) return this.autopilot?.update(dt);
    if (this.state === 'countdown' || this.state === 'intro') {
      s.sheetTarget = 1.25;
      s.rudderInput = this.controls.wantedHelm;
      return;
    }
    this.controls.apply(s, dt);
  }

  // --- Événements ---

  action(name) {
    const s = this.player.state;
    if (name === 'pause') {
      if (this.state === 'menu') return void this.menu.back();
      if (this.results.root.classList.contains('open') || this.report.open) return;
      if (this.paused && this.menu.back()) return;
      this.pause(!this.paused);
      return;
    }
    if (this.paused || this.state === 'menu') return;
    if (name === 'chart') return this.hud.toggleChart();
    if (name === 'camera') return this.hud.toast(`Caméra : ${this.rig.next().label}`, 'info', 1.4, 0);
    if (this.state !== 'racing' || this.player.finished) return;
    if (name === 'trim') {
      this.controls.auto = !this.controls.auto;
      this.store.settings.autoTrim = this.controls.auto;
      this.store.save();
      this.menu.syncTrim();
      s.sheetTarget = s.sheet;
      this.tutorial?.flag('trim');
      if (CLASSES[s.cls].paddle) this.hud.toast(this.controls.auto ? 'Pagaie : allure tranquille sans rien toucher' : `Pagaie : seulement quand vous tenez ${POWER_KEY}`, 'info', 2.4, 0);
      else this.hud.toast(this.controls.auto ? 'Voile : réglage assisté' : 'Voile : réglage manuel (Z borde, S choque)', 'info', 2.4, 0);
    } else if (name === 'tack') {
      const type = this.controls.startManeuver(s);
      if (type) this.hud.toast(type === 'about' ? 'Demi-tour' : type === 'tack' ? 'Virement assisté' : 'Empannage assisté', 'info', 1.8, 0);
    } else if (name === 'spi') this.toggleSpi();
    else if (name === 'lamp') this.setLamp(!this.lampOn);
    else if (name === 'reset') this.rescue();
  }

  setLamp(on) {
    if (!this.isNight) return;
    if (this.state === 'racing') this.audio.play('lamp');
    this.lampOn = on;
    this.hud.f.lamp.setAttribute('aria-pressed', String(on));
  }

  /** Une fois par sortie de nuit : les balises proches sont vraiment sans feu. */
  suggestLamp(dt) {
    if (!this.isNight || this.lampTip) return;
    this.lampWait += dt;
    if (this.lampWait < 9) return;
    this.lampTip = true;
    this.hud.toast(this.course.def.place ? `Les balises proches n'ont pas de feu : cherchez-les à la lampe (${LAMP_KEY})` : `Lampe : ${LAMP_KEY}`, 'info', 6, 1);
  }

  toggleSpi() {
    const done = toggleSpi(this.player.state);
    if (!done) return;
    const { code } = CLASSES[this.player.state.cls].spi;
    this.spiTip = true;
    if (done === 'early') return this.hud.toast(code ? 'Trop près du vent : abattez avant de dérouler le code 0' : "Trop près du vent : abattez avant d'envoyer le spi", 'warn', 3, 2);
    this.hud.toast(code ? (done === 'up' ? 'On déroule le code 0' : 'On roule le code 0') : done === 'up' ? 'On envoie le spi' : 'On affale le spi', 'info', 2, 1);
  }

  /** Rappelle une fois par sortie que le spi peut servir. */
  suggestSpi(dt) {
    const s = this.player.state;
    const good = CLASSES[s.cls].spi && !this.spiTip && !s.capsized && Math.abs(s.twa) > 1.8;
    this.spiWait = good ? this.spiWait + dt : 0;
    if (this.spiWait < 3) return;
    this.spiTip = true;
    this.hud.toast(CLASSES[s.cls].spi.code ? `Bonne allure pour le code 0 : ${CODE_KEY} pour le dérouler` : `Bonne allure pour le spi : ${SPI_KEY} pour l'envoyer`, 'info', 5, 1);
  }

  /** Redresse après un chavirage, ou replace un bateau bloqué à l'écart des obstacles. */
  rescue() {
    const s = this.player.state;
    const was = s.capsized;
    const free = (x, z) => this.course.buoys.every((b) => Math.hypot(b.x - x, b.z - z) > 4)
      && this.race.racers.every((r) => r === this.player || Math.hypot(r.state.x - x, r.state.z - z) > 4.5);
    if (!free(s.x, s.z)) {
      const down = this.course.up;
      search: for (let r = 3; r < 16; r += 2) {
        for (let a = 0; a < 8; a++) {
          const t = (a * Math.PI) / 4;
          const x = s.x - down.x * 2 + Math.cos(t) * r;
          const z = s.z - down.z * 2 + Math.sin(t) * r;
          if (free(x, z)) { s.x = x; s.z = z; break search; }
        }
      }
    }
    if (was) this.audio.play('righting');
    if (was) startRighting(s);
    else rightBoat(s);
    this.controls.maneuver = null;
    this.hud.toastUntil = 0; // remplace l'alerte de chavirage
    const { paddle } = CLASSES[s.cls];
    if (was && paddle) this.hud.toast(paddle.stands ? 'On remonte sur la planche' : 'On retourne le kayak, puis on remonte', 'info', 1.8, 2);
    else this.hud.toast(was ? (CLASSES[s.cls].cat ? 'On tire sur le bout de redressement' : `Appui sur ${CLASSES[s.cls].foil ? 'le foil' : 'la dérive'}, le bateau se redresse`) : 'Bateau replacé', 'info', 1.8, 2);
  }

  pause(v) {
    if (this.state === 'menu' || this.results.root.classList.contains('open') || this.report.open) return;
    if (v === this.paused) return;
    this.paused = v;
    this.controls.release();
    this.controls.enabled = !v;
    this.hud.root.classList.toggle('is-paused', v);
    if (v) this.menu.open('pause');
    else this.menu.close();
  }

  preview(what) {
    if (this.state !== 'menu') return;
    if (what === 'boat') {
      const look = this.playerLook;
      this.player.look = look;
      this.player.state.cls = classOf(look);
      const paddled = this.boats[0] instanceof PaddleBoat;
      if (paddled === isPaddled(look)) this.boats[0].setLook(look);
      else {
        this.clearBoats();
        this.addBoat(look, true);
      }
    } else if (what === 'place') this.follow();
    else {
      const { def } = this.course;
      this.wind.set(def.windFrom, knotsOf(this.gameForce(this.menu.current !== 'courses')), def.puff);
      this.wind.blockers = [this.player.state];
      this.waves.configure(this.wind.baseDir, this.wind.strength, def.chop, this.wind.gale);
    }
  }

  setting(name, key) {
    const s = this.store.settings;
    if (name === 'volume') this.audio.setVolume(key, s.volumes[key]);
    if (name === 'fullscreen') (s.fullscreen ? fillScreen : leaveScreen)();
    if (name === 'gusts') this.hud.gusts = s.gusts;
    if (name === 'helm') this.hud.setHelm(s.helm);
    if (name === 'quality') this.world.setQuality(s.quality);
    if (name === 'autoTrim') this.controls.auto = s.autoTrim;
    if (name === 'guide' && this.state === 'racing') this.showGuide();
    if (name === 'difficulty' && this.race) {
      for (const r of this.race.racers) if (r.profile) r.state.power = r.profile.power * DIFFICULTIES[s.difficulty].power;
    }
  }

  onManeuver(type, r) {
    if (r !== this.player) return;
    if (type === 'capsize') {
      if (this.outing && !this.outing.over) this.outing.capsizes++;
      this.audio.play('splash');
      this.world.spray.burst(r.state.x, 0.4, r.state.z, 60, 2.6);
      const { paddle } = CLASSES[r.state.cls];
      if (paddle) this.hud.toast(`${paddle.stands ? "À l'eau" : 'Le kayak se retourne'} ! Appuyez sur ${RIGHTING} pour remonter`, 'warn', 5, 4);
      else this.hud.toast(`${r.state.pitchpole ? 'Enfournement, les étraves ont plongé' : 'Dessalage'} ! Appuyez sur ${RIGHTING} pour redresser`, 'warn', 5, 4);
      return;
    }
    if (type === 'broach') {
      this.audio.play('broach', r.state.cls);
      this.hud.toast(`Départ au lof ! Choquez en grand (${EASE_KEY}), puis abattez`, 'warn', 5, 4);
      return;
    }
    if (type === 'splash') {
      // Foil décroché : la coque retombe dans l'eau.
      this.audio.play('splash');
      this.world.spray.burst(r.state.x, 0.3, r.state.z, 35, 2.4);
      return;
    }
    this.audio.play(type, r.state.cls);
    this.tutorial?.flag(type);
  }

  onRace(type, e) {
    const mine = e.racer === this.player;
    const near = (r) => Math.hypot(r.state.x - this.player.state.x, r.state.z - this.player.state.z) < 25;
    switch (type) {
      case 'rounded':
        if (!mine) break;
        this.audio.play('mark');
        this.tutorial?.flag('mark');
        this.hud.toast(`${e.step.name} validée. Cap sur : ${e.next.name}`, 'good', 3, 2);
        this.showGuide();
        break;
      case 'missed':
        if (!mine) break;
        this.audio.play('missed');
        this.hud.toast(e.step.kind === 'mark'
          ? `Bouée manquée : revenez la laisser à ${e.step.leave === 'port' ? 'bâbord' : 'tribord'}`
          : !e.back ? `${e.step.name} manquée : revenez passer entre les bouées`
            : `${e.step.name} : on ne remonte pas entre ses marques. Redescendez, puis contournez-en une`, 'warn', 5, 3);
        break;
      case 'penalty':
        if (mine) {
          this.audio.play('penalty');
          this.hud.toast(`Pénalité +${e.seconds} s : ${e.reason.toLowerCase()}`, 'warn', 3.4, 3);
        } else if (near(e.racer)) this.hud.toast(`Pénalité de ${e.seconds} s pour ${e.racer.name}`, 'info', 2.2, 1);
        break;
      case 'collision': {
        const { a, b } = e;
        if (a !== this.player && b !== this.player) break;
        this.audio.play('bump');
        this.world.spray.burst((a.state.x + b.state.x) / 2, 0.3, (a.state.z + b.state.z) / 2, 12 + e.impact * 8, 1.4);
        break;
      }
      case 'bump':
        if (this.outing && !this.outing.over) this.outing.touches++;
        this.audio.play('bump');
        this.hud.toast(e.vessel.name ? `Contact avec la balise ${e.vessel.name}` : 'Contact avec un autre bateau', 'warn', 2.4, 2);
        break;
      case 'berth':
        this.audio.play('bump');
        this.hud.toast(e.sill ? 'Digue submersible du Mané : bassin fermé' : e.shut === 'lane' ? 'Allée fermée' : e.shut === 'link' ? 'Passage fermé' : e.shut === 'end' ? "Fond de l'allée fermé" : e.shut ? 'Emplacement fermé : écartez-vous' : e.moored ? 'Vous touchez un bateau amarré : écartez-vous' : e.dock ? 'Vous touchez un ponton : écartez-vous' : 'Vous touchez un ouvrage du port : écartez-vous', 'warn', 3, 3);
        break;
      case 'buoyHit': {
        const i = this.course.buoys.indexOf(e.buoy);
        const s = e.racer.state;
        this.buoys[i].hit((e.buoy.x - s.x) * 0.6, (e.buoy.z - s.z) * 0.6);
        if (mine) this.audio.play('buoy');
        break;
      }
      case 'outside':
        if (mine) this.hud.toast(this.race.free ? 'Vous vous éloignez trop : faites demi-tour' : 'Vous sortez de la zone de course : faites demi-tour', 'warn', 4, 3);
        break;
      case 'aground':
        if (mine) this.audio.play('aground');
        if (mine && this.outing && !this.outing.over) this.outing.touches++;
        if (mine && this.course.shore?.wall?.(this.player.state.x, this.player.state.z)) this.hud.toast('Vous touchez le môle : écartez-vous', 'warn', 4, 3);
        else if (mine && CLASSES[this.player.state.cls].paddle) this.hud.toast("Plus assez d'eau : regagnez le large", 'warn', 4, 3);
        else if (mine) this.hud.toast(CLASSES[this.player.state.cls].foil ? 'Les foils touchent le fond : gagnez le large' : `La ${CLASSES[this.player.state.cls].keel ? 'quille' : 'dérive'} touche le fond : gagnez le large`, 'warn', 4, 3);
        break;
      case 'finish':
        if (mine) this.onPlayerFinish();
        else if (this.state === 'racing') this.hud.toast(`${e.racer.name} franchit la ligne`, 'info', 2.4, 1);
        break;
      default:
    }
  }

  onPlayerFinish() {
    const p = this.player;
    this.audio.play('finish');
    this.hud.toast("Ligne d'arrivée franchie !", 'good', 4, 5);
    this.guide.set(null);
    this.controls.release();
    this.autopilot = new Opponent(p, PROFILES[1], this.race, makeRng(1));
    this.autopilot.delay = 0;
    const { course } = this.store.selection;
    const wind = this.windLevel;
    const total = p.finishTime + p.penalty;
    this.outcome = this.mode === 'training' ? { previous: null, record: false } : this.store.submit(this.mode, this.store.raceCourse(course), wind, total);
    this.state = 'finished';
    this.clock = 0;
    this.shown = false;
  }

  showGuide() {
    if (this.race.free) return this.guide.set(null);
    const step = this.store.settings.guide && !this.player.finished ? this.course.steps[this.player.step] : null;
    this.guide.set(this.player.started ? step : this.store.settings.guide ? this.course.start : null);
  }

  // --- Boucle ---

  update(dt) {
    dt = Math.min(dt, 0.1);
    this.time += dt;
    const live = !this.paused;
    const step = live ? dt : 0;
    // Une longue sortie suit l'évolution de la vraie météo.
    if (this.state === 'racing' && this.time - this.liveCheck > 660) this.refresh();
    // Le soleil avance pendant la sortie.
    if (this.state === 'racing' && this.time - this.skyCheck > 90) this.setSky(this.course.def, this.skyWeather);
    if (this.tide && this.state === 'racing' && this.time - this.tideCheck > (this.outing?.tide ? 0.4 : 20)) {
      this.setTide(this.tide, true);
      this.race.setTide?.();
    }
    this.waves.update(step);

    this.updateShowers(step);
    if (live) this.advance(dt);
    this.updateCamera(dt);
    this.updateVisuals(step, dt);
    if (this.isNight) this.world.updateNight(step, { s: this.player.state, y: this.boats[0].y, model: this.boats[0].model, group: this.boats[0].group }, this.lampOn);
    if (this.state !== 'menu') this.updateHud(step);
    this.boats[0].sailor.head.visible = !(this.state === 'racing' || this.state === 'countdown') || VIEWS[this.rig.view].id !== 'helm';
    const listener = this.state === 'menu' || this.state === 'intro' ? null : this.player.state;
    const { player: { state: me } } = this;
    const { shore } = this.course;
    // Ressac : d'autant plus fort que l'eau est peu profonde du côté de la plage.
    const near = shore ? clamp(1.15 - Math.max(0, shore.depth(me.x - 60, me.z)) / 3.2, 0, 1) : 0;
    const look = this.world.camera.matrixWorld.elements;
    const yaw = headingOf(-look[8], -look[10]);
    // Ambiance du port : pleine parmi les pontons garnis, éteinte à 450 m, et du côté où ils se trouvent.
    let harbour = null;
    if (this.course.def.place) {
      const [cx, cz] = this.course.def.center;
      const masts = mastsFrom(me.x + cx, me.z + cz);
      const level = 1 - smoothstep(70, 450, masts.distance);
      if (level > 0) harbour = { near: level, pan: Math.sin(headingOf(masts.dx, masts.dz) - yaw) * smoothstep(15, 90, masts.distance) };
    }
    this.audio.update(listener, this.wind, dt, this.paused, { yaw, shore: near, night: this.isNight, coast: !!shore, rain: this.showers.level, harbour });
    this.world.adapt(dt);
    this.world.render(this.focus, this.wind, step);
  }

  /** Pluie et grains de la vraie météo : ils se voient, s'entendent et poussent le bateau. */
  updateShowers(dt) {
    const news = this.showers.update(dt);
    this.wind.squall = this.showers.blow;
    this.world.wet = this.showers.level;
    if (!news || this.state !== 'racing') return;
    if (news === 'over') this.hud.toast('Le grain est passé.', 'info', 3, 1);
    else this.hud.toast(this.showers.push > 1.05 ? 'Grain en approche : le vent va monter' : 'Averse en approche', 'warn', 5, 3);
  }

  advance(dt) {
    this.clock += dt;
    let speed = 1;
    if (this.state === 'intro' && this.clock >= this.introTime && !this.awaiting) {
      this.state = 'countdown';
      this.clock = 0;
      this.hud.root.classList.remove('is-intro');
      this.hud.toastUntil = 0;
      this.rig.reset(this.player.state.heading);
      this.controls.enabled = true;
      this.showGuide();
      if (this.race.free) this.castOff();
    } else if (this.state === 'countdown') {
      const left = Math.ceil(COUNTDOWN - this.clock);
      if (left !== this.lastCount) {
        this.lastCount = left;
        if (left > 0) this.audio.play(left <= 3 ? 'beepHigh' : 'beep');
        this.hud.countdown(left > 0 ? String(left) : 'Partez !');
      }
      if (this.clock >= COUNTDOWN) {
        this.state = 'racing';
        this.clock = 0;
        this.race.start();
        this.audio.play('start');
        const s = this.player.state;
        s.sheetTarget = 0.6;
      }
    } else if (this.state === 'racing') {
      if (this.clock > 1.1) this.hud.countdown('');
      if (this.tutorial?.update(this.player, dt)) {
        this.hud.setTasks(this.tutorial.view());
        this.audio.play('mark');
      }
      if (this.player.dnf) {
        this.player.finishTime = this.race.time;
        this.state = 'finished';
        this.outcome = { previous: null, record: false };
        this.clock = 3;
        this.shown = false;
      }
      if (this.player.started && !this.guideStarted) this.showGuide();
      this.guideStarted = this.player.started;
    } else if (this.state === 'finished') {
      if (this.clock > 3.6 && !this.shown) {
        this.shown = true;
        this.hud.show(false);
        this.controls.enabled = false;
        this.results.show({ race: this.race, player: this.player, mode: this.mode, ...this.outcome });
      }
      // Les derniers concurrents terminent en accéléré pendant l'affichage des résultats.
      if (this.shown && !this.race.done) speed = 8;
      if (this.shown) this.results.update();
    }
    if (this.race.free) {
      this.race.vessels = this.world.vessels();
      this.announceMarks();
      if (this.state === 'racing') {
        this.suggestSpi(dt);
        this.suggestLamp(dt);
      }
    }
    for (let i = 0; i < speed; i++) this.sim.update(dt);
    if (this.reportWait > 0 && (this.reportWait -= dt) <= 0) this.showReport();
  }

  /** Présente la balise dont on s'approche et ce qu'elle signifie. */
  announceMarks() {
    if (this.race.time < 6) return; // laisse lire le message de départ
    const s = this.player.state;
    for (const m of this.course.shore?.marks ?? []) {
      const d = Math.hypot(m.x - s.x, m.z - s.z);
      if (d < 70 && this.announced !== m) {
        this.announced = m;
        this.hud.toast(describeMark(m), 'info', 6, 2);
      } else if (d > 110 && this.announced === m) this.announced = null;
    }
  }

  /** Navigation libre : pas de compte à rebours, on largue et on part. */
  castOff() {
    this.spiTip = false;
    this.spiWait = 0;
    this.lampTip = false;
    this.lampWait = 0;
    this.announced = null;
    this.state = 'racing';
    this.race.start();
    this.player.state.sheetTarget = 0.6;
    const away = this.setBack > 30 ? ' Mer basse, départ au large.' : '';
    if (this.outing) this.hud.toast(`Cap sur : ${this.outing.step.name}. ${this.outing.hint}`, 'info', 6, 1);
    else if (this.isLive && this.liveOn) this.hud.toast(weatherToast(this.liveOn) + away, 'info', 6, 1);
    else if (this.dark && !this.isNight) this.hud.toast(this.store.selection.time === 'now' ? 'Il fait nuit, et seul le J/80 a des feux : vous partez au crépuscule' : 'De nuit, seul le J/80 a des feux : vous partez de jour', 'info', 5, 1);
    else this.hud.toast(CLASSES[this.player.state.cls].paddle ? `${POWER_KEY} : pagayer plus fort. ${EASE_KEY} : freiner et vous stabiliser.${away}` : `Naviguez où vous voulez.${away}`, 'info', 5, 1);
  }

  updateVisuals(step, dt) {
    const contacts = [];
    this.race.racers.forEach((r, i) => {
      const boat = this.boats[i];
      const s = r.state;
      const away = Math.hypot(s.x - this.world.camera.position.x, s.z - this.world.camera.position.z);
      boat.rain = this.showers.level;
      boat.update(s, this.waves, step || 1e-5, away < 40);
      // Un adversaire collé à l'objectif boucherait toute la vue.
      boat.group.visible = i === 0 || away > 2.8 || this.world.camera.position.y > 5;
      if (step) {
        this.world.wake.updateTrail(boat.trail, s, step, boat.model);
        if (boat.dips) this.dip(boat, step);
        else if (away < 45) this.world.spray.bow(s, boat.y, step, this.waves, boat.model.half, boat.model.hullX, boat.model.foilX && s.flight > 0.5 ? boat.model : null);
      }
      const speed = Math.hypot(s.u, s.v);
      const { hullX, wake, beam, half } = boat.model;
      for (const side of hullX ? [-1, 1] : [0]) {
        // Catamaran : une écume par coque, sauf celle qui vole.
        const lifted = side && side === -Math.sign(s.heel) ? 1 - smooth(Math.abs(s.heel), 0.1, 0.24) : 1;
        contacts.push({
          x: s.x + Math.cos(s.heading) * side * (hullX ?? 0), z: s.z + Math.sin(s.heading) * side * (hullX ?? 0), heading: s.heading,
          w: hullX ? 0.5 : 0.98 * (beam / 0.5), l: 1.75 * half, foam: clamp(0.32 + speed * 0.26, 0, 0.92) * (wake.foam ?? 1) * lifted * (boat.model.foilX ? 1 - s.flight : 1), front: clamp(speed / 2, 0, 1) * wake.bow,
        });
      }
    });
    for (const p of this.puddles) contacts.push({ x: p.x, z: p.z, heading: 0, w: 0.2 + p.age * 0.14, l: 0.2 + p.age * 0.14, foam: 0.75 * (1 - p.age / PUDDLE), front: 0.45 });
    for (const b of this.buoys) {
      b.update(this.waves, this.wind.dir, this.wind.speed, this.time, dt);
      contacts.push({ x: b.info.x, z: b.info.z, heading: 0, w: 1.05, l: 1.05, foam: 0.5, front: 0.3 });
    }
    this.world.wake.setContacts(contacts);
    this.guide.update(this.waves, this.time);
  }

  /** Coups de pagaie : quelques gouttes, et un remous qui reste derrière. */
  dip(boat, dt) {
    for (const p of this.puddles) p.age += dt;
    this.puddles = this.puddles.filter((p) => p.age < PUDDLE).slice(-10);
    for (const { x, z, out } of boat.dips) {
      this.world.spray.burst(x, this.waves.height(x, z) + 0.05, z, out ? 2 : 3, 0.55);
      if (out) this.puddles.push({ x, z, age: 0 });
    }
    boat.dips.length = 0;
  }

  updateCamera(dt) {
    const rig = this.rig;
    const s = this.player.state;
    const boat = this.boats[0];
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.focus = s;
    if (this.state === 'menu') {
      const portrait = w < h;
      const close = this.screen === 'customize';
      if (this.screen === 'home') this.orbit = damp(this.orbit, 0, 0.8, dt);
      // Trois quarts avant, côté au vent (équipier et soleil), au ras de l'eau.
      this.menuSide = damp(this.menuSide ?? s.windSide, s.windSide, 0.7, dt);
      const a = s.heading + this.menuSide * 0.9 + this.orbit + Math.sin(this.time * 0.11) * 0.16;
      const k = boat.model.scale;
      const d = (close ? 6 : 6.3) * (portrait ? 1.5 : 1) * k;
      const aim = 1 + (k - 1) * 0.9;
      rig.pose(s.x + Math.sin(a) * d, close ? 1.7 : 1.35, s.z - Math.cos(a) * d, s.x, (close ? 1.35 : 1.3) * aim, s.z, 42, 12, dt);
      if (portrait) rig.frame(0, close ? 0.24 : 0.16, dt, w, h);
      else rig.frame(0.2, 0, dt, w, h);
      return;
    }
    rig.frame(0, 0, dt, w, h);
    if (this.state === 'intro') return this.flyover(dt);
    if (this.state === 'finished') {
      const a = s.heading + 2.5 + this.clock * 0.12;
      rig.pose(s.x + Math.sin(a) * 7.5, 2.1, s.z - Math.cos(a) * 7.5, s.x, 1.1, s.z, 48, 3, dt);
      return;
    }
    rig.follow(boat, s, dt);
  }

  /** Survol du parcours : de la dernière bouée jusqu'aux bateaux sur la ligne. */
  flyover(dt) {
    const k = clamp(this.clock / this.introTime, 0, 1);
    const e = k * k * (3 - 2 * k);
    const c = this.course;
    const far = c.steps.reduce((m, s) => Math.max(m, (s.center.x - c.start.center.x) * c.up.x + (s.center.z - c.start.center.z) * c.up.z), 0);
    const s = this.player.state;
    if (c.def.intro) return this.shoreIntro(c, s, k, dt);
    const along = lerp(far * 0.72, -13, e);
    const side = Math.sin(e * Math.PI) * 26;
    const height = lerp(34, 4.2, e ** 1.3);
    const px = c.start.center.x + c.up.x * along + c.right.x * side;
    const pz = c.start.center.z + c.up.z * along + c.right.z * side;
    const aim = smooth(e, 0.45, 0.95);
    const lx = lerp(c.start.center.x + c.up.x * (far * 1.05 + 30), s.x + c.up.x * 6, aim);
    const lz = lerp(c.start.center.z + c.up.z * (far * 1.05 + 30), s.z + c.up.z * 6, aim);
    this.rig.pose(px, height, pz, lx, 1, lz, 52, 5, dt);
    this.focus = k > 0.5 ? s : { x: px, z: pz };
  }

  /** Ouverture depuis la plage : l'école de voile, le promeneur au sac jaune, puis la flotte sur la ligne. */
  shoreIntro(c, s, k, dt) {
    const { from, look } = c.def.intro;
    const [cx, cz] = c.def.center;
    const ground = (x, z) => -c.shore.depth(x, z);
    const man = this.world.folk.stroller;
    const [mx, mz] = [man.x - cx, man.z - cz];
    const a = { x: from[0] - cx, z: from[1] - cz };
    const m = { x: mx - 5, z: mz - 4.2 };
    // Arrivée derrière le bateau, là où la vue de poursuite prend le relais.
    const size = this.boats[0].model.scale;
    const back = 5 + 4 * size;
    const b = { x: s.x - Math.sin(s.heading) * back, y: 1.8 + 1.5 * size, z: s.z + Math.cos(s.heading) * back };
    a.y = ground(a.x, a.z) + from[2];
    m.y = ground(m.x, m.z) + 2.5;
    // Deux élans qui se chevauchent : descente vers le promeneur, puis départ au large.
    const near = smooth(k, 0, 0.42);
    const away = smooth(k, 0.46, 1);
    const at = (axis) => lerp(a[axis], m[axis], near);
    const [px, py, pz] = ['x', 'y', 'z'].map((axis) => at(axis) + (b[axis] - m[axis]) * away);
    const toMan = smooth(k, 0.1, 0.32);
    const toBoat = smooth(k, 0.52, 0.86);
    const turn = (yaw, goal, t) => yaw + wrap(goal - yaw) * t;
    const school = headingOf(look[0] - from[0], look[1] - from[1]);
    const beach = turn(school, headingOf(mx - at('x'), mz - at('z')), toMan);
    const yaw = turn(beach, s.heading, toBoat);
    const tilt = lerp((from[2] - look[2]) / Math.hypot(look[0] - from[0], look[1] - from[1]), (at('y') - ground(mx, mz) - 1.1) / Math.hypot(mx - at('x'), mz - at('z')), toMan);
    const drop = lerp(tilt, 0.17, toBoat);
    this.rig.pose(px, py, pz, px + Math.sin(yaw) * 20, py - drop * 20, pz - Math.cos(yaw) * 20, 52, 5, dt);
    this.focus = k > 0.6 ? s : { x: px, z: pz };
  }

  updateHud(dt) {
    const p = this.player;
    const target = this.race.target(p, 3.4);
    let marker = null;
    const goal = this.outing && !this.outing.over ? this.race.goal : null;
    if (!p.finished && (goal || !this.race.free) && this.state !== 'intro') {
      const c = goal ?? (p.started ? this.course.steps[p.step].center : this.course.start.center);
      const v = new THREE.Vector3(c.x, goal ? 6.6 : 3.4, c.z).project(this.world.camera);
      if (v.z < 1 && Math.abs(v.x) < 0.97 && Math.abs(v.y) < 0.9) {
        marker = { x: (v.x * 0.5 + 0.5) * window.innerWidth, y: (-v.y * 0.5 + 0.5) * window.innerHeight };
      }
    }
    this.hud.update(dt, { wind: this.wind, auto: this.controls.auto, target, marker, guide: this.store.settings.guide });
  }
}

const smooth = (v, a, b) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Exercices de l'entraînement, validés par ce que fait réellement le bateau. */
function createTutorial(helm) {
  const key = (keyboard, touch) => (TOUCH_ONLY ? touch : keyboard);
  const tasks = [
    { id: 'speed', text: `Gardez ${key('Z', '↑')} enfoncé et dépassez 3 nœuds` },
    { id: 'turn', text: `Tournez avec ${key('Q et D', helm === 'arrows' ? '← et →' : 'la barre jaune')}` },
    { id: 'tack', text: key('Virez de bord avec Espace', 'Virez de bord avec la double flèche') },
    { id: 'mark', text: 'Passez la première porte' },
    { id: 'gybe', text: 'Empannez au vent arrière' },
    ...(TOUCH_ONLY ? [] : [{ id: 'trim', text: 'Essayez le réglage manuel avec E' }]),
  ];
  const flags = new Set();
  let turned = 0;
  let last = null;
  return {
    flag: (id) => flags.add(id),
    update({ state: s }, dt) {
      if (speedKnots(s) > 3) flags.add('speed');
      if (last !== null) turned += Math.abs(wrap(s.heading - last));
      last = s.heading;
      if (turned > 0.9) flags.add('turn');
      let changed = false;
      for (const t of tasks) if (!t.done && flags.has(t.id)) { t.done = true; changed = true; }
      return changed;
    },
    view() {
      const now = tasks.find((t) => !t.done);
      return tasks.map((t) => ({ ...t, now: t === now }));
    },
  };
}

export { VIEWS };
