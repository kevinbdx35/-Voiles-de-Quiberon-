// Assemble vent, bateaux, pilotes et course dans un pas de temps commun.
import { stepBoat } from './physics.js';
import { SPEED_SCALE } from './config.js';

const MAX_STEP = 1 / 60;

export class Simulation {
  /** @param current courant en un point : (état du bateau, sortie) => {x, z} en m/s, ou null. Absent : eau immobile. */
  constructor({ wind, race, pilots, onManeuver, current = null }) {
    this.current = current;
    this.drift = { x: 0, z: 0 };
    this.wind = wind;
    this.race = race;
    this.pilots = pilots; // objets {update(dt)}
    this.onManeuver = onManeuver;
    this.previous = race.racers.map(() => ({ x: 0, z: 0 }));
    this.sample = {};
    wind.blockers = race.racers.map((r) => r.state);
  }

  /** Découpe dt en sous-pas d'au plus 1/60 s : résultat stable quel que soit le framerate. */
  update(dt) {
    const n = Math.max(1, Math.ceil(dt / MAX_STEP - 1e-6));
    for (let i = 0; i < n; i++) this.step(dt / n);
  }

  step(dt) {
    this.wind.update(dt);
    for (const p of this.pilots) p.update(dt);
    this.race.racers.forEach((r, i) => {
      const s = r.state;
      this.previous[i].x = s.x;
      this.previous[i].z = s.z;
      stepBoat(s, this.wind.sample(s.x, s.z, s, this.sample), dt, (type) => this.onManeuver?.(type, r));
      // L'eau emporte le bateau, à la même échelle de distance que sa propre route. Amarré ou échoué, il ne dérive pas.
      const c = this.current && !s.held && !r.aground ? this.current(s, this.drift) : null;
      if (c) {
        s.x += c.x * SPEED_SCALE * dt;
        s.z += c.z * SPEED_SCALE * dt;
      }
    });
    this.race.update(dt, this.previous);
  }
}
