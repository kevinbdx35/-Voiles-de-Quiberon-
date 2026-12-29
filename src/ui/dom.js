import pause from '@phosphor-icons/core/assets/bold/pause-bold.svg?raw';
import camera from '@phosphor-icons/core/assets/bold/camera-bold.svg?raw';
import left from '@phosphor-icons/core/assets/bold/arrow-left-bold.svg?raw';
import right from '@phosphor-icons/core/assets/bold/arrow-right-bold.svg?raw';
import up from '@phosphor-icons/core/assets/bold/arrow-up-bold.svg?raw';
import down from '@phosphor-icons/core/assets/bold/arrow-down-bold.svg?raw';
import tack from '@phosphor-icons/core/assets/bold/arrows-clockwise-bold.svg?raw';
import reset from '@phosphor-icons/core/assets/bold/arrow-counter-clockwise-bold.svg?raw';
import nav from '@phosphor-icons/core/assets/fill/navigation-arrow-fill.svg?raw';
import spi from '@phosphor-icons/core/assets/bold/parachute-bold.svg?raw';
import code from '@phosphor-icons/core/assets/bold/sailboat-bold.svg?raw';
import check from '@phosphor-icons/core/assets/bold/check-bold.svg?raw';
import lamp from '@phosphor-icons/core/assets/bold/flashlight-bold.svg?raw';
import wind from '@phosphor-icons/core/assets/bold/wind-bold.svg?raw';
import map from '@phosphor-icons/core/assets/bold/map-trifold-bold.svg?raw';
import flag from '@phosphor-icons/core/assets/bold/flag-checkered-bold.svg?raw';
import gear from '@phosphor-icons/core/assets/bold/gear-six-bold.svg?raw';
import info from '@phosphor-icons/core/assets/bold/info-bold.svg?raw';
import caret from '@phosphor-icons/core/assets/bold/caret-right-bold.svg?raw';

const ICONS = { pause, camera, left, right, up, down, tack, reset, nav, check, wind, spi, code, lamp, boat: code, map, flag, gear, info, caret };

export const icon = (name) => `<span class="icon" aria-hidden="true">${ICONS[name]}</span>`;

// Les consignes s'adaptent à l'appareil : clavier ou écran tactile.
export const TOUCH_ONLY = matchMedia('(hover: none) and (pointer: coarse)').matches;
export const SPI_KEY = TOUCH_ONLY ? 'le bouton spi' : 'G';
export const CODE_KEY = TOUCH_ONLY ? 'le bouton voile' : 'G';
export const LAMP_KEY = TOUCH_ONLY ? 'le bouton lampe' : 'L';
export const POWER_KEY = TOUCH_ONLY ? 'flèche du haut' : 'Z';
export const EASE_KEY = TOUCH_ONLY ? 'flèche du bas' : 'S';
export const RIGHTING = TOUCH_ONLY ? 'la flèche de retour' : 'R';

export function el(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

export const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** N'écrit dans le DOM que si la valeur change. */
export function setText(node, value) {
  if (node.__v !== value) {
    node.__v = value;
    node.textContent = value;
  }
}
