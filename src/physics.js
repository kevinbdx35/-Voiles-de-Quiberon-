// Simulation d'un dériveur : portance et traînée de voile sur vent apparent, carène,
// dérive, safran, gîte et rappel. Tout est en unités SI à l'échelle réelle ; seule
// l'intégration de la position est multipliée par SPEED_SCALE.
import { SPEED_SCALE, KNOT } from './config.js';
import { CLASSES } from './classes.js';
import { clamp, approach, wrap } from './util.js';

const RHO_AIR = 1.225;
export const RUDDER_MAX = 0.62;
export const SHEET_MIN = 0.1;
export const SHEET_MAX = 1.48;
const CAPSIZE_ANGLE = 1.1;
const GUNWALE = 0.68; // au-delà, le plat-bord passe sous l'eau et le bateau embarque
const RIGHTING_TIME = 2.8;

/** Allure tranquille à la pagaie, tenue sans se fatiguer. */
export const CRUISE = 0.55;

export function createBoatState(over = {}) {
  return {
    cls: 'optimist', // série du bateau, voir classes.js
    x: 0, z: 0, heading: 0,
    u: 0, v: 0, r: 0, // vitesses avant, latérale (tribord +), lacet
    rudder: 0, rudderInput: 0,
    sheet: 0.6, sheetTarget: 0.6, // angle maximal de bôme autorisé par l'écoute
    boom: 0, // angle réel, + = tribord
    windSide: 1, // bord d'où vient le vent : +1 tribord, -1 bâbord
    heel: 0, heelRate: 0, hike: 0, hikeBoost: 0,
    body: 1, // place de l'équipier : +1 assis à tribord, -1 à bâbord
    grip: 1, // équilibre de l'équipage : 1 bien calé, 0 projeté par un virage brutal
    swamp: 0, // eau embarquée, 0 à 1
    awa: 0, aws: 0, twa: 0, tws: 0, windDir: 0,
    drive: 0, luff: 0, optimal: 0.6,
    capsized: false, capsizeTime: 0, righting: 0,
    maneuver: null, maneuverTime: 0,
    power: 1, held: false, shadow: 0,
    // Spi : voulu, part hissée 0..1, gonflement 0..1, bord où il se trouve, choqué par le barreur.
    spiWant: false, spi: 0, spiFill: 0, spiSide: 1, spiEase: 0,
    furl: 0, // foc : 0 déroulé, 1 enroulé
    broach: false, // quillard couché sous spi, qui part au lof malgré la barre
    flight: 0, stall: 0, // foils : 0 coque posée, 1 en vol ; temps restant de décrochage (s)
    dive: 0, pitchpole: false, // catamaran : étraves qui plongent 0 à 1, chavirage par l'avant
    // Pagaie : allure voulue et tenue (-1 recule, 0.55 tranquille, 1 effort), avancement et nombre des coups, bord pagayé, souffle 0 à 1.
    paceWant: CRUISE, pace: 0, stroke: 0, strokes: 0, blade: 1, breath: 1, brace: 0, sway: 0,
    ...over,
  };
}

const liftCoef = (a) => {
  if (a <= 0) return 0;
  if (a < 0.35) return 1.35 * Math.sin((a / 0.35) * Math.PI * 0.5);
  return 1.35 * Math.cos(((a - 0.35) / (Math.PI / 2 - 0.35)) * Math.PI * 0.5);
};
// Traînée de profil + traînée induite par la portance (c'est elle qui interdit de serrer trop le vent).
const dragCoef = (a) => 0.1 + 1.2 * Math.sin(clamp(a, 0, Math.PI / 2)) ** 2 + 0.13 * liftCoef(a) ** 2;

const sailDrive = (awa, boom) => {
  const a = awa - boom;
  return liftCoef(a) * Math.sin(awa) - dragCoef(a) * Math.cos(awa);
};

function searchOptimalSheet(awa) {
  let best = SHEET_MIN;
  let bestF = -Infinity;
  for (let i = 0; i <= 92; i++) {
    const d = SHEET_MIN + ((SHEET_MAX - SHEET_MIN) * i) / 92;
    const f = sailDrive(awa, d);
    if (f > bestF) { bestF = f; best = d; }
  }
  return best;
}

// Table précalculée : le réglage optimal ne dépend que de l'angle du vent apparent.
const TABLE_SIZE = 180;
const OPTIMAL = Float32Array.from({ length: TABLE_SIZE + 1 }, (_, i) => searchOptimalSheet((i / TABLE_SIZE) * Math.PI));

/** Angle de bôme qui maximise la poussée pour un vent apparent donné. */
export function optimalSheet(awa) {
  const f = (clamp(Math.abs(awa), 0, Math.PI) / Math.PI) * TABLE_SIZE;
  const i = Math.min(TABLE_SIZE - 1, Math.floor(f));
  return OPTIMAL[i] + (OPTIMAL[i + 1] - OPTIMAL[i]) * (f - i);
}

/** Au-delà de cet angle au vent réel, le spi peut être hissé. */
export const SPI_HOIST = 1.4;
const ramp = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** Demande de hisser ou d'affaler le spi. Renvoie 'up', 'down', 'early' (trop près du vent) ou null. */
export function toggleSpi(s) {
  if (!CLASSES[s.cls].spi || s.capsized) return null;
  if (!s.spiWant && Math.abs(s.twa) < SPI_HOIST) return 'early';
  s.spiWant = !s.spiWant;
  return s.spiWant ? 'up' : 'down';
}

/** Spi : l'équipier règle l'écoute, le barreur choisit l'angle. Renvoie poussée, force latérale et surface. */
function stepSpi(s, spi, awa, dt) {
  // J/80 : le foc s'enroule une fois le spi établi, et se déroule avant qu'on l'affale.
  // Son effet propre est négligé : à ces allures, la grand-voile et le spi le déventent.
  if (spi.furl) s.furl = approach(s.furl, s.spiWant && s.spi === 1 ? 1 : 0, dt / spi.furl);
  if (s.spiWant || !s.furl) s.spi = approach(s.spi, s.spiWant ? 1 : 0, dt / (s.spiWant ? spi.up : spi.down));
  if (!s.spi) { s.spiFill = 0; s.spiSide = -s.windSide; return null; }
  s.spiSide = approach(s.spiSide, -s.windSide, 1.6 * dt); // il passe devant l'étai à l'empannage
  // Il se dégonfle trop près du vent, et se dévente derrière la grand-voile en vent arrière.
  const open = ramp(0.82 - (spi.tight ?? 0), 1.12 - (spi.tight ?? 0), awa) * (1 - 0.6 * ramp(2.45, 3, awa));
  const set = open * ramp(0.55, 1, s.spi) * ramp(0.2, 0.9, Math.abs(s.spiSide)) * (1 - 0.85 * s.spiEase);
  s.spiFill = approach(s.spiFill, set, (set > s.spiFill ? 1.1 : 2.6) * dt);
  const q = 0.5 * RHO_AIR * s.aws * s.aws * spi.area * Math.cos(s.heel) ** 2;
  const alpha = clamp(awa - clamp(awa - 0.42, 0.35, 1.15), 0, Math.PI / 2);
  const L = 0.82 * liftCoef(alpha) * s.spiFill;
  const D = 0.82 * dragCoef(alpha) * s.spiFill + 0.2 * (1 - s.spiFill) * s.spi;
  return { drive: q * (L * Math.sin(awa) - D * Math.cos(awa)), side: q * (L * Math.cos(awa) + D * Math.sin(awa)) * -s.windSide };
}

/**
 * Avance un bateau d'un pas de temps.
 * @param s état, @param wind {speed, dir}, @param emit rappel d'événements de manœuvre
 */
export function stepBoat(s, wind, dt, emit = null) {
  const C = CLASSES[s.cls];
  s.windDir = wind.dir;
  s.tws = wind.speed;
  s.shadow = wind.shadow || 0;
  s.twa = wrap(wind.dir - s.heading);

  const sh = Math.sin(s.heading);
  const ch = Math.cos(s.heading);
  // Vent apparent dans le repère du bateau (vecteur pointant vers la source du vent).
  const wx = Math.sin(wind.dir) * wind.speed;
  const wz = -Math.cos(wind.dir) * wind.speed;
  const ax = wx * sh - wz * ch + s.u; // composante avant
  const ay = wx * ch + wz * sh + s.v; // composante tribord
  s.aws = Math.hypot(ax, ay);
  s.awa = Math.atan2(ay, ax);

  if (C.paddle) return stepPaddle(s, C, dt, emit);
  if (s.capsized) return stepCapsized(s, dt);

  // Changement d'amure : virement (vent par l'avant) ou empannage (vent par l'arrière).
  const side = s.awa >= 0 ? 1 : -1;
  if (side !== s.windSide) {
    const abs = Math.abs(s.awa);
    if (abs < Math.PI / 2) {
      if (abs > 0.05) {
        s.windSide = side;
        s.maneuver = 'tack';
        s.maneuverTime = 1.4;
        emit?.('tack', s);
      }
    } else if (Math.PI - abs > 0.16) {
      s.windSide = side;
      s.maneuver = 'gybe';
      s.maneuverTime = 1.2;
      s.u *= 0.84;
      // La bôme claque sur l'autre bord : d'autant plus brutal que le vent est fort et l'écoute longue.
      // Barre à fond en plus, l'équipage est déséquilibré au pire moment.
      const brutal = 0.7 + 1.3 * clamp((Math.abs(s.r) - 0.45) / 0.5, 0, 1);
      s.heelRate += side * -0.055 * C.slam * brutal * (1.5 - 0.5 * s.grip) * Math.min(s.aws, 6) ** 2 * (0.15 + Math.max(0, Math.abs(s.boom) - 0.3) ** 2 * 3.2);
      emit?.('gybe', s);
    }
  }
  s.maneuverTime = Math.max(0, s.maneuverTime - dt);
  if (s.maneuverTime === 0) s.maneuver = null;

  // Angle de vent mesuré du côté de l'amure, y compris sur la fausse panne.
  let awa = s.awa * s.windSide;
  if (awa < -Math.PI / 2) awa += Math.PI * 2;
  awa = Math.max(awa, 0);

  s.optimal = optimalSheet(awa);
  s.sheet = approach(s.sheet, clamp(s.sheetTarget, SHEET_MIN, SHEET_MAX), 1.5 * dt);
  const boomTarget = -s.windSide * Math.min(s.sheet, Math.max(awa, 0.02));
  s.boom = approach(s.boom, boomTarget, (s.maneuver === 'gybe' ? 6.5 : 3.4) * dt);

  // Forces de voile.
  const crossed = Math.sign(s.boom) === s.windSide && Math.abs(s.boom) > 0.05;
  const alpha = crossed ? 0 : awa - Math.abs(s.boom);
  s.luff = approach(s.luff, clamp(1 - alpha / 0.16, 0, 1), 5 * dt);
  const q = 0.5 * RHO_AIR * s.aws * s.aws * C.area * Math.cos(s.heel) ** 2 * s.power;
  const fill = clamp(alpha / 0.08, 0, 1);
  const L = q * liftCoef(alpha) * fill;
  const D = q * (0.05 + (dragCoef(alpha) - 0.05) * fill);
  const sa = Math.sin(awa);
  const ca = Math.cos(awa);
  const kite = C.spi ? stepSpi(s, C.spi, awa, dt) : null;
  const drive = L * sa - D * ca + (kite?.drive ?? 0);
  const mainSide = (L * ca + D * sa) * -s.windSide; // pousse sous le vent
  const sideForce = mainSide + (kite?.side ?? 0);
  s.drive = drive;

  // Safran.
  s.rudder = approach(s.rudder, clamp(s.rudderInput, -1, 1) * RUDDER_MAX, 3.6 * dt);
  const flow = Math.max(s.u, 0);

  // Carène : frottement, vagues au-delà de la vitesse de carène, gîte.
  // Catamaran : une coque levée ne frotte plus, mais les étraves plongées freinent très fort.
  if (C.cat) {
    const push = Math.max(0, L * sa - D * ca) * C.heelArm + Math.max(0, kite?.drive ?? 0) * C.spi.arm * 0.25; // le spi soulage les étraves
    // Voile choquée : l'équipage recule et pèse sur l'arrière.
    const bear = C.cat.dive * (1 + 0.8 * ramp(0.08, 0.3, s.sheet - s.optimal));
    const want = ramp(bear, bear * 1.7, push);
    s.dive = approach(s.dive, want, (want > s.dive ? 0.32 : 0.8) * dt);
  }
  // Quillard trop gîté : le safran décroche jusqu'à ce que le bateau se redresse.
  if (C.keel) {
    const lay = Math.abs(s.heel);
    if (!s.broach && lay > C.keel.broach && s.u > 1.5) { s.broach = true; emit?.('broach', s); }
    else if (s.broach && lay < 0.36) s.broach = false;
  }
  // Foils : la coque sort de l'eau avec la vitesse. Trop gîté, le foil au vent décroche et le bateau retombe.
  if (C.foil) {
    const { lift, stall } = C.foil;
    if (s.flight > 0.5 && Math.abs(s.heel) > stall && !s.stall) { s.stall = 1.6; s.heelRate += Math.sign(s.heel) * 2.1; emit?.('splash', s); }
    s.stall = Math.max(0, s.stall - dt);
    const want = s.stall ? 0 : ramp(lift[0], lift[1], s.u);
    s.flight = approach(s.flight, want, (want > s.flight ? 0.7 : s.stall ? 2.2 : 0.8) * dt);
  }
  const fly = C.cat ? ramp(0.05, 0.2, Math.abs(s.heel)) : 0;
  const heelDrag = C.cat
    ? 1 - 0.24 * fly + 2.5 * Math.max(0, Math.abs(s.heel) - 0.5) + 2.2 * Math.max(0, s.dive - 0.35)
    : 1 + 2.4 * Math.max(0, Math.abs(s.heel) - 0.12) ** 1.3;
  const over = Math.max(0, Math.abs(s.u) - C.hullSpeed);
  const afloat = 1 - 0.95 * s.flight;
  const foils = C.foil ? C.foil.drag[0] * s.u * Math.abs(s.u) + (s.flight * C.foil.drag[1]) / Math.max(s.u, 2) ** 2 : 0;
  const hull = ((C.drag[0] * s.u + C.drag[1] * s.u * Math.abs(s.u)) * heelDrag * (1 + 1.6 * s.swamp) + C.wave * over * over * Math.sign(s.u)) * afloat + foils;
  const rudderDrag = 9 * s.u * Math.abs(s.u) * Math.sin(s.rudder) ** 2 + (C.cat ? C.cat.scrub * Math.abs(s.r) * s.u : 0); // deux longues coques résistent au virage
  const lateral = (C.lateral[0] + C.lateral[1] * Math.abs(s.u)) * s.v;

  let du = (drive - hull - rudderDrag) / C.mass + s.r * s.v;
  let dv = (sideForce - lateral) / C.massLat - s.r * s.u;

  // Lacet : le safran agit avec l'écoulement, plus une godille minimale à l'arrêt.
  // Très gîté, le safran sort de l'eau : le bateau part au lof sans répondre.
  const authority = Math.min(0.24 + 0.4 * flow, 1.15) * (1 - 0.65 * clamp((Math.abs(s.heel) - 0.4) / 0.45, 0, 1));
  let rTarget = (s.rudder / RUDDER_MAX) * authority * (C.cat?.turn ?? C.turn ?? 1) * (1 - (1 - (C.foil?.turn ?? 1)) * s.flight) * (s.broach ? 0.2 : 1);
  rTarget += s.windSide * clamp(Math.abs(s.heel) - 0.2, 0, 0.5) * 0.35; // ardeur à la gîte
  if (s.broach && Math.abs(s.awa) > 0.55) rTarget += s.windSide * 0.5;
  // Bateau planté face au vent : la voile à contre fait abattre doucement.
  if (Math.abs(s.awa) < 0.5 && s.u < 0.45 && Math.abs(s.rudderInput) < 0.1) rTarget -= s.windSide * 0.16;
  s.r += (rTarget - s.r) * (1 - Math.exp(-C.yaw * dt));

  // Gîte et rappel de l'équipier.
  const heeling = mainSide * C.heelArm + (kite ? kite.side * C.spi.arm : 0);
  const heelMoment = -heeling * Math.cos(s.heel); // signé vers la contre-gîte
  const load = Math.abs(heeling);
  // Pendant qu'on hisse ou qu'on affale, l'équipage est moins au rappel.
  const busy = s.spi > 0 && s.spi < 1 ? 0.7 : 1;
  const maxHike = (C.hike[0] + C.hike[1] * s.hikeBoost) * busy;
  const wanted = clamp((load - C.hikeFrom) / maxHike, 0, 1);
  // Un virage serré et lancé projette l'équipage : il lui faut un instant pour se recaler.
  const shaken = 1 - 0.85 * clamp((Math.abs(s.r) * (0.4 + 0.3 * flow) - 0.55) / 0.4, 0, 1);
  s.grip = approach(s.grip, shaken, (shaken < s.grip ? 1 : 0.4) * dt);
  s.hike += (wanted - s.hike) * (1 - Math.exp(-2.1 * dt));
  // L'équipier met un instant à changer de bord après un virement ou un empannage.
  s.body = approach(s.body, s.windSide, 2.4 * dt);
  // Stabilité de forme : maximale vers 33°, nulle vers 66°, puis le bateau se couche tout seul.
  const tilt = Math.abs(s.heel);
  // Catamaran : raide d'emblée, au maximum dès que la coque au vent décolle, puis de moins en moins.
  const form = C.cat ? Math.tanh(tilt / C.cat.width) * Math.cos(Math.min(tilt * 1.4, 2.2)) : Math.sin(C.keel ? tilt * 1.35 : Math.min(tilt * 2.72, 4));
  // En vol, le foil sous le vent s'enfonce et porte davantage : c'est lui qui redresse.
  const wings = C.foil ? C.foil.stability * s.flight * Math.tanh(tilt / 0.16) : 0;
  const righting = (C.stability * form + wings) * (1 - 0.4 * s.swamp) * Math.sign(s.heel);
  const moment = -heelMoment + s.body * s.hike * s.grip * maxHike * Math.cos(s.heel) - righting - s.r * s.u * 32 * (C.mass / 92);
  // L'eau entre par-dessus le plat-bord, puis on écope.
  s.swamp = clamp(s.swamp + (tilt > GUNWALE && !C.keel ? (tilt - GUNWALE) * 1.6 : -C.bail) * dt, 0, 1);
  s.heelRate += (moment / C.inertia - s.heelRate * (2.7 + (C.foil?.damping ?? 0) * clamp(s.u / 4, 0, 1) * (s.stall ? 0.15 : 1))) * dt;
  s.heel += s.heelRate * dt;

  if (s.held) {
    // Bateau maintenu sur la ligne avant le signal.
    s.u = s.v = s.r = 0;
    du = dv = 0;
  }

  s.u += du * dt;
  s.v += dv * dt;
  s.heading = wrap(s.heading + s.r * dt);
  integrate(s, dt);

  if ((Math.abs(s.heel) > CAPSIZE_ANGLE && !C.keel) || s.dive > 0.985) {
    s.pitchpole = s.dive > 0.985;
    if (s.pitchpole) s.heel = -s.windSide * Math.max(0.5, Math.abs(s.heel));
    s.capsized = true;
    s.capsizeTime = 0;
    emit?.('capsize', s);
  }
}

/** Planche ou kayak : le pagayeur fait tout, la poussée comme le virage. Le vent ne fait que le pousser. */
function stepPaddle(s, C, dt, emit) {
  const P = C.paddle;
  if (Math.abs(s.awa) > 0.1 && Math.abs(s.awa) < 3.04) s.windSide = Math.sign(s.awa);
  s.luff = 0;
  s.sway += dt;
  if (s.capsized) return stepOverboard(s, C, dt);

  const helm = s.held ? 0 : clamp(s.rudderInput, -1, 1);
  s.rudder = approach(s.rudder, helm * RUDDER_MAX, 3 * dt);
  // Souffle : un effort soutenu tient une minute environ, puis il faut revenir à l'allure tranquille.
  const limit = CRUISE + (1 - CRUISE) * ramp(0, 0.2, s.breath);
  s.pace = approach(s.pace, s.held ? 0 : clamp(s.paceWant, -0.7, limit), 1.8 * dt);
  const push = Math.max(0, Math.abs(s.pace) - CRUISE) / (1 - CRUISE);
  s.breath = clamp(s.breath + (push > 0.05 ? -push / 60 : (1 - 0.6 * Math.abs(s.pace)) / 28) * dt, 0, 1);

  // Coups de pagaie : la pale tire pendant la première moitié du cycle, ou alterne d'un bord à l'autre (pagaie double).
  // Pour tourner, on pagaie du côté opposé au virage.
  const work = Math.max(Math.abs(s.pace), Math.abs(helm) * 0.6);
  if (work > 0.05) {
    const rate = P.cadence[0] + (P.cadence[1] - P.cadence[0]) * clamp((work - CRUISE) / (1 - CRUISE), -0.6, 1);
    const was = Math.floor(s.stroke);
    s.stroke += rate * dt;
    if (Math.floor(s.stroke) !== was) {
      s.strokes++;
      if (Math.abs(helm) > 0.25) s.blade = -Math.sign(helm) * (s.pace < -0.05 ? -1 : 1);
      else if (s.strokes % P.switch === 0) s.blade = -s.blade;
    }
  }
  const phase = s.stroke % 1;
  const pull = phase < 0.6 ? Math.sin((phase / 0.6) * Math.PI) * 2.6 : 0; // moyenne 1 sur un cycle
  const thrust = P.force * s.pace * pull * s.power * (1 - 0.35 * Math.abs(helm));

  const over = Math.max(0, Math.abs(s.u) - C.hullSpeed);
  const hull = (C.drag[0] * s.u + C.drag[1] * s.u * Math.abs(s.u)) + C.wave * over * over * Math.sign(s.u) + s.brace * 45 * s.u;
  const wind = 0.5 * RHO_AIR * s.aws * P.windage * (1 - 0.3 * s.brace);
  const fx = -wind * s.aws * Math.cos(s.awa);
  const fy = -wind * s.aws * Math.sin(s.awa);
  s.drive = thrust;
  const lateral = (C.lateral[0] + C.lateral[1] * Math.abs(s.u)) * s.v;
  s.u += ((thrust + fx - hull) / C.mass + s.r * s.v) * dt;
  s.v += ((fy - lateral) / C.massLat - s.r * s.u) * dt;
  // Chaque coup dévie un peu l'avant du côté opposé à la pale ; le suivant corrige.
  const turn = (s.rudder / RUDDER_MAX) * (P.turn[0] + (P.turn[1] - P.turn[0]) * clamp(s.u / 1.5, 0, 1));
  const yaw = turn - s.blade * thrust * 0.0006 * (1 - Math.abs(helm));
  s.r += (yaw - s.r) * (1 - Math.exp(-C.yaw * dt));
  if (s.held) s.u = s.v = s.r = 0;
  s.heading = wrap(s.heading + s.r * dt);
  integrate(s, dt);

  // Équilibre : le clapot de travers et un virage lancé le font perdre ; ralentir et plier les jambes le rend.
  const chop = clamp((s.tws - 3.5) / 5, 0, 1.6);
  const beam = 0.3 + 0.7 * Math.abs(Math.sin(s.twa));
  const load = P.sway * (0.62 * chop * beam + 1.7 * Math.abs(s.r) * Math.abs(s.u) * (0.5 + 0.5 * chop) + 0.12 * push) * (1 - 0.55 * s.brace);
  s.grip = s.held ? 1 : clamp(s.grip - (load > 0.8 ? (load - 0.8) * 1.5 : -0.3) * dt, 0, 1);
  const wobble = (0.018 + 0.05 * chop * beam * P.sway + 0.16 * (1 - s.grip) * (P.stands ? 1 : 1.3)) * (s.held ? 0.4 : 1);
  const heel = wobble * (Math.sin(s.sway * 2.3) + 0.5 * Math.sin(s.sway * 3.7 + 1)) - s.r * s.u * 0.09;
  s.heelRate = (heel - s.heel) * 4;
  s.heel += s.heelRate * dt;
  if (s.grip <= 0) {
    s.capsized = true;
    s.capsizeTime = 0;
    s.heel = Math.sign(s.heel || 1) * Math.max(0.2, Math.abs(s.heel));
    emit?.('capsize', s);
  }
}

/** À l'eau : la planche reste à plat, tenue par le leash ; le kayak se retourne, il faut le remettre à l'endroit. */
function stepOverboard(s, C, dt) {
  s.capsizeTime += dt;
  s.pace = s.brace = 0;
  let target = C.paddle.stands ? 0 : Math.sign(s.heel || 1) * 3;
  if (s.righting > 0) {
    s.righting -= dt;
    const k = 1 - s.righting / C.righting;
    if (k > 0.25) target = 0; // retourné, puis on remonte dessus
    if (s.righting <= 0) return rightBoat(s);
  }
  s.heel += (target - s.heel) * (1 - Math.exp(-3.4 * dt));
  s.heelRate = 0;
  s.u *= Math.exp(-1.6 * dt);
  s.r *= Math.exp(-2 * dt);
  s.v += (-Math.sin(s.awa) * 0.012 * s.aws - s.v) * (1 - Math.exp(-1.2 * dt)); // dérive lente sous le vent
  integrate(s, dt);
}

function integrate(s, dt) {
  const sh = Math.sin(s.heading);
  const ch = Math.cos(s.heading);
  s.x += (sh * s.u + ch * s.v) * SPEED_SCALE * dt;
  s.z += (-ch * s.u + sh * s.v) * SPEED_SCALE * dt;
}

const rightingTime = (s) => CLASSES[s.cls].righting ?? RIGHTING_TIME;

function stepCapsized(s, dt) {
  s.capsizeTime += dt;
  s.spiFill = 0;
  s.swamp = CLASSES[s.cls].cat ? 0 : 1;
  s.dive = approach(s.dive, 0, 0.5 * dt);
  s.flight = approach(s.flight, 0, 2 * dt);
  if (s.righting > 0) {
    // L'équipier pèse sur la dérive : lent au début, puis le bateau se relève d'un coup.
    s.righting -= dt;
    const k = clamp(1 - s.righting / rightingTime(s), 0, 1);
    s.heel = Math.sign(s.heel || 1) * 1.62 * (1 - k * k * k);
    s.heading = wrap(s.heading + wrap(s.windDir - s.windSide * 1.2 - s.heading) * (1 - Math.exp(-1.6 * dt)));
    if (s.righting <= 0) return rightBoat(s);
  } else {
    const target = Math.sign(s.heel || 1) * 1.62;
    s.heel += (target - s.heel) * (1 - Math.exp(-3 * dt));
  }
  s.heelRate = 0;
  s.u *= Math.exp(-1.8 * dt);
  s.v *= Math.exp(-1.8 * dt);
  s.r *= Math.exp(-2 * dt);
  s.drive = 0;
  s.luff = 0;
  integrate(s, dt);
}

/** L'équipier monte sur la dérive pour redresser son bateau chaviré. */
export function startRighting(s) {
  if (s.capsized && !s.righting) s.righting = rightingTime(s);
}

/** Redresse le bateau, à l'arrêt, sur un cap où il peut repartir. */
export function rightBoat(s) {
  const { paddle, swamped } = CLASSES[s.cls];
  const side = s.windSide || 1;
  s.swamp = s.capsized && !paddle ? swamped : 0; // le bateau se relève plein d'eau
  s.capsized = s.pitchpole = false;
  s.dive = s.flight = s.stall = 0;
  s.broach = false;
  s.capsizeTime = 0;
  s.righting = 0;
  s.spiWant = false; // le spi est rangé avant de repartir
  s.spi = s.spiFill = s.furl = 0;
  s.spiSide = -side;
  s.body = side;
  s.grip = 1;
  s.heel = 0;
  s.heelRate = 0;
  s.hike = 0;
  s.u = paddle ? 0 : 0.3;
  s.v = 0;
  s.r = 0;
  s.rudder = 0;
  if (!paddle) s.heading = wrap(s.windDir - side * 1.2); // à la pagaie, on repart d'où l'on veut
  s.sheet = s.sheetTarget = 0.7;
  s.boom = -side * 0.6;
  s.maneuver = null;
}

export const speedKnots = (s) => Math.hypot(s.u, s.v) / KNOT;

/** Vitesse dans le plan du monde (avec l'échelle de jeu). */
export function worldVelocity(s, out = {}) {
  const sh = Math.sin(s.heading);
  const ch = Math.cos(s.heading);
  out.x = (sh * s.u + ch * s.v) * SPEED_SCALE;
  out.z = (-ch * s.u + sh * s.v) * SPEED_SCALE;
  return out;
}

export function addWorldVelocity(s, vx, vz) {
  const sh = Math.sin(s.heading);
  const ch = Math.cos(s.heading);
  s.u += (vx * sh - vz * ch) / SPEED_SCALE;
  s.v += (vx * ch + vz * sh) / SPEED_SCALE;
}

// Chaque coque est approximée par des cercles alignés dans l'axe (voir classes.js).

/** Collision coque contre coque. Renvoie la vitesse d'impact, 0 si aucun contact. */
export function collideBoats(a, b) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const A = CLASSES[a.cls];
  const B = CLASSES[b.cls];
  if (dx * dx + dz * dz > ((A.length + B.length) * 0.56) ** 2) return 0;
  let depth = 0;
  let nx = 0;
  let nz = 0;
  for (const oa of A.circles) {
    const pax = a.x + Math.sin(a.heading) * oa;
    const paz = a.z - Math.cos(a.heading) * oa;
    for (const ob of B.circles) {
      const ex = b.x + Math.sin(b.heading) * ob - pax;
      const ez = b.z - Math.cos(b.heading) * ob - paz;
      const d = Math.hypot(ex, ez);
      const pen = A.radius + B.radius - d;
      if (pen > depth) {
        depth = pen;
        nx = d > 1e-4 ? ex / d : 1;
        nz = d > 1e-4 ? ez / d : 0;
      }
    }
  }
  if (depth <= 0) return 0;
  a.x -= nx * depth * 0.5;
  a.z -= nz * depth * 0.5;
  b.x += nx * depth * 0.5;
  b.z += nz * depth * 0.5;
  const va = worldVelocity(a);
  const vb = worldVelocity(b);
  const rel = (va.x - vb.x) * nx + (va.z - vb.z) * nz;
  if (rel > 0) {
    const j = rel * 0.62;
    addWorldVelocity(a, -nx * j, -nz * j);
    addWorldVelocity(b, nx * j, nz * j);
    a.u *= 0.86;
    b.u *= 0.86;
    // Le choc fait pivoter légèrement les coques.
    const lever = (s, sign) => Math.sign(Math.sin(s.heading) * nz + Math.cos(s.heading) * nx) * sign;
    a.r -= lever(a, 1) * rel * 0.06;
    b.r += lever(b, 1) * rel * 0.06;
  }
  return Math.max(rel, 0.01);
}

/**
 * Collision avec un obstacle rond fixe. Renvoie la vitesse d'impact, 0 si aucun contact.
 * `along` : contre un mur, place dans l'axe du seul disque concerné ; le frottement suit alors la force du choc, et la coque peut longer l'ouvrage.
 */
export function collideRound(s, ox, oz, radius, along = null) {
  let hit = 0;
  const C = CLASSES[s.cls];
  for (const o of along === null ? C.circles : [along]) {
    const px = s.x + Math.sin(s.heading) * o;
    const pz = s.z - Math.cos(s.heading) * o;
    const dx = px - ox;
    const dz = pz - oz;
    const d = Math.hypot(dx, dz);
    const pen = radius + C.radius - d;
    if (pen <= 0 || d < 1e-4) continue;
    const nx = dx / d;
    const nz = dz / d;
    s.x += nx * pen;
    s.z += nz * pen;
    const v = worldVelocity(s);
    const vn = v.x * nx + v.z * nz;
    if (vn < 0) {
      addWorldVelocity(s, -nx * vn * 1.25, -nz * vn * 1.25);
      if (along !== null) s.u -= Math.sign(s.u) * Math.min(Math.abs(s.u), (-vn / SPEED_SCALE) * 0.3);
      else s.u *= 0.72;
    }
    // L'étrave glisse le long de l'obstacle au lieu d'y rester plantée.
    if (o > 0) s.r += Math.sign(nx * Math.cos(s.heading) + nz * Math.sin(s.heading) || 1) * 0.07;
    hit = Math.max(hit, -vn, 0.01);
  }
  return hit;
}
