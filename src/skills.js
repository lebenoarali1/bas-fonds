/**
 * @file Compétences des héros : règles pures (v2, lot 7).
 *
 * Rôle : dire quelle compétence porte chaque héros (Éclair de Murène, Fracas du Crabe, Encre de Calamar, Mirage de la Seiche), combien dure
 * sa recharge, qui peut s'en servir, où elle tombe quand on la vise, comment avance l'élan et quand un nuage d'encre aveugle un garde.
 * Utilisé par : main.js (touche de compétence, visée au clic, élan, bruit, nuage, leurre, anneau de recharge de la barre des héros), tests/skills.test.js.
 * Comment : module pur, sans three.js ni navigateur. Les valeurs chiffrées par la spécification (10 m en 0,8 s, 15 s ; 6 m et 25 m, 20 s ; 6 m et 8 s, 25 s ;
 * 10 m et 6 s, 20 s) sont des constantes nommées de `SKILL_RULES` et de `SKILLS`. La recharge court avec le temps de jeu : le moteur appelle `cdStep` avec
 * le pas de jeu, donc rien ne bouge en pause et tout va deux ou trois fois plus vite aux vitesses 2 et 3.
 * Manipule : des points `{x, z}`, des héros réduits à `{id, state, dead, locked}`, des listes d'effets `{x, z, r, until}`.
 */
import { NOISE } from './rules.js';

/**
 * Une compétence : nom, recharge en secondes et façon de la viser (`dir` : le clic donne une direction, `point` : le clic donne un point, `self` : aucun clic).
 * @typedef {{id:string, name:string, cd:number, aim:'dir'|'point'|'self', hint:string}} Skill
 */

/**
 * Compétence de chaque héros, par identifiant de héros.
 * @type {Record<string, Skill>}
 */
export const SKILLS = {
  murene: { id: 'eclair', name: 'Éclair', cd: 15, aim: 'dir', hint: 'élan silencieux de 10 m dans la direction du clic, arrêté par un mur, une zone dangereuse ou la falaise' },
  crabe: { id: 'fracas', name: 'Fracas', cd: 20, aim: 'dir', hint: 'claquement à 6 m dans la direction du clic, audible à 25 m : les gardes qui l\'entendent vont voir' },
  calamar: { id: 'encre', name: 'Encre', cd: 25, aim: 'self', hint: 'nuage de 6 m de rayon pendant 8 s : un garde dedans ne voit plus personne' },
  seiche: { id: 'mirage', name: 'Mirage', cd: 20, aim: 'point', hint: 'leurre visible 6 s, à 10 m au plus : les gardes qui le voient vont l\'examiner' },
};

/**
 * Chiffres des effets. `dashT` et `dashDist` donnent la vitesse de l'élan (12,5 m/s : trois fois la vitesse de marche de Murène, 4 m/s, à 4 % près).
 * `stopPad` est la marge laissée devant un obstacle, `step` le pas de sondage de l'élan.
 */
export const SKILL_RULES = {
  dashDist: 10, dashT: 0.8, noiseDist: 6, noiseR: NOISE.loud, inkR: 6, inkT: 8, decoyMax: 10, decoyT: 6, step: 0.25, stopPad: 0.05, minAim: 0.5,
};

/** Temps d'immobilité requis pour que la Seiche valide son camouflage (SCN05). */
export const CAMO_HELD = 3;
/**
 * Temps cumulé de camouflage : repart de zéro dès que la Seiche bouge ou n'est plus camouflée.
 * @param {number} held durée précédente en secondes
 * @param {boolean} active vrai si le camouflage passif est actif
 * @param {number} dt pas de simulation
 * @returns {number} durée cumulée, plafonnée à CAMO_HELD
 */
export const camoHoldStep = (held, active, dt) => active ? Math.min(CAMO_HELD, Math.max(0, held) + Math.max(0, dt)) : 0;

/** Nom de l'action de touche dans keymap.js. */
export const SKILL_ACTION = 'skill';

/**
 * Compétence d'un héros.
 * @param {string} heroId identifiant du héros
 * @returns {Skill|null}
 */
export const skillOf = (heroId) => SKILLS[heroId] || null;

/**
 * Un héros peut il lancer sa compétence ? Non s'il est capturé, blessé, mort, enfermé (verrouillé) ou si la recharge court.
 * @param {{id:string, state:string, dead?:boolean, locked?:boolean}} h héros
 * @param {number} cd recharge restante en secondes
 * @returns {{ok:boolean, msg:string}}
 */
export function canCast(h, cd) {
  if (!skillOf(h.id)) return { ok: false, msg: 'Pas de compétence' };
  if (h.dead) return { ok: false, msg: 'Mort' };
  if (h.locked) return { ok: false, msg: 'Verrouillée : héros enfermé' };
  if (h.state === 'captured') return { ok: false, msg: 'Capturé' };
  if (h.state === 'wounded') return { ok: false, msg: 'Blessé' };
  if (cd > 0) return { ok: false, msg: 'Recharge : ' + Math.ceil(cd) + ' s' };
  return { ok: true, msg: '' };
}

/**
 * Fait avancer la recharge.
 * @param {number} cd recharge restante en secondes
 * @param {number} dt temps de jeu écoulé
 * @returns {number} nouvelle recharge, jamais négative
 */
export const cdStep = (cd, dt) => Math.max(0, cd - dt);

/**
 * Part de la recharge déjà écoulée : 1 quand la compétence est prête, 0 juste après l'emploi (remplissage de l'anneau).
 * @param {number} cd recharge restante en secondes
 * @param {Skill} s compétence
 * @returns {number} entre 0 et 1
 */
export const cdFrac = (cd, s) => (s.cd > 0 ? Math.min(1, Math.max(0, 1 - cd / s.cd)) : 1);

/**
 * Point visé : pour une compétence `dir`, le point à `dist` mètres du héros dans la direction du clic ; pour `point`, le point cliqué, ramené à `max` mètres du héros.
 * @param {'dir'|'point'} kind façon de viser
 * @param {{x:number,z:number}} from position du héros
 * @param {{x:number,z:number}} to point cliqué
 * @param {number} dist distance fixe (`dir`) ou maximale (`point`)
 * @returns {{x:number,z:number}|null} null si le clic est trop près du héros pour donner une direction
 */
export function aimPoint(kind, from, to, dist) {
  const dx = to.x - from.x, dz = to.z - from.z, d = Math.hypot(dx, dz);
  if (kind === 'dir') return d < SKILL_RULES.minAim ? null : { x: from.x + dx / d * dist, z: from.z + dz / d * dist };
  if (d <= dist) return { x: to.x, z: to.z };
  return { x: from.x + dx / d * dist, z: from.z + dz / d * dist };
}

/**
 * Longueur parcourue par l'élan pendant un pas : vitesse constante `dashDist / dashT`, sans dépasser la distance restante.
 * @param {number} left distance restante en mètres
 * @param {number} dt temps de jeu écoulé
 * @returns {number} mètres à parcourir pendant ce pas
 */
export const dashAdvance = (left, dt) => Math.max(0, Math.min(left, SKILL_RULES.dashDist / SKILL_RULES.dashT * dt));

/**
 * Un point est il dans un nuage d'encre encore actif ? Le test est horizontal : l'altitude ne compte pas.
 * @param {{x:number,z:number,r:number,until:number}[]} clouds nuages
 * @param {number} now temps de jeu
 * @param {number} x position au sol
 * @param {number} z position au sol
 * @returns {boolean}
 */
export const inkOn = (clouds, now, x, z) => clouds.some((c) => now < c.until && Math.hypot(c.x - x, c.z - z) <= c.r);

/**
 * Retire d'une liste les effets terminés (nuages, leurres).
 * @template {{until:number}} T
 * @param {T[]} list effets (modifié)
 * @param {number} now temps de jeu
 * @returns {T[]} les effets retirés
 */
export function pruneTimed(list, now) {
  const gone = [];
  for (let i = list.length - 1; i >= 0; i--) if (now >= list[i].until) gone.push(...list.splice(i, 1));
  return gone;
}
