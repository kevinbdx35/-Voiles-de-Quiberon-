// Bateaux amarrés aux pontons de Port-Haliguen : où ils sont, et l'emprise qui arrête le joueur. Le dessin est dans fleet.js.
//
// UNE INTERPRÉTATION, PAS UN RELEVÉ. Ni la position, ni le type, ni la taille, ni la teinte d'aucun bateau ne viennent d'une source :
// seule l'emprise des rangées (le champ `berths` de pontoons.data.js, lui-même une estimation) borne leur longueur.
// La disposition est tirée d'une suite de nombres fixe : elle est la même à chaque partie.
import { PILES } from './haliguen.data.js';
import { covered } from './haliguen.js';
import { PONTOONS } from './pontoons.data.js';
import { DRAWN, PILE_RADIUS, axes, legs, seabed, widthOf } from './pontoons.js';
import { makeRng } from '../util.js';

/** Pontons garnis. Un essai : les deux pontons H et I de la darse de Castéro, et rien d'autre. */
export const BERTHED = ['castero-h', 'castero-i'];

/**
 * Types de bateaux : longueur, largeur et tirant d'eau (m), part dans la flotte. Formes courantes, aucun modèle précis.
 * `share` : poids dans le tirage. Les formes correspondantes sont dans boats.js (BERTH_MODELS).
 */
export const KINDS = [
  { id: 'cruiser', length: 9.6, beam: 3.2, draft: 1.45, share: 3, paints: ['#f4f5f1', '#f4f5f1', '#eceee8', '#1f3d5e', '#f4f5f1', '#f3ead2', '#7d2b27'] },
  { id: 'sloop', length: 7.6, beam: 2.7, draft: 1.2, share: 3, paints: ['#f4f5f1', '#eceee8', '#26466b', '#f4f5f1', '#d7e3e8', '#20342f'] },
  { id: 'motor', length: 8.2, beam: 2.9, draft: 0.45, share: 2, paints: ['#f4f5f1', '#f4f5f1', '#eceee8', '#2f6b86', '#f3ead2'] },
  { id: 'launch', length: 6.2, beam: 2.4, draft: 0.34, share: 2, paints: ['#f4f5f1', '#e9d9a9', '#f4f5f1', '#2f6b86', '#eceee8'] },
];

const SEED = 20261230;
export const GAP = 0.5; // entre le ponton et le bout du bateau (m)
export const SLIP = 0.9; // entre deux bateaux voisins (m)
const CLEAR = 0.4; // marge autour de tout ce qu'un bateau ne doit pas toucher (m)
const EMPTY = 0.14; // part des places laissées vides
const ENDS = 0.05; // `berths` vaut pour 90 % de la longueur : 5 % restent libres à chaque bout
const AGROUND = -1; // au-dessus, le fond porterait le bateau dès la mi-marée : la place reste vide (m)
export const CHANNEL = 20; // eau laissée libre au milieu d'une allée (m) : un choix de jeu, pas un relevé. À 16 m, un J/80 ne ressort pas de l'allée H-I par vent d'est
export const CLOSE = 10; // un creux plus étroit, entre deux rangées ou contre un ponton, est fermé au contact : aucune coque du jeu n'y fait demi-tour (m)
const FLOATS = 0.8; // entre deux flotteurs d'une ligne qui ferme un fond d'allée (m)
const SIGHT = 70; // portée du regard d'un ponton vers ce qui lui fait face (m)

/** Rectangle orienté : centre, direction du grand axe, demi-longueur le long de cet axe, demi-largeur en travers. */
const corners = ({ x, z, dx, dz, along, across }) => [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([a, b]) => [x + dx * along * a - dz * across * b, z + dz * along * a + dx * across * b]);

/** Vrai si deux rectangles orientés se recouvrent (axes séparateurs). */
function overlap(p, q) {
  const [a, b] = [corners(p), corners(q)];
  for (const [ux, uz] of [[p.dx, p.dz], [-p.dz, p.dx], [q.dx, q.dz], [-q.dz, q.dx]]) {
    const span = (pts) => pts.reduce(([lo, hi], [x, z]) => [Math.min(lo, x * ux + z * uz), Math.max(hi, x * ux + z * uz)], [Infinity, -Infinity]);
    const [[a0, a1], [b0, b1]] = [span(a), span(b)];
    if (a1 < b0 || b1 < a0) return false;
  }
  return true;
}

const LONGEST = [...KINDS].sort((a, b) => b.length - a.length);
/** Points d'une coque où le fond est sondé : centre, coins, bouts et quarts. */
const FOOTPRINT = [[0, 0], [1, 1], [1, -1], [-1, 1], [-1, -1], [1, 0], [-1, 0], [0.5, 0], [-0.5, 0]];
const grown = (r, by) => ({ ...r, along: r.along + by, across: r.across + by });

/** Tous les tronçons de pontons dessinés, barres en T comprises, en rectangles. */
const decks = DRAWN.flatMap((p) => {
  const width = widthOf(p);
  return axes(p).flatMap((path) => legs(path, width)).map(([x0, z0, x1, z1]) => {
    const n = Math.hypot(x1 - x0, z1 - z0);
    return { id: p.id, x: (x0 + x1) / 2, z: (z0 + z1) / 2, dx: (x1 - x0) / n, dz: (z1 - z0) / n, along: n / 2, across: width / 2 };
  });
});

/** Distance du point (x, z), dans la direction (ux, uz), au premier ponton autre que `but` ; Infinity s'il n'y en a pas. */
function sight(x, z, ux, uz, but) {
  let best = { d: Infinity, deck: null };
  for (const k of decks) {
    if (k === but) continue;
    // Dans le repère du tronçon : le rayon traverse-t-il le rectangle ?
    const [px, pz] = [(x - k.x) * k.dx + (z - k.z) * k.dz, (z - k.z) * k.dx - (x - k.x) * k.dz];
    const [vx, vz] = [ux * k.dx + uz * k.dz, uz * k.dx - ux * k.dz];
    let [t0, t1] = [0, SIGHT];
    for (const [p, v, h] of [[px, vx, k.along], [pz, vz, k.across]]) {
      if (Math.abs(v) < 1e-9) { if (Math.abs(p) > h) t0 = Infinity; continue; }
      const [a, b] = [(-h - p) / v, (h - p) / v];
      t0 = Math.max(t0, Math.min(a, b));
      t1 = Math.min(t1, Math.max(a, b));
    }
    if (t0 <= t1 && t0 < best.d) best = { d: t0, deck: k };
  }
  return best;
}

function layout(floor) {
  const rng = makeRng(SEED);
  const total = KINDS.reduce((s, k) => s + k.share, 0);
  const boats = [];
  const rows = [];
  for (const id of BERTHED) {
    const p = PONTOONS.find((q) => q.id === id);
    const half = widthOf(p) / 2;
    for (const [x0, z0, x1, z1] of axes(p).flatMap((path) => legs(path, widthOf(p)))) {
      const length = Math.hypot(x1 - x0, z1 - z0);
      const [dx, dz] = [(x1 - x0) / length, (z1 - z0) / length];
      // À droite du sens de parcours : (-dz, dx), comme dans pontoons.js.
      const self = decks.find((k) => k.id === id && Math.abs(k.x - (x0 + x1) / 2) < 1e-6 && Math.abs(k.z - (z0 + z1) / 2) < 1e-6);
      for (const [side, reach] of [[-1, p.berths.left], [1, p.berths.right]]) {
        const [ux, uz] = [-dz * side, dx * side];
        /**
         * Longueur de bateau que l'allée permet à l'abscisse `at` : ce qui fait face (ponton, quai, digue, haut-fond) moins le chenal.
         * Face à un ponton qui reçoit lui aussi des bateaux, le reste est partagé en deux, même s'il n'est pas encore garni.
         */
        const rooms = new Map(); // sondé une fois par mètre de ponton
        const room = (at) => {
          if (!rooms.has(at)) rooms.set(at, probe(at));
          return rooms.get(at);
        };
        const probe = (at) => {
          const [ex, ez] = [x0 + dx * at + ux * half, z0 + dz * at + uz * half];
          const seen = sight(ex, ez, ux, uz, self);
          let d = seen.d;
          let shared = !!seen.deck && !!PONTOONS.find((q) => q.id === seen.deck.id).berths;
          for (let t = 2; t < Math.min(d, SIGHT); t += 2) if (floor(ex + ux * t, ez + uz * t) > AGROUND) { d = t; shared = false; break; }
          if (d >= SIGHT) return Infinity;
          return (d - CHANNEL) / (shared ? 2 : 1) - GAP;
        };
        let row = null;
        const close = () => { if (row) rows.push(row); row = null; };
        const end = length * (1 - ENDS);
        for (let s = length * ENDS; s < end;) {
          // Toujours quatre nombres tirés par place, que le bateau tienne ou non : la suite ne dépend pas du résultat.
          let pick = rng() * total;
          const drawn = KINDS.find((k) => (pick -= k.share) < 0) ?? KINDS[0];
          const [vacant, turned, tint] = [rng() < EMPTY, rng() < 0.4, rng()];
          // Là où l'allée se resserre, le bateau tiré laisse la place au plus long qui tienne ; à défaut, rien.
          const span = (k) => {
            let most = reach - half - GAP;
            for (let at = Math.floor(s); at <= Math.ceil(s + k.beam + SLIP); at++) most = Math.min(most, room(at));
            return most;
          };
          const kind = drawn.length <= span(drawn) ? drawn : LONGEST.find((k) => k.length <= span(k));
          if (!kind) { close(); s += 1; continue; }
          const slot = kind.beam + SLIP;
          if (s + slot > end) break;
          const [mid, cap] = [s + slot / 2, span(kind)];
          s += slot;
          // Une place vide ne coupe pas la rangée : elle reste fermée, entre ses deux voisins.
          if (vacant) continue;
          const off = (half + GAP + kind.length / 2) * side;
          const rect = { x: x0 + dx * mid + ux * Math.abs(off), z: z0 + dz * mid + uz * Math.abs(off), dx: ux, dz: uz, along: kind.length / 2, across: kind.beam / 2 };
          // Ni ponton, ni barre en T, ni pieu, ni autre bateau ; et de l'eau dessous à mi-marée, donc ni digue, ni quai.
          let ok = !decks.some((d) => overlap(grown(rect, CLEAR), d)) && !boats.some((b) => overlap(grown(rect, CLEAR), b.rect));
          if (ok) ok = !PILES.some(([px, pz]) => overlap(grown(rect, CLEAR + PILE_RADIUS), { x: px, z: pz, dx: 1, dz: 0, along: 0, across: 0 }));
          let bed = -Infinity;
          if (ok) {
            for (const [a, b] of FOOTPRINT) bed = Math.max(bed, floor(rect.x + rect.dx * rect.along * a - rect.dz * rect.across * b, rect.z + rect.dz * rect.along * a + rect.dx * rect.across * b));
            ok = bed < AGROUND;
          }
          if (!ok) { close(); continue; }
          // Étrave vers le large, ou vers le ponton : le cap du jeu vaut 0 au nord (-z), et croît vers l'est.
          const [fx, fz] = turned ? [-ux, -uz] : [ux, uz];
          boats.push({ pontoon: id, side, kind: kind.id, x: rect.x, z: rect.z, heading: Math.atan2(fx, -fz), paint: kind.paints[Math.floor(tint * kind.paints.length)], length: kind.length, beam: kind.beam, draft: kind.draft, floor: bed, rect });
          // Rangée : du ponton au bout de son plus long bateau. Elle s'arrête dès qu'elle déborderait sur le chenal d'une place plus étroite.
          if (row && Math.max(row.long, kind.length) > Math.min(row.cap, cap)) close();
          if (!row) row = { pontoon: id, side, self, x0, z0, dx, dz, from: mid - slot / 2, to: mid + slot / 2, long: kind.length, cap, half };
          else Object.assign(row, { to: mid + slot / 2, long: Math.max(row.long, kind.length), cap: Math.min(row.cap, cap) });
        }
        close();
      }
    }
  }
  /**
   * Fermetures : des emprises sans bateau, là où le dessin laisse un creux trop étroit pour y faire demi-tour. Un choix de jeu, pas un relevé.
   * - 'gap' : entre deux rangées d'un même bord, au ras de la moins profonde des deux ;
   * - 'pocket' : entre la dernière rangée et la barre en T, au ras de la rangée ; la face extérieure et les bouts de la barre restent libres ;
   * - 'end' : entre une rangée de fond d'allée et le ponton voisin, au ras de la rangée ; une ligne de flotteurs la montre.
   */
  const closures = [];
  const groups = new Map();
  for (const r of rows) {
    const key = `${decks.indexOf(r.self)}:${r.side}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }
  for (const list of groups.values()) {
    list.sort((a, b) => a.from - b.from);
    for (let i = 1; i < list.length; i++) {
      const [a, b] = [list[i - 1], list[i]];
      if (b.from - a.to > 1e-6 && b.from - a.to < CLOSE) closures.push({ ...a, kind: 'gap', from: a.to, to: b.from, long: Math.min(a.long, b.long) });
    }
    for (const [r, way] of [[list[0], -1], [list.at(-1), 1]]) {
      const s = way < 0 ? r.from : r.to;
      const [ux, uz] = [-r.dz * r.side, r.dx * r.side];
      // Le long du ponton, au pied et au bout des bateaux : que rencontre-t-on, et à quelle distance ?
      const seen = [r.half + 1, r.half + GAP + r.long - 0.5].map((o) => sight(r.x0 + r.dx * s + ux * o, r.z0 + r.dz * s + uz * o, r.dx * way, r.dz * way, r.self));
      if (seen.some((q) => q.d >= CLOSE)) continue;
      const far = Math.max(...seen.map((q) => q.d));
      const bar = seen.some((q) => PONTOONS.find((k) => k.id === q.deck.id).kind === 'bar');
      closures.push({ ...r, kind: bar ? 'pocket' : 'end', from: way < 0 ? s - far : s, to: way < 0 ? s : s + far });
    }
  }
  // Emprises de contact : un rectangle par rangée continue ou par fermeture, collé au ponton.
  const span = (r) => {
    const reach = r.half + GAP + r.long;
    const [mid, off] = [(r.from + r.to) / 2, ((r.half + reach) / 2) * r.side];
    return { pontoon: r.pontoon, side: r.side, ...(r.kind ? { kind: r.kind } : {}), x: r.x0 + r.dx * mid - r.dz * off, z: r.z0 + r.dz * mid + r.dx * off, dx: r.dx, dz: r.dz, along: (r.to - r.from) / 2, across: (reach - r.half) / 2 };
  };
  // Flotteurs : en travers de l'eau, sur la face de chaque fermeture de fond d'allée.
  const floats = closures.filter((c) => c.kind === 'end').flatMap((c) => {
    const o = (c.half + GAP + c.long) * c.side;
    const point = (at) => [c.x0 + c.dx * at - c.dz * o, c.z0 + c.dz * at + c.dx * o];
    // Seulement sur l'eau : la fermeture s'appuie sur un ponton, la ligne s'arrête à son bord.
    const wet = (at) => !decks.some((d) => Math.abs((point(at)[0] - d.x) * d.dx + (point(at)[1] - d.z) * d.dz) < d.along + CLEAR && Math.abs((point(at)[1] - d.z) * d.dx - (point(at)[0] - d.x) * d.dz) < d.across + CLEAR);
    let [from, to] = [c.from, c.to];
    while (from < to && !wet(from)) from += 0.05;
    while (to > from && !wet(to)) to -= 0.05;
    const n = Math.max(2, Math.round((to - from) / FLOATS) + 1);
    return Array.from({ length: n }, (_, i) => {
      const [x, z] = point(from + ((to - from) * i) / (n - 1));
      return { x, z, floor: floor(x, z) };
    });
  });
  return { boats, spans: rows.map(span), closures: closures.map(span), floats };
}

/**
 * Hauteur de la flottaison d'un bateau au-dessus de l'eau du jeu (m) : zéro tant qu'il flotte, comme un ponton ;
 * sinon ce qu'il faut pour que sa quille repose sur le point le plus haut du fond sous sa coque, sans s'y enfoncer.
 */
export const lift = (boat, level) => Math.max(0, boat.floor + boat.draft - level);

let shared = null;

/** Hauteur d'un flotteur au-dessus de l'eau du jeu (m) : il flotte, ou repose sur le fond. */
export const afloat = (float, level) => Math.max(0, float.floor + 0.12 - level);

/**
 * La disposition, calculée une fois à la première demande : elle sonde le fond du port, ce qui prend du temps.
 * `floor` : la fonction de fond déjà construite pour les pontons (Pontoons.floor), si on l'a sous la main ; le résultat est le même sans.
 * @returns {{ boats, rows, closures, floats, box }} repère de l'école.
 * boats : { pontoon, side, kind, x, z, heading, paint, length, beam, draft, floor, rect } ;
 * rows : emprises de contact, une par rangée continue, rectangles orientés { pontoon, side, x, z, dx, dz, along, across } ;
 * closures : emprises sans bateau qui ferment les creux, mêmes champs plus kind ('gap', 'pocket' ou 'end') ;
 * floats : { x, z, floor }, les flotteurs des fermetures 'end'.
 */
export function moored(floor = null) {
  if (!shared) {
    const { boats, spans: rows, closures, floats } = layout(floor ?? seabed(covered()));
    const box = [...rows, ...closures].flatMap(corners).reduce(([a, b, c, d], [x, z]) => [Math.min(a, x), Math.min(b, z), Math.max(c, x), Math.max(d, z)], [Infinity, Infinity, -Infinity, -Infinity]);
    shared = { boats, rows, closures, floats, box };
  }
  return shared;
}

const REACH = 12; // au-delà, un point n'est près d'aucune rangée (m)
const local = (k, x, z) => [(x - k.x) * k.dx + (z - k.z) * k.dz, (z - k.z) * k.dx - (x - k.x) * k.dz];
const world = (k, s, o) => ({ x: k.x + k.dx * s - k.dz * o, z: k.z + k.dz * s + k.dx * o });
const within = (k, x, z) => {
  const [s, o] = local(k, x, z);
  return Math.abs(s) < k.along && Math.abs(o) < k.across;
};

/**
 * Contact avec les rangées de bateaux amarrés et les fermetures. La marée n'y change rien : à flot ou posés, ils dépassent toujours de l'eau.
 * Un contact avec une fermeture porte `shut` : 'gap', 'pocket' ou 'end'.
 */
export class Berthed {
  constructor([cx, cz]) {
    const { rows, closures, box } = moored();
    Object.assign(this, { cx, cz, pieces: [...rows, ...closures], box });
  }

  /** Vrai dans une rangée ou une fermeture (repère de l'école). */
  solid(x, z) {
    return this.pieces.some((k) => within(k, x, z));
  }

  /** Même contrat que Docks.touch : contact d'un disque, dans le repère du jeu, ou null. */
  touch(gx, gz, radius) {
    const [x, z] = [gx + this.cx, gz + this.cz];
    const far = Math.max(REACH, radius);
    const { pieces, box } = this;
    if (!pieces.length || x < box[0] - far || x > box[2] + far || z < box[1] - far || z > box[3] + far) return null;
    let best = null;
    const keep = (k, p, d, inside) => { if (!best || d < best.d) best = { x: p.x - this.cx, z: p.z - this.cz, d, inside, shut: k.kind ?? null }; };
    const under = pieces.filter((k) => within(k, x, z));
    if (under.length) {
      // Déjà dedans : le bord le plus proche, pourvu qu'il donne sur l'eau. Ni une autre emprise, ni un ponton ne libèrent.
      for (const k of under) {
        const [s, o] = local(k, x, z);
        for (const [p, q] of [[world(k, s, k.side * k.across), world(k, s, k.side * (k.across + 0.1))], [world(k, -k.along, o), world(k, -k.along - 0.1, o)], [world(k, k.along, o), world(k, k.along + 0.1, o)]]) {
          if (!pieces.some((m) => m !== k && within(m, q.x, q.z)) && !decks.some((m) => within(m, q.x, q.z))) keep(k, p, Math.hypot(p.x - x, p.z - z), true);
        }
      }
      return best;
    }
    for (const k of pieces) {
      const [s, o] = local(k, x, z);
      const p = world(k, Math.max(-k.along, Math.min(k.along, s)), Math.max(-k.across, Math.min(k.across, o)));
      const d = Math.hypot(p.x - x, p.z - z);
      if (d < radius) keep(k, p, d, false);
    }
    return best;
  }
}
