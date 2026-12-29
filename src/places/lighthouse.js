// Vieux phare de Port-Haliguen : son dessin. Données, sources et estimations : lighthouse.data.js. Aucun contact, aucun feu.
import * as THREE from 'three';
import { BASE, DOOR, HEIGHT, PLATFORM, SHAPE, SITE } from './lighthouse.data.js';

// Teintes relevées à l'œil sur la photo.
const STONE = '#9c968a';
const WHITE = '#eceeea';
const GREEN = '#2f5d43';
const GLASS = '#aebfc4';
const ZINC = '#4b504f';
const FOOT = -4.6; // sous les fonds voisins : le pied du soubassement n'est jamais visible

const R = SITE.diameter / 2;
/** Niveaux de la tour (m, par rapport à la mi-marée), du pied au sommet du dôme. */
export const LEVELS = (() => {
  let y = PLATFORM.top;
  const at = {};
  for (const part of ['plinth', 'shaft', 'gallery', 'lantern', 'dome']) at[part] = [y, (y += SHAPE[part].tall * HEIGHT)];
  return at;
})();

/** Soubassement, socle, fût, galerie, lanterne et dôme : [géométrie, teinte, { pos, rot }]. */
export function lighthouseParts() {
  const { x, z } = SITE;
  const parts = [];
  const drum = (r0, r1, y0, y1, tint, sides = 20, turn = 0) => parts.push([new THREE.CylinderGeometry(r1, r0, y1 - y0, sides), tint, { pos: [x, (y0 + y1) / 2, z], rot: [0, turn, 0] }]);
  const around = (a, r, y) => ({ pos: [x + Math.sin(a) * r, y, z + Math.cos(a) * r], rot: [0, a, 0] });
  const { plinth, shaft, gallery, lantern, dome } = LEVELS;
  const [low, high] = SHAPE.shaft.wide.map((k) => k * R);

  drum(BASE.radius + BASE.flare, BASE.radius, FOOT, PLATFORM.top, STONE, 24); // soubassement de raccord
  drum(SHAPE.plinth.wide * R, SHAPE.plinth.wide * R, ...plinth, STONE);
  drum(low, high, ...shaft, WHITE);

  // Galerie : une couronne de pierre en encorbellement, sur des consoles qui laissent voir le fût entre elles.
  const ring = SHAPE.gallery.wide * R;
  const span = gallery[1] - gallery[0];
  const crown = gallery[0] + span * 0.45; // dessous de la couronne
  drum(high, high, gallery[0], crown, WHITE);
  drum(ring, ring, crown, gallery[1], STONE);
  const deep = ring - high;
  const wide = (Math.PI * (ring + high)) / SHAPE.gallery.corbels / 2; // autant de plein que de vide
  for (let k = 0; k < SHAPE.gallery.corbels; k++) {
    const a = (k / SHAPE.gallery.corbels) * Math.PI * 2;
    parts.push([new THREE.BoxGeometry(wide, crown - gallery[0], deep), STONE, around(a, high + deep / 2 - 0.02, (gallery[0] + crown) / 2)]);
  }

  // Lanterne : une allège et un bandeau verts, le vitrage entre les deux.
  const cage = SHAPE.lantern.wide * R;
  const tall = lantern[1] - lantern[0];
  const turn = Math.PI / SHAPE.lantern.sides;
  drum(cage, cage, lantern[0], lantern[0] + tall * 0.3, GREEN, SHAPE.lantern.sides, turn);
  drum(cage - 0.04, cage - 0.04, lantern[0] + tall * 0.3, lantern[1] - tall * 0.12, GLASS, SHAPE.lantern.sides, turn);
  drum(cage + 0.03, cage + 0.03, lantern[1] - tall * 0.12, lantern[1], GREEN, SHAPE.lantern.sides, turn);
  for (let k = 0; k < SHAPE.lantern.sides; k++) { // montants du vitrage, sur les arêtes
    const a = (k / SHAPE.lantern.sides) * Math.PI * 2;
    parts.push([new THREE.BoxGeometry(0.07, tall * 0.58, 0.07), GREEN, around(a, cage - 0.02, lantern[0] + tall * 0.59)]);
  }

  // Dôme : une calotte posée sur la lanterne.
  const cap = new THREE.SphereGeometry(1, 12, 4, 0, Math.PI * 2, 0, Math.PI / 2);
  cap.scale(SHAPE.dome.wide * R, dome[1] - dome[0], SHAPE.dome.wide * R);
  parts.push([cap, ZINC, { pos: [x, dome[0], z] }]);

  // Porte : un encadrement de pierre et un vantail sombre, au pied du fût.
  const a = Math.atan2(DOOR.toward[0] - x, DOOR.toward[1] - z);
  parts.push([new THREE.BoxGeometry(DOOR.wide + 0.5, DOOR.tall + 0.25, 0.3), STONE, around(a, low - 0.06, shaft[0] + (DOOR.tall + 0.25) / 2)]);
  parts.push([new THREE.BoxGeometry(DOOR.wide, DOOR.tall, 0.34), GREEN, around(a, low - 0.06, shaft[0] + DOOR.tall / 2)]);
  return parts;
}
