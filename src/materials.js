/**
 * @file Matériaux et shaders : peau texturée, caustiques, balancement des algues, halos lumineux.
 *
 * Rôle : fabriquer les matériaux three.js du jeu. Ils partent d'un matériau standard auquel on injecte du code
 * GLSL (onBeforeCompile) pour ajouter une texture projetée, un relief simulé, des caustiques et un balancement.
 * Utilisé par : creatures.js (peau des créatures), main.js (terrain, décor, épave, algues, particules). La visionneuse de l'atelier en profite par les créatures.
 * Comment : les uniformes uTime, uCaus et uTQ sont partagés par tous les matériaux ; la boucle principale écrit
 * uTime, le réglage de qualité écrit uCaus et uTQ. std() ajoute le matériau à smoothMats tant que track.on est vrai.
 * Manipule : des matériaux et textures three.js, les textures de textures.js, un petit état partagé (track, smoothMats).
 */
import * as THREE from 'three';
import { TX } from './textures.js';

/** Temps de jeu partagé par tous les shaders (secondes). */
export const uTime = { value: 0 };
/** Intensité des caustiques (reflets d'eau) : 0 les coupe. Réglée par la qualité. */
export const uCaus = { value: 1 };
/**
 * Brouillard de vision, partagé par tous les matériaux : 5 vecteurs de 4 nombres.
 * Les 4 premiers donnent la position au sol (x, z) et l'état (1 vivant, 0 absent) de chaque héros ; le dernier donne (actif, rayon de vision, clarté hors vision).
 * @type {Float32Array}
 */
export const uFow = new Float32Array(20);
/**
 * Branche le brouillard de vision dans les shaders de three.js : tout matériau qui subit le brouillard d'eau est aussi assombri hors de la vue des héros.
 * Le tableau uFow est le même objet pour tous les matériaux (three ne copie pas un Float32Array), il suffit donc de l'écrire à chaque image.
 */
function installFow() {
  const C = THREE.ShaderChunk;
  C.fog_pars_vertex += '\nvarying vec3 vFowP;\n';
  C.fog_vertex += '\nvFowP = transpose(mat3(viewMatrix)) * (mvPosition.xyz - viewMatrix[3].xyz);\n';
  C.fog_pars_fragment += '\nvarying vec3 vFowP;\nuniform vec4 uFow[5];\n';
  C.fog_fragment += `
if (uFow[4].x > 0.5) {
  float fv = 0.0;
  for (int i = 0; i < 4; i++) {
    float fd = length(vFowP.xz - uFow[i].xy), ft = clamp((fd - uFow[4].y * 0.62) / (uFow[4].y * 0.38), 0.0, 1.0);
    fv = max(fv, uFow[i].z * (1.0 - ft * ft * (3.0 - 2.0 * ft)));
  }
  gl_FragColor.rgb *= mix(uFow[4].z, 1.0, fv);
}
`;
  for (const k of Object.keys(THREE.ShaderLib)) { const u = THREE.ShaderLib[k].uniforms; if (u && u.fogColor) u.uFow = { value: uFow }; }
}
installFow();
/** Niveau de détail des textures : 0 aucune, 1 base, 2 relief, 3 deux échelles. Réglé par la qualité. */
export const uTQ = { value: 2 };
const FRAG_FUNCS = `
uniform float uTime; uniform float uCaus; uniform float uTQ; uniform sampler2D uTA; uniform sampler2D uTB; uniform vec4 uTS;
float caus(vec2 p){
  float t=uTime*0.55; vec2 q=p*0.85;
  float a=sin(q.x*1.7+t+sin(q.y*1.3-t*0.7)*1.5);
  float b=sin(q.y*1.9-t*0.8+sin(q.x*1.1+t*0.5)*1.7);
  float c=sin((q.x+q.y)*1.2+t*0.9);
  float v=1.0-abs((a+b+c)/3.0);
  return pow(v,7.0);
}
vec4 triS(sampler2D t, vec3 p, vec3 n){ vec3 w=pow(abs(n),vec3(4.0)); w/=(w.x+w.y+w.z+1e-4); return texture2D(t,p.zy)*w.x+texture2D(t,p.xz)*w.y+texture2D(t,p.xy)*w.z; }
vec4 texS(sampler2D t, vec3 p, vec3 n){
#if TMODE == 1
  return texture2D(t, vec2(p.x+p.y*0.7, p.z));
#elif TMODE == 2
  return texture2D(t, vec2(p.x+p.z*0.7, p.y));
#else
  return triS(t,p,n);
#endif
}`;
/**
 * Ajoute à un matériau standard une texture projetée, un relief simulé et des caustiques, en injectant du code GLSL (onBeforeCompile). Réglé par uTQ et uCaus.
 * @param {THREE.MeshStandardMaterial} mat matériau à enrichir
 * @param {any} [o] réglages : clé de texture, échelle, force, relief, teinte
 * @returns {THREE.MeshStandardMaterial} le même matériau
 */
export function surf(mat, o = {}) {
  const k = o.caus || 0, tm = o.mode || 0, world = o.space === 'world', ts = new THREE.Vector4(o.scale || 1, o.a ? (o.amt ?? 0.8) : 0, o.bump || 0, 0);
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uTime; sh.uniforms.uCaus = uCaus; sh.uniforms.uTQ = uTQ;
    sh.uniforms.uTA = { value: o.a || TX.sand }; sh.uniforms.uTB = { value: o.b || o.a || TX.rock }; sh.uniforms.uTS = { value: ts };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWP;\nvarying vec3 vTP;\nvarying vec3 vTN;')
      .replace('#include <project_vertex>', '#include <project_vertex>\n{ vec4 wp=vec4(transformed,1.0);\n#ifdef USE_INSTANCING\nwp=instanceMatrix*wp;\n#endif\nvWP=(modelMatrix*wp).xyz; }\nvTP=' + (world ? 'vWP' : 'transformed') + ';\nvTN=objectNormal;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n#define TMODE ' + tm + '\n' + (o.mixB ? '#define TMIX\n' : '') + 'varying vec3 vWP;\nvarying vec3 vTP;\nvarying vec3 vTN;\n' + FRAG_FUNCS)
      .replace('#include <color_fragment>', `#include <color_fragment>
vec4 tx = vec4(0.6,0.6,0.6,0.5);
if (uTQ > 0.5 && uTS.y > 0.0) {
  vec3 tp = vTP*uTS.x; vec3 tn = normalize(vTN);
  tx = texS(uTA, tp, tn);
#ifdef TMIX
  float kb = smoothstep(0.42,0.78,1.0-abs(tn.y));
  tx = mix(tx, texS(uTB, tp*0.8, tn), kb);
#endif
  if (uTQ > 2.5) { vec4 t2 = texS(uTA, tp*3.7+0.31, tn); tx.rgb *= (0.70+t2.rgb*0.50); tx.a = tx.a*0.7+t2.a*0.3; }
  diffuseColor.rgb *= mix(vec3(1.0), tx.rgb*1.65, uTS.y);
}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
if (uTQ > 1.5 && uTS.z > 0.0 && uTS.y > 0.0) {
  float hh = tx.a*uTS.z; vec2 dH = vec2(dFdx(hh), dFdy(hh));
  vec3 sX = dFdx(-vViewPosition), sY = dFdy(-vViewPosition);
  vec3 R1 = cross(sY, normal), R2 = cross(normal, sX);
  float fDet = dot(sX, R1)*faceDirection;
  vec3 vG = sign(fDet)*(dH.x*R1 + dH.y*R2);
  normal = normalize(abs(fDet)*normal - vG);
}`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + (k ? 'totalEmissiveRadiance+=vec3(0.36,0.60,0.57)*caus(vWP.xz)*uCaus*' + k.toFixed(2) + '*clamp(1.25-vWP.y*0.09,0.25,1.0)*0.5;' : ''));
  };
  mat.customProgramCacheKey = () => ['surf', k, tm, world ? 'w' : 'l', o.a ? 1 : 0, o.mixB ? 1 : 0, o.bump ? 1 : 0].join('|');
  return mat;
}
/** Matériaux dont l'ombrage plat ou lisse dépend du niveau de détail des formes (voir creatures.js, applyCreatureLod). */
export const smoothMats = [];
/** Interrupteur : tant que `on` est vrai, std() enregistre ses matériaux dans smoothMats. */
export const track = { on: true };
/**
 * Matériau standard lisse de la couleur donnée, enregistré dans smoothMats tant que track.on est vrai.
 * @param {number} color couleur hexadécimale
 * @param {any} [o] réglages three.js du matériau
 * @returns {THREE.MeshStandardMaterial}
 */
export const std = (color, o = {}) => { const m = new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0, flatShading: true, ...o }); if (track.on) smoothMats.push(m); return m; };
/**
 * Matériau de peau : couleur plus texture projetée (écailles, taches, rayures) et petit relief.
 * @param {number} color couleur de base
 * @param {string} key nom de texture dans TX
 * @param {number} scale échelle de la texture
 * @param {number} [amt] force du motif
 * @param {number} [bump] force du relief
 * @param {any} [o] réglages du matériau
 * @returns {THREE.MeshStandardMaterial}
 */
export const skin = (color, key, scale, amt = 0.7, bump = 0.03, o = {}) => surf(std(color, { roughness: 0.76, ...o }), { a: TX[key], scale, amt, bump, caus: 0.45 });
/**
 * Matériau de décor : comme skin, avec en plus les réglages de surface propres au sol et aux roches.
 * @param {number} color couleur de base
 * @param {string} key nom de texture dans TX
 * @param {number} scale échelle de la texture
 * @param {number} [amt] force du motif
 * @param {number} [bump] force du relief
 * @param {any} [o] réglages du matériau
 * @param {any} [so] réglages de la surface
 * @returns {THREE.MeshStandardMaterial}
 */
export const env = (color, key, scale, amt = 0.85, bump = 0.08, o = {}, so = {}) => surf(std(color, { roughness: 0.94, ...o }), { a: TX[key], scale, amt, bump, caus: 1, space: 'world', ...so });
/**
 * Fait onduler un matériau dans le vent des courants (algues, herbiers) par un décalage de sommets dans le shader.
 * @param {THREE.Material} mat matériau à animer
 * @param {string} key identifiant de la variante
 * @param {number} amp amplitude du balancement
 * @param {number} [spd] vitesse
 */
export function sway(mat, key, amp, spd = 1) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uTime;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n#ifdef USE_INSTANCING\nfloat ph=instanceMatrix[3].x*0.9+instanceMatrix[3].z*0.7;\n#else\nfloat ph=0.0;\n#endif\ntransformed.x+=sin(uTime*' + (1.3 * spd).toFixed(2) + '+ph+position.y*0.9)*' + amp.toFixed(3) + '*position.y;\ntransformed.z+=cos(uTime*' + (1.1 * spd).toFixed(2) + '+ph*1.3+position.y*0.8)*' + (amp * 0.7).toFixed(3) + '*position.y;');
  };
  mat.customProgramCacheKey = () => key;
}

/**
 * Dessine la texture ronde et douce utilisée par les halos et les particules.
 * @returns {THREE.CanvasTexture}
 */
function glowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,0.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
export const GLOW = glowTexture();
/**
 * Crée un sprite lumineux additif (halo) de la couleur et de la taille voulues.
 * @param {number} color couleur
 * @param {number} size diamètre
 * @param {number} [op] opacité
 * @returns {THREE.Sprite}
 */
export function halo(color, size, op = 1) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: op }));
  s.scale.set(size, size, 1); return s;
}
