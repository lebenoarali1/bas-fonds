/**
 * @file Embuscade des coraux dangereux : une plante-poisson jaillit du sol et attaque ce qui approche de la zone (héros ou PNJ).
 *
 * Rôle : décrire une seule fois, en fonctions pures, ce qui déclenche l'embuscade (une proie à moins de AMBUSH.reach mètres du bord de la zone),
 * où la créature surgit (entre la proie et le centre de la zone, à AMBUSH.stage mètres de la proie) et le déroulé dans le temps
 * (surgissement, morsure sur la chronologie de attack.js, retour sous le sol, repos avant la prochaine embuscade).
 * Utilisé par : main.js (la boucle de jeu y lit les phases, crée et place la créature), tests/ambush.test.js.
 * Comment : ambushPhase(t) renvoie le niveau de sortie du sol (0 caché, 1 dressée) et la progression p de la morsure, que main.js passe à attackPose et victimState.
 * Manipule : des nombres et des points {x, z} ; rien de three.js.
 */
import { smooth, clamp } from './math.js';

/**
 * Réglages de l'embuscade, en mètres et en secondes.
 * @type {{reach:number,stage:number,rise:number,bite:number,sink:number,rest:number}}
 */
export const AMBUSH = {
  reach: 0.8,
  stage: 3.4,
  rise: 0.55,
  bite: 3.4,
  sink: 1.2,
  rest: 6,
};
/** Durée totale d'une embuscade, du premier mouvement au retour sous le sol. */
export const AMBUSH_TOTAL = AMBUSH.rise + AMBUSH.bite + AMBUSH.sink;

/**
 * Choisit la proie qui déclenche l'embuscade : la plus proche du centre de la zone parmi celles qui sont à moins de `reach` mètres du bord.
 * @param {{x:number,z:number,r:number}} zone disque dangereux
 * @param {{x:number,z:number}[]} preys proies possibles (héros vivants, PNJ)
 * @returns {number} indice de la proie, ou -1 s'il n'y en a pas
 */
export function ambushTarget(zone, preys) {
  let best = -1, bd = Infinity;
  preys.forEach((p, i) => { const d = Math.hypot(p.x - zone.x, p.z - zone.z); if (d < zone.r + AMBUSH.reach && d < bd) { bd = d; best = i; } });
  return best;
}

/**
 * Où la plante-poisson surgit et vers où elle regarde : sur la droite qui va de la proie au centre de la zone, à `stage` mètres de la proie.
 * Une proie pile au centre voit la créature surgir à l'est.
 * @param {{x:number,z:number,r:number}} zone disque dangereux
 * @param {{x:number,z:number}} prey proie visée
 * @returns {{x:number,z:number,yaw:number}} position de la base de la tige et cap (radians, 0 vers +z)
 */
export function ambushSpot(zone, prey) {
  let dx = zone.x - prey.x, dz = zone.z - prey.z; const d = Math.hypot(dx, dz);
  if (d < 0.01) { dx = 1; dz = 0; } else { dx /= d; dz /= d; }
  const x = prey.x + dx * AMBUSH.stage, z = prey.z + dz * AMBUSH.stage;
  return { x, z, yaw: Math.atan2(prey.x - x, prey.z - z) };
}

/**
 * État de l'embuscade à l'instant t (secondes depuis le déclenchement).
 * @param {number} t temps écoulé
 * @returns {{up:number,p:number,done:boolean}} up : sortie du sol de 0 (cachée) à 1 (dressée) ; p : progression de la morsure de 0 à 1 (0 tant qu'elle n'a pas commencé) ; done : tout est fini
 */
export function ambushPhase(t) {
  const rise = smooth(0, AMBUSH.rise, t), sink = smooth(AMBUSH.rise + AMBUSH.bite, AMBUSH_TOTAL, t);
  return { up: Math.min(rise, 1 - sink), p: clamp((t - AMBUSH.rise) / AMBUSH.bite, 0, 1), done: t >= AMBUSH_TOTAL };
}
