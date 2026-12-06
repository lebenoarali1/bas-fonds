/**
 * @file Animation d'attaque des gardes : un garde dévore un héros. Chronologie commune et placement de la proie.
 *
 * Rôle : décrire une seule fois, pour toutes les espèces, le déroulé d'une attaque (recul, gueule grande ouverte, élan, claquement,
 * déglutition, retour au calme) et ce que devient la proie (attirée vers la gueule, rétrécie, avalée).
 * Utilisé par : creatures.js (pose de la gueule, de l'élan et des pinces de chaque garde), viewer.js (atelier : proie au choix),
 * main.js (action de debug : le garde le plus proche dévore le héros sélectionné), tests/attack.test.js.
 * Comment : la progression `p` va de 0 à 1 sur ATTACK_PERIOD secondes. attackPose(p) donne l'ouverture de la gueule, l'élan et la déglutition ;
 * preyState(p) donne l'avancement de la proie vers la gueule et sa taille ; placePrey les applique à un modèle 3D.
 * Les fonctions de chronologie sont pures. Seul placePrey utilise three.js, pour des vecteurs et un groupe.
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
  return { open: clamp(wide + chew, 0, 1), lunge: rear + strike, gulp };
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
  if (q < 0.9) return { reach: smooth(0.36, 0.54, q), scale: 1 - smooth(0.5, 0.62, q), struggle: smooth(0.3, 0.45, q) * (1 - smooth(0.5, 0.6, q)) };
  return { reach: 0, scale: smooth(0.9, 1, q), struggle: 0 };
}

/**
 * Distance entre la gueule au repos et la proie à son point de départ, selon la taille du garde.
 * @param {number} size plus grande dimension du garde, en mètres
 * @returns {number} distance en mètres, de 2,5 à 12
 */
export function stageDistance(size) { return clamp(size * 0.35, 2.5, 12); }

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
