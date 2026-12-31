// Pontons de Port-Haliguen, état de juillet 2024. Un recensement : rien ici n'est dessiné, ni navigable, ni interdit.
// Tracés © contributeurs OpenStreetMap (ODbL) et BD TOPO © IGN ; largeurs et emprises relevées sur la BD ORTHO © IGN (Licence Ouverte 2.0).
// Mètres, x vers l'est, z vers le sud, origine sur l'école de voile de Kerbourgnec. Ne pas utiliser pour naviguer.
//
// La porte et la digue submersible n'y sont pas : ce ne sont pas des pontons.
// Le brise-clapot et les extensions autorisés en octobre 2026 non plus : ni plan, ni preuve de pose.
// Hauteur au-dessus de l'eau, matériaux, pieux : inconnus pour tous les pontons.

/** Origine des données. `plan` a servi à vérifier les noms et la présence des pontons, jamais à relever une position. */
export const SOURCES = {
  osm: 'OpenStreetMap, extrait du 29 décembre 2026 ; `osm` donne le numéro du chemin',
  ign: 'IGN BD TOPO V3, précision annoncée de 2,5 à 3 m',
  ortho: 'IGN BD ORTHO, 20 cm, photo du 19 juillet 2024',
  plan: 'Plan général du port, mai 2024, sans échelle',
};

/** Niveaux de fiabilité, du plus sûr au moins sûr. Une valeur inconnue vaut `null`. */
export const TRUST = {
  documented: 'tracé publié par une source cartographique',
  measured: "mesuré à l'écran sur la photo aérienne, à 0,3 m près pour une largeur",
  estimated: 'ordre de grandeur, à ne pas présenter comme une mesure',
};

export const AREAS = {
  castero: 'Darse de Castéro',
  porigo: 'Darse du Porigo',
  mane: 'Bassin du Mané',
  old: 'Vieux port',
};

/**
 * id : stable, à ne pas renommer.
 * kind : 'pontoon' ponton flottant, 'link' liaison entre pontons, 'access' accès le long d'un quai,
 *   'bar' barre en T, en travers du ponton nommé par `on` ; la BD TOPO ne les a pas.
 * path : axe, points [x, z] dans l'ordre de parcours, arrondis au mètre ; les barres en T sont des éléments à part ; trust : fiabilité du tracé.
 * length : longueur annoncée par l'étude, ou celle du tracé OpenStreetMap pour une barre (m), arrondie au mètre.
 * width : largeur du ponton (m), [min, max] ; trust 'estimated' : fourchette de la zone, ou lectures qui se contredisent.
 * berths : de l'axe au bout des bateaux amarrés (m), à gauche et à droite du sens de parcours, pour 90 % de la longueur.
 *   Toujours une estimation : elle change avec les bateaux présents. null : rien d'exploitable de ce côté.
 * history : écart trouvé dans l'étude puis corrigé, gardé pour mémoire.
 */
export const PONTOONS = [
  // --- Darse de Castéro (ouest) ---
  {
    id: 'castero-d', name: 'Ponton D', area: 'castero', kind: 'pontoon', osm: 50436738, sources: ['osm', 'ign', 'ortho', 'plan'], trust: 'documented',
    path: [[1690, 2785], [1685, 2777], [1782, 2687], [1793, 2681]], length: 155,
    width: { range: [2.3, 2.8], trust: 'estimated' }, berths: { left: null, right: 8, trust: 'estimated' },
    notes: "Bateaux d'un seul côté. OpenStreetMap appelle aussi « Ponton D » le ponton pêche du Porigo.",
  },
  {
    id: 'castero-e', name: 'Ponton E', area: 'castero', kind: 'pontoon', osm: 50436726, sources: ['osm', 'ign', 'ortho', 'plan'], trust: 'documented',
    path: [[1704, 2799], [1821, 2693], [1878, 2664], [1882, 2671]], length: 230,
    width: { range: [2.3, 2.8], trust: 'estimated' }, berths: { left: 8, right: 10, trust: 'estimated' },
    notes: "Le retour du bout, 8 m, manque dans la BD TOPO.",
  },
  {
    id: 'castero-f', name: 'Ponton F', area: 'castero', kind: 'pontoon', osm: 50436727, sources: ['osm', 'ign', 'ortho', 'plan'], trust: 'documented',
    path: [[1726, 2822], [1833, 2724], [1901, 2691]], length: 221,
    width: { range: [2.3, 2.8], trust: 'estimated' }, berths: { left: 10, right: 11, trust: 'estimated' },
    notes: '',
  },
  {
    id: 'castero-g', name: 'Ponton G', area: 'castero', kind: 'pontoon', osm: 50436728, sources: ['osm', 'ign', 'ortho', 'plan'], trust: 'documented',
    path: [[1749, 2847], [1830, 2773], [1930, 2723]], length: 222,
    width: { range: [2.3, 2.8], trust: 'measured' }, berths: { left: 12, right: 11, trust: 'estimated' },
    notes: "Catways visibles : environ 10 m de long, un tous les 10 m. Leur position n'est pas relevée.",
  },
  {
    id: 'castero-h', name: 'Ponton H', area: 'castero', kind: 'pontoon', osm: 810560751, sources: ['osm', 'ign', 'ortho', 'plan'], trust: 'documented',
    path: [[1805, 2894], [1783, 2868], [1836, 2819], [1963, 2758]], length: 247,
    width: { range: [2.3, 2.8], trust: 'measured' }, berths: { left: 12, right: 12, trust: 'estimated' },
    notes: "Part du même point que I. Catways visibles : environ 10 m de long, un tous les 10 m. Leur position n'est pas relevée.",
  },
  {
    id: 'castero-i', name: 'Ponton I', area: 'castero', kind: 'pontoon', osm: 810560752, sources: ['osm', 'ign', 'ortho', 'plan'], trust: 'documented',
    path: [[1805, 2894], [1848, 2855], [1990, 2803]], length: 209,
    width: { range: [2.3, 2.8], trust: 'estimated' }, berths: { left: 12, right: 13, trust: 'estimated' },
    notes: "Les 17 m qui relient H et I à l'accès du quai (OpenStreetMap 810560753) ne sont pas recensés.",
  },
  {
    id: 'castero-j', name: 'Ponton J', area: 'castero', kind: 'pontoon', osm: 810734210, sources: ['osm', 'ign', 'ortho', 'plan'], trust: 'documented',
    path: [[1818, 2924], [1868, 2887], [1976, 2870]], length: 172,
    width: { range: [2.3, 2.8], trust: 'estimated' }, berths: { left: 13, right: 13, trust: 'estimated' },
    notes: '',
  },
  {
    id: 'castero-k', name: 'Ponton K', area: 'castero', kind: 'pontoon', osm: 50436733, sources: ['osm', 'ign', 'ortho', 'plan'], trust: 'documented',
    path: [[1842, 2950], [1885, 2929], [1970, 2920]], length: 133,
    width: { range: [2.3, 2.8], trust: 'estimated' }, berths: { left: 12, right: 11, trust: 'estimated' },
    notes: '',
  },
  {
    id: 'castero-l', name: 'Ponton L', area: 'castero', kind: 'pontoon', osm: 810560754, sources: ['osm', 'ign', 'ortho', 'plan'], trust: 'documented',
    path: [[1885, 2929], [1903, 2971], [1971, 2963], [1970, 2952]], length: 125,
    width: { range: [2.3, 2.8], trust: 'estimated' }, berths: { left: 8, right: 9, trust: 'estimated' },
    notes: 'Part du coude de K. Le retour du bout, 11 m, manque dans la BD TOPO.',
  },
  {
    id: 'castero-quay', name: 'Accès le long du quai', area: 'castero', kind: 'access', osm: 50436730, sources: ['osm', 'ign', 'ortho', 'plan'], trust: 'documented',
    path: [[1690, 2785], [1704, 2799], [1726, 2822], [1749, 2847], [1754, 2853], [1753, 2858], [1754, 2859], [1752, 2873], [1769, 2884], [1768, 2886], [1793, 2902], [1792, 2905], [1811, 2917], [1818, 2924], [1842, 2950]], length: 237,
    width: null, berths: null,
    notes: "Longe le quai jusqu'à la racine de K. La BD TOPO n'a pas de ponton autour de (1811, 2917). Bateaux visibles par endroits, emprise non mesurée.",
    history: "Corrigé : le tracé de l'étude, simplifié, s'arrêtait à J et ne faisait que 197 m. Les 15 points d'OpenStreetMap confirment les 237 m annoncés.",
  },
  {
    id: 'castero-breakwater', name: 'Ponton de la digue ouest', area: 'castero', kind: 'pontoon', osm: null, sources: ['ortho', 'plan'], trust: 'measured',
    path: [[1893, 2646], [1926, 2681]], length: 48,
    width: { range: [2.3, 2.3], trust: 'measured' }, berths: null,
    notes: "Absent d'OpenStreetMap et de la BD TOPO : position lue sur la photo. Quatre passerelles vers la digue, non relevées. Aucun bateau le 19 juillet 2024. Nom d'usage, l'officiel est inconnu.",
  },

  // --- Darse du Porigo (est) ---
  {
    id: 'porigo-a', name: 'Ponton A', area: 'porigo', kind: 'pontoon', osm: 847446746, sources: ['osm', 'ign', 'ortho', 'plan'], trust: 'documented',
    path: [[2040, 3064], [2079, 2925]], length: 144,
    width: { range: [2.3, 2.8], trust: 'estimated' }, berths: { left: 11, right: 11, trust: 'estimated' },
    notes: '',
  },
  {
    id: 'porigo-b', name: 'Ponton B', area: 'porigo', kind: 'pontoon', osm: 847446745, sources: ['osm', 'ign', 'ortho', 'plan'], trust: 'documented',
    path: [[2071, 3084], [2108, 2970]], length: 119,
    width: { range: [2.3, 2.8], trust: 'measured' }, berths: { left: 10, right: 10, trust: 'estimated' },
    notes: "Catways visibles, un tous les 7 m environ. Leur longueur et leur position ne sont pas relevées.",
  },
  {
    id: 'porigo-c', name: 'Ponton C', area: 'porigo', kind: 'pontoon', osm: 51075774, sources: ['osm', 'ign', 'ortho', 'plan'], trust: 'documented',
    path: [[2103, 3112], [2140, 3007]], length: 111,
    width: { range: [2.3, 2.8], trust: 'estimated' }, berths: { left: 10, right: 9, trust: 'estimated' },
    notes: '',
  },
  {
    id: 'porigo-link', name: 'Liaison A-B-C', area: 'porigo', kind: 'link', osm: 847446747, sources: ['osm', 'ign', 'ortho', 'plan'], trust: 'documented',
    path: [[2040, 3064], [2106, 3105]], length: 78,
    width: { range: [2.3, 2.8], trust: 'estimated' }, berths: { left: 8, right: 8, trust: 'estimated' },
    notes: "Rangé parmi les ouvrages fixes (PIERS) de haliguen.data.js : OpenStreetMap ne dit pas qu'il flotte, la BD TOPO le classe ponton. Emprise approchée, sans distinguer les côtés.",
  },
  {
    id: 'porigo-bay', name: 'Ponton de la Baie', area: 'porigo', kind: 'pontoon', osm: 847446753, sources: ['osm', 'ign', 'ortho', 'plan'], trust: 'documented',
    path: [[2067, 2845], [2190, 3004]], length: 201,
    width: { range: [3.3, 3.3], trust: 'measured' }, berths: null,
    notes: "Rangé parmi les ouvrages fixes (PIERS) de haliguen.data.js : OpenStreetMap ne dit pas qu'il flotte, la BD TOPO le classe ponton. Réservé en priorité aux navires de commerce : emprise trop variable pour une valeur.",
  },
  {
    id: 'porigo-fishing', name: 'Ponton pêche', area: 'porigo', kind: 'pontoon', osm: 847446755, sources: ['osm', 'ign', 'ortho', 'plan'], trust: 'documented',
    path: [[2188, 3005], [2186, 3016], [2181, 3035], [2136, 3139]], length: 144,
    width: { range: [2.3, 2.8], trust: 'estimated' }, berths: { left: null, right: 10, trust: 'estimated' },
    notes: "Nom du plan officiel ; « Ponton D » dans OpenStreetMap. Le môle est à gauche. Les 31 m au nord de (2181, 3035), absents d'OpenStreetMap, sont lus sur la photo ; l'ombre du môle y cache une partie du ponton. Il y paraît large de 3 m environ jusqu'à (2186, 3016), valeur non retenue.",
    history: "Corrigé : le tracé d'OpenStreetMap commence à (2181, 3035) et ne fait que 113 m. La photo de juillet 2024 montre que le ponton continue jusqu'au ponton de la Baie, et celle de 2022 le confirme.",
  },
  {
    id: 'porigo-mole-east', name: 'Môle central est', area: 'porigo', kind: 'pontoon', osm: 847446748, sources: ['osm', 'ign', 'ortho', 'plan'], trust: 'documented',
    path: [[2050, 2879], [2011, 3040]], length: 166,
    width: { range: [2.3, 2.8], trust: 'estimated' }, berths: { left: 7, right: null, trust: 'estimated' },
    notes: "Le ponton qui longe le môle, pas le môle, lui dans WORKS. Rangé parmi les ouvrages fixes (PIERS) de haliguen.data.js : OpenStreetMap ne dit pas qu'il flotte, la BD TOPO le classe ponton. Tracé redressé, à 1,5 m près.",
  },
  {
    id: 'porigo-mole-west', name: 'Môle central ouest', area: 'porigo', kind: 'pontoon', osm: 847446744, sources: ['osm', 'ortho', 'plan'], trust: 'documented',
    path: [[2042, 2876], [2027, 2935]], length: 61,
    width: { range: [2.3, 2.8], trust: 'estimated' }, berths: { left: null, right: 6, trust: 'estimated' },
    notes: "Le ponton qui longe le môle, pas le môle, lui dans WORKS. Rangé parmi les ouvrages fixes (PIERS) de haliguen.data.js : OpenStreetMap ne dit pas qu'il flotte, et la BD TOPO ne le distingue pas du môle. Donne en fait sur l'avant-port, à l'ouest.",
  },
  {
    id: 'porigo-fuel', name: 'Ponton carburant', area: 'porigo', kind: 'pontoon', osm: 948534780, sources: ['osm', 'plan'], trust: 'documented',
    path: [[2006, 3006], [2002, 3020], [1998, 3033]], length: 29,
    width: { range: [2.3, 2.8], trust: 'estimated' }, berths: null,
    notes: "Station de carburant du port (nœud OpenStreetMap 8779847727, relevé le 31 décembre 2026, sur le deuxième point du tracé). Contre le môle central, côté ouest, donc sur l'avant-port. Largeur non relevée : fourchette de la zone. Poste d'avitaillement : pas de bateau à demeure. Nom d'usage, l'officiel est inconnu.",
  },

  // --- Bassin du Mané et vieux port : fermés, décor seulement ---
  {
    id: 'mane-rim', name: 'Pourtour du Mané', area: 'mane', kind: 'pontoon', osm: 810559936, sources: ['osm', 'ign', 'ortho', 'plan'], trust: 'documented',
    path: [[1870, 3000], [1821, 3004], [1824, 3064], [1891, 3061]], length: 177,
    width: { range: [3, 3.5], trust: 'estimated' }, berths: null,
    notes: 'Largeur du ponton central, supposée la même ici.',
  },
  {
    id: 'mane-middle', name: 'Ponton central du Mané', area: 'mane', kind: 'pontoon', osm: 810734209, sources: ['osm', 'ign', 'ortho', 'plan'], trust: 'documented',
    path: [[1822, 3035], [1873, 3032]], length: 51,
    width: { range: [3, 3.5], trust: 'measured' }, berths: null,
    notes: 'Bateaux amarrés le long, emprise non retenue.',
  },
  {
    id: 'old-middle', name: 'Ponton central du vieux port', area: 'old', kind: 'pontoon', osm: 814545623, sources: ['osm', 'ign', 'ortho', 'plan'], trust: 'documented',
    path: [[1922, 3226], [1935, 3170], [1958, 3090]], length: 141,
    width: { range: [2.1, 2.6], trust: 'estimated' }, berths: null,
    notes: 'Bateaux des deux côtés, emprise non retenue.',
    history: "Corrigé : largeur d'abord notée 2,1 m, lue sur la photo ; une seconde lecture, automatique, donne 2,6 m. L'écart dépasse les 0,3 m de tolérance : la fourchette est une estimation, pas une mesure officielle.",
  },
  {
    id: 'old-rim', name: 'Pourtour du vieux port', area: 'old', kind: 'pontoon', osm: 814545622, sources: ['osm', 'ign', 'ortho', 'plan'], trust: 'documented',
    path: [[1907, 3133], [1907, 3211], [1922, 3226], [1925, 3229], [1963, 3193], [1974, 3174], [1981, 3161], [1985, 3145], [1987, 3116], [1984, 3099]], length: 255,
    width: null, berths: null,
    notes: 'Bateaux visibles, emprise non retenue.',
    history: "Corrigé : le tracé de l'étude coupait la courbe à l'est, jusqu'à 9,6 m d'OpenStreetMap, et faisait 253 m. Les 10 points d'OpenStreetMap confirment les 255 m annoncés.",
  },
  {
    id: 'mane-sill', name: 'Ponton devant la digue', area: 'mane', kind: 'pontoon', osm: null, sources: ['ign', 'ortho', 'plan'], trust: 'documented',
    path: [[1928, 3011], [1959, 3021], [1963, 3032]], length: 44,
    width: null, berths: null,
    notes: "Absent d'OpenStreetMap. Rangé avec le Mané, mais il est du côté de l'avant-port, hors du bassin fermé. Petits bateaux visibles, emprise non mesurée.",
  },

  // --- Barres en T, en travers des pontons : D, E et L n'en ont pas dans OpenStreetMap ---
  {
    id: 'castero-f-bar', name: 'Ponton F, barre du bout', area: 'castero', kind: 'bar', on: 'castero-f', osm: 1312199304, sources: ['osm', 'ortho'], trust: 'documented',
    path: [[1897, 2682], [1901, 2691], [1906, 2701]], length: 20,
    width: null, berths: null,
    notes: "20,3 m dans OpenStreetMap ; les points arrondis au mètre en donnent 21.",
  },
  {
    id: 'castero-g-bar', name: 'Ponton G, barre du bout', area: 'castero', kind: 'bar', on: 'castero-g', osm: 1312199305, sources: ['osm', 'ortho'], trust: 'documented',
    path: [[1924, 2712], [1930, 2723], [1934, 2733]], length: 23,
    width: null, berths: null,
    notes: '',
  },
  {
    id: 'castero-h-bar', name: 'Ponton H, barre du bout', area: 'castero', kind: 'bar', on: 'castero-h', osm: 1312199306, sources: ['osm', 'ortho'], trust: 'documented',
    path: [[1957, 2746], [1963, 2758], [1969, 2770]], length: 27,
    width: null, berths: null,
    notes: '',
  },
  {
    id: 'castero-i-bar', name: 'Ponton I, barre du bout', area: 'castero', kind: 'bar', on: 'castero-i', osm: 1312199307, sources: ['osm', 'ortho'], trust: 'documented',
    path: [[1985, 2789], [1990, 2803], [1996, 2818]], length: 31,
    width: null, berths: null,
    notes: '',
  },
  {
    id: 'castero-j-bar-inner', name: 'Ponton J, barre intermédiaire', area: 'castero', kind: 'bar', on: 'castero-j', osm: 1312199308, sources: ['osm', 'ortho'], trust: 'documented',
    path: [[1962, 2857], [1964, 2872], [1967, 2885]], length: 28,
    width: null, berths: null,
    notes: 'À 12 m du bout de J, que termine une seconde barre. Sur la photo, elle ressemble plutôt à deux catways face à face.',
  },
  {
    id: 'castero-j-bar', name: 'Ponton J, barre du bout', area: 'castero', kind: 'bar', on: 'castero-j', osm: 1312199309, sources: ['osm', 'ortho'], trust: 'documented',
    path: [[1974, 2855], [1976, 2870], [1979, 2884]], length: 30,
    width: null, berths: null,
    notes: '',
  },
  {
    id: 'castero-k-bar', name: 'Ponton K, barre du bout', area: 'castero', kind: 'bar', on: 'castero-k', osm: 1312199303, sources: ['osm', 'ortho'], trust: 'documented',
    path: [[1969, 2908], [1970, 2920], [1971, 2930]], length: 22,
    width: null, berths: null,
    notes: '',
  },
  {
    id: 'porigo-a-bar', name: 'Ponton A, barre du bout', area: 'porigo', kind: 'bar', on: 'porigo-a', osm: 1312199301, sources: ['osm', 'ortho'], trust: 'documented',
    path: [[2066, 2921], [2079, 2925], [2091, 2928]], length: 26,
    width: null, berths: null,
    notes: '',
  },
  {
    id: 'porigo-b-bar', name: 'Ponton B, barre du bout', area: 'porigo', kind: 'bar', on: 'porigo-b', osm: 1312199302, sources: ['osm', 'ortho'], trust: 'documented',
    path: [[2095, 2966], [2108, 2970], [2121, 2974]], length: 27,
    width: null, berths: null,
    notes: '',
  },
  {
    id: 'porigo-c-bar', name: 'Ponton C, barre du bout', area: 'porigo', kind: 'bar', on: 'porigo-c', osm: 1312199300, sources: ['osm', 'ortho'], trust: 'documented',
    path: [[2132, 3004], [2140, 3007], [2147, 3009]], length: 16,
    width: null, berths: null,
    notes: '',
  },
];
