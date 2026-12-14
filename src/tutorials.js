/**
 * @file Règles des parchemins tutoriels (UI13).
 * Les parchemins se ramassent au contact, se lisent en pause et leur événement persiste dans les sauvegardes.
 */
export const PARCHEMIN = Object.freeze({ max: 8, maxId: 6, maxTitle: 30, maxChars: 280, reach: 2, eventPrefix: 'parchemin_' });

/** Nettoie un titre de parchemin en une ligne, avec la limite de caractères de l'éditeur. */
export function cleanScrollTitle(value) {
  return String(value == null ? '' : value).replace(/\s+/g, ' ').trim().slice(0, PARCHEMIN.maxTitle);
}

/** Nettoie le corps sans supprimer les retours à la ligne utiles, puis applique la limite du prompt. */
export function cleanScrollText(value) {
  return String(value == null ? '' : value)
    .replace(/\r\n?/g, '\n')
    .replace(/[\t ]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, PARCHEMIN.maxChars);
}

/** Événement de ramassage. La limite d'identifiant garantit EV_MAX = 16 caractères. */
export const scrollEvent = (id) => PARCHEMIN.eventPrefix + String(id || '').slice(0, PARCHEMIN.maxId);

/**
 * Un héros peut ramasser un parchemin au contact s'il est libre, vivant, déverrouillé et à portée.
 * @param {{active?:boolean,dead?:boolean,locked?:boolean,lock?:boolean,state?:string}|null} hero héros candidat
 * @param {number} distance distance au sol en mètres
 * @param {boolean} collected vrai si déjà ramassé
 */
export function canCollectScroll(hero, distance, collected = false) {
  return !!hero && !collected && hero.active === true && !hero.dead
    && !hero.locked && !hero.lock && (hero.state == null || hero.state === 'free')
    && Number.isFinite(distance) && distance <= PARCHEMIN.reach;
}

/**
 * Remplace les marqueurs dynamiques de touche par leur affectation courante.
 * @param {string} text texte éditorial
 * @param {Record<string,string[]>} keymap carte courante
 * @param {(map:Record<string,string[]>,action:string)=>string} describe description localisée d'une action
 */
export function resolveScrollKeys(text, keymap, describe) {
  return String(text || '').replace(/\{touche:([a-zA-Z0-9_-]+)\}/g, (_all, action) => describe(keymap, action));
}
