/**
 * @file Format de niveau, niveau par défaut, générateur et validation.
 *
 * Rôle : définir ce qu'est un niveau (objet JSON `sls-level`, version 1, positions en mètres, axes x et z au sol) et tout ce qui le concerne :
 * création, nettoyage de données non fiables, relief, zones, accessibilité, validation, niveau par défaut et génération aléatoire à graine.
 * Utilisé par : main.js (chargement, relief, zones), editor.js (édition et validation), store.js (paramètres du générateur),
 * levels-store.js (niveaux enregistrés), ui.js (écran de sélection), tests/level.test.js.
 * Comment : module pur, sans three.js ni navigateur, donc testable avec node --test. normalizeLevel accepte tout ce qui arrive
 * (fichier, stockage) et ne renvoie qu'un niveau valide aux limites imposées par LIMITS.
 * Manipule : des objets niveau (terrain, objets, gardes, sonars, PNJ, zones, déclencheurs), des nombres au hasard à graine (mulberry32).
 */

import { fixedLevelOf } from './species.js';
import { TAU, clamp, smooth, mulberry32 } from './math.js';
import { LV_H } from './rules.js';

export { clamp, smooth, mulberry32 };

export const FORMAT = 'sls-level';
export const VERSION = 1;
export const SIZES = { S: 70, M: 90, L: 110 };
export const SIZE_NAMES = { S: 'Petite', M: 'Moyenne', L: 'Grande' };
export const ENEMY_KINDS = ['baudroie', 'requin', 'homard', 'globe', 'baleine'];
export const OBJECT_KINDS = ['pillar', 'bommie', 'arch'];
export const ZONE_KINDS = ['kelp', 'reef', 'vent', 'grass', 'rock'];
export const TRIGGER_TYPES = ['msg', 'alarm', 'win'];
export const NPC_KINDS = ['tortue', 'raie', 'hippo'];
export const HERO_OFFSETS = [[0, 0], [-3, -1.5], [-1.5, -3.5], [2.5, -2.5]];
export const HERO_R = 0.8;
export const WIN_R = 7;
export const LIMITS = { objects: 160, enemies: 40, sonars: 12, bumps: 300, zones: 60, triggers: 20, npcs: 30, pts: 12, vents: 12, reefs: 24, canyon: 12, faults: 8 };
/** Hauteur de la falaise de bord au-dessus du fond, en mètres : plus haut que le niveau 4 (32 m), donc infranchissable même à la nage. */
export const CLIFF_H = 46;
/** Profondeur du canyon par défaut et bornes réglables dans l'éditeur, en mètres. */
export const DEF_CANYON_DEPTH = 8;
export const CANYON_DEPTH_RANGE = [2, 14];
/** Bornes d'une faille : longueur du couloir et largeur, en mètres. */
export const FAULT_RANGES = { len: [10, 40], wid: [4, 10] };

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
    terrain: { ox: 0, oz: 0, reefs: [], canyon: [], canyonDepth: DEF_CANYON_DEPTH, faults: [], bumps: [] },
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
  L.terrain.bumps = listOf(T.bumps, 4, (p) => [r2(num(p[0])), r2(num(p[1])), r2(clamp(num(p[2], 6), 1.5, 40)), r2(clamp(num(p[3], 1), -8, 8))], LIMITS.bumps);
  const Z = src.zones || {};
  ZONE_KINDS.forEach((k) => { L.zones[k] = listOf(Z[k], 4, (p) => [r2(num(p[0])), r2(num(p[1])), r2(clamp(num(p[2], 10), 3, 60)), r2(clamp(num(p[3], 1), 0.05, 1))], LIMITS.zones); });
  L.decor.density = r2(clamp(num(src.decor && src.decor.density, 1), 0, 2));
  const s = src.start || {}, o = src.objective || {};
  L.start = { x: r2(num(s.x, L.start.x)), z: r2(num(s.z, L.start.z)) };
  L.objective = { x: r2(num(o.x, L.objective.x)), z: r2(num(o.z, L.objective.z)) };
  L.vents = listOf(src.vents, 2, pt2, LIMITS.vents);
  L.objects = arr(src.objects).slice(0, LIMITS.objects).map((b) => {
    if (!b || !OBJECT_KINDS.includes(b.t)) return null;
    const x = r2(num(b.x)), z = r2(num(b.z)), yaw = r2(num(b.yaw));
    if (b.t === 'pillar') return { t: 'pillar', x, z, r: r2(clamp(num(b.r, 2), 0.6, 6)), h: r2(clamp(num(b.h, 7), 2, 16)), yaw };
    if (b.t === 'bommie') return { t: 'bommie', x, z, s: r2(clamp(num(b.s, 2), 0.6, 6)), sy: r2(clamp(num(b.sy, 1), 0.5, 1.6)), yaw };
    return { t: 'arch', x, z, s: r2(clamp(num(b.s, 1.2), 0.6, 2.4)), yaw };
  }).filter(Boolean);
  L.enemies = arr(src.enemies).slice(0, LIMITS.enemies).map((e) => {
    if (!e || !ENEMY_KINDS.includes(e.k)) return null;
    const pts = listOf(e.pts, 2, pt2, LIMITS.pts); if (!pts.length) return null;
    const out = { k: e.k, lv: fixedLevelOf(e.k) ?? clamp(Math.round(num(e.lv)), 0, 4), heading: r2(num(e.heading)), pts: e.k === 'globe' ? [pts[0]] : pts };
    if (typeof e.amp === 'number') out.amp = r2(e.amp); if (e.test) out.test = true; return out;
  }).filter(Boolean);
  L.sonars = listOf(src.sonars, 2, pt2, LIMITS.sonars);
  L.npcs = arr(src.npcs).slice(0, LIMITS.npcs).map((n) => {
    if (!n || !NPC_KINDS.includes(n.k)) return null;
    const pts = listOf(n.pts, 2, pt2, LIMITS.pts); return pts.length ? { k: n.k, pts: n.k === 'hippo' ? [pts[0]] : pts } : null;
  }).filter(Boolean);
  L.triggers = arr(src.triggers).slice(0, LIMITS.triggers).map((t) => {
    if (!t || !TRIGGER_TYPES.includes(t.t)) return null;
    return { t: t.t, x: r2(num(t.x)), z: r2(num(t.z)), r: r2(clamp(num(t.r, 8), 3, 40)), text: String(t.text == null ? '' : t.text).slice(0, 80) };
  }).filter(Boolean);
  if (src.gen && typeof src.gen === 'object') L.gen = cloneJSON(src.gen);
  return L;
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
/**
 * Zone marchable d'un niveau : le carré de la carte plus les failles. Tout le reste est falaise, infranchissable (y compris à la nage).
 * @param {any} L niveau normalisé
 * @returns {{walk:(x:number,z:number,pad?:number)=>boolean, clampTo:(x:number,z:number,pad?:number)=>number[], route:(fx:number,fz:number,tx:number,tz:number)=>number[][], regionOf:(x:number,z:number)=>number}}
 *   walk : vrai si un disque de rayon pad tient dans la zone ; clampTo : point marchable le plus proche ; route : points de passage de A à B (par la bouche des failles) ; regionOf : -1 dans le carré, numéro de faille sinon
 */
export function makeWalk(L) {
  const half = L.half, FG = (L.terrain.faults || []).map(faultGeom);
  /** Vrai si le disque de rayon pad centré en (x, z) tient dans le carré ou dans une faille. */
  const walk = (x, z, pad = 0) => {
    if (Math.abs(x) <= half - pad && Math.abs(z) <= half - pad) return true;
    for (let i = 0; i < FG.length; i++) { const g = FG[i]; if (distAxis(g, x, z) <= g.hw - pad || Math.hypot(x - g.ex, z - g.ez) <= g.cr - pad) return true; }
    return false;
  };
  /** Point marchable le plus proche de (x, z) : le point lui même s'il est marchable. */
  const clampTo = (x, z, pad = 0) => {
    if (walk(x, z, pad)) return [x, z];
    const lim = half - pad; let bx = clamp(x, -lim, lim), bz = clamp(z, -lim, lim), bd = Math.hypot(x - bx, z - bz);
    /** Essaie le bord d'un disque de centre (cx, cz) et de rayon r. */
    const tryDisc = (cx, cz, r) => { const d = Math.hypot(x - cx, z - cz) || 1, rr = Math.max(0.01, r - pad) - 1e-6, px = cx + (x - cx) / d * rr, pz = cz + (z - cz) / d * rr, dd = Math.hypot(x - px, z - pz); if (dd < bd) { bd = dd; bx = px; bz = pz; } };
    FG.forEach((g) => { const t = clamp((x - g.x) * g.dx + (z - g.z) * g.dz, 0, g.len); tryDisc(g.x + g.dx * t, g.z + g.dz * t, g.hw); tryDisc(g.ex, g.ez, g.cr); });
    return [bx, bz];
  };
  /** -1 dans le carré, numéro de la faille qui contient le point, sinon -1 aussi. */
  const regionOf = (x, z) => {
    if (Math.abs(x) <= half && Math.abs(z) <= half) return -1;
    for (let i = 0; i < FG.length; i++) { const g = FG[i]; if (distAxis(g, x, z) <= g.hw || Math.hypot(x - g.ex, z - g.ez) <= g.cr) return i; }
    return -1;
  };
  /** Points de passage pour aller de A à B : sortie par la bouche de la faille de A, entrée par celle de B. */
  const route = (fx, fz, tx, tz) => {
    const a = regionOf(fx, fz), b = regionOf(tx, tz), out = [];
    if (a === b) return [[tx, tz]];
    if (a >= 0) { const g = FG[a]; out.push([g.x + g.dx * 1.5, g.z + g.dz * 1.5], [g.x - g.dx * 3, g.z - g.dz * 3]); }
    if (b >= 0) { const g = FG[b]; out.push([g.x - g.dx * 3, g.z - g.dz * 3], [g.x + g.dx * 1.5, g.z + g.dz * 1.5]); }
    out.push([tx, tz]); return out;
  };
  return { walk, clampTo, route, regionOf };
}

/**
 * Fabrique la fonction de hauteur du fond pour un niveau : relief de base, bosses, canyon, cheminées et récifs décrits dans les données du niveau.
 * @param {any} L niveau normalisé
 * @returns {(x:number,z:number)=>number} fonction hauteur
 */
export function makeHeight(L) {
  const T = L.terrain, half = L.half, ox = T.ox || 0, oz = T.oz || 0, reefs = T.reefs, bumps = T.bumps;
  const seg = [], FG = (T.faults || []).map(faultGeom), depth = num(T.canyonDepth, DEF_CANYON_DEPTH);
  for (let i = 0; i < T.canyon.length - 1; i++) { const [ax, az] = T.canyon[i], [bx, bz] = T.canyon[i + 1], abx = bx - ax, abz = bz - az; seg.push([ax, az, abx, abz, abx * abx + abz * abz || 1]); }
  const b2 = bumps.map((b) => [b[0], b[1], b[2], b[2] * b[2], b[3]]);
  return function H(x, z) {
    const m = Math.max(Math.abs(x), Math.abs(z)), sx = x + ox, sz = z + oz;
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
    const e = m - half;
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
 * Cercles bloquants au sol pour un niveau : piliers, têtes de corail, pieds d'arche.
 * @param {any} L niveau normalisé
 * @returns {{x:number,z:number,r:number,top:number}[]}
 */
export function obstaclesOf(L) {
  const out = [];
  L.objects.forEach((b, i) => {
    if (b.t === 'pillar') out.push({ x: b.x, z: b.z, r: b.r * 0.95, o: i, t: 'pillar', top: b.h });
    else if (b.t === 'bommie') out.push({ x: b.x, z: b.z, r: b.s * 1.1, o: i, t: 'bommie', top: b.s * 1.6 * (b.sy || 1) });
    else { [-1, 1].forEach((k) => out.push({ x: b.x + k * 3.6 * b.s * Math.cos(b.yaw), z: b.z - k * 3.6 * b.s * Math.sin(b.yaw), r: 1.15 * b.s, o: i, t: 'arch', top: 3.4 * b.s })); }
  });
  return out;
}
/**
 * Position de départ du héros d'index i, décalée autour du point de départ du niveau.
 * @param {any} L niveau
 * @param {number} i index du héros de 0 à 3
 * @returns {{x:number,z:number}}
 */
export const heroStart = (L, i) => ({ x: L.start.x + HERO_OFFSETS[i][0], z: L.start.z + HERO_OFFSETS[i][1] });

/**
 * Un obstacle gêne-t-il un garde de ce niveau d'altitude ? Oui tant que le garde est plus bas que le sommet de l'obstacle.
 * @param {{top:number}} o obstacle
 * @param {number} lv niveau d'altitude du garde
 * @returns {boolean}
 */
const blocksAt = (o, lv) => lv * LV_H < o.top - 0.5;

/**
 * Vérifie par grille que l'objectif est atteignable à pied depuis le départ, en tenant compte des obstacles et de cercles supplémentaires.
 * @param {any} L niveau normalisé
 * @param {any[]} [extra] obstacles supplémentaires
 * @returns {{ok:boolean,reason:string,total:number,visited:number,free?:number}} reason vaut 'start' si le départ est enfermé, 'goal' si l'objectif est inaccessible, vide si tout va bien
 */
export function reachability(L, extra = []) {
  const half = L.half, cell = 2, n = Math.ceil(half * 2 / cell) + 1, blocked = new Uint8Array(n * n), pad = HERO_R + 0.2;
  /** Convertit une coordonnée en mètres en indice de case de la grille d'accessibilité, borné à la grille. */
  const toI = (v) => clamp(Math.round((v + half) / cell), 0, n - 1);
  [...obstaclesOf(L), ...extra].forEach((o) => {
    const rad = o.r + pad, i0 = toI(o.x - rad), i1 = toI(o.x + rad), j0 = toI(o.z - rad), j1 = toI(o.z + rad);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (Math.hypot(i * cell - half - o.x, j * cell - half - o.z) < rad) blocked[j * n + i] = 1;
  });
  const si = toI(L.start.x), sj = toI(L.start.z), cx = L.objective.x, cz = L.objective.z;
  if (blocked[sj * n + si]) return { ok: false, reason: 'start', total: n * n, visited: 0 };
  const seen = new Uint8Array(n * n), q = new Int32Array(n * n); let h = 0, t = 0; q[t++] = sj * n + si; seen[sj * n + si] = 1;
  /** Vrai si la case (i, j) est dans le rayon d'arrivée de l'objectif. */
  const goal = (i, j) => Math.hypot(i * cell - half - cx, j * cell - half - cz) < WIN_R - 0.5;
  let found = goal(si, sj);
  while (h < t && !found) {
    const k = q[h++], i = k % n, j = (k - i) / n;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue;
      const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= n || b >= n || seen[b * n + a] || blocked[b * n + a]) continue;
      if (di && dj && (blocked[j * n + a] || blocked[b * n + i])) continue;
      seen[b * n + a] = 1; q[t++] = b * n + a; if (goal(a, b)) { found = true; break; }
    }
  }
  let free = 0; for (let k = 0; k < blocked.length; k++) if (!blocked[k]) free++;
  return { ok: found, reason: found ? '' : 'goal', total: n * n, visited: t, free };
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
const ENEMY_RANGE = { baudroie: 10, requin: 26, homard: 8, globe: 9.5 };
/**
 * Vérifie un niveau : départ, objectif, accessibilité à pied, gardes dans des rochers, patrouilles, sonars, déclencheurs. Distingue erreurs bloquantes, avertissements et informations.
 * @param {any} L niveau normalisé
 * @returns {{ok:boolean,errors:number,warns:number,issues:any[],reach:any,stats:any}}
 */
export function validateLevel(L) {
  const issues = [], add = (sev, code, msg, at) => issues.push({ sev, code, msg, at: at || null });
  const half = L.half, inb = (x, z, m = 1) => Math.abs(x) <= half - m && Math.abs(z) <= half - m;
  const obs = obstaclesOf(L);
  /** Renvoie le premier obstacle qui bloque le niveau lv au point (x, z), avec une marge pad, sinon undefined. */
  const inObs = (x, z, lv, pad = 0) => obs.find((o) => blocksAt(o, lv) && Math.hypot(x - o.x, z - o.z) < o.r + pad);
  if (!inb(L.start.x, L.start.z, 2)) add('error', 'start-out', 'Le départ est hors de la zone jouable.', L.start);
  if (!inb(L.objective.x, L.objective.z, 2)) add('error', 'goal-out', 'L\'objectif est hors de la zone jouable.', L.objective);
  HERO_OFFSETS.forEach((_, i) => { const p = heroStart(L, i), o = inObs(p.x, p.z, 0, HERO_R); if (o) add(i ? 'warn' : 'error', 'hero-in-rock', 'Le héros ' + (i + 1) + ' démarre dans un obstacle.', p); });
  const dSG = Math.hypot(L.start.x - L.objective.x, L.start.z - L.objective.z);
  if (dSG < 40) add('warn', 'too-close', 'Départ et objectif sont à moins de 40 m : le niveau sera très court.', L.objective);
  const rep = reachability(L);
  if (!rep.ok) add('error', 'unreachable', rep.reason === 'start' ? 'Le départ est enfermé par des obstacles.' : 'L\'objectif n\'est pas atteignable à pied depuis le départ.', rep.reason === 'start' ? L.start : L.objective);
  L.enemies.forEach((e, i) => {
    const name = 'Ennemi ' + (i + 1) + ' (' + e.k + ')';
    e.pts.forEach(([x, z], j) => {
      if (!inb(x, z, 1)) add('error', 'enemy-out', name + ' : un point est hors de la zone jouable.', { x, z });
      else { const o = inObs(x, z, e.lv, 0.3); if (o) add('error', 'enemy-in-rock', name + ' est dans un rocher.', { x, z }); }
      if (Math.hypot(x - L.start.x, z - L.start.z) < 14 && !e.test) add('warn', 'enemy-near-start', name + ' est à moins de 14 m du départ.', { x, z });
    });
    if (e.lv === 0 && e.pts.length > 1) for (let j = 0; j < e.pts.length; j++) {
      const a = e.pts[j], b = e.pts[(j + 1) % e.pts.length], hit = obs.find((o) => blocksAt(o, 0) && segHitsCircle(a[0], a[1], b[0], b[1], o));
      if (hit) { add('warn', 'patrol-through-rock', name + ' : la patrouille traverse un obstacle.', { x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2 }); break; }
    }
    if (e.k !== 'globe' && e.pts.length < 2) add('warn', 'patrol-short', name + ' n\'a qu\'un point : il restera immobile.', { x: e.pts[0][0], z: e.pts[0][1] });
  });
  L.sonars.forEach(([x, z], i) => { if (!inb(x, z, 1)) add('warn', 'sonar-out', 'Méduse sonar ' + (i + 1) + ' hors de la zone jouable.', { x, z }); if (Math.hypot(x - L.start.x, z - L.start.z) < 8) add('warn', 'sonar-near-start', 'Méduse sonar ' + (i + 1) + ' trop près du départ.', { x, z }); });
  const real = L.enemies.filter((e) => !e.test);
  if (!real.length && !L.sonars.length) add('warn', 'no-enemy', 'Aucun ennemi : la partie sera sans risque.');
  const W = makeWalk(L);
  if (L.triggers.some((t) => !W.walk(t.x, t.z, 0))) add('warn', 'trigger-out', 'Une zone de déclenchement est hors de la zone jouable.');
  L.terrain.faults.forEach((f, i) => {
    const g = faultGeom(f), name = 'Faille ' + (i + 1);
    if (Math.abs(Math.max(Math.abs(g.x), Math.abs(g.z)) - half) > 6) add('warn', 'fault-detached', name + ' : la bouche est loin du bord, elle ne perce pas la falaise.', { x: g.x, z: g.z });
    else if (Math.max(Math.abs(g.ex), Math.abs(g.ez)) < half + 4) add('warn', 'fault-short', name + ' : le fond est à peine dans la falaise, elle est trop courte ou mal orientée.', { x: g.ex, z: g.ez });
  });
  if (!L.triggers.length) add('info', 'no-trigger', 'Aucune zone de déclenchement (facultatif).');
  let overl = 0; for (let i = 0; i < L.objects.length && overl < 3; i++) for (let j = i + 1; j < L.objects.length; j++) { const a = L.objects[i], b = L.objects[j]; if (Math.hypot(a.x - b.x, a.z - b.z) < 0.9) { add('warn', 'overlap', 'Deux objets sont superposés.', { x: a.x, z: a.z }); overl++; break; } }
  if (L.objects.length >= LIMITS.objects) add('warn', 'objects-max', 'Nombre maximal d\'objets atteint (' + LIMITS.objects + ').');
  if (L.terrain.bumps.length >= LIMITS.bumps) add('warn', 'bumps-max', 'Nombre maximal de coups de pinceau de relief atteint (' + LIMITS.bumps + ').');
  const errors = issues.filter((i) => i.sev === 'error').length, warns = issues.filter((i) => i.sev === 'warn').length;
  return { ok: errors === 0, errors, warns, issues, reach: rep, stats: { objects: L.objects.length, enemies: L.enemies.length, sonars: L.sonars.length, npcs: L.npcs.length, obstacles: obs.length, bumps: L.terrain.bumps.length, triggers: L.triggers.length, distance: Math.round(dSG) } };
}

/**
 * Tire une position au hasard en favorisant les zones, à bonne distance du départ.
 * @param {()=>number} rng générateur à graine
 * @param {any} L niveau
 * @param {number[][]} list zones
 * @param {number} floor probabilité minimale hors zone
 * @param {number} clear distance minimale au départ
 * @returns {number[]} position [x, z]
 */
function sampleZone(rng, L, list, floor, clear) {
  const h = L.half;
  for (let t = 0; t < 120; t++) {
    const x = -h + 3 + rng() * (2 * h - 6), z = -h + 3 + rng() * (2 * h - 6);
    if (Math.hypot(x - L.start.x, z - L.start.z) < clear) continue;
    if (rng() < Math.max(floor, zoneWeight(list, x, z))) return [x, z];
  }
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
  const area = (L.half / 110) ** 2, k = density * area, ob = [], far = (x, z, r) => ob.every((o) => Math.hypot(x - o.x, z - o.z) > o.r + r);
  /** Vrai si le disque (x, z, r) touche une patrouille déjà posée, avec une marge de 1,8 m. */
  const onPath = (x, z, r) => avoid.some((s) => segHitsCircle(s[0], s[1], s[2], s[3], { x, z, r: r + 1.8 }));
  /** Vrai si (x, z) est à moins de d mètres de l'objectif. */
  const nearGoal = (x, z, d) => Math.hypot(x - L.objective.x, z - L.objective.z) < d;
  const pil = [], target = Math.round(34 * k);
  for (let t = 0; pil.length < target && t < 900; t++) {
    const [x, z] = sampleZone(rng, L, rockZones(L), 0.12, 14), r = rangeOf(rng, 1.5, 2.7), h = rangeOf(rng, 5, 10.5);
    if (nearGoal(x, z, 12) || onPath(x, z, r) || !pil.every((s) => Math.hypot(x - s.x, z - s.z) > 13)) continue;
    pil.push({ t: 'pillar', x: r2(x), z: r2(z), r: r2(r), h: r2(h), yaw: r2(rng() * 3) }); ob.push({ x, z, r: r * 0.95 });
  }
  const bom = [], tb = Math.round(26 * k);
  for (let t = 0; bom.length < tb && t < 600; t++) {
    const [x, z] = sampleZone(rng, L, L.zones.reef, 0.0, 14), s = rangeOf(rng, 1.5, 3.2);
    if (!nearGoal(x, z, 14) && !onPath(x, z, s * 1.1) && far(x, z, s * 1.25)) { bom.push({ t: 'bommie', x: r2(x), z: r2(z), s: r2(s), sy: r2(rangeOf(rng, 0.8, 1.3)), yaw: r2(rng() * TAU) }); ob.push({ x, z, r: s * 1.1 }); }
  }
  const arc = [], ta = Math.round(6 * k);
  for (let t = 0; arc.length < ta && t < 400; t++) {
    const [x, z] = sampleZone(rng, L, L.zones.reef, 0.0, 16), s = rangeOf(rng, 1.0, 1.5), yaw = rng() * TAU;
    if (!nearGoal(x, z, 16) && !onPath(x, z, 5 * s) && far(x, z, 5.8 * s)) {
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
  if (text && L.triggers.length < LIMITS.triggers) L.triggers.push({ t: 'msg', x: r2(g.ex), z: r2(g.ez), r: r2(g.cr + 2), text: text.slice(0, 80) });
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

export const GEN_DEFAULTS = { seed: 1, size: 'M', density: 1, enemies: 10, zones: 1, canyon: true, faults: true };
export const GEN_RANGES = { density: [0.3, 1.6], enemies: [0, 24], zones: [0.5, 1.6] };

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
  const okPt = (x, z, lv) => Math.abs(x) < half - 5 && Math.abs(z) < half - 5 && !obs.some((o) => blocksAt(o, lv) && Math.hypot(x - o.x, z - o.z) < o.r + 1.6);
  /** Tire n points de patrouille en cercle autour de (cx, cz), de rayon rad ; renvoie null si un point ou un segment est bloqué. */
  const loop = (cx, cz, rad, n, lv) => {
    const a0 = rng() * TAU, pts = [];
    for (let i = 0; i < n; i++) { const a = a0 + i * TAU / n + rr(-0.3, 0.3), r = rad * rr(0.75, 1.25); pts.push([r2(cx + Math.cos(a) * r), r2(cz + Math.sin(a) * r)]); }
    for (let i = 0; i < n; i++) { if (!okPt(pts[i][0], pts[i][1], lv)) return null; const b = pts[(i + 1) % n]; if (lv === 0 && obs.some((o) => blocksAt(o, 0) && segHitsCircle(pts[i][0], pts[i][1], b[0], b[1], { x: o.x, z: o.z, r: o.r + 1 }))) return null; }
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
    L = buildOnce(seed, P, attempt);
    for (let thin = 0; thin < 4; thin++) {
      if (reachability(L).ok && !validateLevel(L).issues.some((i) => i.sev === 'error')) return L;
      const keep = Math.floor(L.objects.length * 0.75); L.objects = L.objects.slice(0, keep); L.gen.thinned = (L.gen.thinned || 0) + 1;
      const ob = obstaclesOf(L); L.enemies = L.enemies.filter((e) => e.pts.every(([x, z]) => !ob.some((o) => blocksAt(o, e.lv) && Math.hypot(x - o.x, z - o.z) < o.r + 0.3)));
    }
  }
  L.objects = []; return L;
}
