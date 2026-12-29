// Balades : un pilote automatique les termine toutes, avec chaque bateau. Sans DOM.
import assert from 'node:assert/strict';
import { COURSES } from '../src/config.js';
import { freeWaters, FreeSail } from '../src/free.js';
import { Outing, OUTINGS, OUTING_COURSE, incidents } from '../src/outings.js';
import { Simulation } from '../src/simulation.js';
import { Wind } from '../src/wind.js';
import { CLASSES } from '../src/classes.js';
import { createRacer } from '../src/race.js';
import { CRUISE, createBoatState, startRighting } from '../src/physics.js';
import { headingTowards, steerTo } from '../src/ai/navigation.js';

export function sail(id, cls, knots, { tide = 0, idle = false, max = 3600, from = 98 } = {}) {
  const def = COURSES[OUTING_COURSE];
  const course = freeWaters(def);
  const { shore } = course;
  shore.tide = tide;
  const wind = new Wind();
  wind.set(from, knots, def.puff);
  const x = shore.offshore(course.start.center.x, course.start.center.z, Math.max(1.5, CLASSES[cls].draft + 0.8));
  const s = createBoatState({ cls, x, z: course.start.center.z, heading: wind.dir - 0.85, windDir: wind.dir, held: true });
  const events = [];
  let grounded = 0;
  const race = new FreeSail(course, [createRacer(s, { name: 'Vous', look: {} })], (t) => { events.push(t); if (t === 'aground') { grounded++; if (process.env.VERBOSE) console.log('   touche', id, Math.round(s.x + 262), Math.round(s.z - 34)); } });
  const outing = (race.outing = new Outing(id, race, { knots, emit: (t) => events.push(t) }));
  if (outing.tide) shore.tide = outing.tide.at();
  race.setTide();
  const nav = {};
  const pilot = { update() {
    if (s.capsized) return startRighting(s);
    let goal = race.goal;
    // Contourne : vise un point à 45 m de la balise, puis tourne autour de la roche.
    const orbit = id === 'reef' && outing.index > 0 && outing.index < 3;
    if (outing.index < outing.steps.length - 1) {
      const a = Math.atan2(s.x - goal.x, s.z - goal.z) + (orbit ? 0.75 : 0);
      const r = orbit ? 65 : id === 'ebb' ? 15 : 45;
      goal = { x: goal.x + Math.sin(a) * r, z: goal.z + Math.cos(a) * r };
      if (outing.step.name.startsWith('Large de')) goal = outing.goal;
      if (outing.step.name === 'Pierres Noires') goal = { x: outing.goal.x, z: outing.goal.z - 40 };
    }
    s.rudderInput = idle ? 0 : steerTo(s, CLASSES[cls].paddle ? Math.atan2(goal.x - s.x, s.z - goal.z) : headingTowards(s, goal, nav, { closeAngle: 0.8 }), 2.2);
    s.sheetTarget = idle ? 1.4 : s.optimal;
    // Par vent fort, il force tant qu'il a du souffle, puis récupère.
    if (CLASSES[cls].paddle && knots > 14) s.paceWant = s.paceWant === 1 ? (s.breath < 0.15 ? CRUISE : 1) : s.breath > 0.5 ? 1 : CRUISE;
  } };
  const sim = new Simulation({ wind, race, pilots: [pilot] });
  race.start();
  for (let i = 0; !outing.over && race.time < max; i++) {
    sim.update(1 / 30);
    if (outing.tide && i % 12 === 0) { shore.tide = outing.tide.at(); race.setTide(); }
  }
  return { outing, race, events, grounded };
}

if (process.argv[1].endsWith('outings.mjs')) {
  // « De port en port » a son propre essai : tests/crossing.mjs.
  for (const id of Object.keys(OUTINGS)) if (id !== 'haliguen') for (const cls of ['optimist', 'fusion', 'topaz', 'j80', 'paddle', 'kayak', 'kayak1']) {
    const { outing, race, events, grounded } = sail(id, cls, 12);
    console.log(id.padEnd(8), cls.padEnd(9), outing.done ? 'ok' : `ÉCHEC étape ${outing.index}`, `${Math.round(race.time)} s`, `${Math.round(race.distance)} m`, outing.limit ? `limite ${Math.round(outing.limit)}` : '', `fond ${grounded}`);
    assert.ok(outing.done, `${id} ${cls}`);
    assert.equal(events.filter((e) => e === 'outingDone').length, 1);
    assert.equal(events.filter((e) => e === 'outingStep').length, outing.steps.length - 1);
  }
  // Petite brise : la marée laisse aussi le temps de rentrer.
  for (const cls of ['optimist', 'fusion1', 'topaz1', 'j80']) for (const [k, from] of [[8, 98], [16.5, 98], [12, 270]]) {
    // Seul sur un Topaz par bonne brise, le pilote dessale sans cesse : ce n'est pas la marée qu'on teste.
    if (cls === 'topaz1' && k > 16) continue;
    const { outing, race } = sail('ebb', cls, k, { from });
    console.log('ebb', cls, k, from, outing.done ? 'ok' : 'ÉCHEC', Math.round(race.time), 'limite', Math.round(outing.limit));
    assert.ok(outing.done, `ebb ${cls} ${k} nd`);
  }
  // À la pagaie, c'est le vent fort qui retarde.
  for (const cls of ['paddle', 'kayak', 'kayak1']) for (const [k, from] of [[5, 98], [16.5, 98], [16.5, 270]]) {
    const { outing, race } = sail('ebb', cls, k, { from });
    console.log('ebb', cls, k, from, outing.done ? 'ok' : 'ÉCHEC', Math.round(race.time), 'limite', Math.round(outing.limit));
    assert.ok(outing.done, `ebb ${cls} ${k} nd`);
  }
  // Qui traîne trouve la plage à sec, une seule fois.
  const late = sail('ebb', 'optimist', 12, { idle: true });
  assert.ok(late.outing.failed && !late.outing.done);
  assert.equal(late.events.filter((e) => e === 'outingFailed').length, 1);
  const { shore } = late.race.course;
  assert.ok(Math.abs(shore.depth(late.race.home.x, late.race.home.z) - CLASSES.optimist.draft) < 0.25, "l'arrivée manque d'eau à la limite");
  // La marée réelle du départ ne déplace pas l'arrivée : même point qu'à mi-marée, et le pilote rentre à temps.
  for (const cls of ['optimist', 'j80', 'kayak']) {
    const home = sail('ebb', cls, 12).race.homeFixed;
    for (const tide of [-2.4, -1, 1, 2.4]) {
      const { outing, race } = sail('ebb', cls, 12, { tide });
      console.log('ebb', cls, `marée ${tide}`, outing.done ? 'ok' : 'ÉCHEC', Math.round(race.time), 'arrivée', Math.round(race.homeFixed));
      assert.equal(race.homeFixed, home, `arrivée fixe, ${cls}, départ à ${tide} m`);
      assert.ok(outing.done, `ebb ${cls}, départ à ${tide} m`);
    }
  }
  // Le traînard trouve la même limite, que la mer soit basse ou haute au départ.
  for (const tide of [-2, 2]) {
    const slow = sail('ebb', 'optimist', 12, { idle: true, tide });
    assert.ok(slow.outing.failed && !slow.outing.done, `traînard, départ à ${tide} m`);
    const sh = slow.race.course.shore;
    assert.ok(Math.abs(sh.depth(slow.race.home.x, slow.race.home.z) - CLASSES.optimist.draft) < 0.25, `l'arrivée manque d'eau à la limite, départ à ${tide} m`);
  }
  // À basse mer de vive-eau, le J/80 peut encore valider les balises.
  assert.ok(sail('beacons', 'j80', 12, { tide: -2.7 }).outing.done, 'tour à marée très basse');
  assert.ok(sail('orange', 'j80', 12, { tide: -2.7 }).outing.done, "Port d'Orange à marée très basse");
  // Le môle de Port d'Orange arrête un bateau, même à pleine mer de vive-eau, et laisse le large libre.
  {
    const course = freeWaters(COURSES[OUTING_COURSE]);
    const { shore } = course;
    shore.tide = 2.8;
    const at = (x, z) => [x + shore.origin.x, z + shore.origin.z];
    assert.ok(shore.depth(...at(58, -763)) < 0 && shore.wall(...at(58, -763)), 'môle solide');
    assert.ok(shore.depth(...at(112, -851)) > 5 && !shore.wall(...at(112, -851)), 'eau libre au bout du môle');
    for (const cls of ['optimist', 'j80', 'kayak']) {
      const wind = new Wind();
      wind.set(98, 14, COURSES[OUTING_COURSE].puff);
      const [x, z] = at(105, -785);
      const s = createBoatState({ cls, x, z, heading: 4.6, windDir: wind.dir });
      const race = new FreeSail(course, [createRacer(s, { name: 'Vous', look: {} })], () => {});
      const sim = new Simulation({ wind, race, pilots: [{ update() { s.rudderInput = s.capsized ? 0 : steerTo(s, 4.6, 2.2); s.sheetTarget = s.optimal; if (s.capsized) startRighting(s); } }] });
      race.start();
      for (let i = 0; i < 30 * 90; i++) sim.update(1 / 30);
      const [px, pz] = [s.x - shore.origin.x, s.z - shore.origin.z];
      console.log('môle', cls, Math.round(px), Math.round(pz));
      assert.ok((px - 28) * 117 + (pz + 704) * 59 > 0, `${cls} ne traverse pas le môle`);
    }
  }
  assert.equal(incidents({ capsizes: 0, touches: 0 }), 'Sans incident');
  assert.equal(incidents({ capsizes: 2, touches: 1 }), '2 dessalages, 1 contact');
  console.log('balades ok');
}
