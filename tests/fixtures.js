// Niveaux livrés construits une seule fois pour toute la suite d'un fichier de test, puis copiés à la demande (TEC16).
// Un test qui modifie son niveau reçoit sa propre copie ; la construction coûteuse (génération, validation) n'est faite qu'une fois.
// Réservé aux tests : jamais importé par src/.
import * as L from '../src/level.js';

/** @type {Map<string, any>} */
const cache = new Map();
/**
 * Calcule une valeur la première fois qu'on la demande, puis la ressert.
 * @template T
 * @param {string} key clé de mémoïsation
 * @param {() => T} make fabrique
 * @returns {T}
 */
const once = (key, make) => { if (!cache.has(key)) cache.set(key, make()); return cache.get(key); };

/**
 * Copie neuve du Grand récif (le test de référence figée compare toujours avec un appel direct à L.defaultLevel).
 * @returns {any}
 */
export const recif = () => structuredClone(once('recif', () => L.defaultLevel()));
/**
 * Copie neuve de la Grande grotte.
 * @returns {any}
 */
export const grotte = () => structuredClone(once('grotte', () => L.grandeGrotte()));
/**
 * Résultat de validateLevel d'un niveau livré, calculé une seule fois (ne pas modifier le résultat).
 * @param {'recif'|'grotte'} which niveau livré
 * @returns {any}
 */
export const validatedOf = (which) => once('valid-' + which, () => L.validateLevel(which === 'recif' ? once('recif', () => L.defaultLevel()) : once('grotte', () => L.grandeGrotte())));
/**
 * Niveau généré, calculé une seule fois par graine et par paramètres, avec sa validation (ne pas modifier le niveau ni le résultat).
 * @param {number} seed graine
 * @param {any} [params] paramètres de generateLevel
 * @returns {{level:any, valid:any}}
 */
export function generated(seed, params = {}) {
  return once('gen-' + seed + '-' + JSON.stringify(params), () => { const level = L.generateLevel(seed, params); return { level, valid: L.validateLevel(level) }; });
}
