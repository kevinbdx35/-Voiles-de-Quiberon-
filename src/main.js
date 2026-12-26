import '@fontsource-variable/archivo/standard.css';
import './styles.css';
import { Game } from './game.js';

const boot = document.getElementById('boot');

function fail(title, detail) {
  boot.classList.remove('done');
  boot.classList.add('error');
  boot.innerHTML = '';
  const h = document.createElement('p');
  h.className = 'boot-title';
  h.textContent = title;
  const p = document.createElement('p');
  p.className = 'boot-text';
  p.textContent = detail;
  const b = document.createElement('button');
  b.className = 'btn primary';
  b.textContent = 'Recharger le jeu';
  b.addEventListener('click', () => location.reload());
  boot.append(h, p, b);
}

function hasWebGL2() {
  try {
    return !!document.createElement('canvas').getContext('webgl2');
  } catch {
    return false;
  }
}

async function launch() {
  if (!hasWebGL2()) {
    fail('WebGL 2 est indisponible', "Activez l'accélération matérielle ou utilisez une version récente de Chrome, Firefox ou Edge.");
    return;
  }
  // Les numéros de voile sont dessinés avec cette police : l'attendre, sans bloquer si elle manque.
  await Promise.race([
    Promise.all([document.fonts.load('800 80px "Archivo Variable"', 'FRA 0123456789'), document.fonts.load('500 16px "Archivo Variable"')]).catch(() => {}),
    new Promise((r) => setTimeout(r, 2500)),
  ]);

  const canvas = document.getElementById('view');
  const game = new Game(canvas, document.getElementById('ui'));
  if (import.meta.env.DEV) window.__game = game;

  let last = performance.now();
  let errors = 0;
  let lost = false;
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    lost = true;
    fail('Affichage 3D interrompu', 'Le pilote graphique a libéré le contexte. Rechargez pour reprendre.');
  });

  const frame = (now) => {
    if (lost) return;
    requestAnimationFrame(frame);
    const dt = Math.max(0, (now - last) / 1000);
    last = now;
    try {
      game.update(dt);
      errors = 0;
    } catch (err) {
      console.error(err);
      // Une erreur isolée ne coupe pas la partie ; une série, si.
      if (++errors > 5) {
        lost = true;
        fail('Le jeu a rencontré une erreur', err?.message || 'Erreur inconnue');
      }
    }
  };
  requestAnimationFrame(frame);
  requestAnimationFrame(() => requestAnimationFrame(() => boot.classList.add('done')));
}

window.addEventListener('unhandledrejection', (e) => console.error('Promesse rejetée', e.reason));
launch().catch((err) => {
  console.error(err);
  fail('Le jeu n\'a pas pu démarrer', err?.message || 'Erreur inconnue');
});
