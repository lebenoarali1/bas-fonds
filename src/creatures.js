/**
 * @file Créatures : modèles 3D et animations des 4 héros, des gardes, des PNJ neutres et de la faune.
 *
 * Rôle : construire chaque créature à partir de formes simples (sphères, cônes, cylindres) et fournir sa fonction
 * d'animation. Aucun fichier de modèle n'est chargé : tout est calculé par le code.
 * Utilisé par : main.js (héros, gardes, PNJ, faune d'ambiance), viewer.js (atelier des personnages). species.js décrit les mêmes espèces mais ne les importe pas.
 * Comment : chaque fabrique make*() renvoie `{ g, update(t, mv, flag, atk) }` où `g` est un groupe three.js à ajouter
 * à la scène, `t` le temps d'animation, `mv` l'allure de 0 (immobile) à 1 (en marche), `flag` un état propre à
 * l'espèce (camouflage de la Seiche, gonflement du poisson-globe en alerte) et `atk` la pose d'attaque de attack.js
 * (gueule, élan, déglutition) que lisent les gardes. Ces gardes exposent aussi `mouth`, le repère de leur gueule.
 * Le Lampion (`makeLampion`) est une baudroie 1,6 fois plus grande à la lanterne dorée, bâtie par la même fabrique (`makeBaudroie`) avec d'autres paramètres.
 * Les formes de base ont 3 niveaux de détail : applyCreatureLod change la géométrie de toutes les créatures enregistrées.
 * Manipule : des groupes et maillages three.js, les matériaux de materials.js, le registre lodMeshes.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { TAU, lerp } from './math.js';
import { std, skin, halo, track, smoothMats } from './materials.js';
import { ni } from './geom.js';
import { NO_ATTACK } from './attack.js';
import { applyEmpireTint } from './empire.js';

/** Fabriques de géométries de base à 3 niveaux de détail (0 bas, 1 moyen, 2 élevé). */
const GEO_DEF = {
  sph: [() => new THREE.IcosahedronGeometry(0.5, 2), () => new THREE.IcosahedronGeometry(0.5, 3), () => new THREE.IcosahedronGeometry(0.5, 5)],
  cone: [() => new THREE.ConeGeometry(0.5, 1, 12, 1), () => new THREE.ConeGeometry(0.5, 1, 18, 3), () => new THREE.ConeGeometry(0.5, 1, 28, 6)],
  fang: [() => fangGeo(6, 3), () => fangGeo(8, 4), () => fangGeo(12, 6)],
  cyl: [() => new THREE.CylinderGeometry(0.5, 0.5, 1, 8, 1), () => new THREE.CylinderGeometry(0.5, 0.5, 1, 16, 3), () => new THREE.CylinderGeometry(0.5, 0.5, 1, 28, 5)],
  tent: [() => new THREE.CylinderGeometry(0.5, 0.36, 1, 8, 2).translate(0, -0.5, 0), () => new THREE.CylinderGeometry(0.5, 0.36, 1, 14, 4).translate(0, -0.5, 0), () => new THREE.CylinderGeometry(0.5, 0.36, 1, 22, 6).translate(0, -0.5, 0)],
};
/**
 * Dent en croc : cône effilé à base large dont la pointe est courbée vers l'arrière (-z), base en y = 0, pointe en y = 1, largeur 1.
 * La base est prolongée un peu sous y = 0 pour qu'elle s'enfonce dans la gencive et ne laisse aucun jour.
 * @param {number} radial nombre de faces autour de la dent
 * @param {number} rows nombre de tranches en hauteur (la courbure demande au moins 3)
 * @returns {THREE.BufferGeometry}
 */
function fangGeo(radial, rows) {
  const g = new THREE.ConeGeometry(0.5, 1.12, radial, rows, true).translate(0, 0.44, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = Math.max(0, p.getY(i)), k = y * y;
    p.setZ(i, p.getZ(i) - 0.32 * k); p.setX(i, p.getX(i) * (1 - 0.18 * y));
  }
  g.computeVertexNormals();
  return g;
}
const geoCache = {};
/** Géométrie de base `n` ('sph', 'cone', 'cyl', 'tent') au niveau de détail `l`, mémorisée. */
export const geo = (n, l) => geoCache[n + l] || (geoCache[n + l] = GEO_DEF[n][l]());
const G = { sph: geo('sph', 0), cone: geo('cone', 0), cyl: geo('cyl', 0), tent: geo('tent', 0), fang: geo('fang', 0), box: new THREE.BoxGeometry(1, 1, 1) };
const geoName = new Map([[G.sph, 'sph'], [G.cone, 'cone'], [G.cyl, 'cyl'], [G.tent, 'tent'], [G.fang, 'fang']]);
/** Maillages de créatures dont la géométrie change avec le niveau de détail : paires [maillage, nom de la forme]. */
export const lodMeshes = [];
/**
 * Crée un maillage à partir d'une forme de base, avec échelle et position ; l'enregistre dans lodMeshes si la forme existe en plusieurs niveaux de détail.
 * @param {THREE.BufferGeometry} g forme de base (G.sph, G.cone, G.cyl, G.tent, G.box)
 * @param {THREE.Material} m matériau
 * @param {number} [sx] échelle x
 * @param {number} [sy] échelle y
 * @param {number} [sz] échelle z
 * @param {number} [x] position x
 * @param {number} [y] position y
 * @param {number} [z] position z
 * @returns {THREE.Mesh}
 */
const mesh = (g, m, sx = 1, sy = 1, sz = 1, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.scale.set(sx, sy, sz); o.position.set(x, y, z); const nm = geoName.get(g); if (nm) lodMeshes.push([o, nm]); return o; };
const mWhite = std(0xf4f8fb, { roughness: 0.4 }), mDark = std(0x10151c, { roughness: 0.3 });
/**
 * Pose une dent en croc dont la base est en (x, y, z) dans le repère du parent.
 * Une dent du bas pointe vers le haut, une dent du haut vers le bas ; dans les deux cas la pointe se courbe vers le fond de la gueule.
 * @param {THREE.Object3D} p parent (corps ou mâchoire)
 * @param {THREE.Material} m matériau de la dent
 * @param {number} x position de la base
 * @param {number} y position de la base
 * @param {number} z position de la base
 * @param {number} len longueur
 * @param {number} wid largeur à la base
 * @param {{down?: boolean, lean?: number, roll?: number}} [o] down : dent du haut ; lean : inclinaison de la pointe vers l'avant en radians ; roll : inclinaison de côté
 * @returns {THREE.Mesh}
 */
function fang(p, m, x, y, z, len, wid, o = {}) {
  const t = mesh(G.fang, m, wid, len, o.down ? -wid : wid, x, y, z), l = o.lean ?? 0.1;
  t.rotation.x = o.down ? Math.PI - l : l; t.rotation.z = o.roll ?? 0;
  p.add(t); return t;
}
/**
 * Hauteur de la surface d'un ellipsoïde (x, z donnés), ou null hors de son emprise. Sert à poser les dents sur la peau et non dans le vide.
 * @param {number[]} e [cx, cy, cz, rx, ry, rz] centre et rayons
 * @param {number} x position
 * @param {number} z position
 * @param {number} [side] 1 pour le dessus, -1 pour le dessous
 * @returns {number|null}
 */
const ellY = (e, x, z, side = 1) => { const k = 1 - ((x - e[0]) / e[3]) ** 2 - ((z - e[2]) / e[5]) ** 2; return k < 0 ? null : e[1] + side * e[4] * Math.sqrt(k); };
/**
 * Position z de la surface avant d'un ellipsoïde (x, y donnés).
 * @param {number[]} e [cx, cy, cz, rx, ry, rz]
 * @param {number} x position
 * @param {number} y position
 * @returns {number}
 */
const ellZ = (e, x, y) => e[2] + e[5] * Math.sqrt(Math.max(0.0001, 1 - ((x - e[0]) / e[3]) ** 2 - ((y - e[1]) / e[4]) ** 2));
/**
 * Ajoute un oeil (blanc et pupille) à un groupe, à la position donnée.
 * @param {THREE.Object3D} p groupe parent
 * @param {number} x position
 * @param {number} y position
 * @param {number} z position
 * @param {number} [r] rayon de l'oeil
 */
function eye(p, x, y, z, r = 0.1) { p.add(mesh(G.sph, mWhite, r * 2, r * 2, r * 2, x, y, z)); p.add(mesh(G.sph, mDark, r * 1.1, r * 1.1, r * 1.1, x * 1.07, y, z + r * 0.8)); }
/** Matériau métallique de l'aiguillon de la raie. */
const barbM = std(0xdfe6ee, { roughness: 0.25, metalness: 0.6 });
/** Matériaux partagés entre toutes les créatures (yeux, dents, aiguillon) : la couleur personnalisée ne les touche jamais. */
[mWhite, mDark, barbM].forEach((m) => { m.userData.noTint = true; });

/**
 * Héros Murène : corps en segments qui ondulent, tête à mâchoire mobile, nageoire. L'ondulation suit l'allure mv.
 * @returns {Creature}
 */
export function makeMurene() {
  const g = new THREE.Group(), body = skin(0x697b52, 'scale', 6, 0.8, 0.03), belly = skin(0xc2b48e, 'scale', 6, 0.6, 0.02), fin = std(0x65734d);
  const head = new THREE.Group(); g.add(head);
  head.add(mesh(G.sph, body, 0.62, 0.52, 1.15, 0, 0.3, 0.1));
  const jaw = new THREE.Group(); jaw.position.set(0, 0.2, 0.55); head.add(jaw); jaw.add(mesh(G.sph, belly, 0.46, 0.16, 0.85, 0, -0.04, 0.22));
  // dents : en haut sur le museau (posées sur la peau de la tête), en bas sur le bord de la mâchoire
  const mHead = [0, 0.3, 0.1, 0.31, 0.26, 0.575];
  for (let i = 0; i < 6; i++) {
    const a = -0.95 + i * 0.38, x = Math.sin(a) * 0.2, y = 0.13, z = ellZ(mHead, x, y) - 0.03;
    fang(head, mWhite, x, y + 0.02, z, 0.11 - Math.abs(a) * 0.025, 0.05, { down: true, lean: 0.1, roll: -x * 0.8 });
    const jx = Math.sin(a) * 0.17, jz = 0.22 + 0.34 * Math.cos(a) - Math.abs(a) * 0.04;
    fang(jaw, mWhite, jx, 0.0, jz, 0.10 - Math.abs(a) * 0.02, 0.045, { lean: 0.1, roll: -jx * 0.8 });
  }
  eye(head, 0.2, 0.5, 0.45, 0.075); eye(head, -0.2, 0.5, 0.45, 0.075);
  for (const side of [-1, 1]) head.add(mesh(G.sph, body, 0.09, 0.075, 0.12, side * 0.13, 0.37, 0.64));
  const segs = []; let parent = head, w = 0.56, h = 0.5;
  for (let i = 0; i < 11; i++) {
    const sg = new THREE.Group(); sg.position.set(0, 0, i === 0 ? -0.45 : -0.5); parent.add(sg);
    w = lerp(0.56, 0.14, i / 10); h = lerp(0.5, 0.14, i / 10);
    sg.add(mesh(G.sph, body, w, h, 0.78, 0, h / 2 + 0.02, -0.1));
    sg.add(mesh(G.sph, belly, w * 0.78, h * 0.34, 0.70, 0, h * 0.15, -0.1));
    if (i < 10) sg.add(mesh(G.sph, fin, 0.045, 0.24 * (1 - i * 0.045), 0.83, 0, h * 0.88, -0.1));
    segs.push(sg); parent = sg;
  }
  g.scale.setScalar(1.05);
  return { g, update(t, mv) {
    const amp = 0.13 + 0.32 * mv, ph = t * (2.1 + 4.5 * mv);
    head.rotation.y = Math.sin(ph) * 0.08 * (0.4 + mv);
    segs.forEach((s, i) => { s.rotation.y = Math.sin(ph - (i + 1) * 0.8) * amp * (0.55 + i * 0.09); });
    jaw.rotation.x = 0.025 + 0.065 * (0.5 + 0.5 * Math.sin(t * 1.6));
  } };
}

/**
 * Héros Crabe : carapace, deux bras à pinces, pattes qui marchent selon l'allure mv.
 * @returns {Creature}
 */
export function makeCrabe() {
  const g = new THREE.Group(), shell = skin(0xa65e40, 'spot', 3.6, 0.7, 0.035), top = skin(0xc18a60, 'spot', 4.2, 0.65, 0.03), leg = skin(0x86503b, 'scale', 7, 0.5, 0.02);
  g.add(mesh(G.sph, shell, 1.7, 0.75, 1.3, 0, 0.5, 0)); g.add(mesh(G.sph, top, 1.3, 0.4, 1.0, 0, 0.7, 0.05));
  [-1, 1].forEach((s) => { g.add(mesh(G.cyl, leg, 0.08, 0.35, 0.08, s * 0.22, 0.95, 0.55)); eye(g, s * 0.22, 1.16, 0.58, 0.1); });
  // Bord de carapace plus sombre, intégré au volume existant.
  g.add(mesh(G.sph, leg, 1.65, 0.22, 1.24, 0, 0.32, 0));
  const pincers = [];
  [-1, 1].forEach((s) => {
    const arm = new THREE.Group(); arm.position.set(s * 0.85, 0.55, 0.5); g.add(arm);
    const up = mesh(G.cyl, leg, 0.14, 0.7, 0.14, s * 0.1, 0, 0.3); up.rotation.x = Math.PI / 2; arm.add(up);
    arm.add(mesh(G.sph, shell, 0.28, 0.26, 0.28, s * 0.1, 0, 0.65));
    const pa = new THREE.Group(); pa.position.set(s * 0.1, 0, 0.7); arm.add(pa);
    const p1 = mesh(G.cone, top, 0.26, 0.85, 0.2, 0.1, 0, 0.35), p2 = mesh(G.cone, top, 0.26, 0.85, 0.2, -0.1, 0, 0.35);
    p1.rotation.x = Math.PI / 2; p2.rotation.x = Math.PI / 2; pa.add(p1); pa.add(p2); pincers.push([p1, p2, s]);
  });
  const legs = [];
  [-1, 1].forEach((s) => { for (let i = 0; i < 3; i++) {
    const piv = new THREE.Group(); piv.position.set(s * 0.75, 0.42, -0.35 + i * 0.32); g.add(piv);
    const l = mesh(G.cyl, leg, 0.09, 0.85, 0.09, s * 0.35, -0.12, 0); l.rotation.z = -s * 0.93; piv.add(l); piv.add(mesh(G.sph, shell, 0.18, 0.18, 0.18)); legs.push([piv, s, i]);
  } });
  g.scale.setScalar(1.05);
  return { g, update(t, mv) {
    const ph = t * 9;
    legs.forEach(([p, s, i]) => { const phase = ph + i * 2.1 + (s > 0 ? 0 : Math.PI); p.rotation.y = Math.sin(phase) * 0.35 * mv; });
    pincers.forEach(([a, b, s]) => { const o = 0.14 + 0.10 * Math.sin(t * 2 + s); a.rotation.y = -o; b.rotation.y = o; });
    g.children[0].position.y = 0.5 + Math.abs(Math.sin(ph)) * 0.06 * mv;
  } };
}

const CAMO_ON = new THREE.Color(0xcdb98a), CAMO_OFF = new THREE.Color(0x9384a3);
/**
 * Héros Seiche : corps à peau rayée translucide, nageoire et tentacules ; le drapeau camo active le camouflage visuel de la peau.
 * @returns {Creature}
 */
export function makeSeiche() {
  const g = new THREE.Group(), sk = skin(0x9384a3, 'stripe', 4.5, 0.8, 0.03, { transparent: true, emissive: 0x252c39, emissiveIntensity: 0.12 });
  g.add(mesh(G.sph, sk, 1.2, 0.62, 2.3)); g.add(mesh(G.sph, sk, 0.85, 0.58, 0.75, 0, 0, 1.05));
  eye(g, 0.44, 0.14, 1.05, 0.14); eye(g, -0.44, 0.14, 1.05, 0.14);
  const fins = [];
  [-1, 1].forEach((s) => { for (let j = 0; j < 7; j++) { const taper = 0.55 + 0.45 * Math.sin(Math.PI * (j + 1) / 8); const f = mesh(G.sph, sk, 0.62 * taper, 0.045, 0.53, s * (0.46 + 0.12 * taper), 0, -0.95 + j * 0.3); g.add(f); fins.push([f, s, j]); } });
  const shortArms = [];
  for (let i = 0; i < 8; i++) { const a = -0.56 + i * 0.16, c = mesh(G.cone, sk, 0.09, 0.95, 0.09, Math.sin(a) * 0.45, -0.1 + (i % 2) * 0.16, 1.55); c.rotation.x = Math.PI / 2; c.rotation.y = a * 0.5; g.add(c); shortArms.push(c); }
  [-1, 1].forEach((s) => { const c = mesh(G.cone, sk, 0.06, 1.7, 0.06, s * 0.14, 0.12, 1.8); c.rotation.x = Math.PI / 2; g.add(c); });
  // Relief dorsal discret, même matériau pour conserver le camouflage.
  g.add(mesh(G.sph, sk, 0.72, 0.16, 1.65, 0, 0.27, -0.12));
  const camoOff = CAMO_OFF.clone();
  return { g, skin: sk, camoOff, update(t, mv, camo) {
    fins.forEach(([f, s, j]) => { f.rotation.z = s * Math.sin(t * 5.5 - j * 0.75) * 0.28 * (0.35 + mv); });
    shortArms.forEach((c, i) => { c.rotation.x = Math.PI / 2 + Math.sin(t * 2.8 + i * 0.7) * 0.12 * (0.4 + mv); });
    const tgt = camo ? 0.3 : 1; sk.opacity = lerp(sk.opacity, tgt, 0.12);
    sk.color.lerp(camo ? CAMO_ON : camoOff, 0.1);
    sk.emissiveIntensity = camo ? 0.05 : 0.10 + 0.05 * Math.sin(t * 3);
  } };
}

/** Facteur de taille de Lampion par rapport à une baudroie, et couleur de sa lanterne dorée (hypothèses à confirmer). */
export const LAMPION_SCALE = 1.6, LAMPION_LURE = 0xffc23a, LAMPION_HALO = 0xffa81c;
/**
 * Lieutenant Lampion : une baudroie 1,6 fois plus grande, à la lanterne dorée. PNJ sans détection ni attaque.
 * @returns {Creature}
 */
export function makeLampion() { return makeBaudroie(LAMPION_LURE, LAMPION_HALO, 0.95 * LAMPION_SCALE); }

/**
 * Garde Baudroie : gros poisson à leurre lumineux (orb) et à mâchoire ; expose aussi le halo hl et l'orbe du leurre pour la lumière du jeu.
 * @param {number} [lureColor] couleur de l'orbe du leurre
 * @param {number} [haloColor] couleur du halo du leurre
 * @param {number} [scale] échelle du modèle
 * @returns {Creature}
 */
export function makeBaudroie(lureColor = 0xfff1a0, haloColor = 0xffe07a, scale = 0.95) {
  const g = new THREE.Group(), body = skin(0x39383f, 'spot', 3, 0.8, 0.05), belly = skin(0x57505a, 'spot', 3.5, 0.6, 0.03), tooth = std(0xf2efe6, { roughness: 0.4 }), lure = new THREE.MeshBasicMaterial({ color: lureColor });
  const main = new THREE.Group(); g.add(main);
  main.add(mesh(G.sph, body, 1.9, 1.6, 2.1, 0, 0.9, 0)); main.add(mesh(G.sph, belly, 1.5, 0.55, 1.5, 0, 0.35, 0.7));
  const jaw = new THREE.Group(); jaw.position.set(0, 0.5, 1.0); main.add(jaw);
  jaw.add(mesh(G.sph, body, 1.5, 0.5, 1.2, 0, -0.1, 0.2));
  // dents : celles du haut sont posées sur la peau de la tête, celles du bas sur le bord de la mâchoire, qui avance sous la tête
  const bHead = [0, 0.9, 0, 0.95, 0.8, 1.05], bJaw = [0, -0.1, 0.2, 0.75, 0.25, 0.6];
  for (let i = 0; i < 11; i++) {
    const a = -1.2 + i * 0.24, x = Math.sin(a) * 0.82, big = 1 - Math.abs(a) * 0.35;
    fang(main, tooth, x, 0.78, ellZ(bHead, x, 0.78) - 0.05, 0.40 * big, 0.12, { down: true, lean: 0.12, roll: -x * 0.35 });
    const jx = Math.sin(a) * 0.62, jz = 0.2 + Math.cos(a) * 0.47, jy = ellY(bJaw, jx, jz) ?? -0.06;
    fang(jaw, tooth, jx, jy - 0.05, jz, 0.36 * big, 0.12, { lean: 0.14, roll: -jx * 0.4 });
  }
  eye(main, 0.5, 1.4, 0.75, 0.14); eye(main, -0.5, 1.4, 0.75, 0.14);
  const tailG = new THREE.Group(); tailG.position.z = -1.1; main.add(tailG);
  tailG.add(mesh(G.sph, body, 0.9, 0.8, 1.1, 0, 0.8, -0.3));
  const tf = mesh(G.cone, belly, 0.1, 1.1, 0.8, 0, 0.8, -1.1); tf.rotation.x = -Math.PI / 2 + 0.3; tailG.add(tf);
  // canne du leurre : un seul tube courbé, de la tête jusqu'à l'orbe (et non trois bâtons séparés)
  main.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(0, 1.6, 0.5), new THREE.Vector3(0, 2.3, 0.85), new THREE.Vector3(0, 2.55, 1.5), new THREE.Vector3(0, 2.14, 2.0)]), 18, 0.055, 6, false), belly));
  const orb = new THREE.Mesh(G.sph, lure); orb.scale.setScalar(0.4); orb.position.set(0, 1.95, 2.0); main.add(orb);
  const hl = halo(haloColor, 4.2, 0.9); hl.position.copy(orb.position); main.add(hl);
  g.scale.setScalar(scale);
  const mouth = new THREE.Object3D(); mouth.position.set(0, 0.55, 1.5); main.add(mouth);
  return { g, hl, orb, mouth, update(t, mv, flag, atk) {
    const a = atk || NO_ATTACK;
    main.position.z = a.lunge * 1.4; main.rotation.x = -a.open * 0.08 - a.lunge * 0.06;
    main.rotation.z = Math.sin(t * 2.2) * 0.04; tailG.rotation.y = Math.sin(t * 3.4) * 0.35 * (1 + a.lunge);
    jaw.rotation.x = 0.025 + Math.sin(t * 1.4) * 0.025 * (1 - a.open) + a.open * 1.0; hl.scale.setScalar(4.2 + Math.sin(t * 5) * 0.4 - a.open * 1.6);
  } };
}

/**
 * Méduse : ombrelle qui pulse et tentacules ; sert de garde sonar et de petites méduses d'ambiance de deux teintes.
 * @param {number} [c1] couleur de l'ombrelle
 * @param {number} [c2] couleur des bords
 * @returns {Creature}
 */
export function makeMeduse(c1 = 0x8be0ff, c2 = 0x2aa0d8) {
  const g = new THREE.Group();
  const bellM = new THREE.MeshStandardMaterial({ color: c1, emissive: c2, emissiveIntensity: 0.9, transparent: true, opacity: 0.7, roughness: 0.3, side: THREE.DoubleSide });
  const bell = new THREE.Mesh(new THREE.SphereGeometry(1.4, 18, 10, 0, TAU, 0, Math.PI * 0.55), bellM); g.add(bell);
  const core = new THREE.Mesh(G.sph, new THREE.MeshBasicMaterial({ color: c1 })); core.material.userData.tint = true; core.scale.set(0.9, 0.5, 0.9); core.position.y = 0.4; g.add(core);
  const hl = halo(c2, 6, 0.8); hl.position.y = 0.2; g.add(hl);
  const tents = [], tm = new THREE.MeshStandardMaterial({ color: c1, emissive: c2, emissiveIntensity: 0.7, transparent: true, opacity: 0.7, flatShading: true });
  for (let i = 0; i < 12; i++) { const a = i * TAU / 12, t = new THREE.Mesh(G.tent, tm); t.scale.set(0.07, 2.4 + (i % 3) * 0.6, 0.07); t.position.set(Math.sin(a) * 1.0, -0.1, Math.cos(a) * 1.0); g.add(t); tents.push([t, i]); }
  return { g, update(t) { bell.scale.set(1 + Math.sin(t * 2) * 0.06, 0.8 + Math.sin(t * 2 + 1) * 0.12, 1 + Math.sin(t * 2) * 0.06); tents.forEach(([m, i]) => { m.rotation.x = Math.sin(t * 2 + i) * 0.14; m.rotation.z = Math.cos(t * 1.7 + i * 1.3) * 0.14; }); hl.scale.setScalar(6 + Math.sin(t * 2) * 0.6); } };
}

/**
 * Héros Calamar : manteau, nageoires et dix bras (huit courts, deux longs) qui ondulent selon l'allure mv.
 * @returns {Creature}
 */
export function makeCalamar() {
  const g = new THREE.Group(), sk = skin(0xa77b83, 'spot', 3.2, 0.75, 0.04), dark = skin(0x785662, 'spot', 3.6, 0.7, 0.03), finM = skin(0xc29b9c, 'stripe', 3, 0.55, 0.02);
  const mantle = mesh(G.sph, sk, 1.15, 1.15, 3.6, 0, 0.95, -1.35); g.add(mantle);
  const tip = mesh(G.sph, sk, 0.76, 0.82, 1.65, 0, 0.95, -2.95); g.add(tip);
  const mantleEdge = mesh(G.sph, finM, 1.10, 0.92, 0.42, 0, 0.95, 0.22); g.add(mantleEdge);
  const fins = [];
  [-1, 1].forEach((s) => { const f = new THREE.Group(); f.position.set(s * 0.5, 0.95, -2.75); g.add(f); const blade = mesh(G.sph, finM, 1.55, 0.065, 1.85, s * 0.58, 0, -0.12); blade.rotation.y = s * 0.42; f.add(blade); fins.push([f, s]); });
  g.add(mesh(G.sph, sk, 0.95, 0.9, 0.95, 0, 0.95, 0.65));
  eye(g, 0.5, 1.0, 0.85, 0.16); eye(g, -0.5, 1.0, 0.85, 0.16);
  const arms = [];
  for (let i = 0; i < 8; i++) {
    const a = i * TAU / 8, root = new THREE.Group(); root.position.set(Math.sin(a) * 0.3, 0.95 + Math.cos(a) * 0.28, 1.05); root.rotation.y = Math.sin(a) * 0.22;
    const lean = new THREE.Group(); lean.rotation.x = -Math.PI / 2 + 0.28 + Math.cos(a) * 0.12; root.add(lean);
    let parent = lean; const segs = [], L = [0.85, 0.75, 0.65, 0.55];
    L.forEach((len, j) => { const sg = new THREE.Group(); if (j > 0) sg.position.y = -L[j - 1]; parent.add(sg); const r = 0.17 - j * 0.03; sg.add(mesh(G.tent, sk, r, len, r)); if (j < 2) sg.add(mesh(G.sph, finM, r * 0.65, 0.12, r * 0.45, 0, -len * 0.55, r * 0.48)); segs.push(sg); parent = sg; });
    g.add(root); arms.push({ segs, i, k: 1 });
  }
  [-1, 1].forEach((s, i) => {
    const root = new THREE.Group(); root.position.set(s * 0.16, 1.18, 1.1); root.rotation.y = s * 0.1;
    const lean = new THREE.Group(); lean.rotation.x = -Math.PI / 2 + 0.2; root.add(lean);
    let parent = lean; const segs = [], L = [1.2, 1.2, 1.0, 0.9];
    L.forEach((len, j) => { const sg = new THREE.Group(); if (j > 0) sg.position.y = -L[j - 1]; parent.add(sg); const r = 0.1 - j * 0.012; sg.add(mesh(G.tent, dark, r, len, r)); if (j === 3) sg.add(mesh(G.sph, dark, 0.3, 0.55, 0.14, 0, -len - 0.1, 0)); segs.push(sg); parent = sg; });
    g.add(root); arms.push({ segs, i: i + 8, k: 1.5 });
  });
  g.scale.setScalar(0.85);
  return { g, update(t, mv) {
    fins.forEach(([f, s]) => { f.rotation.z = s * Math.sin(t * 4.2) * 0.28 * (0.35 + mv); });
    mantle.scale.z = 3.6 * (1 + Math.sin(t * 3.2) * (0.015 + 0.025 * mv));
    arms.forEach(({ segs, i, k }) => segs.forEach((sg, j) => { sg.rotation.x = (j > 0 ? 0.3 : 0) + Math.sin(t * 3 - j * 0.9 + i * 0.8) * 0.17 * k * (0.3 + mv); sg.rotation.z = Math.sin(t * 2.2 - j * 0.7 + i) * 0.09 * k * (0.5 + 0.5 * mv); }));
  } };
}

/**
 * Garde Requin : corps fuselé à mâchoire dentée, queue qui bat plus vite en mouvement.
 * @returns {Creature}
 */
export function makeRequin() {
  const g = new THREE.Group(), top = skin(0x58686d, 'scale', 4, 0.6, 0.02), bel = skin(0xc5c8c0, 'scale', 4, 0.5, 0.02), tooth = std(0xffffff, { roughness: 0.3 });
  const main = new THREE.Group(); g.add(main);
  main.add(mesh(G.sph, top, 1.7, 1.5, 5.4, 0, 0, 0)); main.add(mesh(G.sph, bel, 1.45, 0.8, 4.6, 0, -0.38, 0.1));
  const snout = mesh(G.cone, top, 1.1, 1.9, 1.0, 0, 0, 2.75); snout.rotation.x = Math.PI / 2; main.add(snout); // base cachée dans le corps : pas de collier à la jonction
  // dents du haut : accrochées sous le museau, le long d'un arc qui suit sa pointe
  for (let i = 0; i < 13; i++) {
    const a = -1.1 + i * 0.1833, x = Math.sin(a) * 0.52, z = 2.0 + 0.95 * Math.cos(a) - Math.abs(a) * 0.15, y = -0.55 * Math.max(0.1, 1 - (z - 1.8) / 1.9) + 0.12;
    fang(main, tooth, x, y, z, 0.32 - Math.abs(a) * 0.06, 0.10, { down: true, lean: 0.08, roll: -x * 0.5 });
  }
  const jaw = new THREE.Group(); jaw.position.set(0, -0.5, 1.2); main.add(jaw);
  jaw.add(mesh(G.sph, bel, 0.95, 0.3, 2.3, 0, -0.12, 1.0));
  // dents du bas : sur le bord de la mâchoire
  for (let i = 0; i < 11; i++) {
    const a = -1.0 + i * 0.2, x = Math.sin(a) * 0.36, z = 1.0 + 0.95 * Math.cos(a) - Math.abs(a) * 0.12;
    fang(jaw, tooth, x, -0.05, z, 0.28 - Math.abs(a) * 0.05, 0.09, { lean: 0.1, roll: -x * 0.5 });
  }
  const mouth = new THREE.Object3D(); mouth.position.set(0, -0.4, 2.3); main.add(mouth);
  [-1, 1].forEach((s) => { eye(main, s * 0.62, 0.22, 2.1, 0.11); const f = mesh(G.cone, top, 0.14, 2.1, 1.0, s * 0.85, -0.55, 0.9); f.rotation.z = -s * 1.2; f.rotation.x = 0.2; main.add(f); });
  const dor = mesh(G.cone, top, 0.2, 1.7, 1.5, 0, 1.0, 0.3); dor.rotation.x = -0.35; main.add(dor);
  const tailG = new THREE.Group(); tailG.position.z = -2.5; main.add(tailG);
  tailG.add(mesh(G.sph, top, 0.9, 0.85, 1.9, 0, 0, -0.7));
  const up = mesh(G.cone, top, 0.14, 2.1, 1.1, 0, 0.55, -1.7); up.rotation.x = -0.9; tailG.add(up);
  const lo = mesh(G.cone, top, 0.14, 1.3, 0.8, 0, -0.35, -1.7); lo.rotation.x = -2.1; tailG.add(lo);
  return { g, mouth, update(t, mv, flag, atk) {
    const a = atk || NO_ATTACK;
    main.position.z = a.lunge * 2.4; main.rotation.x = -a.open * 0.065 - a.lunge * 0.05 - a.gulp * 0.05;
    main.rotation.y = Math.sin(t * 2.6) * 0.05; tailG.rotation.y = Math.sin(t * 3.4) * 0.35 * (0.5 + mv + a.lunge);
    jaw.rotation.x = 0.01 + (a.open * a.open * (3 - 2 * a.open)) * 0.85;
  } };
}

/**
 * Garde Homard : carapace segmentée, bras à pinces, pattes qui marchent.
 * @returns {Creature}
 */
export function makeHomard() {
  const g = new THREE.Group(), sh = skin(0x4b6075, 'spot', 3.4, 0.7, 0.035), cl = skin(0xa47750, 'spot', 4, 0.65, 0.03), leg = skin(0x394b60, 'scale', 7, 0.5, 0.02);
  g.add(mesh(G.sph, sh, 1.2, 0.85, 1.8, 0, 0.6, 0.4));
  const ro = mesh(G.cone, sh, 0.5, 0.9, 0.4, 0, 0.62, 1.5); ro.rotation.x = Math.PI / 2; g.add(ro);
  const abd = []; let parent = g;
  for (let i = 0; i < 5; i++) { const sg = new THREE.Group(); sg.position.set(0, 0, i ? -0.5 : -0.5); parent.add(sg); const w = 1.0 - i * 0.1; sg.add(mesh(G.sph, sh, w, 0.7 - i * 0.04, 0.7, 0, 0.5, -0.35)); abd.push(sg); parent = sg; }
  [-0.5, 0, 0.5].forEach((x) => { const f = mesh(G.sph, cl, 0.5, 0.06, 0.8, x, 0.4, -0.9); f.rotation.y = x; parent.add(f); });
  const claws = [], arms = [];
  [-1, 1].forEach((s) => {
    const arm = new THREE.Group(); arm.position.set(s * 0.65, 0.55, 1.0); g.add(arm); arms.push([arm, s]);
    const up = mesh(G.cyl, leg, 0.2, 1.1, 0.2, s * 0.2, 0, 0.5); up.rotation.x = Math.PI / 2; arm.add(up);
    const pa = new THREE.Group(); pa.position.set(s * 0.2, 0, 1.1); arm.add(pa);
    pa.add(mesh(G.sph, cl, 0.6, 0.35, 0.9, 0, 0, 0.35));
    // pince : deux crocs courbés l'un vers l'autre, articulés à leur base (ordre YXZ : on les couche vers l'avant, puis on les écarte autour de la verticale)
    const pince = (/** @type {number} */ k) => {
      const pv = new THREE.Group(); pv.rotation.order = 'YXZ'; pv.rotation.x = Math.PI / 2; pv.position.set(k * 0.13, 0, 0.5);
      const f = mesh(G.fang, cl, 0.24, 0.98, 0.24, 0, 0, 0); f.rotation.y = k * Math.PI / 2; pv.add(f); pa.add(pv); return pv;
    };
    const p1 = pince(1), p2 = pince(-1); claws.push([p1, p2, s]);
    eye(g, s * 0.25, 1.22, 1.15, 0.09);
  });
  const legs = [];
  [-1, 1].forEach((s) => { for (let i = 0; i < 3; i++) { const piv = new THREE.Group(); piv.position.set(s * 0.5, 0.4, 0.1 + i * 0.35); g.add(piv); const l = mesh(G.cyl, leg, 0.08, 0.95, 0.08, s * 0.4, -0.15, 0); l.rotation.z = -s * 0.95; piv.add(l); legs.push([piv, s, i]); } });
  const ants = [];
  [-1, 1].forEach((s) => { const a = mesh(G.cone, leg, 0.05, 2.8, 0.05, s * 0.2, 1.1, 2.4); a.rotation.set(1.25, 0, s * 0.25); g.add(a); ants.push([a, s]); });
  const body = new THREE.Group(); [...g.children].forEach((c) => body.add(c)); g.add(body);
  const mouth = new THREE.Object3D(); mouth.position.set(0, 0.5, 1.7); body.add(mouth);
  g.scale.setScalar(1.15);
  return { g, mouth, update(t, mv, flag, atk) {
    const a = atk || NO_ATTACK;
    body.position.z = a.lunge * 1.6; body.rotation.x = -a.open * 0.1 + a.gulp * 0.06;
    legs.forEach(([p, s, i]) => { p.rotation.y = Math.sin(t * 7 + i * 2.1 + (s > 0 ? 0 : Math.PI)) * 0.32 * mv; });
    claws.forEach(([c1, c2, s]) => { const o = 0.12 + 0.08 * Math.sin(t * 1.8 + s) * (1 - a.open) + (a.open * a.open * (3 - 2 * a.open)) * 0.7; c1.rotation.y = o; c2.rotation.y = -o; });
    arms.forEach(([arm, s]) => { arm.rotation.y = -s * (0.15 * a.open + 0.55 * Math.max(0, a.lunge) * (1 - 0.6 * a.gulp)); });
    abd.forEach((sg, i) => { sg.rotation.x = Math.sin(t * 1.6 - i * 0.5) * 0.06 + a.gulp * 0.05; });
    ants.forEach(([an, s]) => { an.rotation.z = s * 0.25 + Math.sin(t * 2.4 + s) * 0.12; });
  } };
}

const spineGeoCache = {};
/**
 * Forme d'une épine de poisson-globe (cône effilé), fusionnée pour tout le hérisson.
 * @returns {THREE.BufferGeometry}
 */
function spineGeo() {
  if (spineGeoCache.g) return spineGeoCache.g;
  const parts = [], up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion(), n = 48;
  for (let k = 0; k < n; k++) {
    const y = 1 - (k / (n - 1)) * 2, rad = Math.sqrt(1 - y * y), th = k * 2.399963, dir = new THREE.Vector3(Math.cos(th) * rad, y, Math.sin(th) * rad);
    const s = new THREE.ConeGeometry(0.05, 0.55, 5, 1); s.translate(0, 0.27, 0); q.setFromUnitVectors(up, dir); s.applyQuaternion(q); s.translate(dir.x * 0.8, dir.y * 0.72, dir.z * 0.86); parts.push(ni(s));
  }
  return (spineGeoCache.g = mergeGeometries(parts));
}
/**
 * Garde Poisson-globe : corps rond hérissé d'épines ; le drapeau inf le gonfle quand il a repéré un héros.
 * @returns {Creature}
 */
export function makeGlobe() {
  const g = new THREE.Group(), sk = skin(0xb6a35c, 'spot', 3, 0.7, 0.04), bel = skin(0xd9d0b6, 'spot', 3.4, 0.5, 0.03), spM = std(0xcfc39b, { roughness: 0.5 });
  const body = new THREE.Group(); g.add(body);
  body.add(mesh(G.sph, sk, 1.7, 1.5, 1.8, 0, 0, 0)); body.add(mesh(G.sph, bel, 1.4, 0.9, 1.5, 0, -0.38, 0.15));
  const sp = new THREE.Mesh(spineGeo(), spM); body.add(sp);
  [-1, 1].forEach((s) => eye(body, s * 0.6, 0.3, 0.62, 0.17));
  const gm = mesh(G.sph, mDark, 0.34, 0.2, 0.2, 0, -0.12, 0.9); body.add(gm);
  const mouth = new THREE.Object3D(); mouth.position.set(0, -0.12, 1.0); body.add(mouth);
  const tl = mesh(G.cone, sk, 0.12, 1.0, 0.8, 0, 0, -1.05); tl.rotation.x = -Math.PI / 2; body.add(tl);
  const pect = [];
  [-1, 1].forEach((s) => { const f = new THREE.Group(); f.position.set(s * 0.8, -0.1, 0.1); body.add(f); f.add(mesh(G.sph, sk, 0.6, 0.08, 0.45, s * 0.3, 0, 0)); pect.push([f, s]); });
  let kk = 0;
  return { g, mouth, update(t, mv, inf, atk) {
    const a = atk || NO_ATTACK;
    kk = lerp(kk, inf ? 1 : 0, 0.07); body.scale.setScalar((1 + 0.5 * kk) * (1 + 0.35 * a.gulp)); sp.scale.setScalar(0.78 + 0.22 * kk);
    body.position.z = a.lunge * 0.9; gm.scale.set(0.34 + a.open * 0.55, 0.2 + a.open * 0.7, 0.2 + a.open * 0.3);
    pect.forEach(([f, s]) => { f.rotation.z = s * Math.sin(t * 8) * 0.4; });
    body.rotation.z = Math.sin(t * 1.5) * 0.05; tl.rotation.y = Math.sin(t * 5) * 0.4;
  } };
}

/**
 * Plante-poisson des coraux dangereux : une tige de plante qui sort du sol, des feuilles et des vrilles ternes, et une tête de poisson à grande gueule
 * pleine de dents. Couleurs sourdes (vert d'eau terni, prune, os) pour trancher avec la vivacité du corail ordinaire.
 * Hors normes des autres fabriques : `mv` est l'excitation (0 calme, 1 aux aguets) et `atk` donne l'ouverture de la gueule, l'élan et la déglutition.
 * La tige part du sol en y = 0 et pointe vers le haut ; la tête regarde vers +z.
 * @returns {Creature}
 */
export function makeLurker() {
  const g = new THREE.Group(), stalk = skin(0x4d5c46, 'scale', 3, 0.8, 0.03), head = skin(0x5d4552, 'scale', 3.4, 0.6, 0.03), leafM = std(0x3d5646, { roughness: 0.75 }), inner = std(0x3a1419, { roughness: 0.5 }), tooth = std(0xd9d3bf, { roughness: 0.45 });
  const lureM = std(0xb98a3c, { roughness: 0.4, emissive: 0x6a4513, emissiveIntensity: 0.9 });
  [tooth, lureM].forEach((m) => { m.userData.noTint = true; });
  // tige en trois segments emboîtés
  const segs = [], lens = [1.9, 1.6, 1.3], rads = [0.5, 0.4, 0.32];
  let parent = g, py = 0;
  lens.forEach((L, i) => {
    const s = new THREE.Group(); s.position.y = py; parent.add(s); s.add(mesh(G.cyl, stalk, rads[i] * 2, L, rads[i] * 2, 0, L / 2, 0));
    s.add(mesh(G.sph, stalk, rads[i] * 2.1, rads[i] * 1.5, rads[i] * 2.1, 0, L, 0)); segs.push(s); parent = s; py = L;
  });
  // feuilles plates le long de la tige, vrilles à la base
  const leaves = [];
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4, h = 0.4 + (i % 4) * 0.8, f = new THREE.Group(); f.position.set(0, h, 0); f.rotation.y = a; (h < 1.9 ? segs[0] : segs[1]).add(f);
    const lf = mesh(G.cone, leafM, 0.7, 1.9 - (i % 3) * 0.3, 0.07, 0.62, 0.5, 0); lf.rotation.z = -1.0; f.add(lf); leaves.push([f, i]);
  }
  const vines = [];
  for (let i = 0; i < 5; i++) {
    const v = new THREE.Group(); v.rotation.y = i * 1.26 + 0.3; v.position.y = 0.1; g.add(v);
    const a = mesh(G.cyl, leafM, 0.2, 1.6, 0.2, 0.7, 0.2, 0); a.rotation.z = -1.25; v.add(a); vines.push(v);
  }
  // tête de poisson : crâne, mâchoire basse articulée, dents, yeux, leurre
  const hd = new THREE.Group(); hd.position.y = py; parent.add(hd);
  hd.add(mesh(G.sph, head, 1.5, 1.15, 2.1, 0, 0.1, 0.55));
  const jaw = new THREE.Group(); jaw.position.set(0, -0.25, 0.15); hd.add(jaw);
  jaw.add(mesh(G.sph, head, 1.25, 0.45, 1.9, 0, -0.1, 0.7)); jaw.add(mesh(G.sph, inner, 0.95, 0.12, 1.5, 0, 0.1, 0.72));
  for (let i = 0; i < 9; i++) { const a = -1.0 + i * 0.25, x = Math.sin(a) * 0.5, z = 0.35 + 0.95 * Math.cos(a); fang(hd, tooth, x, -0.3, z, 0.55 - Math.abs(a) * 0.15, 0.16, { down: true, lean: 0.12, roll: -x * 0.4 }); }
  for (let i = 0; i < 7; i++) { const a = -0.85 + i * 0.285, x = Math.sin(a) * 0.4, z = 0.35 + 0.8 * Math.cos(a); fang(jaw, tooth, x, 0.1, z, 0.45 - Math.abs(a) * 0.12, 0.14, { lean: 0.1, roll: -x * 0.4 }); }
  [-1, 1].forEach((s) => eye(hd, s * 0.62, 0.45, 0.95, 0.13));
  const lure = new THREE.Group(); lure.position.set(0, 0.62, 0.5); hd.add(lure);
  const lureArm = mesh(G.cyl, stalk, 0.07, 1.5, 0.07, 0, 0.75, 0); lure.add(lureArm); lure.add(mesh(G.sph, lureM, 0.26, 0.26, 0.26, 0, 1.5, 0)); lure.rotation.x = 0.7;
  const mouth = new THREE.Object3D(); mouth.position.set(0, -0.15, 1.5); hd.add(mouth);
  return { g, mouth, update(t, mv, flag, atk) {
    const a = atk || NO_ATTACK, k = 0.25 + mv * 0.5;
    segs.forEach((s, i) => { s.rotation.x = 0.18 * (i + 1) * (0.5 + a.lunge * 2.2) + Math.sin(t * 1.3 + i) * 0.06 * k; s.rotation.z = Math.sin(t * 0.9 + i * 0.8) * 0.07 * k; });
    hd.rotation.x = 0.35 + a.lunge * 0.55 + Math.sin(t * 1.7) * 0.04 * k;
    jaw.rotation.x = 0.1 + a.open * 0.95; hd.scale.setScalar(1 + 0.12 * a.gulp);
    lure.rotation.x = 0.7 + Math.sin(t * 2.1) * 0.25 * (1 - a.open); lure.rotation.z = Math.sin(t * 1.6) * 0.2;
    leaves.forEach(([f, i]) => { f.rotation.x = Math.sin(t * 1.4 + i) * 0.1 * k; });
    vines.forEach((v, i) => { v.children[0].rotation.z = -1.25 + Math.sin(t * 1.8 + i * 1.3) * 0.18 * k; });
  } };
}

/**
 * PNJ Tortue : carapace bombée, quatre palettes qui battent, tête avancée.
 * @returns {Creature}
 */
export function makeTortue() {
  const g = new THREE.Group(), shell = skin(0x7a8f3c, 'rock', 2.2, 0.8, 0.05), plas = skin(0xd8d09a, 'spot', 2.4, 0.6, 0.03), flesh = skin(0x9aa860, 'scale', 5, 0.55, 0.02), beakM = std(0xc9b36a, { roughness: 0.5 });
  const body = new THREE.Group(); g.add(body);
  body.add(mesh(G.sph, shell, 2.5, 1.2, 3.1, 0, 0.1, 0)); body.add(mesh(G.sph, plas, 2.2, 0.5, 2.8, 0, -0.35, 0));
  const hd = new THREE.Group(); hd.position.set(0, 0.0, 1.7); body.add(hd);
  hd.add(mesh(G.sph, flesh, 0.7, 0.6, 1.0, 0, 0, 0.35)); eye(hd, 0.28, 0.18, 0.7, 0.09); eye(hd, -0.28, 0.18, 0.7, 0.09);
  // bec : une pointe en haut fixe et une mâchoire basse qui s'ouvre et claque
  hd.add(mesh(G.cone, beakM, 0.34, 0.5, 0.2, 0, 0.0, 0.82)).rotation.x = Math.PI / 2;
  const jaw = new THREE.Group(); jaw.position.set(0, -0.2, 0.55); hd.add(jaw); const low = mesh(G.cone, beakM, 0.3, 0.45, 0.14, 0, -0.02, 0.3); low.rotation.x = Math.PI / 2; jaw.add(low);
  const mouth = new THREE.Object3D(); mouth.position.set(0, -0.12, 0.95); hd.add(mouth);
  const fl = [];
  [-1, 1].forEach((s) => {
    const f = new THREE.Group(); f.position.set(s * 1.05, -0.1, 0.8); body.add(f); f.add(mesh(G.sph, flesh, 2.0, 0.16, 0.8, s * 0.95, 0, 0)); fl.push([f, s, 0]);
    const r = new THREE.Group(); r.position.set(s * 0.9, -0.1, -1.1); body.add(r); r.add(mesh(G.sph, flesh, 1.0, 0.12, 0.6, s * 0.45, 0, 0)); fl.push([r, s, 1]);
  });
  const tl = mesh(G.cone, flesh, 0.2, 0.7, 0.2, 0, -0.05, -1.7); tl.rotation.x = -Math.PI / 2; body.add(tl);
  g.scale.setScalar(1.15);
  return { g, mouth, update(t, mv, flag, atk) {
    const a = atk || NO_ATTACK;
    fl.forEach(([f, s, r]) => { f.rotation.z = s * Math.sin(t * 1.4 - r * 1.2) * 0.38; f.rotation.y = s * Math.cos(t * 1.4 - r * 1.2) * 0.1; });
    // le cou s'allonge vers la proie, le bec claque, la carapace gonfle à la déglutition
    hd.position.z = 1.7 + a.lunge * 1.1 + (flag ? 0.15 : 0); hd.rotation.x = -(flag ? 0.12 : 0) - a.open * 0.1;
    hd.rotation.y = Math.sin(t * 0.5) * 0.15 * (1 - a.open); jaw.rotation.x = a.open * 0.8; body.scale.setScalar(1 + 0.12 * a.gulp);
  } };
}

/**
 * PNJ Raie : disque plat aux ailes ondulantes et longue queue.
 * @returns {Creature}
 */
export function makeRaie() {
  const g = new THREE.Group(), sk = skin(0xa68a62, 'spot', 3.4, 0.7, 0.04), bel = std(0xe8dcc0);
  const body = new THREE.Group(); g.add(body);
  body.add(mesh(G.sph, sk, 3.0, 0.36, 3.3, 0, 0, 0)); body.add(mesh(G.sph, bel, 2.6, 0.2, 2.9, 0, -0.14, 0));
  const nose = mesh(G.cone, sk, 0.9, 1.1, 0.3, 0, 0, 1.9); nose.rotation.x = Math.PI / 2; body.add(nose);
  const w = [];
  [-1, 1].forEach((s) => {
    const a = new THREE.Group(); a.position.set(s * 0.8, 0, -0.1); body.add(a); a.add(mesh(G.sph, sk, 2.8, 0.1, 3.0, s * 1.1, 0, 0));
    const b = new THREE.Group(); b.position.set(s * 1.6, 0, 0); a.add(b); b.add(mesh(G.sph, sk, 2.0, 0.08, 2.2, s * 0.8, 0, -0.3)); w.push([a, b, s]);
    eye(body, s * 0.4, 0.22, 0.9, 0.1);
  });
  const tl = mesh(G.cone, sk, 0.12, 4.2, 0.12, 0, 0, -3.4); tl.rotation.x = -Math.PI / 2; body.add(tl);
  const barb = mesh(G.cone, barbM, 0.06, 0.6, 0.06, 0, 0.1, -2.6); barb.rotation.x = -Math.PI / 2 + 0.2; body.add(barb);
  // gueule sur la face ventrale, sous le museau : la proie y est happée
  const mouthM = mesh(G.sph, mDark, 0.7, 0.1, 0.35, 0, -0.22, 1.3); body.add(mouthM);
  const mouth = new THREE.Object3D(); mouth.position.set(0, -0.3, 1.3); body.add(mouth);
  return { g, mouth, update(t, mv, flag, atk) {
    const a = atk || NO_ATTACK, close = Math.max(a.open, a.gulp * 0.7), up = flag ? 0.2 : 0;
    // en attaque les ailes se referment vers le bas sur la proie, au lieu de battre
    w.forEach(([wa, wb, s]) => { wa.rotation.z = s * (Math.sin(t * 2.2) * 0.22 * (1 - close) + up - close * 0.75); wb.rotation.z = s * (Math.sin(t * 2.2 - 0.9) * 0.28 * (1 - close) - close * 0.9); });
    tl.rotation.y = Math.sin(t * 1.3) * 0.2; body.position.z = a.lunge * 1.2; body.rotation.x = a.open * 0.08 + a.lunge * 0.04;
    mouthM.scale.set(0.7, 0.1 + a.open * 0.35, 0.35 + a.open * 0.3);
  } };
}

/**
 * PNJ Hippocampe : corps et queue en segments dressés, nageoire dorsale qui vibre.
 * @returns {Creature}
 */
export function makeHippocampe() {
  const g = new THREE.Group(), sk = skin(0xf0b43c, 'scale', 4.5, 0.65, 0.03), bel = skin(0xf6d27a, 'scale', 5, 0.55, 0.02), fin = std(0xffd98a, { transparent: true, opacity: 0.85 });
  const body = new THREE.Group(); g.add(body);
  body.add(mesh(G.sph, sk, 0.5, 0.5, 0.55, 0, 1.75, 0.12)); const sn = mesh(G.cone, sk, 0.16, 0.75, 0.16, 0, 1.68, 0.6); sn.rotation.x = Math.PI / 2; body.add(sn);
  eye(body, 0.2, 1.88, 0.3, 0.07); eye(body, -0.2, 1.88, 0.3, 0.07);
  for (let i = 0; i < 3; i++) { const c = mesh(G.cone, sk, 0.06, 0.28, 0.06, 0, 2.05 - i * 0.04, -0.05 - i * 0.12); c.rotation.x = -0.3; body.add(c); }
  body.add(mesh(G.sph, sk, 0.65, 1.15, 0.6, 0, 1.0, -0.02)); body.add(mesh(G.sph, bel, 0.45, 0.9, 0.35, 0, 1.0, 0.2));
  const df = mesh(G.sph, fin, 0.04, 0.55, 0.45, 0, 1.1, -0.4); body.add(df);
  // bout du museau : la proie y est aspirée
  const mouth = new THREE.Object3D(); mouth.position.set(0, 1.68, 1.0); body.add(mouth);
  const root = new THREE.Group(); root.position.set(0, 0.5, -0.02); body.add(root);
  let parent = root; const segs = [];
  for (let i = 0; i < 9; i++) { const sg = new THREE.Group(); sg.position.y = i ? -0.38 : 0; sg.rotation.x = -0.36; parent.add(sg); const w = 0.5 - i * 0.04; sg.add(mesh(G.sph, sk, w, 0.5, w, 0, -0.19, 0)); segs.push(sg); parent = sg; }
  g.scale.setScalar(1.3);
  return { g, mouth, update(t, mv, flag, atk) {
    const a = atk || NO_ATTACK;
    segs.forEach((sg, i) => { sg.rotation.x = -0.36 + Math.sin(t * 2 - i * 0.5) * 0.05 - (i < 2 ? a.lunge * 0.12 : 0); }); df.rotation.y = Math.sin(t * 14) * (0.3 + 0.4 * (flag ? 1 : 0)); g.rotation.z = Math.sin(t * 1.2) * 0.04;
    // aspiration : le museau s'évase et s'allonge, la tête plonge vers la proie, le corps gonfle à la déglutition
    sn.scale.set(0.16 * (1 + a.open * 2.2), 0.75 * (1 + a.open * 0.5), 0.16 * (1 + a.open * 2.2)); body.position.z = a.lunge * 0.55; body.scale.setScalar(1 + 0.18 * a.gulp);
  } };
}

/**
 * Garde Baleine : très grand modèle (environ 34 m) qui reste toujours au niveau 4 (sphère de détection) et projette une grande ombre au sol.
 * @returns {Creature}
 */
export function makeBaleine() {
  const g = new THREE.Group(), top = skin(0x33485c, 'scale', 2.6, 0.6, 0.02), belly = skin(0xc4d3dc, 'scale', 2.8, 0.5, 0.02), bone = std(0xe9e2cf, { roughness: 0.5 });
  const main = new THREE.Group(); g.add(main);
  main.add(mesh(G.sph, top, 6.6, 6.2, 17, 0, 0, 0));
  main.add(mesh(G.sph, belly, 5.7, 3.2, 15, 0, -1.8, 0.4));
  main.add(mesh(G.sph, top, 5.8, 5.2, 8.4, 0, -0.2, 7.2));
  const jaw = new THREE.Group(); jaw.position.set(0, -2.1, 6.6); main.add(jaw);
  jaw.add(mesh(G.sph, belly, 5.2, 1.7, 9.2, 0, -0.2, 0.9));
  // fanons : le long du bord de la mâchoire, sur sa surface (et pas au delà de son extrémité)
  const wJaw = [0, -0.2, 0.9, 2.6, 0.85, 4.6];
  for (let i = 0; i < 12; i++) {
    const z = -2.6 + i * 0.62, u = (z - wJaw[2]) / wJaw[5], x = 2.6 * 0.8 * Math.sqrt(Math.max(0, 1 - u * u));
    [-1, 1].forEach((s) => fang(jaw, bone, s * x, (ellY(wJaw, s * x, z) ?? 0) - 0.08, z, 1.3 - Math.abs(u) * 0.4, 0.42, { lean: 0.06, roll: -s * 0.1 }));
  }
  [-1, 1].forEach((s) => eye(main, s * 3.1, 0.15, 9.4, 0.38));
  [[0, 3.1, 8.6, 0.9], [-1.2, 3.0, 7.0, 0.6], [1.3, 3.1, 7.4, 0.6]].forEach(([x, y, z, r]) => main.add(mesh(G.sph, top, r * 2, r * 1.4, r * 2, x, y, z)));
  const fins = [];
  [-1, 1].forEach((s) => {
    const f = new THREE.Group(); f.position.set(s * 3.1, -2.2, 4.2); main.add(f);
    f.add(mesh(G.sph, top, 5.2, 0.5, 2.2, s * 2.4, 0, -0.6)); fins.push([f, s]);
  });
  const dorsal = mesh(G.cone, top, 0.9, 2.2, 2.4, 0, 3.4, -5.5); dorsal.rotation.x = -0.5; main.add(dorsal);
  const tail = new THREE.Group(); tail.position.set(0, 0, -7.4); main.add(tail);
  tail.add(mesh(G.sph, top, 3.8, 3.4, 8.6, 0, 0, -3.6));
  const flukes = new THREE.Group(); flukes.position.set(0, 0.2, -8.6); tail.add(flukes);
  [-1, 1].forEach((s) => { const f = mesh(G.sph, top, 5.4, 0.45, 3.0, s * 2.5, 0, -0.5); f.rotation.y = s * 0.35; flukes.add(f); });
  g.scale.setScalar(1);
  const mouth = new THREE.Object3D(); mouth.position.set(0, -0.8, 9.8); main.add(mouth);
  return { g, mouth, update(t, mv, flag, atk) {
    const a = atk || NO_ATTACK;
    main.position.z = a.lunge * 5.5; main.rotation.x = Math.sin(t * 0.5) * 0.02 - a.open * 0.06 + a.gulp * 0.03; tail.rotation.x = Math.sin(t * (0.9 + 0.5 * mv)) * 0.16; flukes.rotation.x = Math.sin(t * (0.9 + 0.5 * mv) - 0.8) * 0.2;
    fins.forEach(([f, s]) => { f.rotation.z = s * (0.15 + Math.sin(t * 0.8) * 0.18); });
    jaw.rotation.x = 0.04 + Math.sin(t * 0.6) * 0.03 * (1 - a.open) + a.open * 0.62;
  } };
}

/**
 * Une créature construite : son groupe 3D et sa fonction d'animation.
 * @typedef {object} Creature
 * @property {THREE.Group} g groupe à ajouter à la scène
 * @property {(t: number, mv?: number, flag?: boolean, atk?: import('./attack.js').AttackPose|null) => void} update anime la créature à l'instant t, allure mv de 0 à 1, drapeau d'état de l'espèce, pose d'attaque (gardes mangeurs)
 * @property {THREE.Object3D} [mouth] repère de la gueule, dans le repère de la créature ; le point où la proie disparaît lors d'une attaque
 * @property {{ mats: THREE.Material[], lods: any[] }} [own] ressources enregistrées par buildCreature
 * @property {THREE.Object3D} [orb] leurre lumineux de la baudroie
 * @property {THREE.Material} [skin] peau de la seiche, dont le camouflage change le rendu
 * @property {THREE.Color} [camoOff] couleur de la seiche hors camouflage (suit la couleur personnalisée)
 * @property {boolean} [ambient] vrai pour une raie d'ambiance : instance décorative du modèle de la raie, jamais ennemie
 * @property {number} [minExtra] niveau d'extras de qualité minimal pour apparaître (faune d'ambiance)
 * @property {THREE.Mesh} [shadow] ombre au sol associée (grandes créatures d'ambiance)
 * @property {number} [bx] position de base en x (petites méduses d'ambiance)
 * @property {number} [by] position de base en y
 * @property {number} [bz] position de base en z
 * @property {number} [ph] phase d'animation propre à la créature
 * @property {THREE.Object3D} [hl] halo de la baudroie
 */

/**
 * Remplace la géométrie de toutes les créatures enregistrées par le niveau de détail demandé.
 * @param {number} l niveau de détail : 0 bas, 1 moyen, 2 élevé
 */
export function applyCreatureLod(l) { lodMeshes.forEach(([o, nm]) => { o.geometry = geo(nm, l); }); }

/**
 * Construit une créature en enregistrant ce qu'elle ajoute aux listes partagées (matériaux, maillages à niveaux
 * de détail), pour pouvoir tout retirer proprement ensuite avec dropCreature.
 * @template {any[]} A
 * @param {(...a: A) => any} fn fabrique make*() à appeler
 * @param {A} a arguments de la fabrique
 * @returns {any} la créature `{ g, update, own, ... }`
 */
export function buildCreature(fn, ...a) {
  const ts = track.on; track.on = true;
  const m0 = smoothMats.length, l0 = lodMeshes.length, c = fn(...a);
  track.on = ts; c.own = { mats: smoothMats.slice(m0), lods: lodMeshes.slice(l0) }; return c;
}

/**
 * Libère les matériaux et désinscrit les maillages d'une créature créée avec buildCreature.
 * @param {any} c créature à libérer (sans effet si elle n'a pas été construite par buildCreature)
 */
export function dropCreature(c) {
  if (!c || !c.own) return;
  c.own.lods.forEach((x) => { const i = lodMeshes.indexOf(x); if (i >= 0) lodMeshes.splice(i, 1); });
  c.own.mats.forEach((m) => { const i = smoothMats.indexOf(m); if (i >= 0) smoothMats.splice(i, 1); m.dispose(); });
  c.own = null;
}

const HSL_REF = { h: 0, s: 0, l: 0 }, HSL_TGT = { h: 0, s: 0, l: 0 }, HSL_SRC = { h: 0, s: 0, l: 0 };
/**
 * Applique à une créature sa couleur et sa taille personnalisées (atelier des personnages). Sans réglage, elle retrouve ses valeurs d'origine.
 * La couleur choisie remplace la couleur de base du corps ; les autres matériaux suivent par le même décalage de teinte, de saturation et de clarté, sauf les presque blancs et presque noirs (dents, ventres clairs, yeux).
 * Peut être rappelée à volonté : chaque matériau garde sa couleur d'origine (userData.c0) et le calcul repart toujours de là.
 * @param {any} c créature `{ g, ... }` (fabrique de creatures.js)
 * @param {string} base couleur d'origine du corps, hexadécimale (SPECIES[clé].base)
 * @param {{color?: string|null, size?: number|null}|null} [o] couleur '#rrggbb' et facteur de taille, ou rien pour revenir à l'origine
 * @param {boolean} [empire] applique la teinte commune de l'Empire, après la personnalisation d'espèce
 */
export function styleCreature(c, base, o, empire = false) {
  if (!c || !c.g) return;
  const ud = c.g.userData; if (ud.s0 == null) ud.s0 = c.g.scale.x;
  c.g.scale.setScalar(ud.s0 * (o && o.size ? o.size : 1));
  const tgt = o && o.color ? new THREE.Color(o.color) : null;
  let dh = 0, ds = 1, dl = 0;
  if (tgt) { const r = new THREE.Color(base).getHSL(HSL_REF, THREE.SRGBColorSpace), t = tgt.getHSL(HSL_TGT, THREE.SRGBColorSpace); dh = t.h - r.h; ds = t.s / Math.max(r.s, 0.05); dl = t.l - r.l; }
  /** Recalcule une couleur à partir de sa couleur d'origine src. */
  const shift = (dst, src) => {
    if (!tgt) { dst.copy(src); return; }
    const h = src.getHSL(HSL_SRC, THREE.SRGBColorSpace);
    if (h.l > 0.9 || h.l < 0.08) { dst.copy(src); return; }
    dst.setHSL((h.h + dh + 1) % 1, Math.min(1, Math.max(0, h.s * ds)), Math.min(0.96, Math.max(0.04, h.l + dl)), THREE.SRGBColorSpace);
  };
  const seen = new Set();
  c.g.traverse((x) => {
    const m = /** @type {any} */ (/** @type {THREE.Mesh} */ (x).material);
    if (!m || Array.isArray(m) || seen.has(m) || m.userData.noTint) return; seen.add(m);
    if (!(m.isMeshStandardMaterial || (m.isMeshBasicMaterial && m.userData.tint)) || m.blending === THREE.AdditiveBlending) return;
    if (!m.userData.c0) { m.userData.c0 = m.color.clone(); if (m.emissive) m.userData.e0 = m.emissive.clone(); }
    shift(m.color, m.userData.c0);
    if (empire) applyEmpireTint(m);
    if (m.userData.e0) shift(m.emissive, m.userData.e0);
  });
  if (c.camoOff && c.skin) c.camoOff.copy(c.skin.color);
}

/**
 * Fabrique de chaque espèce, par clé du catalogue species.js.
 * @type {Record<string, (...a: any[]) => any>}
 */
export const MAKERS = {
  murene: makeMurene, crabe: makeCrabe, calamar: makeCalamar, seiche: makeSeiche,
  baudroie: makeBaudroie, requin: makeRequin, homard: makeHomard, globe: makeGlobe, baleine: makeBaleine,
  meduse: makeMeduse, tortue: makeTortue, raie: makeRaie, hippo: makeHippocampe, lampion: makeLampion,
};
