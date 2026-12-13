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
export const CINEMA = { cardT: 4, travel: 1.2, hold: 3, maxPts: 6, doubleTap: 0.4 };

/**
 * Genre d'une scène : carte-titre, caméra guidée ou simple dialogue (le jeu continue).
 * @param {any} scene scène du niveau
 * @returns {'card'|'cam'|'talk'}
 */
export const sceneKind = (scene) => (scene && scene.card === true ? 'card' : scene && Array.isArray(scene.cam) && scene.cam.length ? 'cam' : 'talk');

/**
 * Une scène de dialogue simple fige-t-elle le monde (SCN03) ? Oui dès qu'une réplique a un locuteur, sauf si la scène porte `live: true` ou si l'option « Pause pendant les dialogues » est coupée.
 * Les affiches sans locuteur (who null) ne figent rien.
 * @param {any} scene scène du niveau
 * @param {boolean} pauseOpt réglage « Pause pendant les dialogues »
 * @returns {boolean}
 */
export const talkFreezes = (scene, pauseOpt) => !!pauseOpt && sceneKind(scene) === 'talk' && scene.live !== true && (scene.lines || []).some((l) => !!l.who && l.who !== 'avis');

/**
 * Instants de début de chaque réplique d'une scène parlée, et durée totale (somme des durées de réplique).
 * @param {any} scene scène du niveau
 * @returns {{starts:number[], total:number}}
 */
export function talkPlan(scene) {
  const starts = []; let t = 0;
  (scene.lines || []).forEach((l) => { starts.push(t); t += lineDuration(l); });
  return { starts, total: t };
}

/**
 * Indice de la réplique en cours à l'instant t d'une scène parlée.
 * @param {number[]} starts instants de début
 * @param {number} t temps écoulé
 * @returns {number}
 */
export function lineAt(starts, t) { let i = 0; for (let k = 0; k < starts.length; k++) if (t >= starts[k] - 1e-9) i = k; return i; }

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
 * Durée d'une scène figée, parlée comprise (SCN03).
 * @param {any} scene scène du niveau
 * @param {boolean} frozen vrai si la scène de dialogue simple est figée
 * @returns {number}
 */
export function lengthOf(scene, frozen) {
  return frozen && sceneKind(scene) === 'talk' ? talkPlan(scene).total : sceneLength(scene);
}

/**
 * Démarre la lecture d'une scène figée.
 * @param {any} scene scène à carte-titre, à caméra guidée ou parlée figée
 * @param {{x:number,z:number}} from position de la caméra au départ
 * @param {boolean} [frozenTalk] vrai pour une scène de dialogue simple figée (SCN03)
 * @returns {any} état de lecture
 */
export function cinemaStart(scene, from, frozenTalk = false) {
  const plan = frozenTalk && sceneKind(scene) === 'talk' ? talkPlan(scene) : null;
  return { kind: sceneKind(scene), id: scene.id, t: 0, i: plan ? -1 : 0, from: { x: from.x, z: from.z }, hold: holdOf(scene), pts: (scene.cam || []).map((p) => ({ x: p[0], z: p[1] })), total: plan ? plan.total : sceneLength(scene), lines: plan ? scene.lines : null, starts: plan ? plan.starts : null, a: { x: from.x, z: from.z }, b: { x: from.x, z: from.z }, t0: 0, garde: scene.garde || null };
}

/**
 * Fait avancer une scène figée : la carte dure `CINEMA.cardT` ; la caméra guidée va au point suivant (trajet doux) puis y reste, dans l'ordre des points.
 * @param {any} c état de lecture (modifié)
 * @param {number} dt temps écoulé, en secondes de temps réel
 * @param {boolean} [skip] vrai si le joueur passe la scène
 * @param {(who:string|null, garde:number[]|null)=>{x:number,z:number}|null} [locate] position du locuteur, pour une scène parlée figée : la caméra glisse jusqu'à lui à chaque réplique
 * @returns {{done:boolean, cam:{x:number,z:number}|null}} fin de la scène, et position voulue de la caméra (null pour une carte)
 */
export function cinemaStep(c, dt, skip = false, locate = undefined) {
  c.t += dt;
  if (c.lines && !skip && c.t < c.total) {
    const i = lineAt(c.starts, c.t);
    if (i !== c.i) {
      c.i = i; c.a = c.cur || c.from; c.t0 = c.starts[i];
      const p = locate ? locate(c.lines[i].who, c.garde) : null; if (p) c.b = { x: p.x, z: p.z };
    }
    const k = Math.min(1, (c.t - c.t0) / CINEMA.travel), e = k * k * (3 - 2 * k);
    c.cur = { x: c.a.x + (c.b.x - c.a.x) * e, z: c.a.z + (c.b.z - c.a.z) * e };
    return { done: false, cam: c.cur };
  }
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
