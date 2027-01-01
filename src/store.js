// Sauvegarde locale, tolérante au mode privé et aux données abîmées.
import { COURSES, DEFAULT_BOAT, GAME_WIND, RACE_BOATS, WIND_LEVELS, waterOf } from './config.js';
import { classOf } from './classes.js';

const KEY = 'ocean-race-3d';

const VERSION = 2;

const DEFAULTS = {
  settings: { quality: 'medium', difficulty: 'normal', guide: true, gusts: true, autoTrim: true, fullscreen: true, helm: 'slider', volumes: { master: 0.7, ambient: 0.6, effects: 0.8 } },
  selection: { course: 'kerbourgnec', water: 'bay', wind: 'medium', level: 'medium', knots: GAME_WIND.start, mode: 'race', time: 'now' },
  boat: DEFAULT_BOAT,
  best: {},
  log: [], // carnet de bord, de la plus récente sortie à la plus ancienne
};

const LOG_MAX = 200;

const merge = (base, over) => {
  if (over === undefined || over === null) return structuredClone(base);
  if (Array.isArray(base)) return Array.isArray(over) ? over.filter((e) => e && typeof e === 'object') : [...base];
  if (typeof base !== 'object') return typeof over === typeof base ? over : base;
  const out = { ...structuredClone(base) };
  for (const k of Object.keys(over)) out[k] = k in base ? merge(base[k], over[k]) : over[k];
  return out;
};

export class Store {
  constructor() {
    let saved = null;
    try {
      saved = JSON.parse(localStorage.getItem(KEY));
    } catch { /* stockage indisponible ou illisible */ }
    // v2 : la voile à livarde devient la voile de série, y compris pour les profils existants.
    if (saved?.boat && !(saved.version >= 2)) saved.boat.sail = DEFAULT_BOAT.sail;
    // Premier bleu du Fusion, trop gris : remplacé par celui des photos.
    if (saved?.boat?.fusionHull === '#a9d8e2') saved.boat.fusionHull = DEFAULT_BOAT.fusionHull;
    Object.assign(this, merge(DEFAULTS, saved && typeof saved === 'object' ? saved : {}));
    this.selection.water = waterOf(this.selection.water);
    // Météo jeu : force des régates (`level`) et force réglée en nœuds (`knots`), toujours valides.
    const { selection: sel } = this;
    if (WIND_LEVELS[sel.wind]) sel.level = sel.wind;
    else if (!WIND_LEVELS[sel.level]) sel.level = DEFAULTS.selection.level;
    sel.knots = Math.min(GAME_WIND.max, Math.max(GAME_WIND.min, Math.round(sel.knots) || GAME_WIND.start));
  }

  save() {
    const { settings, selection, boat, best, log } = this;
    try {
      localStorage.setItem(KEY, JSON.stringify({ version: VERSION, settings, selection, boat, best, log }));
    } catch { /* la partie continue sans sauvegarde */ }
  }

  bestKey(mode, course, wind) {
    return `${mode}:${course}:${wind}`;
  }

  /** Parcours d'un record de régate : sa clé d'origine pour l'Optimist et les séries imposées, une clé par autre bateau admis. */
  raceCourse(course) {
    const cls = COURSES[course]?.cls || !RACE_BOATS.includes(this.boat.type) ? 'optimist' : classOf(this.boat);
    return cls === 'optimist' ? course : `${course}@${cls}`;
  }

  getBest(mode, course, wind) {
    return this.best[this.bestKey(mode, course, wind)] ?? null;
  }

  /** Inscrit une balade au carnet ; renvoie {previous, record} pour ce bateau. */
  logOuting(entry) {
    this.log.unshift(entry);
    this.log.length = Math.min(this.log.length, LOG_MAX);
    const result = entry.done ? this.submit('outing', entry.outing, entry.boat, entry.time) : { previous: null, record: false };
    this.save();
    return result;
  }

  /** Enregistre le temps s'il est meilleur ; renvoie {previous, record}. */
  submit(mode, course, wind, time) {
    const key = this.bestKey(mode, course, wind);
    const previous = this.best[key] ?? null;
    const record = previous === null || time < previous;
    if (record) {
      this.best[key] = time;
      this.save();
    }
    return { previous, record };
  }
}
