/**
 * @file Dialogues de mission : répliques avec locuteur, file d'attente, durée d'affichage.
 *
 * Rôle : une seule définition des locuteurs (les quatre héros, Lampion, un garde, un avis impérial), de la limite de longueur d'une réplique,
 * de la file de répliques et du temps d'affichage de chacune. Le jeu (main.js) y pousse les répliques d'une scène et lit la réplique courante.
 * Utilisé par : level.js (nettoyage des répliques d'un fichier), main.js (boucle d'affichage), ui.js (boîte de dialogue), editor.js (compteur de caractères), tests/dialog.test.js.
 * Comment : module pur, sans DOM ni Three.js. Les durées sont en secondes de temps réel (le dialogue ne dépend pas de la vitesse du jeu et ne le met jamais en pause).
 * Manipule : des répliques `{who, text}` où `who` est l'identifiant d'un locuteur ou null (message sans locuteur).
 */

/**
 * Les locuteurs : nom affiché, couleur de la pastille et du nom, initiale du portrait (première version : une pastille de la couleur du locuteur avec son initiale).
 * @type {Record<string,{name:string,css:string,ini:string}>}
 */
export const SPEAKERS = {
  murene: { name: 'Murène', css: '#6fcf7a', ini: 'M' },
  crabe: { name: 'Crabe', css: '#f0693a', ini: 'C' },
  calamar: { name: 'Calamar', css: '#e06fb0', ini: 'C' },
  seiche: { name: 'Seiche', css: '#e9c46a', ini: 'S' },
  lampion: { name: 'Lampion', css: '#ffcf5a', ini: 'L' },
  garde: { name: 'Garde', css: '#ff8a6e', ini: 'G' },
  avis: { name: 'Avis', css: '#c9d3d9', ini: 'A' },
};
/** Identifiants de locuteur valides, dans l'ordre d'affichage des listes de l'éditeur. */
export const SPEAKER_IDS = Object.keys(SPEAKERS);
/**
 * Réglages des dialogues (hypothèses à régler en jouant) : 100 caractères au plus par réplique, nom du locuteur et deux caractères de séparation compris ;
 * 6 répliques en file ; 2,5 s au moins plus 0,06 s par caractère ; 16 répliques de débordement gardées en attente quand une scène est plus longue que la file.
 */
export const DIALOG = { maxChars: 100, queue: 6, base: 2.5, perChar: 0.06, overflow: 16 };

/**
 * Nombre de caractères que la réplique occupe à l'écran : le nom du locuteur, deux caractères de séparation et le texte.
 * @param {string|null} who identifiant de locuteur ou null
 * @param {string} text texte de la réplique
 * @returns {number}
 */
export const lineChars = (who, text) => (who && SPEAKERS[who] ? SPEAKERS[who].name.length + 2 : 0) + text.length;
/**
 * Nombre de caractères de texte qu'un locuteur peut encore dire : DIALOG.maxChars moins son nom et la séparation.
 * @param {string|null} who identifiant de locuteur ou null
 * @returns {number}
 */
export const textRoom = (who) => DIALOG.maxChars - (who && SPEAKERS[who] ? SPEAKERS[who].name.length + 2 : 0);
/**
 * Nettoie une réplique lue d'un fichier ou de l'éditeur : locuteur inconnu ou absent devient null, texte réduit à une ligne, tronqué pour tenir en DIALOG.maxChars caractères.
 * @param {any} raw réplique brute
 * @returns {{who:string|null,text:string}|null} réplique propre, ou null si elle n'a pas de texte
 */
export function cleanLine(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const who = typeof raw.who === 'string' && SPEAKERS[raw.who] ? raw.who : null;
  const text = String(raw.text == null ? '' : raw.text).replace(/\s+/g, ' ').trim().slice(0, textRoom(who));
  return text ? { who, text } : null;
}
/**
 * Durée d'affichage d'une réplique : DIALOG.base secondes plus DIALOG.perChar par caractère affiché.
 * @param {{who:string|null,text:string}} line réplique
 * @returns {number} secondes
 */
export const lineDuration = (line) => DIALOG.base + DIALOG.perChar * lineChars(line.who, line.text);

/**
 * Crée la file de dialogue : on y pousse les répliques d'une scène, `step(dt)` les fait défiler l'une après l'autre.
 * La file garde DIALOG.queue répliques au plus ; ce qui dépasse attend dans un débordement (DIALOG.overflow répliques) et entre dans la file à mesure qu'elle se vide.
 * @returns {{skip:()=>void, push:(lines:{who:string|null,text:string}[])=>number, step:(dt:number)=>{who:string|null,text:string}|null, clear:()=>void, readonly current:{who:string|null,text:string}|null, readonly pending:number, readonly shown:{who:string|null,text:string}[], readonly remaining:{who:string|null,text:string}[]}}
 */
export function createDialog() {
  /** @type {{who:string|null,text:string}|null} */ let cur = null;
  let t = 0, dur = 0;
  /** @type {{who:string|null,text:string}[]} */ const queue = [];
  /** @type {{who:string|null,text:string}[]} */ const later = [];
  /** @type {{who:string|null,text:string}[]} */ const shown = [];
  /** Passe la réplique suivante à l'affichage, si la file n'est pas vide. */
  const next = () => {
    while (queue.length < DIALOG.queue && later.length) queue.push(/** @type {any} */ (later.shift()));
    cur = queue.shift() || null; t = 0; dur = cur ? lineDuration(cur) : 0;
    if (cur) shown.push(cur);
  };
  return {
    /**
     * Met des répliques en file.
     * @param {{who:string|null,text:string}[]} lines répliques déjà nettoyées
     * @returns {number} nombre de répliques gardées
     */
    push(lines) {
      let n = 0;
      for (const l of lines) {
        if (queue.length < DIALOG.queue && !later.length) { queue.push(l); n++; } else if (later.length < DIALOG.overflow) { later.push(l); n++; }
      }
      return n;
    },
    /**
     * Fait avancer le temps réel écoulé et renvoie la réplique à afficher (null s'il n'y en a pas).
     * @param {number} dt secondes réelles écoulées
     * @returns {{who:string|null,text:string}|null}
     */
    step(dt) {
      if (cur) { t += dt; if (t >= dur) cur = null; }
      if (!cur) next();
      return cur;
    },
    clear() { cur = null; queue.length = 0; later.length = 0; t = 0; dur = 0; },
    /** Passe la réplique à l'affichage : la suivante vient au prochain pas (touche Entrée pendant une scène figée). */
    skip() { cur = null; },
    get current() { return cur; },
    get pending() { return queue.length + later.length; },
    /** Répliques restantes : celle qui s'affiche, puis la file, puis le débordement (pour une sauvegarde). */
    get remaining() { return [...(cur ? [cur] : []), ...queue, ...later]; },
    get shown() { return shown; },
  };
}
