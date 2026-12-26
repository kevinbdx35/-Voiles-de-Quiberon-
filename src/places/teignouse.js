// Phare de la Teignouse (1845), à l'horizon au sud-est : tour ronde blanche sur sa maison de gardien
// circulaire, galerie et sommet rouges, îlot rocheux. Vraie direction ; comme les côtes lointaines,
// il est rapproché, et agrandi pour rester lisible à l'écran.
import * as THREE from 'three';
import { Builder } from '../geometry.js';
import { hazeMaterial } from '../haze.js';
import { makeRng } from '../util.js';

const SIZE = 4; // agrandissement
const FOCUS = 20; // feu à 20 m au-dessus de la mer
export const TEIGNOUSE = { name: 'La Teignouse', x: 6107, z: 6261, light: FOCUS * SIZE };

/** @param at position dans le décor, @returns maillage dans le repère du lieu */
export function createTeignouse(sky, [x, z]) {
  const b = new Builder();
  const drum = (r0, r1, y0, y1, color, sides = 20) => b.add(new THREE.CylinderGeometry(r1, r0, y1 - y0, sides), color, { pos: [0, (y0 + y1) / 2, 0] });
  const white = '#e6e8e6';
  const red = '#c22a22';
  // Proportions relevées sur photo. Îlot : un socle de granit et une traînée de roches basses.
  const rng = makeRng(61);
  const stone = new THREE.DodecahedronGeometry(1, 0);
  const tints = ['#6b6255', '#7a7062', '#575047'];
  const rock = (px, pz, s) => b.add(stone, tints[(rng() * 3) | 0], { pos: [px, s * 0.15, pz], rot: [rng() * 3, rng() * 3, rng() * 3], scale: [s * 1.3, s * 0.85, s] });
  b.add(new THREE.CylinderGeometry(6, 12, 6.4, 9), tints[0], { pos: [0, 1.9, 0] });
  for (let i = 0; i < 18; i++) {
    const a = rng() * 6.28;
    const d = 6 + rng() * 7;
    rock(Math.sin(a) * d, Math.cos(a) * d, 4.6 - d * 0.2 + rng());
  }
  for (let i = 0; i < 7; i++) rock(14 + i * 1.9, -6 - i * 1.2, 1.3 + rng());
  drum(4.8, 4.6, 4.5, 8.2, white);
  drum(4.8, 4.8, 8.2, 8.5, '#e4e1d8');
  drum(4.6, 4.6, 8.5, 12.1, white);
  drum(4.85, 4.85, 12.1, 12.7, '#ece9e0');
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    b.add(new THREE.BoxGeometry(0.8, 1.6, 0.3), '#59626a', { pos: [Math.sin(a) * 4.55, 10.2, Math.cos(a) * 4.55], rot: [0, a, 0] });
  }
  drum(1.35, 1.2, 12.6, 17.8, white);
  drum(1.3, 1.8, 17.8, 18.5, white);
  drum(1.8, 1.8, 18.5, 19.6, red, 12);
  drum(1.1, 0.7, 19.6, 21.2, red);
  drum(0.35, 0.2, 21.2, 24, red, 6);
  const material = hazeMaterial(sky, { flatShading: true });
  // Par temps clair, un phare blanc se distingue plus loin que la côte ; la brume et la pluie le cachent quand même.
  const compile = material.onBeforeCompile;
  material.onBeforeCompile = (sh) => {
    compile(sh);
    sh.fragmentShader = sh.fragmentShader.replace('vHazeDist * 0.00036', 'vHazeDist * 0.00008');
  };
  material.customProgramCacheKey = () => 'haze-far-light';
  const mesh = new THREE.Mesh(b.build(), material);
  mesh.position.set(x, 0, z);
  mesh.scale.setScalar(SIZE);
  return mesh;
}
