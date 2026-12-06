/**
 * @file Son procédural : ambiance sous-marine et petits effets, entièrement synthétisés avec Web Audio.
 *
 * Rôle : donner une ambiance sonore sans charger le moindre fichier audio (bruit brun filtré, bulles, alerte, montée, descente, clic, zone, refus, victoire).
 * Utilisé par : main.js (création du moteur, déclenchement des effets), ui.js et debug.js via main.js (volume, sourdine).
 * Comment : createAudio renvoie des commandes ; le contexte audio ne démarre qu'au premier geste de l'utilisateur (unlock),
 * comme l'exigent les navigateurs. Tout reste muet si Web Audio est absent.
 * Manipule : un AudioContext, des noeuds de gain et de filtre, des tampons de bruit générés à la volée.
 */

/**
 * Crée le moteur de son : synthèse Web Audio sans fichier, ambiance de fond et petits effets. Le contexte audio ne démarre qu'au premier geste de l'utilisateur (unlock).
 * @param {{volume?:number,muted?:boolean}} [o] volume de 0 à 1 et état muet de départ
 * @returns {{unlock:()=>void,play:(name:string)=>void,setVolume:(v:number)=>void,setMuted:(m:boolean)=>void,toggleMute:()=>boolean,volume:number,muted:boolean,state:string}} commandes du son
 */
export function createAudio({ volume = 0.6, muted = false } = {}) {
  let ctx = null, master = null, bubbleTimer = null, vol = volume, mute = muted, ambOn = true;

  /** Courbe perceptive : élève le volume au carré pour qu'un curseur linéaire sonne régulier. */
  const curve = (v) => v * v; // courbe perceptive

  /**
   * Fabrique un tampon de bruit blanc ou brun, utilisé pour l'ambiance et les balayages.
   * @param {AudioContext} c contexte audio
   * @param {number} seconds durée
   * @param {boolean} brown vrai pour un bruit brun (graves)
   * @returns {AudioBuffer}
   */
  function noiseBuffer(c, seconds, brown) {
    const n = Math.floor(c.sampleRate * seconds), b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
    let last = 0;
    for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w; }
    return b;
  }

  /**
   * Lance l'ambiance de fond : bruit brun filtré dont la coupure ondule lentement, et les bulles.
   * @param {AudioContext} c contexte audio
   */
  function startAmbience(c) {
    const src = c.createBufferSource(); src.buffer = noiseBuffer(c, 4, true); src.loop = true;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 360; lp.Q.value = 0.6;
    const g = c.createGain(); g.gain.value = 0.32;
    const lfo = c.createOscillator(); lfo.frequency.value = 0.07; const lg = c.createGain(); lg.gain.value = 110;
    lfo.connect(lg); lg.connect(lp.frequency); lfo.start();
    src.connect(lp); lp.connect(g); g.connect(master); src.start();
    scheduleBubble();
  }

  /**
   * Programme la prochaine petite bulle sonore à un délai aléatoire, puis se reprogramme.
   */
  function scheduleBubble() {
    clearTimeout(bubbleTimer);
    bubbleTimer = setTimeout(() => {
      if (ctx && ctx.state === 'running' && ambOn && !mute) {
        const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain(), f = 420 + Math.random() * 700;
        o.type = 'sine'; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 1.7, t + 0.07);
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.05, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
        o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.13);
      }
      scheduleBubble();
    }, 1400 + Math.random() * 3600);
  }

  /**
   * Crée le contexte audio à la demande, une seule fois.
   * @returns {AudioContext|null} null si le navigateur n'a pas Web Audio
   */
  function ensure() {
    if (ctx) return ctx;
    const AC = window.AudioContext || /** @type {any} */ (window).webkitAudioContext;
    if (!AC) return null;
    try {
      ctx = new AC(); master = ctx.createGain(); master.gain.value = mute ? 0 : curve(vol); master.connect(ctx.destination);
      startAmbience(ctx);
    } catch (e) { ctx = null; }
    return ctx;
  }

  /**
   * Joue une note simple dont la fréquence glisse de f0 à f1.
   * @param {OscillatorType} type forme d'onde
   * @param {number} f0 fréquence de départ en hertz
   * @param {number} f1 fréquence d'arrivée
   * @param {number} dur durée en secondes
   * @param {number} peak volume maximal
   * @param {number} [delay] retard en secondes
   */
  function tone(type, f0, f1, dur, peak, delay = 0) {
    const c = ensure(); if (!c || c.state !== 'running') return;
    const t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.03);
  }

  /**
   * Joue un balayage de bruit filtré, pour la montée et la descente.
   * @param {number} f0 fréquence de départ
   * @param {number} f1 fréquence d'arrivée
   * @param {number} dur durée en secondes
   * @param {number} peak volume maximal
   */
  function sweep(f0, f1, dur, peak) {
    const c = ensure(); if (!c || c.state !== 'running') return;
    const t = c.currentTime, s = c.createBufferSource(); s.buffer = noiseBuffer(c, dur + 0.1, false);
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 2.2; bp.frequency.setValueAtTime(f0, t); bp.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + dur * 0.3); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(bp); bp.connect(g); g.connect(master); s.start(t); s.stop(t + dur + 0.05);
  }

  const SOUNDS = {
    alert: () => { tone('triangle', 880, 880, 0.13, 0.2); tone('triangle', 660, 660, 0.18, 0.2, 0.14); },
    climb: () => sweep(300, 1500, 0.4, 0.5),
    dive: () => sweep(1500, 260, 0.45, 0.5),
    click: () => tone('sine', 1100, 900, 0.04, 0.07),
    zone: () => tone('sine', 520, 720, 0.09, 0.09),
    denied: () => tone('triangle', 190, 150, 0.12, 0.12),
    win: () => { [523, 659, 784, 1047].forEach((f, i) => tone('sine', f, f, 0.22, 0.12, i * 0.13)); },
  };

  return {
    unlock() { const c = ensure(); if (c && c.state === 'suspended') c.resume().catch(() => {}); },
    play(name) { try { SOUNDS[name] && SOUNDS[name](); } catch (e) { /* le son ne doit jamais casser le jeu */ } },
    setVolume(v) { vol = Math.max(0, Math.min(1, v)); if (master) master.gain.setTargetAtTime(mute ? 0 : curve(vol), ctx.currentTime, 0.03); },
    setMuted(m) { mute = !!m; if (master) master.gain.setTargetAtTime(mute ? 0 : curve(vol), ctx.currentTime, 0.03); },
    toggleMute() { this.setMuted(!mute); return mute; },
    get volume() { return vol; },
    get muted() { return mute; },
    get state() { return ctx ? ctx.state : 'absent'; },
  };
}
