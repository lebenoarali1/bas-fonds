/**
 * @file Sauvegardes de partie : dix emplacements et une sauvegarde rapide, enregistrés dans le navigateur.
 *
 * Rôle : décrire ce qu'est un instantané de partie (niveau, héros, gardes, PNJ, déclencheurs, caméra, vitesse), le valider
 * quand il vient du stockage (donnée non fiable), et gérer les emplacements : lister, lire, écrire, effacer, retrouver le plus récent.
 * Utilisé par : main.js (prise et application d'un instantané, touches de sauvegarde rapide), ui.js (écran Sauvegardes, bouton Continuer), tests/saves.test.js.
 * Comment : module pur, sans three.js. Un instantané est un objet JSON simple ; il ne contient que des nombres, des booléens et des textes bornés.
 * Le niveau y est désigné par sa clé (récif ou grotte), ses paramètres de génération (la graine suffit à le refaire) ou, pour un niveau
 * enregistré ou venu de l'éditeur, par son contenu complet normalisé, pour que la sauvegarde survive à sa suppression. Un stockage refusé
 * (plein, bloqué) donne `{ ok: false, error }`, jamais une exception.
 * Manipule : la clé `saves` de store.js (un objet { identifiant d'emplacement: instantané }), des niveaux au format de level.js.
 */

import { store } from './store.js';
import { genParams, normalizeLevel, evName, BUILTIN_LEVELS } from './level.js';
import { cleanLine } from './dialog.js';
import { LV_H } from './rules.js';

/** Hauteur d'étage historique des sauvegardes créées avant le passage à 6 m. */
export const LEGACY_LV_H = 8;
/**
 * Recale l'altitude sauvegardée si le héros était posé sur un palier historique.
 * Une altitude différente du palier historique est conservée pour ne pas interrompre un transit.
 * @param {number} alt altitude sauvegardée
 * @param {number} level niveau entier sauvegardé
 * @returns {number} altitude recalée ou altitude en transit conservée
 */
export function rebaseSavedAltitude(alt, level) {
  return Math.abs(alt - level * LEGACY_LV_H) <= 0.05 ? level * LV_H : alt;
}

/** Version du format d'instantané : une version inconnue est ignorée. */
export const SAVE_VERSION = 1;
/** Nombre d'emplacements numérotés. */
export const SLOTS = 10;
/** Identifiant de l'emplacement de la sauvegarde rapide. */
export const QUICK = 'q';
/** Tous les identifiants d'emplacement : la sauvegarde rapide, puis 1 à 10. */
export const SLOT_IDS = [QUICK, ...Array.from({ length: SLOTS }, (_, i) => String(i + 1))];
/** Taille maximale de la vignette (texte data:image/jpeg), en caractères. */
export const THUMB_MAX = 40000;
/** Bornes de sécurité sur les listes d'un instantané. */
export const LIMITS = { heroes: 4, enemies: 80, npcs: 40, triggers: 40, queue: 40, props: 30, hunters: 12, vision: 8, lines: 22 };

/**
 * Un identifiant d'emplacement est-il valide ?
 * @param {any} id identifiant candidat
 * @returns {boolean}
 */
export const isSlot = (id) => typeof id === 'string' && SLOT_IDS.includes(id);

/**
 * Nombre fini borné, sinon la valeur par défaut.
 * @param {any} v valeur candidate
 * @param {number} def valeur par défaut
 * @param {number} lo minimum
 * @param {number} hi maximum
 * @returns {number}
 */
const num = (v, def, lo, hi) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : def);
/** Position d'un monde : de quoi tenir dans n'importe quelle carte, quelle que soit sa taille. */
const COORD = 600;
/**
 * Point [x, z] valide ou null.
 * @param {any} p candidat
 * @returns {number[]|null}
 */
const pt = (p) => (Array.isArray(p) && p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]) ? [Math.round(p[0] * 1000) / 1000, Math.round(p[1] * 1000) / 1000] : null);
/** Arrondi à trois décimales : un instantané reste court. */
const r3 = (v) => Math.round(v * 1000) / 1000;

/**
 * Désignation du niveau d'une sauvegarde, validée.
 * @param {any} raw candidat
 * @returns {{kind:'builtin'|'gen'|'custom', key?:string, gen?:any, data?:any, name:string}|null}
 */
function cleanLevelRef(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const name = typeof raw.name === 'string' ? raw.name.slice(0, 60) : '';
  if (raw.kind === 'builtin' && typeof raw.key === 'string' && Object.prototype.hasOwnProperty.call(BUILTIN_LEVELS, raw.key)) return { kind: 'builtin', key: raw.key, name };
  if (raw.kind === 'gen' && raw.gen && typeof raw.gen === 'object') return { kind: 'gen', gen: genParams(raw.gen), name };
  if (raw.kind === 'custom' && raw.data && typeof raw.data === 'object') return { kind: 'custom', data: normalizeLevel(raw.data), name };
  return null;
}

/**
 * Instantané nettoyé : seuls les champs connus, bornés, aux bons types. Renvoie null si l'essentiel manque.
 * @param {any} raw instantané candidat (donnée non fiable)
 * @returns {any|null} instantané sûr, ou null
 */
export function cleanSnapshot(raw) {
  if (!raw || typeof raw !== 'object' || raw.v !== SAVE_VERSION) return null;
  const level = cleanLevelRef(raw.level); if (!level) return null;
  const heroes = (Array.isArray(raw.heroes) ? raw.heroes : []).slice(0, LIMITS.heroes).map((h) => {
    const o = h && typeof h === 'object' ? h : {};
    const q = (Array.isArray(o.q) ? o.q : []).slice(0, LIMITS.queue).map(pt).filter(Boolean);
    return {
      a: !!o.a, d: !!o.d, lk: !!o.lk, nt: !!o.nt, w: o.w === 'wounded' ? 'wounded' : 'free', rt: r3(num(o.rt, 0, 0, 10)), x: r3(num(o.x, 0, -COORD, COORD)), z: r3(num(o.z, 0, -COORD, COORD)), yaw: r3(num(o.yaw, 0, -100, 100)),
      alt: r3(num(o.alt, 0, -50, 400)), lvl: Math.round(num(o.lvl, 0, 0, 4)), lvT: r3(num(o.lvT, 0, 0, 1000)), ad: !!o.ad, run: !!o.run, seen: r3(num(o.seen, 0, 0, 10)),
      tg: pt(o.tg), q,
      // v2 : recharge de la compétence et action sur un objet en cours (index de l'objet, temps accumulé)
      cd: r3(num(o.cd, 0, 0, 120)), pa: Array.isArray(o.pa) && Number.isFinite(o.pa[0]) && Number.isFinite(o.pa[1]) ? [Math.round(num(o.pa[0], 0, 0, LIMITS.props - 1)), r3(num(o.pa[1], 0, 0, 60))] : null,
      // pose d'un héros mort : hauteur et angles de son modèle, pour le retrouver là où il flotte
      gy: r3(num(o.gy, 0, -50, 400)), gp: r3(num(o.gp, 0, -10, 10)), gr: r3(num(o.gr, 0, -10, 10)),
    };
  });
  if (!heroes.length || !heroes.some((h) => h.a)) return null;
  const enemies = (Array.isArray(raw.enemies) ? raw.enemies : []).slice(0, LIMITS.enemies).map((e) => {
    const o = e && typeof e === 'object' ? e : {};
    return { k: typeof o.k === 'string' ? o.k.slice(0, 20) : '', x: r3(num(o.x, 0, -COORD, COORD)), z: r3(num(o.z, 0, -COORD, COORD)), h: r3(num(o.h, 0, -100, 100)), yaw: r3(num(o.yaw, 0, -100, 100)), scan: r3(num(o.scan, 0, -10, 10)), al: r3(num(o.al, 0, 0, 10)), ga: r3(num(o.ga, o.al > 0 ? 1 : 0, 0, 1)), pi: Math.round(num(o.pi, 0, 0, 100)), pw: r3(num(o.pw, 0, 0, 60)), pt: r3(num(o.pt, 0, 0, 1e6)) };
  });
  const npcs = (Array.isArray(raw.npcs) ? raw.npcs : []).slice(0, LIMITS.npcs).map((n) => {
    const o = n && typeof n === 'object' ? n : {};
    return { li: Math.round(num(o.li, 0, 0, 1000)), x: r3(num(o.x, 0, -COORD, COORD)), z: r3(num(o.z, 0, -COORD, COORD)), yaw: r3(num(o.yaw, 0, -100, 100)), wp: Math.round(num(o.wp, 0, 0, 100)) };
  });
  // v2 : épisode de renforts, renforts en vie, effets de vision, répliques en attente (absents d'une ancienne sauvegarde : valeurs vides)
  const rr = raw.rf && typeof raw.rf === 'object' ? raw.rf : {};
  const rf = { p: ['idle', 'wait', 'live'].includes(rr.p) ? rr.p : 'idle', t: r3(num(rr.t, 0, 0, 600)), f: pt(rr.f), s: !!rr.s, n: Math.round(num(rr.n, 0, 0, 1000)) };
  const hn = (Array.isArray(raw.hn) ? raw.hn : []).slice(0, LIMITS.hunters).map((e) => {
    const o = e && typeof e === 'object' ? e : {};
    return { x: r3(num(o.x, 0, -COORD, COORD)), z: r3(num(o.z, 0, -COORD, COORD)), h: r3(num(o.h, 0, -100, 100)), yaw: r3(num(o.yaw, 0, -100, 100)), al: r3(num(o.al, 0, 0, 10)), ga: r3(num(o.ga, 0, 0, 1)), rt: pt(o.rt), iv: pt(o.iv) };
  });
  const vf = (Array.isArray(raw.vf) ? raw.vf : []).slice(0, LIMITS.vision).map((e) => {
    const o = e && typeof e === 'object' ? e : {};
    return { g: typeof o.g === 'string' ? o.g.slice(0, 12) : '', f: r3(num(o.f, 1, 0, 3)), l: r3(num(o.l, 0, 0, 120)) };
  }).filter((e) => e.l > 0);
  const dl = (Array.isArray(raw.dl) ? raw.dl : []).slice(0, LIMITS.lines).map(cleanLine).filter(Boolean);
  // Dialogue de mission le plus récent, à distinguer des messages de zone et des cartes-titres.
  const ld = (Array.isArray(raw.ld) ? raw.ld : []).slice(0, 8).map(cleanLine).filter(Boolean);
  const cam = raw.cam && typeof raw.cam === 'object' ? raw.cam : {};
  const thumb = typeof raw.thumb === 'string' && raw.thumb.startsWith('data:image/jpeg;base64,') && raw.thumb.length <= THUMB_MAX ? raw.thumb : '';
  return {
    v: SAVE_VERSION, t: num(raw.t, 0, 0, 1e14), thumb, level,
    diff: ['facile', 'normal', 'difficile'].includes(raw.diff) ? raw.diff : 'normal', speed: Math.round(num(raw.speed, 1, 0, 3)),
    time: r3(num(raw.time, 0, 0, 1e7)), alerts: Math.round(num(raw.alerts, 0, 0, 1e6)), maxLvl: Math.round(num(raw.maxLvl, 0, 0, 4)), sel: Math.round(num(raw.sel, 0, 0, 3)), cap: Math.round(num(raw.cap, 0, 0, 1e6)),
    heroes, enemies, npcs, rf, hn, vf, dl, ld,
    trig: (Array.isArray(raw.trig) ? raw.trig : []).slice(0, LIMITS.triggers).map((b) => !!b), ev: (Array.isArray(raw.ev) ? raw.ev : []).filter((n) => typeof n === 'string').slice(0, 80).map(evName).filter(Boolean), alarm: r3(num(raw.alarm, 0, 0, 60)), pr: (Array.isArray(raw.pr) ? raw.pr : []).slice(0, LIMITS.props).map((b) => (b ? 1 : 0)),
    cam: { tx: r3(num(cam.tx, 0, -COORD, COORD)), tz: r3(num(cam.tz, 0, -COORD, COORD)), yawT: r3(num(cam.yawT, 0, -100, 100)), pitch: r3(num(cam.pitch, 0.95, 0.2, 1.5)), dist: r3(num(cam.dist, 42, 10, 400)) },
  };
}

/**
 * Lit tous les emplacements, chacun nettoyé (un instantané abîmé devient un emplacement vide).
 * @returns {Record<string, any>} instantanés par identifiant d'emplacement
 */
function readAll() {
  const raw = store.get('saves', {}), out = /** @type {Record<string, any>} */ ({});
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  SLOT_IDS.forEach((id) => { const s = cleanSnapshot(raw[id]); if (s) out[id] = s; });
  return out;
}

/**
 * Tous les emplacements dans l'ordre : sauvegarde rapide, puis 1 à 10 ; `snap` vaut null si l'emplacement est vide.
 * @returns {{id:string, snap:any|null}[]}
 */
export function listSaves() { const all = readAll(); return SLOT_IDS.map((id) => ({ id, snap: all[id] || null })); }

/**
 * Instantané d'un emplacement.
 * @param {string} id identifiant d'emplacement
 * @returns {any|null} instantané, ou null si l'emplacement est vide ou inconnu
 */
export function getSave(id) { return isSlot(id) ? readAll()[id] || null : null; }

/**
 * Écrit un instantané dans un emplacement, en remplaçant ce qui s'y trouvait.
 * @param {string} id identifiant d'emplacement
 * @param {any} snap instantané (nettoyé avant l'écriture)
 * @returns {{ok:boolean, error:string|null}}
 */
export function putSave(id, snap) {
  if (!isSlot(id)) return { ok: false, error: 'Emplacement inconnu' };
  const s = cleanSnapshot(snap); if (!s) return { ok: false, error: 'Instantané invalide' };
  const all = readAll(); all[id] = s;
  return store.set('saves', all) ? { ok: true, error: null } : { ok: false, error: 'Le navigateur refuse l\'enregistrement (stockage plein ou bloqué)' };
}

/**
 * Vide un emplacement.
 * @param {string} id identifiant d'emplacement
 * @returns {boolean} faux si l'emplacement est inconnu ou si le stockage refuse
 */
export function deleteSave(id) {
  if (!isSlot(id)) return false;
  const all = readAll(); delete all[id];
  return store.set('saves', all);
}

/**
 * Emplacement le plus récemment écrit (celui du bouton Continuer).
 * @returns {{id:string, snap:any}|null} null si rien n'est enregistré
 */
export function latestSave() {
  let best = null;
  listSaves().forEach((e) => { if (e.snap && (!best || e.snap.t > best.snap.t)) best = e; });
  return best;
}

/**
 * Durée en texte : « 3 min 12 s » ou « 45 s ».
 * @param {number} sec secondes
 * @returns {string}
 */
export function fmtTime(sec) { const s = Math.max(0, Math.floor(sec)), m = Math.floor(s / 60); return m ? m + ' min ' + String(s % 60).padStart(2, '0') + ' s' : s + ' s'; }

/**
 * Libellé court d'une sauvegarde pour l'écran des emplacements.
 * @param {any} snap instantané nettoyé
 * @returns {{title:string, detail:string}} carte jouée, puis temps, héros en vie, alertes et difficulté
 */
export function describeSave(snap) {
  const team = snap.heroes.filter((/** @type {any} */ h) => h.a), alive = team.filter((/** @type {any} */ h) => !h.d && h.w !== 'wounded').length;
  return {
    title: snap.level.name || (snap.level.kind === 'builtin' ? (snap.level.key === 'grotte' ? 'Grande grotte' : snap.level.key === 'bagne' ? 'Mission 1' : 'Grand récif') : 'Carte'),
    detail: fmtTime(snap.time) + ' · ' + alive + ' héros sur ' + team.length + ' · ' + snap.alerts + ' alerte' + (snap.alerts > 1 ? 's' : '') + ' · ' + snap.diff,
  };
}
