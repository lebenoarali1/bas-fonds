/**
 * @file Textures procédurales : sable, roche, écailles, taches, rayures, bois, éventail de corail.
 *
 * Rôle : fabriquer en mémoire, sans aucun fichier image, les textures répétables qui donnent du relief
 * et de la matière aux surfaces (voir materials.js pour leur emploi dans les shaders).
 * Utilisé par : materials.js (surf), main.js (terrain, décor, corail en éventail). Les créatures y accèdent par materials.js.
 * Comment : chaque texture est un DataTexture RGBA calculé une seule fois au chargement du module ; les canaux
 * rouge, vert, bleu portent la couleur et le canal alpha porte une hauteur utilisée pour le relief simulé.
 * Manipule : des fonctions de bruit (valeur, fractal, Worley) et le dictionnaire TX de textures three.js.
 */
import * as THREE from 'three';
import { TAU, clamp, smooth, hash2 } from './math.js';

/**
 * Bruit de valeur lissé et répétable, en 2D.
 * @param {number} u coordonnée de 0 à 1
 * @param {number} v coordonnée de 0 à 1
 * @param {number} fx répétitions en x
 * @param {number} fy répétitions en y
 * @param {number} s graine
 * @returns {number} valeur dans [0, 1]
 */
function vnoise(u, v, fx, fy, s) {
  const x = u * fx, y = v * fy, x0 = Math.floor(x), y0 = Math.floor(y), tx = x - x0, ty = y - y0;
  const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
  const a = hash2(x0 % fx, y0 % fy, s), b = hash2((x0 + 1) % fx, y0 % fy, s), c = hash2(x0 % fx, (y0 + 1) % fy, s), d = hash2((x0 + 1) % fx, (y0 + 1) % fy, s);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}
/**
 * Bruit fractal (plusieurs octaves de vnoise) avec des fréquences différentes en x et y.
 * @param {number} u coordonnée de 0 à 1
 * @param {number} v coordonnée de 0 à 1
 * @param {number} fx fréquence en x
 * @param {number} fy fréquence en y
 * @param {number} oct nombre d'octaves
 * @param {number} s graine
 * @returns {number} valeur dans [0, 1]
 */
function fbm2(u, v, fx, fy, oct, s) { let a = 0, amp = 0.5, tot = 0; for (let i = 0; i < oct; i++) { a += amp * vnoise(u, v, fx << i, fy << i, s + i * 7); tot += amp; amp *= 0.5; } return a / tot; }
/**
 * Bruit fractal à fréquence identique en x et y.
 * @param {number} u coordonnée de 0 à 1
 * @param {number} v coordonnée de 0 à 1
 * @param {number} f fréquence
 * @param {number} oct nombre d'octaves
 * @param {number} s graine
 * @returns {number} valeur dans [0, 1]
 */
const fbm = (u, v, f, oct, s) => fbm2(u, v, f, f, oct, s);
let _w1 = 0, _w2 = 0;
/**
 * Bruit cellulaire de Worley (aspect de cellules ou d'écailles). Ne renvoie rien : écrit la distance au point de grille le plus proche dans _w1 et la seconde dans _w2.
 * @param {number} u coordonnée de 0 à 1
 * @param {number} v coordonnée de 0 à 1
 * @param {number} f nombre de cellules par côté
 * @param {number} s graine
 */
function worley(u, v, f, s) {
  const x = u * f, y = v * f, xi = Math.floor(x), yi = Math.floor(y); let d1 = 9, d2 = 9;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = xi + i, cy = yi + j, wx = ((cx % f) + f) % f, wy = ((cy % f) + f) % f;
    const d = Math.hypot(cx + hash2(wx, wy, s) - x, cy + hash2(wx, wy, s + 77) - y);
    if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
  }
  _w1 = d1; _w2 = d2;
}
/**
 * Calcule une texture carrée en appelant une fonction pour chaque pixel, et la rend répétable avec filtrage anisotrope.
 * @param {number} size côté en pixels
 * @param {(u:number,v:number,o:number[])=>void} fn remplit le tableau o avec [rouge, vert, bleu, hauteur] de 0 à 255
 * @returns {THREE.DataTexture}
 */
function mkTex(size, fn) {
  const d = new Uint8Array(size * size * 4), o = [0, 0, 0, 0];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    fn(x / size, y / size, o);
    const i = (y * size + x) * 4;
    d[i] = clamp(o[0] * 255, 0, 255); d[i + 1] = clamp(o[1] * 255, 0, 255); d[i + 2] = clamp(o[2] * 255, 0, 255); d[i + 3] = clamp(o[3] * 255, 0, 255);
  }
  const t = new THREE.DataTexture(d, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}
const TX = {};
TX.sand = mkTex(512, (u, v, o) => {
  const f = fbm(u, v, 6, 5, 11), rip = 0.5 + 0.5 * Math.sin((u * 8 + fbm(u, v, 3, 3, 5) * 1.8) * TAU), g = hash2(Math.floor(u * 512), Math.floor(v * 512), 3);
  const h = 0.5 * f + 0.32 * rip + 0.18 * g, a = 0.6 + (h - 0.5) * 0.42;
  o[0] = a * 1.03; o[1] = a; o[2] = a * 0.94; o[3] = h;
});
TX.rock = mkTex(512, (u, v, o) => {
  worley(u, v, 7, 21); const crack = clamp((_w2 - _w1) * 5, 0, 1), d1 = _w1;
  const f = fbm(u, v, 5, 5, 31), strata = 0.5 + 0.5 * Math.sin((v * 6 + f * 2.2) * TAU);
  const a = (0.53 + 0.27 * f + 0.10 * strata) * (0.68 + 0.32 * crack);
  o[0] = a * 1.025; o[1] = a; o[2] = a * 0.96; o[3] = 0.24 * crack + 0.51 * f + 0.25 * (1 - d1);
});
TX.pore = mkTex(256, (u, v, o) => {
  worley(u, v, 10, 41); const pit = smooth(0.08, 0.42, _w1), f = fbm(u, v, 8, 3, 43);
  const a = (0.48 + 0.34 * pit) * (0.85 + 0.3 * f);
  o[0] = a; o[1] = a; o[2] = a; o[3] = pit * 0.7 + 0.3 * f;
});
TX.scale = mkTex(256, (u, v, o) => {
  const N = 8, row = Math.floor(v * N), uu = u * N + (row % 2 ? 0.5 : 0), fu = uu - Math.floor(uu) - 0.5, fv = v * N - row - 0.5;
  const d = Math.hypot(fu, fv * 1.1), edge = smooth(0.34, 0.52, d), lit = 1 - clamp(d / 0.55, 0, 1), f = fbm(u, v, 6, 3, 47);
  const a = 0.55 + 0.20 * lit - 0.12 * edge + 0.14 * (f - 0.5);
  o[0] = a; o[1] = a; o[2] = a; o[3] = 0.45 + 0.45 * lit + 0.10 * f;
});
TX.spot = mkTex(256, (u, v, o) => {
  worley(u, v, 9, 51); const bump = 1 - smooth(0, 0.45, _w1), f = fbm(u, v, 5, 4, 53);
  const a = 0.55 + 0.3 * (f - 0.5) + 0.14 * bump;
  o[0] = a; o[1] = a; o[2] = a; o[3] = 0.65 * bump + 0.35 * f;
});
TX.stripe = mkTex(256, (u, v, o) => {
  const f = fbm(u, v, 4, 4, 61), s = 0.5 + 0.5 * Math.sin((u * 6 + (f - 0.5) * 1.4 + 0.15 * Math.sin(v * TAU * 3)) * TAU), band = smooth(0.35, 0.65, s);
  const a = 0.46 + 0.34 * band + 0.08 * (f - 0.5);
  o[0] = a; o[1] = a; o[2] = a; o[3] = 0.2 + 0.5 * band;
});
TX.wood = mkTex(512, (u, v, o) => {
  const fine = fbm2(u, v, 24, 3, 3, 71), ring = 0.5 + 0.5 * Math.sin((u * 10 + fbm2(u, v, 4, 2, 2, 73) * 2.2) * TAU);
  const seam = 1 - smooth(0.0, 0.035, Math.abs(((u * 4) % 1) - 0.5) < 0.5 ? Math.min((u * 4) % 1, 1 - ((u * 4) % 1)) : 0);
  const a = 0.53 + 0.15 * ring * (0.7 + 0.3 * fine) + 0.12 * (fine - 0.5) - seam * 0.19;
  o[0] = a * 1.02; o[1] = a; o[2] = a * 0.96; o[3] = 0.45 * ring + 0.40 * fine - seam * 0.4;
});
TX.fanA = mkTex(256, (u, v, o) => {
  const dx = (u - 0.5) / 0.48, dy = (v - 0.32) / 0.68, ell = dx * dx + dy * dy, mask = 1 - smooth(0.82, 1.0, ell);
  const ang = Math.atan2(u - 0.5, v + 0.12), rad = Math.hypot(u - 0.5, v + 0.12), f = fbm(u, v, 4, 2, 81);
  const rib = smooth(0.9, 0.97, Math.abs(Math.sin(ang * 15 + f * 1.5))), link = smooth(0.92, 0.98, Math.abs(Math.sin(rad * 52 + f * 4)));
  const stem = (Math.abs(u - 0.5) < 0.035 && v < 0.3) ? 1 : 0;
  const a = Math.max(Math.max(rib * 0.95, link * 0.8) * mask, stem);
  o[0] = a; o[1] = a; o[2] = a; o[3] = 1;
});

export { TX, fbm, fbm2, vnoise };
