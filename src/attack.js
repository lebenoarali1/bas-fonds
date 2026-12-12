/**
 * @file Animation d'attaque des gardes : un garde dévore un héros. Chronologie commune et placement de la proie.
 *
 * Rôle : décrire une seule fois, pour toutes les espèces, le déroulé d'une attaque (recul, gueule grande ouverte, élan, claquement,
 * déglutition, retour au calme) et ce que devient la proie (attirée vers la gueule, rétrécie, avalée).
 * Utilisé par : creatures.js (pose de la gueule, de l'élan et des pinces de chaque garde), viewer.js (atelier : proie au choix),
 * main.js (action de debug : le garde le plus proche dévore le héros sélectionné), tests/attack.test.js.
 * Comment : la progression `p` va de 0 à 1 sur ATTACK_PERIOD secondes. attackPose(p) donne l'ouverture de la gueule, l'élan et la déglutition ;
 * preyState(p) donne l'avancement de la proie vers la gueule et sa taille ; placePrey les applique à un modèle 3D.
 * Dans une vraie attaque (mode attaque du jeu), le garde s'approche pendant APPROACH_T secondes, puis le héros n'est pas avalé : victimState(p) et placeVictim le montrent secoué puis lâché, ventre en l'air (pose morte, DEAD_*).
 * Les fonctions de chronologie sont pures. Seuls placePrey et placeVictim utilisent three.js, pour des vecteurs et un groupe.
 * Manipule : un nombre p de 0 à 1, deux points 3D (départ de la proie et gueule) et le groupe 3D de la proie.
 */
import * as THREE from 'three';
import { smooth, clamp, TAU } from './math.js';

/** Durée d'une attaque complète, en secondes. */
export const ATTACK_PERIOD = 4.2;

/**
 * Pose d'un garde à un instant de l'attaque.
 * @typedef {object} AttackPose
 * @property {number} open ouverture de la gueule de 0 (fermée) à 1 (grande ouverte)
 * @property {number} lunge élan du corps vers l'avant, de -0,18 (recul) à 1 (au plus loin)
 * @property {number} gulp déglutition de 0 à 1 (le corps gonfle et se secoue)
 */

/**
 * Pose de repos, partagée par les créatures quand aucune attaque n'est en cours.
 * @type {Readonly<AttackPose>}
 */
export const NO_ATTACK = Object.freeze({ open: 0, lunge: 0, gulp: 0 });

/**
 * Pose du garde pendant l'attaque.
 * 0 à 0,3 : recul et gueule qui s'ouvre. 0,3 à 0,5 : élan. 0,5 à 0,6 : la gueule claque. 0,6 à 0,9 : déglutition puis retour.
 * @param {number} p progression de l'attaque, de 0 à 1 ; 0 ou moins donne la pose de repos
 * @returns {AttackPose}
 */
export function attackPose(p) {
  if (!(p > 0)) return NO_ATTACK;
  const q = clamp(p, 0, 1);
  const wide = smooth(0.06, 0.34, q) * (1 - smooth(0.5, 0.6, q));
  const chew = smooth(0.6, 0.66, q) * (1 - smooth(0.8, 0.9, q)) * 0.12 * (0.5 + 0.5 * Math.sin((q - 0.6) * TAU * 5));
  const rear = smooth(0.05, 0.26, q) * (1 - smooth(0.26, 0.34, q)) * -0.18;
  const strike = smooth(0.3, 0.5, q) * (1 - smooth(0.62, 0.92, q));
  const gulp = Math.sin(Math.PI * clamp((q - 0.58) / 0.3, 0, 1));
  const spit = smooth(SPIT_FROM - 0.05, SPIT_FROM, q) * (1 - smooth(SPIT_FROM + 0.1, SPIT_FROM + 0.16, q)) * 0.8;
  return { open: clamp(wide + chew + spit, 0, 1), lunge: rear + strike, gulp };
}

/**
 * État de la proie à un instant de l'attaque.
 * @typedef {object} PreyState
 * @property {number} reach avancement du point de départ (0) vers la gueule (1)
 * @property {number} scale taille de 0 (avalée) à 1 (entière)
 * @property {number} struggle agitation de 0 à 1 (elle se débat avant d'être avalée)
 */

/**
 * Ce que devient la proie : attirée, avalée, puis une nouvelle proie reparaît au départ pour la boucle de l'atelier.
 * @param {number} p progression de l'attaque, de 0 à 1
 * @returns {PreyState}
 */
export function preyState(p) {
  const q = clamp(p, 0, 1);
  if (q < SPIT_FROM) return { reach: smooth(0.36, 0.54, q), scale: 1 - smooth(0.5, 0.62, q), struggle: smooth(0.3, 0.45, q) * (1 - smooth(0.5, 0.6, q)) };
  // recrachée avec dégoût : elle ressort de la gueule, tourne sur elle même et retombe au point de départ, groggy
  return { reach: 1 - smooth(SPIT_FROM + 0.02, 0.97, q), scale: smooth(SPIT_FROM, SPIT_FROM + 0.05, q), struggle: 0.7 * (1 - smooth(SPIT_FROM + 0.05, 0.97, q)) };
}

/** Progression de l'attaque à laquelle la proie est recrachée. */
export const SPIT_FROM = 0.78;
/**
 * Intensité du « Beurk » du garde : un pic au moment où il recrache la proie, puis il retombe.
 * @param {number} p progression de l'attaque, de 0 à 1
 * @returns {number} de 0 à 1
 */
export function beurk(p) { const q = clamp(p, 0, 1); return smooth(SPIT_FROM - 0.01, SPIT_FROM + 0.04, q) * (1 - smooth(0.93, 1, q)); }

/**
 * Distance entre la gueule au repos et la proie à son point de départ, selon la taille du garde.
 * @param {number} size plus grande dimension du garde, en mètres
 * @returns {number} distance en mètres, de 2,5 à 12
 */
export function stageDistance(size) { return clamp(size * 0.35, 2.5, 12); }

/**
 * Hauteur à laquelle un garde place son centre pour mordre un héros : c'est le garde qui monte ou descend jusqu'au héros, gueule à sa hauteur, jamais le héros qui est tiré vers le garde.
 * Le garde ne passe pas sous sa hauteur la plus basse permise (le sol plus sa lévitation), le héros n'est alors soulevé que du peu qui reste.
 * @param {number} heroY hauteur du héros attaqué, en mètres
 * @param {number} mouthUp hauteur de la gueule au dessus du centre du garde au repos, en mètres
 * @param {number} floorY hauteur la plus basse permise pour le centre du garde, en mètres
 * @returns {number} hauteur du centre du garde, en mètres
 */
export function biteHeight(heroY, mouthUp, floorY) { return Math.max(heroY - mouthUp, floorY); }

/**
 * Taille d'affichage de la proie, pour qu'un petit garde n'avale pas un héros plus grand que lui :
 * la proie mesure au plus 40 % du garde, et au moins un quart de sa taille normale.
 * @param {number} predatorSize plus grande dimension du garde, en mètres
 * @param {number} preySize plus grande dimension de la proie, en mètres
 * @returns {number} facteur d'échelle de 0,25 à 1
 */
export function preyScale(predatorSize, preySize) { return clamp((predatorSize * 0.4) / Math.max(preySize, 0.01), 0.25, 1); }

/**
 * Place le modèle de la proie : elle glisse du départ vers la gueule, se débat, rétrécit puis disparaît.
 * Le départ et la gueule sont donnés dans le repère du parent de la proie.
 * @param {THREE.Object3D} preyGroup groupe 3D de la proie
 * @param {THREE.Vector3} stage position de la proie au départ
 * @param {THREE.Vector3} mouth position de la gueule à cet instant
 * @param {number} p progression de l'attaque, de 0 à 1
 * @param {number} t temps en secondes, pour l'agitation
 * @param {number} [yaw] cap de la proie au départ, en radians (tournée vers le garde)
 * @param {number} [base] taille normale de la proie
 */
export function placePrey(preyGroup, stage, mouth, p, t, yaw = Math.PI, base = 1) {
  const st = preyState(p);
  preyGroup.position.lerpVectors(stage, mouth, st.reach);
  const k = Math.max(st.scale, 1e-4) * base;
  preyGroup.scale.setScalar(k);
  preyGroup.visible = st.scale > 0.02;
  preyGroup.rotation.set(Math.sin(t * 17) * 0.5 * st.struggle, yaw + Math.sin(t * 13) * 0.6 * st.struggle + st.reach * 2.2, Math.sin(t * 11) * 0.4 * st.struggle);
}

/** Durée de l'approche d'un garde vers le héros qu'il a repéré, avant l'attaque proprement dite, en secondes. */
export const APPROACH_T = 1.1;
/** Hauteur à laquelle un héros mort flotte au dessus de sa position, en mètres. */
export const DEAD_LIFT = 0.9;
/** Roulis d'un héros mort : ventre en l'air. */
export const DEAD_ROLL = Math.PI;
/** Tangage d'un héros mort : la tête retombe un peu. */
export const DEAD_PITCH = 0.18;

/**
 * Ce que devient le héros attaqué : attiré vers la gueule (le garde s'est placé à sa hauteur) et secoué, puis lâché, inerte, et il bascule ventre en l'air (position « morte »).
 * @param {number} p progression de l'attaque, de 0 à 1
 * @returns {{reach:number,struggle:number,limp:number}} avancement vers la gueule (0 à 1), agitation (0 à 1), part de la pose morte (0 à 1)
 */
export function victimState(p) {
  const q = clamp(p, 0, 1);
  return { reach: smooth(0.36, 0.5, q) * (1 - smooth(0.52, 0.72, q)), struggle: smooth(0.3, 0.45, q) * (1 - smooth(0.5, 0.6, q)), limp: smooth(0.5, 0.75, q) };
}

/**
 * Place le modèle du héros attaqué : il glisse du départ vers la gueule, se débat, est lâché puis flotte ventre en l'air. Contrairement à placePrey, il n'est jamais avalé : il reste visible à sa taille normale.
 * À p = 1, sa position est celle du départ relevée de DEAD_LIFT et son orientation est celle de la pose morte.
 * @param {THREE.Object3D} group groupe 3D du héros
 * @param {THREE.Vector3} stage position du héros au départ
 * @param {THREE.Vector3} mouth position de la gueule à cet instant
 * @param {number} p progression de l'attaque, de 0 à 1
 * @param {number} t temps en secondes, pour l'agitation
 * @param {number} yaw cap du héros au départ, en radians
 * @param {number} base taille normale du héros
 */
export function placeVictim(group, stage, mouth, p, t, yaw, base) {
  const v = victimState(p);
  group.position.lerpVectors(stage, mouth, v.reach); group.position.y += v.limp * DEAD_LIFT;
  group.scale.setScalar(base); group.visible = true;
  group.rotation.set(Math.sin(t * 17) * 0.5 * v.struggle + v.limp * DEAD_PITCH, yaw + Math.sin(t * 13) * 0.6 * v.struggle + v.reach * 2.2, Math.sin(t * 11) * 0.4 * v.struggle + v.limp * DEAD_ROLL);
}
