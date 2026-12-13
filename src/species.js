/**
 * @file Catalogue des espèces : nom, rôle, taille et animations disponibles pour chaque créature du jeu.
 *
 * Rôle : une seule source de vérité sur "qui est quoi", pour la règle des ombres au sol, l'atelier des personnages,
 * le niveau fixe de la baleine et les libellés affichés. Les tailles sont mesurées sur les modèles 3D (boîte englobante en pose de nage,
 * plus grande dimension en unités du monde) et vérifiées par le test e2e `viewer.e2e.mjs`.
 * Utilisé par : main.js (ombres, niveau fixe), viewer.js (liste de l'atelier), ui.js (écran de l'atelier), level.js (garde fixe),
 * editor.js (liste des gardes), tests/species.test.js.
 * Comment : module pur, sans three.js ni navigateur ; les fabriques 3D sont associées par la clé dans creatures.js (MAKERS).
 * Manipule : un dictionnaire SPECIES indexé par clé d'espèce, et six fonctions de lecture (castsGroundShadow, canAttack, fixedLevelOf, isSky, speciesByRole, colorOf).
 */

/**
 * Rôle d'une espèce dans le jeu.
 * @typedef {'hero'|'guard'|'neutral'|'sonar'} SpeciesRole
 */

/**
 * Animation proposée dans l'atelier : valeur envoyée à `update(t, mv, flag)` de la créature.
 * @typedef {object} AnimDef
 * @property {string} id identifiant stable
 * @property {string} label nom affiché
 * @property {number} mv allure de 0 (immobile) à 1 (en marche)
 * @property {boolean} flag état propre à l'espèce (camouflage, alerte), faux sinon
 * @property {boolean} [attack] vrai pour l'attaque : l'atelier joue la chronologie de attack.js avec une proie
 */

/**
 * Fiche d'une espèce.
 * @typedef {object} Species
 * @property {string} key clé unique, identique à la clé de MAKERS dans creatures.js
 * @property {string} label nom affiché en français
 * @property {SpeciesRole} role place dans le jeu
 * @property {number} size plus grande dimension mesurée, en unités du monde
 * @property {AnimDef[]} anims animations de l'atelier, la première est celle par défaut
 * @property {number} [fixedLevel] niveau d'altitude imposé (la baleine reste au niveau 4)
 * @property {boolean} [sky] vrai pour une espèce qui vole au dessus des falaises, hors de l'échelle des niveaux (la baleine) : elle ne détecte aucun héros
 * @property {string} [color] couleur CSS du point sur les cartes, pour les gardes et le sonar
 * @property {string} base couleur d'origine du corps (hexadécimale), point de départ de la couleur personnalisée de l'atelier
 */

/** @type {AnimDef} */
const SWIM = { id: 'swim', label: 'Nage', mv: 1, flag: false };
/** @type {AnimDef} */
const IDLE = { id: 'idle', label: 'Repos', mv: 0, flag: false };
/** @type {AnimDef} */
const ALERT = { id: 'alert', label: 'Alerte', mv: 1, flag: true };
/** @type {AnimDef} */
const ATTACK = { id: 'attack', label: 'Attaque', mv: 0.5, flag: false, attack: true };

/**
 * Toutes les espèces, héros d'abord, puis gardes, PNJ neutres et faune d'ambiance.
 * @type {Record<string, Species>}
 */
export const SPECIES = {
  murene: { key: 'murene', base: '#5f8f4e', label: 'Murène', role: 'hero', size: 6.7, anims: [SWIM, IDLE] },
  crabe: { key: 'crabe', base: '#d94a2b', label: 'Crabe', role: 'hero', size: 3.1, anims: [SWIM, IDLE] },
  calamar: { key: 'calamar', base: '#d0679a', label: 'Calamar', role: 'hero', size: 6.8, anims: [SWIM, IDLE] },
  seiche: { key: 'seiche', base: '#9b6fd6', label: 'Seiche', role: 'hero', size: 3.8, anims: [SWIM, IDLE, { id: 'camo', label: 'Camouflage', mv: 0, flag: true }] },
  baudroie: { key: 'baudroie', base: '#2d2540', label: 'Baudroie', role: 'guard', size: 4.8, color: '#ffb020', anims: [SWIM, IDLE, ATTACK] },
  requin: { key: 'requin', base: '#56707f', label: 'Requin', role: 'guard', size: 9.1, color: '#d6e2ec', anims: [SWIM, IDLE, ATTACK] },
  homard: { key: 'homard', base: '#3a5ea8', label: 'Homard', role: 'guard', size: 8.7, color: '#e0603a', anims: [SWIM, IDLE, ATTACK] },
  globe: { key: 'globe', base: '#e0c24e', label: 'Poisson-globe', role: 'guard', size: 2.8, color: '#f0e050', anims: [IDLE, ALERT, ATTACK] },
  baleine: { key: 'baleine', base: '#33485c', label: 'Baleine', role: 'guard', size: 34, fixedLevel: 4, sky: true, color: '#6fa0d0', anims: [SWIM, IDLE, ATTACK] },
  meduse: { key: 'meduse', base: '#8be0ff', label: 'Méduse sonar', role: 'sonar', size: 7.2, color: '#66e6ff', anims: [IDLE] },
  tortue: { key: 'tortue', base: '#7a8f3c', label: 'Tortue', role: 'neutral', size: 6.7, anims: [SWIM, IDLE, ALERT, ATTACK] },
  raie: { key: 'raie', base: '#a68a62', label: 'Raie', role: 'neutral', size: 8.1, anims: [SWIM, IDLE, ALERT, ATTACK] },
  hippo: { key: 'hippo', base: '#f0b43c', label: 'Hippocampe', role: 'neutral', size: 3.7, anims: [SWIM, IDLE, ALERT, ATTACK] },
  lampion: { key: 'lampion', base: '#2d2540', label: 'Lampion', role: 'neutral', size: 7.7, anims: [SWIM, IDLE, ALERT, ATTACK] },
};

/** Agrandissement des raies d'ambiance qui tournent en altitude : ce sont des instances du modèle de la raie (hypothèse de la v2.1, 12 m environ). */
export const RAIE_AMBIANCE_SCALE = 1.5;

/** Taille de référence : au-dessus de la raie, une créature projette une ombre au sol (niveau 0). */
export const SHADOW_REF = 'raie';

/** Clés des espèces dans l'ordre d'affichage de l'atelier. */
export const SPECIES_KEYS = Object.keys(SPECIES);

/**
 * Une créature plus grande que la raie projette une ombre étendue au sol.
 * @param {string} key clé d'espèce
 * @returns {boolean} vrai si la taille dépasse celle de la raie
 */
export function castsGroundShadow(key) {
  const s = SPECIES[key];
  return !!s && s.size > SPECIES[SHADOW_REF].size;
}

/**
 * Une espèce peut-elle attaquer un héros ? Oui pour les gardes et pour les PNJ neutres (qui le deviennent en cochant Ennemi dans l'atelier) ; non pour les héros et pour la méduse sonar.
 * Toute espèce qui peut attaquer doit avoir un repère `mouth` dans son modèle (creatures.js) et une animation d'attaque ici.
 * @param {string} key clé d'espèce
 * @returns {boolean}
 */
export function canAttack(key) {
  const s = SPECIES[key];
  return !!s && (s.role === 'guard' || s.role === 'neutral');
}

/**
 * Niveau d'altitude imposé à une espèce, s'il existe.
 * @param {string} key clé d'espèce
 * @returns {number|null} niveau de 0 à 4, ou null si l'espèce suit le niveau demandé par le niveau de jeu
 */
export function fixedLevelOf(key) {
  const s = SPECIES[key];
  return s && s.fixedLevel != null ? s.fixedLevel : null;
}

/**
 * Une espèce vole-t-elle au dessus des falaises, hors de l'échelle des niveaux ?
 * @param {string} key clé d'espèce
 * @returns {boolean} vrai pour la baleine
 */
export const isSky = (key) => !!(SPECIES[key] && SPECIES[key].sky);

/**
 * Espèces d'un rôle donné, dans l'ordre du catalogue.
 * @param {SpeciesRole} role rôle recherché
 * @returns {Species[]}
 */
export function speciesByRole(role) { return SPECIES_KEYS.map((k) => SPECIES[k]).filter((s) => s.role === role); }

/**
 * Couleur CSS d'une espèce sur les cartes et dans l'éditeur.
 * @param {string} key clé d'espèce
 * @returns {string} couleur au format #rrggbb, blanc par défaut
 */
export function colorOf(key) { return (SPECIES[key] && SPECIES[key].color) || '#ffffff'; }
