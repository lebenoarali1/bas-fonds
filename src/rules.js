/**
 * @file Règles de jeu pures : niveaux d'altitude, détection par cône ou sphère, vitesse, temps.
 *
 * Rôle : une seule définition des règles qui décident si un garde voit un héros (cône pour les niveaux 0 et 1, sphère pour 2 à 4),
 * de la hauteur d'un niveau, de la redescente automatique, de la vitesse de marche et de l'échelle de temps (pause, 1x, 2x, atelier).
 * Utilisé par : main.js (jeu), debug.js (scénarios de test), ui.js (difficultés), tests/rules.test.js.
 * Comment : module pur, sans rendu ni DOM, donc testable sans navigateur (npm test). Les angles sont en radians, les longueurs en mètres.
 * Manipule : des nombres et des objets simples `{x, y, z}` ; aucun état global.
 */

/** Hauteur d'un niveau d'altitude, en mètres : le niveau 4 est à 32 m du fond, assez haut pour dégager nettement les plus grosses créatures. */
export const LV_H = 8;
export const MAX_LEVEL = 4; // niveaux 0 à 4
export const HOVER_T = 8; // secondes avant la redescente automatique
export const RUN = 1.8; // facteur de vitesse de la course
export const SPEEDS = [0, 1, 2, 3]; // 0 = pause

export const DIFFICULTY = {
  facile: { label: 'Facile', vision: 0.8, note: 'Champs de vision réduits de 20 %' },
  normal: { label: 'Normal', vision: 1, note: 'Champs de vision standard' },
  difficile: { label: 'Difficile', vision: 1.25, note: 'Champs de vision agrandis de 25 %' },
};

import { TAU, clamp } from './math.js';
/**
 * Différence d'angle la plus courte entre deux caps, ramenée dans [-π, π].
 * @param {number} a angle en radians
 * @param {number} b angle en radians
 * @returns {number} a moins b, enroulé
 */
export const angDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU; return d; };

/**
 * Niveau d'altitude (0 à 4) correspondant à une hauteur au dessus du fond.
 * @param {number} alt hauteur au dessus du fond marin
 * @returns {number} niveau entier de 0 à 4
 */
export const levelOfAlt = (alt) => clamp(Math.round(alt / LV_H), 0, MAX_LEVEL);

/**
 * Rayon de la sphère d'un garde de niveau 2 ou plus : au moins l'altitude plus 4, pour toujours atteindre le sol, multiplié par la difficulté.
 * @param {number} typeRadius rayon de base de l'espèce
 * @param {number} level niveau d'altitude du garde
 * @param {number} [vision] multiplicateur de difficulté
 * @returns {number} rayon
 */
export const sphereRadius = (typeRadius, level, vision = 1) => Math.max(typeRadius, level * LV_H + 4) * vision;

/**
 * Rayon du cercle où une sphère touche le sol sous le garde (0 si elle ne l'atteint pas).
 * @param {number} rad rayon de la sphère
 * @param {number} level niveau d'altitude du garde
 * @returns {number} rayon au sol
 */
export const groundReach = (rad, level) => { const a = level * LV_H; return Math.sqrt(Math.max(0, rad * rad - a * a)); };

/**
 * Un cône de niveau 0 ne voit que le niveau 0, un cône de niveau 1 voit les niveaux 0 et 1.
 * @param {number} enemyLevel niveau du garde
 * @param {number} heroLevel niveau du héros
 * @returns {boolean}
 */
export const coneSeesLevel = (enemyLevel, heroLevel) => heroLevel <= enemyLevel;

/**
 * Un point est-il dans un cône de vision vu de dessus ? Distance inférieure à la portée et écart de cap inférieur à la moitié de l'ouverture.
 * @param {number} ax sommet du cône
 * @param {number} az sommet du cône
 * @param {number} yaw cap du cône en radians
 * @param {number} range portée
 * @param {number} fov ouverture totale en radians
 * @param {number} hx point testé
 * @param {number} hz point testé
 * @returns {boolean}
 */
export function inCone(ax, az, yaw, range, fov, hx, hz) {
  const dx = hx - ax, dz = hz - az;
  return Math.hypot(dx, dz) < range && Math.abs(angDiff(Math.atan2(dx, dz), yaw)) < fov / 2;
}
/**
 * Un point est-il dans une sphère ?
 * @param {number} cx centre
 * @param {number} cy centre
 * @param {number} cz centre
 * @param {number} rad rayon
 * @param {number} hx point testé
 * @param {number} hy point testé
 * @param {number} hz point testé
 * @returns {boolean}
 */
export const inSphere = (cx, cy, cz, rad, hx, hy, hz) => Math.hypot(hx - cx, hy - cy, hz - cz) < rad;

/**
 * Un garde voit-il ce héros ? Cône pour les niveaux 0 et 1 (même niveau ou plus bas), sphère pour les niveaux 2 et plus ; un héros camouflé n'est jamais vu. Même règle pour le jeu et pour les tests.
 * @param {{lv:number,ax?:number,az?:number,yaw?:number,range?:number,fov?:number,cx?:number,cy?:number,cz?:number,rad?:number}} e garde : cône (lv 0 et 1) ou sphère (lv 2 et plus)
 * @param {{camo:boolean,alt:number,x:number,y:number,z:number}} h héros : x et z au sol, y altitude dans le monde
 * @returns {boolean}
 */
export function enemySees(e, h) {
  if (h.camo) return false;
  if (e.lv <= 1) return coneSeesLevel(e.lv, levelOfAlt(h.alt)) && inCone(e.ax, e.az, e.yaw, e.range, e.fov, h.x, h.z);
  return inSphere(e.cx, e.cy, e.cz, e.rad, h.x, h.y, h.z);
}

/**
 * Appui sur la touche de montée : monte d'un niveau sauf au maximum du héros.
 * @param {number} lvl niveau actuel
 * @param {number} lvMax niveau maximal du héros
 * @returns {{lvl:number,atMax:boolean}}
 */
export const climb = (lvl, lvMax) => (lvl >= lvMax ? { lvl, atMax: true } : { lvl: lvl + 1, atMax: false });

/**
 * Minuteur de redescente : les héros poissons ne redescendent pas seuls.
 * @param {number} lvl niveau actuel
 * @param {number} timer secondes restantes
 * @param {number} dt temps écoulé
 * @param {boolean} fish vrai pour un héros poisson
 * @returns {{lvl:number,timer:number}}
 */
export function tickDescent(lvl, timer, dt, fish) {
  if (lvl <= 0 || fish) return { lvl, timer };
  const t = timer - dt;
  return t <= 0 ? { lvl: 0, timer: 0 } : { lvl, timer: t };
}

/**
 * Vitesse de déplacement, multipliée par RUN en course.
 * @param {number} base vitesse de marche
 * @param {boolean} run vrai si le héros court
 * @returns {number}
 */
export const walkSpeed = (base, run) => base * (run ? RUN : 1);

/**
 * Échelle de temps de la simulation selon l'état du jeu : menu, edit et atelier vivent à vitesse 1, paused et end sont gelés, play suit la vitesse choisie.
 * @param {string} state état du jeu
 * @param {number} speedIdx index dans SPEEDS
 * @param {boolean} benchOn vrai pendant le test de performance
 * @returns {number}
 */
export function timeScale(state, speedIdx, benchOn) {
  if (benchOn) return 1;
  if (state === 'play') return SPEEDS[speedIdx] ?? 1;
  if (state === 'menu' || state === 'edit' || state === 'atelier') return 1;
  return 0;
}
