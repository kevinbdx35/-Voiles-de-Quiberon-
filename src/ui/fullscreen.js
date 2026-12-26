// Plein écran sur téléphone et tablette : les barres du navigateur mangent sinon une bonne part de l'écran.
import { TOUCH_ONLY } from './dom.js';

const root = document.documentElement;
const request = root.requestFullscreen ?? root.webkitRequestFullscreen;

/** Ouvert depuis l'écran d'accueil, le jeu occupe déjà tout l'écran. */
const installed = () => navigator.standalone === true || matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches;

export const canFill = TOUCH_ONLY && !!request;
/** iPhone sans plein écran pour les pages : seule l'icône d'accueil enlève les barres. */
export const needsIcon = TOUCH_ONLY && !request && !installed();

/** À appeler pendant un appui : les navigateurs refusent sinon. */
export function fillScreen() {
  if (!canFill || installed() || document.fullscreenElement || document.webkitFullscreenElement) return;
  try {
    Promise.resolve(request.call(root, { navigationUI: 'hide' })).catch(() => {});
  } catch { /* refusé : le jeu continue dans la page */ }
}

export function leaveScreen() {
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  else if (document.webkitFullscreenElement) document.webkitExitFullscreen?.();
}
