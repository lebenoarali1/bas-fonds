/**
 * @file Caractéristiques personnalisées des personnages : couleur, vitesse, taille, portée de vision, altitude maximale.
 *
 * Rôle : décrire quelles caractéristiques se règlent pour chaque espèce, dans quelles bornes, et les enregistrer dans le navigateur.
 * Utilisé par : main.js (application aux héros, gardes, sonars, PNJ et faune), ui.js (réglages de l'atelier), tests/chars.test.js.
 * Comment : module sans three.js. Un réglage est une simple valeur par caractéristique ; une caractéristique absente garde sa valeur d'origine.
 * Les valeurs d'origine (vitesse d'un héros, portée d'un garde) restent dans main.js : ce module ne stocke que les écarts choisis par le joueur.
 * Manipule : localStorage (clé sls.chars) via store.js, le catalogue species.js (rôles et couleurs d'origine).
 */

import { store } from './store.js';
import { SPECIES } from './species.js';

/**
 * Bornes et présentation d'une caractéristique numérique.
 * @typedef {object} TraitRange
 * @property {string} label nom affiché
 * @property {number} min plus petite valeur
 * @property {number} max plus grande valeur
 * @property {number} step pas du curseur
 * @property {string} unit unité affichée après la valeur
 */

/** @type {Record<string, TraitRange>} */
export const TRAITS = {
  speed: { label: 'Vitesse de déplacement', min: 0.4, max: 8, step: 0.1, unit: ' m/s' },
  size: { label: 'Taille', min: 0.6, max: 1.6, step: 0.05, unit: ' ×' },
  vision: { label: 'Portée de vision', min: 0.5, max: 1.8, step: 0.05, unit: ' ×' },
  lvMax: { label: 'Altitude maximale', min: 1, max: 4, step: 1, unit: '' },
};

/** Une couleur valide : # puis six chiffres hexadécimaux. */
export const COLOR_RE = /^#[0-9a-f]{6}$/i;

/** Rôles dont l'espèce peut être cochée ou décochée « Ennemi » : gardes, sonar et PNJ neutres. Les héros et la faune d'ambiance (raies manta) n'ont pas la case. */
export const ENEMY_ROLES = ['guard', 'sonar', 'neutral'];

/**
 * Valeur d'origine de la case « Ennemi » d'une espèce : les gardes et le sonar sont ennemis, les PNJ neutres et la faune non.
 * @param {string} key clé d'espèce
 * @returns {boolean}
 */
export function defaultEnemy(key) { const sp = SPECIES[key]; return !!sp && (sp.role === 'guard' || sp.role === 'sonar'); }

/**
 * Une espèce est-elle ennemie avec ces réglages ? Un réglage explicite l'emporte sur la valeur d'origine.
 * Ennemie : elle détecte les héros et les attaque. Pas ennemie : elle les ignore.
 * @param {string} key clé d'espèce
 * @param {Record<string, any>} [chars] réglages par espèce
 * @returns {boolean}
 */
export function isEnemy(key, chars) {
  const sp = SPECIES[key]; if (!sp || !ENEMY_ROLES.includes(sp.role)) return false;
  const v = chars && chars[key] && chars[key].enemy;
  return typeof v === 'boolean' ? v : defaultEnemy(key);
}

/**
 * Caractéristiques réglables d'une espèce, dans l'ordre d'affichage : la couleur pour toutes, puis selon le rôle, puis la case Ennemi.
 * Un héros règle vitesse, taille et altitude maximale ; un garde vitesse (sauf le poisson-globe, immobile), portée de vision et taille ; le reste la taille.
 * Gardes, sonar et PNJ neutres ont en plus la case `enemy`.
 * @param {string} key clé d'espèce
 * @returns {string[]} noms de caractéristiques ('color', 'speed', 'size', 'vision', 'lvMax', 'enemy'), vide si l'espèce est inconnue
 */
export function traitsOf(key) {
  const sp = SPECIES[key]; if (!sp) return [];
  const t = ['color'];
  if (sp.role === 'hero') t.push('speed', 'size', 'lvMax');
  else if (sp.role === 'guard') { if (key !== 'globe') t.push('speed'); t.push('vision', 'size'); }
  else t.push('size');
  if (ENEMY_ROLES.includes(sp.role)) t.push('enemy');
  return t;
}

/**
 * Valeur bornée d'une caractéristique, arrondie au pas.
 * @param {string} trait nom de la caractéristique numérique
 * @param {any} v valeur candidate
 * @returns {number|null} valeur utilisable, ou null si elle n'est pas un nombre ou si la caractéristique est inconnue
 */
export function clampTrait(trait, v) {
  const r = TRAITS[trait], n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  if (!r || !Number.isFinite(n)) return null;
  const k = Math.round(Math.min(r.max, Math.max(r.min, n)) / r.step) * r.step;
  return Math.round(Math.min(r.max, Math.max(r.min, k)) * 1000) / 1000;
}

/**
 * Réglages d'une espèce nettoyés : seules les caractéristiques de son rôle, valeurs bornées, couleur en minuscules.
 * @param {string} key clé d'espèce
 * @param {any} raw réglages candidats
 * @returns {Record<string, any>} réglages valides, vide si rien ne l'est
 */
export function cleanTraits(key, raw) {
  const out = /** @type {Record<string, any>} */ ({});
  if (!raw || typeof raw !== 'object') return out;
  traitsOf(key).forEach((t) => {
    if (t === 'color') { if (typeof raw.color === 'string' && COLOR_RE.test(raw.color)) out.color = raw.color.toLowerCase(); }
    else if (t === 'enemy') { if (typeof raw.enemy === 'boolean' && raw.enemy !== defaultEnemy(key)) out.enemy = raw.enemy; }
    else { const v = clampTrait(t, raw[t]); if (v != null) out[t] = v; }
  });
  return out;
}

/**
 * Tous les réglages nettoyés : espèces inconnues et réglages vides retirés.
 * @param {any} raw objet candidat { clé d'espèce: réglages }
 * @returns {Record<string, Record<string, any>>}
 */
export function cleanChars(raw) {
  const out = /** @type {Record<string, Record<string, any>>} */ ({});
  if (!raw || typeof raw !== 'object') return out;
  Object.keys(raw).forEach((k) => { if (!SPECIES[k]) return; const t = cleanTraits(k, raw[k]); if (Object.keys(t).length) out[k] = t; });
  return out;
}

/**
 * Lit les réglages enregistrés dans le navigateur.
 * @returns {Record<string, Record<string, any>>}
 */
export const loadChars = () => cleanChars(store.get('chars', {}));

/**
 * Enregistre les réglages dans le navigateur.
 * @param {Record<string, Record<string, any>>} chars réglages
 * @returns {boolean} faux si le navigateur refuse le stockage
 */
export const saveChars = (chars) => store.set('chars', cleanChars(chars));

/**
 * Deux jeux de réglages d'une espèce sont-ils identiques ?
 * @param {Record<string, any>|undefined} a premiers réglages
 * @param {Record<string, any>|undefined} b seconds réglages
 * @returns {boolean}
 */
export const sameTraits = (a, b) => JSON.stringify(sortKeys(a || {})) === JSON.stringify(sortKeys(b || {}));
/**
 * Copie d'un objet avec ses clés triées, pour comparer deux réglages sans tenir compte de l'ordre.
 * @param {Record<string, any>} o objet
 * @returns {Record<string, any>}
 */
const sortKeys = (o) => Object.fromEntries(Object.keys(o).sort().map((k) => [k, o[k]]));

/**
 * Couleur d'accent de l'interface pour un personnage : la couleur choisie, éclaircie si elle est trop sombre pour se lire sur fond sombre.
 * @param {string} hex couleur '#rrggbb'
 * @returns {string} couleur '#rrggbb' dont la clarté est au moins de 0,55
 */
export function accentOf(hex) {
  if (!COLOR_RE.test(hex)) return '#ffffff';
  const r = parseInt(hex.slice(1, 3), 16) / 255, g = parseInt(hex.slice(3, 5), 16) / 255, b = parseInt(hex.slice(5, 7), 16) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  if (l >= 0.55) return hex.toLowerCase();
  let h = 0; if (d) h = mx === r ? ((g - b) / d + (g < b ? 6 : 0)) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h /= 6;
  const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0, L = 0.55, c = (1 - Math.abs(2 * L - 1)) * s, x = c * (1 - Math.abs((h * 6) % 2 - 1)), m = L - c / 2;
  const [r1, g1, b1] = h < 1 / 6 ? [c, x, 0] : h < 2 / 6 ? [x, c, 0] : h < 3 / 6 ? [0, c, x] : h < 4 / 6 ? [0, x, c] : h < 5 / 6 ? [x, 0, c] : [c, 0, x];
  const hx = (v) => Math.round((v + m) * 255).toString(16).padStart(2, '0');
  return '#' + hx(r1) + hx(g1) + hx(b1);
}
