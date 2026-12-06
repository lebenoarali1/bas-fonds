/**
 * @file Outils de géométrie : déformation des rochers et conversion en triangles non indexés.
 *
 * Rôle : donner des formes irrégulières et naturelles aux sphères et cylindres de base (rochers, piliers, algues).
 * Utilisé par : main.js (décor, objets du niveau), creatures.js (épines du poisson-globe).
 * Comment : jitterGeo déplace chaque sommet d'une valeur lissée (lump) mêlée à un bruit haché (hash3) ;
 * ni rend les triangles indépendants pour obtenir un ombrage plat.
 * Manipule : des BufferGeometry three.js.
 */
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Hachage de trois coordonnées vers un nombre dans [0, 1[, pour varier les formes de façon stable.
 * @param {number} x coordonnée
 * @param {number} y coordonnée
 * @param {number} z coordonnée
 * @returns {number}
 */
export const hash3 = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
/**
 * Bosses douces et lentes déduites de sinus croisés, pour déformer une forme sans bruit dur.
 * @param {number} x coordonnée
 * @param {number} y coordonnée
 * @param {number} z coordonnée
 * @returns {number} valeur d'environ -1 à 1
 */
export const lump = (x, y, z) => Math.sin(x * 2.3 + y * 1.1 + 0.7) * Math.sin(y * 2.7 - z * 1.9) * 0.6 + Math.sin(z * 3.1 + x * 1.7) * Math.cos(y * 2.2 + x * 1.3) * 0.4;
/**
 * Déforme les sommets d'une forme : bosses lissées plus un peu de bruit haché, puis recalcule les normales. Pour des rochers, piliers et coraux irréguliers.
 * @param {THREE.BufferGeometry} g forme de départ
 * @param {number} amt amplitude relative de la déformation
 * @param {number} [w] part du bruit haché de 0 à 1
 * @returns {THREE.BufferGeometry} nouvelle forme déformée
 */
export function jitterGeo(g, amt, w = 0.22) {
  g.deleteAttribute('normal'); g.deleteAttribute('uv');
  g = mergeVertices(g, 1e-4);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + amt * ((1 - w) * lump(x, y, z) + w * (hash3(x, y, z) - 0.5) * 2); p.setXYZ(i, x * k, y * k, z * k); }
  g.computeVertexNormals(); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(p.count * 2), 2)); return g;
}
/**
 * Convertit une forme indexée en triangles indépendants (ombrage plat).
 * @param {THREE.BufferGeometry} g forme à convertir
 * @returns {THREE.BufferGeometry}
 */
export const ni = (g) => (g.index ? g.toNonIndexed() : g);
