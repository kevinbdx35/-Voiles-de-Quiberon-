// Météo réelle à Kerbourgnec, par Open-Meteo (modèles de prévision, CC BY 4.0, sans clé,
// usage non commercial). Rien n'est envoyé d'autre que la position fixe du plan d'eau.
import { GUST_GAIN, GUST_PEAK } from './wind.js';
import { DEG, clamp, lerp } from './util.js';
import { readTide, tideDetail } from './tide.js';

const FORECAST = 'https://api.open-meteo.com/v1/forecast?latitude=47.514&longitude=-3.115&cell_selection=sea&wind_speed_unit=kn&timezone=Europe%2FParis&current=temperature_2m,wind_speed_10m,wind_direction_10m,wind_gusts_10m,cloud_cover,weather_code,precipitation,visibility';
const MARINE = 'https://marine-api.open-meteo.com/v1/marine?latitude=47.52&longitude=-3.08&timezone=Europe%2FParis&wind_speed_unit=kn&current=wave_height,ocean_current_velocity,ocean_current_direction&hourly=sea_level_height_msl&past_days=7&forecast_days=7';
const FRESH = 10 * 60 * 1000; // les données changent tous les quarts d'heure
const TIMEOUT = 7000;

const PUFF_GUST = GUST_GAIN * GUST_PEAK; // amplitude des rafales du jeu
// Limite du modèle de risées : au-delà, les accalmies entre deux risées tomberaient trop bas.
// Les rafales jouées atteignent donc au plus 2,1 fois le vent moyen.
const PUFF_MAX = 4;

export const SOURCE = 'Open-Meteo';
const POINTS = ['de nord', 'de nord-est', "d'est", 'de sud-est', 'de sud', 'de sud-ouest', "d'ouest", 'de nord-ouest'];
export const windFromText = (deg) => POINTS[Math.round((((deg % 360) + 360) % 360) / 45) % 8];

const TOWARDS = ['au nord', 'au nord-est', "à l'est", 'au sud-est', 'au sud', 'au sud-ouest', "à l'ouest", 'au nord-ouest'];
const IN_KNOTS = { kn: 1, 'km/h': 1 / 1.852, 'm/s': 1 / 0.5144 };

/**
 * Courant de surface du modèle (marée, vent et vagues réunis), sur une maille d'environ 9 km : une seule valeur
 * pour tout le plan d'eau. `to` est la direction vers laquelle il porte, en degrés. Null s'il manque.
 */
function readCurrent(marine) {
  const [v, to] = [marine?.current?.ocean_current_velocity, marine?.current?.ocean_current_direction];
  const unit = IN_KNOTS[marine?.current_units?.ocean_current_velocity];
  return Number.isFinite(v) && Number.isFinite(to) && unit ? { knots: Math.max(0, v) * unit, to } : null;
}
const currentText = (w) => (w.current?.knots >= 0.1 ? ` Courant ${w.current.knots.toFixed(1).replace('.', ',')} nd portant ${TOWARDS[Math.round((((w.current.to % 360) + 360) % 360) / 45) % 8]}.` : '');

const SNOW = (code) => (code >= 71 && code <= 77) || code === 85 || code === 86;

/** Pluie en mm/h : la quantité du dernier quart d'heure, avec un minimum quand le temps est annoncé pluvieux. */
function rainRate(c, code) {
  if (SNOW(code)) return 0;
  const span = c.interval > 0 ? c.interval : 900;
  const measured = Number.isFinite(c.precipitation) ? (Math.max(0, c.precipitation) * 3600) / span : 0;
  return Math.max(measured, code >= 95 ? 5 : code >= 80 ? 2 : code >= 61 ? 1 : code >= 51 ? 0.3 : 0);
}

function skyText(code, cloud) {
  if (code >= 95) return 'orage';
  if (SNOW(code)) return 'neige';
  if (code >= 80) return 'averses';
  if (code >= 51) return 'pluie';
  if (code >= 45) return 'brouillard';
  if (cloud > 85) return 'couvert';
  if (cloud > 50) return 'nuageux';
  return cloud > 15 ? 'éclaircies' : 'grand beau';
}

/** Traduit les réponses du service en conditions de jeu. Lève une erreur si le vent manque. */
export function readWeather(forecast, marine) {
  const c = forecast?.current;
  const [knots, dir] = [c?.wind_speed_10m, c?.wind_direction_10m];
  if (!Number.isFinite(knots) || !Number.isFinite(dir) || typeof c.time !== 'string') throw new Error('réponse météo incomplète');
  const num = (v, or) => (Number.isFinite(v) ? v : or);
  const gust = Math.max(knots, num(c.wind_gusts_10m, knots * 1.3));
  const cloud = num(c.cloud_cover, 50);
  const code = num(c.weather_code, 0);
  const rain = rainRate(c, code);
  const showers = rain > 0 && code >= 80;
  // Le brouillard annoncé sans mesure de visibilité est joué à 700 m.
  const visibility = Math.max(200, num(c.visibility, code === 45 || code === 48 ? 700 : 20000));
  const waves = num(marine?.current?.wave_height, null);

  // Le vent moyen est joué tel quel, sans plafond ni plancher. Les rafales annoncées sont atteintes
  // par les risées ; sous un temps à grains, le grain et les risées se les partagent.
  const ratio = gust / Math.max(knots, 1);
  const squall = showers ? clamp(Math.sqrt(ratio), 1, 1.6) : 1;
  const puff = clamp((ratio / squall - 1.1) / PUFF_GUST, 0.5, PUFF_MAX);
  // La plage regarde l'est : le vent de terre laisse l'eau plate, le vent du large lève le clapot.
  const onshore = 0.5 + 0.5 * Math.cos((dir - 98) * DEG);
  return {
    time: c.time.slice(11, 16),
    dir, knots, gust, cloud, waves,
    temp: num(c.temperature_2m, null),
    sky: skyText(code, cloud),
    rain, showers, visibility,
    tide: readTide(marine),
    current: readCurrent(marine),
    puff, squall,
    chop: clamp((0.6 + 0.35 * (waves ?? 0.6)) * lerp(0.65, 1, onshore), 0.5, 1.6),
    gray: clamp(((cloud - 45) / 55) * 0.8 + (code >= 45 ? 0.2 : 0), 0, 1),
  };
}

const n = (v) => Math.round(v);
const windText = (w) => `${n(w.knots)} nd ${windFromText(w.dir)}, rafales ${n(w.gust)}`;

/** Résumé court, affiché au départ. */
export const weatherToast = (w) => `Météo de ${w.time} : ${windText(w)}${w.rain ? `, ${w.sky}` : w.visibility < 2000 ? ', visibilité réduite' : ''}.${currentText(w)}`;
/** Sens du vent et marée, valables dans tous les modes. `sea` : le parcours est sur le vrai plan d'eau. */
export const conditionsText = (w, sea) => `Vent réel ${windFromText(w.dir)}.${sea && w.tide ? ` ${tideDetail(w.tide.next())}` : ''}`;
export const conditionsToast = (w, sea) => (sea && w.tide ? `Vent réel ${windFromText(w.dir)}, mer ${w.tide.next().rising ? 'montante' : 'descendante'}` : `Vent réel ${windFromText(w.dir)}`);
/** Résumé complet, affiché dans le menu. */
export const weatherDetail = (w) => {
  const more = [w.sky[0].toUpperCase() + w.sky.slice(1)];
  if (w.rain) more[0] += ` (${w.rain < 1 ? 'moins de 1' : n(w.rain)} mm/h)`;
  if (w.visibility < 5000) more.push(`visibilité ${w.visibility < 1000 ? `${n(w.visibility / 50) * 50} m` : `${(w.visibility / 1000).toFixed(1).replace('.', ',')} km`}`);
  if (w.temp !== null) more.push(`${n(w.temp)} °C`);
  if (w.waves !== null) more.push(`vagues ${w.waves.toFixed(1).replace('.', ',')} m au large`);
  return `Données de ${w.time}, source ${SOURCE}. Vent moyen ${n(w.knots)} nd ${windFromText(w.dir)} (${n(w.dir)}°), rafales ${n(w.gust)} nd. ${more.join(', ')}.${w.tide ? ` ${tideDetail(w.tide.next())}` : ''}${currentText(w)}`;
};
/** Service injoignable : ce qui est montré date de la dernière lecture réussie. */
export const staleText = (w) => `Service météo injoignable : dernières données connues, de ${w.time}.`;

async function getJson(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT), credentials: 'omit', referrerPolicy: 'no-referrer' });
  if (!r.ok) throw new Error(`météo : HTTP ${r.status}`);
  return r.json();
}

export class LiveWeather {
  constructor() {
    this.data = null;
    this.stamp = 0;
    this.pending = null;
    this.down = false; // dernière lecture échouée
  }

  get fresh() {
    return this.data !== null && Date.now() - this.stamp < FRESH;
  }

  /**
   * Conditions du moment. Service injoignable : les dernières lues, avec `down` à vrai, pour garder
   * le dernier sens du vent valide ; null si rien n'a jamais été lu.
   */
  load() {
    if (this.fresh) return Promise.resolve(this.data);
    // Les vagues sont un plus : leur absence ne doit pas priver du vent.
    this.pending ??= Promise.all([getJson(FORECAST), getJson(MARINE).catch(() => null)])
      .then(([f, m]) => {
        this.data = readWeather(f, m);
        this.stamp = Date.now();
        this.down = false;
        return this.data;
      })
      .catch(() => { this.down = true; return this.data; })
      .finally(() => { this.pending = null; });
    return this.pending;
  }
}
