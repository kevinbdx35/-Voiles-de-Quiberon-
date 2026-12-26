// Feux réels visibles depuis la zone. © contributeurs OpenSeaMap (ODbL), relevé du 25 décembre 2026.
// x vers l'est, z vers le sud (m) depuis l'école ; period en s ; range en milles ; secteurs relevés du large, en degrés.
// Les balises proches (les deux Ours, Pierres Noires, F et E) ne portent pas de feu. Ne pas utiliser pour naviguer.
export const LIGHTS = [
  { name: 'La Teignouse', x: 6107, z: 6261, height: 20, character: 'Fl', group: 1, period: 4, sectors: [[33, 39, 'white', 15], [39, 33, 'red', 11]] },
  { name: 'Port-Haliguen, môle sud-est', x: 2099, z: 2696, height: 10, character: 'Fl', group: 2, period: 6, sectors: [[233, 240.5, 'white', 10], [240.5, 299, 'red', 7], [299, 306, 'white', 10], [306, 233, 'red', 7]] },
  { name: 'Port-Haliguen, môle nord-ouest', x: 2048, z: 2736, height: 10, character: 'Fl', group: 2, period: 6, sectors: [[0, 360, 'green', 6]] },
  { name: 'Port-Haliguen, ancien brise-lames', x: 2069, z: 2826, height: 10, character: 'Fl', group: 3, period: 12, sectors: [[322, 206, 'red', 3]] },
  // Portée absente de la carte pour les bouées : 4,5 milles, valeur courante.
  { name: 'Sud Banc Quiberon', x: 6619, z: 5164, height: 5, character: 'Q+LFl', group: 6, period: 15, sectors: [[0, 360, 'white', 4.5]] },
  { name: 'Basse Nouvelle', x: 7047, z: 7118, height: 5, character: 'Fl', group: 1, period: 2.5, sectors: [[0, 360, 'red', 4.5]] },
  { name: 'NE Teignouse', x: 7208, z: 7892, height: 5, character: 'Fl', group: 3, period: 12, sectors: [[0, 360, 'green', 4.5]] },
];
