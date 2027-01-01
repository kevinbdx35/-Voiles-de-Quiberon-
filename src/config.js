// Constantes partagées par la simulation et le rendu.

export const KNOT = 0.5144; // m/s

// Les forces sont calculées à l'échelle réelle d'un Optimist (3 à 6 nœuds), mais
// les distances parcourues sont accélérées pour garder un rythme de jeu soutenu.
export const SPEED_SCALE = 1.75;

export const RACE_RADIUS = 250; // rayon de la zone de course (m)
export const COUNTDOWN = 10; // s
export const MAX_RACE_TIME = 15 * 60; // s

export const WIND_LEVELS = {
  light: { label: 'Petite brise', knots: 8 },
  medium: { label: 'Jolie brise', knots: 12 },
  strong: { label: 'Bonne brise', knots: 16.5 },
};

/** Bateaux admis aux régates sans série imposée : toute la flotte prend celui du joueur. */
export const RACE_BOATS = ['optimist', 'fusion'];

/** Épreuves de « Régater ». La navigation libre a sa propre entrée au menu. */
export const EVENTS = { race: 'Course', trial: 'Contre-la-montre', training: 'Entraînement' };
/** Épreuve à proposer pour un mode sauvegardé : un ancien profil peut dire « free », ou n'importe quoi. */
export const eventOf = (mode) => (Object.hasOwn(EVENTS, mode) ? mode : 'race');

/** Vent « Météo réelle » : navigation libre dans la Baie de Quiberon. Partout ailleurs, `LIVE_FALLBACK` s'applique. */
export const LIVE_WIND = 'live';
export const LIVE_FALLBACK = 'medium';
/** « Météo jeu » : la force se règle, en nœuds, en navigation libre et en balade ; le sens du vent reste le vrai. */
export const GAME_WIND = { min: 5, max: 25, start: 12 };

export const DIFFICULTIES = {
  easy: { label: 'Découverte', power: 0.86 },
  normal: { label: 'Club', power: 0.95 },
  hard: { label: 'Championnat', power: 1.02 },
};

// Coordonnées de parcours : [right, up] en mètres, "up" pointant au vent.
// `place` situe le parcours dans un lieu réel : `center` est la position de son centre par
// rapport à l'école de voile (est, sud, en mètres), comme `beyond.at`.
export const COURSES = {
  kerbourgnec: {
    id: 'kerbourgnec',
    name: 'École de Kerbourgnec',
    summary: 'Saint-Pierre-Quiberon : départ devant la plage, face au vent du jour.',
    place: 'kerbourgnec',
    center: [262, -34],
    freeRadius: 1650,
    beyond: { at: [2050, 1950], radius: 1350 }, // second plan d'eau, jusqu'à Port-Haliguen : en navigation libre, il s'ajoute au premier
    windFrom: 98,
    puff: 0.7,
    sun: { azimuth: 40, elevation: 36 },
    sky: 'brittany',
    intro: { from: [30, -36, 7], look: [2, -1, 3.5] }, // hauteurs au-dessus du sol
    menuBack: 26,
    fleet: [[-62, 22], [-250, 170, 55], [90, 330, 60], [-420, 420, 110]],
    start: { y: -8, half: 21 },
    steps: [
      { kind: 'gate', name: 'Porte 1', at: [0, 42], half: 13, color: 'yellow' },
      { kind: 'mark', name: 'Bouée au vent', at: [4, 122], leave: 'port', color: 'red' },
      { kind: 'mark', name: 'Bouée de largue', at: [-66, 68], leave: 'port', color: 'yellow' },
      { kind: 'mark', name: 'Bouée de la plage', at: [0, 14], leave: 'port', color: 'red' },
    ],
    finish: { at: [34, 84], half: 11, up: true },
  },
  baie: {
    id: 'baie',
    name: 'Baie de Quiberon',
    summary: 'Devant la plage, un parcours plus long, avec deux remontées au vent.',
    place: 'kerbourgnec',
    center: [262, -30],
    windFrom: 266,
    puff: 1.45,
    chop: 0.6,
    sun: { azimuth: -62, elevation: 33 },
    sky: 'brittany',
    fleet: [[62, 70], [260, -60, 60], [-60, -260, 70], [330, -330, 120]],
    start: { y: -8, half: 21 },
    steps: [
      { kind: 'gate', name: 'Porte 1', at: [0, 48], half: 13, color: 'yellow' },
      { kind: 'mark', name: 'Bouée au vent', at: [8, 172], leave: 'port', color: 'red' },
      { kind: 'mark', name: 'Bouée de largue', at: [-92, 92], leave: 'port', color: 'yellow' },
      { kind: 'mark', name: 'Bouée sous le vent', at: [0, 16], leave: 'port', color: 'red' },
      { kind: 'mark', name: 'Bouée au vent, tour 2', at: [8, 172], leave: 'port', color: 'red' },
    ],
    finish: { at: [-42, 62], half: 11 },
  },
  triangle: {
    id: 'triangle',
    name: 'Triangle de la baie',
    summary: 'Le parcours olympique : un bord de près, deux bords de largue, arrivée au vent.',
    windFrom: 20,
    sun: { azimuth: -48, elevation: 34 },
    sky: 'day',
    start: { y: -8, half: 21 },
    steps: [
      { kind: 'gate', name: 'Porte 1', at: [0, 48], half: 13, color: 'yellow' },
      { kind: 'mark', name: 'Bouée au vent', at: [0, 165], leave: 'port', color: 'red' },
      { kind: 'mark', name: 'Bouée de largue', at: [-88, 84], leave: 'port', color: 'yellow' },
      { kind: 'mark', name: 'Bouée sous le vent', at: [0, 16], leave: 'port', color: 'red' },
    ],
    finish: { at: [34, 118], half: 11, up: true },
  },
  sprint: {
    id: 'sprint',
    name: 'Sprint du chenal',
    summary: 'Montée au vent, descente au portant. Court et sans pardon au départ.',
    windFrom: 335,
    sun: { azimuth: -62, elevation: 24 },
    sky: 'golden',
    start: { y: -8, half: 21 },
    steps: [
      { kind: 'gate', name: 'Porte 1', at: [0, 42], half: 13, color: 'yellow' },
      { kind: 'mark', name: 'Bouée au vent', at: [8, 128], leave: 'port', color: 'red' },
      { kind: 'mark', name: 'Bouée de dégagement', at: [-34, 104], leave: 'port', color: 'yellow' },
      { kind: 'mark', name: 'Bouée sous le vent', at: [-46, 22], leave: 'port', color: 'red' },
    ],
    finish: { at: [48, 44], half: 11, side: 'right' },
  },
  offshore: {
    id: 'offshore',
    name: 'Grand large',
    summary: 'Deux tours, un slalom et des bouées à laisser des deux côtés.',
    windFrom: 50,
    sun: { azimuth: -20, elevation: 46 },
    sky: 'day',
    start: { y: -8, half: 21 },
    steps: [
      { kind: 'gate', name: 'Porte 1', at: [0, 48], half: 13, color: 'yellow' },
      { kind: 'mark', name: 'Bouée au vent', at: [10, 185], leave: 'port', color: 'red' },
      { kind: 'mark', name: 'Bouée de largue', at: [-105, 100], leave: 'port', color: 'yellow' },
      { kind: 'mark', name: 'Slalom 1', at: [-62, 58], leave: 'starboard', color: 'yellow' },
      { kind: 'mark', name: 'Bouée sous le vent', at: [-10, 14], leave: 'port', color: 'red' },
      { kind: 'mark', name: 'Bouée au vent, tour 2', at: [10, 185], leave: 'starboard', color: 'red' },
      { kind: 'mark', name: 'Bouée du large', at: [112, 92], leave: 'starboard', color: 'yellow' },
      { kind: 'mark', name: 'Dernière bouée', at: [58, 20], leave: 'starboard', color: 'red' },
    ],
    finish: { at: [-26, 104], half: 11, up: true },
  },
  // Régate J/80 n° 1 : banane « pavillon Q », deux tours, arrivée au vent. Au nord-est de Port-Haliguen, à 785 m de la passe :
  // quel que soit le vent, les marques gardent plus de 4,5 m d'eau à la plus basse mer et restent à 200 m des balises.
  // Ordre et côtés repris du schéma « Zone B – Région Bretagne » des instructions de course du Spi Ouest-France 2026 : marques 1 et 2
  // orange, à contourner bâbord, la 2 à gauche de la 1 face au vent ; porte 3 sous le vent, 3A à gauche et 3B à droite face au vent ;
  // arrivée au vent, au-dessus de la marque 1. Le schéma n'est pas coté : les distances sont un choix de jeu, pas un relevé.
  banane: {
    id: 'banane',
    name: 'Banane de Port-Haliguen',
    summary: 'En J/80, devant Port-Haliguen : deux tours entre deux marques orange et une porte, arrivée au vent.',
    place: 'kerbourgnec',
    center: [2700, 2250],
    cls: 'j80', // série imposée à toute la flotte
    radius: 400, // zone de course (m)
    maxTime: 25 * 60, // s
    mid: 0, // coordonnées déjà centrées
    windFrom: 250,
    puff: 1,
    sun: { azimuth: -70, elevation: 34 },
    sky: 'brittany',
    start: { y: -200, half: 40 },
    steps: [
      { kind: 'mark', name: 'Marque 1', at: [0, 200], leave: 'port', color: 'orange' },
      { kind: 'mark', name: 'Marque 2', at: [-50, 190], leave: 'port', color: 'orange' },
      { kind: 'gate', name: 'Porte 3', at: [0, -150], half: 20, color: 'orange', down: true, labels: ['3B', '3A'] },
      { kind: 'mark', name: 'Marque 1, tour 2', at: [0, 200], leave: 'port', color: 'orange' },
      { kind: 'mark', name: 'Marque 2, tour 2', at: [-50, 190], leave: 'port', color: 'orange' },
      { kind: 'gate', name: 'Porte 3, tour 2', at: [0, -150], half: 20, color: 'orange', down: true, labels: ['3B', '3A'] },
    ],
    finish: { at: [35, 225], half: 18, up: true },
  },
};

/** Plans d'eau de la navigation libre. `course` : le lieu et le départ de ce parcours, sans ses bouées. */
export const WATERS = {
  bay: {
    id: 'bay',
    name: 'Baie de Quiberon',
    summary: "La vraie côte et ses balises, de Port d'Orange à Port-Haliguen, avec la vraie marée.",
    course: 'kerbourgnec',
  },
  open: {
    id: 'open',
    name: 'Pleine eau',
    summary: 'Eau libre devant une côte imaginaire, sans roche ni marée.',
    course: 'offshore',
  },
};
/** Plan d'eau à proposer pour une valeur sauvegardée : un ancien profil n'en a pas. */
export const waterOf = (id) => (Object.hasOwn(WATERS, id) ? id : 'bay');

export const HULL_COLORS = [
  { name: 'Jaune bouée', hex: '#f5b81c' },
  { name: 'Rouge balise', hex: '#d3352b' },
  { name: 'Bleu baltique', hex: '#1c5fa8' },
  { name: 'Vert goémon', hex: '#1f7a55' },
  { name: 'Orange secours', hex: '#ee6a24' },
  { name: 'Blanc craie', hex: '#eef0ec' },
  { name: 'Noir carbone', hex: '#23282d' },
  { name: 'Turquoise', hex: '#1fa3a3' },
  { name: 'Bleu glacier', hex: '#8fcfe8' },
];

export const NUMBER_COLORS = [
  { name: 'Encre', hex: '#14243a' },
  { name: 'Rouge', hex: '#c42a22' },
  { name: 'Bleu', hex: '#1b55a0' },
  { name: 'Vert', hex: '#1a6b48' },
];

export const DEFAULT_BOAT = {
  type: 'optimist', // les autres se prennent en navigation libre et en balade
  paddleHull: '#1fa3a3',
  kayakHull: '#ee6a24',
  j80Hull: '#eef0ec',
  birdyfishHull: '#eef0ec',
  topazHull: '#eef0ec',
  fusionHull: '#8fcfe8',
  crew: '2',
  hull: '#f5b81c',
  number: '1987',
  numberColor: '#14243a',
  sail: 'sprit',
  sailor: { skin: 1, headgear: 'cap', jacket: '#d3352b' },
};
