/**
 * @file Format de niveau, niveau par défaut, générateur et validation.
 *
 * Rôle : définir ce qu'est un niveau (objet JSON `sls-level`, version 1, positions en mètres, axes x et z au sol) et tout ce qui le concerne :
 * création, nettoyage de données non fiables, relief (dont les bosses infranchissables, zones dangereuses comme les coraux), zones, accessibilité, validation, niveau par défaut et génération aléatoire à graine.
 * Utilisé par : main.js (chargement, relief, zones), editor.js (édition et validation), store.js (paramètres du générateur),
 * levels-store.js (niveaux enregistrés), ui.js (écran de sélection), tests/level.test.js. Les objets interactifs (`props`) et les départs par héros (`heroStarts`)
 * sont nettoyés ici avec les règles de props.js ; les points d'apparition (`spawns`), le coût de l'alerte (`alertCost`), les groupes (`grp`) et le PNJ `lampion`
 * suivent alertcost.js.
 * Comment : module pur, sans three.js ni navigateur, donc testable avec node --test. normalizeLevel accepte tout ce qui arrive
 * (fichier, stockage) et ne renvoie qu'un niveau valide aux limites imposées par LIMITS.
 * Manipule : des objets niveau (terrain, objets, gardes, sonars, PNJ, zones, déclencheurs), des nombres au hasard à graine (mulberry32).
 */

import { fixedLevelOf, isSky } from './species.js';
import { TAU, clamp, smooth, mulberry32 } from './math.js';
import { LV_H } from './rules.js';
import { cleanLine } from './dialog.js';
import { PROP_KINDS, PROP_LIT, PROP_T, PROP_LIMITS, CASERNE, HERO_LV_MAX, propStart } from './props.js';
import { PARCHEMIN, cleanScrollTitle, cleanScrollText, scrollEvent } from './tutorials.js';
import { bagneData } from './mission1.js';
import { ALERT_COST, SPAWN_LIMIT, alertCostOf } from './alertcost.js';

export { clamp, smooth, mulberry32 };

export const FORMAT = 'sls-level';
export const VERSION = 1;
export const SIZES = { S: 70, M: 90, L: 110 };
export const SIZE_NAMES = { S: 'Petite', M: 'Moyenne', L: 'Grande' };
export const ENEMY_KINDS = ['baudroie', 'requin', 'homard', 'globe', 'baleine'];
export const OBJECT_KINDS = ['pillar', 'bommie', 'arch', 'wall', 'toit'];
/** Limites d'un objet mur : épaisseur et hauteur en mètres, et largeur minimale d'une porte (avertissement wall-gap en dessous). */
export const WALL = { wMin: 2, wMax: 12, hMin: 2, hMax: 32, gap: 3 };
/**
 * Limites d'un objet `toit` (NIV25) : rectangle centré en (x, z), dessous de LV_H à 4 niveaux, au pas d'un demi-niveau.
 * Un toit ne bloque pas la marche : il ferme le passage par le haut (voir `levelCeiling`).
 */
export const ROOF = { sMin: 4, sMax: 80, yMin: LV_H, yMax: 4 * LV_H, yStep: LV_H / 2, yDef: 1.5 * LV_H, th: 2 };
/**
 * Formes de corail que l'on peut poser (champ facultatif `k` d'un objet `bommie`, absent pour la tête ronde d'origine) :
 * `r` multiplie la taille `s` pour donner le rayon d'encombrement, `top` la hauteur au dessus du sol.
 */
export const CORAL = {
  head: { name: 'Tête', r: 1.1, top: 1.6 }, branch: { name: 'Branchu', r: 0.9, top: 1.3 }, table: { name: 'Table', r: 1.3, top: 1.0 },
  brain: { name: 'Cerveau', r: 1.2, top: 0.9 }, fan: { name: 'Éventail', r: 0.9, top: 1.7 }, tube: { name: 'Orgue', r: 0.7, top: 1.4 },
};
export const CORAL_KINDS = Object.keys(CORAL);
/**
 * Équipe de départ d'un niveau : un drapeau par héros (murène, crabe, calamar, seiche). Tous présents quand le niveau ne dit rien.
 * @param {any} L niveau
 * @returns {boolean[]} quatre drapeaux, au moins un vrai
 */
export const teamOf = (L) => (Array.isArray(L && L.team) && L.team.length === 4 && L.team.some(Boolean) ? L.team.map(Boolean) : [true, true, true, true]);
/**
 * Rayon d'encombrement d'un corail posé.
 * @param {{s:number,k?:string}} b corail (objet `bommie`)
 * @returns {number} mètres
 */
export const coralRadius = (b) => b.s * (CORAL[/** @type {keyof typeof CORAL} */ (b.k || 'head')] || CORAL.head).r;
export const ZONE_KINDS = ['kelp', 'reef', 'vent', 'grass', 'rock'];
export const TRIGGER_TYPES = ['msg', 'alarm', 'win', 'hurt'];
/** Ce qu'un événement nommé peut faire (table `events`) : jouer une scène, déverrouiller un héros, ouvrir un objet, couper le coût de l'alerte, faire apparaître un PNJ, appliquer un effet de vision à un groupe de gardes. */
export const EVENT_DO = ['scene', 'unlock', 'open', 'cutcost', 'spawn', 'vision'];
/** Événements émis par le jeu lui même, sans zone ni objet (ils ne sont donc jamais « orphelins » faute d'émetteur) : un héros relevé, capturé ou blessé, la sortie à quatre. */
/** Événements émis par le moteur : `m_apres_crabe` et `c_apres_murene` quand le second des deux est libéré alors que l'autre l'est déjà (NIV26). */
export const SYSTEM_EVENTS = ['secours', 'capture', 'blesse', 'sortie_quatre', 'm_apres_crabe', 'c_apres_murene', 'pouvoir_mirage', 'pouvoir_camo', 'pouvoir_eclair', 'pouvoir_fracas', 'pouvoir_encre', 'trial_seiche', 'trial_murene', 'trial_crabe', 'trial_calamar', 'epreuves_bagne'];
/** Identifiants des quatre héros dans les liaisons d'événements. */
export const HERO_IDS = ['murene', 'crabe', 'calamar', 'seiche'];
/**
 * Noms des événements que le niveau peut émettre : ceux de ses zones de déclenchement (`ev`) et, dans une version ultérieure du format, de ses objets interactifs.
 * @param {any} L niveau normalisé
 * @returns {string[]}
 */
export const emittedEvents = (L) => [
  ...(L.triggers || []).map((t) => t.ev),
  ...(L.props || []).flatMap((p) => [p.ev, ...(p.k === 'parchemin' ? [scrollEvent(p.id)] : [])]),
].filter(Boolean);
/** Longueur maximale d'un nom d'événement (hypothèse : la spécification dit 12 mais nomme `cages_ouvertes`, 14 caractères, voir le rapport v2). */
export const EV_MAX = 16;
/** Longueur maximale d'un identifiant d'objet ou de scène (12, comme la spécification). */
export const ID_MAX = 12;
/**
 * Nettoie un nom ou un identifiant : lettres, chiffres et tiret bas, `max` caractères au plus.
 * @param {any} v valeur brute
 * @param {number} max longueur maximale
 * @returns {string} le nom, ou une chaîne vide s'il est invalide
 */
const cleanName = (v, max) => { const s = String(v == null ? '' : v).trim().slice(0, max); return /^[A-Za-z0-9_]+$/.test(s) ? s : ''; };
/**
 * Nettoie un nom d'événement : 16 caractères au plus (`EV_MAX`), lettres, chiffres et tiret bas.
 * @param {any} v valeur brute
 * @returns {string} le nom, ou une chaîne vide s'il est invalide
 */
export const evName = (v) => cleanName(v, EV_MAX);
/**
 * Nettoie un identifiant d'objet ou de scène : 12 caractères au plus (`ID_MAX`), lettres, chiffres et tiret bas.
 * @param {any} v valeur brute
 * @returns {string} l'identifiant, ou une chaîne vide s'il est invalide
 */
export const idName = (v) => cleanName(v, ID_MAX);
export const NPC_KINDS = ['tortue', 'raie', 'hippo', 'lampion'];
/**
 * Nettoie un nom de groupe de gardes : lettres, chiffres et tiret bas, 8 caractères au plus (vide si rien de valable).
 * @param {any} v valeur brute
 * @returns {string}
 */
export const cleanGrp = (v) => String(v == null ? '' : v).trim().replace(/[^A-Za-z0-9_]/g, '').slice(0, 8);
export const HERO_OFFSETS = [[0, 0], [-3, -1.5], [-1.5, -3.5], [2.5, -2.5]];
export const HERO_R = 0.8;
export const WIN_R = 7;
export const LIMITS = { objects: 160, enemies: 40, sonars: 12, bumps: 300, zones: 60, triggers: 20, npcs: 30, pts: 12, vents: 12, reefs: 24, canyon: 12, faults: 8, rooms: 12, passages: 16, mouths: 4, events: 40, scenes: 24, lines: 8, props: 30, heroStarts: 4, camPts: 6 };
/** Rayon minimal et maximal, en mètres, de la zone dangereuse d'un corail (`hz` d'une tête de corail ; 0 ou absent : corail ordinaire). */
export const HAZARD_MIN = 2, HAZARD_MAX = 16;
/** Rayon de danger minimal ajouté à une falaise intermédiaire couronnée de corail (propriété `hz` d'un objet mur, au pas de 0,5 m). */
export const WALL_HZ_MIN = 0.5;
/** Hauteur de la falaise de bord au-dessus du fond, en mètres : plus haut que le niveau 4 (32 m), donc infranchissable même à la nage. */
export const CLIFF_H = 46;
/** Profondeur du canyon par défaut et bornes réglables dans l'éditeur, en mètres. */
export const DEF_CANYON_DEPTH = 8;
export const CANYON_DEPTH_RANGE = [2, 14];
/** Bornes d'une faille : longueur du couloir et largeur, en mètres. */
export const FAULT_RANGES = { len: [10, 40], wid: [4, 10] };
/** Bornes d'une salle de grotte (demi axes, en mètres) et d'un passage (largeur). */
export const ROOM_RANGES = { r: [10, 60], w: [6, 18] };
/** Largeur d'une bouche de grotte (l'ouverture dans la falaise qui donne sur la mer), en mètres. */
export const MOUTH_RANGES = { w: [8, 30] };

/**
 * Arrondit à deux décimales.
 * @param {number} v nombre
 * @returns {number}
 */
const r2 = (v) => Math.round(v * 100) / 100;
/**
 * Nombre fini ou valeur par défaut.
 * @param {any} v valeur à tester
 * @param {number} [d] valeur de repli
 * @returns {number}
 */
const num = (v, d = 0) => (typeof v === 'number' && isFinite(v) ? v : d);
/**
 * Copie profonde d'un objet JSON.
 * @param {any} o objet sérialisable
 * @returns {any}
 */
const cloneJSON = (o) => JSON.parse(JSON.stringify(o));
export const cloneLevel = cloneJSON;

/**
 * Niveau vide mais valide : relief plat, aucune créature, départ et objectif aux positions par défaut. Définit aussi la forme complète d'un niveau (format sls-level, version 1).
 * @param {string} [name] nom du niveau
 * @returns {any} niveau normalisé
 */
export function emptyLevel(name = 'Nouveau niveau') {
  return {
    format: FORMAT, v: VERSION, name, seed: 1, half: 110,
    terrain: { ox: 0, oz: 0, reefs: [], canyon: [], canyonDepth: DEF_CANYON_DEPTH, faults: [], cave: { rooms: [], passages: [], mouths: [] }, bumps: [] },
    zones: { kelp: [], reef: [], vent: [], grass: [], rock: [] },
    decor: { density: 1 },
    start: { x: -84, z: 66 }, objective: { x: 76, z: -74 },
    vents: [], objects: [], enemies: [], sonars: [], npcs: [], triggers: [],
  };
}

/**
 * Liste, ou liste vide si la valeur n'en est pas une.
 * @param {any} v valeur à tester
 * @returns {any[]}
 */
const arr = (v) => (Array.isArray(v) ? v : []);
/**
 * Point [x, z] arrondi à deux décimales, ou null si les deux nombres ne sont pas valides.
 * @param {any} p point candidat
 * @returns {number[]|null}
 */
const pt2 = (p) => (Array.isArray(p) && p.length >= 2 ? [r2(num(p[0])), r2(num(p[1]))] : null);
/**
 * Nettoie une liste : au plus max éléments, chacun passé par la fonction de nettoyage, les éléments invalides retirés.
 * @param {any} v liste candidate
 * @param {number} n nombre minimal de valeurs d'un élément
 * @param {(p:any)=>any} f fonction de nettoyage
 * @param {number} max longueur maximale
 * @returns {any[]}
 */
const listOf = (v, n, f, max) => arr(v).slice(0, max).map((p) => (Array.isArray(p) && p.length >= n ? f(p) : null)).filter(Boolean);
/**
 * Nettoie une liaison d'événement `{ev, do, ...}` de la table `events` : un nom d'événement valide, une action connue et ses paramètres bornés.
 * Paramètres : `id` (scène, objet ou héros), `n` (indice du PNJ à faire apparaître), `grp`, `f` et `t` (groupe de gardes, facteur de vision de 0 à 3, durée de 0 à 120 s).
 * @param {any} b liaison brute
 * @returns {any} liaison propre, ou null
 */
function cleanBinding(b) {
  if (!b || typeof b !== 'object') return null;
  const ev = evName(b.ev), d = typeof b.do === 'string' ? b.do : '';
  if (!ev || !EVENT_DO.includes(d)) return null;
  if (d === 'scene' || d === 'open') { const id = idName(b.id); return id ? { ev, do: d, id } : null; }
  if (d === 'unlock') return HERO_IDS.includes(b.id) ? { ev, do: d, id: b.id } : null;
  if (d === 'spawn') return { ev, do: d, n: Math.round(clamp(num(b.n, 0), 0, LIMITS.npcs - 1)) };
  if (d === 'vision') return { ev, do: d, grp: cleanGrp(b.grp), f: r2(clamp(num(b.f, 1), 0, 3)), t: r2(clamp(num(b.t, 10), 0, 120)) };
  return { ev, do: d };
}

/**
 * Nettoie un objet quelconque (import de fichier, ancienne version) pour en faire un niveau utilisable : champs manquants complétés, valeurs bornées, listes limitées, baleine forcée au niveau 4.
 * @param {any} src objet à nettoyer
 * @returns {any} niveau complet et valide
 */
export function normalizeLevel(src) {
  const L = emptyLevel(typeof (src && src.name) === 'string' && src.name.trim() ? src.name.trim().slice(0, 60) : 'Niveau importé');
  if (!src || typeof src !== 'object') return L;
  L.seed = Math.floor(num(src.seed, 1)) >>> 0;
  const half = num(src.half, 110); L.half = clamp(Math.round(half), 40, 110);
  const T = src.terrain || {};
  L.terrain.ox = r2(num(T.ox)); L.terrain.oz = r2(num(T.oz));
  L.terrain.reefs = listOf(T.reefs, 5, (p) => [r2(num(p[0])), r2(num(p[1])), r2(clamp(num(p[2], 6), 1, 60)), r2(clamp(num(p[3], 16), 2, 80)), r2(clamp(num(p[4], 1), -6, 6))], LIMITS.reefs);
  L.terrain.reefs.forEach((r) => { if (r[3] <= r[2]) r[3] = r[2] + 1; });
  L.terrain.canyon = listOf(T.canyon, 2, pt2, LIMITS.canyon);
  L.terrain.canyonDepth = r2(clamp(num(T.canyonDepth, DEF_CANYON_DEPTH), CANYON_DEPTH_RANGE[0], CANYON_DEPTH_RANGE[1]));
  L.terrain.faults = listOf(T.faults, 3, (p) => [r2(clamp(num(p[0]), -L.half, L.half)), r2(clamp(num(p[1]), -L.half, L.half)), r2(num(p[2])), r2(clamp(num(p[3], 20), FAULT_RANGES.len[0], FAULT_RANGES.len[1])), r2(clamp(num(p[4], 5), FAULT_RANGES.wid[0], FAULT_RANGES.wid[1]))], LIMITS.faults);
  const C = T.cave || {}, lim = (v) => clamp(num(v), -L.half, L.half);
  L.terrain.cave.rooms = listOf(C.rooms, 4, (p) => [r2(lim(p[0])), r2(lim(p[1])), r2(clamp(num(p[2], 24), ROOM_RANGES.r[0], ROOM_RANGES.r[1])), r2(clamp(num(p[3], 24), ROOM_RANGES.r[0], ROOM_RANGES.r[1])), r2(num(p[4]))], LIMITS.rooms);
  L.terrain.cave.passages = L.terrain.cave.rooms.length ? listOf(C.passages, 4, (p) => [r2(lim(p[0])), r2(lim(p[1])), r2(lim(p[2])), r2(lim(p[3])), r2(clamp(num(p[4], 8), ROOM_RANGES.w[0], ROOM_RANGES.w[1]))], LIMITS.passages) : [];
  L.terrain.cave.mouths = L.terrain.cave.rooms.length ? listOf(C.mouths, 4, (p) => [r2(lim(p[0])), r2(lim(p[1])), r2(num(p[2])), r2(clamp(num(p[3], 14), MOUTH_RANGES.w[0], MOUTH_RANGES.w[1]))], LIMITS.mouths) : [];
  L.terrain.bumps = listOf(T.bumps, 4, (p) => { const b = [r2(num(p[0])), r2(num(p[1])), r2(clamp(num(p[2], 6), 1.5, 40)), r2(clamp(num(p[3], 1), -8, 8))]; if (num(p[4]) > 0 && b[3] > 0) b.push(1); return b; }, LIMITS.bumps);
  const Z = src.zones || {};
  ZONE_KINDS.forEach((k) => { L.zones[k] = listOf(Z[k], 4, (p) => [r2(num(p[0])), r2(num(p[1])), r2(clamp(num(p[2], 10), 3, 60)), r2(clamp(num(p[3], 1), 0.05, 1))], LIMITS.zones); });
  L.decor.density = r2(clamp(num(src.decor && src.decor.density, 1), 0, 2));
  // équipe de départ : quatre drapeaux, au moins un vrai ; absente tant que les quatre héros sont là (anciennes cartes inchangées)
  if (Array.isArray(src.team) && src.team.length === 4 && src.team.every((v) => typeof v === 'boolean') && src.team.some(Boolean) && !src.team.every(Boolean)) L.team = [...src.team];
  const s = src.start || {}, o = src.objective || {};
  L.start = { x: r2(num(s.x, L.start.x)), z: r2(num(s.z, L.start.z)) };
  L.objective = { x: r2(num(o.x, L.objective.x)), z: r2(num(o.z, L.objective.z)) };
  L.vents = listOf(src.vents, 2, pt2, LIMITS.vents);
  L.objects = arr(src.objects).slice(0, LIMITS.objects).map((b) => {
    if (!b || !OBJECT_KINDS.includes(b.t)) return null;
    if (b.t === 'wall') {
      const ax = r2(num(b.ax)), az = r2(num(b.az)), bx = r2(num(b.bx)), bz = r2(num(b.bz));
      if (Math.hypot(bx - ax, bz - az) < 0.5) return null;
      const whz = num(b.hz, 0) > 0 ? r2(clamp(Math.round(num(b.hz) * 2) / 2, WALL_HZ_MIN, HAZARD_MAX)) : 0;
      return { t: 'wall', x: r2((ax + bx) / 2), z: r2((az + bz) / 2), ax, az, bx, bz, w: r2(clamp(num(b.w, 8), WALL.wMin, WALL.wMax)), h: r2(clamp(num(b.h, 12), WALL.hMin, WALL.hMax)), yaw: r2(Math.atan2(bz - az, bx - ax)), ...(whz ? { hz: whz } : {}) };
    }
    if (b.t === 'toit') return { t: 'toit', x: r2(num(b.x)), z: r2(num(b.z)), w: r2(clamp(num(b.w, 16), ROOF.sMin, ROOF.sMax)), d: r2(clamp(num(b.d, 16), ROOF.sMin, ROOF.sMax)), y: clamp(Math.round(num(b.y, ROOF.yDef) / ROOF.yStep) * ROOF.yStep, ROOF.yMin, ROOF.yMax) };
    const x = r2(num(b.x)), z = r2(num(b.z)), yaw = r2(num(b.yaw));
    if (b.t === 'pillar') return { t: 'pillar', x, z, r: r2(clamp(num(b.r, 2), 0.6, 6)), h: r2(clamp(num(b.h, 7), 2, 16)), yaw };
    if (b.t === 'bommie') { const hz = num(b.hz, 0) > 0 ? r2(clamp(num(b.hz), HAZARD_MIN, HAZARD_MAX)) : 0; return { t: 'bommie', x, z, s: r2(clamp(num(b.s, 2), 0.6, 6)), sy: r2(clamp(num(b.sy, 1), 0.5, 1.6)), yaw, ...(CORAL_KINDS.includes(b.k) && b.k !== 'head' ? { k: b.k } : {}), ...(hz ? { hz } : {}) }; }
    return { t: 'arch', x, z, s: r2(clamp(num(b.s, 1.2), 0.6, 2.4)), yaw };
  }).filter(Boolean);
  L.enemies = arr(src.enemies).slice(0, LIMITS.enemies).map((e) => {
    if (!e || !ENEMY_KINDS.includes(e.k)) return null;
    const pts = listOf(e.pts, 2, pt2, LIMITS.pts); if (!pts.length) return null;
    const out = { k: e.k, lv: fixedLevelOf(e.k) ?? clamp(Math.round(num(e.lv)), 0, 4), heading: r2(num(e.heading)), pts: e.k === 'globe' ? [pts[0]] : pts };
    if (typeof e.amp === 'number') out.amp = r2(e.amp); if (e.test) out.test = true;
    const g = cleanGrp(e.grp); if (g) out.grp = g; return out;
  }).filter(Boolean);
  L.sonars = listOf(src.sonars, 2, pt2, LIMITS.sonars);
  L.npcs = arr(src.npcs).slice(0, LIMITS.npcs).map((n) => {
    if (!n || !NPC_KINDS.includes(n.k)) return null;
    const pts = listOf(n.pts, 2, pt2, LIMITS.pts); if (!pts.length) return null;
    const o = { k: n.k, pts: n.k === 'hippo' || n.k === 'lampion' ? [pts[0]] : pts };
    if (n.k === 'lampion') { const h = evName(n.hidden); if (h) o.hidden = h; }
    return o;
  }).filter((n, i, a) => n && (n.k !== 'lampion' || a.findIndex((q) => q && q.k === 'lampion') === i));
  const sp = arr(src.spawns).slice(0, SPAWN_LIMIT).filter((p) => p && typeof p === 'object').map((p) => ({ x: r2(clamp(num(p.x), -L.half, L.half)), z: r2(clamp(num(p.z), -L.half, L.half)) }));
  if (sp.length) L.spawns = sp;
  if (typeof src.alertCost === 'boolean' && src.alertCost !== sp.length > 0) L.alertCost = src.alertCost;
  L.triggers = arr(src.triggers).slice(0, LIMITS.triggers).map((t) => {
    if (!t || !TRIGGER_TYPES.includes(t.t)) return null;
    const o = { t: t.t, x: r2(num(t.x)), z: r2(num(t.z)), r: r2(clamp(num(t.r, 8), 3, 40)), text: String(t.text == null ? '' : t.text).slice(0, 100) };
    const ev = evName(t.ev); if (ev) o.ev = ev;
    const need = evName(t.need); if (need) o.need = need;
    if ((t.t === 'win' || t.t === 'msg') && t.all === true) o.all = true;
    if (t.t === 'hurt') o.hero = HERO_IDS.includes(t.hero) ? t.hero : 'crabe';
    else if (t.t === 'msg' && HERO_IDS.includes(t.hero)) o.hero = t.hero;
    return o;
  }).filter(Boolean);
  const props = arr(src.props).slice(0, LIMITS.props).map((p) => cleanProp(p, L.half)).filter(Boolean); if (props.length) L.props = props;
  const hs = []; arr(src.heroStarts).forEach((e) => {
    if (!e || !HERO_IDS.includes(e.k) || hs.some((q) => q.k === e.k) || hs.length >= LIMITS.heroStarts) return;
    const o = { k: e.k, x: r2(clamp(num(e.x), -L.half, L.half)), z: r2(clamp(num(e.z), -L.half, L.half)) };
    if (e.locked === true) o.locked = true; const lv = Math.round(clamp(num(e.lv), 0, 4)); if (lv && o.locked) o.lv = lv; hs.push(o);
  }); if (hs.length) L.heroStarts = hs;
  const events = arr(src.events).slice(0, LIMITS.events).map(cleanBinding).filter(Boolean); if (events.length) L.events = events;
  const seen = new Set(), scenes = arr(src.scenes).slice(0, LIMITS.scenes).map((s) => {
    const id = s && typeof s === 'object' ? idName(s.id) : ''; if (!id || seen.has(id)) return null; seen.add(id);
    /** @type {any} */ const o = { id, lines: arr(s.lines).slice(0, LIMITS.lines).map(cleanLine).filter(Boolean) };
    if (s.live === true) o.live = true;
    if (Array.isArray(s.garde) && s.garde.length >= 2) o.garde = [r2(clamp(num(s.garde[0]), -L.half, L.half)), r2(clamp(num(s.garde[1]), -L.half, L.half))];
    if (s.card === true) o.card = true;
    else { const cam = listOf(s.cam, 2, pt2, LIMITS.camPts).map((p) => [r2(clamp(p[0], -L.half, L.half)), r2(clamp(p[1], -L.half, L.half))]); if (cam.length) o.cam = cam; }
    return o;
  }).filter(Boolean); if (scenes.length) L.scenes = scenes;
  const sids = new Set(), steps = arr(src.steps).slice(0, 24).map((s) => {
    const id = s && typeof s === 'object' ? idName(s.id) : ''; if (!id || sids.has(id)) return null; sids.add(id);
    const text = typeof s.text === 'string' ? s.text.trim().slice(0, 60) : '', done = evName(s.done); if (!text || !done) return null;
    /** @type {any} */ const o = { id, text, done }; const from = evName(s.from); if (from) o.from = from; return o;
  }).filter(Boolean); if (steps.length) L.steps = steps;
  if (src.gen && typeof src.gen === 'object') L.gen = cloneJSON(src.gen);
  return L;
}

/**
 * Nettoie un objet interactif (champ `props`) : type connu, identifiant de 12 caractères, position dans la carte, champs facultatifs bornés et omis quand ils valent leur défaut.
 * Une herse a en plus un second point, une épaisseur et une hauteur. Les identifiants en double sont gardés (la validation les signale).
 * @param {any} p objet brut
 * @param {number} half demi-côté de la carte
 * @returns {any|null} objet normalisé, ou null s'il est inutilisable
 */
function cleanProp(p, half) {
  if (!p || typeof p !== 'object' || !PROP_KINDS.includes(p.k)) return null;
  const id = idName(p.id); if (!id) return null;
  const lim = (/** @type {any} */ v) => r2(clamp(num(v), -half, half));
  /** @type {any} */ const o = { id, k: p.k, x: lim(p.x), z: lim(p.z) };
  if (p.k === 'caserne') o.r = r2(clamp(num(p.r, CASERNE.radius), CASERNE.minRadius, CASERNE.maxRadius));
  if (p.k === 'parchemin') {
    o.title = cleanScrollTitle(p.title);
    o.text = cleanScrollText(p.text);
  }
  if (p.k === 'herse') {
    o.x2 = lim(p.x2 === undefined ? num(p.x) + 10 : p.x2); o.z2 = lim(p.z2 === undefined ? p.z : p.z2);
    if (Math.hypot(o.x2 - o.x, o.z2 - o.z) < 0.5) return null;
    o.w = r2(clamp(num(p.w, 2), PROP_LIMITS.wMin, PROP_LIMITS.wMax)); o.h = r2(clamp(num(p.h, 28), 2, PROP_LIMITS.hMax));
  }
  const who = HERO_IDS.filter((h) => Array.isArray(p.who) && p.who.includes(h)); if (who.length && who.length < HERO_IDS.length) o.who = who;
  const lv = Math.round(clamp(num(p.lv), 0, 4)); if (lv) o.lv = lv;
  const t = r2(clamp(num(p.t, PROP_T[p.k]), PROP_LIMITS.tMin, PROP_LIMITS.tMax)); if (t !== PROP_T[p.k]) o.t = t;
  if ((p.st === 'open' || p.st === 'closed') && p.st !== (PROP_LIT.includes(p.k) ? 'open' : 'closed')) o.st = p.st;
  const ev = evName(p.ev); if (ev) o.ev = ev;
  const opens = (Array.isArray(p.opens) ? p.opens : []).map(idName).filter((v, i, a) => v && a.indexOf(v) === i).slice(0, PROP_LIMITS.opens); if (opens.length) o.opens = opens;
  const closes = (Array.isArray(p.closes) ? p.closes : []).map(idName).filter((v, i, a) => v && a.indexOf(v) === i).slice(0, PROP_LIMITS.opens); if (closes.length) o.closes = closes;
  if (p.k === 'herse') { if (p.alert === true) o.alert = true; if (p.full === true) o.full = true; }
  const need = evName(p.need); if (need) o.need = need;
  const grp = cleanGrp(p.grp); if (grp) o.grp = grp;
  return o;
}
/**
 * Texte JSON d'un niveau, avec indentation, pour l'export.
 * @param {any} L niveau normalisé
 * @returns {string}
 */
export const serializeLevel = (L) => JSON.stringify(L, null, 1);
/**
 * Lit un texte JSON de niveau : contrôle le format, la version, puis normalise tout.
 * @param {string} text contenu d'un fichier
 * @returns {{level?:any,error?:string}} niveau normalisé ou message d'erreur en français
 */
export function parseLevel(text) {
  let o;
  try { o = JSON.parse(text); } catch (e) { return { level: null, error: 'Fichier illisible : ce n\'est pas du JSON valide.' }; }
  if (!o || typeof o !== 'object') return { level: null, error: 'Fichier vide ou sans niveau.' };
  if (o.format !== FORMAT) return { level: null, error: 'Ce fichier n\'est pas un niveau de Bas Fonds (format attendu : ' + FORMAT + ').' };
  if (!(o.v >= 1) || o.v > VERSION) return { level: null, error: 'Version de niveau non prise en charge : ' + o.v + '.' };
  return { level: normalizeLevel(o), error: null };
}

/**
 * Deux niveaux ont-ils exactement le même contenu une fois normalisés ? Sert à ne pas enregistrer deux fois la même carte à l'import d'un lot.
 * @param {any} a premier niveau
 * @param {any} b second niveau
 * @returns {boolean}
 */
export const sameLevel = (a, b) => JSON.stringify(normalizeLevel(a)) === JSON.stringify(normalizeLevel(b));

/** Identifiant du format d'un fichier qui regroupe plusieurs niveaux (export de toutes les cartes). */
export const BUNDLE_FORMAT = 'sls-levels';

/**
 * Texte JSON d'un lot de niveaux, pour exporter toutes les cartes en un seul fichier.
 * @param {any[]} levels niveaux normalisés
 * @returns {string}
 */
export const serializeBundle = (levels) => JSON.stringify({ format: BUNDLE_FORMAT, v: VERSION, levels }, null, 1);

/**
 * Lit un fichier de niveaux : soit un niveau seul (sls-level), soit un lot (sls-levels). Les niveaux d'un lot qui ne sont pas valides sont ignorés et comptés.
 * @param {string} text contenu d'un fichier
 * @returns {{levels: any[], skipped: number, error: string|null}} niveaux normalisés, nombre d'entrées ignorées, message d'erreur en français
 */
export function parseLevels(text) {
  let o;
  try { o = JSON.parse(text); } catch (e) { return { levels: [], skipped: 0, error: 'Fichier illisible : ce n\'est pas du JSON valide.' }; }
  if (!o || typeof o !== 'object') return { levels: [], skipped: 0, error: 'Fichier vide ou sans niveau.' };
  if (o.format === FORMAT) { const r = parseLevel(text); return { levels: r.level ? [r.level] : [], skipped: 0, error: r.error || null }; }
  if (o.format !== BUNDLE_FORMAT) return { levels: [], skipped: 0, error: 'Ce fichier n\'est pas un niveau de Bas Fonds (formats attendus : ' + FORMAT + ' ou ' + BUNDLE_FORMAT + ').' };
  if (!(o.v >= 1) || o.v > VERSION) return { levels: [], skipped: 0, error: 'Version de fichier non prise en charge : ' + o.v + '.' };
  const list = Array.isArray(o.levels) ? o.levels : [];
  const levels = list.filter((l) => l && typeof l === 'object' && l.format === FORMAT && l.v >= 1 && l.v <= VERSION).map(normalizeLevel);
  return { levels, skipped: list.length - levels.length, error: levels.length ? null : 'Le lot ne contient aucun niveau valide.' };
}

/**
 * Fonction de relief de base : deux sinus croisés qui donnent les grandes ondulations du fond.
 * @param {number} x position
 * @param {number} z position
 * @returns {number}
 */
function nz(x, z) { return Math.sin(x * 0.21 + Math.sin(z * 0.17) * 1.7) * Math.cos(z * 0.19 + Math.sin(x * 0.13) * 1.3); }

/**
 * Géométrie d'une faille [x, z, direction, longueur, largeur] : bouche au bord de la carte, couloir droit vers l'extérieur, salle ronde au fond.
 * @param {number[]} f faille
 * @returns {{x:number,z:number,dx:number,dz:number,len:number,hw:number,ex:number,ez:number,cr:number}} bouche, direction unitaire, demi largeur, centre et rayon de la salle
 */
export function faultGeom(f) {
  const dx = Math.sin(f[2]), dz = Math.cos(f[2]);
  return { x: f[0], z: f[1], dx, dz, len: f[3], hw: f[4] / 2, ex: f[0] + dx * f[3], ez: f[1] + dz * f[3], cr: f[4] / 2 + 3 };
}
/**
 * Distance d'un point à l'axe d'une faille (segment de la bouche au fond).
 * @param {ReturnType<typeof faultGeom>} g faille
 * @param {number} x position
 * @param {number} z position
 * @returns {number} distance en mètres
 */
function distAxis(g, x, z) { const t = clamp((x - g.x) * g.dx + (z - g.z) * g.dz, 0, g.len); return Math.hypot(x - g.x - g.dx * t, z - g.z - g.dz * t); }
/**
 * Distance maximale à laquelle les failles d'un niveau s'enfoncent au delà du bord de la carte.
 * @param {any} L niveau normalisé
 * @returns {number} mètres, 0 s'il n'y a pas de faille
 */
export function faultReach(L) {
  let r = 0;
  (L.terrain.faults || []).forEach((f) => { const g = faultGeom(f); r = Math.max(r, Math.abs(g.ex) + g.cr - L.half, Math.abs(g.ez) + g.cr - L.half); });
  return Math.max(0, r);
}
/** Vrai si le niveau a une grotte (au moins une salle) : la zone praticable n'est alors plus le carré de la carte. */
export const caveOn = (L) => !!(L.terrain.cave && L.terrain.cave.rooms.length);

/**
 * Géométrie d'une bouche de grotte : l'ouverture dans la falaise, au bord de la carte, qui donne sur la mer. Un couloir qui s'évase part du point de la bouche vers l'extérieur, dans la direction (sin lacet, cos lacet) : 0 vers le haut de la carte, 90 degrés vers la droite. La partie dans la carte est un passage ordinaire, tracé à part.
 * @param {number[]} m bouche [x, z, lacet, largeur]
 * @returns {{x:number,z:number,dx:number,dz:number,w:number,segs:number[][]}} point, direction, largeur, et trois capsules [x1, z1, x2, z2, demi largeur] de plus en plus larges
 */
export function mouthGeom(m) {
  const [x, z, yaw, w] = m, dx = Math.sin(yaw), dz = Math.cos(yaw);
  const segs = [[0, 24, w / 2], [24, 48, w * 0.75], [48, 150, w * 1.25]].map(([a, b, hw]) => [x + dx * a, z + dz * a, x + dx * b, z + dz * b, hw]);
  return { x, z, dx, dz, w, segs };
}
/**
 * Rôle de chaque bouche : Entrée pour celle qui est la plus proche du départ, Sortie pour celle qui est la plus proche de l'objectif, Bouche pour les autres.
 * @param {any} L niveau
 * @returns {string[]} un rôle par bouche, dans l'ordre de terrain.cave.mouths
 */
export function mouthRoles(L) {
  const M = (L.terrain.cave && L.terrain.cave.mouths) || [], roles = M.map(() => 'Bouche');
  if (!M.length) return roles;
  const near = (p) => M.reduce((b, m, i) => { const d = Math.hypot(m[0] - p.x, m[1] - p.z); return d < b.d ? { i, d } : b; }, { i: -1, d: 1e9 }), s = near(L.start), o = near(L.objective);
  if (s.i !== o.i) { roles[s.i] = 'Entrée'; roles[o.i] = 'Sortie'; } else roles[s.i] = s.d <= o.d ? 'Entrée' : 'Sortie';
  return roles;
}
/**
 * Fonction distance signée à la zone de base du niveau, sans les failles : négative dedans, nulle au bord, positive dans la roche.
 * Carte carrée : distance de Tchebychev au carré de la carte. Grotte : réunion des salles (ellipses) et des passages (couloirs à bout rond),
 * avec une ondulation douce du bord des salles (pas des passages, dont la largeur doit rester sûre) pour que les parois ne soient pas géométriques. La même fonction sert au relief et aux collisions, donc ils concordent toujours.
 * @param {any} L niveau normalisé
 * @returns {(x:number,z:number)=>number} distance approchée au bord en mètres
 */
export function edgeSD(L) {
  const half = L.half;
  if (!caveOn(L)) return (x, z) => Math.max(Math.abs(x), Math.abs(z)) - half;
  const C = L.terrain.cave;
  const R = C.rooms.map(([x, z, rx, rz, yaw]) => ({ x, z, rx, rz, c: Math.cos(yaw), s: Math.sin(yaw), b: Math.max(rx, rz) + 3, m: Math.min(rx, rz) }));
  const P = C.passages.map(([ax, az, bx, bz, w]) => { const dx = bx - ax, dz = bz - az; return { ax, az, dx, dz, l2: dx * dx + dz * dz || 1, hw: w / 2 }; });
  (C.mouths || []).forEach((m) => mouthGeom(m).segs.forEach(([ax, az, bx, bz, hw]) => { const dx = bx - ax, dz = bz - az; P.push({ ax, az, dx, dz, l2: dx * dx + dz * dz || 1, hw }); }));
  return (x, z) => {
    let d = 1e9, wob = null;
    for (let i = 0; i < R.length; i++) {
      const r = R[i], dx = x - r.x, dz = z - r.z, db = Math.sqrt(dx * dx + dz * dz) - r.b;
      if (db > 14) { if (db < d) d = db; continue; }
      const u = dx * r.c + dz * r.s, v = -dx * r.s + dz * r.c, a0 = u / r.rx, b0 = v / r.rz, a1 = u / (r.rx * r.rx), b1 = v / (r.rz * r.rz), k0 = Math.sqrt(a0 * a0 + b0 * b0), k1 = Math.sqrt(a1 * a1 + b1 * b1);
      let e = k1 > 1e-9 ? k0 * (k0 - 1) / k1 : -r.m;
      if (e < 24) { if (wob === null) wob = 2.2 * nz(x * 0.17 + 11, z * 0.17 - 5) + 0.7 * nz(x * 0.5 + 3, z * 0.5 + 9); e += wob; }
      if (e < d) d = e;
    }
    for (let i = 0; i < P.length; i++) { const p = P[i], t = clamp(((x - p.ax) * p.dx + (z - p.az) * p.dz) / p.l2, 0, 1), ex = x - p.ax - p.dx * t, ez = z - p.az - p.dz * t, e = Math.sqrt(ex * ex + ez * ez) - p.hw; if (e < d) d = e; }
    return d;
  };
}
/**
 * Zone marchable d'un niveau : le carré de la carte (ou la grotte) plus les failles. Tout le reste est falaise, infranchissable (y compris à la nage).
 * @param {any} L niveau normalisé
 * @returns {{walk:(x:number,z:number,pad?:number)=>boolean, clampTo:(x:number,z:number,pad?:number)=>number[], route:(fx:number,fz:number,tx:number,tz:number,pad?:number,blocked?:((x:number,z:number)=>boolean)|null)=>number[][], regionOf:(x:number,z:number)=>number, clear:(ax:number,az:number,bx:number,bz:number,pad?:number)=>boolean, sd:(x:number,z:number)=>number}}
 *   walk : vrai si un disque de rayon pad tient dans la zone ; clampTo : point marchable le plus proche ; route : points de passage de A à B (recherche de chemin, qui contourne les parois et, si `blocked` est donné, les obstacles qu'il désigne : murs qui bloquent le héros) ; regionOf : -1 dans la zone de base, numéro de faille sinon ;
 *   clear : vrai si le segment de A à B reste dans la zone (sert à la vue des gardes et à la validation) ; sd : distance signée au bord de la zone de base
 */
export function makeWalk(L) {
  const half = L.half, FG = (L.terrain.faults || []).map(faultGeom), SD = edgeSD(L), cave = caveOn(L);
  /** Distance signée à la zone où l'on peut marcher : l'ouverture de la grotte, bornée au carré de la carte (une bouche donne sur la mer, mais on ne sort pas de la carte). */
  const SDw = cave ? (x, z) => Math.max(SD(x, z), Math.max(Math.abs(x), Math.abs(z)) - half) : SD;
  /** Vrai si le disque de rayon pad centré en (x, z) tient dans la zone de base ou dans une faille. */
  const walk = (x, z, pad = 0) => {
    if (SDw(x, z) <= -pad) return true;
    for (let i = 0; i < FG.length; i++) { const g = FG[i]; if (distAxis(g, x, z) <= g.hw - pad || Math.hypot(x - g.ex, z - g.ez) <= g.cr - pad) return true; }
    return false;
  };
  /** Point de la zone de base le plus proche de (x, z) : descente le long du gradient de la distance, repli sur le centre de la salle la plus proche. */
  const descend = (x, z, pad) => {
    let px = x, pz = z;
    for (let i = 0; i < 40; i++) {
      const s = SDw(px, pz); if (s <= -pad) return [px, pz];
      const e = 0.4, gx = SDw(px + e, pz) - SDw(px - e, pz), gz = SDw(px, pz + e) - SDw(px, pz - e), gl = Math.hypot(gx, gz) || 1, st = s + pad + 0.05;
      px -= gx / gl * st; pz -= gz / gl * st;
    }
    let best = L.terrain.cave.rooms[0];
    L.terrain.cave.rooms.forEach((r) => { if (Math.hypot(r[0] - x, r[1] - z) < Math.hypot(best[0] - x, best[1] - z)) best = r; });
    return [best[0], best[1]];
  };
  /** Point marchable le plus proche de (x, z) : le point lui même s'il est marchable. */
  const clampTo = (x, z, pad = 0) => {
    if (walk(x, z, pad)) return [x, z];
    let bx, bz;
    if (cave) [bx, bz] = descend(x, z, pad); else { const lim = half - pad; bx = clamp(x, -lim, lim); bz = clamp(z, -lim, lim); }
    let bd = Math.hypot(x - bx, z - bz);
    /** Essaie le bord d'un disque de centre (cx, cz) et de rayon r. */
    const tryDisc = (cx, cz, r) => { const d = Math.hypot(x - cx, z - cz) || 1, rr = Math.max(0.01, r - pad) - 1e-6, px = cx + (x - cx) / d * rr, pz = cz + (z - cz) / d * rr, dd = Math.hypot(x - px, z - pz); if (dd < bd) { bd = dd; bx = px; bz = pz; } };
    FG.forEach((g) => { const t = clamp((x - g.x) * g.dx + (z - g.z) * g.dz, 0, g.len); tryDisc(g.x + g.dx * t, g.z + g.dz * t, g.hw); tryDisc(g.ex, g.ez, g.cr); });
    return [bx, bz];
  };
  /** -1 dans la zone de base, numéro de la faille qui contient le point, sinon -1 aussi. */
  const regionOf = (x, z) => {
    if (SDw(x, z) <= 0) return -1;
    for (let i = 0; i < FG.length; i++) { const g = FG[i]; if (distAxis(g, x, z) <= g.hw || Math.hypot(x - g.ex, z - g.ez) <= g.cr) return i; }
    return -1;
  };
  /** Vrai si le segment de A à B reste dans la zone marchable avec la marge pad (échantillonné tous les mètres). */
  const clear = (ax, az, bx, bz, pad = 0) => {
    if (!cave && Math.abs(ax) <= half - pad && Math.abs(az) <= half - pad && Math.abs(bx) <= half - pad && Math.abs(bz) <= half - pad) return true;
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az)));
    for (let i = 0; i <= n; i++) { const t = i / n; if (!walk(ax + (bx - ax) * t, az + (bz - az) * t, pad)) return false; }
    return true;
  };
  const grids = {};
  /** Grille de cases marchables (1,5 m) pour la recherche de chemin, calculée une fois par marge. */
  const gridFor = (pad) => {
    if (grids[pad]) return grids[pad];
    let reach = 0; FG.forEach((g) => { reach = Math.max(reach, Math.abs(g.ex) + g.cr - half, Math.abs(g.ez) + g.cr - half); });
    const ext = half + Math.max(0, reach) + 2, cell = 1.5, n = Math.ceil(2 * ext / cell) + 1, m = new Uint8Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) m[j * n + i] = walk(-ext + i * cell, -ext + j * cell, pad) ? 1 : 0;
    return (grids[pad] = { ext, cell, n, m });
  };
  /** Points de passage pour aller de A à B : tout droit si le segment est libre, sinon chemin le plus court sur la grille, raccourci en lignes droites. Le dernier point est B. */
  const route = (fx, fz, tx, tz, pad = 0.9, blocked = null) => {
    /** Segment libre de roche et, si une fonction `blocked` est donnée (murs qui bloquent le niveau du héros), hors de ces obstacles. */
    const clr = (ax, az, bx, bz, p) => clear(ax, az, bx, bz, p) && (!blocked || (() => { const k = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az))); for (let i = 0; i <= k; i++) if (blocked(ax + (bx - ax) * i / k, az + (bz - az) * i / k)) return false; return true; })());
    if (clr(fx, fz, tx, tz, pad)) return [[tx, tz]];
    const G = gridFor(pad), { ext, cell, n } = G, toI = (v) => clamp(Math.round((v + ext) / cell), 0, n - 1);
    let m = G.m; if (blocked) { m = Uint8Array.from(G.m); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (m[j * n + i] && blocked(-ext + i * cell, -ext + j * cell)) m[j * n + i] = 0; }
    /** Case marchable la plus proche de la case (i, j), cherchée par anneaux de plus en plus larges. */
    const snap = (i, j) => {
      if (m[j * n + i]) return j * n + i;
      for (let r = 1; r < 30; r++) { for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) { if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue; const a = i + di, b = j + dj; if (a >= 0 && b >= 0 && a < n && b < n && m[b * n + a]) return b * n + a; } }
      return -1;
    };
    const s = snap(toI(fx), toI(fz)), t = snap(toI(tx), toI(tz));
    if (s < 0 || t < 0) return [[tx, tz]];
    const g = new Float32Array(n * n).fill(1e9), from = new Int32Array(n * n).fill(-1), done = new Uint8Array(n * n);
    const ti = t % n, tj = (t - ti) / n, hF = (k) => { const i = k % n, j = (k - i) / n, a = Math.abs(i - ti), b = Math.abs(j - tj); return (a + b) + (1.4142 - 2) * Math.min(a, b); };
    const heap = [], push = (k, f) => { heap.push([f, k]); let c = heap.length - 1; while (c > 0) { const p = (c - 1) >> 1; if (heap[p][0] <= heap[c][0]) break; [heap[p], heap[c]] = [heap[c], heap[p]]; c = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let c = 0; for (;;) { const l = 2 * c + 1, r = l + 1; let s2 = c; if (l < heap.length && heap[l][0] < heap[s2][0]) s2 = l; if (r < heap.length && heap[r][0] < heap[s2][0]) s2 = r; if (s2 === c) break; [heap[s2], heap[c]] = [heap[c], heap[s2]]; c = s2; } } return top[1]; };
    g[s] = 0; push(s, hF(s));
    while (heap.length) {
      const k = pop(); if (done[k]) continue; done[k] = 1; if (k === t) break;
      const i = k % n, j = (k - i) / n;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue; const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= n || b >= n) continue;
        const q = b * n + a; if (!m[q] || done[q]) continue;
        if (di && dj && (!m[j * n + a] || !m[b * n + i])) continue;
        const ng = g[k] + (di && dj ? 1.4142 : 1); if (ng < g[q]) { g[q] = ng; from[q] = k; push(q, ng + hF(q)); }
      }
    }
    if (!done[t]) return [[tx, tz]];
    const cells = []; for (let k = t; k >= 0; k = from[k]) cells.push(k); cells.reverse();
    const pts = cells.map((k) => { const i = k % n, j = (k - i) / n; return [-ext + i * cell, -ext + j * cell]; });
    const out = []; let cur = [fx, fz], idx = 0;
    while (!clr(cur[0], cur[1], tx, tz, pad)) {
      let far = idx + 1; for (let q = pts.length - 1; q > idx + 1; q--) if (clr(cur[0], cur[1], pts[q][0], pts[q][1], pad)) { far = q; break; }
      if (far >= pts.length) break;
      cur = pts[far]; idx = far; out.push(cur); if (idx >= pts.length - 1) break;
    }
    out.push([tx, tz]); return out;
  };
  return { walk, clampTo, route, regionOf, clear, sd: SD };
}

/**
 * Fabrique la fonction de hauteur du fond pour un niveau : relief de base, bosses, canyon, cheminées et récifs décrits dans les données du niveau.
 * @param {any} L niveau normalisé
 * @returns {(x:number,z:number)=>number} fonction hauteur
 */
export function makeHeight(L) {
  const T = L.terrain, half = L.half, ox = T.ox || 0, oz = T.oz || 0, reefs = T.reefs, bumps = T.bumps;
  const seg = [], FG = (T.faults || []).map(faultGeom), depth = num(T.canyonDepth, DEF_CANYON_DEPTH), SD = edgeSD(L);
  for (let i = 0; i < T.canyon.length - 1; i++) { const [ax, az] = T.canyon[i], [bx, bz] = T.canyon[i + 1], abx = bx - ax, abz = bz - az; seg.push([ax, az, abx, abz, abx * abx + abz * abz || 1]); }
  const b2 = bumps.map((b) => [b[0], b[1], b[2], b[2] * b[2], b[3]]);
  return function H(x, z) {
    const sx = x + ox, sz = z + oz;
    let h = nz(sx, sz) * 0.55 + nz(sx * 2.3 + 5, sz * 2.3 - 3) * 0.14 + Math.sin(sx * 0.045 + sz * 0.035) * 1.3 + Math.sin(sx * 0.021 - sz * 0.03 + 1.3) * 1.6;
    for (let i = 0; i < reefs.length; i++) { const r = reefs[i]; h += r[4] * (1 - smooth(r[2], r[3], Math.hypot(x - r[0], z - r[1]))); }
    for (let i = 0; i < b2.length; i++) { const b = b2[i], dx = x - b[0], dz = z - b[1], q = dx * dx + dz * dz; if (q < b[3]) h += b[4] * (1 - smooth(b[2] * 0.2, b[2], Math.sqrt(q))); }
    if (seg.length) {
      let d = 1e9;
      for (let i = 0; i < seg.length; i++) { const s = seg[i], t = clamp(((x - s[0]) * s[2] + (z - s[1]) * s[3]) / s[4], 0, 1); d = Math.min(d, Math.hypot(x - s[0] - s[2] * t, z - s[1] - s[3] * t)); }
      // canyon : fond plat puis parois d'autant plus raides que le canyon est profond, légèrement plus creux par endroits
      const dp = depth * (0.85 + 0.15 * nz(x * 0.09 + 3, z * 0.09 - 1)), fw = 2.8, bw = 1.6 + dp * 0.28;
      h -= dp * (1 - smooth(fw, fw + bw, d)); h += 1.1 * smooth(fw + bw - 1, fw + bw + 2, d) * (1 - smooth(fw + bw + 3, fw + bw + 9, d));
    }
    // falaise de bord : une paroi presque verticale qui commence au bord de la zone jouable, avec un pied irrégulier (jamais en deçà du bord)
    const e = SD(x, z);
    if (e > -1) {
      const wig = Math.max(0, 2.6 + 2.4 * nz(x * 0.33 + 7, z * 0.33 - 2) + 0.5 * Math.sin(x * 0.9 + z * 0.7)), w = smooth(-0.4, 6, e - wig);
      let carve = 0;
      for (let i = 0; i < FG.length; i++) { const g = FG[i]; carve = Math.max(carve, 1 - smooth(g.hw - 1.1, g.hw + 1.1, distAxis(g, x, z)), 1 - smooth(g.cr - 1.4, g.cr + 1.4, Math.hypot(x - g.ex, z - g.ez))); }
      h += (CLIFF_H * w + w * nz(x * 0.4, z * 0.4) * 5 + w * 2.2 * Math.sin(x * 1.1) * Math.cos(z * 0.9)) * (1 - carve);
    }
    return h;
  };
}
/**
 * Micro relief de sable, fin et répétable, ajouté au relief du niveau.
 * @param {number} x position
 * @param {number} z position
 * @returns {number} hauteur en mètres
 */
export const microNoise = (x, z) => 0.07 * Math.sin(x * 3.3 + Math.sin(z * 2.9) * 1.4) * Math.cos(z * 3.1 + Math.sin(x * 2.3) * 1.2);

/**
 * Poids d'une position dans une liste de zones [x, z, rayon, poids], de 0 à 1.
 * @param {number[][]} list zones
 * @param {number} x position
 * @param {number} z position
 * @returns {number}
 */
export const zoneWeight = (list, x, z) => { let w = 0; for (let i = 0; i < list.length; i++) { const [cx, cz, r, k] = list[i], d = Math.hypot(x - cx, z - cz); if (d < r) w = Math.max(w, k * (1 - smooth(r * 0.35, r, d))); } return w; };
/**
 * Zones de canyon : un disque de 12 m autour de chaque point du tracé de canyon du niveau.
 * @param {any} L niveau
 * @returns {number[][]}
 */
export const canyonZones = (L) => L.terrain.canyon.map(([x, z]) => [x, z, 12, 1]);
/**
 * Zones rocheuses : les zones de canyon plus les zones de roche du niveau.
 * @param {any} L niveau
 * @returns {number[][]}
 */
export const rockZones = (L) => [...canyonZones(L), ...L.zones.rock];

/**
 * Obstacles au sol pour un niveau : cercles (piliers, têtes de corail, pieds d'arche) et capsules (murs : segment ax,az à bx,bz, rayon r = épaisseur / 2, centre x,z au milieu).
 * @param {any} L niveau normalisé
 * @returns {{x:number,z:number,r:number,top:number,o:number,t:string,ax?:number,az?:number,bx?:number,bz?:number}[]}
 */
export function obstaclesOf(L) {
  const out = [];
  L.objects.forEach((b, i) => {
    if (b.t === 'pillar') out.push({ x: b.x, z: b.z, r: b.r * 0.95, o: i, t: 'pillar', top: b.h });
    else if (b.t === 'bommie') out.push({ x: b.x, z: b.z, r: coralRadius(b), o: i, t: 'bommie', top: b.s * CORAL[b.k || 'head'].top * (b.sy || 1) });
    else if (b.t === 'wall') out.push({ x: b.x, z: b.z, r: b.w / 2, o: i, t: 'wall', top: b.h, ax: b.ax, az: b.az, bx: b.bx, bz: b.bz });
    else if (b.t === 'toit') { /* un toit ne gêne pas la marche : voir roofsOf */ }
    else { [-1, 1].forEach((k) => out.push({ x: b.x + k * 3.6 * b.s * Math.cos(b.yaw), z: b.z - k * 3.6 * b.s * Math.sin(b.yaw), r: 1.15 * b.s, o: i, t: 'arch', top: 3.4 * b.s })); }
  });
  return out;
}
/**
 * Toits du niveau (NIV25) : rectangles qui ferment un volume par le haut.
 * @param {any} L niveau normalisé
 * @returns {{x0:number,z0:number,x1:number,z1:number,y:number,top:number,o:number}[]} emprise, altitude du dessous `y` et du dessus `top`
 */
export function roofsOf(L) {
  const out = [];
  L.objects.forEach((b, i) => { if (b.t === 'toit') out.push({ x0: b.x - b.w / 2, z0: b.z - b.d / 2, x1: b.x + b.w / 2, z1: b.z + b.d / 2, y: b.y, top: b.y + ROOF.th, o: i }); });
  return out;
}
/**
 * Niveau maximal que peut atteindre un point sous un toit : le niveau le plus haut dont le héros (2 m) tient sous le dessous du toit. Hors de toute emprise, ou au dessus du toit : MAX.
 * @param {{x0:number,z0:number,x1:number,z1:number,y:number,top:number}[]} roofs toits (roofsOf)
 * @param {number} x position au sol
 * @param {number} z position au sol
 * @param {number} alt altitude actuelle, en mètres
 * @param {number} [max] niveau maximal du jeu
 * @returns {number} niveau maximal autorisé ici
 */
export function levelCeiling(roofs, x, z, alt, max = 4) {
  let c = max;
  roofs.forEach((r) => { if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1 && alt < r.y - 1e-6) c = Math.min(c, Math.max(0, Math.floor((r.y - 2) / LV_H + 1e-9))); });
  return c;
}
/**
 * Niveau minimal d'un point au dessus d'un toit : un héros qui le survole ne descend pas dessous (comme `levelFloor` pour les obstacles).
 * @param {{x0:number,z0:number,x1:number,z1:number,y:number,top:number}[]} roofs toits (roofsOf)
 * @param {number} x position au sol
 * @param {number} z position au sol
 * @param {number} alt altitude actuelle, en mètres
 * @returns {number} niveau plancher
 */
export function roofFloor(roofs, x, z, alt) {
  let f = 0;
  roofs.forEach((r) => { if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1 && alt >= r.top - 0.5 - 1e-6) f = Math.max(f, Math.ceil((r.top - 0.5) / LV_H - 1e-9)); });
  return f;
}
/**
 * Zones dangereuses du niveau : le disque de rayon `hz` autour de chaque corail déclaré dangereux, et le disque entier de chaque bosse de relief déclarée infranchissable (5e valeur à 1).
 * Aucun héros n'y entre, à aucune altitude, il faut les contourner. Les gardes n'en tiennent pas compte.
 * @param {any} L niveau normalisé
 * @returns {{x:number,z:number,r:number,o:number,b?:number}[]} cercles interdits aux héros ; `o` est l'indice de l'objet (-1 pour un relief), `b` l'indice de la bosse
 */
export function hazardsOf(L) {
  /** @type {{x:number,z:number,r:number,o:number,b?:number}[]} */ const out = [];
  L.objects.forEach((b, i) => {
    if (b.t === 'bommie' && b.hz > 0) out.push({ x: b.x, z: b.z, r: b.hz, o: i });
    else if (b.t === 'wall' && b.hz > 0) wallHazardDiscs(b).forEach((d) => out.push({ ...d, o: i }));
  });
  L.terrain.bumps.forEach((b, i) => { if (b[4] > 0 && b[3] > 0) out.push({ x: b[0], z: b[1], r: b[2], o: -1, b: i }); });
  return out;
}
/**
 * Disques de danger d'une falaise intermédiaire couronnée de corail (NIV24) : un tous les max(w, 4) mètres le long du mur, de rayon max(w, 4) / 2 plus `hz`.
 * @param {{ax:number,az:number,bx:number,bz:number,w:number,hz?:number}} b objet mur normalisé
 * @returns {{x:number,z:number,r:number}[]}
 */
export function wallHazardDiscs(b) {
  const len = Math.hypot(b.bx - b.ax, b.bz - b.az), step = Math.max(b.w, 4), n = Math.max(1, Math.ceil(len / step)), r = step / 2 + (b.hz || 0), out = [];
  for (let i = 0; i <= n; i++) { const t = i / n; out.push({ x: r2(b.ax + (b.bx - b.ax) * t), z: r2(b.az + (b.bz - b.az) * t), r: r2(r) }); }
  return out;
}
/** Nombre maximal de coraux de décor posés sur l'ensemble des reliefs infranchissables d'un niveau. */
export const RELIEF_CORALS_MAX = 600;
/**
 * Coraux dangereux de décor posés sur les bosses infranchissables : des têtes de corail rouges, déterministes (mêmes positions à chaque chargement), qui ne sont pas des objets du niveau et ne se sauvegardent pas.
 * @param {any} L niveau normalisé
 * @returns {{t:'bommie',x:number,z:number,s:number,sy:number,yaw:number,hz:number}[]} têtes de corail à dessiner, `hz` vaut 1 (rouge)
 */
export function reliefCorals(L) {
  const out = [];
  for (const h of hazardsOf(L)) {
    if (h.b == null) continue;
    const rng = mulberry32(Math.round(h.x * 131 + h.z * 71 + h.r * 17) | 0), n = clamp(Math.round(h.r * h.r / 30), 2, 12);
    for (let k = 0; k < n && out.length < RELIEF_CORALS_MAX; k++) {
      const a = rng() * TAU, d = Math.sqrt(rng()) * h.r * 0.85;
      out.push({ t: 'bommie', x: r2(h.x + Math.cos(a) * d), z: r2(h.z + Math.sin(a) * d), s: r2(0.9 + rng() * 0.9), sy: r2(0.8 + rng() * 0.6), yaw: r2(rng() * TAU), hz: 1 });
    }
  }
  return out;
}
/**
 * Coraux dangereux de décor posés sur le sommet et le flanc des falaises intermédiaires couronnées (NIV24) : têtes rouges déterministes, jamais enregistrées.
 * Le total avec ceux des reliefs reste sous RELIEF_CORALS_MAX. `up` est la hauteur au dessus du sol où la tête est posée.
 * @param {any} L niveau normalisé
 * @returns {{t:'bommie',x:number,z:number,s:number,sy:number,yaw:number,hz:number,up:number}[]} têtes de corail à dessiner
 */
export function wallCorals(L) {
  const out = [], room = Math.max(0, RELIEF_CORALS_MAX - reliefCorals(L).length);
  L.objects.forEach((b) => {
    if (b.t !== 'wall' || !(b.hz > 0)) return;
    const len = Math.hypot(b.bx - b.ax, b.bz - b.az), rng = mulberry32(Math.round(b.x * 131 + b.z * 71 + b.h * 17 + b.w * 7) | 0), n = clamp(Math.round(len / 2.2), 3, 40);
    const ux = (b.bx - b.ax) / len, uz = (b.bz - b.az) / len;
    for (let k = 0; k < n && out.length < room; k++) {
      const t = (k + rng() * 0.8) / n, side = rng() < 0.55 ? 0 : (rng() < 0.5 ? -1 : 1), flank = side !== 0, lat = flank ? side * (b.w / 2 + 0.2) : (rng() - 0.5) * b.w * 0.7;
      const x = b.ax + ux * len * t - uz * lat, z = b.az + uz * len * t + ux * lat;
      out.push({ t: 'bommie', x: r2(x), z: r2(z), s: r2(0.8 + rng() * 0.8), sy: r2(0.8 + rng() * 0.6), yaw: r2(rng() * TAU), hz: 1, up: r2(flank ? b.h * (0.25 + rng() * 0.6) : b.h) });
    }
  });
  return out;
}
/**
 * Un point est-il dans une zone dangereuse ?
 * @param {{x:number,z:number,r:number}[]} hz zones dangereuses
 * @param {number} x position au sol
 * @param {number} z position au sol
 * @param {number} [pad] marge supplémentaire, en mètres
 * @returns {{x:number,z:number,r:number}|undefined} la première zone qui contient le point
 */
export const inHazard = (hz, x, z, pad = 0) => hz.find((c) => Math.hypot(x - c.x, z - c.z) < c.r + pad);
/**
 * Ramène un point hors des zones dangereuses : s'il est dans l'une d'elles, il est repoussé sur son bord.
 * @param {{x:number,z:number,r:number}[]} hz zones dangereuses
 * @param {number} x position au sol
 * @param {number} z position au sol
 * @param {number} [pad] marge au delà du bord, en mètres
 * @returns {number[]} point corrigé [x, z]
 */
export function outOfHazards(hz, x, z, pad = 0.3) {
  for (let k = 0; k < 4; k++) {
    const c = inHazard(hz, x, z, pad - 1e-6); if (!c) break;
    const d = Math.hypot(x - c.x, z - c.z);
    if (d < 1e-6) { x = c.x + c.r + pad; z = c.z; continue; }
    const f = (c.r + pad) / d; x = c.x + (x - c.x) * f; z = c.z + (z - c.z) * f;
  }
  return [x, z];
}
/**
 * Contourne des zones interdites : un segment qui traverse un cercle est remplacé par un chemin qui le longe, trouvé par recherche A* sur une grille de 1,5 m puis lissé en lignes droites.
 * Fonctionne aussi quand plusieurs zones se touchent ou se chevauchent. Les points de départ et d'arrivée ne bougent pas ;
 * un point qui serait dans un cercle n'est pas pris en compte (il faut d'abord l'en sortir avec outOfHazards) ; si aucun chemin n'existe, le segment est rendu tel quel.
 * @param {number[][]} path points de passage [x, z], du premier au dernier
 * @param {{x:number,z:number,r:number}[]} hz cercles à éviter
 * @param {number} [margin] distance de sécurité au delà du bord, en mètres
 * @returns {number[][]} nouveau chemin
 */
export function detour(path, hz, margin = 0.5) {
  const out = [[path[0][0], path[0][1]]];
  for (let i = 1; i < path.length; i++) for (const p of detourSeg(path[i - 1], path[i], hz, margin)) out.push(p);
  return out;
}
/**
 * Contourne les zones sur un seul segment : renvoie les points à suivre après a, le dernier étant b.
 * @param {number[]} a début [x, z]
 * @param {number[]} b fin [x, z]
 * @param {{x:number,z:number,r:number}[]} hz cercles à éviter
 * @param {number} margin distance de sécurité au delà du bord, en mètres
 * @returns {number[][]}
 */
function detourSeg(a, b, hz, margin) {
  const rel = hz.filter((q) => Math.hypot(a[0] - q.x, a[1] - q.z) >= q.r && Math.hypot(b[0] - q.x, b[1] - q.z) >= q.r);
  if (!rel.some((q) => segHitsCircle(a[0], a[1], b[0], b[1], q))) return [[b[0], b[1]]];
  const cell = 1.5, pad = 2 * Math.max(...rel.map((q) => q.r)) + 10, x0 = Math.min(a[0], b[0]) - pad, z0 = Math.min(a[1], b[1]) - pad;
  const w = Math.ceil((Math.abs(a[0] - b[0]) + 2 * pad) / cell) + 1, h = Math.ceil((Math.abs(a[1] - b[1]) + 2 * pad) / cell) + 1;
  const blocked = new Uint8Array(w * h);
  for (const q of rel) {
    const rad = q.r + margin, i0 = Math.max(0, Math.floor((q.x - rad - x0) / cell)), i1 = Math.min(w - 1, Math.ceil((q.x + rad - x0) / cell));
    const j0 = Math.max(0, Math.floor((q.z - rad - z0) / cell)), j1 = Math.min(h - 1, Math.ceil((q.z + rad - z0) / cell));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (Math.hypot(x0 + i * cell - q.x, z0 + j * cell - q.z) < rad) blocked[j * w + i] = 1;
  }
  const cellOf = (p) => Math.max(0, Math.min(h - 1, Math.round((p[1] - z0) / cell))) * w + Math.max(0, Math.min(w - 1, Math.round((p[0] - x0) / cell)));
  const s = cellOf(a), g = cellOf(b); blocked[s] = 0; blocked[g] = 0;
  const gx = g % w, gz = (g - gx) / w, cost = new Float32Array(w * h).fill(Infinity), from = new Int32Array(w * h).fill(-1), done = new Uint8Array(w * h);
  /** @type {number[][]} */ const heap = [];
  /** Ajoute une case au tas, triée par coût estimé. */
  const push = (k, f) => { heap.push([f, k]); let c = heap.length - 1; while (c > 0) { const p = (c - 1) >> 1; if (heap[p][0] <= heap[c][0]) break; [heap[p], heap[c]] = [heap[c], heap[p]]; c = p; } };
  /** Retire la case de plus faible coût estimé. */
  const pop = () => { const top = heap[0], last = /** @type {number[]} */ (heap.pop()); if (heap.length) { heap[0] = last; let c = 0; for (;;) { const l = 2 * c + 1, r = l + 1; let m = c; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === c) break; [heap[m], heap[c]] = [heap[c], heap[m]]; c = m; } } return top[1]; };
  cost[s] = 0; push(s, 0);
  while (heap.length) {
    const k = pop(); if (done[k]) continue; done[k] = 1; if (k === g) break;
    const ci = k % w, cj = (k - ci) / w;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue;
      const ni = ci + di, nj = cj + dj; if (ni < 0 || nj < 0 || ni >= w || nj >= h) continue;
      const n = nj * w + ni; if (blocked[n] || done[n]) continue;
      if (di && dj && (blocked[cj * w + ni] || blocked[nj * w + ci])) continue;
      const c = cost[k] + (di && dj ? 1.4142 : 1); if (c < cost[n]) { cost[n] = c; from[n] = k; push(n, c + Math.hypot(ni - gx, nj - gz)); }
    }
  }
  if (!done[g]) return [[b[0], b[1]]];
  /** @type {number[][]} */ const pts = []; for (let k = g; k !== -1; k = from[k]) { const i = k % w; pts.push([x0 + i * cell, z0 + (k - i) / w * cell]); }
  pts.reverse(); pts[0] = [a[0], a[1]]; pts[pts.length - 1] = [b[0], b[1]];
  /** Le segment p vers q reste-t-il à bonne distance de toutes les zones ? */
  const clear = (p, q) => !rel.some((c) => segHitsCircle(p[0], p[1], q[0], q[1], { x: c.x, z: c.z, r: c.r + margin * 0.5 }));
  /** @type {number[][]} */ const res = []; let i = 0;
  while (i < pts.length - 1) { let j = pts.length - 1; while (j > i + 1 && !clear(pts[i], pts[j])) j--; res.push(pts[j]); i = j; }
  return res;
}
/**
 * Position de départ du héros d'index i, décalée autour du point de départ du niveau.
 * @param {any} L niveau
 * @param {number} i index du héros de 0 à 3
 * @returns {{x:number,z:number}}
 */
export const heroStart = (L, i) => {
  const e = heroEntry(L, i);
  return e ? { x: e.x, z: e.z } : { x: L.start.x + HERO_OFFSETS[i][0], z: L.start.z + HERO_OFFSETS[i][1] };
};
/**
 * Entrée `heroStarts` du héros d'index i, ou undefined si le niveau n'en donne pas (départ groupé).
 * @param {any} L niveau
 * @param {number} i index du héros de 0 à 3
 * @returns {{k:string,x:number,z:number,locked?:boolean,lv?:number}|undefined}
 */
export const heroEntry = (L, i) => (L.heroStarts || []).find((e) => e.k === HERO_IDS[i]);
/**
 * Un héros démarre-t-il enfermé ? Renvoie son niveau d'altitude de départ (une cage suspendue, par exemple) ou null s'il est libre.
 * @param {any} L niveau
 * @param {number} i index du héros de 0 à 3
 * @returns {{lv:number}|null}
 */
export const heroLock = (L, i) => { const e = heroEntry(L, i); return e && e.locked ? { lv: e.lv || 0 } : null; };

/**
 * Un obstacle gêne-t-il une créature de ce niveau d'altitude ? Oui si 8 × niveau < hauteur − 0,5 : un obstacle de 7 m bloque le niveau 0 seulement, 12 et 16 m les niveaux 0 et 1, 28 et 32 m les niveaux 0 à 3 ; le niveau peut être fractionnaire (altitude / 8).
 * @param {{top:number}} o obstacle
 * @param {number} lv niveau d'altitude (garde ou héros)
 * @returns {boolean}
 */
export const blocksAt = (o, lv) => lv * LV_H < o.top - 0.5;

/**
 * Distance d'un point à un obstacle : au centre pour un cercle (pilier, corail, pied d'arche), au segment pour un mur (le mur est une capsule de rayon r).
 * @param {{x:number,z:number,ax?:number,az?:number,bx?:number,bz?:number}} o obstacle
 * @param {number} x point
 * @param {number} z point
 * @returns {number} distance au cœur de l'obstacle, à comparer avec o.r
 */
export function obsDist(o, x, z) {
  if (o.ax === undefined) { const px = x - o.x, pz = z - o.z; return Math.sqrt(px * px + pz * pz); }
  const dx = o.bx - o.ax, dz = o.bz - o.az, l2 = dx * dx + dz * dz || 1, t = clamp(((x - o.ax) * dx + (z - o.az) * dz) / l2, 0, 1), ex = x - o.ax - dx * t, ez = z - o.az - dz * t;
  return Math.sqrt(ex * ex + ez * ez);
}
/**
 * Distance entre deux segments (0 s'ils se croisent).
 * @param {number[]} a premier segment [ax, az, bx, bz]
 * @param {number[]} b second segment [ax, az, bx, bz]
 * @returns {number}
 */
export function segSegDist(a, b) {
  const cross = (px, pz, qx, qz, rx, rz) => (qx - px) * (rz - pz) - (qz - pz) * (rx - px);
  const d1 = cross(a[0], a[1], a[2], a[3], b[0], b[1]), d2 = cross(a[0], a[1], a[2], a[3], b[2], b[3]), d3 = cross(b[0], b[1], b[2], b[3], a[0], a[1]), d4 = cross(b[0], b[1], b[2], b[3], a[2], a[3]);
  if (d1 * d2 < 0 && d3 * d4 < 0) return 0;
  /** Distance d'un point au segment [s]. */
  const ps = (x, z, s) => obsDist({ x: 0, z: 0, ax: s[0], az: s[1], bx: s[2], bz: s[3] }, x, z);
  return Math.min(ps(a[0], a[1], b), ps(a[2], a[3], b), ps(b[0], b[1], a), ps(b[2], b[3], a));
}
/**
 * Un segment traverse-t-il un obstacle (cercle ou capsule de mur) agrandi d'une marge ?
 * @param {any} o obstacle de obstaclesOf
 * @param {number} ax début du segment
 * @param {number} az début du segment
 * @param {number} bx fin du segment
 * @param {number} bz fin du segment
 * @param {number} [pad] marge en mètres
 * @returns {boolean}
 */
export function obsHitsSeg(o, ax, az, bx, bz, pad = 0) {
  if (o.ax === undefined) return segHitsCircle(ax, az, bx, bz, { x: o.x, z: o.z, r: o.r + pad });
  return segSegDist([ax, az, bx, bz], [o.ax, o.az, o.bx, o.bz]) < o.r + pad;
}
/**
 * Repousse un point hors d'un obstacle (cercle ou capsule) si sa distance au cœur est inférieure à r + pad.
 * @param {any} o obstacle de obstaclesOf
 * @param {number} x point
 * @param {number} z point
 * @param {number} pad marge, par exemple le rayon du héros
 * @returns {number[]|null} nouveau point, ou null si le point n'est pas dans l'obstacle
 */
export function pushOut(o, x, z, pad) {
  const d = obsDist(o, x, z), mn = o.r + pad; if (d >= mn) return null;
  let cx = o.x, cz = o.z;
  if (o.ax !== undefined) { const dx = o.bx - o.ax, dz = o.bz - o.az, l2 = dx * dx + dz * dz || 1, t = clamp(((x - o.ax) * dx + (z - o.az) * dz) / l2, 0, 1); cx = o.ax + dx * t; cz = o.az + dz * t; }
  let ux = x - cx, uz = z - cz, l = Math.hypot(ux, uz);
  if (l < 1e-4) { if (o.ax !== undefined) { ux = -(o.bz - o.az); uz = o.bx - o.ax; l = Math.hypot(ux, uz) || 1; } else { ux = 1; uz = 0; l = 1; } }
  return [cx + ux / l * mn, cz + uz / l * mn];
}
/**
 * Plus petit niveau d'altitude qui permet de rester au dessus des obstacles sous un héros : tant que le héros survole un obstacle qui le bloquerait un niveau plus bas, la descente automatique est suspendue.
 * @param {any[]} obs obstacles de obstaclesOf
 * @param {number} x position du héros
 * @param {number} z position du héros
 * @param {number} alt altitude du héros en mètres
 * @param {number} pad marge, par exemple le rayon du héros
 * @returns {number} niveau plancher (0 si rien ne le retient)
 */
export function levelFloor(obs, x, z, alt, pad) {
  let f = 0;
  obs.forEach((o) => { if (alt >= o.top - 0.5 - 1e-6 && obsDist(o, x, z) < o.r + pad) f = Math.max(f, Math.ceil((o.top - 0.5) / LV_H - 1e-9)); });
  return f;
}
/**
 * La vue d'un garde sur un héros est-elle coupée par un mur ? Oui si le segment qui les joint traverse un mur qui bloque à la fois le niveau du garde et celui du héros (règle de la v2, à confirmer).
 * @param {any[]} obs obstacles de obstaclesOf (seuls les murs comptent)
 * @param {number} gx garde, x
 * @param {number} gz garde, z
 * @param {number} glv niveau d'altitude du garde (réel ou fractionnaire)
 * @param {number} hx héros, x
 * @param {number} hz héros, z
 * @param {number} hlv niveau d'altitude du héros (réel ou fractionnaire)
 * @returns {boolean}
 */
export function wallBlocksView(obs, gx, gz, glv, hx, hz, hlv) {
  return obs.some((o) => o.t === 'wall' && blocksAt(o, glv) && blocksAt(o, hlv) && obsHitsSeg(o, gx, gz, hx, hz, 0));
}

/**
 * Vérifie par grille que l'objectif est atteignable à pied depuis le départ, en tenant compte des obstacles et de cercles supplémentaires.
 * @param {any} L niveau normalisé
 * @param {any[]} [extra] obstacles supplémentaires
 * @param {boolean} [full] vrai pour explorer toute la zone atteignable au lieu de s'arrêter à l'objectif (la grille parcourue est alors renvoyée)
 * @returns {{ok:boolean,reason:string,total:number,visited:number,free?:number,seen?:Uint8Array,n?:number,cell?:number}} reason vaut 'start' si le départ est enfermé, 'goal' si l'objectif est inaccessible, vide si tout va bien
 */
export function reachability(L, extra = [], full = false) {
  const half = L.half, cell = 2, n = Math.ceil(half * 2 / cell) + 1, blocked = new Uint8Array(n * n), pad = HERO_R + 0.2;
  /** Convertit une coordonnée en mètres en indice de case de la grille d'accessibilité, borné à la grille. */
  const toI = (v) => clamp(Math.round((v + half) / cell), 0, n - 1);
  [...obstaclesOf(L), ...hazardsOf(L), ...extra].forEach((o) => {
    const rad = o.r + pad, ax = o.ax ?? o.x, az = o.az ?? o.z, bx = o.bx ?? o.x, bz = o.bz ?? o.z, i0 = toI(Math.min(ax, bx) - rad), i1 = toI(Math.max(ax, bx) + rad), j0 = toI(Math.min(az, bz) - rad), j1 = toI(Math.max(az, bz) + rad);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (obsDist(o, i * cell - half, j * cell - half) < rad) blocked[j * n + i] = 1;
  });
  if (caveOn(L)) { const W = makeWalk(L); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (!W.walk(i * cell - half, j * cell - half, pad)) blocked[j * n + i] = 1; }
  const si = toI(L.start.x), sj = toI(L.start.z), cx = L.objective.x, cz = L.objective.z;
  if (blocked[sj * n + si]) return { ok: false, reason: 'start', total: n * n, visited: 0 };
  const seen = new Uint8Array(n * n), q = new Int32Array(n * n); let h = 0, t = 0; q[t++] = sj * n + si; seen[sj * n + si] = 1;
  /** Vrai si la case (i, j) est dans le rayon d'arrivée de l'objectif. */
  const wr = WIN_R - 0.5, goal = (i, j) => { const gx = i * cell - half - cx, gz = j * cell - half - cz; return gx * gx + gz * gz < wr * wr; };
  let found = goal(si, sj);
  while (h < t && (full || !found)) {
    const k = q[h++], i = k % n, j = (k - i) / n;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue;
      const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= n || b >= n || seen[b * n + a] || blocked[b * n + a]) continue;
      if (di && dj && (blocked[j * n + a] || blocked[b * n + i])) continue;
      seen[b * n + a] = 1; q[t++] = b * n + a; if (goal(a, b)) { found = true; if (!full) break; }
    }
  }
  let free = 0; for (let k = 0; k < blocked.length; k++) if (!blocked[k]) free++;
  return { ok: found, reason: found ? '' : 'goal', total: n * n, visited: t, free, ...(full ? { seen, n, cell } : {}) };
}

/**
 * Un segment traverse-t-il un cercle ?
 * @param {number} ax début du segment
 * @param {number} az début du segment
 * @param {number} bx fin du segment
 * @param {number} bz fin du segment
 * @param {{x:number,z:number,r:number}} c cercle
 * @returns {boolean}
 */
const segHitsCircle = (ax, az, bx, bz, c) => {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1, t = clamp(((c.x - ax) * dx + (c.z - az) * dz) / l2, 0, 1);
  return Math.hypot(c.x - ax - dx * t, c.z - az - dz * t) < c.r;
};

/* ------------------------------------------------------------ validation */
/**
 * Vérifie un niveau : départ, objectif, accessibilité à pied, gardes dans des rochers, patrouilles, sonars, déclencheurs. Distingue erreurs bloquantes, avertissements et informations.
 * @param {any} L niveau normalisé
 * @returns {{ok:boolean,errors:number,warns:number,issues:any[],reach:any,stats:any}}
 */
export function validateLevel(L) {
  const issues = [], add = (sev, code, msg, at) => issues.push({ sev, code, msg, at: at || null });
  const half = L.half, SDm = edgeSD(L), inb = (x, z, m = 1) => SDm(x, z) <= -m && Math.max(Math.abs(x), Math.abs(z)) <= half - m, cave = caveOn(L);
  const obs = obstaclesOf(L);
  /** Renvoie le premier obstacle qui bloque le niveau lv au point (x, z), avec une marge pad, sinon undefined. */
  const inObs = (x, z, lv, pad = 0) => obs.find((o) => blocksAt(o, lv) && obsDist(o, x, z) < o.r + pad);
  if (!inb(L.start.x, L.start.z, 2)) add('error', 'start-out', 'Le départ est hors de la zone jouable.', L.start);
  if (!inb(L.objective.x, L.objective.z, 2)) add('error', 'goal-out', 'L\'objectif est hors de la zone jouable.', L.objective);
  HERO_OFFSETS.forEach((_, i) => { if (heroEntry(L, i)) return; const p = heroStart(L, i), o = inObs(p.x, p.z, 0, HERO_R); if (o && o.t !== 'wall') add(i ? 'warn' : 'error', 'hero-in-rock', 'Le héros ' + (i + 1) + ' démarre dans un obstacle.', p); });
  // murs : hors de la carte ou sur un départ (erreur), portes trop étroites (avertissement)
  const walls = obs.filter((o) => o.t === 'wall'), keyPts = [[L.start.x, L.start.z], [L.objective.x, L.objective.z], ...HERO_OFFSETS.map((_, i) => { const p = heroStart(L, i); return [p.x, p.z]; })];
  walls.forEach((o) => {
    const out = [[o.ax, o.az], [o.bx, o.bz]].some(([x, z]) => Math.abs(x) > half || Math.abs(z) > half), cover = keyPts.some(([x, z]) => obsDist(o, x, z) < o.r + HERO_R);
    if (out || cover) add('error', 'wall-out', 'Le mur ' + (o.o + 1) + (out ? ' sort de la carte.' : ' recouvre le départ, l\'objectif ou le départ d\'un héros.'), { x: o.x, z: o.z });
  });
  const gapMsg = (d, a, b) => 'Porte de ' + r2(d) + ' m entre ' + a + ' et ' + b + ' : moins de ' + WALL.gap + ' m, un héros risque de ne pas passer.';
  for (let i = 0; i < walls.length; i++) {
    const a = walls[i];
    for (let j = i + 1; j < walls.length; j++) {
      const b = walls[j], d = segSegDist([a.ax, a.az, a.bx, a.bz], [b.ax, b.az, b.bx, b.bz]) - a.r - b.r;
      if (d > 0.05 && d < WALL.gap) add('warn', 'wall-gap', gapMsg(d, 'le mur ' + (a.o + 1), 'le mur ' + (b.o + 1)), { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 });
    }
    [[a.ax, a.az], [a.bx, a.bz]].forEach(([x, z]) => { const d = -SDm(x, z) - a.r; if (d > 0.05 && d < WALL.gap) add('warn', 'wall-gap', gapMsg(d, 'le mur ' + (a.o + 1), 'la falaise'), { x, z }); });
  }
  const hzs = hazardsOf(L);
  if (inHazard(hzs, L.start.x, L.start.z, 3.5)) add('error', 'hazard-start', 'Le départ est dans une zone dangereuse (corail ou relief infranchissable) ou trop près de son bord.', L.start);
  if (inHazard(hzs, L.objective.x, L.objective.z)) add('error', 'hazard-goal', 'L\'objectif est dans une zone dangereuse (corail ou relief infranchissable).', L.objective);
  const dSG = Math.hypot(L.start.x - L.objective.x, L.start.z - L.objective.z);
  if (dSG < 40) add('warn', 'too-close', 'Départ et objectif sont à moins de 40 m : le niveau sera très court.', L.objective);
  const rep = reachability(L, [], cave);
  if (!rep.ok && L.objects.some((b) => b.t === 'wall' && b.hz > 0) && reachability({ ...L, objects: L.objects.map((b) => (b.t === 'wall' && b.hz > 0 ? { ...b, hz: 0 } : b)) }, [], cave).ok) add('error', 'wall-hazard-block', 'Le corail dangereux d\'une falaise intermédiaire ferme le passage du départ à l\'objectif.', L.start);
  else if (!rep.ok) add('error', 'unreachable', rep.reason === 'start' ? 'Le départ est enfermé par des obstacles.' : 'L\'objectif n\'est pas atteignable à pied depuis le départ.', rep.reason === 'start' ? L.start : L.objective);
  L.enemies.forEach((e, i) => {
    const name = 'Ennemi ' + (i + 1) + ' (' + e.k + ')';
    e.pts.forEach(([x, z], j) => {
      if (isSky(e.k)) { if (Math.max(Math.abs(x), Math.abs(z)) > half) add('error', 'enemy-out', name + ' : un point est hors de la carte.', { x, z }); }
      else if (!inb(x, z, 1)) add('error', 'enemy-out', name + ' : un point est hors de la zone jouable.', { x, z });
      else { const o = inObs(x, z, e.lv, 0.3); if (o) add('error', 'enemy-in-rock', name + ' est dans un rocher.', { x, z }); }
      if (Math.hypot(x - L.start.x, z - L.start.z) < 14 && !e.test) add('warn', 'enemy-near-start', name + ' est à moins de 14 m du départ.', { x, z });
    });
    if (e.lv === 0 && e.pts.length > 1) for (let j = 0; j < e.pts.length; j++) {
      const a = e.pts[j], b = e.pts[(j + 1) % e.pts.length], hit = obs.find((o) => blocksAt(o, 0) && obsHitsSeg(o, a[0], a[1], b[0], b[1]));
      if (hit) { add('warn', 'patrol-through-rock', name + ' : la patrouille traverse un obstacle.', { x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2 }); break; }
    }
    if (e.k !== 'globe' && e.pts.length < 2) add('warn', 'patrol-short', name + ' n\'a qu\'un point : il restera immobile.', { x: e.pts[0][0], z: e.pts[0][1] });
  });
  L.sonars.forEach(([x, z], i) => { if (!inb(x, z, 1)) add('warn', 'sonar-out', 'Méduse sonar ' + (i + 1) + ' hors de la zone jouable.', { x, z }); if (Math.hypot(x - L.start.x, z - L.start.z) < 8) add('warn', 'sonar-near-start', 'Méduse sonar ' + (i + 1) + ' trop près du départ.', { x, z }); });
  const real = L.enemies.filter((e) => !e.test);
  if (!real.length && !L.sonars.length) add('warn', 'no-enemy', 'Aucun ennemi : la partie sera sans risque.');
  const W = makeWalk(L);
  if (L.triggers.some((t) => !W.walk(t.x, t.z, 0))) add('warn', 'trigger-out', 'Une zone de déclenchement est hors de la zone jouable.');
  if (cave) {
    const full = rep.seen, n = rep.n, cl = rep.cell;
    /** Vrai si une case atteinte par le héros se trouve près du centre de la salle (à 40 % de son plus petit rayon), pour ne pas être trompé par un rocher posé juste au centre. */
    const at = (x, z, m) => { const i0 = Math.round((x + half) / cl), j0 = Math.round((z + half) / cl), k = Math.ceil(0.4 * m / cl); for (let j = j0 - k; j <= j0 + k; j++) for (let i = i0 - k; i <= i0 + k; i++) if (i >= 0 && j >= 0 && i < n && j < n && full[j * n + i]) return true; return false; };
    L.terrain.cave.rooms.forEach((r, i) => { if (!at(r[0], r[1], Math.min(r[2], r[3]))) add('warn', 'room-unreachable', 'La salle ' + (i + 1) + ' n\'est pas accessible depuis le départ.', { x: r[0], z: r[1] }); if (Math.max(Math.abs(r[0]) + r[2], Math.abs(r[1]) + r[2]) > 112) add('warn', 'room-outside', 'La salle ' + (i + 1) + ' dépasse la zone dessinée du monde (112 m du centre).', { x: r[0], z: r[1] }); });
  }
  if (cave) {
    const M = L.terrain.cave.mouths || [], full = rep.seen, n = rep.n, cl = rep.cell;
    const reached = (x, z) => { const i0 = Math.round((x + half) / cl), j0 = Math.round((z + half) / cl); for (let j = j0 - 2; j <= j0 + 2; j++) for (let i = i0 - 2; i <= i0 + 2; i++) if (i >= 0 && j >= 0 && i < n && j < n && full[j * n + i]) return true; return false; };
    M.forEach((m, i) => {
      const g = mouthGeom(m), name = 'Bouche ' + (i + 1), edge = Math.max(Math.abs(g.x), Math.abs(g.z));
      if (edge < half - 4) add('warn', 'mouth-detached', name + ' : elle est loin du bord de la carte, elle ne s\'ouvre pas sur la mer.', { x: g.x, z: g.z });
      else if (Math.max(Math.abs(g.x + g.dx * 6), Math.abs(g.z + g.dz * 6)) < edge - 0.5) add('warn', 'mouth-inward', name + ' : elle regarde vers l\'intérieur de la carte.', { x: g.x, z: g.z });
      else if (!reached(g.x - g.dx * 3, g.z - g.dz * 3)) add('warn', 'mouth-closed', name + ' : aucun passage ne la relie à la grotte depuis le départ.', { x: g.x, z: g.z });
    });
    if (!M.length) add('info', 'no-mouth', 'Grotte fermée : pas d\'entrée ni de sortie sur la mer (facultatif).');
  }
  /** Avertit si le chemin d'un garde ou d'un PNJ traverse la roche : points de passage reliés en boucle, segment hors de la zone praticable. */
  const wallCheck = (pts, code, name) => { for (let j = 0; j < pts.length && pts.length > 1; j++) { const a = pts[j], b = pts[(j + 1) % pts.length]; if (!W.clear(a[0], a[1], b[0], b[1], 0.3)) { add('warn', code, name + ' : le chemin traverse la roche.', { x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2 }); return; } } };
  L.enemies.forEach((e, i) => wallCheck(e.pts, 'patrol-through-wall', 'Ennemi ' + (i + 1) + ' (' + e.k + ')'));
  L.npcs.forEach((p, i) => { if (p.pts.some(([x, z]) => !inb(x, z, 0.5))) add('warn', 'npc-out', 'PNJ ' + (i + 1) + ' (' + p.k + ') : un point est hors de la zone jouable.', { x: p.pts[0][0], z: p.pts[0][1] }); else wallCheck(p.pts, 'npc-through-wall', 'PNJ ' + (i + 1) + ' (' + p.k + ')'); });
  L.terrain.faults.forEach((f, i) => {
    const g = faultGeom(f), name = 'Faille ' + (i + 1);
    if (Math.abs(SDm(g.x, g.z)) > 6) add('warn', 'fault-detached', name + ' : la bouche est loin du bord, elle ne perce pas la falaise.', { x: g.x, z: g.z });
    else if (SDm(g.ex, g.ez) < 4) add('warn', 'fault-short', name + ' : le fond est à peine dans la falaise, elle est trop courte ou mal orientée.', { x: g.ex, z: g.ez });
  });
  if (!L.triggers.length) add('info', 'no-trigger', 'Aucune zone de déclenchement (facultatif).');
  {
    // événements nommés et scènes (NIV18) : un événement émis par une zone ou un objet doit faire quelque chose, une scène doit avoir de quoi la jouer
    const sceneIds = new Set((L.scenes || []).map((s) => s.id)), binds = L.events || [];
    const bound = new Set([
      ...binds.filter((b) => b.do !== 'scene' || sceneIds.has(b.id)).map((b) => b.ev),
      ...(L.props || []).map((p) => p.need).filter(Boolean),
      ...(L.props || []).filter((p) => p.k === 'parchemin').map((p) => scrollEvent(p.id)),
    ]);
    const targeted = new Set(binds.filter((b) => b.do === 'scene').map((b) => b.id));
    new Set(emittedEvents(L)).forEach((ev) => { if (!bound.has(ev) && !SYSTEM_EVENTS.includes(ev)) add('warn', 'event-orphan', 'L\'événement « ' + ev + ' » n\'a ni scène ni action.'); });
    {
      const known = new Set([...emittedEvents(L), ...SYSTEM_EVENTS, ...binds.map((b) => b.ev)]);
      L.triggers.forEach((t) => { if (t.need && !new Set([...emittedEvents(L), ...SYSTEM_EVENTS, ...binds.map((b) => b.ev)]).has(t.need)) add('error', 'trigger-need-unknown', 'La zone attend l’événement « ' + t.need + ' » qui n’existe nulle part.', { x: t.x, z: t.z }); });
      (L.steps || []).forEach((s) => [s.from, s.done].forEach((ev) => { if (ev && !known.has(ev)) add('warn', 'step-event-unknown', 'L\'étape « ' + s.id + ' » attend l\'événement « ' + ev + ' » qui n\'existe nulle part.'); }));
    }
    (L.scenes || []).forEach((s) => { if (!targeted.has(s.id)) add('warn', 'scene-orphan', 'La scène « ' + s.id + ' » n\'a aucun événement pour la jouer.'); });
  }
  {
    // objets interactifs (ACT11), héros enfermés (NIV16), zone de victoire à quatre (OBJ07)
    const props = L.props || [], binds = L.events || [], ids = new Set(), dup = new Set();
    props.forEach((p) => { if (ids.has(p.id)) dup.add(p.id); ids.add(p.id); });
    dup.forEach((id) => { const p = props.find((q) => q.id === id); add('error', 'prop-id-dup', 'Deux objets interactifs portent l\'identifiant « ' + id + ' ».', p ? { x: p.x, z: p.z } : null); });
    props.forEach((p) => (p.opens || []).forEach((id) => { if (!ids.has(id)) add('error', 'prop-opens-unknown', 'L\'objet « ' + p.id + ' » ouvre « ' + id + ' », qui n\'existe pas.', { x: p.x, z: p.z }); }));
    const scrolls = props.filter((p) => p.k === 'parchemin');
    if (scrolls.length > PARCHEMIN.max) add('error', 'parchemin-count', 'Un niveau ne peut contenir plus de ' + PARCHEMIN.max + ' parchemins.', scrolls[PARCHEMIN.max] || null);
    scrolls.forEach((p) => {
      if (p.id.length > PARCHEMIN.maxId) add('error', 'parchemin-id', 'L’identifiant du parchemin « ' + p.id + ' » doit faire ' + PARCHEMIN.maxId + ' caractères au plus pour son événement de ramassage.', { x: p.x, z: p.z });
      if (!p.text) add('error', 'parchemin-empty', 'Le parchemin « ' + p.id + ' » ne contient aucun texte.', { x: p.x, z: p.z });
      if (!inb(p.x, p.z, 1) || inObs(p.x, p.z, p.lv || 0, 0.6)) add('error', 'parchemin-blocked', 'Le parchemin « ' + p.id + ' » est placé hors du passage praticable ou dans un obstacle.', { x: p.x, z: p.z });
    });
    props.forEach((p) => (p.closes || []).forEach((id) => {
      const target = props.find((q) => q.id === id);
      if (!target) add('error', 'prop-closes-unknown', 'L\'objet « ' + p.id + ' » ferme « ' + id + ' », qui n\'existe pas.', { x: p.x, z: p.z });
      else if (p.k !== 'levier' || target.k !== 'caserne') add('error', 'prop-closes-kind', 'Seul un levier peut fermer une caserne : « ' + p.id + ' » vers « ' + id + ' ».', { x: p.x, z: p.z });
    }));
    const opened = new Set([...props.flatMap((p) => p.opens || []), ...binds.filter((b) => b.do === 'open').map((b) => b.id)]);
    const team = teamOf(L);
    props.forEach((p) => {
      if (p.k === 'herse' && propStart(p) === 'closed' && !(p.who && p.who.length) && !opened.has(p.id)) add('warn', 'prop-closed-forever', 'La herse « ' + p.id + ' » est fermée et rien ne peut l\'ouvrir.', { x: p.x, z: p.z });
      const best = Math.max(0, ...HERO_IDS.filter((h, i) => (p.who && p.who.length ? p.who.includes(h) : team[i])).map((h) => HERO_LV_MAX[/** @type {'murene'} */ (h)]));
      if ((p.lv || 0) > best) add('warn', 'prop-lv-high', 'L\'objet « ' + p.id + ' » demande le niveau ' + p.lv + ' : aucun héros autorisé de l\'équipe ne monte jusque là.', { x: p.x, z: p.z });
    });
    const hs = L.heroStarts || [], wins = L.triggers.filter((t) => t.t === 'win');
    const rf = hs.length || wins.length ? (rep.seen ? rep : reachability(L, [], true)) : rep, seen = rf.seen;
    /** Vrai si une case atteinte depuis le départ se trouve à moins de rad mètres (plus une case) de (x, z). */
    const seenNear = (x, z, rad) => {
      if (!seen || !rf.n || !rf.cell) return false;
      const n = rf.n, cl = rf.cell, i0 = Math.round((x + half) / cl), j0 = Math.round((z + half) / cl), k = Math.ceil(rad / cl) + 1;
      for (let j = j0 - k; j <= j0 + k; j++) for (let i = i0 - k; i <= i0 + k; i++) if (i >= 0 && j >= 0 && i < n && j < n && seen[j * n + i] && Math.hypot(i * cl - half - x, j * cl - half - z) <= rad + cl) return true;
      return false;
    };
    hs.forEach((e) => {
      const name = 'Le départ de ' + e.k, lv = e.locked ? (e.lv || 0) : 0;
      if (!inb(e.x, e.z, 1) || inObs(e.x, e.z, lv, HERO_R) || inHazard(hzs, e.x, e.z)) add('error', 'hero-start-bad', name + ' est dans un mur, un rocher, une zone dangereuse ou hors de la carte.', { x: e.x, z: e.z });
      else if (!e.locked && rep.ok && !seenNear(e.x, e.z, 2)) add('error', 'hero-start-bad', name + ' ne rejoint pas l\'objectif à pied.', { x: e.x, z: e.z });
      if (e.locked && !binds.some((b) => b.do === 'unlock' && b.id === e.k)) add('error', 'locked-hero-no-key', e.k + ' démarre enfermé, mais aucun événement ne le déverrouille.', { x: e.x, z: e.z });
    });
    (L.spawns || []).forEach((s) => {
      if (!inb(s.x, s.z, 1) || inObs(s.x, s.z, 0, 0) || inHazard(hzs, s.x, s.z) || Math.hypot(s.x - L.start.x, s.z - L.start.z) < ALERT_COST.minDist) add('warn', 'spawn-bad', 'Un point d\'apparition est dans un mur, une zone dangereuse, hors de la carte ou à moins de ' + ALERT_COST.minDist + ' m du départ.', { x: s.x, z: s.z });
    });
    if (L.alertCost === true && alertCostOf(L) && !(L.spawns || []).length) add('warn', 'alertcost-no-spawn', 'Le coût de l\'alerte est actif, mais le niveau n\'a aucun point d\'apparition : aucun renfort ne viendra.');
    wins.forEach((t) => { if (rep.ok && !seenNear(t.x, t.z, t.r)) add('error', 'win-unreachable', 'Une zone de victoire n\'est pas atteignable à pied depuis le départ.', { x: t.x, z: t.z }); });
  }
  let overl = 0; for (let i = 0; i < L.objects.length && overl < 3; i++) for (let j = i + 1; j < L.objects.length; j++) { const a = L.objects[i], b = L.objects[j]; if (Math.hypot(a.x - b.x, a.z - b.z) < 0.9) { add('warn', 'overlap', 'Deux objets sont superposés.', { x: a.x, z: a.z }); overl++; break; } }
  if (L.objects.length >= LIMITS.objects) add('warn', 'objects-max', 'Nombre maximal d\'objets atteint (' + LIMITS.objects + ').');
  if (L.terrain.bumps.length >= LIMITS.bumps) add('warn', 'bumps-max', 'Nombre maximal de coups de pinceau de relief atteint (' + LIMITS.bumps + ').');
  const errors = issues.filter((i) => i.sev === 'error').length, warns = issues.filter((i) => i.sev === 'warn').length;
  return { ok: errors === 0, errors, warns, issues, reach: rep, stats: { hazards: hzs.length, objects: L.objects.length, enemies: L.enemies.length, sonars: L.sonars.length, npcs: L.npcs.length, obstacles: obs.length, bumps: L.terrain.bumps.length, triggers: L.triggers.length, distance: Math.round(dSG) } };
}

/**
 * Tire une position au hasard en favorisant les zones, à bonne distance du départ.
 * @param {()=>number} rng générateur à graine
 * @param {any} L niveau
 * @param {number[][]} list zones
 * @param {number} floor probabilité minimale hors zone
 * @param {number} clear distance minimale au départ
 * @param {ReturnType<typeof makeWalk>} [W] zone praticable, pour une grotte (sinon tout le carré convient)
 * @returns {number[]} position [x, z]
 */
function sampleZone(rng, L, list, floor, clear, W) {
  const h = L.half;
  for (let t = 0; t < 120; t++) {
    const x = -h + 3 + rng() * (2 * h - 6), z = -h + 3 + rng() * (2 * h - 6);
    if (Math.hypot(x - L.start.x, z - L.start.z) < clear) continue;
    if (W && !W.walk(x, z, 3)) continue;
    if (rng() < Math.max(floor, zoneWeight(list, x, z))) return [x, z];
  }
  if (W) { const r = L.terrain.cave.rooms[0]; return [r[0], r[1]]; }
  return [(rng() * 2 - 1) * h, (rng() * 2 - 1) * h];
}
/**
 * Tirage uniforme entre deux bornes avec un générateur donné.
 * @param {()=>number} rng générateur à graine
 * @param {number} a borne basse
 * @param {number} b borne haute
 * @returns {number}
 */
const rangeOf = (rng, a, b) => a + (b - a) * rng();

/**
 * Sème des piliers, rochers et arches au hasard en évitant le départ, l'objectif et les trajets des gardes.
 * @param {any} L niveau
 * @param {()=>number} rng générateur à graine
 * @param {number} [density] densité
 * @param {number[][]} [avoid] segments à éviter
 * @returns {any[]} objets
 */
export function scatterObjects(L, rng, density = 1, avoid = []) {
  const W = caveOn(L) ? makeWalk(L) : undefined, area = (L.half / 110) ** 2 * (W ? walkFraction(L) : 1), k = density * area, ob = /** @type {any[]} */ (obstaclesOf(L).filter((o) => o.t === 'wall')), far = (x, z, r) => ob.every((o) => obsDist(o, x, z) > o.r + r);
  /** Vrai si le disque (x, z, r) touche une patrouille déjà posée, avec une marge de 1,8 m. */
  const onPath = (x, z, r) => avoid.some((s) => segHitsCircle(s[0], s[1], s[2], s[3], { x, z, r: r + 1.8 }));
  /** Vrai si (x, z) est à moins de d mètres de l'objectif. */
  const nearGoal = (x, z, d) => Math.hypot(x - L.objective.x, z - L.objective.z) < d;
  /** Grotte : vrai si le disque (x, z, r) gênerait le passage d'un couloir, c'est à dire s'il est près de l'axe d'un passage là où les parois sont proches (à moins de 10 m d'un mur). */
  const onLane = (x, z, r) => !!W && W.sd(x, z) > -10 && L.terrain.cave.passages.some((p) => { const dx = p[2] - p[0], dz = p[3] - p[1], t = clamp(((x - p[0]) * dx + (z - p[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1); return Math.hypot(x - p[0] - dx * t, z - p[1] - dz * t) < p[4] / 2 + r + 2.5; });
  const pil = [], target = Math.round(34 * k);
  for (let t = 0; pil.length < target && t < 900; t++) {
    const [x, z] = sampleZone(rng, L, rockZones(L), 0.12, 14, W), r = rangeOf(rng, 1.5, 2.7), h = rangeOf(rng, 5, 10.5);
    if (nearGoal(x, z, 12) || onPath(x, z, r) || onLane(x, z, r) || !pil.every((s) => Math.hypot(x - s.x, z - s.z) > 13)) continue;
    pil.push({ t: 'pillar', x: r2(x), z: r2(z), r: r2(r), h: r2(h), yaw: r2(rng() * 3) }); ob.push({ x, z, r: r * 0.95 });
  }
  const bom = [], tb = Math.round(26 * k);
  for (let t = 0; bom.length < tb && t < 600; t++) {
    const [x, z] = sampleZone(rng, L, L.zones.reef, 0.0, 14, W), s = rangeOf(rng, 1.5, 3.2);
    if (!nearGoal(x, z, 14) && !onPath(x, z, s * 1.1) && !onLane(x, z, s * 1.1) && far(x, z, s * 1.25)) { bom.push({ t: 'bommie', x: r2(x), z: r2(z), s: r2(s), sy: r2(rangeOf(rng, 0.8, 1.3)), yaw: r2(rng() * TAU) }); ob.push({ x, z, r: s * 1.1 }); }
  }
  const arc = [], ta = Math.round(6 * k);
  for (let t = 0; arc.length < ta && t < 400; t++) {
    const [x, z] = sampleZone(rng, L, L.zones.reef, 0.0, 16, W), s = rangeOf(rng, 1.0, 1.5), yaw = rng() * TAU;
    if (!nearGoal(x, z, 16) && !onPath(x, z, 5 * s) && !onLane(x, z, 5 * s) && far(x, z, 5.8 * s)) {
      arc.push({ t: 'arch', x: r2(x), z: r2(z), s: r2(s), yaw: r2(yaw) });
      [-1, 1].forEach((q) => ob.push({ x: x + q * 3.6 * s * Math.cos(yaw), z: z - q * 3.6 * s * Math.sin(yaw), r: 1.15 * s }));
    }
  }
  return [...pil, ...bom, ...arc];
}

/**
 * Segments de patrouille des gardes (un point isolé donne un segment nul) : zones à garder libres d'objets.
 * @param {any} L niveau normalisé
 * @returns {number[][]} segments [x1, z1, x2, z2]
 */
export function enemySegments(L) {
  const out = [];
  L.enemies.forEach((e) => { const n = e.pts.length; for (let i = 0; i < n; i++) { const a = e.pts[i], b = e.pts[(i + 1) % n]; out.push([a[0], a[1], b[0], b[1]]); } });
  L.sonars.forEach(([x, z]) => out.push([x, z, x, z]));
  return out;
}

/**
 * Le Grand récif livré avec le jeu : 220 par 220, relief, zones, 18 gardes dont 5 globes d'essai et la baleine, 3 sonars, 16 PNJ.
 * @returns {any} niveau normalisé
 */
export function defaultLevel() {
  const L = emptyLevel('Grand récif');
  L.seed = 20261205; L.half = 110;
  L.terrain.canyon = [[22, -6], [40, -22], [62, -36], [86, -52], [100, -74]];
  L.terrain.reefs = [[8, 8, 12, 34, 2.0], [-20, 60, 6, 16, 1.3], [90, -10, 7, 18, 1.5], [-70, -30, 8, 20, 1.6], [50, -85, 6, 16, 1.3], [30, 80, 6, 14, 1.2]];
  L.zones.kelp = [[-34, -14, 30, 1], [-84, -62, 22, 0.7], [64, 50, 16, 0.5], [-55, 35, 14, 0.5], [100, -60, 12, 0.5]];
  L.zones.reef = [[8, 8, 34, 1], [-20, 60, 16, 0.7], [90, -10, 18, 0.8], [-70, -30, 20, 0.9], [50, -85, 16, 0.7], [30, 80, 14, 0.6]];
  L.zones.vent = [[50, 66, 20, 1], [-70, -85, 14, 0.8], [96, 20, 12, 0.6]];
  L.zones.grass = [[-60, 40, 26, 1], [-14, 52, 18, 0.8], [36, -50, 14, 0.5], [-78, -18, 14, 0.5], [70, 10, 16, 0.5]];
  L.zones.rock = [[-34, -14, 30, 0.6], [8, 8, 34, 0.4], [76, -74, 18, 0.8]];
  L.start = { x: -84, z: 66 }; L.objective = { x: 76, z: -74 };
  L.vents = [[50, 64], [60, 72], [42, 74], [-70, -85], [96, 20]];
  [[110, 38, Math.PI / 2, 26, 6], [-46, 110, 0, 22, 5], [20, -110, Math.PI, 30, 6.5], [-110, -52, -Math.PI / 2, 20, 5]].forEach((f, i) => addFault(L, f, FAULT_TEXTS[i % FAULT_TEXTS.length]));
  /** Fabrique la description d'un garde : espèce k, niveau lv, cap, points de patrouille, options en plus. */
  const E = (k, pts, lv = 0, heading = 0, o = {}) => ({ k, lv, heading, pts, ...o });
  L.enemies = [
    E('baudroie', [[40, -20], [58, -32], [76, -46], [64, -54], [46, -36]]),
    E('baudroie', [[-6, 22], [20, 36], [40, 16], [18, -6]]),
    E('baudroie', [[58, -96], [96, -96], [98, -64], [58, -62]]),
    E('baudroie', [[-50, -4], [-22, -36], [-12, -10], [-40, 12]]),
    E('requin', [[-96, -70], [-40, -96], [24, -98], [-30, -56]], 1),
    E('requin', [[62, 60], [96, 34], [100, 76], [70, 96]], 1),
    E('homard', [[52, 12], [68, 16], [64, 32], [48, 28]]),
    E('homard', [[44, 56], [58, 60], [52, 72], [40, 66]]),
    E('baleine', [[-70, -30], [-10, -70], [60, -10], [0, 50]], 4),
    ...[[-30, 28, 0.6, 0], [66, -18, 2.2, 1], [92, -86, 3.9, 2], [-26, 54, 5.2, 3]].map(([x, z, h, l]) => E('globe', [[x, z]], l, h)),
    ...[0, 1, 2, 3, 4].map((l, k) => E('globe', [[-92 + 12 * k, 46]], l, 0, { amp: 0.5, test: true })),
  ];
  L.sonars = [[-26, 14], [44, -14], [-50, 70]];
  L.objects = scatterObjects(L, mulberry32(L.seed), 1, enemySegments(L));
  const rng = mulberry32(77);
  L.npcs = [
    ...[[[-60, 0], [-20, -40], [30, -60], [60, -20], [20, 30], [-30, 50]], [[80, 40], [40, 80], [-10, 90], [-50, 70], [-20, 20], [40, 30]], [[-90, -30], [-70, -80], [-20, -90], [10, -50], [-40, -20]]].map((p) => ({ k: 'tortue', pts: p })),
    ...[[[-40, 60], [-10, 80], [20, 60], [0, 40]], [[60, 10], [90, 30], [100, 0], [70, -10]], [[-30, -60], [0, -80], [30, -70], [10, -50]], [[-90, 10], [-70, 40], [-50, 10], [-70, -10]]].map((p) => ({ k: 'raie', pts: p })),
  ];
  [[-34, -14], [-84, -62], [64, 50]].forEach(([cx, cz]) => { for (let j = 0; j < 3; j++) L.npcs.push({ k: 'hippo', pts: [[r2(cx + rangeOf(rng, -5, 5)), r2(cz + rangeOf(rng, -5, 5))]] }); });
  return normalizeLevel(L);
}

/**
 * La Grande grotte livrée avec le jeu : une seule falaise creusée de six salles géantes qui s'enchaînent, deux alcôves, un raccourci gardé et un gouffre dans la grande nef.
 * Départ dans le vestibule au nord ouest, objectif dans l'antre au sud ouest : il faut contourner toute la grotte par le nord et l'est, ou risquer le passage étroit du milieu.
 * @returns {any} niveau normalisé
 */
export function grandeGrotte() {
  const L = emptyLevel('Grande grotte');
  L.seed = 20261206; L.half = 110; L.terrain.ox = 137; L.terrain.oz = -92;
  L.terrain.cave.rooms = [[-70, 64, 30, 24, 0.35], [0, 78, 34, 22, -0.1], [72, 56, 28, 26, 0.6], [76, -20, 24, 28, 1.2], [2, -36, 46, 32, 0.1], [-76, -64, 26, 28, -0.4], [-72, 8, 13, 12, 0.5], [98, 94, 11, 11, 0]];
  L.terrain.cave.passages = [[-70, 64, 0, 78, 9], [0, 78, 72, 56, 8], [72, 56, 76, -20, 8], [76, -20, 2, -36, 10], [2, -36, -76, -64, 9], [0, 78, 2, -36, 7], [-70, 64, -72, 8, 6], [72, 56, 98, 94, 6], [-70, 64, -110, 72, 11], [-76, -64, -90, -110, 10]];
  L.terrain.cave.mouths = [[-110, 72, -Math.PI / 2, 15], [-90, -110, Math.PI, 14]];
  L.terrain.canyon = [[-34, -34], [-6, -42], [20, -30], [40, -42]]; L.terrain.canyonDepth = 9;
  L.terrain.reefs = [[78, -22, 6, 16, 1.6], [-12, 70, 6, 14, 1.3], [-20, -40, 7, 18, 1.5], [-80, -70, 5, 12, 1.2]];
  L.terrain.bumps = [[-60, 56, 7, 1.0], [14, 84, 6, -1.0], [60, 44, 8, -1.1], [62, -4, 7, 1.2], [-40, -24, 8, 1.1], [30, -50, 8, -1.0], [-86, -50, 7, 1.0]];
  L.zones.kelp = [[-62, 60, 22, 1], [-84, 50, 12, 0.6], [10, 84, 16, 0.5], [-80, -70, 18, 0.7], [-72, 8, 10, 0.9]];
  L.zones.reef = [[78, -22, 18, 0.8], [-12, 70, 14, 0.6], [-20, -40, 16, 0.7], [-80, -70, 12, 0.5]];
  L.zones.vent = [[72, 56, 20, 1], [98, 94, 9, 0.8], [30, -46, 12, 0.6], [-84, -52, 10, 0.7]];
  L.zones.grass = [[-50, 70, 16, 0.8], [-8, -26, 22, 0.6], [-66, -76, 14, 0.5], [0, 84, 14, 0.5]];
  L.zones.rock = [[24, 70, 14, 0.8], [60, -34, 14, 0.8], [38, -24, 16, 0.6], [-96, -60, 12, 0.7], [-96, 70, 14, 0.6]];
  L.vents = [[66, 60], [78, 50], [74, 66], [84, 58], [98, 94], [30, -46], [-84, -52]];
  L.start = { x: -92, z: 69 }; L.objective = { x: -86, z: -96 };
  /** Fabrique la description d'un garde : espèce k, niveau lv, cap, points de patrouille, options en plus. */
  const E = (k, pts, lv = 0, heading = 0, o = {}) => ({ k, lv, heading, pts, ...o });
  L.enemies = [
    E('baudroie', [[-14, 74], [2, 72], [6, 88], [-10, 90]]), E('baudroie', [[18, 66], [30, 76], [20, 86], [10, 80]]),
    E('requin', [[0.8, 58], [1.5, -9]], 1),
    E('homard', [[60, 56], [70, 52], [74, 62], [62, 66]]), E('homard', [[78, 44], [88, 52], [84, 62], [78, 56]]), E('baudroie', [[56, 44], [76, 36], [90, 54], [66, 72]]),
    E('requin', [[66, -30], [90, -24], [84, -8], [64, -12]], 1), E('globe', [[78, -32]], 0, 0.5), E('globe', [[70, -6]], 2, 2.2),
    E('baleine', [[-12, -38], [4, -24], [20, -38], [4, -50]], 4),
    E('baudroie', [[-28, -28], [-16, -18], [-26, -20]]), E('baudroie', [[26, -54], [38, -44], [30, -34]]), E('globe', [[12, -14]], 1, 1.1),
    E('baudroie', [[-66, -54], [-56, -66], [-70, -78]]), E('baudroie', [[-92, -52], [-84, -44], [-96, -62]]), E('globe', [[-60, -48]], 2, 3.3),
  ];
  L.sonars = [[-18, 66], [90, -34], [-26, -52]];
  L.objects = scatterObjects(L, mulberry32(L.seed), 1.5, enemySegments(L));
  const rng = mulberry32(88);
  L.npcs = [
    { k: 'tortue', pts: [[-78, 60], [-62, 70], [-50, 56], [-64, 48]] }, { k: 'tortue', pts: [[-14, 84], [8, 90], [24, 80], [4, 68]] }, { k: 'tortue', pts: [[-30, -40], [-10, -52], [14, -40], [-8, -28]] },
    { k: 'raie', pts: [[62, 48], [84, 56], [74, 70], [60, 62]] }, { k: 'raie', pts: [[66, -30], [88, -18], [72, -6], [64, -18]] }, { k: 'raie', pts: [[-6, -46], [22, -50], [34, -36], [10, -28]] },
  ];
  [[-72, 8], [-72, 8], [-72, 8], [-62, 60], [-62, 60], [-80, -70], [-80, -70]].forEach(([cx, cz]) => L.npcs.push({ k: 'hippo', pts: [[r2(cx + rangeOf(rng, -5, 5)), r2(cz + rangeOf(rng, -5, 5))]] }));
  L.triggers = [
    { t: 'msg', x: 0, z: 78, r: 18, text: 'Une galerie immense : des lanternes vivantes dansent sous la voûte' },
    { t: 'msg', x: 1, z: 52, r: 6, text: 'Un passage étroit : un requin y fait des allers retours' },
    { t: 'msg', x: 72, z: 56, r: 16, text: 'L\'eau se réchauffe : des cheminées fument au fond de la salle' },
    { t: 'msg', x: 2, z: -36, r: 20, text: 'La grande nef : un chant sourd monte du gouffre, quelque chose veille' },
    { t: 'msg', x: -72, z: 8, r: 8, text: 'Une alcôve cachée : des hippocampes dorment dans les algues' },
  ];
  return normalizeLevel(L);
}
/**
 * Mission 1 : le Bagne de la Vase (données de mission1.js, posées sur un niveau vide puis normalisées).
 * @returns {any} niveau complet et valide
 */
export function bagne() {
  const L = emptyLevel('Bagne de la Vase');
  return normalizeLevel({ ...L, ...bagneData() });
}
/** Cartes livrées avec le jeu, par identifiant : le Grand récif, la Grande grotte et la Mission 1. */
export const BUILTIN_LEVELS = { recif: defaultLevel, grotte: grandeGrotte, bagne };
/**
 * Genre de chaque niveau livré : `mission` (écran Missions, ne se modifie pas, se copie) ou `carte` (écran Cartes et éditeur). Une nouvelle mission s'ajoute ici et dans BUILTIN_LEVELS, sans toucher aux écrans (UI11).
 * @type {Record<string, 'mission'|'carte'>}
 */
export const BUILTIN_KIND = { recif: 'carte', grotte: 'carte', bagne: 'mission' };
/**
 * Genre d'un niveau de la sélection : `mission` pour une mission livrée, `carte` pour tout le reste (cartes livrées, générée, enregistrées, importées).
 * @param {string} id identifiant de la sélection ('recif', 'bagne', 'gen', 'slot:...')
 * @returns {'mission'|'carte'}
 */
export const kindOf = (id) => (Object.prototype.hasOwnProperty.call(BUILTIN_KIND, id) ? BUILTIN_KIND[id] : 'carte');

/* ------------------------------------------------------------ générateur */
/** Phrases affichées en entrant dans la salle d'une faille (80 caractères au plus). */
const FAULT_TEXTS = ['Une faille dans la falaise : de l\'eau chaude monte du fond', 'Au bout de la faille, une salle cachée que personne ne garde', 'Des sources chaudes éclairent la roche au fond de la faille'];
/**
 * Ajoute une faille à un niveau avec ce qui l'habille : une cheminée chaude au centre de la salle, une zone de décor et un message d'entrée.
 * @param {any} L niveau en construction
 * @param {number[]} f faille [x, z, direction, longueur, largeur]
 * @param {string} [text] message affiché à l'entrée de la salle
 */
export function addFault(L, f, text) {
  if (L.terrain.faults.length >= LIMITS.faults) return;
  L.terrain.faults.push(f.map(r2)); const g = faultGeom(f);
  if (L.vents.length < LIMITS.vents) L.vents.push([r2(g.ex), r2(g.ez)]);
  if (L.zones.vent.length < LIMITS.zones) L.zones.vent.push([r2(g.ex), r2(g.ez), r2(g.cr + 3), 0.8]);
  if (text && L.triggers.length < LIMITS.triggers) L.triggers.push({ t: 'msg', x: r2(g.ex), z: r2(g.ez), r: r2(g.cr + 2), text: text.slice(0, 100) });
}
/**
 * Perce des failles dans les côtés de la falaise d'une carte générée, loin du départ, de l'objectif et les unes des autres.
 * @param {any} L niveau en construction
 * @param {()=>number} rng générateur à graine
 * @param {number} count nombre de failles voulu
 */
function placeFaults(L, rng, count) {
  const half = L.half, rr = (a, b) => rangeOf(rng, a, b), used = [], sides = [[1, 0, Math.PI / 2], [-1, 0, -Math.PI / 2], [0, 1, 0], [0, -1, Math.PI]];
  for (let t = 0; t < 60 && used.length < count; t++) {
    const s = sides[Math.floor(rng() * 4)], along = rr(-half + 24, half - 24), x = s[0] ? s[0] * half : along, z = s[1] ? s[1] * half : along;
    if (Math.hypot(x - L.start.x, z - L.start.z) < 30 || Math.hypot(x - L.objective.x, z - L.objective.z) < 24 || !used.every((u) => Math.hypot(x - u[0], z - u[1]) > 50)) continue;
    used.push([x, z]); addFault(L, [x, z, s[2], rr(14, 28), rr(4.6, 7.5)], FAULT_TEXTS[used.length % FAULT_TEXTS.length]);
  }
}

export const GEN_DEFAULTS = { seed: 1, size: 'M', density: 1, enemies: 10, zones: 1, canyon: true, faults: true, shape: 'square', rooms: 5 };
export const GEN_RANGES = { density: [0.3, 1.6], enemies: [0, 24], zones: [0.5, 1.6], rooms: [3, 7] };

/**
 * Complète et borne les paramètres de génération (graine, taille, densité, ennemis, zones, canyon).
 * @param {any} p paramètres candidats
 * @returns {typeof GEN_DEFAULTS}
 */
export function genParams(p) {
  const d = { ...GEN_DEFAULTS, ...(p || {}) };
  d.size = SIZES[d.size] ? d.size : 'M';
  d.density = clamp(num(d.density, 1), GEN_RANGES.density[0], GEN_RANGES.density[1]);
  d.enemies = clamp(Math.round(num(d.enemies, 10)), GEN_RANGES.enemies[0], GEN_RANGES.enemies[1]);
  d.zones = clamp(num(d.zones, 1), GEN_RANGES.zones[0], GEN_RANGES.zones[1]);
  d.canyon = !!d.canyon; d.faults = !!d.faults;
  d.shape = d.shape === 'cave' ? 'cave' : 'square'; d.rooms = clamp(Math.round(num(d.rooms, 5)), GEN_RANGES.rooms[0], GEN_RANGES.rooms[1]);
  d.seed = Math.floor(num(d.seed, 1)) >>> 0;
  return d;
}

/**
 * Une tentative de génération complète d'un niveau pour une graine et une tentative données.
 * @param {number} seed graine
 * @param {any} P paramètres validés
 * @param {number} attempt numéro de tentative
 * @returns {any} niveau normalisé
 */
function buildOnce(seed, P, attempt) {
  const rng = mulberry32((seed >>> 0) + attempt * 7919), rr = (a, b) => rangeOf(rng, a, b), half = SIZES[P.size], area = (half / 110) ** 2;
  const L = emptyLevel('Carte générée ' + (seed >>> 0)); L.seed = seed >>> 0; L.half = half; L.decor.density = r2(clamp(P.density, 0.3, 1.6));
  L.terrain.ox = r2(rr(-200, 200)); L.terrain.oz = r2(rr(-200, 200));
  const corner = Math.floor(rng() * 4), sx = corner & 1 ? 1 : -1, sz = corner & 2 ? 1 : -1;
  L.start = { x: r2(sx * half * rr(0.7, 0.82)), z: r2(sz * half * rr(0.7, 0.82)) };
  L.objective = { x: r2(-sx * half * rr(0.55, 0.78)), z: r2(-sz * half * rr(0.55, 0.78)) };
  /** Vrai si (x, z) est à plus de d mètres de tous les points de la liste. */
  const far = (x, z, d, list) => list.every((p) => Math.hypot(x - p[0], z - p[1]) > d);
  /** Vrai si (x, z) est hors des zones réservées au départ (26 m) et à l'objectif (16 m). */
  const free = (x, z) => Math.hypot(x - L.start.x, z - L.start.z) > 26 && Math.hypot(x - L.objective.x, z - L.objective.z) > 16;
  /** Tire une coordonnée au hasard à l'intérieur du monde, en gardant une marge m avec le bord. */
  const inside = (m) => (rng() * 2 - 1) * (half - m);
  // canyon du premier tiers à l'objectif, avec des détours
  if (P.canyon) {
    const n = 4 + Math.floor(rng() * 3), dx = L.objective.x - L.start.x, dz = L.objective.z - L.start.z, len = Math.hypot(dx, dz), nx = -dz / len, nz2 = dx / len;
    for (let i = 0; i < n; i++) { const t = 0.22 + 0.7 * i / (n - 1), off = rr(-0.16, 0.16) * half * (i === n - 1 ? 0.3 : 1); L.terrain.canyon.push([r2(clamp(L.start.x + dx * t + nx * off, -half + 6, half - 6)), r2(clamp(L.start.z + dz * t + nz2 * off, -half + 6, half - 6))]); }
  }
  // récifs et zones de décor
  const nReef = Math.round((3 + rng() * 3) * area * P.zones + 0.5), reefC = [];
  for (let t = 0; reefC.length < nReef && t < 200; t++) { const x = inside(14), z = inside(14); if (free(x, z) && far(x, z, 28, reefC)) { reefC.push([x, z]); const r1 = rr(6, 11), r2_ = r1 * rr(2.2, 3.2); L.terrain.reefs.push([r2(x), r2(z), r2(r1), r2(r2_), r2(rr(1.1, 2))]); L.zones.reef.push([r2(x), r2(z), r2(r2_ * 1.05), r2(rr(0.6, 1))]); } }
  const nKelp = Math.round((3 + rng() * 3) * area * P.zones + 0.5), kc = [];
  for (let t = 0; kc.length < nKelp && t < 200; t++) { const x = inside(10), z = inside(10); if (Math.hypot(x - L.start.x, z - L.start.z) > 14 && far(x, z, 22, kc)) { kc.push([x, z]); L.zones.kelp.push([r2(x), r2(z), r2(rr(12, 28)), r2(rr(0.5, 1))]); } }
  const nVent = Math.max(1, Math.round((2 + rng() * 2) * area * P.zones)), vc = [];
  for (let t = 0; vc.length < nVent && t < 200; t++) { const x = inside(12), z = inside(12); if (free(x, z) && far(x, z, 30, vc)) { vc.push([x, z]); L.zones.vent.push([r2(x), r2(z), r2(rr(12, 20)), r2(rr(0.6, 1))]); const k = 1 + Math.floor(rng() * 3); for (let j = 0; j < k; j++) L.vents.push([r2(x + rr(-6, 6)), r2(z + rr(-6, 6))]); } }
  const nGr = Math.round((3 + rng() * 3) * area * P.zones + 0.5);
  for (let t = 0; t < nGr; t++) L.zones.grass.push([r2(inside(10)), r2(inside(10)), r2(rr(12, 26)), r2(rr(0.4, 1))]);
  for (let t = 0; t < Math.max(1, Math.round(2 * area)); t++) L.zones.rock.push([r2(inside(14)), r2(inside(14)), r2(rr(16, 30)), r2(rr(0.4, 0.8))]);
  // quelques bosses et creux supplémentaires
  const nb = Math.round(rr(6, 14) * area * P.zones);
  for (let t = 0; t < nb; t++) { const x = inside(8), z = inside(8); if (free(x, z)) L.terrain.bumps.push([r2(x), r2(z), r2(rr(5, 12)), r2(rr(-1.2, 1.4))]); }
  L.objects = scatterObjects(L, rng, P.density).slice(0, LIMITS.objects);
  placeEnemies(L, rng, P.enemies);
  const ns = clamp(Math.round(rr(1, 3) * Math.max(0.7, area * 1.4)), 0, 4);
  for (let i = 0; i < ns; i++) { const x = inside(12), z = inside(12); if (Math.hypot(x - L.start.x, z - L.start.z) > 24) L.sonars.push([r2(x), r2(z)]); }
  placeNpcs(L, rng, kc);
  // canyon plus ou moins profond et failles de falaise : flux de hasard à part pour ne pas changer le reste de la carte
  const rng2 = mulberry32((seed >>> 0) + attempt * 104729 + 31337);
  L.terrain.canyonDepth = r2(rangeOf(rng2, 6.5, 11));
  if (P.faults) placeFaults(L, rng2, P.size === 'S' ? 2 : P.size === 'M' ? 3 : 4);
  L.gen = { ...P, attempt };
  return normalizeLevel(L);
}

/**
 * Place les gardes d'un niveau généré : boucles de patrouille pour les baudroies, requins et homards, positions fixes pour les poissons-globes, puis une baleine à partir de 6 gardes.
 * @param {any} L niveau en construction
 * @param {()=>number} rng générateur à graine
 * @param {number} count nombre de gardes demandé
 */
function placeEnemies(L, rng, count) {
  const half = L.half, rr = (a, b) => rangeOf(rng, a, b), obs = obstaclesOf(L);
  /** Vrai si (x, z) est dans le monde, à 5 m du bord, et ne touche aucun obstacle du niveau lv. */
  const okPt = (x, z, lv) => Math.abs(x) < half - 5 && Math.abs(z) < half - 5 && !obs.some((o) => blocksAt(o, lv) && obsDist(o, x, z) < o.r + 1.6);
  /** Tire n points de patrouille en cercle autour de (cx, cz), de rayon rad ; renvoie null si un point ou un segment est bloqué. */
  const loop = (cx, cz, rad, n, lv) => {
    const a0 = rng() * TAU, pts = [];
    for (let i = 0; i < n; i++) { const a = a0 + i * TAU / n + rr(-0.3, 0.3), r = rad * rr(0.75, 1.25); pts.push([r2(cx + Math.cos(a) * r), r2(cz + Math.sin(a) * r)]); }
    for (let i = 0; i < n; i++) { if (!okPt(pts[i][0], pts[i][1], lv)) return null; const b = pts[(i + 1) % n]; if (lv === 0 && obs.some((o) => blocksAt(o, 0) && obsHitsSeg(o, pts[i][0], pts[i][1], b[0], b[1], 1))) return null; }
    return pts;
  };
  /** Choisit l'espèce du garde i : toujours une baudroie en premier, puis tirage pondéré entre baudroie, requin, homard et poisson-globe. */
  const pickKind = (i) => { if (i === 0) return 'baudroie'; const r = rng(); return r < 0.36 ? 'baudroie' : r < 0.56 ? 'requin' : r < 0.78 ? 'homard' : 'globe'; };
  for (let i = 0; i < count; i++) {
    const k = pickKind(i); let placed = false;
    for (let t = 0; t < 60 && !placed; t++) {
      let cx = (rng() * 2 - 1) * (half - 12), cz = (rng() * 2 - 1) * (half - 12);
      if (i === 0) { const a = rng() * TAU, d = rr(16, 26); cx = L.objective.x + Math.cos(a) * d; cz = L.objective.z + Math.sin(a) * d; }
      if (Math.hypot(cx - L.start.x, cz - L.start.z) < 38) continue;
      if (k === 'globe') {
        const lv = [0, 0, 0, 1, 1, 2, 3, 4][Math.floor(rng() * 8)];
        if (okPt(cx, cz, lv) && Math.hypot(cx - L.objective.x, cz - L.objective.z) > 10) { L.enemies.push({ k, lv, heading: r2(rng() * TAU), pts: [[r2(cx), r2(cz)]] }); placed = true; }
      } else {
        const lv = k === 'requin' ? 1 : 0, pts = loop(cx, cz, k === 'requin' ? rr(26, 40) : k === 'baudroie' ? rr(12, 22) : rr(7, 13), 4, lv);
        if (pts && pts.every((p) => Math.hypot(p[0] - L.start.x, p[1] - L.start.z) > 30)) { L.enemies.push({ k, lv, heading: 0, pts }); placed = true; }
      }
    }
  }
  if (count >= 6) placeWhale(L, okPt);
}

/**
 * Ajoute une baleine (garde de grande taille, toujours au niveau 4) sur une boucle large autour du centre.
 * Elle utilise sa propre graine, dérivée de celle du niveau, pour ne pas changer le reste de la génération.
 * @param {any} L niveau en cours de construction
 * @param {(x: number, z: number, lv: number) => boolean} okPt test de position libre
 */
function placeWhale(L, okPt) {
  const rng = mulberry32((L.seed ^ 0x57a1e) >>> 0), half = L.half;
  for (let t = 0; t < 40; t++) {
    const rad = half * (0.35 + rng() * 0.25), a0 = rng() * TAU, pts = [];
    for (let i = 0; i < 4; i++) { const a = a0 + i * TAU / 4; pts.push([r2(Math.cos(a) * rad), r2(Math.sin(a) * rad)]); }
    if (pts.every((p) => okPt(p[0], p[1], 4) && Math.hypot(p[0] - L.start.x, p[1] - L.start.z) > 40)) { L.enemies.push({ k: 'baleine', lv: 4, heading: 0, pts }); return; }
  }
}

/**
 * Place les PNJ neutres d'un niveau généré : tortues et raies en parcours, hippocampes près des algues.
 * @param {any} L niveau en construction
 * @param {()=>number} rng générateur à graine
 * @param {number[][]} kelpCenters centres des zones d'algues
 */
function placeNpcs(L, rng, kelpCenters) {
  const half = L.half, rr = (a, b) => rangeOf(rng, a, b), path = (n, spread) => { const pts = []; for (let i = 0; i < n; i++) pts.push([r2((rng() * 2 - 1) * (half - 12) * spread), r2((rng() * 2 - 1) * (half - 12) * spread)]); return pts; };
  for (let i = 0; i < 3; i++) L.npcs.push({ k: 'tortue', pts: path(6, 1) });
  for (let i = 0; i < 4; i++) L.npcs.push({ k: 'raie', pts: path(4, 0.9) });
  kelpCenters.slice(0, 3).forEach(([cx, cz]) => { for (let j = 0; j < 3; j++) L.npcs.push({ k: 'hippo', pts: [[r2(cx + rr(-5, 5)), r2(cz + rr(-5, 5))]] }); });
}

/* ------------------------------------------------------------ grottes : salles enchaînées */
/** Phrases affichées en entrant dans une salle de grotte (80 caractères au plus). */
const CAVE_TEXTS = ['La voûte se perd dans l\'ombre : le courant porte des échos lointains', 'Une salle immense, aux parois luisantes d\'humidité', 'L\'eau se réchauffe : des cheminées fument au fond de la salle', 'Des colonnes de roche montent vers un plafond invisible', 'Ici, le silence est trop épais pour être honnête'];
/**
 * Part de la carte qui est praticable (de 0 à 1), mesurée sur une grille de 40 par 40 : sert à régler la densité du décor d'une grotte.
 * @param {any} L niveau normalisé
 * @returns {number}
 */
function walkFraction(L) {
  const sd = edgeSD(L), n = 40, h = L.half; let c = 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (sd(-h + (i + 0.5) * 2 * h / n, -h + (j + 0.5) * 2 * h / n) <= -3) c++;
  return c / (n * n);
}
/**
 * Une tentative de génération d'une grotte : une chaîne de salles du coin du départ vers le coin opposé, reliées par des passages, avec raccourcis et alcôves, puis le décor, les gardes et les PNJ placés salle par salle.
 * @param {number} seed graine
 * @param {any} P paramètres validés
 * @param {number} attempt numéro de tentative
 * @returns {any} niveau normalisé
 */
function buildCave(seed, P, attempt) {
  const rng = mulberry32((seed >>> 0) + attempt * 7919 + 4242), rr = (a, b) => rangeOf(rng, a, b), half = SIZES[P.size];
  const L = emptyLevel('Grotte générée ' + (seed >>> 0)); L.seed = seed >>> 0; L.half = half; L.decor.density = r2(clamp(P.density, 0.3, 1.6));
  L.terrain.ox = r2(rr(-200, 200)); L.terrain.oz = r2(rr(-200, 200));
  const corner = Math.floor(rng() * 4), sx = corner & 1 ? 1 : -1, sz = corner & 2 ? 1 : -1, lim = Math.min(half + 2, 110);
  /** Chaîne de n salles {x, z, rx, rz, yaw} qui avance vers le coin opposé en zigzaguant ; null si elle sort de la carte ou se recoupe. */
  const chain = (n) => {
    const out = [], goal = [-sx * half * 0.6, -sz * half * 0.6];
    for (let i = 0; i < n; i++) {
      const base = half * rr(0.2, 0.29), ra = rr(0.8, 1.25), rx = clamp(base * ra, 11, 44), rz = clamp(base / ra, 11, 44), yaw = rr(0, Math.PI), R = Math.max(rx, rz);
      let x, z;
      if (!i) { x = sx * half * rr(0.45, 0.6); z = sz * half * rr(0.45, 0.6); }
      else { const p = out[i - 1], ang = Math.atan2(goal[1] - p.z, goal[0] - p.x) + rr(-1.1, 1.1), d = (Math.max(p.rx, p.rz) + R) * rr(0.95, 1.2); x = p.x + Math.cos(ang) * d; z = p.z + Math.sin(ang) * d; }
      if (Math.abs(x) + R > lim || Math.abs(z) + R > lim) return null;
      if (out.some((o, j) => j < i - 1 && Math.hypot(o.x - x, o.z - z) < Math.max(o.rx, o.rz) + R + 8)) return null;
      out.push({ x, z, rx, rz, yaw });
    }
    return out;
  };
  let rooms = null, N = Math.min(P.rooms, P.size === 'S' ? 4 : P.size === 'M' ? 6 : 7);
  for (; N >= 3 && !rooms; N--) for (let t = 0; t < 60 && !rooms; t++) rooms = chain(N);
  if (!rooms) rooms = [{ x: -sx * 0, z: 0, rx: half * 0.45, rz: half * 0.4, yaw: 0 }]; N = rooms.length;
  const radius = (r) => Math.max(r.rx, r.rz);
  const passages = [];
  for (let i = 0; i + 1 < N; i++) passages.push([rooms[i].x, rooms[i].z, rooms[i + 1].x, rooms[i + 1].z, rr(7, 11)]);
  for (let i = 0; i + 2 < N; i++) if (rng() < 0.4 && Math.hypot(rooms[i].x - rooms[i + 2].x, rooms[i].z - rooms[i + 2].z) < (radius(rooms[i]) + radius(rooms[i + 2])) * 1.4) passages.push([rooms[i].x, rooms[i].z, rooms[i + 2].x, rooms[i + 2].z, rr(6, 8)]);
  // alcôves : petites salles en cul de sac accrochées à une salle
  for (let k = 0, want = N >= 5 ? 2 : N >= 4 ? 1 : 0, tries = 0; k < want && tries < 30; tries++) {
    const j = 1 + Math.floor(rng() * Math.max(1, N - 1)), b = rooms[Math.min(j, N - 1)], a = rr(0, TAU), r = rr(9, 13), d = radius(b) + r + rr(8, 14), x = b.x + Math.cos(a) * d, z = b.z + Math.sin(a) * d;
    if (Math.abs(x) + r > lim || Math.abs(z) + r > lim || rooms.some((o, q) => q !== Math.min(j, N - 1) && Math.hypot(o.x - x, o.z - z) < radius(o) + r + 8)) continue;
    rooms.push({ x, z, rx: r, rz: r * rr(0.85, 1.1), yaw: rr(0, Math.PI) }); passages.push([b.x, b.z, x, z, 6]); k++;
  }
  L.terrain.cave.rooms = rooms.map((r) => [r2(r.x), r2(r.z), r2(r.rx), r2(r.rz), r2(r.yaw)]);
  /**
   * Bouche de grotte pour la salle r : sur le bord de la carte du côté (sgx, sgz), le plus proche des deux. Renvoie la bouche, le passage qui la relie à la salle et la direction de la salle vers la bouche.
   */
  const mouthFor = (r, sgx, sgz) => {
    const w = r2(rr(13, 18)), dX = half - sgx * r.x, dZ = half - sgz * r.z, onX = dX <= dZ, k = half - w;
    const px = onX ? sgx * half : clamp(r.x, -k, k), pz = onX ? clamp(r.z, -k, k) : sgz * half, yaw = onX ? sgx * Math.PI / 2 : sgz > 0 ? 0 : Math.PI;
    const dist = Math.hypot(px - r.x, pz - r.z) || 1;
    return { mouth: [px, pz, yaw, w], passage: [r.x, r.z, px, pz, w * 0.8], dir: [(px - r.x) / dist, (pz - r.z) / dist], dist, px, pz };
  };
  const mIn = mouthFor(rooms[0], sx, sz), mOut = mouthFor(rooms[N - 1], -sx, -sz);
  L.terrain.cave.passages = passages.slice(0, LIMITS.passages - 2).concat([mIn.passage, mOut.passage]).map((p) => p.map(r2));
  L.terrain.cave.mouths = [mIn.mouth, mOut.mouth].map((m) => m.map(r2));
  const mn = (r) => Math.min(r.rx, r.rz);
  // le départ est dans le couloir de l'entrée (assez loin de la mer pour que toute l'équipe tienne), l'objectif dans celui de la sortie
  { const W0 = makeWalk(L); let back = 18; const at = (b) => ({ x: r2(mIn.px - mIn.dir[0] * b), z: r2(mIn.pz - mIn.dir[1] * b) });
    while (back < mIn.dist && !HERO_OFFSETS.every(([ox, oz]) => W0.walk(at(back).x + ox, at(back).z + oz, HERO_R + 0.4))) back += 2;
    L.start = at(Math.min(back, mIn.dist)); }
  L.objective = { x: r2(mOut.px - mOut.dir[0] * 11), z: r2(mOut.pz - mOut.dir[1] * 11) };
  /** Point au hasard dans la salle r, à la fraction f de son plus petit rayon au plus du centre. */
  const inRoom = (r, f) => { const a = rr(0, TAU), d = Math.sqrt(rng()) * f * mn(r); return [r.x + Math.cos(a) * d, r.z + Math.sin(a) * d]; };
  // décor salle par salle
  const kc = [];
  rooms.forEach((r, i) => {
    if (rng() < 0.65) { const [x, z] = inRoom(r, 0.5); kc.push([x, z]); L.zones.kelp.push([r2(x), r2(z), r2(mn(r) * rr(0.6, 0.95)), r2(rr(0.5, 1))]); }
    if (rng() < 0.55 && L.terrain.reefs.length < LIMITS.reefs) { const [x, z] = inRoom(r, 0.45), r1 = rr(5, 9), r2_ = r1 * rr(2, 2.8); L.terrain.reefs.push([r2(x), r2(z), r2(r1), r2(r2_), r2(rr(1.1, 1.8))]); L.zones.reef.push([r2(x), r2(z), r2(r2_ * 1.05), r2(rr(0.6, 1))]); }
    if (rng() < 0.5) { const [x, z] = inRoom(r, 0.6); L.zones.grass.push([r2(x), r2(z), r2(mn(r) * rr(0.5, 0.8)), r2(rr(0.4, 1))]); }
    if (i > 0 && rng() < 0.55) { const [x, z] = inRoom(r, 0.45); L.zones.vent.push([r2(x), r2(z), r2(rr(9, 15)), r2(rr(0.6, 1))]); for (let j = 0, k = 1 + Math.floor(rng() * 3); j < k && L.vents.length < LIMITS.vents; j++) L.vents.push([r2(x + rr(-5, 5)), r2(z + rr(-5, 5))]); }
    const a = rr(0, TAU); L.zones.rock.push([r2(r.x + Math.cos(a) * mn(r) * 0.6), r2(r.z + Math.sin(a) * mn(r) * 0.6), r2(rr(10, 18)), r2(rr(0.5, 0.9))]);
    if (rng() < 0.6) { const [x, z] = inRoom(r, 0.6); L.terrain.bumps.push([r2(x), r2(z), r2(rr(5, 10)), r2(rr(-1.2, 1.3))]); }
  });
  if (P.canyon) { const big = rooms.slice(0, N).reduce((a, b) => (mn(b) > mn(a) ? b : a)); if (mn(big) >= 18) { const c = Math.cos(big.yaw), s = Math.sin(big.yaw), k = Math.max(big.rx, big.rz) * 0.55; L.terrain.canyon = [[r2(big.x - c * k), r2(big.z - s * k)], [r2(big.x + c * k * 0.1 + s * 5), r2(big.z + s * k * 0.1 - c * 5)], [r2(big.x + c * k), r2(big.z + s * k)]]; } }
  L.objects = scatterObjects(L, rng, P.density).slice(0, LIMITS.objects);
  placeCaveEnemies(L, rng, P.enemies, N);
  const W = makeWalk(L);
  for (let i = 1, ns = clamp(Math.round(rr(1, 3) * Math.max(0.7, walkFraction(L) * 3)), 0, 3); i <= ns; i++) { const r = rooms[Math.min(N - 1, i + Math.floor(rng() * 2))], [x, z] = inRoom(r, 0.5); if (Math.hypot(x - L.start.x, z - L.start.z) > 24 && W.walk(x, z, 3)) L.sonars.push([r2(x), r2(z)]); }
  placeCaveNpcs(L, rng, kc);
  // messages d'entrée dans les salles, tirés avec un flux de hasard à part
  const rng2 = mulberry32((seed >>> 0) + attempt * 104729 + 31337);
  L.terrain.canyonDepth = r2(rangeOf(rng2, 6.5, 11));
  for (let i = 1; i < Math.min(N, 4); i++) { const r = rooms[i]; if (L.triggers.length < LIMITS.triggers) L.triggers.push({ t: 'msg', x: r2(r.x), z: r2(r.z), r: r2(mn(r) * 0.6), text: CAVE_TEXTS[(i + Math.floor(rng2() * 5)) % CAVE_TEXTS.length].slice(0, 80) }); }
  L.gen = { ...P, attempt, rooms: N };
  return normalizeLevel(L);
}

/**
 * Place les gardes d'une grotte, salle par salle : boucles de patrouille qui restent dans la salle, allers retours entre deux salles pour les requins, positions fixes pour les poissons-globes, puis une baleine dans la plus grande salle si elle est assez grande.
 * @param {any} L niveau en construction (grotte déjà tracée)
 * @param {()=>number} rng générateur à graine
 * @param {number} count nombre de gardes demandé
 * @param {number} main nombre de salles de la chaîne principale (les alcôves viennent après et restent sans garde)
 */
function placeCaveEnemies(L, rng, count, main) {
  const W = makeWalk(L), rooms = L.terrain.cave.rooms.slice(0, main), rr = (a, b) => rangeOf(rng, a, b), obs = obstaclesOf(L);
  const mn = (r) => Math.min(r[2], r[3]);
  /** Vrai si (x, z) est dans la grotte avec 3 m de marge, à 30 m au moins du départ et hors de tout obstacle du niveau lv. */
  const okPt = (x, z, lv) => W.walk(x, z, 3) && Math.hypot(x - L.start.x, z - L.start.z) > 30 && !obs.some((o) => blocksAt(o, lv) && obsDist(o, x, z) < o.r + 1.6);
  /** Vrai si le segment reste dans la grotte et, au niveau 0, ne touche aucun obstacle. */
  const okSeg = (a, b, lv) => W.clear(a[0], a[1], b[0], b[1], 2) && !(lv === 0 && obs.some((o) => blocksAt(o, 0) && obsHitsSeg(o, a[0], a[1], b[0], b[1], 1)));
  /** Boucle de n points autour de (cx, cz) ; null si un point ou un segment est refusé. */
  const loop = (cx, cz, rad, n, lv) => {
    const a0 = rng() * TAU, pts = [];
    for (let i = 0; i < n; i++) { const a = a0 + i * TAU / n + rr(-0.3, 0.3), r = rad * rr(0.75, 1.15); pts.push([r2(cx + Math.cos(a) * r), r2(cz + Math.sin(a) * r)]); }
    for (let i = 0; i < n; i++) if (!okPt(pts[i][0], pts[i][1], lv) || !okSeg(pts[i], pts[(i + 1) % n], lv)) return null;
    return pts;
  };
  /** Choisit l'espèce du garde i : une baudroie en premier, puis tirage pondéré. */
  const pickKind = (i) => { if (i === 0) return 'baudroie'; const r = rng(); return r < 0.36 ? 'baudroie' : r < 0.56 ? 'requin' : r < 0.78 ? 'homard' : 'globe'; };
  for (let i = 0; i < count; i++) {
    const k = pickKind(i); let placed = false;
    for (let t = 0; t < 60 && !placed; t++) {
      const ri = i === 0 ? rooms.length - 1 : 1 + Math.floor(rng() * Math.max(1, rooms.length - 1)), r = rooms[Math.min(ri, rooms.length - 1)];
      const a = rng() * TAU, d = Math.sqrt(rng()) * 0.35 * mn(r), cx = r[0] + Math.cos(a) * d, cz = r[1] + Math.sin(a) * d;
      if (k === 'globe') {
        const lv = [0, 0, 0, 1, 1, 2, 3, 4][Math.floor(rng() * 8)];
        if (okPt(cx, cz, lv) && Math.hypot(cx - L.objective.x, cz - L.objective.z) > 10) { L.enemies.push({ k, lv, heading: r2(rng() * TAU), pts: [[r2(cx), r2(cz)]] }); placed = true; }
      } else if (k === 'requin' && ri + 1 < rooms.length) {
        const b = rooms[ri + 1], pts = [[r2(r[0]), r2(r[1])], [r2(b[0]), r2(b[1])]];
        if (pts.every((p) => okPt(p[0], p[1], 1)) && okSeg(pts[0], pts[1], 1)) { L.enemies.push({ k, lv: 1, heading: 0, pts }); placed = true; }
      } else {
        const lv = k === 'requin' ? 1 : 0, kk = Math.min(1, mn(r) / 24), pts = loop(cx, cz, (k === 'requin' ? rr(12, 18) : k === 'baudroie' ? rr(8, 14) : rr(5, 9)) * kk, 4, lv);
        if (pts) { L.enemies.push({ k, lv, heading: 0, pts }); placed = true; }
      }
    }
  }
  const big = rooms.reduce((a, b) => (mn(b) > mn(a) ? b : a), rooms[0]);
  if (count >= 6 && mn(big) >= 26) for (let t = 0; t < 40; t++) { const pts = loop(big[0], big[1], mn(big) * 0.45, 4, 4); if (pts) { L.enemies.push({ k: 'baleine', lv: 4, heading: 0, pts }); break; } }
}

/**
 * Place les PNJ neutres d'une grotte : tortues et raies qui font le tour d'une salle, hippocampes près des algues.
 * @param {any} L niveau en construction
 * @param {()=>number} rng générateur à graine
 * @param {number[][]} kelpCenters centres des zones d'algues
 */
function placeCaveNpcs(L, rng, kelpCenters) {
  const W = makeWalk(L), rooms = L.terrain.cave.rooms, rr = (a, b) => rangeOf(rng, a, b);
  /** Chemin de n points à l'intérieur d'une salle tirée au hasard ; null si un tronçon touche la roche. */
  const path = (n) => {
    for (let t = 0; t < 30; t++) {
      const r = rooms[Math.floor(rng() * rooms.length)], m = Math.min(r[2], r[3]), a0 = rng() * TAU, pts = [];
      for (let i = 0; i < n; i++) { const a = a0 + i * TAU / n + rr(-0.4, 0.4), d = m * rr(0.25, 0.65); pts.push([r2(r[0] + Math.cos(a) * d), r2(r[1] + Math.sin(a) * d)]); }
      if (pts.every((p, i) => W.walk(p[0], p[1], 2) && W.clear(p[0], p[1], pts[(i + 1) % n][0], pts[(i + 1) % n][1], 1.5))) return pts;
    }
    return null;
  };
  for (let i = 0; i < 3; i++) { const p = path(5); if (p) L.npcs.push({ k: 'tortue', pts: p }); }
  for (let i = 0; i < 3; i++) { const p = path(4); if (p) L.npcs.push({ k: 'raie', pts: p }); }
  kelpCenters.slice(0, 3).forEach(([cx, cz]) => { for (let j = 0; j < 3; j++) { const x = cx + rr(-5, 5), z = cz + rr(-5, 5); if (W.walk(x, z, 2)) L.npcs.push({ k: 'hippo', pts: [[r2(x), r2(z)]] }); } });
}

/**
 * Carte tirée d'une graine : même graine et mêmes paramètres, même carte. Si les obstacles bloquent le chemin, on en retire puis on retente avec une variante de la graine.
 * @param {number} seed graine
 * @param {any} [params] paramètres de génération (taille, densité, ennemis, zones, canyon)
 * @returns {any} niveau normalisé
 */
export function generateLevel(seed, params) {
  const P = genParams({ ...(params || {}), seed: seed ?? (params && params.seed) });
  seed = P.seed;
  let L = null;
  for (let attempt = 0; attempt < 12; attempt++) {
    L = P.shape === 'cave' ? buildCave(seed, P, attempt) : buildOnce(seed, P, attempt);
    for (let thin = 0; thin < 4; thin++) {
      if (reachability(L).ok && !validateLevel(L).issues.some((i) => i.sev === 'error')) return L;
      const keep = Math.floor(L.objects.length * 0.75); L.objects = L.objects.slice(0, keep); L.gen.thinned = (L.gen.thinned || 0) + 1;
      const ob = obstaclesOf(L); L.enemies = L.enemies.filter((e) => e.pts.every(([x, z]) => !ob.some((o) => blocksAt(o, e.lv) && obsDist(o, x, z) < o.r + 0.3)));
    }
  }
  L.objects = []; return L;
}
