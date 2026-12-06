/**
 * @file Petites fonctions mathématiques partagées par tout le projet.
 *
 * Rôle : une seule définition de l'interpolation, du bornage, de la courbe douce, du hasard à graine
 * et du hachage de coordonnées, au lieu d'une copie par fichier.
 * Utilisé par : rules.js, level.js, textures.js, creatures.js, viewer.js, editor.js, main.js (level.js les ré-exporte aussi).
 * Comment : fonctions pures sur des nombres, sans dépendance au navigateur ni à three.js, donc testables avec node.
 * Manipule : des nombres uniquement.
 */

/** Tour complet en radians. */
export const TAU = Math.PI * 2;

/**
 * Interpolation linéaire.
 * @param {number} a valeur de départ (t = 0)
 * @param {number} b valeur d'arrivée (t = 1)
 * @param {number} t position entre les deux, non bornée
 * @returns {number}
 */
export const lerp = (a, b, t) => a + (b - a) * t;

/**
 * Ramène une valeur dans l'intervalle [a, b].
 * @param {number} v valeur à borner
 * @param {number} a minimum
 * @param {number} b maximum
 * @returns {number}
 */
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/**
 * Marche douce de 0 à 1 entre a et b (polynôme d'Hermite, comme smoothstep en GLSL).
 * @param {number} a début de la marche
 * @param {number} b fin de la marche
 * @param {number} x valeur testée
 * @returns {number} 0 avant a, 1 après b, courbe lisse entre les deux
 */
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/**
 * Générateur pseudo-aléatoire à graine (mulberry32) : la même graine redonne toujours la même suite.
 * @param {number} a graine entière
 * @returns {() => number} fonction qui renvoie un nombre dans [0, 1[ à chaque appel
 */
export function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

/**
 * Hachage de coordonnées entières vers un nombre dans [0, 1[ : sert aux textures et aux variations stables.
 * @param {number} x coordonnée entière
 * @param {number} y coordonnée entière
 * @param {number} s graine
 * @returns {number}
 */
export function hash2(x, y, s) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
