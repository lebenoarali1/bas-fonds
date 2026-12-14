/**
 * @file Éditeur de niveaux : outils à la souris, annuler et rétablir, grille, patrouilles, validation, fichiers.
 *
 * Rôle : permettre de créer ou modifier un niveau (relief, canyon, objets, gardes, sonars, PNJ, zones, déclencheurs, départ des héros,
 * événements, scènes, objets interactifs et départ par héros).
 * Utilisé par : main.js (createEditor, ouverture depuis l'écran de sélection, test du niveau édité).
 * Comment : l'éditeur travaille sur une copie du niveau (ed.L, format de level.js) et redemande à main.js de reconstruire
 * le monde après chaque action validée. Les actions sont des instantanés (annuler et rétablir, 80 au maximum) ;
 * la validation et la lecture des fichiers passent par level.js.
 * Manipule : le niveau en cours d'édition, la scène (aides visuelles, poignées), le DOM de l'éditeur, les touches et la souris.
 */

import * as THREE from 'three';
import { el } from './dom.js';
import { clamp } from './math.js';
import { STEPS } from './steps.js';
import { cleanGrp, EV_MAX, idName, CORAL, CORAL_KINDS, coralRadius, teamOf, parseLevels, sameLevel, HAZARD_MIN, HAZARD_MAX, WALL_HZ_MIN, ROOF, LIMITS, SIZES, SIZE_NAMES, ZONE_KINDS, FAULT_RANGES, CANYON_DEPTH_RANGE, ROOM_RANGES, MOUTH_RANGES, faultGeom, mouthGeom, mouthRoles, makeWalk, caveOn, WALL, obsDist, blocksAt, EVENT_DO, SYSTEM_EVENTS, HERO_IDS, evName, emittedEvents } from './level.js';
import { SPEAKER_IDS, SPEAKERS, DIALOG, lineChars, textRoom } from './dialog.js';
import { PROP_KINDS, PROP_NAMES, PROP_T, PROP_INERT, PROP_LIT, PROP_LIMITS, CASERNE, propStart } from './props.js';
import { PARCHEMIN, cleanScrollTitle, cleanScrollText } from './tutorials.js';
import { ALERT_COST, SPAWN_LIMIT, alertCostOf } from './alertcost.js';
import { fixedLevelOf } from './species.js';

const TAU = Math.PI * 2;
/** Arrondit à deux décimales (centimètre). */
const r2 = (v) => Math.round(v * 100) / 100;
/**
 * Radians vers degrés entiers de 0 à 359.
 * @param {number} r angle en radians
 * @returns {number}
 */
const deg = (r) => Math.round(((r * 180 / Math.PI) % 360 + 360) % 360);
/**
 * Degrés vers radians.
 * @param {number} d angle en degrés
 * @returns {number}
 */
const rad = (d) => d * Math.PI / 180;
/**
 * Copie profonde d'un objet JSON.
 * @param {any} o objet sérialisable
 * @returns {any}
 */
const clone = (o) => JSON.parse(JSON.stringify(o));

export const TOOLS = [
  { id: 'select', name: 'Sélection', key: '1', hint: 'Clic : choisir. Glisser : déplacer. R : tourner. + et - : taille. Suppr : supprimer. Majuscule et glisser un point : déplacer toute la patrouille.' },
  { id: 'relief', name: 'Relief', key: '2', hint: 'Clic ou glisser : monter, creuser ou effacer le relief (type Franchissable ou Infranchissable pour monter). Mode Canyon : ajoute un point au canyon. Mode Faille : perce un couloir dans la falaise, au bord le plus proche. Modes Salle et Passage : dessinent une grotte.' },
  { id: 'object', name: 'Objets', key: '3', hint: 'Clic : poser un obstacle ou une cheminée. Alt : sans aimantation.' },
  { id: 'zone', name: 'Zones de décor', key: '4', hint: 'Clic : poser une zone où le décor (algues, coraux, herbiers, roches) sera plus dense.' },
  { id: 'enemy', name: 'Ennemis et PNJ', key: '5', hint: 'Clic : poser un ennemi au niveau choisi, ou un PNJ (tortue, raie, hippocampe). Cliquer un PNJ en mode Sélection montre sa trajectoire, qu\'on peut déplacer point par point.' },
  { id: 'patrol', name: 'Patrouille', key: '6', hint: 'Choisir un ennemi, puis cliquer pour ajouter ses points de passage dans l\'ordre. Retour arrière : retirer le dernier point.' },
  { id: 'mark', name: 'Départ, objectif', key: '7', hint: 'Clic : placer le départ de l\'équipe ou l\'épave à atteindre.' },
  { id: 'wall', name: 'Falaise intermédiaire', key: '9', hint: 'Falaise intermédiaire (objet « mur ») pour délimiter des passages. Deux clics : début, puis fin de la falaise. Épaisseur et hauteur à droite, au pas de 0,5 m ; le cadre vert montre le volume. Alt : sans aimantation. Échap : annuler. En mode Sélection : glisser un bout pour le déplacer.' },
  { id: 'prop', name: 'Interactifs', key: '0', hint: 'Clic : poser un objet interactif (levier, cage, râtelier, registre, clé, filet, herse, lanterne, treuil, lampe, caserne). Herse : deux clics, début puis fin. Héros autorisés, durée et liaisons se règlent à droite. Alt : sans aimantation. Échap : annuler.' },
  { id: 'hstart', name: 'Départ par héros', key: 'H', code: 'KeyH', hint: 'Clic : placer le départ du héros choisi (un marqueur de sa couleur), enfermé ou libre. Sans départ séparé, les quatre héros partent groupés autour du départ de l\'équipe.' },
  { id: 'spawn', name: 'Point d\'apparition', key: 'P', code: 'KeyP', hint: 'Clic : poser un point où arrivent les renforts quand un garde donne l\'alerte (8 au plus). Un point doit être hors des murs, hors des zones dangereuses et à plus de 14 m du départ ; le cercle montre la distance minimale aux héros. Glisser pour déplacer.' },
  { id: 'trigger', name: 'Déclencheurs', key: '8', hint: 'Clic : poser une zone qui affiche un message, déclenche l\'alarme ou termine la mission.' },
];
const ZONE_NAMES = { kelp: 'Algues', reef: 'Corail', vent: 'Sources chaudes', grass: 'Herbier', rock: 'Roches' };
const ZONE_COL = { kelp: 0x3fbf6a, reef: 0xff7aa8, vent: 0xff8a3a, grass: 0xa6e04a, rock: 0xb0b8c0 };
const TRIG_NAMES = { msg: 'Message', alarm: 'Alarme', win: 'Victoire', hurt: 'Piège (blesse un héros)' };
/** Libellés des actions d'une liaison d'événement. */
const EV_NAMES = { scene: 'Jouer une scène', unlock: 'Déverrouiller un héros', open: 'Ouvrir un objet', cutcost: 'Couper le coût de l\'alerte', spawn: 'Faire apparaître un PNJ', vision: 'Effet de vision' };
/** Noms des héros dans les listes de l'éditeur. */
const HERO_NAMES = { murene: 'Murène', crabe: 'Crabe', calamar: 'Calamar', seiche: 'Seiche' };
const TRIG_COL = { msg: 0x6fc3ff, alarm: 0xff4a3a, win: 0xffd25a, hurt: 0xc77dff };
/** Couleurs des objets interactifs et des héros dans l'éditeur. */
const PROP_COL = { cle: 0xe9c46a, levier: 0xff6a4a, cage: 0x9fb4c4, registre: 0xf2e8c9, ratelier: 0xc08a50, filet: 0xcfd8dc, herse: 0xff9f43, lanterne: 0xffcf5a, treuil: 0xa0a8b0, lampe: 0xfff3b0, caserne: 0x687b82 };
const HERO_COL = { murene: 0x6fcf7a, crabe: 0xf0693a, calamar: 0xe06fb0, seiche: 0xe9c46a };
/** Clés des héros dans l'ordre de la barre des héros. */
const HERO_KEYS = ['murene', 'crabe', 'calamar', 'seiche'];
const ENEMY_NAMES = { baudroie: 'Baudroie', requin: 'Requin', homard: 'Homard', globe: 'Poisson-globe', baleine: 'Baleine', sonar: 'Méduse sonar' };
const ENEMY_COL = { baudroie: 0xffb020, requin: 0xd6e2ec, homard: 0xe0603a, globe: 0xf0e050, baleine: 0x6fa0d0, sonar: 0x66e6ff };
const NPC_NAMES = { tortue: 'Tortue', raie: 'Raie', hippo: 'Hippocampe', lampion: 'Lampion' };
const NPC_COL = { tortue: 0x8fdc6a, raie: 0xd9b987, hippo: 0xffd24a, lampion: 0xffb02e };
/** PNJ qui restent sur un seul point, sans trajectoire. */
const fixedPt = (/** @type {string} */ k) => k === 'hippo' || k === 'lampion';
const NPC_LOOP = { tortue: 14, raie: 18 };
const OBJ_NAMES = { toit: 'Toit', wall: 'Falaise intermédiaire', pillar: 'Pilier de roche', bommie: 'Tête de corail', hazard: 'Corail dangereux', arch: 'Arche', vent: 'Cheminée' };
/**
 * Champ de forme d'un corail neuf : la forme choisie, ou une forme tirée au hasard pour « varié ». La tête ronde d'origine n'écrit rien.
 * @param {string} choice 'varied' ou une clé de CORAL
 * @returns {{k?: string}}
 */
const coralShape = (choice) => { const k = choice === 'varied' || !CORAL[choice] ? CORAL_KINDS[Math.floor(Math.random() * CORAL_KINDS.length)] : choice; return k === 'head' ? {} : { k }; };
const OBJ_DEF = { pillar: () => ({ t: 'pillar', r: 2, h: 7, yaw: r2(Math.random() * 3) }), bommie: (c) => ({ t: 'bommie', s: 2, sy: 1, yaw: r2(Math.random() * TAU), ...coralShape(c) }), hazard: (c) => ({ t: 'bommie', s: 2.4, sy: 1, yaw: r2(Math.random() * TAU), ...coralShape(c), hz: 6 }), arch: () => ({ t: 'arch', s: 1.2, yaw: r2(Math.random() * TAU) }), toit: () => ({ t: 'toit', w: 16, d: 16, y: ROOF.yDef }) };
const LOOP = { baudroie: 12, requin: 22, homard: 8, baleine: 30 };

/**
 * Construit l'éditeur de niveau : panneau d'outils à gauche, propriétés à droite, calques et curseur en 3D dans la scène, annuler et rétablir (80 étapes), validation continue. Le jeu lui fournit ses services dans api : scène, hauteur du sol, reconstruction du niveau, test, enregistrement.
 * @param {any} api services fournis par main.js
 * @returns {{open:Function,pause:Function,resume:Function,active:Function,pointer:Function,key:Function,update:Function,state:any,undo:Function,redo:Function,setTool:Function,commit:Function,loadInto:Function}} commandes de l'éditeur
 */
export function createEditor(api) {
  const app = document.getElementById('app');
  const root = el('div'); root.id = 'ed'; app.appendChild(root);
  const ed = {
    on: false, paused: false, L: null, slotId: null, tool: 'select', sel: null, hist: [], hi: -1, savedStr: '', snap: true, grid: 2, drag: null, hover: null, issues: null, armed: {},
    o: { relief: { mode: 'up', r: 8, h: 1.2, imp: 0 }, object: { kind: 'pillar', coral: 'varied' }, zone: { kind: 'kelp', r: 16, k: 1 }, enemy: { kind: 'baudroie', lv: 0 }, wall: { w: 8, h: 9 }, spawn: {}, prop: { kind: 'levier' }, hstart: { hero: 'seiche', locked: false, lv: 0 }, mark: { which: 'start' }, trigger: { type: 'msg', r: 10, text: 'Message à afficher', ev: '' } },
    layers: { zones: false, relief: false, triggers: true, paths: true, grid: true },
    view: { heroes: true, npcs: true, guards: true, coral: true, hazard: true, pillar: true, arch: true, wall: true, prop: true },
  };
  /**
   * Hauteur du fond marin en un point, d'après le niveau en cours d'édition.
   * @param {number} x position
   * @param {number} z position
   * @returns {number}
   */
  const H = (x, z) => api.getH()(x, z);

  /**
   * Demi côté de la carte en cours d'édition.
   * @returns {number}
   */
  const half = () => ed.L.half;
  /**
   * Aimante une valeur à la grille d'édition, sauf si Alt est tenu ou si l'aimantation est coupée.
   * @param {number} v valeur en mètres
   * @param {{altKey?:boolean}} [e] évènement souris pour lire Alt
   * @returns {number}
   */
  const snapV = (v, e) => (ed.snap && !(e && e.altKey) ? Math.round(v / ed.grid) * ed.grid : r2(v));
  /**
   * Borne une valeur dans la zone jouable, à un mètre du bord.
   * @param {number} v position
   * @returns {number}
   */
  const inb = (v) => clamp(v, -half() + 1, half() - 1);
  /**
   * Borne un point à la zone jouable : le carré de la carte, ou l'intérieur d'une faille (où l'on peut poser messages, cheminées et zones).
   * @param {number} x position
   * @param {number} z position
   * @returns {number[]} point borné
   */
  /**
   * Recalcule le milieu et le cap d'un mur après le déplacement d'un de ses bouts.
   * @param {any} it objet mur (ax, az, bx, bz)
   */
  const fixWall = (it) => { it.x = r2((it.ax + it.bx) / 2); it.z = r2((it.az + it.bz) / 2); it.yaw = r2(Math.atan2(it.bz - it.az, it.bx - it.ax)); };
  const bound = (x, z) => { const W = makeWalk(ed.L); return W.walk(x, z, 1) ? [x, z] : caveOn(ed.L) ? W.clampTo(x, z, 1) : [inb(x), inb(z)]; };
  /**
   * Élément du niveau désigné par une sélection (départ, objectif, objet, garde, sonar, zone, bosse, cheminée, déclencheur, PNJ).
   * @param {any} s sélection { kind, i, wp, zk }
   * @returns {any} élément du niveau, ou null
   */
  function itemOf(s) {
    const L = ed.L; if (!s) return null;
    switch (s.kind) {
      case 'start': return L.start; case 'objective': return L.objective;
      case 'enemy': return L.enemies[s.i]; case 'npc': return L.npcs[s.i]; case 'sonar': return L.sonars[s.i]; case 'object': case 'wallend': return L.objects[s.i]; case 'spawn': return (L.spawns || [])[s.i]; case 'prop': case 'propend': return (L.props || [])[s.i]; case 'hstart': return (L.heroStarts || [])[s.i]; case 'vent': return L.vents[s.i];
      case 'canyon': return L.terrain.canyon[s.i]; case 'fault': return L.terrain.faults[s.i]; case 'room': return L.terrain.cave.rooms[s.i]; case 'passage': return L.terrain.cave.passages[s.i]; case 'mouth': return L.terrain.cave.mouths[s.i]; case 'trigger': return L.triggers[s.i]; case 'zone': return L.zones[s.zk][s.i]; case 'reef': return L.terrain.reefs[s.i]; case 'bump': return L.terrain.bumps[s.i];
      default: return null;
    }
  }
  /**
   * Position au sol de l'élément sélectionné (pour un garde, le point de passage choisi).
   * @param {any} s sélection
   * @returns {{x:number,z:number}} |null
   */
  function getPos(s) {
    const it = itemOf(s); if (!it) return null;
    if (s.kind === 'wallend') return s.wp ? { x: it.bx, z: it.bz } : { x: it.ax, z: it.az };
    if (s.kind === 'propend') return s.wp ? { x: it.x2, z: it.z2 } : { x: it.x, z: it.z };
    if (s.kind === 'start' || s.kind === 'objective' || s.kind === 'object' || s.kind === 'trigger' || s.kind === 'prop' || s.kind === 'hstart' || s.kind === 'spawn') return { x: it.x, z: it.z };
    if (s.kind === 'enemy' || s.kind === 'npc') { const p = it.pts[s.wp || 0] || it.pts[0]; return { x: p[0], z: p[1] }; }
    if (s.kind === 'passage') return { x: (it[0] + it[2]) / 2, z: (it[1] + it[3]) / 2 };
    return { x: it[0], z: it[1] };
  }
  /**
   * Point du bord de la carte le plus proche d'un point, avec la direction vers l'extérieur : c'est là que s'ouvre une bouche de grotte.
   * @param {number} x point visé
   * @param {number} z point visé
   * @param {number} [w] largeur de la bouche, pour la garder entière sur le bord
   * @returns {{x:number,z:number,yaw:number}} point du bord et lacet vers l'extérieur
   */
  function edgePoint(x, z, w = 14) {
    const hf = half(), k = hf - w / 2 - 1;
    return Math.abs(x) >= Math.abs(z) ? { x: x >= 0 ? hf : -hf, z: r2(clamp(z, -k, k)), yaw: r2(x >= 0 ? Math.PI / 2 : -Math.PI / 2) } : { x: r2(clamp(x, -k, k)), z: z >= 0 ? hf : -hf, yaw: z >= 0 ? 0 : r2(Math.PI) };
  }
  /**
   * Déplace l'élément sélectionné, borné à la zone jouable et arrondi.
   * @param {any} s sélection
   * @param {number} x nouvelle position
   * @param {number} z nouvelle position
   */
  function setPos(s, x, z) {
    const it = itemOf(s); if (!it) return;
    if (s.kind === 'fault') { it[0] = r2(clamp(x, -half(), half())); it[1] = r2(clamp(z, -half(), half())); return; }
    if (s.kind === 'room') {
      // les passages attachés au centre de la salle le suivent, pour que la grotte reste reliée
      const nx = r2(clamp(x, -half(), half())), nz = r2(clamp(z, -half(), half())), ox = it[0], oz = it[1];
      ed.L.terrain.cave.passages.forEach((p) => { if (Math.abs(p[0] - ox) < 0.02 && Math.abs(p[1] - oz) < 0.02) { p[0] = nx; p[1] = nz; } if (Math.abs(p[2] - ox) < 0.02 && Math.abs(p[3] - oz) < 0.02) { p[2] = nx; p[3] = nz; } });
      it[0] = nx; it[1] = nz; return;
    }
    if (s.kind === 'mouth') {
      // la bouche reste sur le bord de la carte, et les passages attachés la suivent
      const ep = edgePoint(x, z, it[3]), ox = it[0], oz = it[1];
      ed.L.terrain.cave.passages.forEach((p) => { if (Math.abs(p[0] - ox) < 0.02 && Math.abs(p[1] - oz) < 0.02) { p[0] = ep.x; p[1] = ep.z; } if (Math.abs(p[2] - ox) < 0.02 && Math.abs(p[3] - oz) < 0.02) { p[2] = ep.x; p[3] = ep.z; } });
      it[0] = ep.x; it[1] = ep.z; it[2] = ep.yaw; return;
    }
    if (s.kind === 'passage') {
      const mx = (it[0] + it[2]) / 2, mz = (it[1] + it[3]) / 2, dx = clamp(x - mx, -half() - Math.min(it[0], it[2]), half() - Math.max(it[0], it[2])), dz = clamp(z - mz, -half() - Math.min(it[1], it[3]), half() - Math.max(it[1], it[3]));
      it[0] = r2(it[0] + dx); it[2] = r2(it[2] + dx); it[1] = r2(it[1] + dz); it[3] = r2(it[3] + dz); return;
    }
    if (s.kind === 'wallend') {
      // un bout de mur : jusqu'au bord de la carte, mais jamais un mur de moins de 1 m
      const nx = r2(clamp(x, -half(), half())), nz = r2(clamp(z, -half(), half())), fx = s.wp ? it.ax : it.bx, fz = s.wp ? it.az : it.bz;
      if (Math.hypot(nx - fx, nz - fz) < 1) return;
      if (s.wp) { it.bx = nx; it.bz = nz; } else { it.ax = nx; it.az = nz; }
      fixWall(it); return;
    }
    if (s.kind === 'propend') {
      // un bout de herse : jamais une herse de moins de 1 m
      const nx = r2(clamp(x, -half(), half())), nz = r2(clamp(z, -half(), half())), fx = s.wp ? it.x : it.x2, fz = s.wp ? it.z : it.z2;
      if (Math.hypot(nx - fx, nz - fz) < 1) return;
      if (s.wp) { it.x2 = nx; it.z2 = nz; } else { it.x = nx; it.z = nz; }
      return;
    }
    if (s.kind === 'prop' && it.k === 'herse') {
      const dx = r2(clamp(x - (it.x + it.x2) / 2, -half() - Math.min(it.x, it.x2), half() - Math.max(it.x, it.x2))), dz = r2(clamp(z - (it.z + it.z2) / 2, -half() - Math.min(it.z, it.z2), half() - Math.max(it.z, it.z2)));
      it.x = r2(it.x + dx); it.x2 = r2(it.x2 + dx); it.z = r2(it.z + dz); it.z2 = r2(it.z2 + dz); return;
    }
    if (s.kind === 'object' && it.t === 'wall') {
      // tout le mur suit, sans que ses bouts sortent de la carte
      const dx = r2(clamp(x - it.x, -half() - Math.min(it.ax, it.bx), half() - Math.max(it.ax, it.bx))), dz = r2(clamp(z - it.z, -half() - Math.min(it.az, it.bz), half() - Math.max(it.az, it.bz)));
      it.ax = r2(it.ax + dx); it.bx = r2(it.bx + dx); it.az = r2(it.az + dz); it.bz = r2(it.bz + dz); fixWall(it); return;
    }
    [x, z] = bound(x, z); x = r2(x); z = r2(z);
    if (s.kind === 'start' || s.kind === 'objective' || s.kind === 'object' || s.kind === 'trigger' || s.kind === 'prop' || s.kind === 'hstart' || s.kind === 'spawn') { it.x = x; it.z = z; }
    else if (s.kind === 'enemy' || s.kind === 'npc') { const p = it.pts[s.wp || 0] || it.pts[0]; p[0] = x; p[1] = z; } else { it[0] = x; it[1] = z; }
  }
  /**
   * Rayon de sélection et d'affichage de l'élément choisi.
   * @param {any} s sélection
   * @returns {number}
   */
  const radiusOf = (s) => {
    const it = itemOf(s); if (!it) return 3;
    switch (s.kind) {
      case 'object': return it.t === 'wall' ? it.w / 2 : it.t === 'toit' ? Math.max(it.w, it.d) / 2 : it.t === 'pillar' ? it.r : it.t === 'bommie' ? coralRadius(it) : 3.6 * it.s;
      case 'prop': return it.k === 'herse' ? Math.max(2, it.w / 2) : 2; case 'hstart': return 2.2; case 'spawn': return 2.2;
      case 'trigger': return it.r; case 'zone': return it[2]; case 'reef': return it[2]; case 'bump': return it[2];
      case 'start': return 3; case 'objective': return 6; case 'room': return Math.min(it[2], it[3]) * 0.5; case 'passage': return it[4] * 0.5; case 'mouth': return it[3] * 0.5; default: return 2.4;
    }
  };

  /**
   * Texte JSON de l'état du niveau, pour l'historique et la détection de changements.
   * @returns {string}
   */
  const snapshot = () => JSON.stringify(ed.L);
  /**
   * Le niveau a-t-il changé depuis le dernier enregistrement ?
   * @returns {boolean}
   */
  const dirty = () => snapshot() !== ed.savedStr;
  /**
   * Texte JSON du niveau privé de ses objets : s'il n'a pas bougé depuis la dernière reconstruction, seuls les objets ont changé.
   * @returns {string}
   */
  function baseOf() { const o = ed.L.objects, p = ed.L.props, sp = ed.L.spawns, ac = ed.L.alertCost; ed.L.objects = []; delete ed.L.props; delete ed.L.spawns; delete ed.L.alertCost; const s = JSON.stringify(ed.L); ed.L.objects = o; if (p) ed.L.props = p; if (sp) ed.L.spawns = sp; if (ac !== undefined) ed.L.alertCost = ac; return s; }
  /**
   * Après toute modification : reconstruit le monde, corrige la sélection, rafraîchit calques, validation, panneaux et barre du haut.
   */
  function afterChange() {
    // seuls les objets ont changé (poser ou retirer un corail, un pilier) : on ne refait que les objets, pas tout le monde
    const b = baseOf();
    if (b === ed.baseStr && api.rebuildObjects) api.rebuildObjects(clone(ed.L)); else api.rebuild(clone(ed.L), { keepCam: true });
    ed.baseStr = b; fixSel(); refreshOverlay(); revalidate(); refreshPanel(); updateTop(); }
  /**
   * Valide une modification : l'ajoute à l'historique (80 étapes au maximum) puis rafraîchit tout.
   * @param {string} label nom de l'action affiché dans « Annulé : ... »
   */
  function commit(label) {
    ed.hist = ed.hist.slice(0, ed.hi + 1); ed.hist.push({ s: snapshot(), label }); if (ed.hist.length > 80) ed.hist.shift(); ed.hi = ed.hist.length - 1;
    afterChange();
  }
  /**
   * Recharge l'état de l'historique à l'index courant.
   */
  function restore() { ed.L = JSON.parse(ed.hist[ed.hi].s); afterChange(); api.audio.play('click'); }
  /**
   * Annule la dernière modification, avec un message.
   */
  function undo() { if (ed.hi > 0) { ed.hi--; restore(); api.toast('Annulé : ' + ed.hist[ed.hi + 1].label, true); } else api.toast('Rien à annuler', true); }
  /**
   * Rétablit la modification annulée, avec un message.
   */
  function redo() { if (ed.hi < ed.hist.length - 1) { ed.hi++; restore(); api.toast('Rétabli : ' + ed.hist[ed.hi].label, true); } else api.toast('Rien à rétablir', true); }
  /**
   * Corrige la sélection si l'élément a disparu ou si le point de passage n'existe plus.
   */
  function fixSel() {
    const s = ed.sel; if (!s) return; const it = itemOf(s);
    if (!it) { ed.sel = null; return; }
    if ((s.kind === 'enemy' || s.kind === 'npc') && s.wp != null && s.wp >= it.pts.length) s.wp = it.pts.length - 1;
  }
  /**
   * Relance la validation du niveau (erreurs, avertissements, informations).
   */
  function revalidate() { ed.issues = api.validate(ed.L); }

  /**
   * Liste des éléments sélectionnables à l'écran, selon les calques visibles et l'outil, avec leur rayon de clic et leur priorité.
   * @returns {any[]}
   */
  function candidates() {
    const L = ed.L, c = [], on = (k) => ed.layers[k] || (k === 'zones' && ed.tool === 'zone') || (k === 'relief' && ed.tool === 'relief') || (k === 'triggers' && ed.tool === 'trigger');
    c.push({ kind: 'start', x: L.start.x, z: L.start.z, r: 3, p: 0 }, { kind: 'objective', x: L.objective.x, z: L.objective.z, r: 5, p: 0 });
    L.enemies.forEach((e, i) => e.pts.forEach((p, w) => c.push({ kind: 'enemy', i, wp: w, x: p[0], z: p[1], r: 2.4, p: 0 })));
    L.npcs.forEach((n, i) => {
      const sel = ed.sel && ed.sel.kind === 'npc' && ed.sel.i === i, live = api.npcPos ? api.npcPos(i) : null;
      if (sel) n.pts.forEach((p, w) => c.push({ kind: 'npc', i, wp: w, x: p[0], z: p[1], r: 2.4, p: 0 }));
      else c.push({ kind: 'npc', i, wp: 0, x: n.pts[0][0], z: n.pts[0][1], r: 2.4, p: 0 });
      if (live) c.push({ kind: 'npc', i, wp: 0, x: live.x, z: live.z, r: 3.4, p: 1, live: true });
    });
    L.sonars.forEach((p, i) => c.push({ kind: 'sonar', i, x: p[0], z: p[1], r: 2.4, p: 0 }));
    L.objects.forEach((o, i) => c.push(o.t === 'wall' ? { kind: 'object', i, x: o.x, z: o.z, r: o.w / 2, seg: [o.ax, o.az, o.bx, o.bz], p: 1 } : { kind: 'object', i, x: o.x, z: o.z, r: o.t === 'toit' ? Math.max(o.w, o.d) / 2 : o.t === 'pillar' ? o.r : o.t === 'bommie' ? coralRadius(o) : 3.6 * o.s, p: 1 }));
    const sw = ed.sel && ed.sel.kind === 'object' && L.objects[ed.sel.i] && L.objects[ed.sel.i].t === 'wall' ? ed.sel.i : -1;
    if (sw >= 0) { const o = L.objects[sw]; c.push({ kind: 'wallend', i: sw, wp: 0, x: o.ax, z: o.az, r: 2.2, p: 0 }, { kind: 'wallend', i: sw, wp: 1, x: o.bx, z: o.bz, r: 2.2, p: 0 }); }
    if (ed.view.prop) (L.props || []).forEach((o, i) => c.push(o.k === 'herse' ? { kind: 'prop', i, x: (o.x + o.x2) / 2, z: (o.z + o.z2) / 2, r: Math.max(1.5, o.w / 2), seg: [o.x, o.z, o.x2, o.z2], p: 1 } : { kind: 'prop', i, x: o.x, z: o.z, r: 2, p: 1 }));
    const sp = ed.sel && ed.sel.kind === 'prop' && (L.props || [])[ed.sel.i] && L.props[ed.sel.i].k === 'herse' ? ed.sel.i : -1;
    if (sp >= 0) { const o = L.props[sp]; c.push({ kind: 'propend', i: sp, wp: 0, x: o.x, z: o.z, r: 2.2, p: 0 }, { kind: 'propend', i: sp, wp: 1, x: o.x2, z: o.z2, r: 2.2, p: 0 }); }
    if (ed.view.heroes) (L.heroStarts || []).forEach((e, i) => c.push({ kind: 'hstart', i, x: e.x, z: e.z, r: 2.2, p: 0 }));
    (L.spawns || []).forEach((e, i) => c.push({ kind: 'spawn', i, x: e.x, z: e.z, r: 2.2, p: 0 }));
    L.vents.forEach((p, i) => c.push({ kind: 'vent', i, x: p[0], z: p[1], r: 1.8, p: 1 }));
    L.terrain.canyon.forEach((p, i) => c.push({ kind: 'canyon', i, x: p[0], z: p[1], r: 2.6, p: 1 }));
    L.terrain.faults.forEach((f, i) => c.push({ kind: 'fault', i, x: f[0], z: f[1], r: 3.2, p: 1 }));
    if (on('triggers')) L.triggers.forEach((t, i) => c.push({ kind: 'trigger', i, x: t.x, z: t.z, r: t.r, p: 2 }));
    if (caveOn(L) && (on('relief') || ed.tool === 'select')) { L.terrain.cave.passages.forEach((p, i) => c.push({ kind: 'passage', i, x: (p[0] + p[2]) / 2, z: (p[1] + p[3]) / 2, r: Math.max(3, p[4] * 0.5), p: 5 })); L.terrain.cave.rooms.forEach((r, i) => c.push({ kind: 'room', i, x: r[0], z: r[1], r: Math.min(r[2], r[3]) * 0.4, p: 6 })); L.terrain.cave.mouths.forEach((m, i) => c.push({ kind: 'mouth', i, x: m[0], z: m[1], r: Math.max(4, m[3] * 0.5), p: 4 })); }
    if (on('zones')) ZONE_KINDS.forEach((k) => L.zones[k].forEach((z, i) => c.push({ kind: 'zone', zk: k, i, x: z[0], z: z[1], r: z[2] * 0.6, p: 3 })));
    if (on('relief')) { L.terrain.reefs.forEach((r, i) => c.push({ kind: 'reef', i, x: r[0], z: r[1], r: r[2], p: 3 })); L.terrain.bumps.forEach((b, i) => c.push({ kind: 'bump', i, x: b[0], z: b[1], r: b[2] * 0.6, p: 3 })); }
    return c;
  }
  /**
   * Élément sélectionnable le plus proche d'un point du sol, en tenant compte des priorités.
   * @param {number} x point visé
   * @param {number} z point visé
   * @returns {any} élément, ou null
   */
  function pick(x, z) {
    let best = null;
    for (const c of candidates()) { const d = c.seg ? obsDist({ x: c.x, z: c.z, ax: c.seg[0], az: c.seg[1], bx: c.seg[2], bz: c.seg[3] }, x, z) : Math.hypot(x - c.x, z - c.z); if (d > c.r) continue; const k = c.p * 1000 + d; if (!best || k < best.k) best = { ...c, k }; }
    return best;
  }
  /**
   * Clé texte d'une sélection, pour savoir si elle a changé.
   * @param {any} s sélection
   * @returns {string}
   */
  const selKey = (s) => (s ? s.kind + ':' + (s.zk || '') + ':' + s.i + ':' + (s.wp == null ? '' : s.wp) : '');
  /**
   * Change la sélection et rafraîchit calque et panneau.
   * @param {any} s nouvelle sélection, ou null pour désélectionner
   */
  function select(s) { ed.sel = s ? { kind: s.kind, i: s.i, wp: s.wp, zk: s.zk } : null; refreshOverlay(); refreshPanel(); }

  /**
   * Supprime l'élément sélectionné (sauf le départ et l'objectif, qui se déplacent).
   * @returns {boolean} vrai si quelque chose a été supprimé
   */
  function removeSel() {
    const s = ed.sel; if (!s) return false; const L = ed.L;
    if (s.kind === 'start' || s.kind === 'objective') { api.toast('Le départ et l\'objectif ne se suppriment pas : déplacez-les', true); return false; }
    const label = 'Supprimer';
    if (s.kind === 'prop') { const id = (L.props || [])[s.i] && L.props[s.i].id; L.props.splice(s.i, 1); L.props.forEach((p) => { if (p.opens) { p.opens = p.opens.filter((v) => v !== id); if (!p.opens.length) delete p.opens; } if (p.closes) { p.closes = p.closes.filter((v) => v !== id); if (!p.closes.length) delete p.closes; } }); if (!L.props.length) delete L.props; }
    else if (s.kind === 'hstart') { L.heroStarts.splice(s.i, 1); if (!L.heroStarts.length) delete L.heroStarts; }
    else if (s.kind === 'spawn') { L.spawns.splice(s.i, 1); if (!L.spawns.length) delete L.spawns; if (typeof L.alertCost === 'boolean' && L.alertCost === alertCostOf({ spawns: L.spawns })) delete L.alertCost; }
    else if (s.kind === 'object') L.objects.splice(s.i, 1); else if (s.kind === 'enemy') L.enemies.splice(s.i, 1); else if (s.kind === 'npc') L.npcs.splice(s.i, 1); else if (s.kind === 'sonar') L.sonars.splice(s.i, 1); else if (s.kind === 'vent') L.vents.splice(s.i, 1);
    else if (s.kind === 'canyon') L.terrain.canyon.splice(s.i, 1); else if (s.kind === 'fault') L.terrain.faults.splice(s.i, 1); else if (s.kind === 'trigger') L.triggers.splice(s.i, 1); else if (s.kind === 'zone') L.zones[s.zk].splice(s.i, 1);
    else if (s.kind === 'reef') L.terrain.reefs.splice(s.i, 1); else if (s.kind === 'bump') L.terrain.bumps.splice(s.i, 1);
    else if (s.kind === 'passage') L.terrain.cave.passages.splice(s.i, 1);
    else if (s.kind === 'mouth') {
      const m = L.terrain.cave.mouths[s.i]; L.terrain.cave.mouths.splice(s.i, 1);
      L.terrain.cave.passages = L.terrain.cave.passages.filter((p) => !(Math.abs(p[0] - m[0]) < 0.02 && Math.abs(p[1] - m[1]) < 0.02) && !(Math.abs(p[2] - m[0]) < 0.02 && Math.abs(p[3] - m[1]) < 0.02));
    }
    else if (s.kind === 'room') {
      const r = L.terrain.cave.rooms[s.i]; L.terrain.cave.rooms.splice(s.i, 1);
      L.terrain.cave.passages = L.terrain.cave.passages.filter((p) => !(Math.abs(p[0] - r[0]) < 0.02 && Math.abs(p[1] - r[1]) < 0.02) && !(Math.abs(p[2] - r[0]) < 0.02 && Math.abs(p[3] - r[1]) < 0.02));
    }
    ed.sel = null; commit(label); return true;
  }
  /**
   * Duplique l'élément sélectionné, décalé de 4 m.
   */
  function dupSel() {
    const s = ed.sel; if (!s || s.kind === 'start' || s.kind === 'objective') return;
    const L = ed.L, it = itemOf(s), off = 4; let n = null;
    if (s.kind === 'object') { if (L.objects.length >= LIMITS.objects) return api.toast('Nombre maximal d\'objets atteint', false); const cp = clone(it); if (it.t === 'wall') { const dx = clamp(off, -half() - Math.min(it.ax, it.bx), half() - Math.max(it.ax, it.bx)), dz = clamp(off, -half() - Math.min(it.az, it.bz), half() - Math.max(it.az, it.bz)); cp.ax = r2(it.ax + dx); cp.bx = r2(it.bx + dx); cp.az = r2(it.az + dz); cp.bz = r2(it.bz + dz); fixWall(cp); } else { cp.x = r2(inb(it.x + off)); cp.z = r2(inb(it.z + off)); } L.objects.push(cp); n = { kind: 'object', i: L.objects.length - 1 }; }
    else if (s.kind === 'enemy') { if (L.enemies.length >= LIMITS.enemies) return api.toast('Nombre maximal d\'ennemis atteint', false); const c = clone(it); c.pts = c.pts.map((p) => [r2(inb(p[0] + off)), r2(inb(p[1] + off))]); L.enemies.push(c); n = { kind: 'enemy', i: L.enemies.length - 1, wp: 0 }; }
    else if (s.kind === 'npc') { if (L.npcs.length >= LIMITS.npcs) return api.toast('Nombre maximal de PNJ atteint', false); const c = clone(it); c.pts = c.pts.map((p) => [r2(inb(p[0] + off)), r2(inb(p[1] + off))]); L.npcs.push(c); n = { kind: 'npc', i: L.npcs.length - 1, wp: 0 }; }
    else if (s.kind === 'sonar') { L.sonars.push([r2(inb(it[0] + off)), r2(inb(it[1] + off))]); n = { kind: 'sonar', i: L.sonars.length - 1 }; }
    else if (s.kind === 'vent') { L.vents.push([r2(inb(it[0] + off)), r2(inb(it[1] + off))]); n = { kind: 'vent', i: L.vents.length - 1 }; }
    else if (s.kind === 'trigger') { L.triggers.push({ ...clone(it), x: r2(inb(it.x + off)), z: r2(inb(it.z + off)) }); n = { kind: 'trigger', i: L.triggers.length - 1 }; }
    else if (s.kind === 'zone') { L.zones[s.zk].push([r2(inb(it[0] + off)), r2(inb(it[1] + off)), it[2], it[3]]); n = { kind: 'zone', zk: s.zk, i: L.zones[s.zk].length - 1 }; }
    else if (s.kind === 'bump') { L.terrain.bumps.push([r2(inb(it[0] + off)), r2(inb(it[1] + off)), it[2], it[3], ...(it[4] > 0 ? [1] : [])]); n = { kind: 'bump', i: L.terrain.bumps.length - 1 }; }
    else if (s.kind === 'room') { if (L.terrain.cave.rooms.length >= LIMITS.rooms) return api.toast(LIMITS.rooms + ' salles au maximum', false); L.terrain.cave.rooms.push([r2(clamp(it[0] + 14, -half(), half())), r2(clamp(it[1] + 14, -half(), half())), it[2], it[3], it[4]]); n = { kind: 'room', i: L.terrain.cave.rooms.length - 1 }; }
    if (n) { ed.sel = n; commit('Dupliquer'); }
  }
  /**
   * Tourne l'élément sélectionné (objet ou garde).
   * @param {number} d angle en radians
   */
  function rotateSel(d) {
    const s = ed.sel, it = itemOf(s); if (!it) return;
    if (s.kind === 'object' && it.t === 'wall') { const c = Math.cos(d), sn = Math.sin(d), rot = (px, pz) => [r2(it.x + (px - it.x) * c - (pz - it.z) * sn), r2(it.z + (px - it.x) * sn + (pz - it.z) * c)], a = rot(it.ax, it.az), b = rot(it.bx, it.bz); if (Math.max(...[a[0], a[1], b[0], b[1]].map(Math.abs)) > half()) return api.toast('Le mur sortirait de la carte', true); [it.ax, it.az] = a; [it.bx, it.bz] = b; fixWall(it); }
    else if (s.kind === 'object') it.yaw = r2(it.yaw + d); else if (s.kind === 'enemy') it.heading = r2((it.heading || 0) + d); else if (s.kind === 'room') it[4] = r2(it[4] + d); else return;
    commit('Tourner');
  }
  /**
   * Agrandit ou réduit l'élément sélectionné dans les bornes de son type.
   * @param {number} f facteur d'échelle
   */
  function scaleSel(f) {
    const s = ed.sel, it = itemOf(s); if (!it) return;
    if (s.kind === 'object') { if (it.t === 'wall') { const k = clamp(Math.hypot(it.bx - it.ax, it.bz - it.az) * f, 1, 2 * half()) / (Math.hypot(it.bx - it.ax, it.bz - it.az) || 1), ex = [it.x + (it.ax - it.x) * k, it.z + (it.az - it.z) * k, it.x + (it.bx - it.x) * k, it.z + (it.bz - it.z) * k]; if (Math.max(...ex.map(Math.abs)) > half()) return; [it.ax, it.az, it.bx, it.bz] = ex.map(r2); fixWall(it); } else if (it.t === 'pillar') it.r = r2(clamp(it.r * f, 0.6, 6)); else if (it.t === 'bommie') it.s = r2(clamp(it.s * f, 0.6, 6)); else it.s = r2(clamp(it.s * f, 0.6, 2.4)); }
    else if (s.kind === 'trigger') it.r = r2(clamp(it.r * f, 3, 40)); else if (s.kind === 'zone') it[2] = r2(clamp(it[2] * f, 3, 60)); else if (s.kind === 'bump') it[2] = r2(clamp(it[2] * f, 1.5, 40));
    else if (s.kind === 'reef') { it[2] = r2(clamp(it[2] * f, 1, 60)); it[3] = r2(Math.max(it[3] * f, it[2] + 1)); }
    else if (s.kind === 'room') { it[2] = r2(clamp(it[2] * f, ROOM_RANGES.r[0], ROOM_RANGES.r[1])); it[3] = r2(clamp(it[3] * f, ROOM_RANGES.r[0], ROOM_RANGES.r[1])); } else return;
    commit('Taille');
  }

  /**
   * Donne un identifiant libre à un nouvel objet interactif (nom du genre puis numéro, 12 caractères au plus).
   * @param {string} k genre de l'objet
   * @returns {string}
   */
  function freeId(k) {
    const taken = new Set((ed.L.props || []).map((p) => p.id)); let n = 1; while (taken.has(k.slice(0, 9) + n)) n++; return k.slice(0, 9) + n;
  }
  /**
   * Pose un élément avec l'outil courant (objet, zone, ennemi, déclencheur, repère, PNJ), dans la limite du nombre autorisé.
   * @param {number} x position au sol
   * @param {number} z position au sol
   * @param {PointerEvent} e évènement pour l'aimantation
   */
  function place(x, z, e) {
    const L = ed.L, t = ed.tool, o = ed.o[t];
    if (t === 'object') {
      if (o.kind === 'vent') { if (L.vents.length >= LIMITS.vents) return api.toast('Nombre maximal de cheminées atteint (' + LIMITS.vents + ')', false); L.vents.push([x, z]); ed.sel = { kind: 'vent', i: L.vents.length - 1 }; commit('Poser une cheminée'); return; }
      if (L.objects.length >= LIMITS.objects) return api.toast('Nombre maximal d\'objets atteint (' + LIMITS.objects + ')', false);
      L.objects.push({ ...OBJ_DEF[o.kind](o.coral), x, z }); ed.sel = { kind: 'object', i: L.objects.length - 1 }; commit('Poser : ' + OBJ_NAMES[o.kind]);
    } else if (t === 'wall') {
      if (!ed.pending) { ed.pending = [x, z]; api.toast('Cliquez sur la fin du mur', true); refreshOverlay(); updateGhost(); return; }
      const [ax, az] = ed.pending;
      if (Math.hypot(x - ax, z - az) < 1) return api.toast('Mur trop court : cliquez plus loin', true);
      if (L.objects.length >= LIMITS.objects) { ed.pending = null; refreshOverlay(); return api.toast('Nombre maximal d\'objets atteint (' + LIMITS.objects + ')', false); }
      ed.pending = null; const w = { t: 'wall', ax, az, bx: x, bz: z, w: o.w, h: o.h, x: 0, z: 0, yaw: 0 }; fixWall(w); L.objects.push(w); ed.sel = { kind: 'object', i: L.objects.length - 1 }; commit('Poser : Mur');
    } else if (t === 'prop') {
      if ((L.props || []).length >= LIMITS.props) { ed.pending = null; return api.toast('Nombre maximal d\'objets interactifs atteint (' + LIMITS.props + ')', false); }
      const k = o.kind, id = freeId(k);
      if (k === 'herse') {
        if (!ed.pending) { ed.pending = [x, z]; api.toast('Cliquez sur la fin de la herse', true); refreshOverlay(); updateGhost(); return; }
        const [ax, az] = ed.pending; if (Math.hypot(x - ax, z - az) < 1) return api.toast('Herse trop courte : cliquez plus loin', true);
        ed.pending = null; (L.props || (L.props = [])).push({ id, k, x: ax, z: az, x2: x, z2: z, w: 2, h: 28 });
      } else (L.props || (L.props = [])).push({ id, k, x, z, ...(PROP_LIT.includes(k) ? {} : {}) });
      ed.sel = { kind: 'prop', i: L.props.length - 1 }; commit('Poser : ' + PROP_NAMES[k]);
    } else if (t === 'spawn') {
      if ((L.spawns || []).length >= SPAWN_LIMIT) return api.toast('Nombre maximal de points d\'apparition atteint (' + SPAWN_LIMIT + ')', false);
      (L.spawns || (L.spawns = [])).push({ x, z }); if (L.alertCost === true && L.spawns.length === 1) delete L.alertCost;
      ed.sel = { kind: 'spawn', i: L.spawns.length - 1 }; commit('Poser : Point d\'apparition');
    } else if (t === 'hstart') {
      const hi = HERO_KEYS.indexOf(o.hero), cur = (L.heroStarts || []).findIndex((e) => e.k === o.hero);
      const e = { k: o.hero, x, z, ...(o.locked ? { locked: true } : {}), ...(o.locked && o.lv ? { lv: o.lv } : {}) };
      void hi; if (cur >= 0) L.heroStarts[cur] = e; else (L.heroStarts || (L.heroStarts = [])).push(e);
      ed.sel = { kind: 'hstart', i: cur >= 0 ? cur : L.heroStarts.length - 1 }; commit('Départ de ' + HERO_NAMES[o.hero]);
    } else if (t === 'zone') {
      if (L.zones[o.kind].length >= LIMITS.zones) return api.toast('Nombre maximal de zones atteint', false);
      L.zones[o.kind].push([x, z, o.r, o.k]); ed.sel = { kind: 'zone', zk: o.kind, i: L.zones[o.kind].length - 1 }; commit('Zone : ' + ZONE_NAMES[o.kind]);
    } else if (t === 'enemy') {
      if (NPC_NAMES[o.kind]) {
        if (L.npcs.length >= LIMITS.npcs) return api.toast('Nombre maximal de PNJ atteint (' + LIMITS.npcs + ')', false);
        if (o.kind === 'lampion' && L.npcs.some((q) => q.k === 'lampion')) return api.toast('Un seul Lampion par niveau', false);
        const d = NPC_LOOP[o.kind], pts = fixedPt(o.kind) ? [[x, z]] : [[x - d, z - d], [x + d, z - d], [x + d, z + d], [x - d, z + d]].map((p) => [r2(inb(p[0])), r2(inb(p[1]))]);
        L.npcs.push({ k: o.kind, pts }); ed.sel = { kind: 'npc', i: L.npcs.length - 1, wp: 0 }; commit('Poser : ' + NPC_NAMES[o.kind]); return;
      }
      if (o.kind === 'sonar') { if (L.sonars.length >= LIMITS.sonars) return api.toast('Nombre maximal de sonars atteint', false); L.sonars.push([x, z]); ed.sel = { kind: 'sonar', i: L.sonars.length - 1 }; commit('Poser un sonar'); return; }
      if (L.enemies.length >= LIMITS.enemies) return api.toast('Nombre maximal d\'ennemis atteint (' + LIMITS.enemies + ')', false);
      const d = LOOP[o.kind], pts = o.kind === 'globe' ? [[x, z]] : [[x - d, z - d], [x + d, z - d], [x + d, z + d], [x - d, z + d]].map((p) => [r2(inb(p[0])), r2(inb(p[1]))]);
      L.enemies.push({ k: o.kind, lv: fixedLevelOf(o.kind) ?? o.lv, heading: 0, pts }); ed.sel = { kind: 'enemy', i: L.enemies.length - 1, wp: 0 }; commit('Poser : ' + ENEMY_NAMES[o.kind]);
    } else if (t === 'trigger') {
      if (L.triggers.length >= LIMITS.triggers) return api.toast('Nombre maximal de déclencheurs atteint', false);
      const tr = { t: o.type, x, z, r: o.r, text: o.type === 'msg' ? o.text : '' }; if (evName(o.ev)) tr.ev = evName(o.ev);
      if (o.type === 'win' && o.all) tr.all = true; if (o.type === 'hurt') tr.hero = o.hero || 'crabe';
      L.triggers.push(tr); ed.sel = { kind: 'trigger', i: L.triggers.length - 1 }; commit('Déclencheur : ' + TRIG_NAMES[o.type]);
    } else if (t === 'mark') {
      const it = o.which === 'start' ? L.start : L.objective; it.x = x; it.z = z; ed.sel = { kind: o.which === 'start' ? 'start' : 'objective', i: 0 }; commit(o.which === 'start' ? 'Placer le départ' : 'Placer l\'objectif');
    }
  }
  /**
   * Ajoute un point de passage à la patrouille du garde sélectionné.
   * @param {number} x position
   * @param {number} z position
   */
  function addWaypoint(x, z) {
    const s = ed.sel, L = ed.L;
    if (!s || (s.kind !== 'enemy' && s.kind !== 'npc')) return api.toast('Choisissez d\'abord un ennemi ou un PNJ (clic dessus)', true);
    if (s.kind === 'npc') {
      const n = L.npcs[s.i];
      if (fixedPt(n.k)) return api.toast('Ce PNJ reste sur son point : il n\'a pas de trajectoire', true);
      if (n.pts.length >= LIMITS.pts) return api.toast('12 points au maximum par trajectoire', false);
      n.pts.push([x, z]); ed.sel = { kind: 'npc', i: s.i, wp: n.pts.length - 1 }; commit('Point de trajectoire'); return;
    }
    const e = L.enemies[s.i];
    if (e.k === 'globe') return api.toast('Un poisson-globe reste en place : il n\'a pas de patrouille', true);
    if (e.pts.length >= LIMITS.pts) return api.toast('12 points au maximum par patrouille', false);
    e.pts.push([x, z]); ed.sel = { kind: 'enemy', i: s.i, wp: e.pts.length - 1 }; commit('Point de patrouille');
  }
  /**
   * Applique le pinceau de relief (monter, creuser, canyon, gommer) en un point, ou le long d'un trait.
   * @param {number} x position
   * @param {number} z position
   * @param {number[][]} [stamps] liste où ajouter les empreintes posées (pour l'historique)
   * @returns {boolean} vrai si le relief a changé
   */
  function brush(x, z, stamps) {
    const L = ed.L, o = ed.o.relief;
    if (o.mode === 'erase') {
      const before = L.terrain.bumps.length; L.terrain.bumps = L.terrain.bumps.filter((b) => Math.hypot(b[0] - x, b[1] - z) > o.r * 0.7); return before !== L.terrain.bumps.length;
    }
    if (o.mode === 'fault') {
      if (L.terrain.faults.length >= LIMITS.faults) { api.toast(LIMITS.faults + ' failles au maximum', false); return false; }
      // la bouche se place sur le bord le plus proche du clic, le couloir part vers l'extérieur
      const hf = L.half, ax = Math.abs(x) >= Math.abs(z), sx = x >= 0 ? 1 : -1, sz = z >= 0 ? 1 : -1;
      L.terrain.faults.push(ax ? [sx * hf, r2(clamp(z, -hf + 8, hf - 8)), sx > 0 ? r2(Math.PI / 2) : r2(-Math.PI / 2), 20, 5] : [r2(clamp(x, -hf + 8, hf - 8)), sz * hf, sz > 0 ? 0 : r2(Math.PI), 20, 5]);
      ed.sel = { kind: 'fault', i: L.terrain.faults.length - 1 }; return true;
    }
    if (o.mode === 'room') {
      const C = L.terrain.cave, hit = C.rooms.findIndex((r) => Math.hypot(r[0] - x, r[1] - z) < Math.min(r[2], r[3]) * 0.5);
      if (hit >= 0) { ed.sel = { kind: 'room', i: hit }; refreshPanel(); return false; }
      if (C.rooms.length >= LIMITS.rooms) { api.toast(LIMITS.rooms + ' salles au maximum', false); return false; }
      if (!C.rooms.length) makeCave(L);
      C.rooms.push([r2(x), r2(z), 24, 20, 0]); ed.sel = { kind: 'room', i: C.rooms.length - 1 }; return true;
    }
    if (o.mode === 'mouth') {
      const C = L.terrain.cave; if (!C.mouths) C.mouths = [];
      if (!C.rooms.length) { api.toast('Pas de grotte : posez une salle ou utilisez le bouton Grotte du panneau Niveau', false); return false; }
      const hit = C.mouths.findIndex((m) => Math.hypot(m[0] - x, m[1] - z) < m[3] * 0.5 + 2);
      if (hit >= 0) { ed.sel = { kind: 'mouth', i: hit }; refreshPanel(); return false; }
      if (L.half - Math.max(Math.abs(x), Math.abs(z)) > 26) { api.toast('Cliquez près d\'un bord de la carte', false); return false; }
      if (C.mouths.length >= LIMITS.mouths) { api.toast(LIMITS.mouths + ' bouches au maximum', false); return false; }
      const ep = edgePoint(x, z), w = 15, near = C.rooms.map((r) => ({ r, d: Math.hypot(r[0] - ep.x, r[1] - ep.z) })).sort((a, b) => a.d - b.d)[0].r;
      C.mouths.push([ep.x, ep.z, ep.yaw, w]); ed.sel = { kind: 'mouth', i: C.mouths.length - 1 };
      if (C.passages.length < LIMITS.passages) C.passages.push([near[0], near[1], ep.x, ep.z, r2(w * 0.8)]); else api.toast('Bouche posée, mais plus de place pour son passage : reliez-la à une salle', false);
      return true;
    }
    if (o.mode === 'passage') {
      const C = L.terrain.cave;
      if (!C.rooms.length) { api.toast('Pas de grotte : posez une salle ou utilisez le bouton Grotte du panneau Niveau', false); return false; }
      const near = C.rooms.map((r) => ({ r, d: Math.hypot(r[0] - x, r[1] - z) })).sort((a, b) => a.d - b.d)[0], pt = near.d < Math.min(near.r[2], near.r[3]) ? [near.r[0], near.r[1]] : [x, z];
      if (!ed.pending) { ed.pending = pt; api.toast('Cliquez sur la salle d\'arrivée', true); refreshOverlay(); return false; }
      const a = ed.pending; ed.pending = null;
      if (Math.hypot(a[0] - pt[0], a[1] - pt[1]) < 4) { refreshOverlay(); return false; }
      if (C.passages.length >= LIMITS.passages) { api.toast(LIMITS.passages + ' passages au maximum', false); refreshOverlay(); return false; }
      C.passages.push([r2(a[0]), r2(a[1]), r2(pt[0]), r2(pt[1]), 8]); ed.sel = { kind: 'passage', i: C.passages.length - 1 }; return true;
    }
    if (o.mode === 'canyon') { if (L.terrain.canyon.length >= LIMITS.canyon) { api.toast('12 points de canyon au maximum', false); return false; } L.terrain.canyon.push([x, z]); return true; }
    if (L.terrain.bumps.length >= LIMITS.bumps) { api.toast('Nombre maximal de coups de pinceau atteint (' + LIMITS.bumps + ')', false); return false; }
    const b = o.mode === 'up' && o.imp ? [x, z, o.r, o.h, 1] : [x, z, o.r, o.mode === 'down' ? -o.h : o.h]; L.terrain.bumps.push(b); if (stamps) stamps.push(b); return true;
  }

  /**
   * Gère un évènement de pointeur sur la scène : survol, début, trait et fin de glisser, annulation.
   * @param {string} type 'down', 'move', 'up', 'hover' ou 'cancel'
   * @param {any} e évènement de pointeur, ou touche Échap pour annuler
   */
  function pointer(type, e) {
    if (!ed.on) return;
    const g = api.ground(e.clientX, e.clientY);
    if (g) { ed.hover = { x: g.x, z: g.z, sx: snapV(g.x, e), sz: snapV(g.z, e) }; updateGhost(); updateStatus(); }
    if (type === 'hover') return;
    if (type === 'cancel') { if (ed.drag) { ed.drag = null; ed.L = JSON.parse(ed.hist[ed.hi].s); refreshOverlay(); } return; }
    if (!g) return;
    const caveMode = ed.tool === 'wall' || (ed.tool === 'prop' && ed.o.prop.kind === 'herse') || (ed.tool === 'relief' && (ed.o.relief.mode === 'room' || ed.o.relief.mode === 'passage' || ed.o.relief.mode === 'mouth'));
    const [x, z] = caveMode ? [clamp(snapV(g.x, e), -half(), half()), clamp(snapV(g.z, e), -half(), half())] : bound(snapV(g.x, e), snapV(g.z, e));
    if (type === 'down') {
      if (ed.tool === 'select') {
        const c = pick(g.x, g.z);
        if (c && c.kind === 'propend') { select({ kind: 'prop', i: c.i }); const p = getPos(c); ed.drag = { s: { kind: 'propend', i: c.i, wp: c.wp }, ox: p.x - g.x, oz: p.z - g.z, moved: false, whole: false, last: p }; }
        else if (c && c.kind === 'wallend') { select({ kind: 'object', i: c.i }); const p = getPos(c); ed.drag = { s: { kind: 'wallend', i: c.i, wp: c.wp }, ox: p.x - g.x, oz: p.z - g.z, moved: false, whole: false, last: p }; }
        else if (c) { select(c); const p = getPos(c); ed.drag = { s: ed.sel, ox: p.x - g.x, oz: p.z - g.z, moved: false, whole: (e.shiftKey || !!c.live) && (c.kind === 'enemy' || c.kind === 'npc'), last: p }; }
        else { select(null); }
      } else if (ed.tool === 'patrol') {
        const c = pick(g.x, g.z);
        if (c && (c.kind === 'enemy' || c.kind === 'npc')) select(c); else addWaypoint(x, z);
      } else if (ed.tool === 'relief') {
        ed.drag = { stamps: [], last: { x: g.x, z: g.z }, changed: false }; if (brush(x, z, ed.drag.stamps)) ed.drag.changed = true; refreshOverlay();
      } else place(x, z, e);
    } else if (type === 'move' && ed.drag) {
      const d = ed.drag;
      if (ed.tool === 'select' && d.s) {
        const nx = snapV(g.x + d.ox, e), nz = snapV(g.z + d.oz, e);
        if (!d.moved && Math.hypot(nx - d.last.x, nz - d.last.z) < 0.01) return;
        d.moved = true;
        if (d.whole) { const it = itemOf(d.s), dx = nx - d.last.x, dz = nz - d.last.z; it.pts.forEach((p) => { p[0] = r2(inb(p[0] + dx)); p[1] = r2(inb(p[1] + dz)); }); } else setPos(d.s, nx, nz);
        d.last = { x: nx, z: nz }; refreshOverlay(); refreshPanel(true);
      } else if (ed.tool === 'relief') {
        const step = Math.max(2, ed.o.relief.r * 0.6);
        if (Math.hypot(g.x - d.last.x, g.z - d.last.z) >= step) { d.last = { x: g.x, z: g.z }; if (brush(x, z, d.stamps)) d.changed = true; refreshOverlay(); }
      }
    } else if (type === 'up' && ed.drag) {
      const d = ed.drag; ed.drag = null;
      if (ed.tool === 'select') { if (d.moved) commit(d.whole ? 'Déplacer la patrouille' : 'Déplacer'); else refreshPanel(); }
      else if (ed.tool === 'relief' && d.changed) commit(ed.o.relief.mode === 'erase' ? 'Effacer le relief' : ed.o.relief.mode === 'fault' ? 'Faille' : ed.o.relief.mode === 'room' ? 'Salle de grotte' : ed.o.relief.mode === 'passage' ? 'Passage de grotte' : ed.o.relief.mode === 'mouth' ? 'Bouche de grotte' : ed.o.relief.mode === 'canyon' ? 'Point de canyon' : ed.o.relief.mode === 'down' ? 'Creuser' : 'Monter le relief');
    }
  }

  /* ---------- clavier */
  const TOOL_BY_CODE = Object.fromEntries(TOOLS.map((t) => [t.code || 'Digit' + t.key, t.id]));
  /**
   * Choisit l'outil courant et rafraîchit les calques et le panneau.
   * @param {string} id identifiant de l'outil
   */
  function setTool(id) { ed.tool = id; ed.drag = null; ed.pending = null; refreshOverlay(); refreshPanel(); updateGhost(); updateStatus(); }
  /**
   * Raccourcis clavier de l'éditeur (outils 1 à 8, annuler, rétablir, supprimer, dupliquer, rotation).
   * @param {KeyboardEvent} e évènement clavier
   * @returns {boolean} vrai si la touche a été utilisée
   */
  function key(e) {
    if (!ed.on) return false;
    const tag = e.target && /** @type {HTMLElement} */ (e.target).tagName, typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
    const k = (e.key || '').toLowerCase(), mod = e.ctrlKey || e.metaKey;
    if (mod) {
      if (k === 'z') { if (typing) return false; e.shiftKey ? redo() : undo(); return true; }
      if (k === 'y') { if (typing) return false; redo(); return true; }
      if (k === 's') { save(false); return true; }
      if (k === 'd') { if (typing) return false; dupSel(); return true; }
      if (k === 'enter') { testLevel(); return true; }
      return false;
    }
    if (e.altKey) return false;
    if (typing) { if (e.code === 'Escape') { /** @type {HTMLElement} */ (e.target).blur(); return true; } return false; }
    if (TOOL_BY_CODE[e.code]) { setTool(TOOL_BY_CODE[e.code]); return true; }
    const nudge = e.shiftKey && ed.sel && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.code);
    if (nudge) { const p = getPos(ed.sel), st = ed.grid; setPos(ed.sel, p.x + (e.code === 'ArrowRight' ? st : e.code === 'ArrowLeft' ? -st : 0), p.z + (e.code === 'ArrowDown' ? st : e.code === 'ArrowUp' ? -st : 0)); commit('Déplacer'); return true; }
    if (e.code === 'ArrowUp' || e.code === 'KeyW') { api.pan(1, 0); return true; }
    if (e.code === 'ArrowDown' || e.code === 'KeyS') { api.pan(-1, 0); return true; }
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') { api.pan(0, -1); return true; }
    if (e.code === 'ArrowRight' || e.code === 'KeyD') { api.pan(0, 1); return true; }
    if (e.code === 'KeyQ') { api.rotate(1); return true; }
    if (e.code === 'KeyE') { api.rotate(-1); return true; }
    if (k === 'r') { rotateSel(e.shiftKey ? -Math.PI / 12 : Math.PI / 12); return true; }
    if (k === '+' || k === '=' || e.code === 'NumpadAdd') { ed.sel ? scaleSel(1.1) : api.zoom(1 / 1.1); return true; }
    if (k === '-' || k === '_' || e.code === 'NumpadSubtract') { ed.sel ? scaleSel(1 / 1.1) : api.zoom(1.1); return true; }
    if (k === 'g') { ed.layers.grid = !ed.layers.grid; refreshOverlay(); refreshPanel(); updateGhost(); return true; }
    if (e.code === 'Delete') { removeSel(); return true; }
    if (e.code === 'Backspace') {
      if (ed.tool === 'patrol' && ed.sel && (ed.sel.kind === 'enemy' || ed.sel.kind === 'npc')) { const en = ed.sel.kind === 'npc' ? ed.L.npcs[ed.sel.i] : ed.L.enemies[ed.sel.i]; if (en.k !== 'globe' && !fixedPt(en.k) && en.pts.length > 1) { en.pts.pop(); ed.sel.wp = en.pts.length - 1; commit('Retirer un point'); } return true; }
      removeSel(); return true;
    }
    if (e.code === 'Escape') {
      if (ed.drag) { pointer('cancel', e); return true; }
      if (ed.tool !== 'select') { setTool('select'); return true; }
      if (ed.sel) { select(null); return true; }
      quit(); return true;
    }
    return false;
  }

  /**
   * Charge un niveau dans l'éditeur et remet à zéro historique, sélection et outil.
   * @param {any} L niveau
   * @param {string} [slotId] emplacement d'enregistrement, ou null
   */
  function loadInto(L, slotId) {
    ed.L = clone(L); ed.slotId = slotId || null; ed.sel = null; ed.drag = null; ed.tool = 'select';
    ed.hist = [{ s: snapshot(), label: 'Ouverture' }]; ed.hi = 0; ed.savedStr = snapshot();
    api.rebuild(clone(ed.L), { keepCam: false }); ed.baseStr = baseOf(); api.focus(ed.L.start.x, ed.L.start.z); refreshOverlay(); revalidate(); refreshPanel(); updateTop(); updateStatus();
  }
  /**
   * Enregistre le niveau dans le navigateur, dans son emplacement ou dans un nouveau.
   * @param {boolean} asNew vrai pour créer un nouvel emplacement
   */
  function save(asNew) {
    ed.L.name = (ed.L.name || '').trim() || 'Niveau sans nom';
    const r = api.save(ed.L, asNew ? null : ed.slotId);
    if (!r.ok) { api.toast(r.error, false); return; }
    ed.slotId = r.id; ed.savedStr = snapshot(); api.toast('Niveau « ' + ed.L.name + ' » enregistré dans ce navigateur', true); refreshPanel(); updateTop();
  }
  /**
   * Bouton à double clic de confirmation : le premier clic arme (texte d'avertissement), le second, dans les 3,5 secondes, exécute.
   * @param {string} id identifiant du bouton
   * @param {Function} fn action à confirmer
   * @param {string} label texte du bouton armé
   * @param {HTMLElement} btn bouton
   */
  const armed = (id, fn, label, btn) => { if (ed.armed[id]) { clearTimeout(ed.armed[id]); ed.armed[id] = 0; btn.textContent = btn.dataset.l; btn.classList.remove('arm'); fn(); return; } btn.dataset.l = btn.textContent; btn.textContent = label; btn.classList.add('arm'); ed.armed[id] = setTimeout(() => { ed.armed[id] = 0; btn.textContent = btn.dataset.l; btn.classList.remove('arm'); }, 3500); };
  /**
   * Lance une partie d'essai sur une copie du niveau.
   */
  function testLevel() { ed.L.name = (ed.L.name || '').trim() || 'Niveau sans nom'; api.test(clone(ed.L)); }
  /**
   * Quitte l'éditeur, après confirmation s'il y a des modifications non enregistrées.
   */
  function quit() { if (!dirty()) { api.exit(); return; } api.toast('Modifications non enregistrées : cliquez sur Quitter pour confirmer', false); const b = $q('#ed-quit'); if (b) armed('quit', () => api.exit(), 'Quitter sans enregistrer ?', b); }

  /* ---------- vue 3D : calques, curseur, sélection */
  const ov = new THREE.Group(); ov.renderOrder = 30; ov.visible = false; api.scene.add(ov);
  const ghost = new THREE.Group(); ghost.visible = false; ov.add(ghost);
  const ringGeo = new THREE.RingGeometry(0.94, 1, 72).rotateX(-Math.PI / 2);
  /**
   * Matériau de trait ou de disque des calques : couleur et opacité, sans test de profondeur.
   * @param {number} c couleur
   * @param {number} [op] opacité
   * @returns {THREE.MeshBasicMaterial}
   */
  const gMat = (c, op = 0.9) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: op, depthTest: false, depthWrite: false, side: THREE.DoubleSide });
  const ghostRing = new THREE.Mesh(ringGeo, gMat(0xffffff, 0.95)); ghostRing.renderOrder = 40; ghost.add(ghostRing);
  const ghostDot = new THREE.Mesh(new THREE.CircleGeometry(0.35, 16).rotateX(-Math.PI / 2), gMat(0xffffff, 0.95)); ghostDot.renderOrder = 40; ghost.add(ghostDot);
  const gridGeo = new THREE.BufferGeometry(), GN = 12, GM = 6, gridLines = new THREE.LineSegments(gridGeo, new THREE.LineBasicMaterial({ color: 0xcdf3ff, transparent: true, opacity: 0.2, depthTest: false })); gridLines.renderOrder = 18; gridLines.frustumCulled = false; ov.add(gridLines);
  const selRing = new THREE.Mesh(ringGeo, gMat(0xffffff, 1)); selRing.renderOrder = 41; selRing.visible = false; ov.add(selRing);
  let dyn = [];
  /**
   * Cadre filaire d'un mur (sol, sommet et quatre arêtes) : montre l'épaisseur et la hauteur avant et après la pose.
   * @param {number} color couleur
   * @returns {THREE.LineSegments}
   */
  const mkBox = (color) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(24 * 3), 3)); const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.95, depthTest: false })); l.renderOrder = 40; l.frustumCulled = false; l.visible = false; ov.add(l); return l; };
  const wallPrev = mkBox(0x7dffb0), wallSel = mkBox(0xffffff);
  /**
   * Place le cadre d'un mur entre deux points, avec son épaisseur et sa hauteur au dessus du relief.
   * @param {THREE.LineSegments} l cadre créé par mkBox
   * @param {number} ax début
   * @param {number} az début
   * @param {number} bx fin
   * @param {number} bz fin
   * @param {number} w épaisseur
   * @param {number} h hauteur
   */
  function setBox(l, ax, az, bx, bz, w, h) {
    const len = Math.hypot(bx - ax, bz - az) || 1, nx = -(bz - az) / len * w / 2, nz = (bx - ax) / len * w / 2, y0 = Math.min(H(ax, az), H(bx, bz)) + 0.3, y1 = H((ax + bx) / 2, (az + bz) / 2) + h;
    const c = [[ax + nx, az + nz], [bx + nx, bz + nz], [bx - nx, bz - nz], [ax - nx, az - nz]], v = [];
    for (let i = 0; i < 4; i++) { const a = c[i], b = c[(i + 1) % 4]; v.push(a[0], y0, a[1], b[0], y0, b[1], a[0], y1, a[1], b[0], y1, b[1], a[0], y0, a[1], a[0], y1, a[1]); }
    l.geometry.attributes.position.array.set(v); l.geometry.attributes.position.needsUpdate = true; l.visible = true;
  }
  /**
   * Matériau de ligne des calques : couleur et opacité, sans test de profondeur.
   * @param {number} c couleur
   * @param {number} [op] opacité
   * @returns {THREE.LineBasicMaterial}
   */
  const lineMat = (c, op = 0.9) => new THREE.LineBasicMaterial({ color: c, transparent: true, opacity: op, depthTest: false });
  /**
   * Ajoute une ligne (trajet de patrouille, canyon) au calque dynamique.
   * @param {THREE.Vector3[]} pts points
   * @param {number} color couleur
   * @param {number} op opacité
   * @param {boolean} loop vrai pour fermer la ligne
   * @param {number} [order] ordre de dessin
   * @returns {THREE.Line}
   */
  function addLine(pts, color, op, loop, order = 20) {
    const g = new THREE.BufferGeometry().setFromPoints(pts), l = loop ? new THREE.LineLoop(g, lineMat(color, op)) : new THREE.Line(g, lineMat(color, op)); l.renderOrder = order; l.frustumCulled = false; ov.add(l); dyn.push(l); return l;
  }
  /**
   * Ajoute un cercle posé sur le relief au calque dynamique.
   * @param {number} x centre
   * @param {number} z centre
   * @param {number} r rayon
   * @param {number} color couleur
   * @param {number} [op] opacité
   * @param {number} [lift] hauteur au dessus du sol
   * @returns {THREE.Line}
   */
  function circle(x, z, r, color, op = 0.85, lift = 0.35) {
    const n = clamp(Math.round(r * 5), 28, 90), pts = [];
    for (let i = 0; i < n; i++) { const a = i / n * TAU, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r; pts.push(new THREE.Vector3(px, H(px, pz) + lift, pz)); }
    return addLine(pts, color, op, true);
  }
  /**
   * Trace une ellipse posée sur le relief : centre, demi axes, rotation dans le plan du sol.
   * @param {number} x centre
   * @param {number} z centre
   * @param {number} rx demi axe le long de la direction yaw
   * @param {number} rz demi axe perpendiculaire
   * @param {number} yaw rotation en radians
   * @param {number} color couleur
   * @param {number} [op] opacité
   * @returns {THREE.Line}
   */
  function ellipse(x, z, rx, rz, yaw, color, op = 0.85) {
    const n = clamp(Math.round(Math.max(rx, rz) * 4), 36, 120), c = Math.cos(yaw), s = Math.sin(yaw), pts = [];
    for (let i = 0; i < n; i++) { const a = i / n * TAU, u = Math.cos(a) * rx, v = Math.sin(a) * rz, px = x + u * c - v * s, pz = z + u * s + v * c; pts.push(new THREE.Vector3(px, H(px, pz) + 0.8, pz)); }
    return addLine(pts, color, op, true, 8);
  }
  /**
   * Passe la carte en grotte : trois salles reliées par deux passages, avec une entrée sur le bord gauche (départ) et une sortie sur le bord droit (épave).
   * @param {any} L niveau en cours d'édition
   */
  function makeCave(L) {
    const h = L.half, R = (v) => r2(clamp(v, ROOM_RANGES.r[0], ROOM_RANGES.r[1]));
    const rooms = [[-0.5 * h, 0.1 * h, R(0.3 * h), R(0.26 * h), 0.3], [0.05 * h, -0.15 * h, R(0.28 * h), R(0.24 * h), -0.2], [0.55 * h, 0.1 * h, R(0.26 * h), R(0.24 * h), 0.5]].map((r) => r.map(r2));
    L.terrain.cave.rooms = rooms; L.terrain.cave.passages = [[rooms[0][0], rooms[0][1], rooms[1][0], rooms[1][1], 8], [rooms[1][0], rooms[1][1], rooms[2][0], rooms[2][1], 8]];
    // une bouche à chaque bout : l'entrée à gauche, la sortie à droite
    L.terrain.cave.mouths = [[-h, rooms[0][1], r2(-Math.PI / 2), 15], [h, rooms[2][1], r2(Math.PI / 2), 15]];
    L.terrain.cave.passages.push([rooms[0][0], rooms[0][1], -h, rooms[0][1], 12], [rooms[2][0], rooms[2][1], h, rooms[2][1], 12]);
    L.start = { x: r2(-h + 18), z: r2(rooms[0][1]) }; L.objective = { x: r2(h - 11), z: r2(rooms[2][1]) };
  }
  /**
   * Ajoute un disque plein posé sur le relief au calque dynamique.
   * @param {number} x centre
   * @param {number} z centre
   * @param {number} r rayon
   * @param {number} color couleur
   * @param {number} [op] opacité
   * @returns {THREE.Mesh}
   */
  function disc(x, z, r, color, op = 0.9) { const m = new THREE.Mesh(ringGeo, gMat(color, op)); m.scale.set(r, 1, r); m.position.set(x, H(x, z) + 0.45, z); m.renderOrder = 22; ov.add(m); dyn.push(m); return m; }
  /**
   * Ajoute un point plein posé sur le relief au calque dynamique.
   * @param {number} x centre
   * @param {number} z centre
   * @param {number} r rayon
   * @param {number} color couleur
   * @param {number} [op] opacité
   * @returns {THREE.Mesh}
   */
  function dot(x, z, r, color, op = 0.95) { const m = new THREE.Mesh(new THREE.CircleGeometry(r, 14).rotateX(-Math.PI / 2), gMat(color, op)); m.position.set(x, H(x, z) + 0.5, z); m.renderOrder = 23; ov.add(m); dyn.push(m); return m; }
  /**
   * Reconstruit tous les calques en 3D : objets, zones, gardes et patrouilles, sonars, déclencheurs, relief, départ et objectif, sélection.
   */
  function refreshOverlay() {
    dyn.forEach((o) => { ov.remove(o); if (o.geometry && o.geometry !== ringGeo) o.geometry.dispose(); if (o.material) o.material.dispose(); }); dyn = [];
    if (!ed.L) return;
    const L = ed.L, lay = ed.layers, T = ed.tool, showZ = lay.zones || T === 'zone', showR = lay.relief || T === 'relief', showT = lay.triggers || T === 'trigger';
    // départ et objectif
    disc(L.start.x, L.start.z, 2.4, 0x7dffb0); dot(L.start.x, L.start.z, 0.6, 0x7dffb0);
    disc(L.objective.x, L.objective.z, 6.5, 0xffd25a, 0.6); circle(L.objective.x, L.objective.z, 7, 0xffd25a, 0.5);
    // patrouilles
    L.enemies.forEach((e, i) => {
      const col = ENEMY_COL[e.k], sel = ed.sel && ed.sel.kind === 'enemy' && ed.sel.i === i;
      if (lay.paths || sel || T === 'patrol') {
        if (e.pts.length > 1) addLine(e.pts.map((p) => new THREE.Vector3(p[0], H(p[0], p[1]) + 0.6, p[1])), col, sel ? 1 : 0.55, true, sel ? 25 : 20);
      }
      e.pts.forEach((p, w) => { const m = dot(p[0], p[1], w === 0 ? 1.1 : 0.7, col); if (w === 0) disc(p[0], p[1], 1.6, col, 0.9); });
      if (e.k === 'globe') { const p = e.pts[0], h = e.heading || 0; addLine([new THREE.Vector3(p[0], H(p[0], p[1]) + 0.7, p[1]), new THREE.Vector3(p[0] + Math.sin(h) * 4, H(p[0], p[1]) + 0.7, p[1] + Math.cos(h) * 4)], col, 0.9, false, 26); }
    });
    // PNJ : un repère à leur départ ; leur trajectoire n'apparaît que lorsqu'on les choisit
    L.npcs.forEach((n, i) => {
      const col = NPC_COL[n.k], sel = !!ed.sel && ed.sel.kind === 'npc' && ed.sel.i === i;
      if (sel && n.pts.length > 1) addLine(n.pts.map((p) => new THREE.Vector3(p[0], H(p[0], p[1]) + 0.6, p[1])), col, 1, true, 25);
      if (sel && n.k === 'hippo') circle(n.pts[0][0], n.pts[0][1], 3, col, 0.8);
      if (sel) n.pts.forEach((p, w) => dot(p[0], p[1], w === 0 ? 1.1 : 0.7, col));
      disc(n.pts[0][0], n.pts[0][1], sel ? 1.6 : 1.1, col, sel ? 0.9 : 0.55);
    });
    L.sonars.forEach(([x, z]) => { disc(x, z, 1.6, ENEMY_COL.sonar, 0.9); dot(x, z, 0.8, ENEMY_COL.sonar); });
    L.vents.forEach(([x, z]) => dot(x, z, 1.0, 0xff8a3a));
    if (ed.view.prop) (L.props || []).forEach((p) => {
      const col = PROP_COL[p.k];
      if (p.k === 'herse') { addLine([new THREE.Vector3(p.x, H(p.x, p.z) + 1.2, p.z), new THREE.Vector3(p.x2, H(p.x2, p.z2) + 1.2, p.z2)], col, 0.95, false, 24); disc(p.x, p.z, 1.3, col, 0.9); disc(p.x2, p.z2, 1.3, col, 0.9); if (p.full) circle((p.x + p.x2) / 2, (p.z + p.z2) / 2, 2.4, col, 0.9); }
      else { disc(p.x, p.z, 1.5, col, 0.9); dot(p.x, p.z, 0.7, col); if (p.lv) circle(p.x, p.z, 2.4, col, 0.7); }
    });
    (L.spawns || []).forEach((e) => { const sel = !!ed.sel && ed.sel.kind === 'spawn' && L.spawns[ed.sel.i] === e; disc(e.x, e.z, 1.8, 0xb86bff, 0.95); dot(e.x, e.z, 0.8, 0xb86bff); if (sel || ed.tool === 'spawn') circle(e.x, e.z, ALERT_COST.minDist, 0xb86bff, 0.5); });
    if (ed.view.heroes) (L.heroStarts || []).forEach((e) => { const col = HERO_COL[e.k]; disc(e.x, e.z, 1.8, col, 0.95); dot(e.x, e.z, 0.8, col); if (e.locked) circle(e.x, e.z, 3, col, 0.9); });
    if ((T === 'prop' && ed.pending) ) { disc(ed.pending[0], ed.pending[1], 2, PROP_COL.herse, 0.95); dot(ed.pending[0], ed.pending[1], 0.9, PROP_COL.herse); }
    if (showT) L.triggers.forEach((t) => { circle(t.x, t.z, t.r, TRIG_COL[t.t], 0.9); dot(t.x, t.z, 0.8, TRIG_COL[t.t]); });
    if (showZ) ZONE_KINDS.forEach((k) => L.zones[k].forEach((z) => circle(z[0], z[1], z[2], ZONE_COL[k], 0.35 + 0.55 * z[3])));
    if (showR) {
      L.terrain.reefs.forEach((r) => { circle(r[0], r[1], r[2], 0xffd166, 0.8); circle(r[0], r[1], r[3], 0xffd166, 0.25); });
      L.terrain.bumps.forEach((b) => { if (b[4] > 0) { circle(b[0], b[1], b[2], 0xff2d2d, 0.95); circle(b[0], b[1], b[2] * 0.6, 0xff2d2d, 0.4); } else circle(b[0], b[1], b[2], b[3] >= 0 ? 0x7dffb0 : 0xff7a6a, 0.75); });
      if (L.terrain.canyon.length) addLine(L.terrain.canyon.map((p) => new THREE.Vector3(p[0], H(p[0], p[1]) + 0.8, p[1])), 0x6fe3ff, 0.9, false, 24);
      L.terrain.canyon.forEach((p) => dot(p[0], p[1], 1.0, 0x6fe3ff));
    }
    // grotte : contour des salles et bords des passages
    if (caveOn(L)) {
      const col = 0xe6d6ff;
      L.terrain.cave.rooms.forEach((r) => ellipse(r[0], r[1], r[2], r[3], r[4], col, 0.8));
      L.terrain.cave.passages.forEach((p) => {
        const dx = p[2] - p[0], dz = p[3] - p[1], len = Math.hypot(dx, dz) || 1, nx = -dz / len * p[4] / 2, nz = dx / len * p[4] / 2, n = Math.ceil(len / 4) + 1;
        [[0, 0.55], [1, 0.8], [-1, 0.8]].forEach(([k, op]) => { const pts = []; for (let i = 0; i < n; i++) { const t = i / (n - 1), x = p[0] + dx * t + nx * k, z = p[1] + dz * t + nz * k; pts.push(new THREE.Vector3(x, H(x, z) + 0.8, z)); } addLine(pts, col, op, false, 8); });
      });
      L.terrain.cave.mouths.forEach((m) => {
        const g = mouthGeom(m), nx = -g.dz, nz = g.dx, mc = 0x8be9ff;
        [[0, 24, g.w / 2], [24, 48, g.w * 0.75]].forEach(([a, b, hw]) => [1, -1].forEach((k) => { const pts = []; for (let i = 0; i <= 6; i++) { const t = a + (b - a) * i / 6, x = g.x + g.dx * t + nx * hw * k, z = g.z + g.dz * t + nz * hw * k; pts.push(new THREE.Vector3(x, H(x, z) + 0.8, z)); } addLine(pts, mc, 0.85, false, 8); }));
        addLine([new THREE.Vector3(g.x - nx * g.w / 2, H(g.x, g.z) + 0.8, g.z - nz * g.w / 2), new THREE.Vector3(g.x + nx * g.w / 2, H(g.x, g.z) + 0.8, g.z + nz * g.w / 2)], mc, 0.95, false, 8); dot(g.x, g.z, 1.3, mc);
      });
      if (ed.pending) { disc(ed.pending[0], ed.pending[1], 2.2, col, 0.9); dot(ed.pending[0], ed.pending[1], 0.9, col); }
    }
    L.terrain.faults.forEach((f) => { const g = faultGeom(f); addLine([new THREE.Vector3(g.x, H(g.x, g.z) + 0.8, g.z), new THREE.Vector3(g.ex, H(g.ex, g.ez) + 0.8, g.ez)], 0xffa94d, 0.95, false, 8); circle(g.ex, g.ez, g.cr, 0xffa94d, 0.85); dot(g.x, g.z, 1.2, 0xffa94d); });
    if (ed.drag && ed.drag.stamps) ed.drag.stamps.forEach((b) => circle(b[0], b[1], b[2], 0xffffff, 0.9));
    L.objects.forEach((o) => { if (o.t === 'toit') { const y = o.y + ROOF.th, a = o.x - o.w / 2, b = o.x + o.w / 2, c0 = o.z - o.d / 2, d0 = o.z + o.d / 2; addLine([new THREE.Vector3(a, y, c0), new THREE.Vector3(b, y, c0), new THREE.Vector3(b, y, d0), new THREE.Vector3(a, y, d0)], 0xffd25a, 0.9, true, 8); } });
    // mur sélectionné : cadre du volume et poignées aux deux bouts ; départ d'un mur en cours de pose
    const sw = ed.sel && ed.sel.kind === 'object' ? L.objects[ed.sel.i] : null;
    if (sw && sw.t === 'wall') { setBox(wallSel, sw.ax, sw.az, sw.bx, sw.bz, sw.w, sw.h); disc(sw.ax, sw.az, 1.6, 0x7dffb0); disc(sw.bx, sw.bz, 1.6, 0x7dffb0); } else wallSel.visible = false;
    if (T === 'wall' && ed.pending) { disc(ed.pending[0], ed.pending[1], 2, 0x7dffb0, 0.95); dot(ed.pending[0], ed.pending[1], 0.9, 0x7dffb0); }
    // zone d'effet de l'objet sélectionné
    const s = ed.sel;
    if (s && sw && sw.t === 'wall') selRing.visible = false;
    else if (s) {
      const p = getPos(s); if (p) { selRing.visible = true; const r = Math.max(radiusOf(s), 1.6); selRing.scale.set(r + 0.8, 1, r + 0.8); selRing.position.set(p.x, H(p.x, p.z) + 0.6, p.z); } else selRing.visible = false;
    } else selRing.visible = false;
    updateGrid();
  }
  /**
   * Dessine la grille d'aimantation autour du curseur.
   */
  function updateGrid() {
    gridLines.visible = ed.on && ed.layers.grid && !!ed.hover && ed.tool !== 'relief' || (ed.layers.grid && ed.tool === 'relief' && !!ed.hover);
    if (!gridLines.visible) return;
    const st = ed.grid, cx = Math.round(ed.hover.x / st) * st, cz = Math.round(ed.hover.z / st) * st, v = [];
    /** Ajoute un sommet de la grille au sol, posé sur le relief (x, hauteur du terrain plus 0,3, z). */
    const add = (x, z) => v.push(x, H(x, z) + 0.3, z);
    for (let i = -GN; i <= GN; i++) {
      for (let m = 0; m < GM; m++) {
        const a = -GN + m * (2 * GN / GM), b = a + 2 * GN / GM;
        add(cx + i * st, cz + a * st); add(cx + i * st, cz + b * st); add(cx + a * st, cz + i * st); add(cx + b * st, cz + i * st);
      }
    }
    gridGeo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); gridGeo.computeBoundingSphere();
  }
  /**
   * Montre le curseur : anneau de la taille de l'outil, couleur selon l'outil, point central.
   */
  function updateGhost() {
    const h = ed.hover; if (!h || !ed.on || ed.paused) { ghost.visible = false; updateGrid(); return; }
    const t = ed.tool, o = ed.o[t]; let r = 0, col = 0xffffff;
    if (t === 'relief') { r = o.r; col = o.mode === 'down' ? 0xff7a6a : o.mode === 'erase' ? 0xffd166 : o.mode === 'canyon' ? 0x6fe3ff : o.mode === 'fault' ? 0xffa94d : o.mode === 'room' || o.mode === 'passage' ? 0xc9a8ff : o.mode === 'mouth' ? 0x8be9ff : o.mode === 'up' && o.imp ? 0xff2d2d : 0x7dffb0; if (o.mode === 'mouth') r = 8; if (o.mode === 'fault') r = 3; if (o.mode === 'room') r = 12; if (o.mode === 'passage') r = 3; }
    else if (t === 'object') { r = o.kind === 'pillar' ? 2 : o.kind === 'bommie' ? 2.2 : o.kind === 'hazard' ? 6 : o.kind === 'arch' ? 4.3 : o.kind === 'toit' ? 8 : 1.2; col = o.kind === 'hazard' ? 0xff5a4a : 0xcfe8ff; }
    else if (t === 'wall') { r = o.w / 2; col = 0x7dffb0; }
    else if (t === 'prop') { r = 1.8; col = PROP_COL[o.kind]; }
    else if (t === 'hstart') { r = 2.2; col = HERO_COL[o.hero]; }
    else if (t === 'spawn') { r = ALERT_COST.minDist; col = 0xb86bff; }
    else if (t === 'zone') { r = o.r; col = ZONE_COL[o.kind]; }
    else if (t === 'enemy' && NPC_NAMES[o.kind]) { r = 2; col = NPC_COL[o.kind]; }
    else if (t === 'enemy') { const inf = o.kind === 'sonar' ? { range: 5 } : api.enemyInfo(o.kind); r = o.kind === 'sonar' ? 5 : ((fixedLevelOf(o.kind) ?? o.lv) >= 2 ? inf.sph : inf.range); col = ENEMY_COL[o.kind]; }
    else if (t === 'trigger') { r = o.r; col = TRIG_COL[o.type]; }
    else if (t === 'mark') { r = o.which === 'start' ? 2.4 : 7; col = o.which === 'start' ? 0x7dffb0 : 0xffd25a; }
    else if (t === 'patrol') { r = 0.9; col = 0xffffff; }
    const x = h.sx, z = h.sz; ghost.visible = true; ghostRing.visible = r > 0; ghostRing.scale.set(Math.max(r, 0.1), 1, Math.max(r, 0.1)); ghostRing.material.color.set(col); ghostDot.material.color.set(col);
    const y = H(x, z) + 0.5; ghostRing.position.set(x, y, z); ghostDot.position.set(x, y, z);
    if (t === 'wall' && ed.pending) setBox(wallPrev, ed.pending[0], ed.pending[1], clamp(x, -half(), half()), clamp(z, -half(), half()), o.w, o.h); else wallPrev.visible = false;
    updateGrid();
  }

  /* ---------- interface */
  const $q = (s) => root.querySelector(s);
  const left = el('div'); left.id = 'ed-left'; const right = el('div'); right.id = 'ed-right'; const topb = el('div'); topb.id = 'ed-top'; const status = el('div'); status.id = 'ed-status';
  root.append(topb, left, right, status);
  /**
   * Bouton de l'éditeur.
   * @param {string} label texte
   * @param {string} [cls] classes CSS
   * @param {() => void} [fn] action au clic
   * @param {string} [title] info-bulle
   * @returns {HTMLButtonElement}
   */
  function btn(label, cls, fn, title) { const b = el('button', cls || 'sb', label); if (title) b.title = title; if (fn) b.addEventListener('click', fn); return b; }
  /**
   * Met à jour la barre du haut : nom du niveau, annuler et rétablir, état d'enregistrement.
   */
  function updateTop() {
    topb.innerHTML = '';
    const u = btn('Annuler', 'sb', undo, 'Ctrl + Z'), r = btn('Rétablir', 'sb', redo, 'Ctrl + Y'); u.disabled = ed.hi <= 0; r.disabled = ed.hi >= ed.hist.length - 1;
    const g = btn('Grille : ' + (ed.layers.grid ? ed.grid + ' m' : 'masquée'), 'sb' + (ed.layers.grid ? ' on' : ''), () => { ed.layers.grid = !ed.layers.grid; refreshOverlay(); updateGhost(); updateTop(); }, 'Touche G');
    const sn = btn('Aimant : ' + (ed.snap ? 'oui' : 'non'), 'sb' + (ed.snap ? ' on' : ''), () => { ed.snap = !ed.snap; updateTop(); updateStatus(); }, 'Alt : sans aimantation le temps du clic');
    const gs = el('select', 'sel'); [1, 2, 5, 10].forEach((v) => { const o = el('option', '', v + ' m'); o.value = String(v); if (v === ed.grid) o.selected = true; gs.appendChild(o); }); gs.setAttribute('aria-label', 'Pas de la grille'); gs.addEventListener('change', () => { ed.grid = +gs.value; refreshOverlay(); updateGhost(); updateTop(); });
    const t = btn('Tester', 'sb go', testLevel, 'Ctrl + Entrée'), q = btn('Quitter', 'sb', quit); q.id = 'ed-quit';
    const nm = el('span', 'nm'); nm.textContent = (ed.L ? ed.L.name : '') + (dirty() ? ' (modifié)' : ''); nm.title = ed.slotId ? 'Enregistré dans ce navigateur' : 'Pas encore enregistré';
    // historique : revenir en un clic à n'importe quelle étape (un trait de pinceau, un glissement ou une pose comptent pour une seule étape)
    const hs = el('select', 'sel'); hs.id = 'ed-hist'; hs.setAttribute('aria-label', 'Historique des actions'); hs.title = 'Historique : revenir à une étape';
    ed.hist.forEach((h, i) => { const o = new Option((i === ed.hi ? '> ' : '') + (i + 1) + '. ' + h.label, String(i)); hs.appendChild(o); }); hs.value = String(ed.hi);
    hs.addEventListener('change', () => { const to = +hs.value; if (to !== ed.hi) { ed.hi = to; restore(); api.toast('Retour à l\'étape ' + (to + 1) + ' : ' + ed.hist[to].label, true); } });
    topb.append(nm, u, r, hs, g, gs, sn, t, q);
  }
  /**
   * Met à jour la barre d'état : aide de l'outil courant, puis position et hauteur du relief sous le curseur.
   */
  function updateStatus() {
    const t = TOOLS.find((x) => x.id === ed.tool), h = ed.hover;
    status.textContent = t.hint + (h ? '   |   x ' + Math.round(h.sx) + '  z ' + Math.round(h.sz) + '  relief ' + H(h.sx, h.sz).toFixed(1) : '');
  }
  /**
   * Reconstruit les panneaux : outils et calques à gauche ; à droite options de l'outil, propriétés, niveau, validation et fichier.
   * @param {boolean} [light] vrai pour ne reconstruire que les propriétés de l'élément sélectionné
   */
  function refreshPanel(light) {
    if (!ed.L) return;
    if (light) { const p = /** @type {HTMLElement|null} */ (right.querySelector('.props')); if (p && ed.sel) buildProps(p); return; }
    left.innerHTML = '';
    TOOLS.forEach((t) => { const b = el('button', 'tl' + (ed.tool === t.id ? ' on' : ''), '<span>' + t.name + '</span><i>' + t.key + '</i>'); b.addEventListener('click', () => setTool(t.id)); left.appendChild(b); });
    const lay = el('div', 'lay'); lay.appendChild(el('h4', '', 'Affichage'));
    [['paths', 'Patrouilles'], ['zones', 'Zones de décor'], ['relief', 'Relief et canyon'], ['triggers', 'Déclencheurs']].forEach(([k, n]) => { const l = el('label', ''); const c = el('input'); c.type = 'checkbox'; c.checked = ed.layers[k]; c.addEventListener('change', () => { ed.layers[k] = c.checked; refreshOverlay(); }); l.append(c, document.createTextNode(' ' + n)); lay.appendChild(l); });
    lay.appendChild(el('h4', '', 'Objets et personnages'));
    [['heroes', 'Héros'], ['npcs', 'PNJ'], ['guards', 'Gardes'], ['coral', 'Coraux'], ['hazard', 'Coraux dangereux'], ['pillar', 'Piliers'], ['arch', 'Arches'], ['wall', 'Murs'], ['prop', 'Interactifs']].forEach(([k, n]) => {
      const l = el('label', ''), c = el('input'); c.type = 'checkbox'; c.checked = ed.view[k]; c.dataset.view = k;
      c.addEventListener('change', () => { ed.view[k] = c.checked; api.setView({ [k]: c.checked }); }); l.append(c, document.createTextNode(' ' + n)); lay.appendChild(l);
    });
    lay.appendChild(el('h4', '', 'Qualité'));
    const qs = el('select'); qs.setAttribute('aria-label', 'Qualité d\'affichage'); api.qualityNames().forEach((n, i) => qs.appendChild(new Option(n, String(i)))); qs.value = String(api.quality());
    qs.addEventListener('change', () => { api.setQuality(+qs.value); }); lay.appendChild(qs);
    left.appendChild(lay);
    right.innerHTML = '';
    const tool = el('section'); tool.appendChild(el('h3', '', TOOLS.find((t) => t.id === ed.tool).name)); buildToolOpts(tool); right.appendChild(tool);
    const props = el('section', 'props'); buildProps(props); right.appendChild(props);
    right.appendChild(buildLevel()); right.appendChild(buildEvents()); right.appendChild(buildScenes()); right.appendChild(buildSteps()); right.appendChild(buildValid()); right.appendChild(buildFile());
    updateTop(); updateStatus();
  }
  /**
   * Rangée de boutons à choix unique.
   * @param {any[][]} items paires [valeur, texte]
   * @param {any} cur valeur courante
   * @param {(v:any)=>void} fn appelée au choix
   * @returns {HTMLElement}
   */
  const seg = (items, cur, fn) => { const w = el('div', 'seg3'); items.forEach(([v, n]) => { const b = el('button', 'sb' + (cur === v ? ' on' : ''), n); b.addEventListener('click', () => fn(v)); w.appendChild(b); }); return w; };
  /**
   * Curseur numérique avec libellé et valeur affichée.
   * @param {string} label libellé
   * @param {number} v valeur
   * @param {number} min minimum
   * @param {number} max maximum
   * @param {number} step pas
   * @param {(v:number)=>string} fmt affichage de la valeur
   * @param {(v:number)=>void} fn appelée au changement
   * @returns {HTMLElement}
   */
  const range = (label, v, min, max, step, fmt, fn) => { const r = el('div', 'rw'), i = el('input'); i.type = 'range'; i.min = String(min); i.max = String(max); i.step = String(step); i.value = String(v); const o = el('span', 'gv', fmt(v)); i.addEventListener('input', () => { o.textContent = fmt(+i.value); }); i.addEventListener('change', () => fn(+i.value)); r.append(el('label', '', label), i, o); return r; };
  /**
   * Construit les options de l'outil courant (pinceau, type d'objet, zone, ennemi, déclencheur, repère).
   * @param {HTMLElement} box conteneur
   */
  function buildToolOpts(box) {
    const t = ed.tool, o = ed.o[t], re = () => { refreshPanel(); updateGhost(); };
    if (t === 'relief') {
      box.append(seg([['up', 'Monter'], ['down', 'Creuser'], ['erase', 'Effacer'], ['canyon', 'Canyon'], ['fault', 'Faille'], ['room', 'Salle'], ['passage', 'Passage'], ['mouth', 'Bouche']], o.mode, (v) => { o.mode = v; ed.pending = null; re(); }));
      if (o.mode === 'up') box.append(el('div', 'rw', '<label>Type</label>')), box.lastChild.appendChild(seg([[0, 'Franchissable'], [1, 'Infranchissable']], o.imp, (v) => { o.imp = +v; re(); }));
      if (o.mode === 'canyon') box.append(range('Profondeur du canyon', ed.L.terrain.canyonDepth, CANYON_DEPTH_RANGE[0], CANYON_DEPTH_RANGE[1], 1, (v) => v + ' m', (v) => { ed.L.terrain.canyonDepth = r2(v); commit('Profondeur du canyon'); }));
      if (o.mode !== 'canyon' && o.mode !== 'fault' && o.mode !== 'room' && o.mode !== 'passage' && o.mode !== 'mouth') box.append(range('Rayon', o.r, 3, 24, 1, (v) => v + ' m', (v) => { o.r = v; re(); }));
      if (o.mode === 'up' || o.mode === 'down') box.append(range('Force', o.h, 0.3, 4, 0.1, (v) => v.toFixed(1) + ' m', (v) => { o.h = v; re(); }));
      box.append(el('p', 'tip', o.mode === 'room' ? 'Un clic pose une salle ovale (clic sur une salle existante : la choisir). Réglez sa taille et sa direction dans la sélection. ' + ed.L.terrain.cave.rooms.length + ' sur ' + LIMITS.rooms + '.' : o.mode === 'mouth' ? 'Un clic près d\'un bord perce une bouche ouverte sur la mer, reliée à la salle la plus proche. L\'entrée est la bouche proche du départ, la sortie celle proche de l\'épave. ' + ed.L.terrain.cave.mouths.length + ' sur ' + LIMITS.mouths + '.' : o.mode === 'passage' ? (ed.pending ? 'Cliquez sur la salle d\'arrivée.' : 'Deux clics, de salle à salle, tracent un passage. ' + ed.L.terrain.cave.passages.length + ' sur ' + LIMITS.passages + '.') : o.mode === 'erase' ? 'Efface les coups de pinceau dans le rayon (pas les récifs de base).' : o.mode === 'canyon' ? 'Chaque clic ajoute un point au canyon, relié au précédent. Le curseur règle sa profondeur.' : o.mode === 'fault' ? 'Un clic près d\'un bord perce une faille : couloir praticable avec une salle au fond. Réglez-la dans la sélection. ' + ed.L.terrain.faults.length + ' sur ' + LIMITS.faults + '.' : (o.mode === 'up' && o.imp ? 'Relief couvert de coraux dangereux : zone rouge interdite aux héros, qu\'ils contournent. ' : 'Maintenez et glissez pour peindre. ') + ed.L.terrain.bumps.length + ' coups sur ' + LIMITS.bumps + '.'));
    } else if (t === 'object') {
      box.append(seg([['pillar', 'Pilier'], ['bommie', 'Corail'], ['hazard', 'Corail dangereux'], ['arch', 'Arche'], ['vent', 'Cheminée'], ['toit', 'Toit'], ['wall', 'Falaise intermédiaire']], o.kind, (v) => { if (v === 'wall') { setTool('wall'); return; } o.kind = v; re(); }));
      if (o.kind === 'bommie' || o.kind === 'hazard') box.append(seg([['varied', 'Varié'], ...CORAL_KINDS.map((k) => [k, CORAL[k].name])], o.coral, (v) => { o.coral = v; re(); }));
      box.append(el('p', 'tip', o.kind === 'vent' ? 'Source chaude : produit des bulles et un halo orange.' : o.kind === 'hazard' ? 'Corail rouge entouré d\'une zone interdite aux héros, à contourner. Réglez son rayon (2 à ' + HAZARD_MAX + ' m) dans la sélection. ' + ed.L.objects.length + ' objets sur ' + LIMITS.objects + '.' : 'Obstacle au sol : les héros le contournent. ' + ed.L.objects.length + ' objets sur ' + LIMITS.objects + '.'));
    } else if (t === 'wall') {
      box.append(range('Épaisseur', o.w, WALL.wMin, WALL.wMax, 0.5, (v) => v + ' m', (v) => { o.w = v; re(); }), range('Hauteur', o.h, WALL.hMin, WALL.hMax, 0.5, (v) => v + ' m', (v) => { o.h = v; re(); }));
      const blocked = [0, 1, 2, 3, 4].filter((lv) => blocksAt({ top: o.h }, lv));
      box.append(el('p', 'tip', 'À ' + o.h + ' m, ce mur bloque les niveaux ' + (blocked.length ? blocked.join(', ') : 'aucun') + '. Gardez au moins 3 m pour une porte. ' + ed.L.objects.length + ' objets sur ' + LIMITS.objects + '.'));
    } else if (t === 'zone') {
      box.append(seg(ZONE_KINDS.map((k) => [k, ZONE_NAMES[k]]), o.kind, (v) => { o.kind = v; re(); }));
      box.append(range('Rayon', o.r, 6, 40, 1, (v) => v + ' m', (v) => { o.r = v; re(); }), range('Densité', o.k, 0.1, 1, 0.1, (v) => Math.round(v * 100) + ' %', (v) => { o.k = v; }));
    } else if (t === 'enemy') {
      box.append(seg([['baudroie', 'Baudroie'], ['requin', 'Requin'], ['homard', 'Homard'], ['globe', 'Globe'], ['baleine', 'Baleine'], ['sonar', 'Sonar'], ['tortue', 'Tortue'], ['raie', 'Raie'], ['hippo', 'Hippocampe'], ['lampion', 'Lampion']], o.kind, (v) => { o.kind = v; re(); }));
      if (o.kind !== 'sonar' && !NPC_NAMES[o.kind] && fixedLevelOf(o.kind) == null) box.append(el('div', 'rw', '<label>Niveau</label>')), box.lastChild.appendChild(seg([0, 1, 2, 3, 4].map((n) => [n, 'N' + n]), o.lv, (v) => { o.lv = v; re(); }));
      box.append(el('p', 'tip', NPC_NAMES[o.kind] ? 'PNJ neutre : il ne détecte personne. ' + ed.L.npcs.length + ' sur ' + LIMITS.npcs + '. En mode Sélection, un clic sur lui montre sa trajectoire.' : o.kind === 'sonar' ? 'Cercle de détection fixe autour de la méduse.' : o.kind === 'baleine' ? 'La baleine vole au dessus des falaises, hors de l\'échelle des niveaux : décor vivant, elle ne détecte personne.' : o.lv <= 1 ? 'Niveaux 0 et 1 : cône de vision.' : 'Niveaux 2 à 4 : sphère de détection en 3D.'));
    } else if (t === 'mark') {
      box.append(seg([['start', 'Départ'], ['goal', 'Objectif']], o.which, (v) => { o.which = v; re(); }));
      box.append(el('p', 'tip', 'L\'équipe démarre autour du départ. L\'épave est atteinte quand un héros est à moins de 7 m.'));
    } else if (t === 'trigger') {
      box.append(seg(Object.entries(TRIG_NAMES), o.type, (v) => { o.type = v; re(); }));
      box.append(range('Rayon', o.r, 3, 40, 1, (v) => v + ' m', (v) => { o.r = v; re(); }));
      if (o.type === 'win') { const lk = el('label', ''), c = el('input'); c.type = 'checkbox'; c.checked = !!o.all; c.dataset.all = '1'; c.addEventListener('change', () => { o.all = c.checked; }); lk.append(c, document.createTextNode(' Tous les héros')); box.appendChild(lk); }
      if (o.type === 'hurt') box.append(seg(HERO_KEYS.map((k) => [k, HERO_NAMES[k]]), o.hero || 'crabe', (v) => { o.hero = v; re(); }));
      const ei = el('input', 'txt'); ei.type = 'text'; ei.maxLength = EV_MAX; ei.value = o.ev || ''; ei.placeholder = 'Événement (facultatif)'; ei.setAttribute('aria-label', 'Événement émis par la zone'); ei.addEventListener('change', () => { o.ev = evName(ei.value); ei.value = o.ev; }); box.append(ei);
      if (o.type === 'msg') { const i = el('input', 'txt'); i.type = 'text'; i.maxLength = DIALOG.maxChars; i.value = o.text; i.setAttribute('aria-label', 'Texte du message'); i.addEventListener('change', () => { o.text = i.value; }); box.append(i); }
      box.append(el('p', 'tip', o.type === 'msg' ? 'Le texte s\'affiche quand un héros entre dans la zone.' : o.type === 'alarm' ? 'Tous les ennemis passent en alerte pendant 8 secondes.' : 'Un héros dans la zone termine la mission.'));
    } else if (t === 'prop') {
      box.append(seg(PROP_KINDS.map((k) => [k, PROP_NAMES[k]]), o.kind, (v) => { o.kind = v; ed.pending = null; re(); }));
      box.append(el('p', 'tip', 'Un identifiant de 12 caractères est donné à chaque objet : un levier ou une clé l\'utilise pour en ouvrir un autre (champ Ouvre). La herse demande deux clics. ' + (ed.L.props || []).length + ' sur ' + LIMITS.props + '.'));
    } else if (t === 'spawn') {
      box.append(el('p', 'tip', 'Un clic pose un point d\'apparition. ' + (ed.L.spawns || []).length + ' sur ' + SPAWN_LIMIT + '. Un garde qui passe en alerte appelle ' + ALERT_COST.count + ' renforts ' + ALERT_COST.delay + ' s plus tard au point le plus proche de lui, hors de la vue des héros et à plus de ' + ALERT_COST.minDist + ' m. Le coût de l\'alerte se règle dans la section Niveau.'));
    } else if (t === 'hstart') {
      box.append(seg(HERO_KEYS.map((k) => [k, HERO_NAMES[k]]), o.hero, (v) => { o.hero = v; re(); }));
      const lk = el('label', ''), c = el('input'); c.type = 'checkbox'; c.checked = !!o.locked; c.dataset.locked = '1'; c.addEventListener('change', () => { o.locked = c.checked; re(); }); lk.append(c, document.createTextNode(' Enfermé au départ')); box.appendChild(lk);
      if (o.locked) box.append(range('Altitude de la cage', o.lv, 0, 4, 1, (v) => 'niveau ' + v, (v) => { o.lv = v; }));
      box.append(el('p', 'tip', 'Un héros enfermé reste là, grisé, jusqu\'à ce qu\'un événement le déverrouille (panneau Événements, action « Déverrouiller un héros »). Sans départ séparé, les héros partent groupés.'));
    } else if (t === 'patrol') {
      const s = ed.sel; box.append(el('p', 'tip', s && s.kind === 'enemy' ? 'Ennemi choisi : ' + ENEMY_NAMES[ed.L.enemies[s.i].k] + ', ' + ed.L.enemies[s.i].pts.length + ' point(s). Cliquez pour ajouter un point.' : s && s.kind === 'npc' ? 'PNJ choisi : ' + NPC_NAMES[ed.L.npcs[s.i].k] + ', ' + ed.L.npcs[s.i].pts.length + ' point(s). Cliquez pour ajouter un point.' : 'Aucun ennemi ni PNJ choisi : cliquez sur l\'un d\'eux.'));
    } else box.append(el('p', 'tip', 'Cliquez sur un élément pour le choisir, puis glissez pour le déplacer.'));
  }
  /**
   * Champ de propriété : nombre, liste ou texte, relié à l'élément sélectionné.
   * @param {HTMLElement} box conteneur
   * @param {string} label libellé
   * @param {()=>any} get lit la valeur
   * @param {(v:any)=>void} set écrit la valeur
   * @param {any} [o] bornes ou options de liste
   */
  function field(box, label, get, set, o = {}) {
    const r = el('div', 'rw'), l = el('label', '', label); r.appendChild(l);
    let c;
    if (o.opts) { c = el('select', 'sel'); o.opts.forEach(([v, n]) => { const op = el('option', '', n); op.value = v; if (String(v) === String(get())) op.selected = true; c.appendChild(op); }); c.addEventListener('change', () => { set(c.value); commit('Modifier'); }); }
    else if (o.text) { c = el('input', 'txt'); c.type = 'text'; c.maxLength = o.max || 80; c.value = get(); c.addEventListener('change', () => { set(c.value); commit('Modifier'); }); }
    else { c = el('input', 'num'); c.type = 'number'; c.step = o.step || 1; if (o.min != null) c.min = o.min; if (o.max != null) c.max = o.max; c.value = get(); c.addEventListener('change', () => { const v = +c.value; if (isFinite(v)) { set(o.min != null ? clamp(v, o.min, o.max) : v); commit('Modifier'); } else c.value = get(); }); }
    c.setAttribute('aria-label', label); r.appendChild(c); box.appendChild(r);
  }
  /**
   * Construit les propriétés de l'élément sélectionné : position, niveau, cap, taille, points de passage.
   * @param {HTMLElement} box conteneur
   */
  function buildProps(box) {
    box.innerHTML = ''; const s = ed.sel, it = itemOf(s);
    box.appendChild(el('h3', '', 'Sélection'));
    if (!s || !it) { box.appendChild(el('p', 'tip', 'Rien de choisi. Outil Sélection : cliquez sur un élément.')); return; }
    const p = getPos(s), X = (v) => { setPos(s, +v, p.z); }, Z = (v) => { setPos(s, p.x, +v); };
    /**
     * Champs de position x et z de l'élément sélectionné.
     */
    const posF = () => { field(box, 'x', () => r2(getPos(s).x), (v) => setPos(s, +v, getPos(s).z), { min: -half(), max: half(), step: 0.5 }); field(box, 'z', () => r2(getPos(s).z), (v) => setPos(s, getPos(s).x, +v), { min: -half(), max: half(), step: 0.5 }); };
    /**
     * Titre du panneau de propriétés.
     * @param {string} n texte
     */
    const title = (n) => box.appendChild(el('div', 'ttl', n));
    if (s.kind === 'start') { title('Départ de l\'équipe'); posF(); }
    else if (s.kind === 'objective') { title('Objectif : l\'épave'); posF(); }
    else if (s.kind === 'object') {
      title(it.t === 'bommie' && it.hz > 0 ? OBJ_NAMES.hazard : OBJ_NAMES[it.t]); posF();
      if (it.t === 'wall') {
        field(box, 'Épaisseur (m)', () => it.w, (v) => { it.w = r2(v); }, { min: WALL.wMin, max: WALL.wMax, step: 0.5 }); field(box, 'Hauteur (m)', () => it.h, (v) => { it.h = r2(v); }, { min: WALL.hMin, max: WALL.hMax, step: 0.5 });
        field(box, 'Corail dangereux', () => (it.hz > 0 ? 1 : 0), (v) => { if (+v === 1) it.hz = it.hz > 0 ? it.hz : 2; else delete it.hz; }, { opts: [[0, 'Non'], [1, 'Oui']] });
        if (it.hz > 0) field(box, 'Rayon du danger (m)', () => it.hz, (v) => { it.hz = r2(clamp(Math.round(+v * 2) / 2, WALL_HZ_MIN, HAZARD_MAX)); }, { min: WALL_HZ_MIN, max: HAZARD_MAX, step: 0.5 });
        box.appendChild(el('div', 'tip', 'Longueur ' + r2(Math.hypot(it.bx - it.ax, it.bz - it.az)) + ' m. Glissez un bout (disque vert) pour l\'allonger ou le tourner. R tourne le mur, + et - l\'allongent ou le raccourcissent.'));
      }
      else if (it.t === 'toit') {
        field(box, 'Largeur (m)', () => it.w, (v) => { it.w = r2(v); }, { min: ROOF.sMin, max: ROOF.sMax, step: 1 }); field(box, 'Profondeur (m)', () => it.d, (v) => { it.d = r2(v); }, { min: ROOF.sMin, max: ROOF.sMax, step: 1 });
        field(box, 'Altitude du dessous (m)', () => it.y, (v) => { it.y = clamp(Math.round(+v / ROOF.yStep) * ROOF.yStep, ROOF.yMin, ROOF.yMax); }, { min: ROOF.yMin, max: ROOF.yMax, step: ROOF.yStep });
        box.appendChild(el('div', 'tip', 'Un toit ferme un volume par le haut : sous lui un héros ne monte pas au delà du niveau qui tient dessous, et au dessus il ne redescend pas sous lui. Il ne gêne pas la marche.'));
      }
      else if (it.t === 'pillar') { field(box, 'Rayon', () => it.r, (v) => { it.r = r2(v); }, { min: 0.6, max: 6, step: 0.1 }); field(box, 'Hauteur', () => it.h, (v) => { it.h = r2(v); }, { min: 2, max: 16, step: 0.5 }); }
      else if (it.t === 'bommie') {
        field(box, 'Forme', () => it.k || 'head', (v) => { if (v === 'head') delete it.k; else it.k = v; }, { opts: CORAL_KINDS.map((k) => [k, CORAL[k].name]) });
        field(box, 'Taille', () => it.s, (v) => { it.s = r2(v); }, { min: 0.6, max: 6, step: 0.1 }); field(box, 'Étirement', () => it.sy, (v) => { it.sy = r2(v); }, { min: 0.5, max: 1.6, step: 0.1 });
        field(box, 'Zone dangereuse (m, 0 : aucune)', () => it.hz || 0, (v) => { if (+v > 0) it.hz = r2(clamp(+v, HAZARD_MIN, HAZARD_MAX)); else delete it.hz; }, { min: 0, max: HAZARD_MAX, step: 1 });
      }
      else field(box, 'Taille', () => it.s, (v) => { it.s = r2(v); }, { min: 0.6, max: 2.4, step: 0.1 });
      if (it.t !== 'wall' && it.t !== 'toit') field(box, 'Rotation (°)', () => deg(it.yaw), (v) => { it.yaw = r2(rad(v)); }, { min: 0, max: 360, step: 15 });
    } else if (s.kind === 'vent') { title('Cheminée'); posF(); }
    else if (s.kind === 'enemy') {
      title(ENEMY_NAMES[it.k] + ' ' + (s.i + 1) + (it.test ? ' (rangée d\'essai)' : '')); posF();
      field(box, 'Groupe', () => it.grp || '', (v) => { const g = cleanGrp(v); if (g) it.grp = g; else delete it.grp; }, { text: true, max: 8 });
      if (fixedLevelOf(it.k) != null) box.appendChild(el('div', 'tip', 'Niveau imposé : ' + it.lv + ' (toujours au dernier niveau).'));
      else field(box, 'Niveau', () => it.lv, (v) => { it.lv = +v; }, { opts: [0, 1, 2, 3, 4].map((n) => [n, 'Niveau ' + n + (n <= 1 ? ' : cône' : ' : sphère')]) });
      if (it.k === 'globe') field(box, 'Cap (°)', () => deg(it.heading || 0), (v) => { it.heading = r2(rad(v)); }, { min: 0, max: 360, step: 15 });
      else {
        box.appendChild(el('div', 'tip', it.pts.length + ' point(s) de passage. Point choisi : ' + ((s.wp || 0) + 1) + '.'));
        const row = el('div', 'acts2');
        row.append(btn('Ajouter des points', 'sb', () => setTool('patrol')), btn('Retirer ce point', 'sb', () => { if (it.pts.length > 1) { it.pts.splice(s.wp || 0, 1); s.wp = Math.min(s.wp || 0, it.pts.length - 1); commit('Retirer un point'); } }), btn('Inverser le sens', 'sb', () => { it.pts.reverse(); s.wp = 0; commit('Inverser la patrouille'); }));
        box.appendChild(row);
      }
    } else if (s.kind === 'npc') {
      title(NPC_NAMES[it.k] + ' ' + (s.i + 1) + ' (PNJ)'); posF();
      field(box, 'Espèce', () => it.k, (v) => { it.k = v; if (v !== 'lampion') delete it.hidden; if (fixedPt(v)) { it.pts = [it.pts[0]]; s.wp = 0; } else if (it.pts.length < 2) { const [x, z] = it.pts[0], d = NPC_LOOP[v]; it.pts = [[x, z], [r2(inb(x + d)), z], [r2(inb(x + d)), r2(inb(z + d))]]; } }, { opts: Object.entries(NPC_NAMES) });
      if (it.k === 'lampion') {
        box.appendChild(el('div', 'tip', 'Lieutenant : une baudroie 1,6 fois plus grande à la lanterne dorée, immobile à une hauteur de 8 m, sans détection ni attaque. Un seul par niveau. Quand l\'événement ci dessous part, il apparaît et l\'événement acte3 est émis : il arrête le coût de l\'alerte.'));
        field(box, 'Caché jusqu\'à l\'événement', () => it.hidden || '', (v) => { const e = evName(v); if (e) it.hidden = e; else delete it.hidden; }, { text: true, max: EV_MAX });
      } else if (it.k === 'hippo') box.appendChild(el('div', 'tip', 'Il reste autour de ce point, dans un rayon de 3 m.'));
      else {
        box.appendChild(el('div', 'tip', it.pts.length + ' point(s) de trajectoire, parcourus en boucle. Point choisi : ' + ((s.wp || 0) + 1) + '. Glissez un point pour le déplacer, Majuscule pour déplacer toute la trajectoire.'));
        const row = el('div', 'acts2');
        row.append(btn('Ajouter des points', 'sb', () => setTool('patrol')), btn('Retirer ce point', 'sb', () => { if (it.pts.length > 2) { it.pts.splice(s.wp || 0, 1); s.wp = Math.min(s.wp || 0, it.pts.length - 1); commit('Retirer un point'); } }), btn('Inverser le sens', 'sb', () => { it.pts.reverse(); s.wp = 0; commit('Inverser la trajectoire'); }));
        box.appendChild(row);
      }
    } else if (s.kind === 'sonar') { title('Méduse sonar'); posF(); }
    else if (s.kind === 'trigger') {
      title('Déclencheur'); posF();
      field(box, 'Type', () => it.t, (v) => { it.t = v; }, { opts: Object.entries(TRIG_NAMES) });
      field(box, 'Rayon', () => it.r, (v) => { it.r = r2(v); }, { min: 3, max: 40, step: 1 });
      if (it.t === 'msg') field(box, 'Texte', () => it.text, (v) => { it.text = String(v).slice(0, DIALOG.maxChars); }, { text: true, max: DIALOG.maxChars });
      field(box, 'Événement', () => it.ev || '', (v) => { const e = evName(v); if (e) it.ev = e; else delete it.ev; }, { text: true, max: EV_MAX });
      if (it.t === 'msg') field(box, 'Héros qui déclenche', () => it.hero || '', (v) => { if (v) it.hero = v; else delete it.hero; }, { opts: [['', 'N\'importe lequel'], ...HERO_KEYS.map((k) => [k, HERO_NAMES[k]])] });
      if (it.t === 'win' || it.t === 'msg') field(box, 'Tous les héros', () => (it.all ? 1 : 0), (v) => { if (+v) it.all = true; else delete it.all; }, { opts: [[0, 'Non : un seul héros suffit'], [1, 'Oui : toute l\'équipe']] });
      if (it.t === 'hurt') field(box, 'Héros visé', () => it.hero || 'crabe', (v) => { it.hero = v; }, { opts: HERO_KEYS.map((k) => [k, HERO_NAMES[k]]) });
    } else if (s.kind === 'prop') {
      title(PROP_NAMES[it.k] + ' « ' + it.id + ' »'); posF();
      field(box, 'Identifiant', () => it.id, (v) => {
        const n = idName(v); if (!n || (ed.L.props || []).some((q, j) => j !== s.i && q.id === n)) return;
        const old = it.id; (ed.L.props || []).forEach((q) => { if (q.opens) q.opens = q.opens.map((x) => (x === old ? n : x)); if (q.closes) q.closes = q.closes.map((x) => (x === old ? n : x)); }); (ed.L.events || []).forEach((b) => { if (b.do === 'open' && b.id === old) b.id = n; }); it.id = n;
      }, { text: true, max: 12 });
      if (it.k === 'parchemin') {
        field(box, 'Titre', () => it.title || '', (v) => { it.title = cleanScrollTitle(v); }, { text: true, max: PARCHEMIN.maxTitle });
        const textWrap = el('div', 'rw'), textLabel = el('label', '', 'Texte (' + PARCHEMIN.maxChars + ' caractères au plus)');
        const area = el('textarea', 'txt'); area.maxLength = PARCHEMIN.maxChars; area.rows = 5; area.value = it.text || ''; area.setAttribute('aria-label', 'Texte du parchemin');
        const counter = el('small', 'tip', area.value.length + '/' + PARCHEMIN.maxChars);
        area.addEventListener('input', () => { counter.textContent = area.value.length + '/' + PARCHEMIN.maxChars; });
        area.addEventListener('change', () => { it.text = cleanScrollText(area.value); commit('Modifier le parchemin'); });
        textWrap.append(textLabel, area, counter); box.appendChild(textWrap);
        box.appendChild(el('p', 'tip', 'Marqueurs de touche : {touche:skill}, {touche:pause}, {touche:climb}, {touche:dive}, {touche:highlight}, {touche:zones}, {touche:quicksave}. Le nom de touche affiché suit les commandes du joueur.'));
        if (it.id.length > PARCHEMIN.maxId) box.appendChild(el('p', 'tip', 'Identifiant trop long : ' + PARCHEMIN.maxId + ' caractères au plus pour l’événement de ramassage.'));
      }
      if (it.k === 'caserne') field(box, 'Rayon (m)', () => it.r ?? CASERNE.radius, (v) => { it.r = r2(clamp(+v, CASERNE.minRadius, CASERNE.maxRadius)); }, { min: CASERNE.minRadius, max: CASERNE.maxRadius, step: 0.5 });
      if (it.k === 'herse') {
        field(box, 'Fin x', () => it.x2, (v) => { it.x2 = r2(clamp(+v, -half(), half())); }, { min: -half(), max: half(), step: 0.5 });
        field(box, 'Fin z', () => it.z2, (v) => { it.z2 = r2(clamp(+v, -half(), half())); }, { min: -half(), max: half(), step: 0.5 });
        field(box, 'Épaisseur (m)', () => it.w, (v) => { it.w = r2(clamp(+v, PROP_LIMITS.wMin, PROP_LIMITS.wMax)); }, { min: PROP_LIMITS.wMin, max: PROP_LIMITS.wMax, step: 0.5 });
        field(box, 'Hauteur (m)', () => it.h, (v) => { it.h = r2(clamp(+v, 2, PROP_LIMITS.hMax)); }, { min: 2, max: PROP_LIMITS.hMax, step: 0.5 });
        field(box, 'Ferme à l\'alerte', () => (it.alert ? 1 : 0), (v) => { if (+v) it.alert = true; else delete it.alert; }, { opts: [[0, 'Non'], [1, 'Oui : se ferme en 3 s']] });
        field(box, 'Plafond', () => (it.full ? 1 : 0), (v) => { if (+v) it.full = true; else delete it.full; }, { opts: [[0, 'Non : suit sa hauteur'], [1, 'Oui : bloque tous les niveaux']] });
      }
      field(box, 'Départ', () => propStart(it), (v) => { if (v === (PROP_LIT.includes(it.k) ? 'open' : 'closed')) delete it.st; else it.st = v; }, { opts: [['closed', it.k === 'lanterne' || it.k === 'lampe' ? 'Éteint' : 'Fermé'], ['open', it.k === 'lanterne' || it.k === 'lampe' ? 'Allumé' : 'Ouvert']] });
      if (!PROP_INERT.includes(it.k) || it.k === 'herse') {
        const w = el('div', 'lay'); w.appendChild(el('h4', '', 'Héros autorisés'));
        HERO_KEYS.forEach((k) => {
          const l = el('label', ''), c = el('input'); c.type = 'checkbox'; c.dataset.who = k; c.checked = !it.who || it.who.includes(k);
          c.addEventListener('change', () => {
            const cur = it.who ? [...it.who] : [...HERO_KEYS], nx = c.checked ? HERO_KEYS.filter((h) => cur.includes(h) || h === k) : cur.filter((h) => h !== k);
            if (!nx.length) { c.checked = true; api.toast('Au moins un héros doit être autorisé', false); return; }
            if (nx.length === HERO_KEYS.length) delete it.who; else it.who = nx; commit('Interactif : héros autorisés');
          }); l.append(c, document.createTextNode(' ' + HERO_NAMES[k])); w.appendChild(l);
        });
        box.appendChild(w);
        field(box, 'Niveau minimal', () => it.lv || 0, (v) => { const n = Math.round(clamp(+v, 0, 4)); if (n) it.lv = n; else delete it.lv; }, { min: 0, max: 4, step: 1 });
        field(box, 'Durée d\'action (s)', () => it.t ?? PROP_T[it.k], (v) => { const n = r2(clamp(+v, PROP_LIMITS.tMin, PROP_LIMITS.tMax)); if (n === PROP_T[it.k]) delete it.t; else it.t = n; }, { min: PROP_LIMITS.tMin, max: PROP_LIMITS.tMax, step: 0.5 });
      }
      if (it.k === 'lanterne') field(box, 'Groupe', () => it.grp || '', (v) => { const g = cleanGrp(v); if (g) it.grp = g; else delete it.grp; }, { text: true, max: 8 });
      field(box, 'Événement émis', () => it.ev || '', (v) => { const e = evName(v); if (e) it.ev = e; else delete it.ev; }, { text: true, max: EV_MAX });
      field(box, 'Exige l\'événement', () => it.need || '', (v) => { const e = evName(v); if (e) it.need = e; else delete it.need; }, { text: true, max: EV_MAX });
      field(box, 'Ouvre (identifiants)', () => (it.opens || []).join(' '), (v) => { const l = String(v).split(/[\s,]+/).map(idName).filter((x, j, a) => x && a.indexOf(x) === j).slice(0, PROP_LIMITS.opens); if (l.length) it.opens = l; else delete it.opens; }, { text: true, max: 80 });
      if (it.k === 'levier') field(box, 'Ferme (casernes)', () => (it.closes || []).join(' '), (v) => { const l = String(v).split(/[\s,]+/).map(idName).filter((x, j, a) => x && a.indexOf(x) === j).slice(0, PROP_LIMITS.opens); if (l.length) it.closes = l; else delete it.closes; }, { text: true, max: 80 });
      const ids = (ed.L.props || []).map((q) => q.id).filter((x) => x !== it.id); box.appendChild(el('p', 'tip', ids.length ? 'Identifiants existants : ' + ids.join(', ') + '.' : 'Aucun autre objet dans le niveau.'));
    } else if (s.kind === 'hstart') {
      title('Départ de ' + HERO_NAMES[it.k]); posF();
      field(box, 'Enfermé', () => (it.locked ? 1 : 0), (v) => { if (+v) it.locked = true; else { delete it.locked; delete it.lv; } }, { opts: [[0, 'Non : libre'], [1, 'Oui : enfermé']] });
      if (it.locked) field(box, 'Altitude de la cage', () => it.lv || 0, (v) => { const n = Math.round(clamp(+v, 0, 4)); if (n) it.lv = n; else delete it.lv; }, { min: 0, max: 4, step: 1 });
    } else if (s.kind === 'zone') { title('Zone : ' + ZONE_NAMES[s.zk]); posF(); field(box, 'Rayon', () => it[2], (v) => { it[2] = r2(v); }, { min: 3, max: 60, step: 1 }); field(box, 'Densité (%)', () => Math.round(it[3] * 100), (v) => { it[3] = r2(v / 100); }, { min: 5, max: 100, step: 5 }); }
    else if (s.kind === 'bump') { title(it[4] > 0 ? 'Relief infranchissable' : it[3] >= 0 ? 'Bosse' : 'Creux'); posF(); if (it[3] > 0) field(box, 'Type', () => (it[4] > 0 ? 1 : 0), (v) => { if (+v) it[4] = 1; else it.length = 4; }, { opts: [[0, 'Franchissable'], [1, 'Infranchissable (coraux dangereux)']] }); field(box, 'Rayon', () => it[2], (v) => { it[2] = r2(v); }, { min: 1.5, max: 40, step: 0.5 }); field(box, 'Hauteur', () => it[3], (v) => { it[3] = r2(v); }, { min: -8, max: 8, step: 0.2 }); }
    else if (s.kind === 'reef') { title('Récif de base'); posF(); field(box, 'Rayon plein', () => it[2], (v) => { it[2] = r2(v); it[3] = Math.max(it[3], it[2] + 1); }, { min: 1, max: 60, step: 1 }); field(box, 'Rayon total', () => it[3], (v) => { it[3] = r2(Math.max(v, it[2] + 1)); }, { min: 2, max: 80, step: 1 }); field(box, 'Hauteur', () => it[4], (v) => { it[4] = r2(v); }, { min: -6, max: 6, step: 0.1 }); }
    else if (s.kind === 'canyon') { title('Point de canyon ' + (s.i + 1)); posF(); }
    else if (s.kind === 'room') {
      title('Salle ' + (s.i + 1)); posF();
      field(box, 'Rayon le long (m)', () => it[2], (v) => { it[2] = r2(v); }, { min: ROOM_RANGES.r[0], max: ROOM_RANGES.r[1], step: 1 });
      field(box, 'Rayon en travers (m)', () => it[3], (v) => { it[3] = r2(v); }, { min: ROOM_RANGES.r[0], max: ROOM_RANGES.r[1], step: 1 });
      field(box, 'Direction (degrés)', () => deg(it[4]), (v) => { it[4] = r2(rad(+v)); }, { min: 0, max: 359, step: 5 });
      box.appendChild(el('p', 'tip', 'Déplacer une salle entraîne les passages attachés à son centre. Supprimer une salle supprime ses passages.'));
    }
    else if (s.kind === 'passage') {
      title('Passage ' + (s.i + 1)); posF();
      field(box, 'Largeur (m)', () => it[4], (v) => { it[4] = r2(v); }, { min: ROOM_RANGES.w[0], max: ROOM_RANGES.w[1], step: 1 });
      box.appendChild(el('p', 'tip', 'Un passage étroit (6 m) est un raccourci que les gardes peuvent surveiller. Au delà de 12 m, il devient une galerie.'));
    }
    else if (s.kind === 'mouth') {
      title(mouthRoles(ed.L)[s.i] + ' de grotte (bouche ' + (s.i + 1) + ')');
      const alongX = Math.abs(it[1]) >= Math.abs(it[0]) - 0.01 && Math.abs(it[1]) >= half() - 0.01;
      field(box, alongX ? 'Position le long du bord (x)' : 'Position le long du bord (z)', () => (alongX ? it[0] : it[1]), (v) => { const p = getPos(s); if (alongX) setPos(s, +v, p.z); else setPos(s, p.x, +v); }, { min: -half(), max: half(), step: 0.5 });
      field(box, 'Largeur (m)', () => it[3], (v) => { it[3] = r2(v); }, { min: MOUTH_RANGES.w[0], max: MOUTH_RANGES.w[1], step: 1 });
      box.appendChild(el('p', 'tip', 'Une bouche s\'ouvre sur la mer au bord de la carte : on ne la franchit pas. On la déplace en la glissant le long du bord. Supprimer une bouche supprime le passage qui y mène.'));
    }
    else if (s.kind === 'fault') {
      title('Faille ' + (s.i + 1)); posF();
      field(box, 'Longueur', () => it[3], (v) => { it[3] = r2(v); }, { min: FAULT_RANGES.len[0], max: FAULT_RANGES.len[1], step: 1 });
      field(box, 'Largeur', () => it[4], (v) => { it[4] = r2(v); }, { min: FAULT_RANGES.wid[0], max: FAULT_RANGES.wid[1], step: 0.5 });
      field(box, 'Direction (degrés)', () => deg(it[2]), (v) => { it[2] = r2(rad(+v)); }, { min: 0, max: 359, step: 5 });
      box.appendChild(el('p', 'tip', 'Direction : 0 vers le haut de la carte, 90 vers la droite. La bouche doit toucher un bord. Posez un message ou une cheminée dans la salle avec les autres outils.'));
    }
    const act = el('div', 'acts2');
    if (s.kind === 'fault' || s.kind === 'passage' || s.kind === 'mouth') act.append(btn('Supprimer', 'sb', removeSel, 'Suppr'));
    else if (s.kind !== 'start' && s.kind !== 'objective') act.append(btn('Dupliquer', 'sb', dupSel, 'Ctrl + D'), btn('Supprimer', 'sb', removeSel, 'Suppr'));
    box.appendChild(act);
  }
  /**
   * Construit la section Niveau : nom, taille, graine et densité du décor.
   */
  function buildLevel() {
    const box = el('section'); box.appendChild(el('h3', '', 'Niveau'));
    const L = ed.L;
    field(box, 'Nom', () => L.name, (v) => { L.name = String(v).trim().slice(0, 60) || 'Niveau'; }, { text: true, max: 60 });
    field(box, 'Taille', () => L.half, (v) => { L.half = +v; }, { opts: Object.keys(SIZES).map((k) => [SIZES[k], SIZE_NAMES[k] + ' : ' + SIZES[k] * 2 + ' m']) });
    box.append(seg([['square', 'Carré'], ['cave', 'Grotte à salles']], caveOn(L) ? 'cave' : 'square', (v) => {
      if (v === 'cave' && !caveOn(L)) { makeCave(L); commit('Carte en grotte'); }
      else if (v === 'square' && caveOn(L)) { L.terrain.cave = { rooms: [], passages: [], mouths: [] }; ed.sel = null; commit('Carte carrée'); }
    }));
    box.appendChild(el('p', 'tip', caveOn(L) ? L.terrain.cave.rooms.length + ' salle(s) et ' + L.terrain.cave.passages.length + ' passage(s), ' + L.terrain.cave.mouths.length + ' bouche(s). Outil Relief, modes Salle, Passage et Bouche.' : 'Falaise carrée. Passer en grotte crée trois salles reliées.'));
    field(box, 'Coût de l\'alerte', () => (typeof L.alertCost === 'boolean' ? (L.alertCost ? 'on' : 'off') : 'auto'), (v) => { if (v === 'auto') delete L.alertCost; else { const b = v === 'on'; if (b === alertCostOf({ spawns: L.spawns })) delete L.alertCost; else L.alertCost = b; } }, { opts: [['auto', 'Automatique (actif avec des points d\'apparition)'], ['on', 'Actif'], ['off', 'Inactif']] });
    const team = teamOf(L), tw = el('div', 'lay'); tw.appendChild(el('h4', '', 'Équipe de départ (au moins un héros)'));
    ['Murène', 'Crabe', 'Calamar', 'Seiche'].forEach((n, i) => {
      const l = el('label', ''), c = el('input'); c.type = 'checkbox'; c.checked = team[i]; c.dataset.hero = String(i);
      c.addEventListener('change', () => {
        const nt = teamOf(L); nt[i] = c.checked;
        if (!nt.some(Boolean)) { c.checked = true; api.toast('Il faut au moins un héros dans l\'équipe', false); return; }
        if (nt.every(Boolean)) delete L.team; else L.team = nt; commit('Équipe de départ');
      }); l.append(c, document.createTextNode(' ' + n)); tw.appendChild(l);
    });
    box.appendChild(tw);
    field(box, 'Graine du décor', () => L.seed, (v) => { L.seed = Math.max(0, Math.floor(+v)) >>> 0; }, { min: 0, max: 4294967295, step: 1 });
    box.append(range('Densité du décor', L.decor.density, 0, 2, 0.1, (v) => Math.round(v * 100) + ' %', (v) => { L.decor.density = r2(v); commit('Densité du décor'); }));
    return box;
  }
  /**
   * Construit la section Événements : la table des liaisons `{ev, do, ...}` du niveau. Chaque ligne donne le nom de l'événement, ce qu'il fait et ses paramètres ; la liste de noms proposée vient des zones, des liaisons et des événements du jeu.
   * Toute modification passe par `commit` (annuler, rétablir, Historique).
   * @returns {HTMLElement}
   */
  function buildEvents() {
    const box = el('section'), L = ed.L; box.dataset.panel = 'events'; box.appendChild(el('h3', '', 'Événements'));
    const binds = L.events || [];
    const known = [...new Set([...emittedEvents(L), ...binds.map((b) => b.ev), ...SYSTEM_EVENTS])];
    const dl = el('datalist'); dl.id = 'ev-names'; known.forEach((n) => dl.appendChild(new Option(n))); box.appendChild(dl);
    box.appendChild(el('p', 'tip', 'Un événement est un nom de 12 caractères (lettres, chiffres, tiret bas) émis par une zone de déclenchement. Il ne part qu\'une fois. Chaque ligne dit ce qu\'il fait. ' + binds.length + ' sur ' + LIMITS.events + '.'));
    binds.forEach((b, i) => {
      const row = el('div', 'evrow'); row.dataset.i = String(i);
      const n = el('input', 'txt'); n.type = 'text'; n.maxLength = EV_MAX; n.value = b.ev; n.setAttribute('list', 'ev-names'); n.setAttribute('aria-label', 'Nom de l\'événement'); n.addEventListener('change', () => { b.ev = evName(n.value) || b.ev; commit('Événement : nom'); });
      const d = el('select', 'sel'); d.setAttribute('aria-label', 'Action'); EVENT_DO.forEach((k) => { const o = new Option(EV_NAMES[k], k); o.selected = b.do === k; d.appendChild(o); });
      d.addEventListener('change', () => {
        const k = d.value; ['id', 'n', 'grp', 'f', 't'].forEach((p) => delete b[p]); b.do = k;
        if (k === 'scene') b.id = (L.scenes && L.scenes[0] ? L.scenes[0].id : ''); else if (k === 'unlock') b.id = 'murene'; else if (k === 'open') b.id = ''; else if (k === 'spawn') b.n = 0; else if (k === 'vision') { b.grp = ''; b.f = 0.5; b.t = 10; }
        commit('Événement : action');
      });
      row.append(n, d);
      if (b.do === 'scene') {
        const s = el('select', 'sel'); s.setAttribute('aria-label', 'Scène'); s.appendChild(new Option('(choisir)', '')); (L.scenes || []).forEach((sc) => { const o = new Option(sc.id, sc.id); o.selected = b.id === sc.id; s.appendChild(o); });
        s.addEventListener('change', () => { b.id = s.value; commit('Événement : scène'); }); row.appendChild(s);
      } else if (b.do === 'unlock') {
        const s = el('select', 'sel'); s.setAttribute('aria-label', 'Héros'); HERO_IDS.forEach((h) => { const o = new Option(HERO_NAMES[h], h); o.selected = b.id === h; s.appendChild(o); });
        s.addEventListener('change', () => { b.id = s.value; commit('Événement : héros'); }); row.appendChild(s);
      } else if (b.do === 'open') {
        const t = el('input', 'txt'); t.type = 'text'; t.maxLength = 12; t.value = b.id || ''; t.placeholder = 'objet'; t.setAttribute('aria-label', 'Identifiant de l\'objet'); t.addEventListener('change', () => { b.id = evName(t.value); commit('Événement : objet'); }); row.appendChild(t);
      } else if (b.do === 'spawn') {
        const t = el('input', 'num'); t.type = 'number'; t.min = '0'; t.max = String(LIMITS.npcs - 1); t.value = String(b.n || 0); t.setAttribute('aria-label', 'Numéro du PNJ'); t.addEventListener('change', () => { b.n = Math.max(0, Math.min(LIMITS.npcs - 1, Math.round(+t.value || 0))); commit('Événement : PNJ'); }); row.appendChild(t);
      } else if (b.do === 'vision') {
        const g = el('input', 'txt'); g.type = 'text'; g.maxLength = 12; g.value = b.grp || ''; g.placeholder = 'groupe'; g.setAttribute('aria-label', 'Groupe de gardes'); g.addEventListener('change', () => { b.grp = evName(g.value); commit('Événement : groupe'); });
        const f = el('input', 'num'); f.type = 'number'; f.step = '0.1'; f.min = '0'; f.max = '3'; f.value = String(b.f ?? 1); f.title = 'Facteur de vision'; f.setAttribute('aria-label', 'Facteur de vision'); f.addEventListener('change', () => { b.f = r2(clamp(+f.value || 0, 0, 3)); commit('Événement : facteur'); });
        const t = el('input', 'num'); t.type = 'number'; t.step = '1'; t.min = '0'; t.max = '120'; t.value = String(b.t ?? 10); t.title = 'Durée en secondes'; t.setAttribute('aria-label', 'Durée de l\'effet'); t.addEventListener('change', () => { b.t = r2(clamp(+t.value || 0, 0, 120)); commit('Événement : durée'); });
        row.append(g, f, t);
      }
      row.appendChild(btn('×', 'sb', () => { binds.splice(i, 1); if (!binds.length) delete L.events; commit('Événement : retirer'); }, 'Retirer cette liaison'));
      box.appendChild(row);
    });
    const add = btn('Ajouter une liaison', 'sb', () => {
      if (binds.length >= LIMITS.events) return api.toast('Nombre maximal de liaisons atteint (' + LIMITS.events + ')', false);
      if (!L.events) L.events = binds; binds.push({ ev: 'evt' + (binds.length + 1), do: 'scene', id: L.scenes && L.scenes[0] ? L.scenes[0].id : '' }); commit('Événement : ajouter');
    });
    box.appendChild(add);
    return box;
  }
  /**
   * Construit la section Étapes (OBJ09) : texte de 60 caractères, événement de départ (facultatif) et événement de fin, 24 étapes au plus.
   * @returns {HTMLElement}
   */
  function buildSteps() {
    const box = el('section'), L = ed.L; box.dataset.panel = 'steps'; box.appendChild(el('h3', '', 'Étapes'));
    const steps = L.steps || [];
    box.appendChild(el('p', 'tip', 'Une étape s\'affiche au panneau quand son événement de départ a eu lieu, et se barre à son événement de fin. ' + steps.length + ' sur ' + STEPS.max + '.'));
    const names = [...new Set([...emittedEvents(L), ...SYSTEM_EVENTS, ...(L.events || []).map((b) => b.ev)])].filter(Boolean);
    /** @param {string} cur @param {string} label @param {boolean} blank */
    const pick = (cur, label, blank) => { const s = el('select', 'sel'); s.setAttribute('aria-label', label); if (blank) s.appendChild(new Option('(dès le début)', '')); const all = names.includes(cur) || !cur ? names : [...names, cur]; all.forEach((n) => { const o = new Option(n, n); o.selected = n === cur; s.appendChild(o); }); if (!blank && !cur) s.value = ''; return s; };
    steps.forEach((st, i) => {
      const card = el('div', 'scn'); card.dataset.i = String(i);
      const t = el('input', 'txt'); t.type = 'text'; t.maxLength = STEPS.text; t.value = st.text; t.setAttribute('aria-label', 'Texte de l\'étape');
      t.addEventListener('change', () => { st.text = t.value.slice(0, STEPS.text); commit('Étape : texte'); });
      const fr = pick(st.from || '', 'Début de l\'étape', true), dn = pick(st.done, 'Fin de l\'étape', false);
      fr.addEventListener('change', () => { if (fr.value) st.from = fr.value; else delete st.from; commit('Étape : début'); });
      dn.addEventListener('change', () => { st.done = dn.value; commit('Étape : fin'); });
      const row = el('div', 'evrow'); row.append(fr, dn, btn('×', 'sb', () => { steps.splice(i, 1); if (!steps.length) delete L.steps; commit('Étape : retirer'); }, 'Retirer cette étape'));
      card.append(t, row); box.appendChild(card);
    });
    box.appendChild(btn('Ajouter une étape', 'sb', () => {
      if (steps.length >= STEPS.max) return api.toast('Nombre maximal d\'étapes atteint (' + STEPS.max + ')', false);
      let k = steps.length + 1; while (steps.some((o) => o.id === 'e' + k)) k++;
      if (!L.steps) L.steps = steps; steps.push({ id: 'e' + k, text: 'Nouvelle étape', done: names[0] || 'debut' }); commit('Étape : ajouter');
    }));
    return box;
  }
  /**
   * Construit la section Scènes : chaque scène a un identifiant et jusqu'à 8 répliques (locuteur, texte, compteur de caractères sur 100, nom du locuteur compris).
   * @returns {HTMLElement}
   */
  function buildScenes() {
    const box = el('section'), L = ed.L; box.dataset.panel = 'scenes'; box.appendChild(el('h3', '', 'Scènes'));
    const scenes = L.scenes || [];
    box.appendChild(el('p', 'tip', 'Une scène est une suite d\'au plus ' + LIMITS.lines + ' répliques, jouées l\'une après l\'autre quand un événement les appelle. ' + DIALOG.maxChars + ' caractères au plus par réplique, nom du locuteur compris. ' + scenes.length + ' sur ' + LIMITS.scenes + '.'));
    scenes.forEach((sc, i) => {
      const card = el('div', 'scn'); card.dataset.i = String(i);
      const head = el('div', 'evrow');
      const id = el('input', 'txt'); id.type = 'text'; id.maxLength = 12; id.value = sc.id; id.setAttribute('aria-label', 'Identifiant de la scène');
      id.addEventListener('change', () => {
        const v = idName(id.value); if (!v || scenes.some((o, j) => j !== i && o.id === v)) { id.value = sc.id; return; }
        (L.events || []).forEach((b) => { if (b.do === 'scene' && b.id === sc.id) b.id = v; }); sc.id = v; commit('Scène : identifiant');
      });
      head.append(id, btn('Ajouter une réplique', 'sb', () => { if (sc.lines.length >= LIMITS.lines) return api.toast('Une scène ne peut avoir que ' + LIMITS.lines + ' répliques', false); sc.lines.push({ who: 'seiche', text: '' }); commit('Scène : réplique'); }), btn('×', 'sb', () => { scenes.splice(i, 1); if (!scenes.length) delete L.scenes; commit('Scène : retirer'); }, 'Supprimer cette scène'));
      card.appendChild(head);
      const lv = el('label', 'evrow'); const cb = el('input'); cb.type = 'checkbox'; cb.checked = sc.live === true; cb.setAttribute('aria-label', 'Scène en direct');
      cb.addEventListener('change', () => { if (cb.checked) sc.live = true; else delete sc.live; commit('Scène : en direct'); });
      lv.append(cb, el('span', 'tip', ' En direct : le jeu ne se fige pas pendant cette scène')); card.appendChild(lv);
      sc.lines.forEach((ln, j) => {
        const row = el('div', 'evrow sline'); row.dataset.j = String(j);
        const w = el('select', 'sel'); w.setAttribute('aria-label', 'Locuteur'); w.appendChild(new Option('(sans locuteur)', '')); SPEAKER_IDS.forEach((k) => { const o = new Option(SPEAKERS[k].name, k); o.selected = ln.who === k; w.appendChild(o); });
        const t = el('input', 'txt'); t.type = 'text'; t.maxLength = DIALOG.maxChars; t.value = ln.text; t.setAttribute('aria-label', 'Réplique');
        const cnt = el('span', 'cnt', lineChars(ln.who, ln.text) + '/' + DIALOG.maxChars);
        t.addEventListener('input', () => { const room = textRoom(w.value || null); if (t.value.length > room) t.value = t.value.slice(0, room); cnt.textContent = lineChars(w.value || null, t.value) + '/' + DIALOG.maxChars; });
        t.addEventListener('change', () => { ln.text = t.value.slice(0, textRoom(w.value || null)); commit('Scène : texte'); });
        w.addEventListener('change', () => { ln.who = w.value || null; ln.text = ln.text.slice(0, textRoom(ln.who)); commit('Scène : locuteur'); });
        row.append(w, t, cnt, btn('×', 'sb', () => { sc.lines.splice(j, 1); commit('Scène : retirer une réplique'); }, 'Retirer cette réplique'));
        card.appendChild(row);
      });
      box.appendChild(card);
    });
    box.appendChild(btn('Ajouter une scène', 'sb', () => {
      if (scenes.length >= LIMITS.scenes) return api.toast('Nombre maximal de scènes atteint (' + LIMITS.scenes + ')', false);
      let k = scenes.length + 1; while (scenes.some((o) => o.id === 'S' + k)) k++;
      if (!L.scenes) L.scenes = scenes; scenes.push({ id: 'S' + k, lines: [] }); commit('Scène : ajouter');
    }));
    return box;
  }
  /**
   * Construit la section Validation : résumé et liste des erreurs et avertissements (12 au plus), un clic amène la vue sur le problème.
   */
  function buildValid() {
    const box = el('section'), v = ed.issues || api.validate(ed.L); box.appendChild(el('h3', '', 'Validation'));
    const sum = el('div', 'vsum ' + (v.errors ? 'bad' : v.warns ? 'mid' : 'good'), v.errors ? v.errors + ' erreur(s), ' + v.warns + ' avertissement(s)' : v.warns ? 'Valide, ' + v.warns + ' avertissement(s)' : 'Niveau valide'); box.appendChild(sum);
    const list = el('div', 'vl'); v.issues.filter((i) => i.sev !== 'info').slice(0, 12).forEach((i) => { const b = el('button', 'vi ' + i.sev, i.msg); if (i.at) b.addEventListener('click', () => { api.focus(i.at.x, i.at.z); api.audio.play('click'); }); list.appendChild(b); }); box.appendChild(list);
    box.appendChild(el('p', 'tip', 'Le test est bloqué tant qu\'il reste une erreur. Un clic sur un message amène la vue sur le problème.'));
    return box;
  }
  /**
   * Construit la section Fichier : enregistrer, enregistrer sous, importer (un niveau ou un lot), exporter (cette carte, toutes les cartes, plan en image), nouveau niveau vide, liste des niveaux enregistrés.
   */
  function buildFile() {
    const box = el('section'); box.appendChild(el('h3', '', 'Fichier'));
    const a = el('div', 'acts2');
    a.append(btn('Enregistrer', 'sb go', () => save(false), 'Ctrl + S'), btn('Enregistrer sous', 'sb', () => save(true)));
    const imp = btn('Importer', 'sb', null), fi = el('input'); fi.type = 'file'; fi.accept = '.json,application/json'; fi.style.display = 'none';
    imp.addEventListener('click', () => fi.click());
    fi.addEventListener('change', async () => {
      const f = fi.files && fi.files[0]; fi.value = ''; if (!f) return;
      try {
        const r = parseLevels(await f.text());
        if (r.error) { api.toast(r.error, false); return; }
        if (r.levels.length === 1) { loadInto(r.levels[0], null); api.toast('Niveau « ' + r.levels[0].name + ' » importé', true); return; }
        let n = 0, dup = 0;
        for (const lv of r.levels) { if (api.list().some((e) => sameLevel(e.data, lv))) { dup++; continue; } if (!api.save(lv).ok) break; n++; }
        loadInto(r.levels[0], null);
        api.toast(n + ' carte(s) enregistrée(s)' + (dup ? ', ' + dup + ' déjà présente(s)' : '') + (r.skipped ? ', ' + r.skipped + ' ignorée(s)' : '') + ' ; la première est ouverte', n > 0 || dup > 0);
      } catch (e) { api.toast('Lecture du fichier impossible', false); }
    });
    a.append(imp, fi); box.appendChild(a);
    box.appendChild(el('div', 'ttl', 'Exporter la carte'));
    const ex = el('div', 'acts2');
    ex.append(
      btn('Cette carte (.json)', 'sb', () => { const ok = api.download('niveau-' + api.slug(ed.L.name) + '.json', JSON.stringify(ed.L, null, 1)); api.toast(ok ? 'Carte exportée en JSON' : 'Export impossible dans ce navigateur', ok); }),
      btn('Plan de la carte (.png)', 'sb', async () => { const ok = await api.exportPlan(ed.L); api.toast(ok ? 'Plan exporté en image' : 'Export de l\'image impossible dans ce navigateur', ok); }),
    );
    box.appendChild(ex);
    const nw = el('div', 'acts2'); const n1 = btn('Nouveau niveau vide', 'sb', null); n1.addEventListener('click', () => { const go = () => { loadInto(api.blank(), null); }; if (dirty()) armed('new', go, 'Perdre les modifications ?', n1); else go(); });
    nw.append(n1); box.appendChild(nw);
    const saved = api.list();
    if (saved.length) {
      box.appendChild(el('div', 'ttl', 'Enregistrés dans ce navigateur'));
      const l = el('div', 'vl'); saved.forEach((e) => { const b = el('button', 'vi' + (e.id === ed.slotId ? ' cur' : ''), ''); b.textContent = e.name + (e.id === ed.slotId ? ' (ouvert)' : ''); b.addEventListener('click', () => { const go = () => loadInto(e.data, e.id); if (dirty()) armed('open' + e.id, go, 'Perdre les modifications ?', b); else go(); }); l.appendChild(b); }); box.appendChild(l);
    }
    return box;
  }

  /**
   * Active ou désactive l'éditeur (affichage des panneaux et calques) selon l'état du jeu.
   * @param {boolean} on vrai quand l'état du jeu est edit
   */
  function active(on) {
    ed.on = !!on; root.classList.toggle('on', ed.on && !ed.paused); ov.visible = ed.on && !ed.paused;
    if (!on) { ghost.visible = false; ed.drag = null; }
  }
  /**
   * Ouvre l'éditeur sur un niveau.
   * @param {any} L niveau
   * @param {{slotId?:string}} [o] emplacement d'enregistrement
   */
  function open(L, o = {}) {
    ed.paused = false; root.classList.add('on'); ov.visible = true; ed.on = true; ed.hover = null; loadInto(L, o.slotId || null); api.setView(ed.view);
  }
  /**
   * Met l'éditeur en pause pendant un essai : masque les panneaux et les calques.
   */
  function pause() { ed.paused = true; root.classList.remove('on'); ov.visible = false; ed.drag = null; }
  /**
   * Reprend l'éditeur après un essai et reconstruit le niveau.
   */
  function resume() { ed.paused = false; ed.on = true; root.classList.add('on'); ov.visible = true; api.rebuild(clone(ed.L), { keepCam: true }); ed.baseStr = baseOf(); refreshOverlay(); refreshPanel(); }
  /**
   * Anime le cercle de sélection à chaque image.
   * @param {number} dt temps écoulé
   * @param {number} T temps
   */
  function update(dt, T) {
    if (!ed.on || ed.paused) return;
    const k = 1 + Math.sin(T * 5) * 0.04; selRing.material.opacity = 0.75 + 0.25 * Math.sin(T * 5); void k;
  }

  return { open, active, pause, resume, pointer, key, update, get state() { return ed; }, undo, redo, setTool, commit, loadInto };
}
