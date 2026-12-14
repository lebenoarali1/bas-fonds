/**
 * @file Règles pures des interactions de combat des gardes.
 *
 * Ce module décrit les constantes du filet, les règles de poursuite et le cycle de vie
 * d'un projectile. Aucun rendu ni état global : chaque transition se teste isolément.
 */

/** Paramètres du tir de filet. Valeurs initiales de conception, à ajuster après essais en jeu. */
export const SHOT = Object.freeze({ aim: 0.8, speed: 9, hit: 1.2, cool: 4, maxRange: 14 });
/** Durée maximale d'un filet avant libération spontanée. */
export const NET_T = 10;
/** Distance à laquelle un garde en alerte mord un héros encore pris dans un filet. */
export const NET_BITE_RANGE = 3;
/** Réglages initiaux de poursuite, à régler après les premiers essais tactiques. */
export const CHASE = Object.freeze({ speedK: 1, search: 8, leash: 30, arrive: 0.5 });
/** Rayon d'écoute d'un cri lors de la mise en joue. */
export const CALL = Object.freeze({ radius: 25, cool: 6 });
/** Un garde peut-il lancer un cri s'il n'est pas en recharge ni sous le verrou anti-écho ? */
export const canIssueCall = (cooldown, muted) => cooldown <= 0 && muted <= 0;

/**
 * Indique si un garde est un tireur hostile.
 * @param {string} kind espèce
 * @param {{harmless?:boolean,sky?:boolean,hostile?:boolean}} [flags] statut calculé par le moteur
 * @returns {boolean}
 */
export function canShoot(kind, flags = {}) {
  if (flags.harmless || flags.sky || kind === 'baleine' || kind === 'meduse') return false;
  return flags.hostile !== false;
}

/**
 * Durée de mise en joue selon la difficulté.
 * @param {'facile'|'normal'|'difficile'|string} difficulty difficulté
 * @returns {number}
 */
export function aimDuration(difficulty) {
  const factor = difficulty === 'facile' ? 1.3 : difficulty === 'difficile' ? 0.8 : 1;
  return SHOT.aim * factor;
}

/**
 * Un tireur peut-il commencer une mise en joue ?
 * @param {{alerted:boolean,visible:boolean,mode:string,cooldown:number,dist:number,ink:boolean}} v état de tir
 * @returns {boolean}
 */
export function canStartShot(v) {
  return !!v.alerted && !!v.visible && v.mode !== 'off' && !v.ink
    && v.cooldown <= 0 && v.dist > 3 && v.dist <= SHOT.maxRange;
}

/**
 * Crée l'état initial d'une poursuite vers la dernière position vue.
 * @param {{x:number,z:number}} last dernière position
 * @param {number[][]} patrol points de ronde
 * @param {{x:number,z:number}} pos position courante du garde
 * @returns {{phase:string,x:number,z:number,t:number,anchor:number}}
 */
export function startChase(last, patrol, pos) {
  const anchor = nearestPatrol(patrol, pos.x, pos.z);
  const a = patrol[anchor] || pos;
  if (Math.hypot(last.x - a[0], last.z - a[1]) > CHASE.leash) {
    return { phase: 'look', x: pos.x, z: pos.z, t: 0, anchor };
  }
  return { phase: 'go', x: last.x, z: last.z, t: 0, anchor };
}

/** Indice du point de ronde le plus proche. */
export function nearestPatrol(patrol, x, z) {
  let index = 0, best = Infinity;
  for (let i = 0; i < patrol.length; i++) {
    const d = Math.hypot(patrol[i][0] - x, patrol[i][1] - z);
    if (d < best) { best = d; index = i; }
  }
  return index;
}

/**
 * Avance l'état de poursuite : va à la dernière position, cherche 8 s, rentre au point de ronde.
 * La laisse de 30 m est mesurée depuis le point de ronde le plus proche.
 * @param {{phase:string,x:number,z:number,t:number,anchor:number}|null} state état actuel
 * @param {{x:number,z:number}} pos position du garde
 * @param {number[][]} patrol points de ronde
 * @param {number} dt pas de simulation
 * @returns {{state:any,target:{x:number,z:number}|null,done:boolean}}
 */
export function chaseStep(state, pos, patrol, dt) {
  if (!state || !patrol.length) return { state: null, target: null, done: true };
  const ai = Math.max(0, Math.min(patrol.length - 1, state.anchor || 0));
  const anchor = { x: patrol[ai][0], z: patrol[ai][1] };
  const leashDist = Math.hypot(pos.x - anchor.x, pos.z - anchor.z);
  if (state.phase === 'go') {
    const targetLeash = Math.hypot(state.x - anchor.x, state.z - anchor.z);
    if (leashDist >= CHASE.leash || targetLeash > CHASE.leash) {
      const next = { ...state, phase: 'look', x: pos.x, z: pos.z, t: 0 };
      return { state: next, target: null, done: false };
    }
    const d = Math.hypot(state.x - pos.x, state.z - pos.z);
    if (d <= CHASE.arrive) {
      const next = { ...state, phase: 'look', t: 0 };
      return { state: next, target: null, done: false };
    }
    return { state, target: { x: state.x, z: state.z }, done: false };
  }
  if (state.phase === 'look') {
    const t = state.t + dt;
    if (t >= CHASE.search) {
      const anchorIndex = nearestPatrol(patrol, pos.x, pos.z);
      const p = patrol[anchorIndex];
      return { state: { phase: 'return', x: p[0], z: p[1], t: 0, anchor: anchorIndex }, target: { x: p[0], z: p[1] }, done: false };
    }
    return { state: { ...state, t }, target: null, done: false };
  }
  if (state.phase === 'return') {
    const d = Math.hypot(state.x - pos.x, state.z - pos.z);
    if (d <= CHASE.arrive) return { state: null, target: null, done: true };
    return { state, target: { x: state.x, z: state.z }, done: false };
  }
  return { state: null, target: null, done: true };
}

/**
 * Fait avancer un projectile à vitesse constante vers sa cible figée.
 * @param {{x:number,y:number,z:number,vx:number,vy:number,vz:number,speed:number,remaining:number}} p projectile
 * @param {number} dt pas de simulation
 * @returns {{projectile:any,done:boolean}}
 */
export function projectileStep(p, dt) {
  const distance = Math.hypot(p.vx, p.vy, p.vz) * dt;
  const step = Math.min(distance, p.remaining);
  const length = Math.hypot(p.vx, p.vy, p.vz) || 1;
  const projectile = {
    ...p,
    x: p.x + p.vx / length * step,
    y: p.y + p.vy / length * step,
    z: p.z + p.vz / length * step,
    remaining: Math.max(0, p.remaining - step),
  };
  return { projectile, done: projectile.remaining <= 1e-6 };
}

/**
 * Chronomètre de libération d'un héros pris dans un filet.
 * @param {number} t temps restant
 * @param {number} dt pas de simulation
 * @returns {{remaining:number,free:boolean}}
 */
export function netStep(t, dt) {
  const remaining = Math.max(0, t - dt);
  return { remaining, free: remaining <= 0 };
}

/**
 * Dialogue de mort après une dévoration. La deuxième réplique emploie le genre grammatical du héros.
 * @param {string} enemyLabel espèce du garde
 * @param {string} heroName nom du héros
 * @param {string} heroId identifiant du héros
 * @returns {{who:string,text:string}[]}
 */
export function devourDialog(enemyLabel, heroName, heroId) {
  const pronoun = heroId === 'murene' || heroId === 'seiche' ? 'Elle' : 'Il';
  return [
    { who: 'garde', text: enemyLabel + ' a dévoré ' + heroName + '.' },
    { who: heroId, text: pronoun + ' ne se relèvera pas.' },
  ];
}

/**
 * Un garde peut-il mordre un héros encore entravé par son filet ?
 * @param {string} state état du héros
 * @param {number} distance distance au sol garde-héros en mètres
 * @param {string} mode mode de combat
 * @returns {boolean}
 */
export function canBiteNetted(state, distance, mode) {
  return state === 'netted' && mode !== 'off' && distance <= NET_BITE_RANGE;
}
