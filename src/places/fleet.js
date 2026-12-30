// Dessin des bateaux amarrés de berths.js : une instance par bateau, deux objets par type (coque teintée, pont et gréement).
// Décor seul, une interprétation : voir berths.js. Les contacts y sont aussi.
import * as THREE from 'three';
import { hazeMaterial } from '../haze.js';
import { Builder } from '../geometry.js';
import { KINDS, afloat, lift, moored } from './berths.js';
import { BERTH_MODELS } from './boats.js';

const FAR = 1500; // au-delà, la flotte n'est pas dessinée (m)
const NEAR = 70; // en deçà, le modèle complet : filières et haubans ne se voient pas de plus loin (m)
const SLACK = 15; // marge avant de revenir au modèle allégé, pour ne pas clignoter à la limite (m)

/**
 * Les bateaux flottent sur l'eau du jeu, qui reste au niveau zéro : comme les pontons, ils ne bougent pas avec la marée.
 * Seuls ceux que le fond rattrape sont remontés, posés sur leur quille. Rien n'est calculé à chaque image, hors un test de distance.
 */
export class Fleet {
  /** `floor` : fond du port déjà construit pour les pontons. */
  constructor(sky, [cx, cz], quality, floor) {
    this.boats = moored(floor).boats;
    this.buoys = moored(floor).floats;
    this.center = [cx, cz];
    this.material = hazeMaterial(sky, { roughness: 0.6, side: THREE.DoubleSide });
    this.level = null;
    this.quality = quality;
    // Niveau de marée sous lequel le premier bateau touche le fond.
    this.highest = Math.max(this.boats.reduce((m, b) => Math.max(m, b.floor + b.draft), -Infinity), ...this.buoys.map((f) => f.floor + 0.12));
    this.raised = false;
    // Emprise de la flotte, dans le repère du jeu : c'est d'elle qu'on mesure l'éloignement de la caméra.
    const [xs, zs] = [this.boats.map((b) => b.x - cx), this.boats.map((b) => b.z - cz)];
    this.box = [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)];
    const c = new THREE.Color();
    this.shapes = { lite: [], full: [] }; // les deux modèles sont construits au chargement : aucun à-coup à l'approche
    this.meshes = KINDS.flatMap((kind) => {
      const mine = this.boats.filter((b) => b.kind === kind.id);
      if (!mine.length) return [];
      const { tint, b } = BERTH_MODELS[kind.id](true);
      const pair = [tint, b].map((g) => new THREE.InstancedMesh(g.build(), this.material, mine.length));
      mine.forEach((boat, i) => pair[0].setColorAt(i, c.set(boat.paint)));
      for (const m of pair) {
        m.name = `bateaux amarrés ${kind.id}`;
        m.userData = { boats: mine };
        m.castShadow = false;
        m.receiveShadow = false;
        this.shapes.lite.push(m.geometry);
      }
      const full = BERTH_MODELS[kind.id](false);
      this.shapes.full.push(full.tint.build(), full.b.build());
      return pair;
    });
    // Flotteurs des fonds d'allée fermés : de simples boules, sans feu, pour que la limite se voie. Un choix de jeu.
    this.floats = new THREE.InstancedMesh(new Builder().add(new THREE.SphereGeometry(0.3, 10, 7), '#e8622c').build(), this.material, Math.max(1, this.buoys.length));
    this.floats.count = this.buoys.length;
    this.floats.name = 'flotteurs de fond d\'allée';
    this.near = false;
    this.lite = true;
    this.place(0);
  }

  /** Qualité basse : toujours le modèle allégé. */
  build(quality) {
    this.quality = quality;
    this.detail(this.near);
  }

  /** Modèle complet de près, allégé sinon. */
  detail(near) {
    this.near = near;
    const full = near && this.quality !== 'low';
    const shapes = full ? this.shapes.full : this.shapes.lite;
    this.meshes.forEach((m, i) => { m.geometry = shapes[i]; });
    this.lite = !full;
  }

  place(level) {
    const o = new THREE.Object3D();
    const [cx, cz] = this.center;
    for (const m of this.meshes) {
      m.userData.boats.forEach((b, i) => {
        o.position.set(b.x - cx, lift(b, level), b.z - cz);
        o.rotation.set(0, -b.heading, 0);
        o.updateMatrix();
        m.setMatrixAt(i, o.matrix);
      });
      m.instanceMatrix.needsUpdate = true;
      m.computeBoundingSphere();
    }
    o.rotation.set(0, 0, 0);
    this.buoys.forEach((f, i) => {
      o.position.set(f.x - cx, afloat(f, level), f.z - cz);
      o.updateMatrix();
      this.floats.setMatrixAt(i, o.matrix);
    });
    this.floats.instanceMatrix.needsUpdate = true;
    this.floats.computeBoundingSphere();
  }

  /** Comme les pontons : rien n'est renvoyé à la carte graphique tant que tous flottent. */
  setTide(level) {
    const raised = this.highest > level;
    if (this.level !== null && !raised && !this.raised) return;
    if (this.level !== null && Math.abs(level - this.level) < 0.01) return;
    this.level = level;
    this.raised = raised;
    this.place(level);
  }

  /**
   * Au changement de plan d'eau : tout ce que la flotte a envoyé à la carte graphique. Les deux modèles de chaque type,
   * dont un seul est affiché à la fois, et les données des instances (places et teintes), que la scène ne connaît pas.
   */
  dispose() {
    for (const g of [...this.shapes.lite, ...this.shapes.full, this.floats.geometry]) g.dispose();
    for (const m of [...this.meshes, this.floats]) m.dispose();
    this.material.dispose();
  }

  /** Loin du port, rien n'est dessiné ; à l'approche, le modèle allégé ; au pied des pontons, le modèle complet. */
  update(camera) {
    const { x, z } = camera.position;
    const [x0, z0, x1, z1] = this.box;
    const d = Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1));
    const seen = d < FAR;
    if (seen !== this.seen) { this.seen = seen; for (const m of [...this.meshes, this.floats]) m.visible = seen; }
    const near = d < (this.near ? NEAR + SLACK : NEAR);
    if (near !== this.near) this.detail(near);
  }
}
