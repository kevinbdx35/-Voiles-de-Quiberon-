// Dessin des bateaux amarrés de berths.js : une instance par bateau ; par type et par niveau de détail, deux objets (coque teintée, pont et gréement).
// Décor seul, une interprétation : voir berths.js. Les contacts y sont aussi.
import * as THREE from 'three';
import { hazeMaterial } from '../haze.js';
import { Builder } from '../geometry.js';
import { KINDS, afloat, lift, moored } from './berths.js';
import { BERTH_MODELS } from './boats.js';

const FAR = 1500; // au-delà, la flotte n'est pas dessinée (m)
const NEAR = 45; // d'une rangée à moins de cette distance, le modèle complet, avec filières et haubans (m)
const MID = 90; // jusque-là, le modèle allégé ; au-delà, la silhouette seule (m)
const SLACK = 10; // marge avant de revenir au modèle plus simple, pour ne pas clignoter à la limite (m)
/**
 * Triangles que la flotte peut dessiner en plus de ses silhouettes. Les rangées les plus proches sont servies d'abord ;
 * quand le compte est atteint, les suivantes gardent un modèle plus simple, même à portée. C'est ce qui borne le coût partout dans le port.
 */
export const BUDGET = 140000;
/** Niveaux de détail, du plus simple au plus complet, et l'argument de BERTH_MODELS qui leur correspond. */
const LEVELS = { far: 'far', lite: true, full: false };

const triangles = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;

/**
 * Les bateaux flottent sur l'eau du jeu, qui reste au niveau zéro : comme les pontons, ils ne bougent pas avec la marée.
 * Seuls ceux que le fond rattrape sont remontés, posés sur leur quille. Rien n'est calculé à chaque image, hors un test de distance par ponton.
 * Le détail se choisit rangée par rangée (un bord de ponton) : complet de près, allégé un peu plus loin, silhouette au-delà.
 */
export class Fleet {
  /** `floor` : fond du port déjà construit pour les pontons. */
  constructor(sky, [cx, cz], quality, floor) {
    this.boats = moored(floor).boats;
    this.buoys = moored(floor).floats;
    this.center = [cx, cz];
    this.material = hazeMaterial(sky, { roughness: 0.6, side: THREE.DoubleSide });
    this.level = 0;
    this.quality = quality;
    // Niveau de marée sous lequel le premier bateau touche le fond.
    this.highest = Math.max(this.boats.reduce((m, b) => Math.max(m, b.floor + b.draft), -Infinity), ...this.buoys.map((f) => f.floor + 0.12));
    this.raised = false;
    // Emprise de la flotte, dans le repère du jeu : c'est d'elle qu'on mesure l'éloignement de la caméra.
    const [xs, zs] = [this.boats.map((b) => b.x - cx), this.boats.map((b) => b.z - cz)];
    this.box = [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)];
    // Les trois modèles de chaque type sont construits au chargement : aucun à-coup à l'approche.
    this.sets = KINDS.flatMap((kind) => {
      const mine = this.boats.filter((b) => b.kind === kind.id);
      if (!mine.length) return [];
      return Object.entries(LEVELS).map(([tier, arg]) => {
        const { tint, b } = BERTH_MODELS[kind.id](arg);
        const pair = [tint, b].map((g) => new THREE.InstancedMesh(g.build(), this.material, mine.length));
        for (const m of pair) {
          m.name = `bateaux amarrés ${kind.id} ${tier}`;
          m.userData = { boats: [] };
          m.castShadow = false;
          m.receiveShadow = false;
          m.count = 0;
        }
        return { kind: kind.id, tier, pair, mine };
      });
    });
    this.meshes = this.sets.flatMap((s) => s.pair);
    // Ce que coûte un bateau de chaque type à chaque niveau (triangles).
    const cost = {};
    for (const { kind, tier, pair } of this.sets) (cost[kind] ??= {})[tier] = pair.reduce((n, m) => n + triangles(m.geometry), 0);
    this.cost = cost;
    // Une rangée : les bateaux d'un bord de ponton, leur niveau de détail, et ce que coûte de les montrer mieux qu'en silhouette.
    const groups = new Map();
    for (const b of this.boats) {
      const id = `${b.pontoon}:${b.side}`;
      if (!groups.has(id)) groups.set(id, { id, pontoon: b.pontoon, side: b.side, boats: [], tier: 'far', lite: 0, full: 0, d: Infinity });
      const g = groups.get(id);
      g.boats.push(b);
      g.lite += cost[b.kind].lite - cost[b.kind].far;
      g.full += cost[b.kind].full - cost[b.kind].far;
      b.group = g;
    }
    this.groups = [...groups.values()];
    this.order = [...this.groups];
    // Flotteurs des fermetures : de simples boules, sans feu, pour que la limite se voie. Un choix de jeu.
    this.floats = new THREE.InstancedMesh(new Builder().add(new THREE.SphereGeometry(0.3, 8, 4), '#e8622c').build(), this.material, Math.max(1, this.buoys.length));
    this.floats.count = this.buoys.length;
    this.floats.name = 'flotteurs de fermeture';
    this.seen = true;
    this.place(0);
  }

  /** Niveau affiché pour un ponton : en qualité basse, jamais le modèle complet. */
  shown(tier) {
    return tier === 'full' && this.quality === 'low' ? 'lite' : tier;
  }

  /** Changement de qualité. */
  build(quality) {
    this.quality = quality;
    this.place(this.level);
  }

  /** Répartit les bateaux entre les niveaux de détail, selon leur ponton, et les pose à la marée `level`. */
  place(level) {
    this.level = level;
    const o = new THREE.Object3D();
    const c = new THREE.Color();
    const [cx, cz] = this.center;
    for (const { tier, pair, mine } of this.sets) {
      const boats = mine.filter((b) => this.shown(b.group.tier) === tier);
      boats.forEach((b, i) => {
        o.position.set(b.x - cx, lift(b, level), b.z - cz);
        o.rotation.set(0, -b.heading, 0);
        o.updateMatrix();
        for (const m of pair) m.setMatrixAt(i, o.matrix);
        pair[0].setColorAt(i, c.set(b.paint));
      });
      for (const m of pair) {
        m.userData.boats = boats;
        m.count = boats.length;
        m.visible = this.seen && boats.length > 0;
        m.instanceMatrix.needsUpdate = true;
        if (boats.length) m.computeBoundingSphere();
      }
      if (pair[0].instanceColor) pair[0].instanceColor.needsUpdate = true;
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
    if (!raised && !this.raised) { this.level = level; return; }
    if (Math.abs(level - this.level) < 0.01) return;
    this.raised = raised;
    this.place(level);
  }

  /** Loin du port, rien n'est dessiné. Sinon, chaque rangée choisit son modèle selon sa distance à la caméra, dans la limite de BUDGET. */
  update(camera) {
    const { x, z } = camera.position;
    const [x0, z0, x1, z1] = this.box;
    const seen = Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1)) < FAR;
    let moved = seen !== this.seen;
    this.seen = seen;
    this.floats.visible = seen;
    if (seen) {
      const [cx, cz] = this.center;
      for (const g of this.groups) {
        let d = Infinity;
        for (const b of g.boats) d = Math.min(d, Math.hypot(b.x - cx - x, b.z - cz - z));
        g.d = d;
      }
      // Les plus proches d'abord. Une rangée garde son niveau tant qu'elle n'a pas franchi la limite de plus que la marge.
      this.order.sort((a, b) => a.d - b.d);
      let left = BUDGET;
      for (const g of this.order) {
        const near = g.d < NEAR + (g.tier === 'full' ? SLACK : 0);
        const mid = g.d < MID + (g.tier === 'far' ? 0 : SLACK);
        const tier = near && g.full <= left ? 'full' : mid && g.lite <= left ? 'lite' : 'far';
        left -= tier === 'far' ? 0 : g[tier];
        if (tier !== g.tier) { g.tier = tier; moved = true; }
      }
    }
    if (moved) this.place(this.level);
  }

  /**
   * Au changement de plan d'eau : tout ce que la flotte a envoyé à la carte graphique. Les modèles de chaque type,
   * dont certains ne sont pas affichés, et les données des instances (places et teintes), que la scène ne connaît pas.
   */
  dispose() {
    for (const m of [...this.meshes, this.floats]) { m.geometry.dispose(); m.dispose(); }
    this.material.dispose();
  }
}
