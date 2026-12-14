/**
 * @file Règles pures des épreuves d'entrée du Bagne.
 *
 * Une épreuve commence quand le bon héros, vivant, libre et non détecté, entre dans sa zone
 * à une altitude autorisée. Il doit utiliser la compétence attendue dans cette zone sous 12 s.
 * Sortir, être détecté ou expirer réarme l'épreuve sans pénalité.
 */

/** Fenêtre initiale d'une épreuve (valeur de réglage de la spécification). */
export const TRIAL_WINDOW = 12;

/**
 * Un héros peut-il commencer une épreuve dans sa zone ?
 * @param {{active?:boolean,dead?:boolean,locked?:boolean,state?:string,level?:number,alt?:number}} hero
 * @param {{lv:number}} trial niveau maximal autorisé dans la zone
 * @param {{seenT?:number,alSeen?:number}} [detection]
 */
export function canEnterTrial(hero, trial, detection = {}) {
  if (!hero?.active || hero.dead || hero.locked || hero.state !== 'free') return false;
  if ((detection.seenT || 0) > 0 || (detection.alSeen || 0) > 0) return false;
  const level = Math.max(0, hero.level || 0);
  return level <= trial.lv && (hero.alt || 0) <= trial.lv * 6 + 0.1;
}

/**
 * Avance ou réarme une épreuve.
 * @param {{remaining:number,awaitExit?:boolean}|null} state état en cours
 * @param {boolean} eligible héros toujours dans la zone, libre, à la bonne altitude et non détecté
 * @param {number} dt pas de simulation
 * @returns {{state:{remaining:number,awaitExit?:boolean}|null,started:boolean,failed:boolean,interrupted:boolean}}
 */
export function trialStep(state, eligible, dt) {
  if (state?.awaitExit) {
    return eligible
      ? { state, started: false, failed: false, interrupted: false }
      : { state: null, started: false, failed: false, interrupted: true };
  }
  if (!state) return eligible
    ? { state: { remaining: TRIAL_WINDOW }, started: true, failed: false, interrupted: false }
    : { state: null, started: false, failed: false, interrupted: false };
  if (!eligible) return { state: null, started: false, failed: false, interrupted: true };
  const remaining = Math.max(0, state.remaining - Math.max(0, dt));
  return remaining <= 0
    ? { state: { remaining: 0, awaitExit: true }, started: false, failed: true, interrupted: false }
    : { state: { remaining }, started: false, failed: false, interrupted: false };
}

/**
 * La compétence demandée est-elle celle de l'épreuve en cours ?
 * @param {{remaining:number,awaitExit?:boolean}|null} state
 * @param {{hero:string,skills:string[]}} trial
 * @param {string} heroId héros qui vient de lancer sa compétence
 * @param {string} skillId identifiant de compétence
 * @param {boolean} stillEligible héros toujours présent et non détecté
 */
export function trialAccepts(state, trial, heroId, skillId, stillEligible) {
  return !!state && !state.awaitExit && stillEligible && heroId === trial.hero && trial.skills.includes(skillId);
}
