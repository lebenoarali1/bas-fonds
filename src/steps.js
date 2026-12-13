/**
 * @file Étapes d'une mission : règles pures de visibilité, de ligne système et de panneau (OBJ09).
 *
 * Rôle : une seule définition de ce qu'est une étape (`{id, text, from, done}`), de sa visibilité d'après les événements déjà joués,
 * du texte du panneau « Étapes » et de la ligne système annoncée après une scène qui débloque quelque chose.
 * Utilisé par : main.js (panneau, journal, ligne système), level.js (limites, validation), editor.js (liste Étapes), tests/steps.test.js.
 * Comment : module pur, sans DOM ni Three.js. L'état se déduit des événements déjà joués (`firedEv`) : aucune donnée de sauvegarde en plus.
 * Manipule : des étapes et un ensemble d'identifiants d'événements.
 */

/** Limites des étapes : 24 au plus, 60 caractères de texte, 3 visibles au panneau, 100 caractères pour la ligne système, 6 s d'affichage d'une étape barrée. */
export const STEPS = { max: 24, text: 60, panel: 3, line: 100, doneShow: 6 };

/**
 * Une étape est visible quand son événement `from` a eu lieu (ou n'existe pas) et que son événement `done` n'a pas eu lieu.
 * @param {{from?:string,done:string}} s étape
 * @param {Set<string>} fired événements déjà joués
 * @returns {boolean}
 */
export const stepVisible = (s, fired) => (!s.from || fired.has(s.from)) && !fired.has(s.done);

/**
 * Étapes du panneau : les visibles, les plus récentes d'abord (dernière de la liste en premier), trois au plus.
 * @param {{id:string,text:string,from?:string,done:string}[]} steps étapes du niveau
 * @param {Set<string>} fired événements déjà joués
 * @returns {{id:string,text:string,from?:string,done:string}[]}
 */
export function panelSteps(steps, fired) {
  return steps.filter((s) => stepVisible(s, fired)).reverse().slice(0, STEPS.panel);
}

/**
 * Étapes qui se rendent visibles quand l'événement `ev` a lieu (ou dès le début avec `ev` vide).
 * @param {{id:string,text:string,from?:string,done:string}[]} steps étapes du niveau
 * @param {string} ev événement qui vient d'avoir lieu ('' pour le début de la mission)
 * @param {Set<string>} fired événements déjà joués, `ev` compris
 * @returns {{id:string,text:string,from?:string,done:string}[]}
 */
export const unlockedBy = (steps, ev, fired) => steps.filter((s) => (ev ? s.from === ev : !s.from) && !fired.has(s.done));

/**
 * Ligne système qui annonce les étapes devenues disponibles, composée à partir de `steps` : « Étapes : a ; b ».
 * Si elle dépasse `STEPS.line` caractères, on garde les premières étapes (les plus utiles) qui tiennent.
 * @param {{text:string}[]} list étapes devenues disponibles
 * @returns {string} la ligne, ou une chaîne vide s'il n'y a rien à dire
 */
export function systemLine(list) {
  const head = list.length > 1 ? 'Étapes : ' : 'Étape : ';
  let out = '';
  for (const s of list) {
    const next = out ? out + ' ; ' + s.text : head + s.text;
    if (next.length > STEPS.line) break;
    out = next;
  }
  if (!out && list.length) out = (head + list[0].text).slice(0, STEPS.line);
  return out;
}
