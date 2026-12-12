/**
 * @file Cartes-titres et caméra guidée : règles pures des scènes qui figent le jeu (SCN02).
 *
 * Rôle : une seule définition de la durée d'une carte-titre (4 s), du temps de trajet et de pause de la caméra guidée, de la file des scènes
 * à jouer l'une après l'autre, et du pas de simulation d'une scène en cours. Le jeu (main.js) fige la simulation et refuse les ordres tant qu'une scène est en cours.
 * Utilisé par : main.js (boucle de jeu, touche de saut, fin de mission), tests/cinema.test.js.
 * Comment : module pur, sans DOM ni Three.js. Les durées sont en secondes de temps réel (la simulation est figée, le temps de jeu n'avance pas).
 * Manipule : des scènes `{id, lines, card?, cam?}` (voir level.js) et un état de lecture `{kind, id, t, from, i, hold, pts, total}`.
 */
import { lineDuration } from './dialog.js';

/**
 * Réglages des scènes figées : carte-titre de 4 s, 1,2 s de trajet entre deux points de la caméra guidée, 3 s de pause au moins par point
 * (plus si les répliques de la scène durent plus longtemps), 6 points au plus.
 */
export const CINEMA = { cardT: 4, travel: 1.2, hold: 3, maxPts: 6 };

/**
 * Genre d'une scène : carte-titre, caméra guidée ou simple dialogue (le jeu continue).
 * @param {any} scene scène du niveau
 * @returns {'card'|'cam'|'talk'}
 */
export const sceneKind = (scene) => (scene && scene.card === true ? 'card' : scene && Array.isArray(scene.cam) && scene.cam.length ? 'cam' : 'talk');

/**
 * Texte d'une carte-titre : les répliques de la scène, une par ligne, sans le nom du locuteur.
 * @param {any} scene scène du niveau
 * @returns {string}
 */
export const cardText = (scene) => (scene.lines || []).map((l) => l.text).join('\n');

/**
 * Temps de pause de la caméra sur chaque point : `CINEMA.hold`, ou plus quand les répliques de la scène durent plus longtemps que tous les points réunis.
 * @param {any} scene scène à caméra guidée
 * @returns {number} secondes
 */
export function holdOf(scene) {
  const n = Math.max(1, (scene.cam || []).length), talk = (scene.lines || []).reduce((s, l) => s + lineDuration(l), 0);
  return Math.max(CINEMA.hold, (talk - n * CINEMA.travel) / n);
}

/**
 * Durée totale d'une scène figée, en secondes.
 * @param {any} scene scène du niveau
 * @returns {number} 0 pour un simple dialogue
 */
export function sceneLength(scene) {
  const k = sceneKind(scene);
  if (k === 'card') return CINEMA.cardT;
  if (k === 'cam') return scene.cam.length * (CINEMA.travel + holdOf(scene));
  return 0;
}

/**
 * Démarre la lecture d'une scène figée.
 * @param {any} scene scène à carte-titre ou à caméra guidée
 * @param {{x:number,z:number}} from position de la caméra au départ
 * @returns {any} état de lecture
 */
export function cinemaStart(scene, from) {
  return { kind: sceneKind(scene), id: scene.id, t: 0, i: 0, from: { x: from.x, z: from.z }, hold: holdOf(scene), pts: (scene.cam || []).map((p) => ({ x: p[0], z: p[1] })), total: sceneLength(scene) };
}

/**
 * Fait avancer une scène figée : la carte dure `CINEMA.cardT` ; la caméra guidée va au point suivant (trajet doux) puis y reste, dans l'ordre des points.
 * @param {any} c état de lecture (modifié)
 * @param {number} dt temps écoulé, en secondes de temps réel
 * @param {boolean} [skip] vrai si le joueur passe la scène
 * @returns {{done:boolean, cam:{x:number,z:number}|null}} fin de la scène, et position voulue de la caméra (null pour une carte)
 */
export function cinemaStep(c, dt, skip = false) {
  c.t += dt;
  if (skip || c.t >= c.total) { c.t = c.total; return { done: true, cam: c.pts.length ? c.pts[c.pts.length - 1] : null }; }
  if (c.kind === 'card') return { done: false, cam: null };
  const seg = CINEMA.travel + c.hold, i = Math.min(c.pts.length - 1, Math.floor(c.t / seg)), u = c.t - i * seg, a = i ? c.pts[i - 1] : c.from, b = c.pts[i];
  c.i = i;
  const k = Math.min(1, u / CINEMA.travel), e = k * k * (3 - 2 * k);
  return { done: false, cam: { x: a.x + (b.x - a.x) * e, z: a.z + (b.z - a.z) * e } };
}

/**
 * File des scènes figées à jouer l'une après l'autre.
 * @returns {{list:any[], cur:any|null}} file vide
 */
export const createQueue = () => ({ list: [], cur: null });

/**
 * Indique si une scène figée est en cours ou en attente.
 * @param {{list:any[], cur:any|null}} q file
 * @returns {boolean}
 */
export const busy = (q) => !!q.cur || q.list.length > 0;
