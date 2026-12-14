/**
 * @file Règles de jeu pures : niveaux d'altitude, détection par cône ou sphère, vitesse, temps.
 *
 * Rôle : une seule définition des règles qui décident si un garde voit un héros (cône pour les niveaux 0 et 1, sphère pour 2 à 4), de la jauge de détection progressive, des bruits et de l'enquête des gardes, de la capture, de la blessure et du secours des héros (v2),
 * de la hauteur d'un niveau, de la redescente automatique, de la vitesse de marche et de l'échelle de temps (pause, 1x, 2x, atelier).
 * Utilisé par : main.js (jeu), debug.js (scénarios de test), ui.js (difficultés), tests/rules.test.js.
 * Comment : module pur, sans rendu ni DOM, donc testable sans navigateur (npm test). Les angles sont en radians, les longueurs en mètres.
 * Manipule : des nombres et des objets simples `{x, y, z}` ; aucun état global.
 */

/** Hauteur d'un niveau d'altitude : 6 m, pour que le niveau 4 (24 m) reste sous les murs de 28 m. */
export const LV_H = 6;
/** Portée au sol conservée des sphères de vision aux niveaux 2 à 4 (ancienne géométrie à 8 m). */
export const SPHERE_REACH = { 2: 12, 3: Math.sqrt(208), 4: Math.sqrt(272) };
export const MAX_LEVEL = 4; // niveaux 0 à 4
export const HOVER_T = 8; // secondes avant la redescente automatique
/** Durée passée à chaque palier avant de redescendre d'un niveau (VER10) : la redescente automatique se fait niveau par niveau, tous les héros compris. */
export const DESCENT_STEP_T = HOVER_T;
/** Durée historique d'un niveau de descente automatique : 8 m à 3 m/s, soit 2,7 s. */
export const DESCENT_LEVEL_T = 2.7;
/** Vitesse automatique calculée pour conserver 2,7 s par niveau, désormais haut de 6 m. */
export const DESCENT_SPEED = LV_H / DESCENT_LEVEL_T;
export const SKY_Y = 60; // altitude de la baleine, en mètres : au dessus du sommet des falaises (46 m), hors de l'échelle des niveaux
export const FOW_R = 36; // rayon de vision d'un héros dans le brouillard de vision, en mètres
export const FOW_DARK = 0.14; // clarté de ce que les héros ne voient pas, de 0 (noir) à 1 (visible)
export const RUN = 1.8; // facteur de vitesse de la course
export const SPEEDS = [0, 1, 2, 3]; // 0 = pause

export const DIFFICULTY = {
  facile: { label: 'Facile', vision: 0.8, note: 'Champs de vision réduits de 20 %' },
  normal: { label: 'Normal', vision: 1, note: 'Champs de vision standard' },
  difficile: { label: 'Difficile', vision: 1.25, note: 'Champs de vision agrandis de 25 %' },
};

import { TAU, clamp } from './math.js';

/**
 * Réglage « Cônes de vision » des options (DET15) : facteurs appliqués à la portée et à l'ouverture de tous les cônes.
 * Valeurs de départ jamais jouées, à régler ici.
 * @type {Record<string, {label: string, range: number, fov: number}>}
 */
export const CONE_SCALE = {
  standard: { label: 'Standard', range: 1, fov: 1 },
  etendu: { label: 'Étendu', range: 1.25, fov: 1.2 },
  large: { label: 'Large', range: 1.5, fov: 1.35 },
};
/** Réglage par défaut des cônes de vision. */
export const DEFAULT_CONE = 'etendu';
/** Ouverture maximale d'un cône, en radians : au delà il deviendrait un demi disque. */
export const FOV_MAX = 2.6;

/**
 * Palettes des cônes de vision (DET16), par état : calme, soupçon, alerte. Couleurs [r, g, b] de 0 à 1 ; `alpha` multiplie la transparence propre à chaque sommet.
 * « Classique » est l'ancienne palette (orange, jaune, rouge) ; « Contrastée » sépare nettement chaque état du sable et des autres états.
 * @type {Record<string, {label: string, calme: number[], soupcon: number[], alerte: number[], alpha: number}>}
 */
export const CONE_PALETTES = {
  contraste: { label: 'Contrastée', calme: [0, 0, 0.75], soupcon: [0, 0.625, 1], alerte: [1, 0, 0.375], alpha: 2.1 },
  classique: { label: 'Classique', calme: [1, 0.62, 0.08], soupcon: [1, 0.88, 0.12], alerte: [1, 0.1, 0.08], alpha: 1 },
};
/** Palette par défaut des cônes de vision. */
export const DEFAULT_PALETTE = 'contraste';
/** Transparence maximale d'un sommet de cône, toutes palettes : au delà le sol ne se lit plus sous le cône. */
export const FAN_ALPHA_MAX = 0.85;
/** Largeur du liseré qui borde chaque cône, en mètres. */
export const FAN_EDGE_W = 0.15;
/**
 * Couleur moyenne du sol rendu, mesurée sur une image de chaque carte à la qualité 3 (sRGB de 0 à 255) : sable du Grand récif, roche de la grotte, vase du bagne.
 * @type {Record<string, number[]>}
 */
export const GROUND_COLORS = { sable: [150, 162, 133], roche: [77, 96, 76], vase: [66, 101, 102] };
/** Seuils d'écart de couleur perçu (CIE ΔE 2000) : sur le sable, et sur la roche et la vase. */
export const CONTRAST_MIN = { sable: 30, roche: 20, vase: 20 };

/**
 * Transparence propre à chaque sommet d'un cône de vision : pointe, puis `rows` rangées de `cols + 1` sommets.
 * @param {number} cols nombre de divisions de l'arc
 * @param {number} rows nombre de rangées de la pointe au bord
 * @returns {Float32Array} un coefficient par sommet (0 à 0,7)
 */
export function fanAlphas(cols, rows) {
  const a = new Float32Array(1 + rows * (cols + 1)); a[0] = 0.62;
  for (let r = 0; r < rows; r++) for (let k = 0; k <= cols; k++) { const u = (k / cols) * 2 - 1; a[1 + r * (cols + 1) + k] = 0.55 * (1 - Math.pow(Math.abs(u), 5)) * Math.pow(1 - r / rows, 0.7) + 0.08; }
  return a;
}

/**
 * Passe une couleur sRGB (0 à 255) en CIE Lab (D65).
 * @param {number[]} rgb rouge, vert, bleu de 0 à 255
 * @returns {number[]} [L, a, b]
 */
export function toLab(rgb) {
  const lin = rgb.map((v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); });
  const X = (0.4124564 * lin[0] + 0.3575761 * lin[1] + 0.1804375 * lin[2]) / 0.95047, Y = 0.2126729 * lin[0] + 0.7151522 * lin[1] + 0.072175 * lin[2], Z = (0.0193339 * lin[0] + 0.119192 * lin[1] + 0.9503041 * lin[2]) / 1.08883;
  const f = (t) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
  return [116 * f(Y) - 16, 500 * (f(X) - f(Y)), 200 * (f(Y) - f(Z))];
}
/**
 * Écart de couleur perçu CIE ΔE 2000 entre deux couleurs Lab.
 * @param {number[]} l1 première couleur [L, a, b]
 * @param {number[]} l2 seconde couleur [L, a, b]
 * @returns {number}
 */
export function deltaE2000(l1, l2) {
  const rad = Math.PI / 180, deg = 180 / Math.PI;
  const C1 = Math.hypot(l1[1], l1[2]), C2 = Math.hypot(l2[1], l2[2]), Cm = (C1 + C2) / 2, G = 0.5 * (1 - Math.sqrt(Math.pow(Cm, 7) / (Math.pow(Cm, 7) + Math.pow(25, 7))));
  const a1 = (1 + G) * l1[1], a2 = (1 + G) * l2[1], c1 = Math.hypot(a1, l1[2]), c2 = Math.hypot(a2, l2[2]);
  const hp = (b, a) => { const h = Math.atan2(b, a) * deg; return h < 0 ? h + 360 : h; };
  const h1 = c1 === 0 ? 0 : hp(l1[2], a1), h2 = c2 === 0 ? 0 : hp(l2[2], a2);
  const dL = l2[0] - l1[0], dC = c2 - c1;
  let dh = 0; if (c1 * c2 !== 0) { dh = h2 - h1; if (dh > 180) dh -= 360; else if (dh < -180) dh += 360; }
  const dH = 2 * Math.sqrt(c1 * c2) * Math.sin(dh * rad / 2);
  const Lm = (l1[0] + l2[0]) / 2, Cb = (c1 + c2) / 2;
  let hm = h1 + h2; if (c1 * c2 === 0) hm = h1 + h2; else if (Math.abs(h1 - h2) <= 180) hm /= 2; else hm = (h1 + h2 + (h1 + h2 < 360 ? 360 : -360)) / 2;
  const T = 1 - 0.17 * Math.cos((hm - 30) * rad) + 0.24 * Math.cos(2 * hm * rad) + 0.32 * Math.cos((3 * hm + 6) * rad) - 0.2 * Math.cos((4 * hm - 63) * rad);
  const dTheta = 30 * Math.exp(-Math.pow((hm - 275) / 25, 2)), Rc = 2 * Math.sqrt(Math.pow(Cb, 7) / (Math.pow(Cb, 7) + Math.pow(25, 7)));
  const Sl = 1 + 0.015 * Math.pow(Lm - 50, 2) / Math.sqrt(20 + Math.pow(Lm - 50, 2)), Sc = 1 + 0.045 * Cb, Sh = 1 + 0.015 * Cb * T, Rt = -Math.sin(2 * dTheta * rad) * Rc;
  return Math.sqrt(Math.pow(dL / Sl, 2) + Math.pow(dC / Sc, 2) + Math.pow(dH / Sh, 2) + Rt * (dC / Sc) * (dH / Sh));
}
/**
 * Écart de couleur perçu entre un sol et un cône translucide posé dessus, après mélange avec sa transparence.
 * @param {number[]} rgbCone couleur du cône, de 0 à 1
 * @param {number} alpha transparence moyenne du cône, de 0 à 1
 * @param {number[]} rgbSol couleur du sol, de 0 à 255
 * @returns {number} ΔE 2000 entre le sol seul et le sol sous le cône
 */
export function contrastScore(rgbCone, alpha, rgbSol) {
  const a = clamp(alpha, 0, 1), mix = rgbSol.map((s, i) => s * (1 - a) + rgbCone[i] * 255 * a);
  return deltaE2000(toLab(rgbSol), toLab(mix));
}
/**
 * Écart de couleur perçu entre deux cônes de couleurs différentes posés sur le même sol.
 * @param {number[]} c1 couleur du premier cône, de 0 à 1
 * @param {number[]} c2 couleur du second cône, de 0 à 1
 * @param {number} alpha transparence moyenne commune
 * @param {number[]} rgbSol couleur du sol, de 0 à 255
 * @returns {number}
 */
export function coneSeparation(c1, c2, alpha, rgbSol) {
  const a = clamp(alpha, 0, 1), mix = (c) => rgbSol.map((s, i) => s * (1 - a) + c[i] * 255 * a);
  return deltaE2000(toLab(mix(c1)), toLab(mix(c2)));
}
/**
 * Transparence moyenne d'un cône de vision de la palette, pondérée par la surface (les rangées lointaines pèsent plus).
 * @param {string} palette clé de CONE_PALETTES
 * @returns {number} de 0 à 1
 */
export function paletteAlpha(palette) {
  const p = CONE_PALETTES[palette] || CONE_PALETTES[DEFAULT_PALETTE], N = 24, M = 8, a = fanAlphas(N, M); let s = 0, w = 0;
  for (let r = 0; r < M; r++) for (let k = 0; k <= N; k++) { const wt = r + 0.5; s += Math.min(FAN_ALPHA_MAX, a[1 + r * (N + 1) + k] * p.alpha) * wt; w += wt; }
  return clamp(s / w, 0, 1);
}

/**
 * Forme d'un cône de vision : portée et ouverture, lues par le dessin, la détection, l'éditeur et les PNJ.
 * @param {{range: number, fov: number}} def portée et ouverture de l'espèce (ENEMY_DEF)
 * @param {number} difficulty multiplicateur de portée de la difficulté (et des effets en cours)
 * @param {string} coneSetting clé de CONE_SCALE ; une clé inconnue vaut le réglage par défaut
 * @param {number} [charVision] multiplicateur de portée de l'atelier des personnages
 * @returns {{range: number, fov: number}}
 */
export function coneShape(def, difficulty, coneSetting, charVision = 1) {
  const s = CONE_SCALE[coneSetting] || CONE_SCALE[DEFAULT_CONE];
  return { range: def.range * difficulty * charVision * s.range, fov: Math.min(FOV_MAX, def.fov * s.fov) };
}
/**
 * Différence d'angle la plus courte entre deux caps, ramenée dans [-π, π].
 * @param {number} a angle en radians
 * @param {number} b angle en radians
 * @returns {number} a moins b, enroulé
 */
export const angDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU; return d; };

/**
 * Niveau d'altitude (0 à 4) correspondant à une hauteur au dessus du fond.
 * @param {number} alt hauteur au dessus du fond marin
 * @returns {number} niveau entier de 0 à 4
 */
export const levelOfAlt = (alt) => clamp(Math.round(alt / LV_H), 0, MAX_LEVEL);

/**
 * Rayon d'une sphère de garde : conserve la portée historique au sol des niveaux 2 à 4
 * tout en garantissant qu'elle touche le fond et englobe le rayon propre à l'espèce.
 * @param {number} typeRadius rayon de base de l'espèce
 * @param {number} level niveau d'altitude du garde
 * @param {number} [vision] multiplicateur de difficulté
 * @returns {number} rayon
 */
export const sphereRadius = (typeRadius, level, vision = 1) => {
  const reach = SPHERE_REACH[level] || 0;
  const altitude = level * LV_H;
  return Math.max(typeRadius, Math.hypot(altitude, reach), altitude + 4) * vision;
};

/**
 * Sphère de vision d'un garde d'altitude : celle des niveaux 2 à 4 touche toujours le sol ; celle d'un garde du ciel (la baleine) garde le rayon de son espèce et ne descend pas jusqu'aux héros.
 * @param {number} typeRadius rayon de base de l'espèce
 * @param {number} level niveau d'altitude du garde
 * @param {boolean} sky vrai pour un garde du ciel
 * @param {number} [vision] multiplicateur de difficulté
 * @returns {{rad:number,reach:number}} rayon de la sphère, et rayon du cercle où elle touche le sol (0 pour un garde du ciel)
 */
export function guardSphere(typeRadius, level, sky, vision = 1) {
  const rad = sky ? typeRadius * vision : sphereRadius(typeRadius, level, vision);
  return { rad, reach: sky ? groundReach(rad, SKY_Y / LV_H) : groundReach(rad, level) };
}

/**
 * Altitude du garde dans le monde : celle du ciel pour la baleine, sinon son niveau (ou sa hauteur de vol au niveau 0) au dessus du sol.
 * @param {boolean} sky vrai pour un garde du ciel
 * @param {number} ground hauteur du sol sous le garde
 * @param {number} level niveau d'altitude du garde
 * @param {number} hover hauteur de vol au niveau 0
 * @returns {number} altitude dans le monde, en mètres
 */
export const guardY = (sky, ground, level, hover) => (sky ? SKY_Y : ground + (level ? level * LV_H : hover));

/**
 * Rayon du cercle où une sphère touche le sol sous le garde (0 si elle ne l'atteint pas).
 * @param {number} rad rayon de la sphère
 * @param {number} level niveau d'altitude du garde
 * @returns {number} rayon au sol
 */
export const groundReach = (rad, level) => { const a = level * LV_H; return Math.sqrt(Math.max(0, rad * rad - a * a)); };

/**
 * Un cône de niveau 0 ne voit que le niveau 0, un cône de niveau 1 voit les niveaux 0 et 1.
 * @param {number} enemyLevel niveau du garde
 * @param {number} heroLevel niveau du héros
 * @returns {boolean}
 */
export const coneSeesLevel = (enemyLevel, heroLevel) => heroLevel <= enemyLevel;

/**
 * Un point est-il dans un cône de vision vu de dessus ? Distance inférieure à la portée et écart de cap inférieur à la moitié de l'ouverture.
 * @param {number} ax sommet du cône
 * @param {number} az sommet du cône
 * @param {number} yaw cap du cône en radians
 * @param {number} range portée
 * @param {number} fov ouverture totale en radians
 * @param {number} hx point testé
 * @param {number} hz point testé
 * @returns {boolean}
 */
export function inCone(ax, az, yaw, range, fov, hx, hz) {
  const dx = hx - ax, dz = hz - az;
  return Math.hypot(dx, dz) < range && Math.abs(angDiff(Math.atan2(dx, dz), yaw)) < fov / 2;
}
/**
 * Un point est-il dans une sphère ?
 * @param {number} cx centre
 * @param {number} cy centre
 * @param {number} cz centre
 * @param {number} rad rayon
 * @param {number} hx point testé
 * @param {number} hy point testé
 * @param {number} hz point testé
 * @returns {boolean}
 */
export const inSphere = (cx, cy, cz, rad, hx, hy, hz) => Math.hypot(hx - cx, hy - cy, hz - cz) < rad;

/**
 * Un garde voit-il ce héros ? Cône pour les niveaux 0 et 1 (même niveau ou plus bas), sphère pour les niveaux 2 et plus ; un héros camouflé n'est jamais vu. Même règle pour le jeu et pour les tests.
 * @param {{lv:number,ax?:number,az?:number,yaw?:number,range?:number,fov?:number,cx?:number,cy?:number,cz?:number,rad?:number}} e garde : cône (lv 0 et 1) ou sphère (lv 2 et plus)
 * @param {{camo:boolean,alt:number,x:number,y:number,z:number}} h héros : x et z au sol, y altitude dans le monde
 * @returns {boolean}
 */
export function enemySees(e, h) {
  if (h.camo) return false;
  if (e.lv <= 1) return coneSeesLevel(e.lv, levelOfAlt(h.alt)) && inCone(e.ax, e.az, e.yaw, e.range, e.fov, h.x, h.z);
  return inSphere(e.cx, e.cy, e.cz, e.rad, h.x, h.y, h.z);
}

/**
 * Appui sur la touche de montée : monte d'un niveau sauf au maximum du héros.
 * @param {number} lvl niveau actuel
 * @param {number} lvMax niveau maximal du héros
 * @returns {{lvl:number,atMax:boolean}}
 */
export const climb = (lvl, lvMax) => (lvl >= lvMax ? { lvl, atMax: true } : { lvl: lvl + 1, atMax: false });

/**
 * Minuteur de redescente par paliers (VER10) : quand il tombe à zéro le héros descend d'un seul niveau, puis le minuteur repart de `DESCENT_STEP_T` tant qu'il reste en altitude.
 * Tous les héros redescendent, la Murène comprise.
 * @param {number} lvl niveau actuel
 * @param {number} timer secondes restantes
 * @param {number} dt temps écoulé
 * @returns {{lvl:number,timer:number}}
 */
export function tickDescent(lvl, timer, dt) {
  if (lvl <= 0) return { lvl, timer };
  const t = timer - dt;
  if (t > 0) return { lvl, timer: t };
  const n = lvl - 1;
  return { lvl: n, timer: n > 0 ? DESCENT_STEP_T : 0 };
}

/**
 * Touche de redescente (VER09) : le héros descend d'un niveau, sans aller sous le plancher imposé par un obstacle au dessus duquel il se trouve.
 * @param {number} lvl niveau actuel
 * @param {number} [floor] niveau minimal imposé par un obstacle
 * @returns {{lvl:number,timer:number,changed:boolean}} nouveau niveau, minuteur du palier (0 au sol) et vrai si le niveau a changé
 */
export function diveRule(lvl, floor = 0) {
  const n = Math.max(floor, lvl - 1);
  if (lvl <= 0 || n >= lvl) return { lvl, timer: lvl > 0 ? DESCENT_STEP_T : 0, changed: false };
  return { lvl: n, timer: n > 0 ? DESCENT_STEP_T : 0, changed: true };
}

/**
 * Altitude du héros au pas suivant : la montée et la descente manuelle suivent la cible de près, la redescente automatique est plus lente et régulière.
 * @param {number} alt altitude actuelle, en mètres
 * @param {number} target altitude visée, en mètres
 * @param {number} dt temps écoulé
 * @param {boolean} auto vrai pendant la redescente automatique
 * @returns {number} nouvelle altitude
 */
export function stepAlt(alt, target, dt, auto) {
  if (auto && target < alt) return Math.max(target, alt - DESCENT_SPEED * dt);
  const a = alt + (target - alt) * Math.min(1, dt * 3.2);
  return Math.abs(a - target) < 0.01 ? target : a;
}

/**
 * Clarté d'un point dans le brouillard de vision : 1 près d'un héros vivant, qui retombe jusqu'à FOW_DARK au delà de FOW_R.
 * @param {{x:number,z:number}[]} seers héros vivants (positions au sol)
 * @param {number} x point testé
 * @param {number} z point testé
 * @returns {number} clarté de FOW_DARK à 1
 */
export function fowLight(seers, x, z) {
  let v = 0;
  for (const s of seers) { const d = Math.hypot(x - s.x, z - s.z), t = clamp((d - FOW_R * 0.62) / (FOW_R * 0.38), 0, 1); v = Math.max(v, 1 - t * t * (3 - 2 * t)); }
  return FOW_DARK + (1 - FOW_DARK) * v;
}

/**
 * Un garde est-il visible dans le brouillard de vision ? Oui s'il est assez clair, ou s'il est en alerte.
 * @param {{x:number,z:number}[]} seers héros vivants
 * @param {number} x position du garde
 * @param {number} z position du garde
 * @param {boolean} alerted vrai si le garde est en alerte
 * @returns {boolean}
 */
export const fowVisible = (seers, x, z, alerted) => alerted || fowLight(seers, x, z) > 0.5;

/**
 * Vitesse de déplacement, multipliée par RUN en course.
 * @param {number} base vitesse de marche
 * @param {boolean} run vrai si le héros court
 * @returns {number}
 */
export const walkSpeed = (base, run) => base * (run ? RUN : 1);

/**
 * Échelle de temps de la simulation selon l'état du jeu : menu, edit et atelier vivent à vitesse 1, paused et end sont gelés, play suit la vitesse choisie.
 * @param {string} state état du jeu
 * @param {number} speedIdx index dans SPEEDS
 * @param {boolean} benchOn vrai pendant le test de performance
 * @returns {number}
 */
export function timeScale(state, speedIdx, benchOn) {
  if (benchOn) return 1;
  if (state === 'play') return SPEEDS[speedIdx] ?? 1;
  if (state === 'menu' || state === 'edit' || state === 'atelier') return 1;
  return 0;
}

/** Vitesse de la caméra aux flèches, en fraction de la distance de vue par seconde. */
export const PAN_RATE = 0.8;

/**
 * Déplacement de la cible de la caméra quand on tient des flèches : relatif à l'angle de la vue, plus rapide quand on est loin, normalisé en diagonale.
 * @param {{up?:boolean,down?:boolean,left?:boolean,right?:boolean}} keys flèches tenues
 * @param {number} yaw angle de la vue autour de la cible, en radians
 * @param {number} dist distance de la caméra à sa cible
 * @param {number} dt durée écoulée en secondes (temps réel, pas de jeu)
 * @returns {{dx:number,dz:number}} déplacement sur le sol (x et z du monde)
 */
export function panStep(keys, yaw, dist, dt) {
  const f = (keys.up ? 1 : 0) - (keys.down ? 1 : 0), r = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
  if (!f && !r) return { dx: 0, dz: 0 };
  const n = Math.hypot(f, r), k = PAN_RATE * dist * dt / n;
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
  return { dx: (fx * f + rx * r) * k, dz: (fz * f + rz * r) * k };
}

/* ------------------------------------------------------------ détection progressive, bruit (v2, lot 1) */

/**
 * Réglages de la détection progressive. Toutes ces valeurs sont des hypothèses de la spécification v2, à régler en jouant.
 * `near` et `far` : temps de remplissage de la jauge d'un garde, de 0,6 s (héros contre le garde) à 2,4 s (limite de la portée) ;
 * `run` et `still` : coefficients sur ce temps (0,5 en courant, donc deux fois plus vite ; 1,5 immobile) ;
 * `decay` : secondes pour vider une jauge pleine ; `hold` : secondes d'alerte gardées après la dernière vue (valeur d'origine du jeu) ;
 * `stillSpeed` : vitesse en dessous de laquelle un héros est dit immobile (m/s) ; `camoRadius` : distance en dessous de laquelle la Seiche immobile reste repérable.
 */
export const DET = { near: 0.6, far: 2.4, run: 0.5, still: 1.5, decay: 3, hold: 1.4, stillSpeed: 0.1, camoRadius: 2 };

/**
 * Allure d'un héros pour la jauge : immobile sous 0,1 m/s, course s'il court, marche sinon.
 * @param {number} speed vitesse mesurée en m/s
 * @param {boolean} running vrai si l'ordre en cours est une course
 * @returns {'still'|'run'|'walk'}
 */
export const heroPace = (speed, running) => (speed < DET.stillSpeed ? 'still' : running ? 'run' : 'walk');

/**
 * Temps de remplissage de la jauge pour un héros vu : varie linéairement avec la distance, puis coefficient d'allure.
 * @param {number} frac distance au garde divisée par la portée (cône) ou le rayon (sphère), ramenée dans [0, 1]
 * @param {'still'|'run'|'walk'} pace allure du héros
 * @returns {number} secondes
 */
export function fillTime(frac, pace) {
  const t = DET.near + (DET.far - DET.near) * clamp(frac, 0, 1);
  return t * (pace === 'run' ? DET.run : pace === 'still' ? DET.still : 1);
}

/**
 * Un pas de la jauge de détection d'un garde. Jauge `g` de 0 (calme) à 1 (alerte) ; `alert` : secondes d'alerte restantes.
 * Un héros vu (T non nul) fait monter la jauge de dt/T ; à 1, le garde passe en alerte et la garde tant qu'un héros est vu, plus DET.hold secondes ;
 * personne vu : la jauge retombe (1 en DET.decay secondes) ; à la fin de l'alerte la jauge repart de 0.
 * @param {{g:number,alert:number}} s état avant le pas
 * @param {number|null} T temps de remplissage du héros le plus rapide vu à cet instant, ou null si personne n'est vu
 * @param {number} dt durée du pas en secondes
 * @returns {{g:number,alert:number,fired:boolean}} nouvel état ; fired est vrai au pas où l'alerte se déclenche
 */
export function gaugeStep(s, T, dt) {
  let { g, alert } = s, fired = false;
  if (alert > 0) {
    if (T != null) alert = DET.hold; else alert -= dt;
    if (alert <= 0) { alert = 0; g = 0; } else g = 1;
    return { g, alert, fired };
  }
  if (T != null) { g = Math.min(1, g + dt / Math.max(T, 1e-3)); if (g >= 1) { g = 1; alert = DET.hold; fired = true; } }
  else g = Math.max(0, g - dt / DET.decay);
  return { g, alert, fired };
}

/**
 * État lisible d'un garde : alerte, suspicion (jauge entamée ou enquête sur un bruit) ou calme.
 * @param {number} g jauge de 0 à 1
 * @param {number} alert secondes d'alerte restantes
 * @param {boolean} [investigating] vrai si le garde enquête sur un bruit
 * @returns {'alerte'|'suspicion'|'calme'}
 */
export const guardState = (g, alert, investigating = false) => (alert > 0 ? 'alerte' : g > 0 || investigating ? 'suspicion' : 'calme');

/**
 * Le camouflage de la Seiche protège-t-il d'un garde donné ? Seulement au delà de DET.camoRadius.
 * @param {boolean} camo vrai si le héros est camouflé (Seiche immobile)
 * @param {number} dist distance du garde au héros en mètres
 * @returns {boolean}
 */
export const camoHides = (camo, dist) => camo && dist > DET.camoRadius;

/** Bruits : rayon d'écoute d'un héros qui court, d'une distraction bruyante, et durée d'attente du garde sur place. Hypothèses de la spécification v2. */
export const NOISE = { run: 12, loud: 25, stay: 4, arrive: 0.6 };

/**
 * Un garde entend-il ce bruit ? Distance au sol dans le rayon ; le test de roche (WALK.clear) est fait par l'appelant, car il dépend de la carte.
 * @param {{x:number,z:number,radius:number}} n bruit
 * @param {number} ex position du garde
 * @param {number} ez position du garde
 * @returns {boolean}
 */
export const hearsNoise = (n, ex, ez) => Math.hypot(ex - n.x, ez - n.z) <= n.radius;

/**
 * Un pas de l'enquête d'un garde : il va au point du bruit, y reste NOISE.stay secondes (ou `inv.stay` pour un renfort qui cherche 8 s), puis l'enquête est finie.
 * @param {{x:number,z:number,phase:'go'|'look',t:number,stay?:number}} inv enquête en cours
 * @param {number} ex position du garde
 * @param {number} ez position du garde
 * @param {number} dt durée du pas en secondes
 * @returns {{phase:'go'|'look'|'done',t:number}} nouvelle phase ; en 'go' le garde doit avancer vers (x, z)
 */
export function investigateStep(inv, ex, ez, dt) {
  if (inv.phase === 'go') return Math.hypot(inv.x - ex, inv.z - ez) < NOISE.arrive ? { phase: 'look', t: 0 } : { phase: 'go', t: 0 };
  const t = inv.t + dt;
  return t >= (inv.stay ?? NOISE.stay) ? { phase: 'done', t } : { phase: 'look', t };
}

/**
 * Indice du point de passage le plus proche d'une position : le garde le rejoint après une enquête pour reprendre sa ronde.
 * @param {number[][]} pts points de passage [x, z]
 * @param {number} x position du garde
 * @param {number} z position du garde
 * @returns {number}
 */
export function nearestPoint(pts, x, z) {
  let b = 0, bd = Infinity;
  pts.forEach((p, i) => { const d = Math.hypot(p[0] - x, p[1] - z); if (d < bd) { bd = d; b = i; } });
  return b;
}

/* ------------------------------------------------------------ capture, blessure, secours (v2, OBJ06) */
/**
 * Règles de capture et de secours, toutes des hypothèses de réglage sauf celles que la spécification chiffre :
 * reach 3 m (garde en alerte), spit 4,2 s (durée de la boucle d'attaque, ATTACK_PERIOD de attack.js), rescueR 1,5 m et rescueT 3 s (secours), defeatT 1,8 s.
 */
export const CAPTURE = { reach: 3, rescueR: 1.5, rescueT: 3, defeatT: 1.8 };
/**
 * Ramène une valeur lue du stockage au mode attaque : dévoration par défaut,
 * capture historique pour true, et désactivation pour false.
 * @param {any} v valeur brute
 * @returns {'off'|'capture'|'mort'|'devore'}
 */
export const attackMode = (v) => (v === 'off' || v === 'capture' || v === 'mort' || v === 'devore'
  ? v : v === false ? 'off' : v === true ? 'capture' : 'devore');
/**
 * Un héros est libre s'il est actif, déverrouillé, vivant et ni capturé ni blessé : lui seul se sélectionne, se commande, est vu, secourt et compte pour ne pas perdre.
 * @param {{active?:boolean,dead?:boolean,locked?:boolean,state?:string,[k:string]:any}} h héros (état absent : libre)
 * @returns {boolean}
 */
export const isFree = (h) => !!h.active && !h.dead && !h.locked && (h.state || 'free') === 'free';
/**
 * Un garde capture-t-il ce héros ? En mode capture, il faut un garde en alerte, un héros libre qu'il voit, à CAPTURE.reach mètres au plus ; en mode mort, tout héros libre vu par un garde en alerte, à toute distance (ancien comportement) ; mode désactivé : jamais.
 * @param {'off'|'capture'|'mort'|'devore'} mode mode attaque
 * @param {boolean} alerted le garde est en alerte
 * @param {boolean} seen le garde voit ce héros
 * @param {{active?:boolean,dead?:boolean,locked?:boolean,state?:string,[k:string]:any}} h héros visé
 * @param {number} distH distance horizontale garde-héros en mètres
 * @returns {boolean}
 */
export function canCapture(mode, alerted, seen, h, distH) {
  if (mode === 'off' || !alerted || !seen || !isFree(h)) return false;
  return mode === 'mort' || distH <= CAPTURE.reach;
}
/**
 * Un pas de la jauge de secours d'un blessé : elle monte tant qu'un secoureur est en place, sinon elle repart de zéro.
 * @param {number} t temps accumulé en secondes
 * @param {boolean} ok un héros libre immobile est à portée, sans ordre de déplacement et hors de vue d'un garde en alerte
 * @param {number} dt durée du pas en secondes
 * @returns {{t:number,done:boolean}} nouveau temps ; done quand le blessé est relevé
 */
export function rescueStep(t, ok, dt) {
  if (!ok) return { t: 0, done: false };
  const n = t + dt; return { t: Math.min(n, CAPTURE.rescueT), done: n >= CAPTURE.rescueT };
}
/**
 * Un secoureur convient-il pour ce blessé ? Libre, à moins de CAPTURE.rescueR mètres en trois dimensions, immobile (pas d'ordre ni de déplacement) et pas vu par un garde en alerte.
 * @param {{x:number,z:number,alt:number}} w blessé
 * @param {{x:number,z:number,alt:number,spd:number,moving:boolean,seenAlert:boolean}} r secoureur possible
 * @returns {boolean}
 */
export const canRescue = (w, r) => !r.moving && !r.seenAlert && r.spd < DET.stillSpeed && Math.hypot(r.x - w.x, r.z - w.z, r.alt - w.alt) < CAPTURE.rescueR;
/**
 * Un pas du chronomètre de défaite : il court tant qu'aucun héros n'est libre (et qu'il y a au moins un héros actif déverrouillé), il se remet à zéro sinon et pendant l'alarme scriptée.
 * @param {number} t temps accumulé en secondes
 * @param {{active?:boolean,dead?:boolean,locked?:boolean,state?:string,[k:string]:any}[]} heroes tous les héros
 * @param {boolean} noLose vrai pendant l'alarme générale scriptée de l'acte III (ne fait jamais perdre)
 * @param {boolean} busy vrai tant qu'une attaque ou une embuscade est en cours
 * @param {number} dt durée du pas en secondes
 * @returns {{t:number,defeat:boolean}}
 */
export function defeatStep(t, heroes, noLose, busy, dt) {
  const team = heroes.filter((h) => h.active && !h.locked);
  if (noLose || busy || !team.length || team.some(isFree)) return { t: 0, defeat: false };
  const n = t + dt; return { t: n, defeat: n > CAPTURE.defeatT };
}
