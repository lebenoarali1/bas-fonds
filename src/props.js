/**
 * @file Objets interactifs, herses et héros enfermés : règles pures (v2, lot 5).
 *
 * Rôle : dire ce qu'est un objet interactif (clé, levier, cage, registre, râtelier, filet, herse, lanterne, treuil, lampe), qui peut s'en servir,
 * combien de temps dure l'action, comment une herse s'ouvre et se ferme, et quand elle se ferme à l'alerte.
 * Utilisé par : level.js (nettoyage du champ `props`, validation), main.js (interaction, herses, alerte), editor.js (palette Interactifs), tests/props.test.js.
 * Comment : module pur, sans three.js ni navigateur. Chaque règle est ici une seule fois, sous forme de fonction ou de constante nommée ; le moteur et les tests l'appellent.
 * Manipule : des objets `prop` du format de niveau (`{id, k, x, z, ...}`), des identifiants de héros, des altitudes en mètres, des événements déjà émis.
 */
import { LV_H } from './rules.js';

/** Types d'objets interactifs. */
export const PROP_KINDS = ['cle', 'levier', 'cage', 'registre', 'ratelier', 'filet', 'herse', 'lanterne', 'treuil', 'lampe', 'caserne', 'parchemin'];
/** Noms affichés des types. */
export const PROP_NAMES = { cle: 'Clé', levier: 'Levier', cage: 'Cage', registre: 'Registre', ratelier: 'Râtelier', filet: 'Filet', herse: 'Herse', lanterne: 'Lanterne', treuil: 'Treuil', lampe: 'Lampe', caserne: 'Caserne', parchemin: 'Parchemin' };
/** Durée d'action par défaut en secondes (hypothèse provisoire, à fixer en jouant), un paramètre `t` de chaque objet la remplace. */
export const PROP_T = { cle: 2, levier: 2, cage: 3, registre: 4, ratelier: 3, filet: 3, herse: 4, lanterne: 2, treuil: 3, lampe: 3, caserne: 3, parchemin: 1 };
/** Types qui n'ont pas d'action de joueur : on ne clique pas dessus (la lanterne s'éteint par un effet de vision, le filet se relève par le secours ; la lampe du phare, elle, s'actionne). */
export const PROP_INERT = ['lanterne', 'filet', 'caserne', 'parchemin'];
/** Types qui démarrent à l'état « open » (allumés) quand `st` est absent ; tous les autres démarrent « closed ». */
export const PROP_LIT = ['lanterne', 'caserne', 'parchemin'];
/** Géométrie des casernes du Bagne : rayon 3 m par défaut, réglable de 2 à 6 m, hauteur fixe de 9 m. */
export const CASERNE = Object.freeze({ radius: 3, minRadius: 2, maxRadius: 6, height: 9 });
/** Noms affichés des héros. */
export const HERO_NAMES = { murene: 'Murène', crabe: 'Crabe', calamar: 'Calamar', seiche: 'Seiche' };
/** Niveau d'altitude maximal de chaque héros (plafonds de la v2 : Crabe 1, Seiche 2, Calamar 3, Murène 4). */
export const HERO_LV_MAX = { murene: 4, crabe: 1, calamar: 3, seiche: 2 };
/**
 * Constantes de réglage (hypothèses, valeurs de la spécification quand elle en donne une) :
 * `reach` distance à l'objet pour agir (2 m) ; `moveT` ouverture ou fermeture d'une herse (3 s) ; `closeT` idem à l'alerte ; `reopenT` délai de réouverture après le retour au calme (8 s) ;
 * `retryT` délai entre deux essais de fermeture quand un héros est trop près (1 s) ; `nearR` distance du segment qui empêche la fermeture (2 m) ; `msgMax` longueur d'un refus ;
 * `ceiling` hauteur d'une herse à drapeau plafond, au dessus de tous les niveaux ; `stand` distance où le héros s'arrête devant l'objet.
 */
export const PROP_RULES = { reach: 2, moveT: 3, closeT: 3, reopenT: 8, retryT: 1, nearR: 2, msgMax: 60, ceiling: 99, stand: 1.2 };
/** Paramètres de ciblage accessibles pour les objets interactifs (ACT19). */
export const ACT = Object.freeze({ hoverPx: 28, heroPx: 24, autoHero: true });

/** Plafonds du format : nombre d'objets, de liaisons `opens` par objet. */
export const PROP_LIMITS = { props: 30, opens: 6, hMax: 32, wMin: 0.5, wMax: 12, tMin: 0.5, tMax: 30 };

/**
 * État de départ d'un objet : celui du champ `st`, sinon celui du type (lanterne allumée, tout le reste fermé : la lampe du phare est éteinte jusqu'à ce qu'on l'actionne).
 * @param {{k:string, st?:string}} p objet
 * @returns {'open'|'closed'}
 */
export const propStart = (p) => (p.st === 'open' || p.st === 'closed' ? p.st : PROP_LIT.includes(p.k) ? 'open' : 'closed');

/**
 * Durée d'action d'un objet : son champ `t`, sinon la valeur du type.
 * @param {{k:string, t?:number}} p objet
 * @returns {number} secondes
 */
export const propDuration = (p) => (typeof p.t === 'number' && p.t > 0 ? p.t : PROP_T[p.k] || 3);

/**
 * Verbe de l'action, pour le journal et l'info bulle : Dérober (râtelier), Actionner (levier, treuil, herse), Trancher (cage réservée à Murène), Forcer (cage réservée à Crabe), Lire (registre), Ouvrir (autres cages).
 * @param {{k:string, who?:string[]}} p objet
 * @returns {string}
 */
export function actionLabel(p) {
  if (p.k === 'ratelier' || p.k === 'cle') return 'Dérober';
  if (p.k === 'registre') return 'Lire';
  if (p.k === 'lampe') return 'Allumer';
  if (p.k === 'cage') return p.who && p.who.length === 1 && p.who[0] === 'murene' ? 'Trancher' : p.who && p.who.length === 1 && p.who[0] === 'crabe' ? 'Forcer' : 'Ouvrir';
  if (p.k === 'herse' && p.who && p.who.length === 1 && p.who[0] === 'crabe') return 'Forcer';
  return 'Actionner';
}

/**
 * Altitude minimale pour un niveau minimal : LV_H × niveau − 0,5 m (la même règle que celle des obstacles).
 * @param {number} lv niveau minimal de 0 à 4
 * @returns {number} mètres
 */
export const altNeeded = (lv) => lv * LV_H - 0.5;

/**
 * Un héros peut-il se servir de l'objet maintenant ? Refus dans cet ordre : objet inerte ou déjà fait, héros non autorisé, événement préalable manquant (`need`), altitude réelle trop basse.
 * Le message de refus fait 60 caractères au plus.
 * @param {{k:string, who?:string[], lv?:number, need?:string}} p objet
 * @param {string} heroId identifiant du héros (`murene`, `crabe`, `calamar`, `seiche`)
 * @param {number} alt altitude réelle du héros en mètres
 * @param {{has:(n:string)=>boolean}} fired événements déjà émis
 * @param {'open'|'closed'} st état actuel de l'objet
 * @returns {{ok:boolean, msg:string}}
 */
export function canUse(p, heroId, alt, fired, st) {
  const no = (/** @type {string} */ m) => ({ ok: false, msg: m.slice(0, PROP_RULES.msgMax) });
  if (PROP_INERT.includes(p.k)) return no('Rien à faire ici');
  if (st === 'open') return no(p.k === 'herse' ? 'Déjà ouverte' : 'Déjà fait');
  if (p.who && p.who.length && !p.who.includes(heroId)) return no('Réservé : ' + p.who.map((h) => HERO_NAMES[/** @type {'murene'} */ (h)] || h).join(' ou '));
  if (p.need && !fired.has(p.need)) return no('Il manque quelque chose pour y arriver');
  if (p.lv && alt < altNeeded(p.lv)) return no('Trop bas : niveau ' + p.lv + ' requis');
  return { ok: true, msg: '' };
}

/**
 * Fait avancer la progression d'une action : à `dur` secondes elle est finie.
 * @param {number} t progression en secondes
 * @param {number} dur durée de l'action
 * @param {number} dt temps de jeu écoulé
 * @returns {{t:number, done:boolean, frac:number}}
 */
export function useStep(t, dur, dt) {
  const n = t + dt; return { t: Math.min(n, dur), done: n >= dur, frac: Math.min(1, n / dur) };
}

/**
 * Avance l'ouverture ou la fermeture d'une herse. `anim` va de 0 (ouverte) à 1 (fermée) ; le déplacement complet prend `PROP_RULES.moveT` secondes.
 * @param {number} anim position actuelle
 * @param {boolean} closed vrai si la herse doit se fermer
 * @param {number} dt temps de jeu écoulé
 * @returns {number} nouvelle position
 */
export function herseStep(anim, closed, dt) {
  const d = dt / PROP_RULES.moveT;
  return closed ? Math.min(1, anim + d) : Math.max(0, anim - d);
}

/**
 * État lisible d'une herse selon sa position : ouverte (0), fermée (1) ou en mouvement.
 * @param {number} anim position de 0 à 1
 * @returns {'open'|'closed'|'moving'}
 */
export const herseState = (anim) => (anim <= 0 ? 'open' : anim >= 1 ? 'closed' : 'moving');

/**
 * Hauteur de blocage d'une herse : 0 ouverte (elle ne bloque rien), sinon sa hauteur `h`, ou le plafond si elle porte le drapeau `full` (elle arrête alors tous les niveaux, Murène au niveau 4 comprise).
 * Une herse en mouvement bloque déjà, y compris pendant l'ouverture, jusqu'à ce qu'elle soit entièrement ouverte.
 * @param {{h?:number, full?:boolean}} p herse
 * @param {number} anim position de 0 à 1
 * @returns {number} mètres
 */
export const herseTop = (p, anim) => (anim <= 0 ? 0 : p.full ? PROP_RULES.ceiling : (p.h || 28));

/**
 * Distance d'un point à un segment, dans le plan (x, z).
 * @param {number} px point
 * @param {number} pz point
 * @param {number} ax début du segment
 * @param {number} az début du segment
 * @param {number} bx fin du segment
 * @param {number} bz fin du segment
 * @returns {number}
 */
export function segDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2));
  return Math.hypot(px - ax - dx * t, pz - az - dz * t);
}

/**
 * Herse à fermer quand un garde passe en alerte : la herse marquée `alert`, ouverte, la plus proche du garde.
 * @param {{k:string, alert?:boolean, x:number, z:number, x2?:number, z2?:number}[]} props objets du niveau
 * @param {number[]} anims position de chaque objet (0 ouvert), même ordre que `props`
 * @param {number} gx garde, x
 * @param {number} gz garde, z
 * @returns {number} index dans `props`, ou -1 s'il n'y en a pas
 */
export function herseToClose(props, anims, gx, gz) {
  let best = -1, bd = Infinity;
  props.forEach((p, i) => {
    if (p.k !== 'herse' || !p.alert) return;
    const d = segDist(gx, gz, p.x, p.z, p.x2 ?? p.x, p.z2 ?? p.z);
    if (d < bd) { bd = d; best = i; }
  });
  return best >= 0 && anims[best] <= 0 ? best : -1;
}

/**
 * Décision de fermeture d'une herse demandée par l'alerte : si un héros est à moins de `nearR` du segment, on attend `retryT` puis on réessaie ; sinon on ferme.
 * @param {number} retry temps restant avant le prochain essai (0 : essayer maintenant)
 * @param {boolean} heroNear vrai si un héros est trop près du segment
 * @param {number} dt temps de jeu écoulé
 * @returns {{close:boolean, retry:number}}
 */
export function closeDecision(retry, heroNear, dt) {
  const r = retry - dt;
  if (r > 0) return { close: false, retry: r };
  if (heroNear) return { close: false, retry: PROP_RULES.retryT };
  return { close: true, retry: 0 };
}

/**
 * Compte le temps calme (aucun garde en alerte) : il repart à zéro dès qu'un garde est en alerte.
 * @param {number} calmT temps calme déjà écoulé
 * @param {boolean} alerted vrai si au moins un garde est en alerte ou si l'alarme sonne
 * @param {number} dt temps de jeu écoulé
 * @returns {number}
 */
export const calmStep = (calmT, alerted, dt) => (alerted ? 0 : calmT + dt);

/**
 * Les herses fermées par l'alerte se rouvrent-elles ? Oui quand le calme dure depuis `reopenT` secondes.
 * @param {number} calmT temps calme écoulé
 * @returns {boolean}
 */
export const reopenDue = (calmT) => calmT >= PROP_RULES.reopenT;
