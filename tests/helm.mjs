// Barre progressive : dosage, bords d'écran, retour au milieu, virement assisté et clavier.
import assert from 'node:assert/strict';

const on = () => {
  const l = {};
  return { l, addEventListener: (t, f) => { (l[t] ??= []).push(f); }, fire: (t, e) => (l[t] ?? []).forEach((f) => f({ preventDefault() {}, ...e })) };
};
globalThis.window = on();
const { Controls, helmCurve, helmDrag } = await import('../src/controls.js');
const { createBoatState } = await import('../src/physics.js').then((m) => ({ createBoatState: m.createBoatState ?? m.createBoat ?? m.createState }));

assert.equal(helmDrag(64), 1);
assert.equal(helmDrag(-200), -1);
assert.equal(helmDrag(-30, 30), -1, "près du bord gauche, toute la barre reste accessible");
assert.equal(helmCurve(0.02), 0, 'un pouce qui tremble ne barre pas');
assert.equal(helmCurve(1), 1);
assert.equal(helmCurve(-1), -1);
assert.ok(helmCurve(0.5) > 0.2 && helmCurve(0.5) < 0.45, 'début de course doux');
for (let p = 0.05; p < 1; p += 0.05) assert.ok(helmCurve(p + 0.05) > helmCurve(p), 'toujours croissant');

const track = { ...on(), style: { setProperty(k, v) { this[k] = v; } }, setAttribute() {}, setPointerCapture() {}, classList: { add() {}, remove() {} } };
const c = new Controls(on(), () => {});
c.bindHelm(track);
c.enabled = true;
assert.equal(typeof createBoatState, 'function');
const s = createBoatState();
const run = (t) => { for (let i = 0; i < t * 60; i++) c.apply(s, 1 / 60); };

track.fire('pointerdown', { pointerId: 1, clientX: 90 });
track.fire('pointermove', { pointerId: 1, clientX: 122 });
run(1);
assert.ok(Math.abs(s.rudderInput - helmCurve(0.5)) < 1e-6, 'demi-course : barre partielle et tenue');
track.fire('pointerdown', { pointerId: 2, clientX: 40 });
track.fire('pointermove', { pointerId: 2, clientX: 0 });
run(0.2);
assert.ok(s.rudderInput > 0, 'un second doigt est ignoré');
track.fire('pointerup', { pointerId: 1 });
run(0.5);
assert.equal(s.rudderInput, 0, 'la barre se redresse');
assert.equal(track.style['--p'], '0.000');

c.startManeuver(s);
assert.ok(c.maneuver);
track.fire('pointerdown', { pointerId: 3, clientX: 90 });
run(0.05);
assert.ok(c.maneuver, "poser le pouce n'interrompt pas le virement");
track.fire('pointermove', { pointerId: 3, clientX: 60 });
run(0.05);
assert.equal(c.maneuver, null, 'barrer reprend la main');
c.release();
assert.equal(c.helm, null, 'pause : la barre est lâchée');

window.fire('keydown', { key: 'ArrowLeft', code: 'ArrowLeft' });
run(1);
assert.equal(s.rudderInput, -1, 'le clavier garde toute la barre');
console.log('Barre progressive : tout est bon.');
