// Assemble vent, bateaux, pilotes et course dans un pas de temps commun.
import { stepBoat } from './physics.js';

const MAX_STEP = 1 / 60;

export class Simulation {
  constructor({ wind, race, pilots, onManeuver }) {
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
    });
    this.race.update(dt, this.previous);
  }
}
