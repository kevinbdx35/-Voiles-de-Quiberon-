// Modèle 3D de l'Optimist, généré par sections de coque, et animation de tous les bateaux.
import * as THREE from 'three';
import { WAKES } from './wake.js';
import { Gennaker } from './gennaker.js';
import { Builder, cap, loft, stretchBetween } from './geometry.js';
import { fusionModel, Jib } from './fusion.js';
import { topazModel } from './topaz.js';
import { CLASSES } from './classes.js';
import { birdyfishModel } from './birdyfish.js';
import { j80Model } from './j80.js';
import { Pennant, Sail } from './sail.js';
import { Sailor, mateLook } from './sailor.js';
import { soakAll } from './wet.js';
import { clamp, damp, dampAngle, lerp } from './util.js';

const LENGTH = 2.36;
const BOW = -LENGTH / 2;
const WHITE = '#ffffff';

// Plan de formes : [abscisse 0=étrave 1=tableau, demi-bau livet, demi-largeur fond, hauteur fond, hauteur livet]
const LINES = [
  [0.0, 0.29, 0.215, 0.155, 0.43],
  [0.07, 0.345, 0.265, 0.075, 0.4],
  [0.18, 0.43, 0.335, -0.005, 0.365],
  [0.33, 0.515, 0.41, -0.07, 0.335],
  [0.5, 0.56, 0.45, -0.1, 0.318],
  [0.68, 0.56, 0.455, -0.095, 0.312],
  [0.85, 0.525, 0.425, -0.055, 0.315],
  [1.0, 0.465, 0.375, 0.0, 0.325],
];

function lineAt(t) {
  let i = 0;
  while (i < LINES.length - 2 && LINES[i + 1][0] < t) i++;
  const p0 = LINES[Math.max(0, i - 1)];
  const p1 = LINES[i];
  const p2 = LINES[i + 1];
  const p3 = LINES[Math.min(LINES.length - 1, i + 2)];
  const u = (t - p1[0]) / (p2[0] - p1[0]);
  const f = (k) => {
    const m1 = ((p2[k] - p0[k]) / (p2[0] - p0[0])) * (p2[0] - p1[0]);
    const m2 = ((p3[k] - p1[k]) / (p3[0] - p1[0])) * (p2[0] - p1[0]);
    const u2 = u * u;
    const u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * p1[k] + (u3 - 2 * u2 + u) * m1 + (-2 * u3 + 3 * u2) * p2[k] + (u3 - u2) * m2;
  };
  return { hb: f(1), fb: f(2), yb: f(3), yg: f(4) };
}

const stationZ = (t, y) => BOW + t * LENGTH - (1 - t) ** 6 * (y - 0.15) * 0.32; // étrave légèrement élancée

/** Section transversale complète, de bâbord à tribord. inset > 0 pour le vaigrage intérieur. */
function section(t, inset = 0) {
  const { hb, fb, yb, yg } = lineAt(t);
  const half = [];
  const h = hb - inset;
  const f = fb - inset;
  const y0 = yb + inset;
  half.push([0, y0 - 0.006], [f * 0.5, y0 - 0.003], [f * 0.86, y0], [f * 0.96, y0 + 0.006]);
  half.push([f + 0.004, y0 + 0.024], [f + 0.014, y0 + 0.052]);
  for (const k of [0.3, 0.55, 0.8, 1]) {
    const w = lerp(f + 0.008, h, k) + Math.sin(k * Math.PI) * 0.012;
    half.push([w, lerp(y0 + 0.03, yg, k)]);
  }
  const pts = [];
  for (let i = half.length - 1; i > 0; i--) pts.push([-half[i][0], half[i][1], stationZ(t, half[i][1])]);
  for (const [x, y] of half) pts.push([x, y, stationZ(t, y)]);
  return pts;
}

const stations = (n, a = 0, b = 1) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);

function hullGeometry() {
  const list = stations(22).map((t) => section(t));
  const b = new Builder();
  b.add(loft(list, { flip: true }), '#ffffff');
  b.add(cap(list[0], true), '#ffffff');
  b.add(cap(list[list.length - 1], false), '#ffffff');
  return b.build();
}

/** Coque simplifiée pour les Optimist du décor. */
export function pramShell() {
  const outer = stations(9).map((t) => section(t));
  const inner = stations(6, 0.02, 0.98).map((t) => section(t, 0.022));
  const join = (list) => new Builder().add(loft(list), WHITE).add(cap(list[0]), WHITE).add(cap(list[list.length - 1]), WHITE).build();
  const curve = new THREE.CatmullRomCurve3(gunwale(0.004), true, 'catmullrom', 0.08);
  return { hull: join(outer), inside: join(inner), rim: new THREE.TubeGeometry(curve, 44, 0.022, 4, true) };
}

/** Contour du livet, pour le liston et le bouchon d'eau. */
function gunwale(out = 0, dy = 0) {
  const port = [];
  const star = [];
  for (const t of stations(26)) {
    const { hb, yg } = lineAt(t);
    const z = stationZ(t, yg) + (t === 0 ? -out : t === 1 ? out : 0);
    star.push(new THREE.Vector3(hb + out, yg + dy, z));
    port.push(new THREE.Vector3(-hb - out, yg + dy, z));
  }
  return [...star, ...port.reverse()];
}

function stripeGeometry() {
  const sides = [-1, 1].map((s) => {
    const rows = stations(22, 0.015, 0.99).map((t) => {
      const { hb, fb, yb, yg } = lineAt(t);
      return [0.66, 0.74, 0.82].map((k) => {
        const w = lerp(fb + 0.008, hb, k) + Math.sin(k * Math.PI) * 0.012 + 0.0035;
        const y = lerp(yb + 0.03, yg, k);
        return [s * w, y, stationZ(t, y)];
      });
    });
    return loft(rows, { flip: s > 0 });
  });
  const b = new Builder();
  sides.forEach((g) => b.add(g, '#ffffff'));
  return b.build();
}

function interiorGeometry() {
  const b = new Builder();
  const GEL = '#e9ebe6';
  const WOOD = '#b98a55';
  const list = stations(14, 0.018, 0.982).map((t) => section(t, 0.022));
  b.add(loft(list), GEL);
  b.add(cap(list[0], true), GEL);
  b.add(cap(list[list.length - 1], false), GEL);
  // Liston arrondi en caoutchouc.
  const curve = new THREE.CatmullRomCurve3(gunwale(0.004), true, 'catmullrom', 0.08);
  b.add(new THREE.TubeGeometry(curve, 76, 0.021, 6, true), '#2a333c');
  // Banc de mât, barrot central et puits de dérive.
  const beam = (t, y, h, d, color) => {
    const l = lineAt(t);
    const w = lerp(l.fb, l.hb, clamp((y - l.yb) / (l.yg - l.yb), 0, 1)) - 0.024;
    b.add(new THREE.BoxGeometry(w * 2, h, d), color, { pos: [0, y, BOW + t * LENGTH] });
  };
  beam(0.215, 0.29, 0.024, 0.17, WOOD);
  beam(0.5, 0.1, 0.24, 0.022, GEL);
  beam(0.5, 0.225, 0.02, 0.07, WOOD);
  b.add(new THREE.BoxGeometry(0.055, 0.29, 0.37), GEL, { pos: [0, 0.075, -0.2] });
  b.add(new THREE.BoxGeometry(0.075, 0.018, 0.39), WOOD, { pos: [0, 0.226, -0.2] });
  // Réserves de flottabilité et leurs sangles.
  const bag = (a, c, r) => {
    b.capsule(a, c, r, '#f4f5f1');
    for (const k of [0.25, 0.75]) {
      const p = a.map((v, i) => lerp(v, c[i], k));
      b.add(new THREE.TorusGeometry(r + 0.004, 0.008, 3, 12), '#2a333c', { pos: p });
    }
  };
  for (const s of [-1, 1]) bag([s * 0.395, 0.13, 0.12], [s * 0.36, 0.14, 0.78], 0.085);
  b.capsule([-0.17, 0.2, -0.95], [0.17, 0.2, -0.95], 0.095, '#f4f5f1');
  // Sangle de rappel, écope attachée, taquet, renforts de tableau.
  b.add(new THREE.BoxGeometry(0.05, 0.008, 1.0), '#1b2229', { pos: [0, 0.03, 0.55] });
  b.add(new THREE.CylinderGeometry(0.07, 0.055, 0.12, 14, 1, true), '#d3352b', { pos: [0.16, 0.0, -0.52] });
  b.add(new THREE.CircleGeometry(0.056, 14), '#b32a21', { pos: [0.16, -0.055, -0.52], rot: [-Math.PI / 2, 0, 0] });
  b.add(new THREE.BoxGeometry(0.17, 0.2, 0.03), WOOD, { pos: [0, 0.215, 1.145] });
  b.rod([0, -0.05, 0.02], [0, 0.03, 0.02], 0.018, '#59646e');
  b.add(new THREE.TorusGeometry(0.026, 0.009, 6, 14), '#20272e', { pos: [0, 0.055, 0.02] });
  // Pied et emplanture de mât.
  b.rod([0, -0.05, -0.675], [0, 0.0, -0.675], 0.05, '#59646e', 0.04);
  b.add(new THREE.TorusGeometry(0.034, 0.012, 6, 16), '#20272e', { pos: [0, 0.305, -0.675], rot: [Math.PI / 2, 0, 0] });
  // Dérive sabre.
  const board = new THREE.Shape();
  board.moveTo(-0.14, 0.34);
  board.lineTo(0.14, 0.34);
  board.lineTo(0.14, -0.68);
  board.quadraticCurveTo(0.12, -0.8, -0.02, -0.8);
  board.quadraticCurveTo(-0.13, -0.78, -0.14, -0.66);
  board.closePath();
  const blade = new THREE.ExtrudeGeometry(board, { depth: 0.014, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.004, bevelSegments: 2, curveSegments: 8 });
  b.add(blade, WOOD, { pos: [0.007, 0, -0.2], rot: [0, -Math.PI / 2, 0] });
  b.rod([0, 0.35, -0.29], [0, 0.35, -0.11], 0.017, '#20272e');
  return b.build();
}

function rudderGeometry() {
  const b = new Builder();
  const s = new THREE.Shape();
  s.moveTo(0.02, 0.36);
  s.lineTo(0.13, 0.36);
  s.lineTo(0.15, 0.1);
  s.lineTo(0.27, -0.02);
  s.lineTo(0.26, -0.42);
  s.quadraticCurveTo(0.22, -0.5, 0.12, -0.49);
  s.quadraticCurveTo(0.04, -0.44, 0.03, -0.3);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.014, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.004, bevelSegments: 2, curveSegments: 8 });
  b.add(g, '#b98a55', { pos: [0.007, 0, 0], rot: [0, -Math.PI / 2, 0] });
  b.rod([0, 0.3, 0.02], [0, 0.3, 0.13], 0.03, '#59646e');
  b.rod([0, 0.355, 0.1], [0, 0.385, -0.56], 0.015, '#aeb8c0');
  b.add(new THREE.SphereGeometry(0.019, 8, 6), '#20272e', { pos: [0, 0.385, -0.56] });
  for (const y of [0.08, 0.26]) b.rod([0, y - 0.02, 0.005], [0, y + 0.02, 0.005], 0.014, '#aeb8c0');
  return b.build();
}

function mastGeometry(sprit) {
  const b = new Builder();
  const ALU = '#c3cbd1';
  const top = sprit ? 2.3 : 2.86;
  b.rod([0, -0.04, 0], [0, top, 0], 0.022, ALU, 0.019, 14);
  b.add(new THREE.SphereGeometry(0.024, 10, 8), '#20272e', { pos: [0, top, 0] });
  b.rod([0, top, 0], [0, top + 0.3, 0], 0.004, '#20272e', 0.003, 5);
  return { geometry: b.build(), top };
}

function boomGeometry(sprit) {
  const b = new Builder();
  const ALU = '#c3cbd1';
  b.rod([0, 0, 0.03], [0, 0.02, 2.06], 0.019, ALU, 0.017, 12);
  b.add(new THREE.SphereGeometry(0.024, 8, 6), '#20272e', { pos: [0, 0.02, 2.06] });
  b.add(new THREE.TorusGeometry(0.024, 0.01, 6, 12), '#20272e', { pos: [0, 0, 0.03] });
  // Transfilage de la voile sur la bôme et le mât.
  for (let i = 0; i < 8; i++) b.add(new THREE.TorusGeometry(0.026, 0.0035, 3, 7), '#eef0ec', { pos: [0, 0.014 + i * 0.002, 0.2 + i * 0.25] });
  for (let i = 0; i < (sprit ? 7 : 9); i++) b.add(new THREE.TorusGeometry(0.03, 0.0035, 3, 7), '#eef0ec', { pos: [0, 0.12 + i * 0.24, 0.006], rot: [Math.PI / 2, 0, 0] });
  for (const z of [0.86, 1.06]) b.add(new THREE.TorusGeometry(0.02, 0.009, 6, 12), '#20272e', { pos: [0, -0.035, z] });
  if (sprit) {
    // Estrope de livarde : elle règle la tension du pic le long du mât.
    b.rod([0.03, 0.42, 0.02], [0.012, 1.02, 0.02], 0.005, '#d3352b', 0.005, 5);
    b.add(new THREE.TorusGeometry(0.026, 0.008, 5, 10), '#20272e', { pos: [0, 1.02, 0], rot: [Math.PI / 2, 0, 0] });
  }
  return b.build();
}

/** Couvercle invisible au livet : il n'écrit que la profondeur et empêche la mer d'entrer. */
function lidGeometry() {
  const rows = stations(26, 0.004, 0.996).map((t) => {
    const { hb, yg } = lineAt(t);
    const z = stationZ(t, yg);
    return [[-hb, yg, z], [0, yg + 0.004, z], [hb, yg, z]];
  });
  return loft(rows, { flip: true });
}

const optimistModel = {
  geometry: () => ({ hull: hullGeometry(), stripe: stripeGeometry(), interior: interiorGeometry(), rudder: rudderGeometry(), lid: lidGeometry() }),
  mast: (look) => mastGeometry(look.sail === 'sprit'),
  boom: (look) => boomGeometry(look.sail === 'sprit'),
  scale: 1,
  half: 1,
  wake: WAKES.optimist,
  beam: 0.5,
  mastZ: -0.675,
  mastY: 0,
  rake: 0.045,
  boomY: 0.5,
  rudderZ: 1.19,
  sheet: { reach: 0.96, floor: [0, 0.06, 0.02], hand: [0.24, 0.42, 0.16] },
  tiller: { length: 0.56, y: 0.385, hand: [0.27, 0.45, 0.52] },
  seat: { x: 0.47, y: 0.31, z: 0.34 },
};

const MODELS = { optimist: optimistModel, fusion: fusionModel, topaz: topazModel, j80: j80Model, birdyfish: birdyfishModel };
const RISE = CLASSES.birdyfish.foil.rise;
const geometries = new Map();
function geometryOf(model) {
  if (!geometries.has(model)) geometries.set(model, model.geometry());
  return geometries.get(model);
}

let shared = null;
function sharedParts() {
  shared ??= {
    rope: new THREE.CylinderGeometry(0.007, 0.007, 1, 6),
    lidMaterial: new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide }),
    detail: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.05, side: THREE.DoubleSide, envMapIntensity: 0.8 }),
    metal: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.55 }),
    ropeMaterial: new THREE.MeshStandardMaterial({ color: '#d9dcd6', roughness: 0.9 }),
  };
  return shared;
}

/** Les deux équipiers de rappel du J/80. */
const railLook = (helm, i) => ({ skin: (Number(helm.skin) + 2 + i) % 4, headgear: i ? 'cap' : 'beanie', jacket: i ? '#f5b81c' : '#d3352b' });

export class Boat {
  constructor(look, { player = false } = {}) {
    this.player = player;
    this.group = new THREE.Group();
    this.group.rotation.order = 'YXZ';
    this.lids = [];
    this.rain = 0; // pluie qui tombe, 0 à 1
    this.wetCloth = { value: 0 };
    this.wetCrew = { value: 0 };
    this.build(look);
    this.phase = Math.random() * 10;
    this.pitch = 0;
    this.nose = 0; // foils : cabré au décollage, nez qui pique au décrochage
    this.flight = 0;
    this.roll = 0;
    this.y = 0;
    this.time = 0;
    this.trail = null;
    this.vec = Array.from({ length: 6 }, () => new THREE.Vector3());
  }

  build(look) {
    this.look = look;
    const M = MODELS[look.type] ?? optimistModel;
    this.model = M;
    const G = { ...sharedParts(), ...geometryOf(M) };
    const mesh = (g, m, parent = this.group, cast = true) => {
      const o = new THREE.Mesh(g, m);
      o.castShadow = cast;
      o.receiveShadow = true;
      parent.add(o);
      return o;
    };
    this.paint = new THREE.MeshStandardMaterial({ color: look.hull, roughness: 0.24, metalness: 0.02, envMapIntensity: 1.1 });
    const light = new THREE.Color(look.hull).getHSL({}).l > 0.75;
    this.trim = new THREE.MeshStandardMaterial({ color: light ? '#1c5fa8' : '#f7f8f4', roughness: 0.35 });
    mesh(G.hull, this.paint);
    if (G.stripe) mesh(G.stripe, this.trim, this.group, false);
    mesh(G.interior, G.detail);
    if (G.lid) {
      this.lid = mesh(G.lid, G.lidMaterial, this.group, false);
      this.lid.receiveShadow = false;
      this.lid.renderOrder = 2;
    }

    // Un safran, ou un par coque reliés par une barre.
    this.rudders = (M.hullX ? [-M.hullX, M.hullX] : [0]).map((x) => {
      const r = new THREE.Group();
      r.position.set(x, 0, M.rudderZ);
      mesh(G.rudder, G.detail, r);
      this.group.add(r);
      return r;
    });
    [this.rudder] = this.rudders;
    this.bar = G.bar ? mesh(G.bar, G.detail) : null;

    // Gréement, avec un léger quête arrière.
    this.rig = new THREE.Group();
    this.rig.position.set(0, M.mastY, M.mastZ);
    this.rig.rotation.x = M.rake;
    this.group.add(this.rig);
    const mast = M.mast(look);
    this.mastTop = mast.top;
    mesh(mast.geometry, G.metal, this.rig);
    this.boom = new THREE.Group();
    this.boom.position.y = M.boomY;
    this.rig.add(this.boom);
    const boomGeo = M.boom(look);
    mesh(boomGeo, G.metal, this.boom);
    this.sail = new Sail({ shape: M.sail ?? look.sail, number: look.number, color: look.numberColor });
    this.boom.add(this.sail.group);
    this.jib = M.jib ? new Jib(new Sail({ shape: M.jib.sail ?? 'jib' }), M.jib.sail ? M.jib : null) : null;
    if (this.jib) this.group.add(this.jib.group);
    this.kite = M.spi ? new Gennaker(M.spi === true ? null : look.spi ? { ...M.spi, tint: look.spi } : M.spi) : null;
    if (this.kite) this.group.add(this.kite.group);
    this.pennant = new Pennant(this.player ? '#f5b81c' : look.hull);
    this.vane = new THREE.Group();
    this.vane.position.y = mast.top + 0.24;
    this.vane.add(this.pennant.mesh);
    this.rig.add(this.vane);
    this.owned = [mast.geometry, boomGeo, this.pennant.geometry, this.pennant.mesh.material, this.paint, this.trim];

    this.ropes = Array.from({ length: M.jib ? 6 : 2 }).map(() => mesh(G.rope, G.ropeMaterial, this.group, false));
    this.stick = mesh(G.rope, G.metal, this.group, false);
    this.sailor = new Sailor(look.sailor, M.seat, M.trapeze, M.size);
    this.group.add(this.sailor.root);
    // Équipier de foc, assis devant le barreur.
    this.mate = M.crew && (M.crew.always || Number(look.crew) !== 1) ? new Sailor(mateLook(look.sailor), M.crew.seat, M.trapeze, M.size) : null;
    this.rail = (M.rail ?? []).map((seat, i) => new Sailor(railLook(look.sailor, i), seat, null, M.size));
    for (const r of this.rail) this.group.add(r.root);
    if (this.mate) this.group.add(this.mate.root);
    // Câbles de trapèze, du mât à la ceinture.
    this.wires = M.trapeze ? [this.sailor, this.mate].filter(Boolean).map((who) => ({ who, rope: mesh(G.rope, G.ropeMaterial, this.group, false) })) : [];
    this.dive = 0;
    for (const part of [this.sail, this.jib, this.kite]) soakAll(part?.group, this.wetCloth);
    for (const who of [this.sailor, this.mate, ...this.rail]) soakAll(who?.root, this.wetCrew);
  }

  /** La pluie et le chavirage trempent tout ; les embruns, l'équipage. Le vent sèche lentement. */
  soak(s, speed, dt) {
    const splash = s.flight > 0.5 || this.model.steady ? 0 : clamp((speed - 2.6) / 2.4, 0, 0.7);
    const settle = (wet, target) => { wet.value = damp(wet.value, target, target > wet.value ? (s.capsized ? 3 : 0.25) : 0.03, dt); };
    settle(this.wetCloth, s.capsized ? 1 : this.rain);
    settle(this.wetCrew, s.capsized ? 1 : Math.max(this.rain, splash));
  }

  setLook(look) {
    this.teardown();
    this.build(look);
  }

  teardown() {
    this.sail.dispose();
    this.jib?.dispose();
    this.kite?.dispose();
    this.sailor.dispose();
    this.mate?.dispose();
    this.rail.forEach((r) => r.dispose());
    this.owned.forEach((o) => o.dispose());
    this.group.clear();
  }

  /**
   * Synchronise le modèle avec la physique.
   * @param s état physique, @param waves houle, @param dt durée de l'image
   */
  update(s, waves, dt, near = true) {
    this.time += dt;
    const t = this.time + this.phase;
    const fx = Math.sin(s.heading);
    const fz = -Math.cos(s.heading);
    const h = (f, r) => waves.height(s.x + fx * f - fz * r, s.z + fz * f + fx * r);
    const M = this.model;
    const bow = h(M.half, 0);
    const stern = h(-M.half, 0);
    const port = h(0, -M.beam);
    const star = h(0, M.beam);
    const speed = Math.hypot(s.u, s.v);
    this.soak(s, speed, dt);

    // Flottaison amortie : la coque suit la vague avec de l'inertie.
    // Foils : la coque monte au-dessus de l'eau et ne suit presque plus les vagues.
    const flight = M.foilX ? s.flight : 0;
    this.y = damp(this.y, ((bow + stern + port + star) / 4) * (1 - 0.65 * flight) + flight * RISE, 9, dt);
    const planing = clamp((speed - 1.6) / 2, 0, 1);
    this.pitch = damp(this.pitch, Math.atan2(bow - stern, 2 * M.half) * 0.8 * (1 - 0.8 * flight) + 0.012 + planing * (M.steady ? 0.004 : M.hullX || M.foilX ? 0.015 : 0.05), M.steady ? 4 : 7, dt);
    this.roll = damp(this.roll, Math.atan2(star - port, 2 * M.beam) * 0.42 * (1 - 0.8 * flight), 6, dt);
    const heel = s.heel * (M.steady ? 1 : M.hullX ? (s.capsized ? 1.08 : 1) : s.capsized || M.foilX ? 1 : 1.15);
    // Catamaran : il pivote sur la coque sous le vent, et pique du nez quand les étraves plongent.
    const lift = M.hullX ? Math.abs(Math.sin(heel)) * M.hullX : 0;
    if (M.foilX) {
      const climb = dt > 1e-3 ? (flight - this.flight) / dt : 0;
      this.flight = flight;
      this.nose = damp(this.nose, s.capsized ? 0 : s.stall > 0.9 ? -0.15 : clamp(climb * 0.11, -0.03, 0.08), s.stall > 0.9 ? 7 : 3.5, dt);
    } else this.nose = this.flight = 0;
    this.dive = damp(this.dive, s.pitchpole ? (s.righting ? 0 : 0.5 * Math.exp(-s.capsizeTime * 0.7)) : (s.dive || 0) ** 1.5 * 0.2, 4, dt);
    this.group.position.set(s.x, this.y + 0.015 - (s.capsized ? (M.hullX ? 0.24 : 0.12) : 0) + (M.steady || M.foilX ? 0 : planing * 0.03) + lift, s.z);
    this.group.rotation.set(this.pitch + this.nose - this.dive, -s.heading, -heel + this.roll);

    const helm = damp(this.rudder.rotation.y, s.rudder * 1.05, 14, dt);
    for (const r of this.rudders) r.rotation.y = helm;
    // Bôme : + = tribord ; une rotation positive autour de Y l'amène vers tribord.
    this.boom.rotation.y = s.boom;
    const lee = Math.sign(s.boom) || -s.windSide;
    const load = clamp((s.aws * s.aws) / 60, 0.15, 1);
    const cloth = { lee, fill: 0.45 + load * 0.75, luff: s.capsized ? 0 : s.luff, wind: s.aws, time: t };
    this.sail.update(dt, cloth);
    this.jib?.update(dt, cloth, s.boom, s.furl);
    this.kite?.update(dt, s, t);
    this.vane.rotation.y = dampAngle(this.vane.rotation.y, -s.awa, 6, dt);
    this.pennant.update(t, s.aws);

    // Écoute : bôme -> poulie de fond -> main du navigateur.
    // De loin, les détails fins ne coûtent plus rien.
    for (const o of [...this.ropes, this.stick, this.sailor.legs]) o.visible = near;
    if (this.mate) this.mate.legs.visible = near;
    for (const r of this.rail) r.legs.visible = near;
    const [blockBoom, blockFloor, handSheet, handTiller, tillerEnd, mateHand] = this.vec;
    const rad = M.sheet.reach;
    blockBoom.set(Math.sin(s.boom) * rad, M.mastY + M.boomY - 0.05 - (M.sheet.drop ?? 0), M.mastZ + Math.cos(s.boom) * rad);
    blockFloor.set(...M.sheet.floor);
    const side = clamp(this.sailor.side, -1, 1);
    const pump = Math.sin(t * 0.8) * 0.015 + (s.maneuver ? Math.sin(t * 9) * 0.05 : 0);
    handSheet.set(side * M.sheet.hand[0], M.sheet.hand[1] + pump, M.sheet.hand[2]);
    const ra = this.rudder.rotation.y;
    tillerEnd.set(-Math.sin(ra) * M.tiller.length, M.tiller.y, M.rudderZ - Math.cos(ra) * M.tiller.length);
    this.bar?.position.copy(tillerEnd);
    handTiller.set(side * M.tiller.hand[0] + tillerEnd.x * 0.35, M.tiller.hand[1], M.tiller.hand[2]);
    // Bateau couché : l'équipier s'accroche au bord resté hors de l'eau.
    const pose = { side: s.capsized ? -Math.sign(s.heel || 1) : s.windSide, hike: s.capsized ? 0 : s.hike, turn: s.rudder, luff: s.luff, time: t };
    this.sailor.update(dt, pose, handTiller, handSheet);
    stretchBetween(this.ropes[0], blockBoom, blockFloor);
    stretchBetween(this.ropes[1], blockFloor, this.sailor.grip(side < 0 ? 0 : 1, handSheet));
    stretchBetween(this.stick, tillerEnd, this.sailor.grip(side < 0 ? 1 : 0, handTiller));
    this.rail.forEach((r, i) => {
      const { x, y, z } = M.rail[i];
      const p = clamp(r.side, -1, 1) * (x + 0.12);
      r.update(dt, { ...pose, turn: 0, time: t + i * 1.9 }, handTiller.set(p, y + 0.56, z - 0.26), handSheet.set(p, y + 0.56, z + 0.26));
    });
    for (const { who, rope } of this.wires) {
      rope.visible = near && who.wire > 0.5;
      if (rope.visible) stretchBetween(rope, blockBoom.set(...M.trapeze.wire), who.hips);
    }
    if (!this.jib) return;
    // Écoute de grand-voile : bout de bôme -> patte-d'oie du tableau.
    const { end, bridle } = M.sheet;
    stretchBetween(this.ropes[4], mateHand.set(Math.sin(s.boom) * end, M.mastY + M.boomY - 0.06 - (M.sheet.drop ?? 0), M.mastZ + Math.cos(s.boom) * end), handSheet.set(...bridle));
    // Écoute de foc : point d'écoute -> filoir -> mains de l'équipier (ou taquet en solo).
    stretchBetween(this.ropes[2], this.jib.clew, this.jib.lead);
    if (this.mate) {
      const ms = clamp(this.mate.side, -1, 1);
      const [aft, fore] = M.crew.sheet;
      this.mate.update(dt, { ...pose, turn: 0, time: t + 2.7 }, handTiller.set(ms * aft[0], aft[1] - pump, aft[2]), handSheet.set(ms * fore[0], fore[1] - pump, fore[2]));
      this.mate.grip(ms < 0 ? 0 : 1, mateHand);
    } else mateHand.set(...(M.cleat ?? [0, 0.24, 0.05]));
    // Spi en l'air : c'est son écoute que l'équipier tient.
    const kite = s.spi > 0.01 ? this.kite : null;
    this.ropes[5].visible = near && !!kite;
    if (kite) stretchBetween(this.ropes[5], kite.clew, kite.lead);
    stretchBetween(this.ropes[3], kite && s.spi > 0.5 ? kite.lead : this.jib.lead, mateHand);
  }

  dispose() {
    this.teardown();
    this.group.removeFromParent();
  }
}
