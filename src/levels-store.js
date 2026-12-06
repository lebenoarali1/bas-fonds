/**
 * @file Niveaux enregistrés dans le navigateur (localStorage).
 *
 * Rôle : garder les niveaux créés dans l'éditeur ou importés, jusqu'à MAX_SAVED, pour les relister, les rejouer ou les supprimer.
 * Utilisé par : main.js (liste de l'écran de sélection, enregistrement depuis l'éditeur, suppression), tests/levels-store.test.js.
 * Comment : chaque entrée est `{ id, name, t, data }` (t est la date en millisecondes, data le niveau). Le niveau est normalisé
 * par normalizeLevel à l'enregistrement ; la lecture ne garde que les entrées bien formées. Un stockage refusé donne
 * un résultat `{ ok: false, error }`, jamais une exception.
 * Manipule : la clé `levels` via store.js, des niveaux au format de level.js.
 */

import { store } from './store.js';
import { normalizeLevel } from './level.js';

const KEY = 'levels';
export const MAX_SAVED = 40;

/**
 * Liste les niveaux enregistrés dans le navigateur, normalisés ; ignore les entrées invalides.
 * @returns {{id:string,name:string,t:number,data:any}[]}
 */
export function listLevels() {
  const l = store.get(KEY, []);
  return Array.isArray(l) ? l.filter((x) => x && typeof x.id === 'string' && x.data && typeof x.data === 'object').map((x) => ({ id: x.id, name: String(x.name || 'Sans nom'), t: +x.t || 0, data: normalizeLevel(x.data) })) : [];
}
/**
 * Retrouve un niveau enregistré par son identifiant.
 * @param {string} id identifiant de l'emplacement
 * @returns {{id:string,name:string,t:number,data:any}} |null
 */
export const getLevel = (id) => listLevels().find((x) => x.id === id) || null;

/**
 * Enregistre un niveau : remplace l'emplacement donné ou en crée un nouveau (40 au maximum).
 * @param {any} level niveau à enregistrer
 * @param {string} [id] emplacement à remplacer
 * @returns {{ok:boolean,id:string|null,error:string|null}}
 */
export function saveLevel(level, id) {
  const list = listLevels(), data = normalizeLevel(level), now = Date.now();
  let e = id ? list.find((x) => x.id === id) : null;
  if (e) { e.name = data.name; e.t = now; e.data = data; } else {
    if (list.length >= MAX_SAVED) return { ok: false, id: null, error: 'Trop de niveaux enregistrés (' + MAX_SAVED + ' au maximum). Supprimez-en un.' };
    e = { id: 'n' + now.toString(36) + Math.random().toString(36).slice(2, 6), name: data.name, t: now, data }; list.push(e);
  }
  const ok = store.set(KEY, list);
  return { ok, id: e.id, error: ok ? null : 'Enregistrement impossible : le navigateur refuse le stockage (navigation privée ou espace plein). Utilisez Exporter.' };
}
/**
 * Supprime un niveau enregistré.
 * @param {string} id identifiant de l'emplacement
 * @returns {boolean} faux si l'identifiant est inconnu ou si le stockage refuse
 */
export function deleteLevel(id) {
  const list = listLevels(), n = list.filter((x) => x.id !== id);
  if (n.length === list.length) return false;
  return store.set(KEY, n);
}
