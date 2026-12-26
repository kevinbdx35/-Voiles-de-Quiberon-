// Profils des cinq adversaires : ce sont ces paramètres qui produisent des
// trajectoires et des erreurs différentes, pas un script.
export const PROFILES = [
  {
    id: 'novice', name: 'Maëlle', label: 'Débutante', hull: '#1fa3a3', number: '214',
    power: 0.9, closeAngle: 0.94, trimError: 0.24, think: 0.42, helm: 1.7, corridor: 24,
    berth: 2.9, rounding: 5, startDelay: 1.9, shiftSense: 0, downwindAngles: false, wobble: 0.09,
    sailor: { skin: 0, headgear: 'helmet', jacket: '#ee6a24' },
  },
  {
    id: 'careful', name: 'Yannick', label: 'Prudent', hull: '#1f7a55', number: '731',
    power: 0.95, closeAngle: 0.87, trimError: 0.12, think: 0.28, helm: 2.1, corridor: 42,
    berth: 3.6, rounding: 4.6, startDelay: 1.1, shiftSense: 0.2, downwindAngles: false, wobble: 0.04,
    sailor: { skin: 2, headgear: 'cap', jacket: '#e9c42f' },
  },
  {
    id: 'fast', name: 'Inès', label: 'Rapide', hull: '#1c5fa8', number: '1406',
    power: 1.0, closeAngle: 0.81, trimError: 0.09, think: 0.2, helm: 2.6, corridor: 58,
    berth: 2.3, rounding: 3.6, startDelay: 0.6, shiftSense: 0.4, downwindAngles: true, wobble: 0.03,
    sailor: { skin: 1, headgear: 'hair', jacket: '#d3352b' },
  },
  {
    id: 'aggressive', name: 'Corentin', label: 'Agressif', hull: '#d3352b', number: '88',
    power: 1.01, closeAngle: 0.78, trimError: 0.1, think: 0.16, helm: 3.2, corridor: 32,
    berth: 1.55, rounding: 2.9, startDelay: 0.15, shiftSense: 0.3, downwindAngles: false, wobble: 0.03,
    sailor: { skin: 0, headgear: 'beanie', jacket: '#23282d' },
  },
  {
    id: 'expert', name: 'Solveig', label: 'Experte', hull: '#eef0ec', number: '3052',
    power: 1.03, closeAngle: 0.8, trimError: 0.02, think: 0.12, helm: 2.9, corridor: 48,
    berth: 2.2, rounding: 3.1, startDelay: 0.3, shiftSense: 1, downwindAngles: true, wobble: 0.01,
    sailor: { skin: 3, headgear: 'cap', jacket: '#1c5fa8' },
  },
];

/**
 * Décide s'il faut virer pendant un louvoyage.
 * @param c contexte {tack, lateral, sinceTack, shift, shadow, rel, close}
 */
export function shouldTack(c, p) {
  if (c.sinceTack < 7) return false;
  // Trop écarté de l'axe du bord : revenir vers le milieu du plan d'eau.
  const drift = c.tack > 0 ? -c.lateral : c.lateral;
  if (drift > c.corridor) return true;
  // Bascule défavorable : les bons navigateurs virent sur refus.
  if (p.shiftSense > 0 && c.sinceTack > 14 && c.shift * c.tack < -0.11 / p.shiftSense) return drift > -c.corridor * 0.4;
  // Prolongé dans le dévent d'un concurrent : aller chercher du vent propre.
  return c.shadowTime > 3.5 + p.berth && c.sinceTack > 11;
}
