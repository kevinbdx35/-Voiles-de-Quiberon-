// Mur submersible du Mané et sa porte, entre l'avant-port et le bassin à flot de Port-Haliguen.
// Relief et fonds Shom - IGN 2024 (Litto3D). Mètres, x vers l'est, z vers le sud, origine sur l'école de voile de Kerbourgnec ;
// altitudes en mètres par rapport au niveau moyen de la mer. Ne pas utiliser pour naviguer.
//
// Dans le jeu, le bassin du Mané et le vieux port restent fermés : la ligne est infranchissable à toute marée (BARRIER).
// C'est une règle du jeu, pas un fait relevé : le fonctionnement réel de la porte est inconnu.

/** Origine des données. */
export const SOURCES = {
  litto3d: 'Litto3D, modèle à 1 m : mur vu par le lidar terrestre (code 58), fonds voisins par le lidar bathymétrique de 2018-2019 (code 28)',
  plan: 'Plan général du port, mai 2024, sans échelle : il nomme la « digue submersible » et la « porte », sans cote',
  photo: 'Image satellite fournie par le propriétaire du jeu, non datée, environ 1,15 m par pixel : contrôle seulement',
};

/** Niveaux de fiabilité, du plus sûr au moins sûr. */
export const TRUST = {
  measured: 'lu dans le relevé à 1 m, position à 1 m près',
  estimated: 'ordre de grandeur lu sur une image ou supposé, à ne pas présenter comme une mesure',
  unknown: 'aucune source',
};

/** Le mur, là où le relevé le montre nettement : une ligne droite ajustée sur 161 mailles, à 0,7 m près (écart-type). */
export const WALL = {
  path: [[1914, 3014.9], [1952, 3028.6]], // du raccord de la porte au musoir du bassin à flot
  top: -0.07, // médiane des mailles du sommet, lues entre -0,48 et +0,29 m
  width: [1, 2.5], // largeur apparente : le modèle à 1 m ne permet pas mieux
  bed: { harbour: [-3.0, -2.8], basin: [-3.9, -3.4] }, // fonds à 10 m, côté avant-port et côté bassin
  sources: ['litto3d', 'photo'],
  trust: 'measured',
  notes: "Le relevé ne dit ni le matériau, ni si l'ouvrage est fixe : 3 m au-dessus du fond, parois verticales et niveau constant le laissent penser. Date du vol non établie (campagnes de 2011 et de 2020).",
};

/** La porte, contre l'éperon du bassin à flot. Le relevé n'y montre qu'un amas confus de 12 m : tout ici est estimé. */
export const GATE = {
  path: [[1902.3, 3005.1], [1909.2, 3010.9]], // d'un montant à l'autre
  width: 9, // 8 à 10 m sur l'image
  sources: ['plan', 'photo'],
  trust: 'estimated',
  notes: "Position et largeur lues sur l'image. Fonctionnement, horaires, hauteur et forme : inconnus. Dessinée fermée, entre deux montants de forme supposée.",
};

/** Entre la porte et le mur mesuré : 6 m que le relevé montre occupés, sans qu'on sache par quoi. Dessinés comme le mur. */
export const JOINT = { path: [GATE.path[1], WALL.path[0]], trust: 'estimated' };

/** Dimensions du dessin que rien ne documente (m). */
export const ESTIMATED = {
  thick: 1.5, // épaisseur dessinée du mur, dans la fourchette apparente
  leafTop: WALL.top, // dessus de la porte fermée : supposé au niveau du mur
  postTop: 4.6, // tête des montants : au-dessus des quais voisins (3,9 à 4,0 m), pour rester visible à pleine mer
  postSide: 0.9, // côté d'un montant
};

/**
 * Ligne fermée du jeu, de l'éperon au musoir. Chaque bout s'enfonce dans son quai tel qu'il est dessiné : son talus recule
 * à pleine mer, et la ligne doit encore le toucher. Le retour vers le musoir (6 m) est estimé, comme JOINT.
 */
export const BARRIER = [[1898.5, 3002], WALL.path[0], WALL.path[1], [1953, 3035]];
