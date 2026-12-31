// Ambiance et effets synthétisés avec la Web Audio API, sauf la manœuvre de spi et l'ambiance du port : de vrais enregistrements.
import { clamp, smoothstep } from './util.js';

/**
 * Voix de chaque bateau. hiss : fréquence du filet d'eau (Hz) ; water : force de l'eau sur la coque ; slap : claques
 * d'étrave dans le clapot ; cloth : fréquence de la voile qui bat (grande voile, son grave) ; rig : sifflement du gréement.
 */
const VOICES = {
  optimist: { hiss: 620, water: 0.8, slap: 1, cloth: 330, rig: 0.2 },
  fusion: { hiss: 820, water: 1, slap: 0.75, cloth: 270, rig: 0.5 },
  topaz: { hiss: 1500, water: 1.05, slap: 0.35, cloth: 250, rig: 1 },
  birdyfish: { hiss: 900, water: 1, slap: 0.7, cloth: 240, rig: 1 },
  paddle: { hiss: 900, water: 0.45, slap: 0.3, cloth: 330, rig: 0 },
  kayak: { hiss: 760, water: 0.55, slap: 0.45, cloth: 330, rig: 0 },
  j80: { hiss: 430, water: 1.15, slap: 0.6, cloth: 150, rig: 0.9 },
};
const NOISE = 7; // durée de la boucle de bruit (s)

/** Enregistrements de `public/sounds` : toile, nylon, cordage et winch ; goélands du port ; fonds d'ambiance joués en boucle. */
const GULLS = ['gulls-1', 'gulls-2', 'gulls-3'];
const BEDS = ['masts', 'harbour', 'rain', 'surf', 'sea']; // vent dans les mâts, fond du port, pluie sur l'eau, petites vagues sur la plage, mer
const TAKES = ['flag-wind', 'flag-4', 'flag-6', 'nylon', 'rope-1', 'rope-2', 'rope-3', 'winch', 'paddle', 'mooring', 'splash', 'ratchet', 'horn', 'bow', ...GULLS, ...BEDS];
/** Paquets d'eau isolés dans `bow` : début et durée (s). */
const WASHES = [[0.15, 1.4], [2.25, 1.6], [4.65, 1.6], [7, 1.6]];
/** Coups de cliquet isolés dans `ratchet` : début et durée (s). */
const CLICKS = [[0.85, 0.45], [1.65, 0.45], [2.65, 0.4], [3.55, 0.35]];
/** Coups de pale isolés dans `paddle` : début et durée (s). */
const STROKES = [[0.1, 1.25], [2.95, 1.3], [5.5, 1.35]];
/** Froissements isolés dans `nylon` : début et durée (s). */
const RUBS = [[0.33, 0.54], [1.37, 0.52], [2.55, 0.55], [4.5, 0.42], [5.04, 0.4], [6.34, 0.42], [7.84, 0.5]];

const between = (a, b) => a + Math.random() * (b - a);

export class AudioEngine {
  constructor(volumes) {
    this.volumes = { ...volumes };
    this.ctx = null;
  }

  /** À appeler depuis un geste utilisateur (politique d'autoplay des navigateurs). */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    try {
      this.build(new Ctx());
    } catch (err) {
      console.warn('Audio indisponible', err);
      this.ctx = null;
    }
  }

  build(c) {
    this.ctx = c;
    const gain = (v, to) => {
      const g = c.createGain();
      g.gain.value = v;
      g.connect(to);
      return g;
    };
    this.limiter = c.createDynamicsCompressor();
    this.limiter.threshold.value = -14;
    this.limiter.ratio.value = 6;
    // Le compresseur rend moins de niveau qu'il n'en prend : on le rétablit après lui.
    this.limiter.connect(gain(1.6, c.destination));
    this.master = gain(this.volumes.master, this.limiter);
    this.ambient = gain(this.volumes.ambient, this.master);
    this.effects = gain(this.volumes.effects, this.master);
    this.hits = gain(1.5, this.effects);
    // Enregistrements : les pointes trop vives sont arrondies au lieu de claquer dans les haut-parleurs.
    this.cloth = c.createWaveShaper();
    this.cloth.curve = Float32Array.from({ length: 1025 }, (_, i) => 0.42 * Math.tanh((i / 512 - 1) / 0.42));
    this.cloth.connect(this.effects);

    // Bruit rose stéréo : deux canaux indépendants, pour un vent et une mer larges.
    const len = Math.floor(c.sampleRate * NOISE);
    this.noise = c.createBuffer(2, len, c.sampleRate);
    const fade = Math.floor(c.sampleRate * 0.25);
    for (let ch = 0; ch < 2; ch++) {
      const d = this.noise.getChannelData(ch);
      let b0 = 0; let b1 = 0; let b2 = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.99765 * b0 + w * 0.099;
        b1 = 0.963 * b1 + w * 0.2965;
        b2 = 0.57 * b2 + w * 1.0527;
        d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.16;
      }
      // Raccord à puissance constante entre la fin et le début de la boucle.
      for (let i = 0; i < fade; i++) d[i] = d[i] * Math.sin((i / fade) * 1.5708) + d[len - fade + i] * Math.cos((i / fade) * 1.5708);
    }
    const layer = (type, freq, q, offset, rate = 1) => {
      const src = c.createBufferSource();
      src.buffer = this.noise;
      src.loop = true;
      src.loopEnd = NOISE - 0.25;
      src.playbackRate.value = rate; // des vitesses différentes : les couches ne se répètent jamais ensemble
      const f = c.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      f.Q.value = q;
      const pan = c.createStereoPanner();
      const g = gain(0, this.ambient);
      src.connect(f).connect(pan).connect(g);
      src.start(0, offset);
      return { f, g, pan };
    };
    this.body = layer('lowpass', 260, 0.3, 0, 0.83); // souffle grave
    this.air = layer('bandpass', 620, 0.6, 1.3); // souffle dans les oreilles
    this.rig = layer('bandpass', 1300, 14, 2.6, 1.09); // haubans
    this.sea = layer('lowpass', 300, 0.3, 3.4, 0.71);
    this.surf = layer('bandpass', 520, 0.4, 4.8, 0.91); // ressac sur la plage
    this.hull = layer('bandpass', 700, 0.7, 5.2, 1.17);
    this.wash = layer('highpass', 2400, 0.4, 0.9, 1.31); // pétillement de l'écume
    this.rain = layer('bandpass', 2600, 0.35, 2.1, 1.13); // pluie sur l'eau et le ciré
    this.timers = { flap: 0, lap: 1, bubble: 0.5, slap: 1, gull: 6, swell: 0, sheet: 0, creak: 4, haul: 0, stow: 0, moor: 3 };
    this.swell = 0.5;
    this.sheet = null;
    this.kite = { spi: 0, fill: 0 };
    this.takes = {};
    this.beds = {};
    this.ready = Promise.all(TAKES.map((name) => this.load(name)));
  }

  /** Charge un enregistrement ; s'il manque, la manœuvre se passe simplement de lui. */
  async load(name) {
    try {
      const res = await fetch(`${import.meta.env.BASE_URL}sounds/${name}.mp3`);
      if (!res.ok) throw new Error(res.status);
      this.takes[name] = await this.ctx.decodeAudioData(await res.arrayBuffer());
      if (name === 'flag-wind') {
        this.flogging(this.takes[name]);
        this.luffing = this.again(this.flog.src.buffer, this.cloth); // la même toile, pour la voile qui fasseye
      }
      if (BEDS.includes(name)) this.beds[name] = this.bed(name);
      if (name === 'masts') this.shrouds = this.again(this.beds.masts.src.buffer, this.ambient); // le même vent, dans son propre gréement
    } catch (err) {
      console.warn(`Son ${name} indisponible`, err);
    }
  }

  /** Toile qui bat, en boucle sans raccord audible ; muette tant que le spi ne bat pas. */
  flogging(take) {
    const c = this.ctx;
    const rate = take.sampleRate;
    const skip = Math.floor(rate * 0.1);
    const fade = Math.floor(rate * 0.5);
    const from = take.getChannelData(0);
    const len = from.length - skip * 2 - fade;
    const buffer = c.createBuffer(1, len, rate);
    const d = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = from[skip + i];
    for (let i = 0; i < fade; i++) d[i] = d[i] * Math.sin((i / fade) * 1.5708) + from[skip + len + i] * Math.cos((i / fade) * 1.5708);
    const src = c.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 5200;
    const g = c.createGain();
    g.gain.value = 0;
    src.connect(f).connect(g).connect(this.cloth);
    src.start();
    this.flog = { src, g };
  }

  /** Fond d'ambiance : un enregistrement ramené à un canal, en boucle sans raccord audible, muet au départ. Seule la boucle reste en mémoire. */
  bed(name) {
    const c = this.ctx;
    const take = this.takes[name];
    delete this.takes[name];
    const rate = take.sampleRate;
    const skip = Math.floor(rate * 0.15); // le début d'un extrait découpé peut grésiller
    const fade = Math.floor(rate * 1.5);
    const len = take.length - skip * 2 - fade;
    const buffer = c.createBuffer(1, len, rate);
    const d = buffer.getChannelData(0);
    const n = take.numberOfChannels;
    for (let ch = 0; ch < n; ch++) {
      const from = take.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] += from[skip + i] / n;
      // Raccord à puissance constante : la fin de l'extrait se fond dans le début de la boucle.
      for (let i = 0; i < fade; i++) d[i] += (from[skip + len + i] * Math.cos((i / fade) * 1.5708) - from[skip + i] * (1 - Math.sin((i / fade) * 1.5708))) / n;
    }
    const src = c.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const pan = c.createStereoPanner();
    const g = c.createGain();
    g.gain.value = 0;
    src.connect(pan).connect(g).connect(this.ambient);
    src.start(0, between(0, len / rate));
    return { src, g, pan };
  }

  /** Seconde lecture d'une boucle déjà en mémoire, muette au départ, décalée de la première. */
  again(buffer, to) {
    const c = this.ctx;
    const src = c.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const pan = c.createStereoPanner();
    const g = c.createGain();
    g.gain.value = 0;
    src.connect(pan).connect(g).connect(to);
    src.start(0, between(0, buffer.duration));
    return { src, g, pan };
  }

  /** Joue dans l'ambiance un passage d'enregistrement, qui entre et sort en douceur. Faux si l'enregistrement manque. */
  drift(name, { from = 0.15, dur = 0, level = 1, pan = 0, fade = 0.6 } = {}) {
    const buffer = this.takes[name];
    if (!buffer) return false;
    const c = this.ctx;
    const t = c.currentTime;
    const len = dur || buffer.duration - from - 0.1;
    const src = c.createBufferSource();
    src.buffer = buffer;
    const g = c.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + fade);
    g.gain.setValueAtTime(level, t + len - fade);
    g.gain.linearRampToValueAtTime(0, t + len);
    const p = c.createStereoPanner();
    p.pan.value = pan;
    src.connect(p).connect(g).connect(this.ambient);
    src.start(t, from);
    src.stop(t + len + 0.02);
    return true;
  }

  setVolume(name, v) {
    this.volumes[name] = v;
    const node = { master: this.master, ambient: this.ambient, effects: this.effects }[name];
    node?.gain.setTargetAtTime(v, this.ctx.currentTime, 0.03);
  }

  /**
   * @param s état du bateau écouté (ou null), @param muted baisse l'ambiance en pause
   * @param scene {yaw: cap du regard, shore: proximité de la plage 0..1, night, coast: vrai devant une côte,
   *   harbour: null ou {near: proximité des pontons garnis 0..1, pan: côté où ils sont -1..1}}
   */
  update(s, wind, dt, muted, scene = {}) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    this.tick(s, wind, dt, muted, scene);
  }

  /** Décompte d'un événement répété ; vrai quand il doit se produire. */
  due(name, dt, next) {
    this.timers[name] -= dt;
    if (this.timers[name] > 0) return false;
    this.timers[name] = next();
    return true;
  }

  tick(s, wind, dt, muted, { yaw = 0, shore = 0, night = false, coast = false, rain = 0, harbour = null } = {}) {
    const t = this.ctx.currentTime;
    const set = (p, v, slow = 0.2) => p.setTargetAtTime(v, t, slow);
    const k = muted ? 0.12 : 1;
    const voice = VOICES[(s?.cls ?? 'optimist').replace('1', '')] ?? VOICES.optimist;
    const aws = s ? s.aws : wind.speed;
    const speed = s ? Math.hypot(s.u, s.v) : 0;
    const w = clamp(aws / 12, 0, 1);

    // Le vent respire : des houles irrégulières, jamais deux fois les mêmes, et il vient de son vrai côté.
    if (this.due('swell', dt, () => between(1.2, 3.8))) this.swell = Math.random();
    const breath = 0.75 + this.swell * 0.5;
    const from = Math.sin((s?.windDir ?? wind.dir ?? 0) - yaw);
    set(this.body.g.gain, (0.1 + w * 0.42) * breath * k, 0.7);
    set(this.body.f.frequency, 170 + w * 300, 0.5);
    set(this.body.pan.pan, from * 0.35, 0.4);
    // Souffle dans les oreilles : jugé trop présent (« un ventilateur »), ramené à environ un tiers de son niveau.
    set(this.air.g.gain, (0.01 + w ** 1.4 * 0.15) * breath * k, 0.4);
    set(this.air.f.frequency, 430 + w * 620 + this.swell * 90, 0.6);
    set(this.air.pan.pan, from * 0.65, 0.4);
    // Le gréement siffle : le vrai vent dans les mâts, ou le sifflement synthétisé si l'enregistrement manque.
    const whistle = s ? smoothstep(6.5, 13, aws) * voice.rig * breath * k : 0;
    if (this.shrouds) {
      set(this.shrouds.g.gain, whistle * 0.1, 0.5); // l'enregistrement est bien plus fort que le sifflement synthétisé : 0,1 le ramène près de son niveau mesuré
      set(this.shrouds.pan.pan, from * 0.3, 0.4);
    }
    set(this.rig.g.gain, this.shrouds ? 0 : whistle * 0.16, 0.5);
    set(this.rig.f.frequency, 900 + aws * 75 + this.swell * 60, 0.6);

    // La mer, et le ressac quand la plage est proche.
    const swell = (0.2 + (wind.strength ?? 0.4) * 0.22) * (0.8 + 0.4 * this.swell) * k;
    // De vraies vagues ; le fond synthétisé ne sert que sans elles. L'enregistrement porte bien plus de médiums
    // et d'aigus que le fond synthétisé : à 0,3, il retrouve au-dessus de 1 kHz le niveau mesuré de ce dernier.
    if (this.beds.sea) set(this.beds.sea.g.gain, swell * 0.3, 0.9);
    set(this.sea.g.gain, this.beds.sea ? 0 : swell, 0.9);
    const roll = 0.5 + 0.5 * Math.sin(t * 0.9 + Math.sin(t * 0.23) * 1.6);
    // Près de la plage, de vraies petites vagues ; le ressac synthétisé ne sert que si l'enregistrement manque.
    const { surf, rain: drops } = this.beds;
    if (surf) set(surf.g.gain, shore * 0.8 * k, 0.6);
    set(this.surf.g.gain, surf ? 0 : shore * (0.05 + 0.3 * roll ** 2) * k, 0.35);
    set(this.surf.f.frequency, 380 + 500 * roll, 0.35);

    // L'eau sur la coque : un filet qui monte avec la vitesse, puis un pétillement d'écume.
    // En vol, la coque se tait : il ne reste que le sifflement fin des foils.
    // Niveau : ce filet d'eau est un bruit continu dans les médiums ; à 0,5 il dominait tout le mélange (mesuré 5 à 15 dB au-dessus des autres fonds).
    const flight = s?.flight ?? 0;
    const run = clamp((speed - 0.25) / 3.4, 0, 1.2);
    set(this.hull.g.gain, run ** 1.2 * 0.2 * voice.water * (1 - 0.72 * flight) * (0.85 + 0.3 * Math.random()) * k, 0.15);
    set(this.hull.f.frequency, voice.hiss * (0.75 + run * 0.7) * (1 + 1.6 * flight), 0.3);
    // La pluie : de vraies gouttes sur l'eau ; le souffle synthétisé ne sert que si l'enregistrement manque.
    if (drops) set(drops.g.gain, rain * 2 * k, 0.6);
    set(this.rain.g.gain, drops ? 0 : rain * 0.2 * k, 0.6);
    set(this.rain.f.frequency, 1900 + 1500 * rain, 0.6);
    set(this.wash.g.gain, run ** 2 * 0.13 * voice.water * k, 0.25);
    // Le port : le vent siffle dans les mâts des bateaux amarrés, d'autant plus qu'il est fort et qu'on est près des pontons.
    const { masts, harbour: port } = this.beds;
    if (masts) {
      set(masts.g.gain, (harbour?.near ?? 0) * (0.06 + 0.5 * smoothstep(2.5, 9, wind.speed)) * breath * k, 0.8);
      set(masts.pan.pan, (harbour?.pan ?? 0) * 0.7, 0.6);
    }
    // Le fond du port : l'eau, les coques et la vie du quai, sous le vent des mâts.
    if (port) {
      set(port.g.gain, (harbour?.near ?? 0) * 1.3 * k, 0.8);
      set(port.pan.pan, (harbour?.pan ?? 0) * 0.5, 0.6);
    }
    // Voile qui fasseye : la vraie toile qui bat, plus lente et plus grave sur une grande voile.
    const luff = !s || s.capsized ? 0 : s.luff ?? 0;
    if (this.luffing) {
      set(this.luffing.g.gain, muted ? 0 : smoothstep(0.3, 0.9, luff) * clamp(aws / 8, 0.12, 1.2) * 2.2, 0.1);
      this.luffing.src.playbackRate.value = clamp(voice.cloth / 300, 0.6, 1.15);
    }
    if (muted) return;

    // Parmi les pontons, une amarre se tend et grince de temps en temps, plus souvent quand le vent secoue les bateaux.
    if ((harbour?.near ?? 0) > 0.45 && this.due('moor', dt, () => between(4, 12) / (0.6 + w))) {
      this.drift('mooring', { from: between(0.2, 2.2), dur: between(1, 1.6), level: harbour.near * between(0.25, 0.55), pan: between(-0.8, 0.8), fade: 0.25 });
    }

    if (this.due('lap', dt, () => between(0.5, 2.2))) {
      this.puff(between(320, 760), between(0.25, 0.7), between(0.05, 0.16), { to: this.ambient, pan: between(-0.8, 0.8), attack: 0.12 });
    }
    if (!s) return;
    if (this.due('bubble', dt, () => between(0.05, 0.3) / (0.35 + run)) && run > 0.03) this.bubble(between(0.02, 0.06) * (0.5 + run));
    const upwind = Math.abs(s.twa ?? 1.5) < 1.5;
    if (this.due('slap', dt, () => between(0.7, 2.4)) && speed > 0.9 && !s.capsized) {
      const force = voice.slap * (1 - 0.9 * flight) * clamp((wind.strength ?? 0.4) * 1.3, 0.15, 1) * clamp(speed / 2.5, 0.3, 1.2) * (upwind ? 1 : 0.35);
      this.slap(force * between(0.4, 1), voice.hiss);
    }

    this.strokes(s);
    this.spinnaker(s, dt, aws, muted);

    // Sans l'enregistrement, la voile qui bat est synthétisée : un coup sourd et un claquement sec.
    if (!this.luffing && this.due('flap', dt, () => between(0.07, 0.17) * (1 + (330 - voice.cloth) / 260)) && luff > 0.3) {
      const force = luff * clamp(aws / 8, 0.12, 1.2) * between(0.35, 1);
      this.puff(voice.cloth * between(0.8, 1.35), 0.11, force * 0.85, { q: 1.1, to: this.ambient, pan: between(-0.25, 0.25) });
      this.puff(between(1500, 2600), 0.035, force * 0.2, { q: 0.8, to: this.ambient });
    }
    // Écoute qui file dans les poulies ou au winch.
    const pulled = this.sheet === null ? 0 : Math.abs(s.sheet - this.sheet) / Math.max(dt, 1e-3);
    this.sheet = s.sheet;
    if (this.due('sheet', dt, () => between(0.05, 0.08)) && pulled > 0.25) this.puff(between(2300, 3100), 0.022, 0.1 * clamp(pulled, 0.3, 1), { q: 6, to: this.ambient, pan: 0.15 });
    if (this.due('creak', dt, () => between(5, 14)) && w > 0.25 && !s.capsized) this.creak(voice.cloth, 0.05 + w * 0.05);
    if (coast && !night && this.due('gull', dt, () => between(12, 34))) {
      // De vrais goélands : présents dans le port, lointains ailleurs. Le cri synthétisé ne sert que si l'enregistrement manque.
      const near = harbour?.near ?? 0;
      const real = this.drift(GULLS[(Math.random() * GULLS.length) | 0], { level: near > 0.2 ? near * between(0.35, 0.7) : between(0.08, 0.2), pan: near > 0.2 ? clamp(harbour.pan + between(-0.5, 0.5), -1, 1) : between(-0.9, 0.9) });
      if (real) this.timers.gull += 8; // la phrase dure : la suivante attend
      else this.gull();
    }
  }

  /** Coup de pagaie : la pale entre dans l'eau, puis en ressort en égouttant. */
  strokes(s) {
    const phase = s.stroke % 1;
    const stage = s.capsized || !s.strokes || Math.max(Math.abs(s.pace), Math.abs(s.rudderInput) * 0.6) < 0.15 ? 0 : phase < 0.1 ? 0 : phase < 0.55 ? 1 : 2;
    if (stage === this.blade) return;
    this.blade = stage;
    const force = 0.5 + 0.5 * Math.abs(s.pace);
    const pan = 0.35 * s.blade;
    if (this.takes.paddle) {
      // Vrai coup de pale : l'entrée, la traction et la sortie tiennent dans un seul passage.
      if (stage !== 1) return;
      const [from, dur] = STROKES[(Math.random() * STROKES.length) | 0];
      this.take('paddle', { from, dur, rate: between(1.05, 1.2), level: 1.1 * force, pan, cut: 7000 });
      return;
    }
    if (stage === 1) {
      this.puff(between(520, 680), 0.16, 0.5 * force, { q: 0.7, attack: 0.03, end: 300, pan });
      this.puff(between(1300, 1800), 0.1, 0.16 * force, { q: 0.6, attack: 0.02, pan });
      this.tone(between(210, 280), 0.05, 0.09, { peak: 0.06 * force, end: between(380, 470), hold: 0, pan });
    } else if (stage === 2) {
      this.puff(between(1500, 2100), 0.2, 0.13 * force, { q: 0.6, attack: 0.05, end: 1100, pan });
      for (let i = 0; i < 3; i++) this.tone(between(600, 1100), 0.12 + i * between(0.06, 0.12), 0.04, { peak: 0.018, end: between(1100, 1500), hold: 0, pan });
    }
  }

  /** Manœuvre de spi : drisse tirée main sur main, toile qui bat tant qu'elle ne porte pas, puis qui se tend. */
  spinnaker(s, dt, aws, muted) {
    const { spi = 0, spiFill: fill = 0 } = s;
    const was = this.kite;
    this.kite = { spi, fill, burst: fill >= 0.25 && was.burst };
    const keel = (s.cls ?? '').startsWith('j80');
    const rate = keel ? 0.72 : 1; // grande voile, gros cordages : tout est plus grave et plus lent
    const blow = clamp(aws / 8, 0.4, 1.2);
    if (this.flog) {
      const loose = s.capsized || muted ? 0 : spi * (1 - fill);
      this.flog.g.gain.setTargetAtTime(Math.sqrt(loose) * blow * 4.2, this.ctx.currentTime, 0.12);
      this.flog.src.playbackRate.value = rate * (0.85 + blow * 0.15);
    }
    if (s.capsized) return;

    const up = spi > was.spi;
    const moving = spi !== was.spi && spi > 0 && spi < 1;
    if (spi > 0 && was.spi === 0) { // il sort de son sac
      this.timers.haul = 0.15;
      this.rub(rate, 0.9);
    }
    if (moving && this.due('haul', dt, () => between(0.72, 0.86) / rate ** 0.5)) {
      // Ces cordes chantent autour de 400 Hz : `low` retire la note et garde le frottement.
      this.hand = ((this.hand ?? 0) + 1) % 3;
      this.take(`rope-${this.hand + 1}`, { rate: rate * between(0.92, 1.06), level: up ? 0.5 : 0.3, low: 2300, cut: 6500, pan: this.hand % 2 ? 0.15 : -0.1 });
    }
    if (!up && moving && spi < 0.6 && this.due('stow', dt, () => between(0.4, 0.6))) this.rub(rate, 0.8); // ramassé à pleines mains
    if (up && fill > 0.45 && !this.kite.burst && fill > was.fill) { // il se gonfle
      this.kite.burst = true;
      this.take(Math.random() < 0.5 ? 'flag-4' : 'flag-6', { rate: rate * 0.62, level: 5 * blow, from: 0.25, cut: 3200 });
      if (keel) this.take('winch', { start: 0.7, from: 2, dur: 1.7, level: 0.3, pan: 0.3 }); // l'écoute est reprise au winch
    }
  }

  rub(rate, level) {
    const [from, dur] = RUBS[(Math.random() * RUBS.length) | 0];
    this.take('nylon', { from, dur, rate: rate * between(0.85, 1), level, cut: 6500, pan: between(-0.2, 0.2) });
  }

  // --- Briques ---
  /** Joue un extrait d'enregistrement ; `from` et `dur` en secondes de la prise, `low` et `cut` retirent les graves et les aigus. */
  take(name, { start = 0, from = 0, dur = 0, rate = 1, level = 1, pan = 0, low = 0, cut = 9000 } = {}) {
    const buffer = this.takes[name];
    if (!buffer) return;
    const c = this.ctx;
    const t = c.currentTime + start;
    const len = (dur || buffer.duration - from) / rate;
    const src = c.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = rate;
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = cut;
    const g = c.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + 0.02);
    g.gain.setValueAtTime(level, t + Math.max(0.02, len - 0.12));
    g.gain.linearRampToValueAtTime(0, t + len);
    const p = c.createStereoPanner();
    p.pan.value = pan;
    let out = src;
    for (let i = 0; low && i < 2; i++) { // deux étages : la note disparaît vraiment
      const h = c.createBiquadFilter();
      h.type = 'highpass';
      h.frequency.value = low;
      out = out.connect(h);
    }
    out.connect(f).connect(p).connect(g).connect(this.cloth);
    src.start(t, from);
    src.stop(t + len + 0.02);
  }


  /** Bouffée de bruit filtré : claque, éclaboussure, frottement. */
  puff(freq, dur, peak, { q = 0.8, start = 0, attack = 0.004, end = freq, pan = 0, type = 'bandpass', to = this.hits } = {}) {
    const c = this.ctx;
    const t = c.currentTime + start;
    const src = c.createBufferSource();
    src.buffer = this.noise;
    const f = c.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(freq, t);
    f.frequency.exponentialRampToValueAtTime(end, t + attack + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + dur);
    const p = c.createStereoPanner();
    p.pan.value = pan;
    src.connect(f).connect(p).connect(g).connect(to);
    src.start(t, Math.random() * (NOISE - 2.5));
    src.stop(t + attack + dur + 0.03);
  }

  tone(freq, start, dur, { type = 'sine', peak = 0.3, end = freq, attack = 0.012, hold = 0.5, pan = 0, cut = 0, to = this.hits } = {}) {
    const c = this.ctx;
    const t = c.currentTime + start;
    const o = c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(end, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    if (hold) g.gain.setValueAtTime(peak, t + Math.max(attack, dur * hold));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const p = c.createStereoPanner();
    p.pan.value = pan;
    let out = o;
    if (cut) {
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = cut;
      out = o.connect(f);
    }
    out.connect(p).connect(g).connect(to);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  /** Note de cloche douce : une fondamentale et deux partiels qui s'éteignent. */
  bell(freq, start, dur, loud) {
    const peak = loud * 1.5;
    for (const [ratio, level, life] of [[1, 1, 1], [2.01, 0.32, 0.6], [3.02, 0.12, 0.35]]) this.tone(freq * ratio, start, dur * life * 1.5, { peak: peak * level, attack: 0.006, hold: 0 });
  }

  /** Bulle : un son pur et bref qui monte. */
  bubble(peak) {
    const f = between(280, 950);
    this.tone(f, 0, between(0.03, 0.09), { peak, end: f * between(1.25, 1.9), attack: 0.006, hold: 0, pan: between(-0.5, 0.5), to: this.ambient });
  }

  slap(force, hiss) {
    if (force < 0.04) return;
    if (this.takes.bow) { // un vrai paquet d'eau brassée
      const [from, dur] = WASHES[(Math.random() * WASHES.length) | 0];
      this.drift('bow', { from, dur: dur * between(0.6, 1), level: force * 0.8, pan: between(-0.4, 0.4), fade: 0.08 });
      return;
    }
    this.tone(hiss * 0.2, 0, 0.13, { peak: force * 0.3, end: hiss * 0.1, attack: 0.005, hold: 0, to: this.ambient });
    this.puff(hiss * 1.1, 0.16, force * 0.55, { q: 0.6, to: this.ambient });
    this.puff(2600, 0.45, force * 0.14, { q: 0.4, start: 0.05, attack: 0.05, end: 1500, to: this.ambient, pan: between(-0.5, 0.5) });
  }

  /** Grincement d'espar ou de cordage : une suite de petits frottements. */
  creak(cloth, peak) {
    const n = 7 + ((Math.random() * 7) | 0);
    const f = cloth * between(1.6, 2.6);
    const pan = between(-0.3, 0.3);
    for (let i = 0; i < n; i++) this.puff(f * (1 + i * 0.022), 0.02, peak * Math.sin(((i + 0.5) / n) * Math.PI), { q: 12, start: i * between(0.026, 0.032), to: this.ambient, pan });
  }

  /** Goéland lointain : quelques cris descendants. */
  gull() {
    const n = 2 + ((Math.random() * 4) | 0);
    const base = between(850, 1100);
    const pan = between(-0.9, 0.9);
    const peak = between(0.012, 0.03);
    for (let i = 0; i < n; i++) {
      const at = i * between(0.3, 0.38);
      this.tone(base * 0.8, at, 0.07, { type: 'sawtooth', peak: peak * 0.7, end: base * 1.35, attack: 0.03, hold: 0.8, cut: 2600, pan, to: this.ambient });
      this.tone(base * 1.35, at + 0.055, between(0.16, 0.24), { type: 'sawtooth', peak, end: base * 0.85, attack: 0.02, hold: 0.3, cut: 2600, pan, to: this.ambient });
    }
  }

  splash(force) {
    if (this.takes.splash) { this.take('splash', { level: 1.3 * force, pan: between(-0.2, 0.2) }); return; }
    this.tone(85, 0, 0.35, { peak: 0.5 * force, end: 38, attack: 0.008, hold: 0 });
    this.puff(480, 0.5, 1.5 * force, { q: 0.4, end: 260 });
    this.puff(1700, 0.9, 0.75 * force, { q: 0.4, start: 0.05, attack: 0.05, end: 900, pan: -0.3 });
    this.puff(3200, 1.3, 0.3 * force, { q: 0.4, start: 0.18, attack: 0.15, end: 1800, pan: 0.35 }); // retombée
    for (let i = 0; i < 9; i++) {
      const f = between(180, 600);
      this.tone(f, 0.35 + i * between(0.06, 0.13), 0.08, { peak: 0.09 * force, end: f * 1.6, hold: 0, pan: between(-0.5, 0.5) });
    }
  }

  /** Corne à air : timbre plein, attaque soufflée. */
  horn(dur = 1.3) {
    if (this.takes.horn) { // vraie corne à gaz : le premier coup pour le départ, le second, plus court, pour l'arrivée
      this.take('horn', dur > 1.2 ? { from: 0.03, dur: 1.3, level: 0.5 } : { from: 2.08, dur: 1.1, level: 0.5 });
      return;
    }
    for (const [f, p, pan] of [[311, 0.16, -0.15], [313.5, 0.13, 0.15], [392, 0.12, 0.1], [466, 0.06, -0.1]]) this.tone(f * 0.97, 0, dur, { type: 'sawtooth', peak: p, attack: 0.06, end: f, hold: 0.88, cut: 1900, pan });
    this.puff(1500, dur * 0.9, 0.12, { q: 0.5, attack: 0.03 });
  }

  /** Cliquetis de poulie. */
  ratchet(n, gap, start = 0) {
    if (this.takes.ratchet) {
      const [from, dur] = CLICKS[(Math.random() * CLICKS.length) | 0];
      this.take('ratchet', { start, from, dur, rate: between(0.95, 1.1), level: 0.9, pan: 0.15, cut: 7000 });
      return;
    }
    for (let i = 0; i < n; i++) this.puff(between(2300, 3100), 0.025, between(0.2, 0.42), { q: 5, start: start + i * gap, pan: 0.15 });
  }

  /** @param cls classe du bateau : la même manœuvre sonne plus grave sur une grande voile */
  play(name, cls = 'optimist') {
    if (!this.ctx) return;
    const { cloth } = VOICES[cls.replace('1', '')] ?? VOICES.optimist;
    const big = 330 / cloth;
    switch (name) {
      case 'beep': this.bell(587, 0, 0.3, 0.24); break;
      case 'beepHigh': this.bell(880, 0, 0.35, 0.3); break;
      case 'start': this.horn(1.4); break;
      case 'penalty': this.bell(415, 0, 0.35, 0.26); this.bell(311, 0.17, 0.55, 0.26); break;
      case 'missed': this.bell(392, 0, 0.35, 0.22); this.bell(330, 0.17, 0.55, 0.22); break;
      case 'mark': this.bell(784, 0, 0.45, 0.2); this.bell(1175, 0.1, 0.7, 0.18); break;
      case 'finish':
        this.horn(1);
        [523, 659, 784, 1047].forEach((f, i) => this.bell(f, 0.9 + i * 0.12, 0.9, 0.2));
        break;
      case 'tack': // l'écoute file, la voile bat, puis se gonfle
        this.ratchet(5 + Math.round(big * 2), 0.05);
        for (let i = 0; i < 3; i++) this.puff(cloth * between(0.9, 1.3), 0.12, 0.55, { q: 1, start: 0.22 + i * 0.13 * big ** 0.5 });
        this.puff(cloth * 0.7, 0.26, 1.2, { q: 0.8, start: 0.3 + 0.36 * big ** 0.5 });
        break;
      case 'gybe': // la bôme traverse et la voile claque
        this.puff(500, 0.3, 0.35, { q: 0.5, attack: 0.2, end: 900 });
        this.puff(cloth * 0.65, 0.34, 2, { q: 0.7, start: 0.24 });
        this.puff(2100, 0.06, 0.6, { q: 0.6, start: 0.24 });
        this.tone(105 / big ** 0.4, 0.24, 0.26, { peak: 0.42, end: 48, hold: 0 });
        this.ratchet(4, 0.045, 0.32);
        break;
      case 'broach':
        for (let i = 0; i < 5; i++) this.puff(cloth * between(0.8, 1.3), 0.13, 1, { q: 0.9, start: i * 0.13 });
        this.splash(0.5);
        break;
      case 'bump': this.tone(125, 0, 0.2, { peak: 0.55, end: 52, attack: 0.004, hold: 0 }); this.puff(430, 0.13, 1.2, { q: 1.2 }); this.puff(1500, 0.05, 0.4); break;
      case 'buoy': this.tone(190, 0, 0.26, { peak: 0.42, end: 105, attack: 0.004, hold: 0 }); this.puff(700, 0.12, 0.5, { q: 1.4 }); break;
      case 'aground': this.puff(240, 0.9, 0.9, { q: 0.7, attack: 0.08, end: 150 }); this.puff(1300, 0.7, 0.25, { q: 0.5, attack: 0.1, end: 700 }); break;
      case 'splash': this.splash(1); break;
      case 'righting': this.puff(1200, 1.4, 0.55, { q: 0.4, attack: 0.25, end: 600 }); for (let i = 0; i < 6; i++) this.tone(between(250, 600), 0.5 + i * 0.12, 0.08, { peak: 0.06, end: between(700, 900), hold: 0 }); break;
      case 'lamp': this.puff(2400, 0.025, 1.6, { q: 2 }); break;
      case 'click': this.puff(1500, 0.03, 1.4, { q: 1.6 }); break;
      default:
    }
  }
}
