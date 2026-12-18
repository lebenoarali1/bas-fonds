/**
 * @file Enregistrement local des réglages, des touches et de la dernière sélection de niveau.
 *
 * Rôle : retrouver au lancement les options (volume, qualité, touches, aide de départ) et ce que le joueur avait choisi.
 * Utilisé par : main.js (chargement et sauvegarde), ui.js (sélection), levels-store.js (stockage commun), tests/store.test.js.
 * Comment : toutes les clés sont préfixées `sls.` dans localStorage. Si le stockage est refusé ou corrompu, les valeurs par défaut
 * sont renvoyées et le jeu continue sans erreur.
 * Manipule : localStorage (via l'objet store), DEFAULT_OPTS et DEFAULT_SEL, les paramètres du générateur de level.js.
 */

import { genParams, GEN_DEFAULTS } from './level.js';
import { attackMode, CONE_SCALE, CONE_PALETTES } from './rules.js';

const PREFIX = 'sls.';

export const store = {
  /**
   * Lit une valeur enregistrée dans le navigateur ; renvoie la valeur par défaut si la clé est absente ou si le stockage est refusé.
   * @param {string} key clé, sans le préfixe sls.
   * @param {any} [def] valeur par défaut
   * @returns {any}
   */
  get(key, def = null) {
    try {
      const raw = globalThis.localStorage?.getItem(PREFIX + key);
      return raw == null ? def : JSON.parse(raw);
    } catch (e) { return def; }
  },
  /**
   * Enregistre une valeur au format JSON ; ne lève jamais d'erreur.
   * @param {string} key clé, sans le préfixe sls.
   * @param {any} val valeur sérialisable
   * @returns {boolean} faux si le navigateur refuse le stockage
   */
  set(key, val) {
    try { globalThis.localStorage.setItem(PREFIX + key, JSON.stringify(val)); return true; } catch (e) { return false; }
  },
  /**
   * Supprime une clé enregistrée.
   * @param {string} key clé, sans le préfixe sls.
   */
  remove(key) {
    try { globalThis.localStorage.removeItem(PREFIX + key); } catch (e) { /* rien */ }
  },
};

export const DEFAULT_OPTS = { brightness: 1.15, volume: 0.6, vAmb: 0.8, vFx: 0.9, vMusic: 0.6, muted: false, fps: true, hint: true, quality: null, autoQ: null, fow: true, attack: 'devore', autoHero: true, hl: false, caus: 0.4, cones: 'etendu', palette: 'contraste', pauseDialog: true };

/** Réglages enregistrés, complétés par les valeurs par défaut, avec contrôle des types. */
export function loadOpts() {
  const s = store.get('opts', {}) || {};
  const o = { ...DEFAULT_OPTS };
  if (typeof s.brightness === 'number' && s.brightness >= 0.65 && s.brightness <= 1.8) o.brightness = s.brightness;
  if (typeof s.volume === 'number' && s.volume >= 0 && s.volume <= 1) o.volume = s.volume;
  for (const k of ['vAmb', 'vFx', 'vMusic']) if (typeof s[k] === 'number' && s[k] >= 0 && s[k] <= 1) o[k] = s[k];
  if (typeof s.muted === 'boolean') o.muted = s.muted;
  if (typeof s.fps === 'boolean') o.fps = s.fps;
  if (typeof s.hint === 'boolean') o.hint = s.hint;
  if (typeof s.fow === 'boolean') o.fow = s.fow;
  if (typeof s.autoHero === 'boolean') o.autoHero = s.autoHero;
  if (typeof s.hl === 'boolean') o.hl = s.hl;
  if (typeof s.pauseDialog === 'boolean') o.pauseDialog = s.pauseDialog;
  if (typeof s.cones === 'string' && Object.hasOwn(CONE_SCALE, s.cones)) o.cones = s.cones;
  if (typeof s.palette === 'string' && Object.hasOwn(CONE_PALETTES, s.palette)) o.palette = s.palette;
  if (typeof s.attack === 'boolean' || typeof s.attack === 'string') o.attack = attackMode(s.attack);
  if (typeof s.caus === 'number' && s.caus >= 0 && s.caus <= 1) o.caus = s.caus;
  if (Number.isInteger(s.quality) || s.quality === 'auto') o.quality = s.quality;
  if (Number.isInteger(s.autoQ)) o.autoQ = s.autoQ;
  return o;
}

export const DEFAULT_SEL = { level: 'recif', diff: 'normal', gen: { ...GEN_DEFAULTS } };

/**
 * Dernier choix de niveau, de héros et de difficulté, vérifié champ par champ.
 * @returns {typeof DEFAULT_SEL}
 */
export function loadSel() {
  const s = store.get('sel', {}) || {};
  const o = { ...DEFAULT_SEL, gen: { ...GEN_DEFAULTS } };
  if (s.level === 'recif' || s.level === 'grotte' || s.level === 'bagne' || s.level === 'gen' || (typeof s.level === 'string' && /^slot:\w+$/.test(s.level))) o.level = s.level;
  if (s.gen && typeof s.gen === 'object') o.gen = genParams(s.gen);
  if (['facile', 'normal', 'difficile'].includes(s.diff)) o.diff = s.diff;
  return o;
}
