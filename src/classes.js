// Séries de bateaux : tout ce qui distingue un Optimist, un Fusion et un catamaran pour la physique.
// Fusion Plus : longueur, largeur, poids et surfaces de voile viennent de la fiche du
// constructeur, le spi de la fiche Fusion II ; stabilité, rappel, résistance et tirant d'eau sont estimés.
// Topaz 16 CX : longueur, largeur, grand-voile et foc viennent de la fiche World Sailing, le poids
// armé (140 kg) et le spi des fiches de vente ; le reste est estimé.
// J/80 : dimensions, poids, lest et voilure viennent du manuel du chantier (J Europe) ; la
// résistance est réglée pour retrouver le diagramme de vitesses du guide J/Boats.
// Birdyfish : longueur, largeurs, poids, tirant d'eau et voilure viennent du constructeur ; la traînée des foils est
// réglée sur ses chiffres (décollage vers 8 nœuds, 15 à 20 nœuds en vol, 27 au plus) ; le reste est estimé.

const optimist = {
  name: 'Optimist',
  length: 2.36,
  area: 3.4, // m²
  mass: 92, // coque + équipage + masse d'eau entraînée
  massLat: 150,
  heelArm: 1.9, // du plan de dérive au centre de voilure (m)
  stability: 230, // couple de redressement maximal de la coque, vers 33° de gîte (N·m)
  hike: [150, 60], // rappel ordinaire, puis supplément à fond (N·m)
  hikeFrom: 18,
  inertia: 62, // en roulis (kg·m²)
  drag: [3.5, 9.5], // frottement linéaire et quadratique
  hullSpeed: 2.15, // m/s
  wave: 26, // mur de vague au-delà de la vitesse de carène
  lateral: [70, 330], // résistance à la dérive
  yaw: 3.4, // vivacité à la barre
  slam: 1, // brutalité de l'empannage
  bail: 0.055, // vitesse à laquelle l'eau embarquée s'évacue (par s)
  swamped: 0.8, // eau restant à bord juste après un redressement
  draft: 0.85, // dérive basse (m)
  circles: [-0.68, 0, 0.68], // contour simplifié pour les chocs
  radius: 0.58,
};

const fusion = {
  name: 'Fusion Plus',
  length: 3.6,
  area: 7, // grand-voile 5,25 m² + foc 1,75 m²
  mass: 182,
  massLat: 300,
  heelArm: 2.4,
  stability: 470,
  hike: [430, 170],
  hikeFrom: 45,
  inertia: 175,
  drag: [5.5, 15],
  hullSpeed: 2.7,
  wave: 24, // fond plat : il déjauge plus volontiers
  lateral: [130, 640],
  yaw: 2.7,
  slam: 1.15,
  bail: 0.3, // cockpit autovideur
  swamped: 0.35,
  draft: 0.95,
  spi: { area: 8.8, arm: 2.75, up: 3.2, down: 2.4 }, // spi asymétrique ; durées pour hisser et affaler (s)
  circles: [-1.2, -0.4, 0.4, 1.2],
  radius: 0.7,
};

const topaz = {
  name: 'Topaz 16',
  length: 4.72,
  area: 14.25, // grand-voile 11,58 m² + foc 2,67 m²
  mass: 315,
  massLat: 520,
  heelArm: 3.3,
  stability: 1450, // poids du bateau x demi-largeur
  hike: [1900, 800], // deux équipiers au trapèze
  hikeFrom: 1050, // l'équipage laisse la coque au vent s'alléger avant de sortir
  inertia: 430,
  drag: [8, 13],
  hullSpeed: 4.6, // coques fines : pas de vrai mur de vague
  wave: 9,
  lateral: [160, 700],
  yaw: 1.5,
  slam: 0.8,
  bail: 1, // trampoline : rien ne se remplit
  swamped: 0,
  draft: 0.6, // pas de dérive, coques à quille moulée et safrans relevables
  righting: 4.2, // durée pour redresser au bout de redressement (s)
  // Deux coques : largeur de bascule (rad), vivacité à virer, freinage en virage, couple qui fait plonger les étraves (N·m).
  cat: { width: 0.1, turn: 0.56, scrub: 95, dive: 1500 },
  spi: { area: 11.18, arm: 3, up: 3.4, down: 2.6, tight: 0.24 }, // vent apparent très avancé : il se porte plus serré
  circles: [-1.5, -0.5, 0.5, 1.5],
  radius: 1.05,
};

const j80 = {
  name: 'J/80',
  length: 8,
  area: 35, // grand-voile 21 m² + solent 14 m²
  mass: 1850, // 1450 kg lège, quatre équipiers, eau entraînée
  massLat: 3000,
  heelArm: 4.5,
  stability: 11500, // quille lestée de 675 kg : redresse à tous les angles atteints ici
  hike: [2700, 500], // quatre équipiers assis au vent
  hikeFrom: 1500,
  inertia: 4200,
  drag: [4, 32],
  hullSpeed: 2.7, // au-delà, il creuse sa vague
  wave: 1025,
  lateral: [700, 3000],
  yaw: 1.4,
  turn: 0.62,
  slam: 0.16,
  bail: 1,
  swamped: 0,
  draft: 1.5,
  // Quillard : gîte à partir de laquelle le safran décroche et le bateau part au lof (rad).
  keel: { broach: 0.8 },
  spi: { area: 65, arm: 5.2, up: 7, down: 6, furl: 2.5 },
  circles: [-2.9, -1.45, 0, 1.45, 2.9],
  radius: 1.15,
};

const birdyfish = {
  name: 'Birdyfish',
  length: 4.7,
  area: 14, // grand-voile 9,7 m² + foc 4,3 m²
  mass: 310, // 145 kg armé, deux équipiers, eau entraînée
  massLat: 480,
  heelArm: 3.5,
  stability: 1300, // coque de scow, large et plate
  hike: [1350, 450], // deux équipiers au rappel, sans trapèze
  hikeFrom: 250,
  inertia: 400,
  drag: [6, 9],
  hullSpeed: 2.9,
  wave: 20,
  lateral: [170, 900],
  yaw: 2.2,
  slam: 0.8,
  bail: 0.6, // grand cockpit ouvert à l'arrière
  swamped: 0.15,
  draft: 1, // foils descendus
  righting: 3.4,
  // Foils : vitesses de début et de fin de décollage (m/s), hauteur de vol (m), redressement ajouté en vol (N·m),
  // traînée de forme et traînée due au poids porté, amortissement du roulis (par s), gîte à laquelle le foil au vent sort de l'eau et décroche (rad).
  foil: { lift: [3.3, 4.4], rise: 0.5, stability: 2600, drag: [2.9, 1500], stall: 0.44, damping: 9, turn: 0.55 },
  spi: { code: true, area: 11, arm: 3.3, up: 3, down: 2.6, tight: 0.42 }, // code 0 sur emmagasineur : il se porte dès le travers
  circles: [-1.5, -0.5, 0.5, 1.5],
  radius: 0.9,
};

/**
 * Embarcations à pagaie, sans voile ni gouvernail (voir stepPaddle dans physics.js). Cotes courantes, réglages estimés.
 * paddle.force : poussée d'un effort soutenu (N) ; cadence : coups par seconde, allure tranquille et effort soutenu ;
 * turn : giration à l'arrêt et en route (rad/s) ; windage : prise au vent du pagayeur (m²) ; sway : sensibilité au clapot
 * et aux virages ; switch : coups avant de changer de bord ; stands : debout, il tombe à l'eau sans que la planche se retourne.
 */
const paddle = {
  name: 'Paddle',
  length: 3.8,
  mass: 95, // planche 12 kg, pagayeur 75 kg, eau entraînée
  massLat: 130,
  drag: [4, 8.5],
  hullSpeed: 1.75,
  wave: 60,
  lateral: [55, 170], // un seul aileron
  yaw: 2.6,
  draft: 0.25, // l'aileron
  circles: [-1.4, -0.5, 0.5, 1.4],
  radius: 0.4,
  righting: 3.2,
  paddle: { force: 39, cadence: [0.62, 0.9], turn: [0.62, 0.5], windage: 0.42, sway: 1, switch: 5, stands: true },
};

const kayak = {
  name: 'Kayak deux places',
  length: 4.1,
  mass: 200, // coque 32 kg, deux pagayeurs
  massLat: 270,
  drag: [5, 9],
  hullSpeed: 2.1,
  wave: 70,
  lateral: [90, 230],
  yaw: 2,
  draft: 0.18,
  circles: [-1.5, -0.5, 0.5, 1.5],
  radius: 0.46,
  righting: 5.5,
  paddle: { force: 68, cadence: [0.95, 1.35], turn: [0.42, 0.34], windage: 0.5, sway: 0.42, switch: 1 },
};

const kayak1 = {
  ...kayak,
  name: 'Kayak une place',
  length: 3.3,
  mass: 112, // coque 23 kg, un pagayeur
  massLat: 155,
  drag: [4, 7.5],
  hullSpeed: 1.9,
  wave: 60,
  lateral: [70, 190],
  yaw: 2.4,
  draft: 0.15,
  circles: [-1.15, 0, 1.15],
  righting: 4.2,
  paddle: { ...kayak.paddle, force: 45, turn: [0.6, 0.46], windage: 0.3, sway: 0.52 },
};

export const CLASSES = {
  paddle,
  kayak,
  kayak1,
  birdyfish,
  j80,
  optimist,
  fusion,
  topaz,
  topaz1: { ...topaz, mass: 250, massLat: 450, stability: 1350, hike: [1000, 420], inertia: 340, righting: 5.5, cat: { ...topaz.cat, dive: 1300 }, spi: { ...topaz.spi, up: 6, down: 4.5 } },
  // Seul à bord : plus léger, mais deux fois moins de rappel.
  fusion1: { ...fusion, mass: 132, massLat: 250, stability: 380, hike: [250, 95], inertia: 140, spi: { ...fusion.spi, up: 5.5, down: 4 } },
};

/** Série physique correspondant au bateau choisi. */
export const classOf = (look) => (look.type === 'optimist' || !CLASSES[look.type] ? 'optimist' : look.type + (Number(look.crew) === 1 && CLASSES[`${look.type}1`] ? '1' : ''));
