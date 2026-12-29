// Eau retenue du bassin à flot du Mané et du vieux port de Port-Haliguen, derrière le mur submersible et sa porte (mane.data.js).
// Mètres, x vers l'est, z vers le sud, origine sur l'école de voile de Kerbourgnec ; altitudes par rapport au niveau moyen de la mer.
// Ne pas utiliser pour naviguer.

/** Origine des données. */
export const SOURCES = {
  osm: 'OpenStreetMap, © les contributeurs d’OpenStreetMap (ODbL) : contours des deux bassins, chemins 810734913 et 810735093, extrait du 29 décembre 2026',
  litto3d: 'Litto3D (Shom - IGN), modèle à 1 m de 2018-2019 : crête du mur submersible, voir mane.data.js',
};

/** Niveaux de fiabilité. */
export const TRUST = {
  documented: 'tracé repris d’un plan, position à quelques mètres près',
  estimated: 'hypothèse, à ne pas présenter comme une mesure',
};

/**
 * Contours des deux bassins, tels que le plan les trace : 32 et 35 points, fermés (le dernier point répète le premier).
 * Ils débordent sur les quais : c'est le relief qui dessine le bord de l'eau, pas ces lignes.
 */
export const OUTLINES = [
  { id: 'mane', name: 'Bassin à flot du Mané', osm: 810734913, trust: 'documented', path: [[1896.7, 3009.8], [1882.9, 2997.9], [1881.2, 2998], [1846.4, 3000.3], [1818.8, 3002.1], [1821.1, 3066.7], [1823.8, 3066.6], [1867, 3065.1], [1875.9, 3072.9], [1887.2, 3082.6], [1889.1, 3083.6], [1906.7, 3071.8], [1919.5, 3063.8], [1918.5, 3060.9], [1918.7, 3060], [1919.4, 3059.3], [1920.4, 3059.1], [1921.2, 3059.5], [1921.7, 3060.2], [1922.8, 3062], [1933.1, 3057], [1934.5, 3056.7], [1935.9, 3057.2], [1936.8, 3058.3], [1947.2, 3038.9], [1948, 3032.8], [1962.1, 3032.1], [1953.8, 3028.2], [1913.8, 3015.5], [1908.5, 3013.4], [1900.3, 3005.9], [1896.7, 3009.8]] },
  { id: 'old', name: 'Vieux port', osm: 810735093, trust: 'documented', path: [[1936.8, 3058.3], [1947.2, 3038.9], [1957.3, 3044.9], [1958.2, 3043], [1964.4, 3046.9], [1971.6, 3054.1], [1980, 3065.9], [1984.9, 3075.8], [1988.7, 3087.3], [1991.4, 3098], [1993.5, 3098.1], [1995.8, 3113.1], [1988.4, 3115], [1988.9, 3139.9], [1982.5, 3161.2], [1973.7, 3179.7], [1965, 3193.2], [1961.9, 3196.4], [1946.9, 3210.5], [1950.1, 3213.5], [1940.4, 3222.2], [1927.5, 3234.6], [1905.4, 3211.3], [1905, 3143.8], [1896.4, 3125.9], [1889.4, 3112.2], [1891.2, 3111], [1893.2, 3109.8], [1885, 3093.7], [1909.1, 3076.5], [1935.3, 3062.4], [1936.4, 3061.7], [1937, 3060.7], [1937.2, 3059.4], [1936.8, 3058.3]] },
];

/**
 * Niveau de l'eau retenue (m), le même pour les deux bassins, qui communiquent.
 * HYPOTHÈSE, pas une mesure : le bassin est supposé plein jusqu'à la crête du mur, seule cote mesurée (-0,07 m, mane.data.js).
 * Aucune source ne donne le niveau réel ; il ne peut pas dépasser la crête, et le seuil de la porte serait vers -2,1 m (guide nautique, non vérifié).
 */
export const RETAINED = { level: -0.07, trust: 'estimated' };
