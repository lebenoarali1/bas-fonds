/**
 * @file Univers sonore procédural : ambiances de récif et de grotte, sons placés dans l'espace, musique de tension, entièrement synthétisés avec Web Audio.
 *
 * Rôle : donner une ambiance sonore sans charger le moindre fichier audio. Trois couches :
 *   1. les ambiances (bruit d'eau, scintillement du récif, grondement et gouttes de la grotte, chant lointain de baleine, craquements de roche) qui changent avec le type de carte ;
 *   2. les sons du monde, placés à gauche ou à droite et plus ou moins étouffés selon la distance et la roche entre la source et la caméra (alerte d'un garde, ping de sonar, dévorage) ;
 *   3. la musique : un nappé lent par type de carte, auquel s'ajoutent des battements et une note dissonante quand la tension monte.
 * Utilisé par : main.js (création, scène, écouteur, tension, sons du monde), ui.js (volumes), debug.js (banc d'essai sonore), tests (mesures hors ligne).
 * Comment : tout le graphe est construit par createEngine sur un BaseAudioContext, donc le même code tourne en direct (AudioContext)
 * et hors ligne (OfflineAudioContext, pour mesurer silence et saturation sans haut-parleur). Les calculs sans son (spatialisation,
 * niveaux des couches, planning des évènements d'ambiance) sont des fonctions pures, testées sous Node.
 * Manipule : un AudioContext, des bus (ambiance, effets, musique), une réverbération par convolution générée, un compresseur et un limiteur de sortie.
 */

/** Types de carte ayant chacun leur ambiance. */
export const SCENES = ['reef', 'cave'];

/**
 * Borne une valeur.
 * @param {number} v valeur
 * @param {number} a minimum
 * @param {number} b maximum
 * @returns {number}
 */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/** Courbe perceptive : élève le volume au carré pour qu'un curseur linéaire sonne régulier. */
export const curve = (v) => v * v;

/**
 * Générateur pseudo aléatoire déterministe (mulberry32), pour des mesures hors ligne reproductibles.
 * @param {number} seed graine
 * @returns {() => number} tirage entre 0 inclus et 1 exclu
 */
export function makeRng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/**
 * Réglages d'une source sonore placée dans le monde, vue depuis l'écouteur (le centre de la caméra) : à gauche ou à droite, plus faible et plus sourde quand elle s'éloigne, étouffée derrière la roche, plus de réverbération au loin.
 * @param {{x:number,z:number,yaw:number}} l écouteur : position au sol et rotation de la caméra
 * @param {{x:number,z:number}} s source : position au sol
 * @param {{occ?:boolean,wet?:number}} [o] occ vrai si de la roche coupe la ligne droite, wet réverbération de base de la carte
 * @returns {{pan:number,gain:number,cutoff:number,wet:number,d:number}} balance de -1 à 1, gain de 0 à 1, coupure du filtre en hertz, part de réverbération, distance en mètres
 */
export function spatial(l, s, o = {}) {
  const dx = s.x - l.x, dz = s.z - l.z, d = Math.hypot(dx, dz), rx = Math.cos(l.yaw), rz = -Math.sin(l.yaw);
  const pan = clamp((dx * rx + dz * rz) / 25, -1, 1) * 0.9;
  const occ = !!o.occ;
  const gain = clamp(1 / (1 + Math.pow(d / 20, 1.4)), 0.05, 1) * (occ ? 0.45 : 1);
  let cutoff = clamp(14000 / (1 + d / 10), 900, 14000); if (occ) cutoff = Math.min(cutoff, 700);
  const wet = clamp((o.wet == null ? 0.15 : o.wet) + 0.35 * clamp(d / 80, 0, 1) + (occ ? 0.15 : 0), 0, 0.95);
  return { pan, gain, cutoff, wet, d };
}

/**
 * Réglages de chaîne audio d'une source placée : balance, gain, coupure du filtre (cut) et réverbération.
 * @param {{pan:number,gain:number,cutoff:number,wet:number}} s résultat de spatial
 * @returns {{pan:number,gain:number,cut:number,wet:number}}
 */
export const placed = (s) => ({ pan: s.pan, gain: s.gain, cut: s.cutoff, wet: s.wet });

/**
 * Niveaux visés des couches continues selon la carte, l'altitude, la tension, le mouvement des héros et la musique.
 * @param {string} scene 'reef' ou 'cave'
 * @param {number} alt altitude moyenne de 0 à 4 (0 au fond, 4 près de la surface)
 * @param {number} tension de 0 (calme) à 1 (alerte)
 * @param {number} motion de 0 (immobile) à 1 (course)
 * @param {boolean} music vrai si la musique joue
 * @returns {Record<string, number>} gain et coupure de chaque couche
 */
export function bedTargets(scene, alt = 0, tension = 0, motion = 0, music = true) {
  const cave = scene === 'cave', b = clamp(alt / 4, 0, 1), t = clamp(tension, 0, 1), m = clamp(motion, 0, 1);
  return {
    waterGain: cave ? 0.34 : 0.3,
    waterCut: (cave ? 190 : 280) * (1 + 1.8 * b),
    surfaceGain: 0.03 * b * b,
    shimmerGain: cave ? 0 : 0.007,
    rumbleGain: cave ? 0.2 : 0.035,
    droneGain: cave ? 1 : 0.16,
    swimGain: 0.07 * m,
    swimCut: 420 + 680 * m,
    padReef: music && !cave ? 1 : 0,
    padCave: music && cave ? 1 : 0,
    padCut: (cave ? 420 : 800) + 1500 * t,
    dissGain: 0.6 * t * t,
    reverbReef: cave ? 0 : 1,
    reverbCave: cave ? 1 : 0,
  };
}

/** Notes des petites mélodies éparses, en hertz, par carte : pentatonique de ré mineur. */
const PLUCK_NOTES = { reef: [587.3, 698.5, 784, 880, 1046.5], cave: [293.7, 349.2, 440, 523.3] };

/**
 * Planifie les évènements d'ambiance aléatoires (bulles, gouttes, crépitements, baleine, craquements, notes, battements) entre deux instants. Fonction pure : elle modifie seulement l'état st (instants du prochain évènement de chaque sorte) et renvoie la liste.
 * @param {string} scene 'reef' ou 'cave'
 * @param {number} t0 début de la fenêtre (secondes de l'horloge audio)
 * @param {number} t1 fin de la fenêtre
 * @param {{next:Record<string,number>,last?:number}} st état conservé d'un appel à l'autre
 * @param {() => number} rng tirage aléatoire entre 0 et 1
 * @param {{tension?:number,music?:boolean}} [o] tension de 0 à 1, musique active
 * @returns {{t:number,name:string,pan?:number,f?:number}[]} évènements triés par instant
 */
export function ambientPlan(scene, t0, t1, st, rng, o = {}) {
  const cave = scene === 'cave', tension = clamp(o.tension || 0, 0, 1), music = o.music !== false, out = [];
  /** Intervalles (début, étendue) en secondes entre deux évènements d'une sorte, ou null si elle n'existe pas sur cette carte. */
  const rules = {
    bubble: [1.4, 3.6],
    drip: cave ? [1.1, 4.6] : null,
    crackle: cave ? null : [0.8, 2.2],
    whale: cave ? [55, 60] : [40, 50],
    groan: cave ? [18, 30] : null,
    pluck: music && tension < 0.5 ? (cave ? [9, 14] : [5, 8]) : null,
  };
  for (const [name, r] of Object.entries(rules)) {
    if (!r) { delete st.next[name]; continue; }
    if (st.next[name] == null) st.next[name] = t0 + rng() * (r[0] + r[1]) * 0.6;
    while (st.next[name] < t1) {
      const t = st.next[name];
      if (t >= t0) {
        const ev = { t, name, pan: (rng() * 2 - 1) * 0.8 };
        if (name === 'pluck') { const ns = PLUCK_NOTES[scene]; let f = ns[Math.floor(rng() * ns.length)]; if (f === st.last) f = ns[(ns.indexOf(f) + 1) % ns.length]; st.last = f; ev.f = f; }
        out.push(ev);
      }
      st.next[name] += r[0] + rng() * r[1];
    }
  }
  // battements de tension : un double battement par temps, de plus en plus rapide
  if (music && tension > 0.25) {
    const period = 60 / (62 + 48 * tension);
    if (st.next.beat == null || st.next.beat < t0) st.next.beat = t0;
    while (st.next.beat < t1) { out.push({ t: st.next.beat, name: 'beat', f: 0.3 + 0.7 * tension }); st.next.beat += period; }
  } else delete st.next.beat;
  return out.sort((a, b) => a.t - b.t);
}

/** Liste des sons jouables par nom, rangés par famille, pour le banc d'essai du debug. */
export const SOUND_NAMES = {
  interface: ['click', 'zone', 'denied', 'beurk', 'order', 'select', 'alert', 'climb', 'dive', 'win', 'eclair', 'fracas', 'encre', 'mirage'],
  monde: ['notice-baudroie', 'notice-requin', 'notice-homard', 'notice-globe', 'notice-baleine', 'sonar', 'devour', 'mechanism', 'herse'],
  ambiance: ['bubble', 'drip', 'crackle', 'whale', 'groan', 'pluck', 'beat'],
};

/**
 * Construit tout le graphe audio sur un contexte (direct ou hors ligne) : bus, réverbération, couches continues, sons ponctuels, limiteur de sortie.
 * @param {BaseAudioContext} c contexte audio
 * @param {{rng?:()=>number,vols?:{master:number,amb:number,fx:number,music:number},muted?:boolean,scene?:string,offline?:boolean,bedsOff?:boolean}} [o] options
 * @returns {{c:BaseAudioContext,fire:Function,setScene:Function,setVolumes:Function,setMuted:Function,setPaused:Function,setState:Function,tick:Function,plan:Function,voices:()=>number,sceneOf:()=>string}} commandes du moteur
 */
export function createEngine(c, o = {}) {
  const rng = o.rng || Math.random, offline = !!o.offline;
  let scene = o.scene || 'reef', alt = 0, tension = 0, motion = 0, music = true, muted = !!o.muted, voices = 0;
  const vols = { master: 0.6, amb: 0.8, fx: 0.9, music: 0.6, ...(o.vols || {}) };
  const st = { next: {} };
  let planned = 0;
  const MAX_VOICES = 30;

  /* ----- sortie : bus, réverbération, filtre de pause, compresseur, limiteur */
  const mk = (v) => { const g = c.createGain(); g.gain.value = v; return g; };
  const master = mk(muted ? 0 : curve(vols.master));
  const muffle = c.createBiquadFilter(); muffle.type = 'lowpass'; muffle.frequency.value = 20000; muffle.Q.value = 0.5;
  const comp = c.createDynamicsCompressor(); comp.threshold.value = -16; comp.knee.value = 14; comp.ratio.value = 3; comp.attack.value = 0.01; comp.release.value = 0.25;
  const limit = c.createDynamicsCompressor(); limit.threshold.value = -2; limit.knee.value = 0; limit.ratio.value = 20; limit.attack.value = 0.002; limit.release.value = 0.08;
  master.connect(muffle); muffle.connect(comp); comp.connect(limit); limit.connect(c.destination);
  const bus = { amb: mk(curve(vols.amb)), fx: mk(curve(vols.fx)), music: mk(curve(vols.music)) };
  Object.values(bus).forEach((b) => b.connect(master));

  /**
   * Réponse impulsionnelle d'une salle : bruit stéréo qui s'éteint, de plus en plus sourd avec le temps.
   * @param {number} secs durée
   * @param {number} decay raideur de l'extinction
   * @param {number} dark assombrissement au fil du temps de 0 à 1
   * @returns {AudioBuffer}
   */
  function makeIR(secs, decay, dark) {
    const n = Math.floor(c.sampleRate * secs), b = c.createBuffer(2, n, c.sampleRate), fade = Math.floor(c.sampleRate * 0.012);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch); let lp = 0;
      for (let i = 0; i < n; i++) {
        const t = i / n, w = rng() * 2 - 1, k = clamp(0.85 - dark * t * 0.8, 0.05, 0.85);
        lp += (w - lp) * k; d[i] = lp * Math.pow(1 - t, decay) * (i < fade ? i / fade : 1);
      }
    }
    return b;
  }
  const revIn = mk(1);
  const rev = {};
  for (const [k, secs, decay, dark, g] of /** @type {[string,number,number,number,number][]} */ ([['reef', 1.1, 3.2, 0.6, 0.55], ['cave', 3.4, 2.6, 0.9, 0.8]])) {
    const cv = c.createConvolver(); cv.buffer = makeIR(secs, decay, dark); const gn = mk(0); revIn.connect(cv); cv.connect(gn); gn.connect(master); rev[k] = { gn, level: g };
  }

  /* ----- bruits de base, créés une fois */
  const noiseBuf = {};
  /**
   * Tampon de bruit blanc ou brun, créé une fois par contexte.
   * @param {boolean} brown vrai pour un bruit brun (graves)
   * @returns {AudioBuffer}
   */
  function noise(brown) {
    const key = brown ? 'brown' : 'white';
    if (noiseBuf[key]) return noiseBuf[key];
    const secs = brown ? 6 : 2, n = Math.floor(c.sampleRate * secs), b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
    let last = 0;
    for (let i = 0; i < n; i++) { const w = rng() * 2 - 1; if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w; }
    return noiseBuf[key] = b;
  }

  /**
   * Enveloppe exponentielle : montée courte puis chute.
   * @param {AudioParam} p paramètre de gain
   * @param {number} t début
   * @param {number} a durée de la montée
   * @param {number} peak niveau maximal
   * @param {number} d durée de la chute
   */
  const env = (p, t, a, peak, d) => { p.setValueAtTime(0.0001, t); p.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + a); p.exponentialRampToValueAtTime(0.0001, t + a + d); };
  /**
   * Marque une source comme voix active, pour limiter leur nombre.
   * @param {AudioScheduledSourceNode} s source
   */
  const track = (s) => { voices++; s.onended = () => { voices--; }; };

  /**
   * Entrée d'une chaîne de sortie : filtre passe bas, balance gauche droite, bus, envoi vers la réverbération.
   * @param {'amb'|'fx'|'music'} b bus
   * @param {{pan?:number,gain?:number,cut?:number,wet?:number}} p réglages
   * @returns {GainNode} noeud où brancher les sources
   */
  function chain(b, p = {}) {
    const g = mk(p.gain == null ? 1 : p.gain); let tail = /** @type {AudioNode} */ (g);
    if (p.cut && p.cut < 19000) { const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = p.cut; lp.Q.value = 0.5; tail.connect(lp); tail = lp; }
    if (p.pan && c.createStereoPanner) { const sp = c.createStereoPanner(); sp.pan.value = clamp(p.pan, -1, 1); tail.connect(sp); tail = sp; }
    tail.connect(bus[b]);
    if (p.wet > 0) { const s = mk(p.wet); tail.connect(s); s.connect(revIn); }
    return g;
  }

  /**
   * Note : oscillateur à enveloppe, dont la fréquence glisse de f0 à f1.
   * @param {AudioNode} dest sortie
   * @param {OscillatorType} type forme d'onde
   * @param {number} f0 fréquence de départ
   * @param {number} f1 fréquence d'arrivée
   * @param {number} t début
   * @param {number} a montée
   * @param {number} d chute
   * @param {number} peak niveau maximal
   * @returns {OscillatorNode}
   */
  function note(dest, type, f0, f1, t, a, d, peak) {
    const os = c.createOscillator(), g = c.createGain(); os.type = type; os.frequency.setValueAtTime(f0, t); if (f1 !== f0) os.frequency.exponentialRampToValueAtTime(f1, t + a + d);
    env(g.gain, t, a, peak, d); os.connect(g); g.connect(dest); os.start(t); os.stop(t + a + d + 0.05); track(os); return os;
  }
  /**
   * Souffle : bruit filtré à enveloppe, dont la fréquence de filtre peut glisser.
   * @param {AudioNode} dest sortie
   * @param {number} t début
   * @param {number} a montée
   * @param {number} d chute
   * @param {number} peak niveau maximal
   * @param {number} f0 fréquence du filtre au départ
   * @param {number} f1 fréquence du filtre à la fin
   * @param {number} q résonance
   * @param {BiquadFilterType} [type] sorte de filtre
   */
  function puff(dest, t, a, d, peak, f0, f1, q, type = 'bandpass') {
    const s = c.createBufferSource(), bp = c.createBiquadFilter(), g = c.createGain(); s.buffer = noise(false); s.loop = true;
    bp.type = type; bp.Q.value = q; bp.frequency.setValueAtTime(f0, t); if (f1 !== f0) bp.frequency.exponentialRampToValueAtTime(f1, t + a + d);
    env(g.gain, t, a, peak, d); s.connect(bp); bp.connect(g); g.connect(dest); s.start(t, rng() * 1.5); s.stop(t + a + d + 0.05); track(s);
  }
  /**
   * Fait glisser une oscillation par segments linéaires de fréquence.
   * @param {OscillatorNode} os oscillateur
   * @param {number} t début
   * @param {number[][]} pts paires [délai, fréquence]
   * @param {number} k facteur de fréquence
   */
  const glide = (os, t, pts, k = 1) => { os.frequency.setValueAtTime(pts[0][1] * k, t + pts[0][0]); for (let i = 1; i < pts.length; i++) os.frequency.linearRampToValueAtTime(pts[i][1] * k, t + pts[i][0]); };

  /* ----- sons ponctuels : nom -> bus, réverbération de base, recette (sortie, instant, paramètres) */
  const SND = {
    click: ['fx', 0, (d, t) => note(d, 'sine', 1100, 900, t, 0.004, 0.04, 0.07)],
    zone: ['fx', 0.05, (d, t) => note(d, 'sine', 520, 720, t, 0.008, 0.09, 0.09)],
    denied: ['fx', 0, (d, t) => note(d, 'triangle', 190, 150, t, 0.008, 0.12, 0.12)],
    // « beurk » : un grognement de dégoût qui chute en tremblant, plus un glouglou de bave
    beurk: ['fx', 0.25, (d, t) => {
      const m = c.createOscillator(), mg = c.createGain(), os = note(d, 'sawtooth', 210, 80, t, 0.02, 0.5, 0.16);
      m.frequency.value = 23; mg.gain.value = 18; m.connect(mg); mg.connect(os.frequency); m.start(t); m.stop(t + 0.6);
      note(d, 'square', 140, 70, t + 0.05, 0.02, 0.4, 0.05); puff(d, t, 0.03, 0.45, 0.22, 900, 260, 1.2, 'lowpass');
      for (let i = 0; i < 3; i++) note(d, 'sine', 320 + i * 60, 140 + i * 30, t + 0.32 + i * 0.07, 0.005, 0.07, 0.09);
    }],
    order: ['fx', 0.06, (d, t) => { note(d, 'sine', 660, 990, t, 0.005, 0.07, 0.06); note(d, 'sine', 1320, 1320, t + 0.03, 0.004, 0.05, 0.03); }],
    select: ['fx', 0.05, (d, t) => { note(d, 'sine', 880, 880, t, 0.004, 0.05, 0.05); note(d, 'sine', 1320, 1320, t + 0.04, 0.004, 0.06, 0.03); }],
    alert: ['fx', 0.12, (d, t) => { note(d, 'triangle', 880, 880, t, 0.01, 0.13, 0.2); note(d, 'triangle', 660, 660, t + 0.14, 0.01, 0.18, 0.2); note(d, 'sine', 70, 45, t, 0.01, 0.25, 0.25); }],
    climb: ['fx', 0.2, (d, t) => puff(d, t, 0.12, 0.28, 0.5, 300, 1500, 2.2)],
    dive: ['fx', 0.2, (d, t) => puff(d, t, 0.13, 0.32, 0.5, 1500, 260, 2.2)],
    // compétences des héros (v2, lot 7) : sons synthétisés, jamais entendus
    eclair: ['fx', 0.1, (d, t) => { puff(d, t, 0.025, 0.24, 0.4, 420, 2300, 2.0); note(d, 'sine', 260, 980, t, 0.004, 0.2, 0.08); }],
    fracas: ['fx', 0.12, (d, t) => { [0, 0.12].forEach((o) => { note(d, 'triangle', 150, 48, t + o, 0.002, 0.13, 0.23); puff(d, t + o, 0.002, 0.16, 0.45, 1600, 450, 1.2); }); }],
    encre: ['fx', 0.2, (d, t) => { puff(d, t, 0.12, 0.7, 0.3, 460, 100, 1.0, 'lowpass'); note(d, 'sine', 150, 70, t, 0.02, 0.4, 0.1); }],
    mirage: ['fx', 0.3, (d, t) => { [440, 660, 880].forEach((f, i) => note(d, 'sine', f, f * 1.015, t + i * 0.09, 0.035, 0.38, 0.05)); }],
    mechanism: ['fx', 0.18, (d, t) => { puff(d, t, 0.005, 0.12, 0.22, 1100, 420, 2); note(d, 'triangle', 240, 110, t + 0.06, 0.008, 0.2, 0.09); }],
    herse: ['fx', 0.25, (d, t) => { puff(d, t, 0.08, 0.75, 0.25, 480, 160, 1.4); note(d, 'triangle', 95, 55, t, 0.06, 0.65, 0.12); }],
    win: ['fx', 0.35, (d, t) => { [523, 659, 784, 1047].forEach((f, i) => note(d, 'sine', f, f, t + i * 0.13, 0.01, 0.22, 0.12)); }],
    'notice-baudroie': ['fx', 0.2, (d, t) => {
      const m = c.createOscillator(), mg = c.createGain(), os = note(d, 'sine', 150, 85, t, 0.02, 0.38, 0.25);
      m.frequency.value = 18; mg.gain.value = 25; m.connect(mg); mg.connect(os.frequency); m.start(t); m.stop(t + 0.45); puff(d, t, 0.02, 0.3, 0.12, 600, 300, 0.7, 'lowpass');
    }],
    'notice-requin': ['fx', 0.25, (d, t) => { puff(d, t, 0.15, 0.4, 0.3, 250, 1400, 2); note(d, 'triangle', 220, 330, t, 0.1, 0.35, 0.1); }],
    'notice-homard': ['fx', 0.15, (d, t) => { for (let i = 0; i < 3; i++) puff(d, t + i * 0.07, 0.001, 0.025, 0.4, 2600 + i * 300, 2600 + i * 300, 4); }],
    'notice-globe': ['fx', 0.15, (d, t) => { note(d, 'sine', 900, 1800, t, 0.01, 0.1, 0.15); note(d, 'sine', 1700, 1000, t + 0.11, 0.01, 0.1, 0.12); }],
    'notice-baleine': ['fx', 0.6, (d, t) => { [1, 2, 3].forEach((h, i) => { const os = note(d, i ? 'sine' : 'triangle', 70 * h, 70 * h, t, 0.35, 1.5, [0.35, 0.12, 0.05][i]); glide(os, t, [[0, 70], [0.7, 120], [1.9, 55]], h); }); }],
    sonar: ['fx', 0.5, (d, t) => { note(d, 'sine', 1850, 1850, t, 0.004, 1.1, 0.12); note(d, 'sine', 2780, 2780, t, 0.004, 0.6, 0.05); }],
    devour: ['fx', 0.2, (d, t) => {
      note(d, 'sine', 120, 40, t, 0.01, 0.22, 0.5);
      [0.08, 0.17, 0.27].forEach((dt) => puff(d, t + dt, 0.004, 0.09, 0.35, 900, 900, 1.2));
      note(d, 'sine', 260, 110, t + 0.42, 0.02, 0.18, 0.2);
    }],
    bubble: ['amb', 0.1, (d, t) => { const f = 420 + rng() * 700; note(d, 'sine', f, f * 1.7, t, 0.01, 0.1, 0.05); }],
    drip: ['amb', 0.85, (d, t, p) => { const f = 1400 + rng() * 1200; note(d, 'sine', f, f * 0.45, t, 0.003, 0.12, 0.09); note(d, 'sine', f * 0.8, f * 0.4, t + 0.21, 0.003, 0.1, 0.03); }],
    crackle: ['amb', 0.1, (d, t) => { const n = 3 + Math.floor(rng() * 6); for (let i = 0; i < n; i++) puff(d, t + rng() * 0.25, 0.0008, 0.004, 0.06 + rng() * 0.05, 3500 + rng() * 2500, 3500 + rng() * 2500, 3); }],
    whale: ['amb', 0.7, (d, t) => {
      const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = 5.5; lg.gain.value = 3; lfo.connect(lg); lfo.start(t); lfo.stop(t + 5);
      [1, 2, 3].forEach((h, i) => { const os = note(d, 'sine', 90 * h, 90 * h, t, 1.2, 3.6, [0.08, 0.03, 0.01][i]); glide(os, t, [[0, 90], [1.6, 150], [4.4, 70]], h); if (!i) lg.connect(os.frequency); });
    }],
    groan: ['amb', 0.7, (d, t) => { puff(d, t, 1.1, 1.8, 0.35, 120, 90, 6); note(d, 'sine', 55, 47, t, 1.0, 1.6, 0.12); }],
    pluck: ['music', 0.7, (d, t, p) => { const f = p.f || 587; note(d, 'sine', f, f, t, 0.005, 1.4, 0.06); note(d, 'sine', f * 2, f * 2, t, 0.003, 0.5, 0.012); }],
    beat: ['music', 0.05, (d, t, p) => { const k = p.f || 0.5; note(d, 'sine', 62, 38, t, 0.006, 0.18, 0.3 * k); note(d, 'sine', 58, 36, t + 0.17, 0.006, 0.16, 0.2 * k); }],
  };

  /**
   * Joue un son à un instant, avec ses réglages de chaîne (balance, gain, filtre, réverbération) et ses paramètres propres.
   * @param {string} name nom du son (SND)
   * @param {number} t instant de l'horloge audio
   * @param {{pan?:number,gain?:number,cut?:number,wet?:number,f?:number}} [p] réglages
   * @returns {boolean} faux si le son n'existe pas ou si trop de voix jouent
   */
  function fire(name, t, p = {}) {
    const s = SND[name]; if (!s) return false;
    if (voices >= MAX_VOICES && s[0] !== 'fx') return false;
    const d = chain(/** @type {any} */ (s[0]), { ...p, wet: p.wet == null ? s[1] : p.wet });
    s[2](d, Math.max(t, c.currentTime), p); return true;
  }

  /* ----- couches continues */
  const B = {};
  /**
   * Boucle de bruit démarrée à un endroit aléatoire du tampon.
   * @param {boolean} brown vrai pour un bruit brun
   * @returns {AudioBufferSourceNode}
   */
  const loop = (brown) => { const s = c.createBufferSource(); s.buffer = noise(brown); s.loop = true; s.start(0, rng() * s.buffer.duration); return s; };
  /**
   * Oscillateur lent qui module un paramètre.
   * @param {number} f fréquence de l'oscillation
   * @param {number} depth amplitude
   * @param {AudioParam} target paramètre modulé
   */
  const lfo = (f, depth, target) => { const os = c.createOscillator(), g = mk(depth); os.frequency.value = f; os.connect(g); g.connect(target); os.start(0); };
  /**
   * Branche une chaîne : source, filtres, gain, bus.
   * @param {AudioNode} src source
   * @param {AudioNode[]} nodes noeuds à traverser
   * @param {GainNode} g gain final
   * @param {'amb'|'fx'|'music'} b bus
   */
  const wire = (src, nodes, g, b) => { let t = src; nodes.forEach((n) => { t.connect(n); t = n; }); t.connect(g); g.connect(bus[b]); };
  /**
   * Filtre à créer pour une couche.
   * @param {BiquadFilterType} type sorte
   * @param {number} f fréquence
   * @param {number} [q] résonance
   * @returns {BiquadFilterNode}
   */
  const filt = (type, f, q = 0.7) => { const n = c.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; return n; };

  B.waterLp = filt('lowpass', 340, 0.6); B.water = mk(0); wire(loop(true), [B.waterLp], B.water, 'amb'); lfo(0.07, 60, B.waterLp.frequency);
  B.surface = mk(0); wire(loop(false), [filt('bandpass', 1900, 0.8)], B.surface, 'amb');
  B.shimmer = mk(0); wire(loop(false), [filt('highpass', 5200), filt('lowpass', 9000)], B.shimmer, 'amb'); lfo(0.13, 0.006, B.shimmer.gain);
  B.rumble = mk(0); wire(loop(true), [filt('lowpass', 85)], B.rumble, 'amb');
  B.drone = mk(0); B.drone.connect(bus.amb);
  /** @type {[number,number,string][]} */ ([[41.2, 0.07, 'sine'], [61.8, 0.035, 'sine'], [82.4, 0.02, 'triangle']]).forEach(([f, g, type], i) => {
    const os = c.createOscillator(), og = mk(g); os.type = /** @type {OscillatorType} */ (type); os.frequency.value = f; os.connect(og); lfo(0.04 + i * 0.013, 6, os.detune); og.connect(B.drone); os.start(0);
  });
  B.swimBp = filt('bandpass', 700, 0.7); B.swim = mk(0); wire(loop(false), [B.swimBp], B.swim, 'fx');
  // nappés : un par carte, quatre voix qui dérivent doucement, plus une voix dissonante qui n'apparaît qu'avec la tension
  const PADS = { reef: { notes: [146.8, 220, 329.6, 440], diss: 311.1 }, cave: { notes: [73.4, 110, 130.8, 174.6], diss: 103.8 } };
  for (const [k, def] of Object.entries(PADS)) {
    const lp = filt('lowpass', 800, 0.5), g = mk(0), dg = mk(0), send = mk(0.5);
    def.notes.forEach((f, i) => { const os = c.createOscillator(), og = mk(0.03); os.type = i % 2 ? 'triangle' : 'sine'; os.frequency.value = f; lfo(0.05 + i * 0.017, 5, os.detune); os.connect(og); og.connect(lp); os.start(0); });
    const di = c.createOscillator(); di.type = 'sine'; di.frequency.value = def.diss; lfo(0.09, 8, di.detune); di.connect(dg); dg.connect(lp); di.start(0);
    lp.connect(g); g.connect(bus.music); g.connect(send); send.connect(revIn);
    B['pad_' + k] = g; B['padLp_' + k] = lp; B['diss_' + k] = dg;
  }

  /**
   * Fixe les niveaux des couches continues d'après l'état courant, en fondu (ou d'un coup si instant est vrai).
   * @param {boolean} [instant] vrai pour appliquer sans transition
   */
  function applyBeds(instant) {
    const T = bedTargets(scene, alt, tension, motion, music), now = c.currentTime;
    if (o.bedsOff) Object.keys(T).forEach((k) => { if (!k.startsWith('reverb')) T[k] = 0; });
    /**
     * Fixe un paramètre à une valeur, en fondu.
     * @param {AudioParam} p paramètre
     * @param {number} v valeur visée
     * @param {number} tau constante de temps
     */
    const set = (p, v, tau) => { if (instant) p.setValueAtTime(v, now); else p.setTargetAtTime(v, now, tau); };
    set(B.water.gain, T.waterGain, 2); set(B.waterLp.frequency, T.waterCut, 1.5); set(B.surface.gain, T.surfaceGain, 2);
    set(B.shimmer.gain, T.shimmerGain, 3); set(B.rumble.gain, T.rumbleGain, 3); set(B.drone.gain, T.droneGain, 3);
    set(B.swim.gain, T.swimGain, 0.25); set(B.swimBp.frequency, T.swimCut, 0.25);
    set(B.pad_reef.gain, T.padReef * 0.5, 3); set(B.pad_cave.gain, T.padCave * 0.5, 3);
    set(B.padLp_reef.frequency, T.padCut, 1.5); set(B.padLp_cave.frequency, T.padCut, 1.5);
    set(B.diss_reef.gain, T.dissGain * 0.03, 1); set(B.diss_cave.gain, T.dissGain * 0.03, 1);
    set(rev.reef.gn.gain, T.reverbReef * rev.reef.level, 2); set(rev.cave.gn.gain, T.reverbCave * rev.cave.level, 2);
  }
  applyBeds(true);

  return {
    c,
    fire,
    /** Change de carte : les couches et la réverbération se fondent vers la nouvelle ambiance. */
    setScene(s, instant) { scene = SCENES.includes(s) ? s : 'reef'; st.next = {}; applyBeds(instant); },
    /** Règle les volumes (master, amb, fx, music) de 0 à 1. */
    setVolumes(v) {
      Object.assign(vols, v); const now = c.currentTime;
      master.gain.setTargetAtTime(muted ? 0 : curve(vols.master), now, 0.03);
      ['amb', 'fx', 'music'].forEach((k) => bus[k].gain.setTargetAtTime(curve(vols[k]), now, 0.05));
    },
    setMuted(m) { muted = !!m; master.gain.setTargetAtTime(muted ? 0 : curve(vols.master), c.currentTime, 0.03); },
    /** Étouffe tout le son (pause du jeu) ou le rend. */
    setPaused(p) { muffle.frequency.setTargetAtTime(p ? 650 : 20000, c.currentTime, 0.08); },
    /** Met à jour l'altitude, la tension, le mouvement et la musique. */
    setState(s) { if (s.alt != null) alt = s.alt; if (s.tension != null) tension = s.tension; if (s.motion != null) motion = s.motion; if (s.music != null) music = !!s.music; applyBeds(!!s.instant); },
    /** Planifie les évènements d'ambiance de la prochaine seconde et demie ; à appeler toutes les 250 ms environ. */
    tick() {
      const now = c.currentTime, from = Math.max(planned, now), to = now + 1.5; if (to <= from) return;
      this.plan(from, to); planned = to;
    },
    /** Planifie et joue les évènements d'ambiance d'une fenêtre de temps. */
    plan(t0, t1) {
      ambientPlan(scene, t0, t1, st, rng, { tension, music }).forEach((e) => {
        const cave = scene === 'cave', far = e.name === 'whale' || e.name === 'groan';
        fire(e.name, e.t, { pan: e.pan, f: e.f, wet: e.name === 'drip' ? (cave ? 0.85 : 0.5) : undefined, cut: far ? 2200 : undefined });
      });
    },
    voices: () => voices,
    sceneOf: () => scene,
  };
}

/**
 * Statistiques d'un signal rendu : crête, niveau efficace, échantillons saturés, décalage continu, plus faible et plus fort niveau par fenêtre d'un quart de seconde, niveau de la queue.
 * @param {Float32Array[]} chans canaux
 * @param {number} sr fréquence d'échantillonnage
 * @returns {{peak:number,rms:number,clipped:number,dc:number,minWin:number,maxWin:number,tail:number}}
 */
export function signalStats(chans, sr) {
  let peak = 0, sum = 0, n = 0, clipped = 0, dc = 0; const win = Math.floor(sr / 4), wins = [];
  const len = chans[0].length;
  for (let w = 0; w < len; w += win) {
    let s = 0, k = 0;
    for (const ch of chans) for (let i = w; i < Math.min(len, w + win); i++) { const v = ch[i]; s += v * v; k++; }
    wins.push(Math.sqrt(s / Math.max(k, 1)));
  }
  for (const ch of chans) for (let i = 0; i < len; i++) { const v = ch[i], a = Math.abs(v); if (a > peak) peak = a; if (a >= 0.999) clipped++; sum += v * v; dc += v; n++; }
  const full = wins.filter((_, i) => i < wins.length - (len % win ? 1 : 0));
  return { peak, rms: Math.sqrt(sum / Math.max(n, 1)), clipped, dc: dc / Math.max(n, 1), minWin: Math.min(...full), maxWin: Math.max(...full), tail: wins[wins.length - 1] };
}

/**
 * Moteur de son du jeu : le contexte audio ne démarre qu'au premier geste du joueur (unlock), tout reste muet si Web Audio est absent.
 * @param {{volume?:number,muted?:boolean,vAmb?:number,vFx?:number,vMusic?:number}} [o] volume général et volumes par famille de 0 à 1, état muet de départ
 * @returns {any} commandes : unlock, play, emit, setScene, setListener, update, setMusic, setPaused, setVolume, setBus, setMuted, toggleMute, names, render, volume, muted, state
 */
export function createAudio({ volume = 0.6, muted = false, vAmb = 0.8, vFx = 0.9, vMusic = 0.6 } = {}) {
  /** @type {AudioContext|null} */ let ctx = null; let eng = null, timer = null, mute = muted, scene = 'reef', paused = false, musicOn = false;
  const vols = { master: volume, amb: vAmb, fx: vFx, music: vMusic };
  const L = { x: 0, z: 0, yaw: 0 }, S = { alt: 0, tension: 0, motion: 0 };
  let lastUpd = 0;

  /**
   * Crée le contexte audio à la demande, une seule fois, avec le moteur et la boucle de planification.
   * @returns {boolean} faux si le navigateur n'a pas Web Audio
   */
  function ensure() {
    if (ctx) return true;
    const AC = window.AudioContext || /** @type {any} */ (window).webkitAudioContext;
    if (!AC) return false;
    try {
      ctx = new AC({ latencyHint: 'interactive' });
      eng = createEngine(ctx, { vols, muted: mute, scene });
      eng.setState({ ...S, music: musicOn, instant: true }); eng.setPaused(paused);
      timer = setInterval(() => { if (ctx && ctx.state === 'running') eng.tick(); }, 250);
      document.addEventListener('visibilitychange', () => { if (!ctx) return; if (document.hidden) ctx.suspend().catch(() => {}); else if (userGesture) ctx.resume().catch(() => {}); });
    } catch (e) { ctx = null; eng = null; return false; }
    return true;
  }
  let userGesture = false;
  const api = {
    /** Démarre ou reprend le contexte audio ; à appeler depuis un geste du joueur. */
    unlock() { userGesture = true; if (!ensure()) return; if (ctx.state === 'suspended') ctx.resume().catch(() => {}); },
    /**
     * Joue un son non placé dans l'espace (interface, effets).
     * @param {string} name nom du son
     * @param {any} [p] réglages : pan, gain, cut, wet, f
     */
    play(name, p) { try { if (eng && ctx.state === 'running') eng.fire(name, ctx.currentTime, p || {}); } catch (e) { /* le son ne doit jamais casser le jeu */ } },
    /**
     * Joue un son du monde à une position : balance, volume et filtre selon la distance, plus étouffé si de la roche coupe la ligne droite.
     * @param {string} name nom du son
     * @param {number} x position au sol
     * @param {number} z position au sol
     * @param {{occ?:boolean,f?:number}} [o] occ vrai si la roche coupe la vue
     */
    emit(name, x, z, o = {}) {
      try { if (eng && ctx.state === 'running') eng.fire(name, ctx.currentTime, { ...placed(spatial(L, { x, z }, { occ: o.occ, wet: scene === 'cave' ? 0.3 : 0.12 })), f: o.f }); } catch (e) { /* idem */ }
    },
    /** Change l'ambiance : 'reef' ou 'cave'. */
    setScene(s) { scene = SCENES.includes(s) ? s : 'reef'; if (eng) eng.setScene(scene); },
    /** Position et rotation de l'écouteur (centre de la caméra). */
    setListener(x, z, yaw) { L.x = x; L.z = z; L.yaw = yaw; },
    /**
     * Met à jour altitude (0 à 4), tension (0 à 1) et mouvement (0 à 1) ; au plus dix fois par seconde.
     * @param {{alt?:number,tension?:number,motion?:number}} s état
     * @param {number} [now] horloge en secondes pour limiter la cadence
     */
    update(s, now = performance.now() / 1000) { Object.assign(S, s); if (now - lastUpd < 0.1) return; lastUpd = now; if (eng) eng.setState(S); },
    /** Active ou coupe la musique de fond. */
    setMusic(on) { musicOn = !!on; if (eng) eng.setState({ music: musicOn }); },
    /** Étouffe le son pendant la pause. */
    setPaused(p) { paused = !!p; if (eng) eng.setPaused(paused); },
    setVolume(v) { vols.master = clamp(v, 0, 1); if (eng) eng.setVolumes({ master: vols.master }); },
    /** Volume d'une famille : 'amb' (ambiance), 'fx' (effets) ou 'music' (musique), de 0 à 1. */
    setBus(k, v) { if (!(k in vols) || k === 'master') return; vols[k] = clamp(v, 0, 1); if (eng) eng.setVolumes({ [k]: vols[k] }); },
    setMuted(m) { mute = !!m; if (eng) eng.setMuted(mute); },
    toggleMute() { api.setMuted(!mute); return mute; },
    /** Noms des sons par famille, pour le banc d'essai. */
    names() { return SOUND_NAMES; },
    /**
     * Rend un son ou une ambiance hors ligne et mesure le résultat : sans haut parleur, pour vérifier silence et saturation.
     * @param {{sound?:string,solo?:boolean,scene?:string,seconds?:number,tension?:number,alt?:number,music?:boolean,x?:number,z?:number,occ?:boolean,seed?:number}} [spec] sound : nom d'un son joué à 0,05 s, solo : sans les couches continues, scene : ambiance, seconds : durée, x et z : position d'une source placée
     * @returns {Promise<{peak:number,rms:number,clipped:number,dc:number,minWin:number,maxWin:number,tail:number,seconds:number,l:number,r:number}>} l et r : niveau efficace de la voie gauche et de la voie droite
     */
    async render(spec = {}) {
      const OAC = window.OfflineAudioContext || /** @type {any} */ (window).webkitOfflineAudioContext, secs = spec.seconds || 3, sr = 44100;
      if (!OAC) throw new Error('OfflineAudioContext absent');
      const oc = new OAC(2, Math.ceil(sr * secs), sr), rng = makeRng(spec.seed == null ? 7 : spec.seed);
      const e = createEngine(oc, { rng, vols: { ...vols, master: 0.6 }, scene: spec.scene || 'reef', offline: true, bedsOff: !!spec.solo });
      e.setScene(spec.scene || 'reef', true); e.setState({ alt: spec.alt || 0, tension: spec.tension || 0, motion: 0, music: spec.music !== false, instant: true });
      if (!spec.solo && (!spec.sound || spec.scene)) e.plan(0, secs);
      if (spec.sound) {
        const p = spec.x != null ? placed(spatial({ x: 0, z: 0, yaw: 0 }, { x: spec.x, z: spec.z || 0 }, { occ: spec.occ, wet: spec.scene === 'cave' ? 0.3 : 0.12 })) : {};
        e.fire(spec.sound, 0.05, p);
      }
      const buf = await oc.startRendering();
      const ch = [buf.getChannelData(0), buf.getChannelData(1)], lv = ch.map((d) => Math.sqrt(d.reduce((s, v) => s + v * v, 0) / d.length));
      return { ...signalStats(ch, sr), seconds: secs, l: lv[0], r: lv[1] };
    },
    get volume() { return vols.master; },
    get muted() { return mute; },
    get state() { return ctx ? ctx.state : 'absent'; },
    get scene() { return scene; },
  };
  return api;
}
