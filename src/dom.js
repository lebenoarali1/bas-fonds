/**
 * @file Petits outils DOM partagés par l'interface (écrans, éditeur, panneau de debug).
 *
 * Rôle : une seule définition de la création d'élément et du sélecteur, au lieu d'une copie par fichier.
 * Utilisé par : ui.js, editor.js, debug.js, main.js.
 * Comment : fonctions fines au dessus de document.createElement et document.querySelector.
 * Manipule : des éléments HTML.
 */

/**
 * Crée un élément HTML du type exact de sa balise (un `input` est un HTMLInputElement, etc.).
 * @template {keyof HTMLElementTagNameMap} K
 * @param {K} tag nom de la balise
 * @param {string} [cls] classes CSS séparées par des espaces
 * @param {string|null} [html] contenu HTML interne, ignoré s'il est null ou absent
 * @returns {HTMLElementTagNameMap[K]}
 */
export const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };

/**
 * Premier élément qui correspond à un sélecteur CSS, dans tout le document.
 * @param {string} s sélecteur CSS
 * @returns {HTMLElement}
 */
export const $ = (s) => /** @type {HTMLElement} */ (document.querySelector(s));
