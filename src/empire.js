/**
 * Règles et utilitaires purs de la teinte visuelle commune de l'Empire.
 * Ce module reste indépendant du DOM pour pouvoir être testé en Node comme dans le navigateur.
 */
import * as THREE from 'three';

/** Mélange sombre de l'Empire : rapport de contraste minimal 3:1 sur la pierre claire de référence. */
export const EMPIRE_TINT = Object.freeze({ color: 0x081216, mix: 0.75, reference: 0xb9c6b5, minContrast: 3 });
const EMPIRE_COLOR = new THREE.Color(EMPIRE_TINT.color);
const HSL = { h: 0, s: 0, l: 0 };

/** Mélange une couleur de base avec la teinte de l'Empire. */
export function empireTintColor(color) {
  return new THREE.Color(color).lerp(EMPIRE_COLOR, EMPIRE_TINT.mix);
}

/**
 * Teinte un matériau Three.js en respectant les presque-blancs et presque-noirs (dents, ventres clairs, yeux).
 * @param {{color?:THREE.Color|null}} material matériau avec une propriété color
 * @returns {boolean} vrai si la couleur a été assombrie
 */
export function applyEmpireTint(material) {
  if (!material?.color || typeof material.color.getHSL !== 'function') return false;
  const lightness = material.color.getHSL(HSL, THREE.SRGBColorSpace).l;
  if (lightness <= 0.08 || lightness >= 0.92) return false;
  material.color.lerp(EMPIRE_COLOR, EMPIRE_TINT.mix);
  return true;
}
