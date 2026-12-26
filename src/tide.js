// Marée réelle devant Kerbourgnec, d'après les hauteurs horaires d'Open-Meteo. Ne pas utiliser pour naviguer.
import { clamp } from './util.js';

const HOUR = 3600e3;
/** Niveau moyen de la mer au-dessus du zéro des cartes (m) à Port-Haliguen : Shom, Références altimétriques maritimes 2025. */
export const CHART_ZERO = 3.13;
// Plus basse et plus haute mers astronomiques du même tableau (-0,02 m et 5,87 m).
const LOW = -3.15;
const HIGH = 2.74;

export class Tide {
  /** @param heights hauteurs horaires (m), à partir de `first` (ms UTC) ; `offset` : décalage de l'heure locale (ms) */
  constructor(first, heights, offset, skew = 0) {
    this.first = first;
    // Le modèle se réfère au niveau moyen des océans : la moyenne sur deux semaines donne la mi-marée locale.
    const mean = heights.reduce((a, b) => a + b, 0) / heights.length;
    this.heights = heights.map((h) => h - mean);
    this.offset = offset;
    this.skew = skew; // écart entre l'horloge du joueur et celle du service
  }

  /** Niveau de l'eau (m) par rapport à la mi-marée. */
  at(now = Date.now()) {
    const h = this.heights;
    const t = clamp((now + this.skew - this.first) / HOUR, 0, h.length - 1.001);
    const i = Math.floor(t);
    const f = t - i;
    const [a, b, c, d] = [h[Math.max(0, i - 1)], h[i], h[i + 1], h[Math.min(h.length - 1, i + 2)]];
    // Courbe lissée entre deux heures (Catmull-Rom).
    const v = b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
    return clamp(v, LOW, HIGH);
  }

  /** Prochaine pleine ou basse mer : {rising, clock: 'HH:MM', height au-dessus du zéro des cartes}. */
  next(now = Date.now()) {
    const step = 5 * 60e3;
    const rising = this.at(now + step) >= this.at(now);
    let t = now + step;
    while (t < now + 14 * HOUR && this.at(t + step) >= this.at(t) === rising) t += step;
    // Arrondi à dix minutes : le modèle n'est pas plus précis.
    const local = new Date(Math.round((t + this.skew + this.offset) / 600e3) * 600e3);
    return { rising, clock: local.toISOString().slice(11, 16), height: Math.max(0, this.at(t) + CHART_ZERO) };
  }
}

/** Lit la réponse du service, ou renvoie null si la marée manque. */
export function readTide(marine, now = Date.now()) {
  const times = marine?.hourly?.time;
  const heights = marine?.hourly?.sea_level_height_msl;
  if (!Array.isArray(times) || !Array.isArray(heights) || heights.length < 48 || !heights.every(Number.isFinite)) return null;
  const offset = (marine.utc_offset_seconds || 0) * 1000;
  const utc = (text) => Date.parse(`${text}Z`) - offset;
  const first = utc(times[0]);
  const served = utc(marine.current?.time);
  if (!Number.isFinite(first)) return null;
  const skew = Number.isFinite(served) && Math.abs(served - now) > HOUR / 2 ? served - now : 0;
  return new Tide(first, heights, offset, skew);
}

export const tideShort = ({ rising, clock }) => (rising ? `Monte, pleine mer ${clock}` : `Descend, basse mer ${clock}`);
export const tideDetail = ({ rising, clock, height }) =>
  `Marée ${rising ? 'montante, pleine' : 'descendante, basse'} mer vers ${clock} (${height.toFixed(1).replace('.', ',')} m).`;
