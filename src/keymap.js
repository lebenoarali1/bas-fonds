/**
 * @file Gestion des touches : actions, valeurs par défaut, détection et réaffectation.
 *
 * Rôle : décrire chaque action du jeu (monter, descendre, pause, contours des PNJ, etc.) avec ses touches par défaut,
 * retrouver l'action d'une touche pressée et permettre de réaffecter les touches sans doublon.
 * Utilisé par : main.js (détection des touches), ui.js (écran des commandes et textes d'aide), tests/keymap.test.js.
 * Comment : module pur, sans DOM ni three.js. Une touche est un jeton texte `code:KeyH` ou `key:+`, une carte associe action et jetons.
 * Manipule : la liste ACTIONS et des cartes de touches (objets simples) ; l'enregistrement est fait par store.js.
 */

export const ACTIONS = [
  { id: 'climb', label: 'Monter', group: 'Altitude', def: ['code:Space'] },
  { id: 'dive', label: 'Redescendre d\'un niveau', group: 'Altitude', def: ['code:KeyB'] },
  { id: 'pause', label: 'Pause', group: 'Temps', def: ['code:Digit0', 'code:Numpad0'] },
  { id: 'speed1', label: 'Vitesse 1', group: 'Temps', def: ['code:Digit1', 'code:Numpad1'] },
  { id: 'speed2', label: 'Vitesse 2', group: 'Temps', def: ['code:Digit2', 'code:Numpad2'] },
  { id: 'speed3', label: 'Vitesse 3', group: 'Temps', def: ['code:Digit3', 'code:Numpad3'] },
  { id: 'zoomOut', label: 'Dézoomer', group: 'Caméra', def: ['key:-', 'key:_'], byKey: true },
  { id: 'zoomIn', label: 'Zoomer', group: 'Caméra', def: ['key:+', 'key:='], byKey: true },
  { id: 'zones', label: 'Zones de détection, toutes', group: 'Aide au jeu', def: ['code:KeyV'] },
  { id: 'highlight', label: 'Contours des PNJ', group: 'Aide au jeu', def: ['code:KeyH'] },
  { id: 'lastDialog', label: 'Relire le dernier dialogue', group: 'Aide au jeu', def: ['code:KeyJ'] },
  { id: 'nextHero', label: 'Héros suivant', group: 'Héros', def: ['code:Tab'] },
  { id: 'skill', label: 'Compétence du héros choisi', group: 'Héros', def: ['code:KeyE'] },
  { id: 'skip', label: 'Passer la carte-titre ou la scène', group: 'Temps', def: ['code:Enter'] },
  { id: 'launch', label: 'Lancer les ordres en file (en pause)', group: 'Temps', def: ['code:KeyL'] },
  { id: 'clearOrders', label: 'Vider les ordres en file', group: 'Temps', def: ['code:Backspace'] },
  { id: 'hero1', label: 'Héros 1', group: 'Héros', def: ['code:F1'] },
  { id: 'hero2', label: 'Héros 2', group: 'Héros', def: ['code:F2'] },
  { id: 'hero3', label: 'Héros 3', group: 'Héros', def: ['code:F3'] },
  { id: 'hero4', label: 'Héros 4', group: 'Héros', def: ['code:F4'] },
  { id: 'quicksave', label: 'Sauvegarde rapide', group: 'Sauvegarde', def: ['code:F6'] },
  { id: 'quickload', label: 'Chargement rapide', group: 'Sauvegarde', def: ['code:F7'] },
  { id: 'debug', label: 'Panneau de debug', group: 'Outils', def: ['code:F9'] },
  { id: 'mute', label: 'Couper le son', group: 'Outils', def: ['code:KeyM'] },
];

/** Commandes à la souris, non modifiables. */
export const FIXED = [
  ['Marcher', 'Clic sur le fond marin'],
  ['Courir', 'Double clic'],
  ['Sélectionner un héros', 'Clic sur le héros ou sa carte'],
  ['Afficher ou masquer la zone d\'un garde', 'Clic sur le garde'],
  ['Déplacer la vue', 'Glisser, flèches du clavier, ou clic sur la minicarte'],
  ['Zoom', 'Molette ou pincement'],
  ['Menu de pause', 'Échap'],
];

/**
 * Table des touches par défaut : une liste de jetons par action.
 * @returns {Record<string,string[]>}
 */
export const defaultMap = () => Object.fromEntries(ACTIONS.map((a) => [a.id, [...a.def]]));

/**
 * Fusionne des touches enregistrées avec les valeurs par défaut ; toute action invalide ou absente garde sa valeur par défaut.
 * @param {any} saved carte enregistrée (données non fiables)
 * @returns {Record<string,string[]>} carte complète action vers jetons
 */
export function mergeMap(saved) {
  const m = defaultMap();
  if (saved && typeof saved === 'object') {
    for (const a of ACTIONS) {
      const v = saved[a.id];
      if (Array.isArray(v) && v.every((t) => typeof t === 'string' && /^(code|key):.+/.test(t))) m[a.id] = [...v];
    }
  }
  return m;
}

/**
 * Une action se détecte-t-elle par le caractère tapé (zoom) plutôt que par la position physique de la touche ?
 * @param {string} id identifiant d'action
 * @returns {boolean}
 */
export const byKeyAction = (id) => !!ACTIONS.find((a) => a.id === id)?.byKey;
/**
 * Jeton d'une touche pressée : `code:KeyX` pour la position physique, `key:x` pour le caractère.
 * @param {{code:string,key:string}} ev évènement clavier
 * @param {boolean} byKey vrai pour utiliser le caractère
 * @returns {string}
 */
export const tokenOf = (ev, byKey) => (byKey ? 'key:' + ev.key : 'code:' + ev.code);

/**
 * Retrouve l'action déclenchée par un évènement clavier.
 * @param {Record<string,string[]>} map carte action vers jetons
 * @param {{code:string,key:string}} ev évènement clavier
 * @returns {string|null} identifiant de l'action, ou null si la touche n'est affectée à rien
 */
export function matchAction(map, ev) {
  for (const id of Object.keys(map)) {
    for (const t of map[id]) {
      if (t.startsWith('code:') ? ev.code === t.slice(5) : ev.key === t.slice(4)) return id;
    }
  }
  return null;
}

/**
 * Affecte une touche à une action et la retire des autres actions qui l'utilisaient.
 * @param {Record<string,string[]>} map carte de départ (non modifiée)
 * @param {string} id action à réaffecter
 * @param {string} token jeton de la touche, par exemple `code:KeyH`
 * @returns {{map: Record<string,string[]>, displaced: string[]}} nouvelle carte et liste des actions qui ont perdu leur touche
 */
export function rebind(map, id, token) {
  const m = {};
  const displaced = [];
  for (const k of Object.keys(map)) {
    if (k === id) { m[k] = [token]; continue; }
    m[k] = map[k].filter((t) => t !== token);
    if (m[k].length !== map[k].length) displaced.push(k);
  }
  return { map: m, displaced };
}

const NAMES = {
  'code:Space': 'Espace', 'code:Tab': 'Tab', 'code:Escape': 'Échap', 'code:Enter': 'Entrée', 'code:Backspace': 'Retour arrière',
  'code:ArrowUp': 'Flèche haut', 'code:ArrowDown': 'Flèche bas', 'code:ArrowLeft': 'Flèche gauche', 'code:ArrowRight': 'Flèche droite',
  'key:-': 'moins', 'key:_': 'tiret bas', 'key:+': 'plus', 'key:=': 'égal', 'code:NumpadAdd': 'Pavé plus', 'code:NumpadSubtract': 'Pavé moins',
};
/**
 * Nom lisible d'un jeton de touche, en français.
 * @param {string} token jeton code: ou key:
 * @returns {string}
 */
export function labelOf(token) {
  if (NAMES[token]) return NAMES[token];
  if (token.startsWith('code:')) {
    const c = token.slice(5);
    if (/^Key[A-Z]$/.test(c)) return c.slice(3);
    if (/^Digit\d$/.test(c)) return c.slice(5);
    if (/^Numpad\d$/.test(c)) return 'Pavé ' + c.slice(6);
    return c;
  }
  return token.slice(4);
}
/**
 * Noms des touches d'une action, séparés par « ou ».
 * @param {Record<string,string[]>} map table des touches
 * @param {string} id identifiant d'action
 * @returns {string}
 */
export const describe = (map, id) => (map[id] || []).map(labelOf).join(' ou ') || 'Non affecté';
