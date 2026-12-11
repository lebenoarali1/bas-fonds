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
export const DESCENT_SPEED = 3; // vitesse de la redescente automatique, en mètres par seconde (un niveau en 2,7 s)
export const SKY_Y = 60; // altitude de la baleine, en mètres : au dessus du sommet des falaises (46 m), hors de l'échelle des niveaux
export const FOW_R = 36; // rayon de vision d'un héros dans le brouillard de vision, en mètres
export const FOW_DARK = 0.14; // clarté de ce que les héros ne voient pas, de 0 (noir) à 1 (visible)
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
 * Sphère de vision d'un garde d'altitude : celle des niveaux 2 à 4 touche toujours le sol ; celle d'un garde du ciel (la baleine) garde le rayon de son espèce et ne descend pas jusqu'aux héros.
 * @param {number} typeRadius rayon de base de l'espèce
 * @param {number} level niveau d'altitude du garde
 * @param {boolean} sky vrai pour un garde du ciel
 * @param {number} [vision] multiplicateur de difficulté
 * @returns {{rad:number,reach:number}} rayon de la sphère, et rayon du cercle où elle touche le sol (0 pour un garde du ciel)
 */
export function guardSphere(typeRadius, level, sky, vision = 1) {
  const rad = sky ? typeRadius * vision : sphereRadius(typeRadius, level, vision);
  return { rad, reach: sky ? groundReach(rad, SKY_Y / LV_H) : groundReach(rad, level) };
}

/**
 * Altitude du garde dans le monde : celle du ciel pour la baleine, sinon son niveau (ou sa hauteur de vol au niveau 0) au dessus du sol.
 * @param {boolean} sky vrai pour un garde du ciel
 * @param {number} ground hauteur du sol sous le garde
 * @param {number} level niveau d'altitude du garde
 * @param {number} hover hauteur de vol au niveau 0
 * @returns {number} altitude dans le monde, en mètres
 */
export const guardY = (sky, ground, level, hover) => (sky ? SKY_Y : ground + (level ? level * LV_H : hover));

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
 * Altitude du héros au pas suivant : la montée et la descente manuelle suivent la cible de près, la redescente automatique est plus lente et régulière.
 * @param {number} alt altitude actuelle, en mètres
 * @param {number} target altitude visée, en mètres
 * @param {number} dt temps écoulé
 * @param {boolean} auto vrai pendant la redescente automatique
 * @returns {number} nouvelle altitude
 */
export function stepAlt(alt, target, dt, auto) {
  if (auto && target < alt) return Math.max(target, alt - DESCENT_SPEED * dt);
  const a = alt + (target - alt) * Math.min(1, dt * 3.2);
  return Math.abs(a - target) < 0.01 ? target : a;
}

/**
 * Clarté d'un point dans le brouillard de vision : 1 près d'un héros vivant, qui retombe jusqu'à FOW_DARK au delà de FOW_R.
 * @param {{x:number,z:number}[]} seers héros vivants (positions au sol)
 * @param {number} x point testé
 * @param {number} z point testé
 * @returns {number} clarté de FOW_DARK à 1
 */
export function fowLight(seers, x, z) {
  let v = 0;
  for (const s of seers) { const d = Math.hypot(x - s.x, z - s.z), t = clamp((d - FOW_R * 0.62) / (FOW_R * 0.38), 0, 1); v = Math.max(v, 1 - t * t * (3 - 2 * t)); }
  return FOW_DARK + (1 - FOW_DARK) * v;
}

/**
 * Un garde est-il visible dans le brouillard de vision ? Oui s'il est assez clair, ou s'il est en alerte.
 * @param {{x:number,z:number}[]} seers héros vivants
 * @param {number} x position du garde
 * @param {number} z position du garde
 * @param {boolean} alerted vrai si le garde est en alerte
 * @returns {boolean}
 */
export const fowVisible = (seers, x, z, alerted) => alerted || fowLight(seers, x, z) > 0.5;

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

/** Vitesse de la caméra aux flèches, en fraction de la distance de vue par seconde. */
export const PAN_RATE = 0.8;

/**
 * Déplacement de la cible de la caméra quand on tient des flèches : relatif à l'angle de la vue, plus rapide quand on est loin, normalisé en diagonale.
 * @param {{up?:boolean,down?:boolean,left?:boolean,right?:boolean}} keys flèches tenues
 * @param {number} yaw angle de la vue autour de la cible, en radians
 * @param {number} dist distance de la caméra à sa cible
 * @param {number} dt durée écoulée en secondes (temps réel, pas de jeu)
 * @returns {{dx:number,dz:number}} déplacement sur le sol (x et z du monde)
 */
export function panStep(keys, yaw, dist, dt) {
  const f = (keys.up ? 1 : 0) - (keys.down ? 1 : 0), r = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
  if (!f && !r) return { dx: 0, dz: 0 };
  const n = Math.hypot(f, r), k = PAN_RATE * dist * dt / n;
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
  return { dx: (fx * f + rx * r) * k, dz: (fz * f + rz * r) * k };
}
