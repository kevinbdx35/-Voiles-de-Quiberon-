// Forme des spis : surface réelle, épaules, coupes distinctes ; foc du J/80 enroulé sous spi.
import assert from 'node:assert/strict';
import { COLS, CUTS, ROWS, clewAt, kiteArea, shapeKite } from '../src/kite.js';
import { FUSION } from '../src/gennaker.js';
import { topazModel } from '../src/topaz.js';
import { birdyfishModel } from '../src/birdyfish.js';
import { j80Model } from '../src/j80.js';
import { CLASSES } from '../src/classes.js';
import { createBoatState, stepBoat, toggleSpi } from '../src/physics.js';

const shape = (spec, over = {}) => {
  const p = new Float32Array((COLS + 1) * (ROWS + 1) * 3);
  const side = over.side ?? 1;
  shapeKite(p, { cut: CUTS[spec.cut], tack: spec.tack, head: spec.head, clew: clewAt(spec, side, 0.4), side, fill: 1, up: 1, deep: 0.4, ...over });
  assert.ok(p.every(Number.isFinite));
  return p;
};
for (const [cls, model] of [['fusion', {}], ['topaz', topazModel], ['j80', j80Model], ['birdyfish', birdyfishModel]]) {
  const spec = { ...FUSION, ...model.spi };
  const real = CLASSES[cls].spi.area;
  const area = kiteArea(spec);
  console.log(`${cls} : ${area.toFixed(1)} m² dessinés pour ${real} m²`);
  assert.ok(Math.abs(area / real - 1) < 0.06, cls);
  // Têtière et amure restent fixées, et la toile est symétrique d'un bord à l'autre.
  const [a, b] = [shape({ ...spec, tack: [0, spec.tack[1], spec.tack[2]] }), shape({ ...spec, tack: [0, spec.tack[1], spec.tack[2]] }, { side: -1 })];
  const last = ROWS * (COLS + 1) * 3;
  assert.ok(Math.hypot(...spec.head.map((v, i) => v - a[last + i])) < 0.02);
  for (let q = 0; q < a.length; q += 3) assert.ok(Math.abs(a[q] + b[q]) < 1e-3 && Math.abs(a[q + 2] - b[q + 2]) < 1e-3);
  assert.ok(Math.min(...a.filter((_, i) => i % 3 === 1)) > 0.2, 'la bordure reste hors de l\'eau');
  // En plein empannage et à moitié envoyé, rien ne casse.
  for (const over of [{ side: 0 }, { side: 0.3 }, { up: 0 }, { up: 0.4, fill: 0, flap: 1, time: 3 }]) shape(spec, over);
}
assert.ok(CUTS.topaz.draft < CUTS.fusion.draft && CUTS.fusion.draft < CUTS.j80.draft);

const s = createBoatState({ cls: 'j80', heading: -2.3, u: 2, twa: 2.3 });
const go = (sec) => { for (let i = 0; i < sec * 60; i++) { s.sheetTarget = s.optimal; stepBoat(s, { speed: 5, dir: 0 }, 1 / 60); } };
toggleSpi(s);
go(6.5);
assert.ok(s.spi < 1 && s.furl === 0, 'le foc attend que le spi soit établi');
go(4);
assert.ok(s.spi === 1 && s.furl === 1);
toggleSpi(s);
go(1.5);
assert.ok(s.spi === 1 && s.furl > 0 && s.furl < 1, 'le foc se déroule avant l\'affalage');
go(8);
assert.ok(s.spi === 0 && s.furl === 0);
console.log('Coupe des spis : ok');
