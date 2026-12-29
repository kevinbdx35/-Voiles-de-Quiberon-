// Lumières de la nuit : feux du balisage, feux des bateaux, fenêtres du village, côte lointaine et reflets de la lampe.
import * as THREE from 'three';
import { EYE, HORIZON, HOUSES } from './places/kerbourgnec.data.js';
import { elevation, isExtension, onStage, staged } from './places/kerbourgnec.js';
import { TEIGNOUSE } from './places/teignouse.js';
import { CAMPUS_LIGHTS } from './places/begrohu.js';
import { PORT_LIGHTS } from './places/orange.js';
import { LANTERN, onPassLight } from './places/haliguen.js';
import { LIGHTS } from './places/lights.data.js';
import { lit, sailingLight, seen } from './lights.js';
import { makeRng } from './util.js';

const COLORS = { white: '#fff3d8', red: '#ff3a26', green: '#27f08a' };
const WARM = ['#ffc777', '#ffb45c', '#ffdca6', '#ff9f48'];
const MOVING = 40; // places réservées aux lumières qui changent

const material = (mist) => new THREE.ShaderMaterial({
  name: 'NightLights',
  transparent: true, depthWrite: false,
  blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
  uniforms: { uHeight: { value: 800 }, uMist: mist },
  vertexShader: /* glsl */ `
    attribute vec3 aColor;
    attribute float aSize; // diamètre en millièmes de la hauteur d'image
    uniform float uHeight;
    uniform float uMist;
    varying vec3 vColor;
    void main() {
      float far = length((modelViewMatrix * vec4(position, 1.0)).xyz);
      vColor = aColor * exp(-pow(far * 0.0003 * (uMist - 1.0), 1.15)); // un feu perce mieux la brume que la côte
      gl_PointSize = max(2.0, aSize * uHeight * 0.001);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      if (aSize <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    varying vec3 vColor;
    void main() {
      float d = length(gl_PointCoord - 0.5) * 2.0;
      if (d > 1.0) discard;
      float core = smoothstep(0.42, 0.12, d);
      float halo = pow(1.0 - d, 2.5) * 0.45;
      gl_FragColor = vec4((vColor + (max(vColor.r, max(vColor.g, vColor.b)) - vColor) * core * 0.45) * (core + halo), core + halo);
      #include <colorspace_fragment>
    }`,
});

function points(max, mat) {
  const g = new THREE.BufferGeometry();
  const add = (name, size) => g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(max * size), size));
  add('position', 3);
  add('aColor', 3);
  add('aSize', 1);
  const p = new THREE.Points(g, mat);
  p.frustumCulled = false;
  p.renderOrder = 8;
  const size = new THREE.Vector2();
  p.onBeforeRender = (renderer) => {
    const target = renderer.getRenderTarget();
    mat.uniforms.uHeight.value = target ? target.height : renderer.getDrawingBufferSize(size).y;
    mat.uniformsNeedUpdate = true;
  };
  return p;
}

const tint = new THREE.Color();
function put(p, i, x, y, z, color, size, strength = 1) {
  const { position, aColor, aSize } = p.geometry.attributes;
  position.setXYZ(i, x, y, z);
  tint.set(color);
  aColor.setXYZ(i, tint.r * strength, tint.g * strength, tint.b * strength);
  aSize.setX(i, size);
}

/** Lumière de la côte lointaine, 6 m devant la silhouette. Sur la côte modelée, elle est à sa vraie place. */
function distantLight([x, z], [ex, ez]) {
  if (isExtension(x, z)) return [x, z];
  const r = Math.hypot(x - ex, z - ez);
  const k = (staged(r) - 6) / r;
  return [ex + (x - ex) * k, ez + (z - ez) * k];
}

export class NightLights {
  constructor(sky) {
    this.group = new THREE.Group();
    this.group.visible = false;
    this.material = material(sky.uniforms.uMist);
    this.moving = points(MOVING, this.material);
    this.group.add(this.moving);
    this.time = 0;
    this.spot = new THREE.Vector3();
    this.toward = new THREE.Vector3();
    this.center = [0, 0];
    this.eye = EYE;
    this.distant = [];
    this.level = 0;
  }

  /** Allume le décor d'un lieu ; ailleurs, seuls les bateaux portent des feux. */
  setPlace(def) {
    this.shoreLights?.geometry.dispose();
    this.shoreLights?.removeFromParent();
    this.shoreLights = null;
    this.eye = EYE;
    this.distant = [];
    this.center = def.center || [0, 0];
    this.place = !!def.place;
    if (!this.place) return;
    const rng = makeRng(53);
    const list = [];
    // Une fenêtre éclairée côté mer, pour une grande partie des maisons.
    for (let i = 0; i < HOUSES.length; i += 6) {
      const [x, z, L, W, , church] = HOUSES.slice(i, i + 6);
      if (church || L * W < 45 || rng() < 0.3) continue;
      list.push([x + Math.max(L, W) / 2 + 2, Math.max(elevation(x, z), 1) + 1.6 + rng() * 1.6, z + (rng() - 0.5) * W, 8 + rng() * 5, 0.7 + rng() * 0.3]);
    }
    list.push(...CAMPUS_LIGHTS, ...PORT_LIGHTS);
    HORIZON.forEach((r, k) => {
      if (r < 1500 || rng() < 0.62) return;
      const a = (k * Math.PI) / 360;
      const at = [EYE[0] + Math.sin(a) * r, EYE[1] - Math.cos(a) * r];
      const [x, z] = distantLight(at, EYE);
      this.distant.push({ i: list.length, at });
      list.push([x, 4 + rng() * 5, z, 3.2 + rng() * 2.4, 0.35 + rng() * 0.4]);
    });
    this.shoreLights = points(list.length, this.material);
    list.forEach(([x, y, z, size, strength], i) => put(this.shoreLights, i, x, y, z, WARM[(rng() * WARM.length) | 0], size, strength));
    this.shoreLights.position.set(-this.center[0], 0, -this.center[1]);
    this.group.add(this.shoreLights);
  }

  /** Les lumières lointaines suivent la silhouette de la côte. */
  setEye(eye) {
    this.eye = eye;
    if (!this.shoreLights) return;
    const { position } = this.shoreLights.geometry.attributes;
    for (const { i, at } of this.distant) {
      const [x, z] = distantLight(at, eye);
      position.setX(i, x);
      position.setZ(i, z);
    }
    position.needsUpdate = true;
  }

  setTide(level) {
    this.level = level;
    if (this.shoreLights) this.shoreLights.position.y = -level;
  }

  /**
   * @param viewer caméra, @param spectators bateaux du décor, @param seamarks balises,
   * @param boat bateau du joueur {s, y, model, group}, @param lamp {on, dir}
   */
  update(dt, viewer, spectators, seamarks, boat, lamp) {
    this.time += dt;
    let n = 0;
    const add = (...a) => { if (n < MOVING) put(this.moving, n++, ...a); };
    const [cx, cz] = this.center;
    const from = viewer.position;
    if (this.place) {
      LIGHTS.forEach((l, i) => {
        const view = seen(l, from.x + cx, from.z + cz);
        if (!view || !lit(l, this.time + i * 1.7)) return;
        let [x, z] = onStage(l.x, l.z, this.eye);
        let y = 5 + l.height * 0.35;
        if (l.name === TEIGNOUSE.name) {
          // Au sommet du phare modelé, un peu en avant pour ne pas être caché par la lanterne.
          y = TEIGNOUSE.light;
          x += (this.eye[0] - x) * 0.01;
          z += (this.eye[1] - z) * 0.01;
        } else if (onPassLight(l.name)) {
          // Dans la lanterne dessinée, qui suit la marée comme sa digue ; juste devant le verre, du côté de celui qui regarde.
          const d = Math.hypot(from.x + cx - x, from.z + cz - z) || 1;
          y = LANTERN - this.level;
          x += ((from.x + cx - x) / d) * 0.85;
          z += ((from.z + cz - z) / d) * 0.85;
        }
        add(x - cx, y, z - cz, COLORS[view.color], 16 + 12 * view.strength, view.strength + 0.4);
      });
    }
    const away = (x, z) => Math.hypot(x - from.x, z - from.z);
    for (const m of spectators) {
      const { x, y, z } = m.position;
      const d = away(x, z);
      const size = 9 + 110 / (d + 12);
      const top = m.geometry.boundingBox.max.y;
      // Au mouillage : un feu blanc visible de partout. En route : feux de couleur en tête de mât.
      const color = m.userData.mooring.r ? sailingLight(-m.rotation.y, Math.atan2(from.x - x, -(from.z - z))) : 'white';
      add(x, y + top + 0.1, z, COLORS[color], size);
    }
    const fx = lamp.dir.x;
    const fz = lamp.dir.z;
    for (const m of lamp.on ? seamarks : []) {
      const dx = m.position.x - boat.s.x;
      const dz = m.position.z - boat.s.z;
      const d = Math.hypot(dx, dz) || 1;
      const aim = Math.max(0, ((dx * fx + dz * fz) / d - 0.9) / 0.1);
      const strength = Math.min(1, aim * 1.6) * Math.max(0, 1 - d / 260);
      if (strength < 0.02) continue;
      // Bande réfléchissante : elle renvoie la lampe vers celui qui la tient.
      const toward = Math.hypot(from.x - m.position.x, from.z - m.position.z) || 1;
      add(m.position.x + ((from.x - m.position.x) / toward) * 0.8, m.position.y + (m.userData.fixed ? 3.9 : 1.5), m.position.z + ((from.z - m.position.z) / toward) * 0.8, m.userData.band, 9 + 260 / (d + 12), 0.4 + strength * 0.8);
    }
    if (boat.model.lights && !boat.s.capsized) {
      // Chaque lanterne n'éclaire que son secteur : 112,5° de chaque bord à l'avant, 135° à l'arrière.
      for (const [place, at] of Object.entries(boat.model.lights)) {
        const p = boat.group.localToWorld(this.spot.fromArray(at));
        const color = sailingLight(boat.s.heading, Math.atan2(from.x - p.x, -(from.z - p.z)));
        if ((color === 'white') !== (place === 'stern')) continue;
        const d = from.distanceTo(p) || 1;
        p.addScaledVector(this.toward.copy(from).sub(p), Math.min(0.12 / d, 0.5)); // devant le verre
        add(p.x, p.y, p.z, COLORS[color], 14 + 160 / (d + 6));
      }
    }
    for (let i = n; i < MOVING; i++) this.moving.geometry.attributes.aSize.setX(i, 0);
    for (const a of Object.values(this.moving.geometry.attributes)) a.needsUpdate = true;
  }
}
