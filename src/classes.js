// Séries de bateaux : tout ce qui distingue un Optimist, un Fusion et un catamaran pour la physique.
// Fusion Plus : longueur, largeur, poids et surfaces de voile viennent de la fiche du
// constructeur, le spi de la fiche Fusion II ; stabilité, rappel, résistance et tirant d'eau sont estimés.
// Topaz 16 CX : longueur, largeur, grand-voile et foc viennent de la fiche World Sailing, le poids
// armé (140 kg) et le spi des fiches de vente ; le reste est estimé.
// J/80 : dimensions, poids, lest et voilure viennent du manuel du chantier (J Europe) ; la
// résistance est réglée pour retrouver le diagramme de vitesses du guide J/Boats.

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

export const CLASSES = {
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
