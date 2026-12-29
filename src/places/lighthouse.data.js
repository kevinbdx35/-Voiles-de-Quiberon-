// Vieux phare de Port-Haliguen, au bout du môle du vieux port. Décor seul : ni contact, ni feu.
// Mètres, x vers l'est, z vers le sud, origine sur l'école de voile de Kerbourgnec ; altitudes par rapport au niveau moyen de la mer.
// Ne pas utiliser pour naviguer.

/** Origine des données. */
export const SOURCES = {
  osm: 'OpenStreetMap, extrait du 29 décembre 2026, chemin 365915823 « Ancien phare » : emprise ronde, sans hauteur',
  litto3d: 'Litto3D, modèle à 1 m (Shom - IGN) : la plate-forme au pied de la tour',
  photo: 'Une photo prise du ponton du vieux port, fournie par le propriétaire du jeu, non datée : aspect et proportions',
  web: 'Hauteur publiée par un miroir de Wikipédia, sans notice officielle retrouvée',
};

/** Niveaux de fiabilité, du plus sûr au moins sûr. */
export const TRUST = {
  documented: 'publié par une source cartographique',
  measured: 'lu dans le relevé à 1 m',
  observed: 'vu sur une seule photo, sans échelle',
  estimated: 'ordre de grandeur, à ne pas présenter comme une mesure',
};

/** Position et emprise au sol. */
export const SITE = {
  x: 1920.1, z: 3060.7, // centre de l'emprise
  diameter: 3.2, // de la tour à son pied, à 0,5 m près
  sources: ['osm'],
  trust: 'documented',
};

/** Plate-forme qui porte la tour : 4,0 à 4,1 m sur une tache d'environ 3 m sur 4, sous l'emprise. */
export const PLATFORM = { top: 4.0, sources: ['litto3d'], trust: 'measured' };

/**
 * Hauteur de la tour (m), du pied au sommet du dôme. ESTIMÉE : valeur publiée non confirmée, et rien ne dit qu'elle s'arrête au dôme.
 * Toute la forme en découle : la corriger ici suffit.
 */
export const HEIGHT = 12;
export const HEIGHT_TRUST = { sources: ['web'], trust: 'estimated' };

/**
 * Proportions lues sur la photo. `tall` : part de la hauteur, du pied au sommet du dôme. `wide` : diamètre rapporté à celui du pied.
 * Sur la photo la tour est 4,3 fois plus haute que large ; avec 12 m et 3,2 m elle l'est 3,75 fois : elle est dessinée un peu plus trapue.
 */
export const SHAPE = {
  plinth: { tall: 0.06, wide: 1.08 }, // socle bas en pierre
  shaft: { tall: 0.6, wide: [1, 0.84] }, // fût blanc, du pied au sommet
  gallery: { tall: 0.17, wide: 1.18, corbels: 12 }, // couronne de pierre portée par des consoles ; leur nombre est estimé
  lantern: { tall: 0.11, wide: 0.6, sides: 8 }, // lanterne verte vitrée ; le nombre de pans est estimé
  dome: { tall: 0.06, wide: 0.66 },
  sources: ['photo'],
  trust: 'observed',
};

/**
 * Soubassement de raccord. Le dessin du môle s'effile avant le phare et n'est qu'à 1,5 m sous son centre :
 * ce massif de pierre porte la tour à la hauteur mesurée, sans toucher ni au môle, ni au relief.
 * Son rayon est ESTIMÉ, juste assez grand pour rejoindre le haut du môle dessiné ; la plate-forme réelle est plus petite.
 */
export const BASE = { radius: 2.6, flare: 0.4, trust: 'estimated' };

/** Côté de la porte : vers le haut des marches qui montent du môle (OpenStreetMap, chemin 1311813904). Sa taille est estimée. */
export const DOOR = { toward: [1920.9, 3062.1], wide: 0.9, tall: 2.1, sources: ['osm', 'photo'], trust: 'estimated' };
