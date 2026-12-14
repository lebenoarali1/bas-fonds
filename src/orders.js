/**
 * @file Ordres donnés en pause, exécutés à la reprise (TPS03), et lancement synchronisé (TPS04).
 *
 * Rôle : tenir la file d'ordres de chaque héros pendant la pause (touche 0) et la vider au lancement, tous les héros au même instant.
 * Utilisé par : main.js (mise en file au clic et à la compétence, lancement à la reprise, marqueurs numérotés), tests/orders.test.js.
 * Comment : fonctions pures sur un tableau de files (une file par héros) ; la file ne contient que des ordres simples, de deux genres :
 * `move` (aller en un point), `skill` (compétence) et `use` (utiliser un objet par son identifiant).
 * Chaque file garde ORDERS.max ordres au plus, dont ORDERS.skillMax compétence : la recharge n'avance pas en pause, une deuxième compétence
 * ne pourrait jamais partir. `launch` retire le premier ordre de chaque file et les date tous du même instant : c'est le départ synchronisé.
 * Les ordres suivants partent un par un, dès que le héros a fini le précédent (le moteur appelle `takeNext`). Aucun décalage entre héros
 * dans cette première phase. Les files ne sont pas enregistrées avec la partie et sont vidées à chaque chargement et à chaque départ.
 * Manipule : un tableau de files d'ordres (`Order[][]`), jamais le moteur ni le DOM.
 */

/** Réglages des files : ordres au plus par héros, dont compétences au plus. */
export const ORDERS = { max: 3, skillMax: 1 };

/** Bornes des coordonnées acceptées, en mètres (la carte fait au plus 400 m de côté, centrée sur 0). */
const COORD_MAX = 1000;

/**
 * @typedef {{ k: 'move', x: number, z: number, run: boolean }} MoveOrder aller en (x, z), en courant si `run`
 * @typedef {{ k: 'skill', x: number | null, z: number | null }} SkillOrder compétence du héros, visée en (x, z), ou sans visée (null)
 * @typedef {{ k: 'use', id: string, x: number, z: number }} UseOrder utilisation d'un objet
 * @typedef {MoveOrder | SkillOrder | UseOrder} Order
 * @typedef {{ i: number, o: Order, t: number }} Start un départ : héros, ordre, instant (temps de jeu)
 */

/**
 * Crée les files vides, une par héros.
 * @param {number} [n] nombre de héros
 * @returns {Order[][]}
 */
export function createOrders(n = 4) { return Array.from({ length: n }, () => []); }

/**
 * Remet un ordre sous forme valide, ou le refuse : genre connu, coordonnées finies et bornées, `run` booléen.
 * @param {any} o ordre brut
 * @returns {Order | null}
 */
export function cleanOrder(o) {
  if (!o || typeof o !== 'object') return null;
  const ok = (v) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= COORD_MAX;
  if (o.k === 'move') return ok(o.x) && ok(o.z) ? { k: 'move', x: o.x, z: o.z, run: !!o.run } : null;
  if (o.k === 'skill') {
    if (o.x == null && o.z == null) return { k: 'skill', x: null, z: null };
    return ok(o.x) && ok(o.z) ? { k: 'skill', x: o.x, z: o.z } : null;
  }
  if (o.k === 'use') {
    const id = typeof o.id === 'string' ? o.id.trim().slice(0, 24) : '';
    return id && ok(o.x) && ok(o.z) ? { k: 'use', id, x: o.x, z: o.z } : null;
  }
  return null;
}

/**
 * Nombre d'ordres en file d'un héros, ou de tous les héros.
 * @param {Order[][]} q files
 * @param {number} [i] héros ; sans argument, le total
 * @returns {number}
 */
export function count(q, i) { return i == null ? q.reduce((s, l) => s + l.length, 0) : (q[i] ? q[i].length : 0); }

/**
 * Met un ordre en file d'un héros, s'il y a de la place et si l'ordre est valide.
 * @param {Order[][]} q files, modifiées en place
 * @param {number} i index du héros
 * @param {any} order ordre brut
 * @returns {{ ok: boolean, why: '' | 'hero' | 'bad' | 'full' | 'skill', n: number }} `n` est le rang de l'ordre (1 à ORDERS.max) quand il est accepté
 */
export function enqueue(q, i, order) {
  const l = q[i]; if (!l) return { ok: false, why: 'hero', n: 0 };
  const o = cleanOrder(order); if (!o) return { ok: false, why: 'bad', n: l.length };
  if (l.length >= ORDERS.max) return { ok: false, why: 'full', n: l.length };
  if (o.k === 'skill' && l.filter((x) => x.k === 'skill').length >= ORDERS.skillMax) return { ok: false, why: 'skill', n: l.length };
  l.push(o); return { ok: true, why: '', n: l.length };
}

/**
 * Vide la file d'un héros.
 * @param {Order[][]} q files
 * @param {number} i index du héros
 * @returns {number} nombre d'ordres retirés
 */
export function clearHero(q, i) { const n = count(q, i); if (q[i]) q[i].length = 0; return n; }

/**
 * Vide toutes les files.
 * @param {Order[][]} q files
 * @returns {number} nombre d'ordres retirés
 */
export function clearAll(q) { let n = 0; q.forEach((_, i) => { n += clearHero(q, i); }); return n; }

/**
 * Retire et renvoie le prochain ordre d'un héros.
 * @param {Order[][]} q files
 * @param {number} i index du héros
 * @returns {Order | null} null si la file est vide
 */
export function takeNext(q, i) { return (q[i] && q[i].shift()) || null; }

/**
 * Lancement synchronisé : retire le premier ordre de chaque file non vide et les date tous du même instant.
 * @param {Order[][]} q files, modifiées en place
 * @param {number} t instant du lancement (temps de jeu, en secondes)
 * @returns {{ t: number, starts: Start[] }} les départs, dans l'ordre des héros
 */
export function launch(q, t) {
  /** @type {Start[]} */
  const starts = [];
  q.forEach((l, i) => { const o = l.shift(); if (o) starts.push({ i, o, t }); });
  return { t, starts };
}

/**
 * Écart de départ entre les héros d'un lancement : le plus grand instant moins le plus petit (0 pour un seul départ ou aucun).
 * @param {Start[]} starts départs
 * @returns {number} secondes
 */
export function startGap(starts) { return starts.length < 2 ? 0 : Math.max(...starts.map((s) => s.t)) - Math.min(...starts.map((s) => s.t)); }

/**
 * Marqueurs à dessiner : un par ordre en file, numéroté à partir de 1 pour chaque héros.
 * @param {Order[][]} q files
 * @returns {{ i: number, n: number, o: Order }[]}
 */
export function markers(q) { return q.flatMap((l, i) => l.map((o, k) => ({ i, n: k + 1, o }))); }

/**
 * Texte court d'un ordre pour le journal : « aller en (x, z) », « courir en (x, z) » ou « compétence ».
 * @param {Order} o ordre
 * @returns {string}
 */
export function describe(o) {
  if (o.k === 'skill') return o.x == null ? 'compétence' : 'compétence en (' + Math.round(o.x) + ', ' + Math.round(/** @type {number} */ (o.z)) + ')';
  if (o.k === 'use') return 'utiliser ' + o.id;
  return (o.run ? 'courir' : 'aller') + ' en (' + Math.round(o.x) + ', ' + Math.round(o.z) + ')';
}
