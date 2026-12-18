/**
 * @file Point d'entrée et moteur du jeu : scène 3D, monde, héros, gardes, PNJ, caméra, rendu et boucle principale.
 *
 * Rôle : assembler tous les modules. C'est le seul fichier qui possède la scène three.js, l'état du jeu (`game`) et la boucle d'animation.
 * Utilisé par : src/shell.html (bundle esbuild inséré dans dist/index.html), tests de bout en bout via window.__sea.
 * Comment : les niveaux sont des données (level.js) ; loadLevel reconstruit le monde à partir d'un niveau. Chaque image, frame()
 * lit les entrées, avance la simulation (rules.js), met à jour la caméra puis dessine, avec post-traitement selon la qualité (QUAL).
 * Sections du fichier : qualité, rendu, relief et zones, décor instancié, récifs, épave, cônes de vision, zones sphériques, héros,
 * ennemis et PNJ, caméra et entrées, post-traitement, choix du niveau et éditeur, interface, dialogues et événements nommés
 * (boîte `#dlg`, `emitEvent`, table de gestionnaires `EV_DO`), objets interactifs et herses (`buildProps`, `stepProps`, `useProp`, `stepUse`, `unlockHero`),
 * coût de l'alerte (renforts, repli, effets de vision, Lampion : `stepReinforce`, `addVision`, `stopCost`, règles pures d'alertcost.js),
 * compétences des héros (`useSkill`, `castSkill`, `stepDash`, `stepSkills`, nuages, leurres, règles pures de skills.js),
 * scènes figées (`cinemaTick`, cartes-titres et caméra guidée, règles pures de cinema.js), ordres en pause et lancement synchronisé (`queueOrder`, `launchOrders`, `stepOrders`, marqueurs, règles pures d'orders.js),
 * état du jeu et mission,
 * chargement d'un niveau, boucle.
 * Manipule : THREE.Scene, caméras, matériaux et créatures (creatures.js, materials.js), l'éditeur, l'interface, le son, la visionneuse de l'atelier.
 */

import * as THREE from 'three';
import { BAGNE_TRIALS } from './mission1.js';
import { TRIAL_WINDOW, canEnterTrial, trialStep, trialAccepts } from './trials.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { MAX_LEVEL, LV_H, HOVER_T, RUN, SPEEDS, panStep, DIFFICULTY, angDiff, levelOfAlt, guardSphere, guardY, stepAlt, fowLight, fowVisible, FOW_R, FOW_DARK, enemySees, timeScale, climb as climbRule, fanAlphas, FAN_ALPHA_MAX, FAN_EDGE_W, CONE_PALETTES, DEFAULT_PALETTE, coneShape, CONE_SCALE, tickDescent, diveRule, DESCENT_STEP_T, DET, NOISE, heroPace, fillTime, gaugeStep, guardState, camoHides, hearsNoise, investigateStep, nearestPoint, CAPTURE, attackMode, isFree, canCapture, rescueStep, canRescue, defeatStep } from './rules.js';
import { mergeMap, matchAction } from './keymap.js';
import { store, loadOpts, loadSel } from './store.js';
import { createAudio } from './audio.js';
import { createUI } from './ui.js';
import { createDebug } from './debug.js';
import { CORAL, CORAL_KINDS, teamOf, defaultLevel, BUILTIN_LEVELS, generateLevel, makeHeight, makeWalk, faultReach, mouthGeom, caveOn, microNoise, zoneWeight, canyonZones, rockZones, ROOF, obstaclesOf, roofsOf, levelCeiling, roofFloor, blocksAt, obsDist, pushOut, levelFloor, wallBlocksView, hazardsOf, reliefCorals, wallCorals, inHazard, outOfHazards, detour, heroStart, validateLevel, normalizeLevel, sameLevel, cloneLevel, parseLevels, serializeBundle, emptyLevel, SIZES, heroLock } from './level.js';
import { PROP_RULES, PROP_NAMES, CASERNE, ACT, canUse, propStart, propDuration, actionLabel, useStep, herseStep, herseState, herseTop, herseToClose, closeDecision, calmStep, reopenDue, segDist } from './props.js';
import { PARCHEMIN, canCollectScroll, scrollEvent } from './tutorials.js';
import { makePropMesh, paintProp } from './propmesh.js';
import { SKILLS, SKILL_RULES, SKILL_ACTION, skillOf, canCast, cdStep, cdFrac, aimPoint, dashAdvance, inkOn, pruneTimed, CAMO_HELD, camoHoldStep } from './skills.js';
import { ALERT_COST, CASERNE_DELAY, COST_OFF_EVENT, alertCostNow, herseCostNow, createReinf, reinfAlert, reinfStep, reinfStop, nearestSpawn, spawnSlots, visionMul, pruneFx } from './alertcost.js';
import { SAVE_VERSION, QUICK, listSaves, getSave, putSave, deleteSave, latestSave, rebaseSavedAltitude } from './saves.js';
import { listLevels, getLevel as getSavedLevel, saveLevel, deleteLevel } from './levels-store.js';
import { createEditor } from './editor.js';
import { TAU, lerp, smooth, clamp, mulberry32, hash2 } from './math.js';
import { el, $ } from './dom.js';
import { TX } from './textures.js';
import { uTime, uCaus, uTQ, uFow, surf, smoothMats, track, std, skin, env, sway, GLOW, halo } from './materials.js';
import { jitterGeo, ni } from './geom.js';
import { createHighlight } from './highlight.js';
import { GrainShader } from './postfx.js';
import { createViewer } from './viewer.js';
import { drawPlan, planSize } from './plan.js';
import { ATTACK_PERIOD, APPROACH_T, DEAD_LIFT, DEAD_ROLL, DEAD_PITCH, attackPose, placePrey, placeVictim, stageDistance, biteHeight } from './attack.js';
import { CHASE, startChase, chaseStep, SHOT, NET_T, NET_BITE_RANGE, CALL, canShoot, canIssueCall, aimDuration, canStartShot, projectileStep, devourDialog, canBiteNetted } from './combat.js';
import { SPECIES, RAIE_AMBIANCE_SCALE, castsGroundShadow, fixedLevelOf, isSky, colorOf } from './species.js';
import { geo, applyCreatureLod, buildCreature, dropCreature, makeMurene, makeCrabe, makeSeiche, makeBaudroie, makeLampion, makeMeduse, makeCalamar, makeRequin, makeHomard, makeGlobe, makeTortue, makeRaie, makeHippocampe, makeBaleine, makeLurker, MAKERS, styleCreature } from './creatures.js';
import { AMBUSH, ambushTarget, ambushSpot, ambushPhase } from './ambush.js';
import { createDialog, SPEAKERS } from './dialog.js';
import { sceneKind, cardText, cinemaStart, cinemaStep, createQueue, talkFreezes, lineAt, CINEMA, busy as cinemaBusy } from './cinema.js';
import { ORDERS, createOrders, enqueue, clearHero, clearAll, takeNext, launch, startGap, markers, count as orderCount, describe as describeOrder } from './orders.js';
import { evName } from './level.js';
import { STEPS, panelSteps, unlockedBy, systemLine } from './steps.js';
import { loadChars, saveChars, cleanTraits, accentOf, traitsOf, sameTraits, isEnemy, defaultEnemy } from './chars.js';

let R = mulberry32(20261205);
/**
 * Tirage aléatoire uniforme entre deux bornes, avec le générateur à graine courant R (rebranché à chaque niveau chargé).
 * @param {number} a borne basse
 * @param {number} b borne haute
 * @returns {number} valeur dans [a, b[
 */
const rr = (a, b) => a + (b - a) * R();
const dpr = Math.min(window.devicePixelRatio || 1, 3);
const coarse = !!(window.matchMedia && matchMedia('(pointer:coarse)').matches);
const WORLD = 110;
let HALF = 110;
const opts = loadOpts();
let keymap = mergeMap(store.get('keys', null));
const game = { state: 'menu', screen: 'menu', diff: 'normal', vision: 1, sel: loadSel(), time: 0, alerts: 0, maxLvl: 0, ended: false, god: false, tp: false, fromEditor: false, hl: opts.hl, fow: opts.fow, attack: attackMode(opts.attack), captures: 0, freeze: false };
const audio = createAudio({ volume: opts.volume, muted: opts.muted, vAmb: opts.vAmb, vFx: opts.vFx, vMusic: opts.vMusic });
/** Tension sonore de 0 à 1 : monte vite quand un garde alerte, retombe lentement. */
let tens = 0, audPaused = false;

/* ------------------------------------------------------------ niveaux de qualité */
const QUAL = [
  { name: 'Bas', desc: 'sans textures, sans reflets de surface, décor réduit', pr: () => 1, lod: 0, post: 0, shadow: 0, tex: 0, fog: 0.018, sunI: 1.45, hemiI: 1.12, inst: 0.35, snow: 150, plank: 40, fish: 0.4, caus: 0, terr: 0, lights: 0, extra: 0 },
  { name: 'Moyen', desc: 'textures de base, reflets de surface', pr: () => Math.min(dpr, 1.5), lod: 0, post: 0, shadow: 0, tex: 1, fog: 0.018, sunI: 1.45, hemiI: 1.12, inst: 0.65, snow: 450, plank: 110, fish: 0.7, caus: 1, terr: 0, lights: 0, extra: 0 },
  { name: 'Haut', desc: 'textures avec relief, décor complet, résolution native', pr: () => Math.min(dpr, 2.5), lod: 0, post: 0, shadow: 0, tex: 2, fog: 0.018, sunI: 1.45, hemiI: 1.12, inst: 0.9, snow: 800, plank: 200, fish: 1, caus: 1, terr: 0, lights: 0, extra: 0 },
  { name: 'Très haut', desc: 'ombres portées 2048, bloom, anticrénelage 4x, suréchantillonnage, formes lissées, sable en relief, herbiers, une raie d\'ambiance', pr: () => Math.max(Math.min(dpr, 3), 1.5), lod: 1, post: 1, bloom: 0.18, shadow: 2048, tex: 2, fog: 0.016, sunI: 1.65, hemiI: 0.95, inst: 1.1, snow: 1500, plank: 320, fish: 1.3, caus: 1, terr: 1, lights: 0, extra: 1 },
  { name: 'Ultra', desc: 'textures à deux échelles, ombres 4096, lumières des lanternes, résolution doublée, méduses, relief fin', pr: () => Math.max(Math.min(dpr, 2.5), 2), lod: 1, post: 1, bloom: 0.22, shadow: 4096, tex: 3, fog: 0.015, sunI: 1.8, hemiI: 0.9, inst: 1.4, snow: 2200, plank: 480, fish: 1.7, caus: 1, terr: 2, lights: 1, extra: 2 },
  { name: 'Cinéma', desc: 'tout Ultra plus occlusion ambiante, profondeur de champ, grain et aberration, géométrie au maximum, 2 raies d\'ambiance', pr: () => 2, lod: 2, post: 2, bloom: 0.25, shadow: 4096, tex: 3, fog: 0.014, sunI: 1.85, hemiI: 0.85, inst: 1.7, snow: 3000, plank: 600, fish: 2, caus: 1, terr: 2, lights: 1, extra: 3 },
];
let NQ = QUAL.length, qi = coarse ? 1 : 3, curPR = 1, curLod = -1, curTerr = -1, curShadow = -1;

/* ------------------------------------------------------------ rendu */
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas: $('#c'), antialias: devicePixelRatio < 2, powerPreference: 'high-performance' });
} catch (e) { $('#nogl').style.display = 'flex'; throw e; }
const hdrOK = renderer.capabilities.isWebGL2 && (renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float'));
if (!hdrOK) { NQ = 3; qi = Math.min(qi, 2); }
{ const sq = opts.quality === 'auto' ? opts.autoQ : opts.quality; if (Number.isInteger(sq)) qi = clamp(sq, 0, NQ - 1); }
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = opts.brightness;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false;
renderer.info.autoReset = false;
const FOG = 0x344c50;
/** Ambiances lumineuses : eau libre d'un récif, ou grotte (plus sombre, plus brumeuse, presque sans soleil). `k` multiplie la densité du brouillard, `sun` et `hemi` les lumières. */
const MOODS = { reef: { fog: FOG, k: 1, sun: 1, hemi: 1, sky: 0xaebfba, ground: 0x514c3e, key: 0xe3dbc5 }, cave: { fog: 0x293638, k: 1.3, sun: 0.55, hemi: 0.72, sky: 0x9caeaa, ground: 0x45473c, key: 0xc3c8bd } };
let MOOD = MOODS.reef;
const scene = new THREE.Scene();
scene.background = new THREE.Color(FOG);
scene.fog = new THREE.FogExp2(FOG, 0.0165);
const cam = new THREE.PerspectiveCamera(30, 1, 5, 900);

const hemi = new THREE.HemisphereLight(0xaebfba, 0x514c3e, 1.25);
scene.add(hemi);
const SUN_OFF = new THREE.Vector3(-44, 84, 32);
const sun = new THREE.DirectionalLight(0xe3dbc5, 1.6);
sun.position.copy(SUN_OFF);
Object.assign(sun.shadow.camera, { left: -60, right: 60, top: 60, bottom: -60, near: 10, far: 340 });
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.06; sun.shadow.intensity = 0.9;
scene.add(sun); scene.add(sun.target);

/* ------------------------------------------------------------ relief et zones : pilotés par le niveau chargé (voir level.js) */
/**
 * Bruit lent et régulier du fond marin, sans hasard : sert à nuancer la couleur du sable et de la mousse.
 * @param {number} x position en mètres
 * @param {number} z position en mètres
 * @returns {number} valeur entre -1 et 1
 */
function nz(x, z) { return Math.sin(x * 0.21 + Math.sin(z * 0.17) * 1.7) * Math.cos(z * 0.19 + Math.sin(x * 0.13) * 1.3); }
let LV = defaultLevel();
let H = makeHeight(LV);
let WALK = makeWalk(LV);
/** Marge gardée entre un héros et la falaise ou le bord d'une faille, en mètres. */
const WPAD = 0.9;
/** Marge entre un héros et un obstacle (rayon du héros), en mètres. */
const HERO_PAD = 0.8;
/** Longueur maximale d'un morceau de pas pour repousser un héros hors d'un obstacle (m). */
const PUSH_STEP = 0.5;
const micro = microNoise;
let KELPZ = [], REEFZ = [], VENTZ = [], CANYZ = [], GRASSZ = [], ROCKZ = [], vents = [];
let PAN = WORLD + 6, MW = WORLD + 4;
const zw = zoneWeight;
const SPAWN = { x: 0, z: 0 }, wreckPos = { x: 0, z: 0 };
/**
 * Adopte un niveau comme niveau courant : fonction de relief H, dimensions du monde, zones d'algues, de récifs, de cheminées, de canyon, d'herbiers et de roche. Appelée par loadLevel avant de construire le décor.
 * @param {any} L niveau normalisé (level.js)
 */
function applyLevelParams(L) {
  LV = L; H = makeHeight(L); WALK = makeWalk(L); HALF = L.half; MOOD = caveOn(L) ? MOODS.cave : MOODS.reef; audio.setScene(MOOD === MOODS.cave ? 'cave' : 'reef'); { const bs = document.getElementById('benchSub'); if (bs) bs.textContent = L.name + ' · ' + NQ + ' niveaux de qualité'; } scene.background = new THREE.Color(MOOD.fog); /** @type {THREE.FogExp2} */ (scene.fog).color.set(MOOD.fog); const reach = faultReach(L); PAN = HALF + 4 + reach; MW = HALF + 4 + reach;
  KELPZ = L.zones.kelp; REEFZ = L.zones.reef; VENTZ = L.zones.vent; GRASSZ = L.zones.grass; CANYZ = canyonZones(L); ROCKZ = rockZones(L); vents = L.vents;
  SPAWN.x = L.start.x; SPAWN.z = L.start.z; wreckPos.x = L.objective.x; wreckPos.z = L.objective.z;
}
applyLevelParams(LV);
/**
 * Tire une position au hasard en favorisant les zones d'une liste, à bonne distance du départ des héros. Sert au décor instancié.
 * @param {any[]} list zones [x, z, rayon, poids]
 * @param {number} [floor] probabilité minimale en dehors des zones
 * @param {number} [clear] distance minimale au départ
 * @returns {number[]} position [x, z]
 */
function sampleZ(list, floor = 0.02, clear = 9) {
  for (let t = 0; t < 120; t++) {
    const x = rr(-HALF + 3, HALF - 3), z = rr(-HALF + 3, HALF - 3);
    if (Math.hypot(x - SPAWN.x, z - SPAWN.z) < clear) continue;
    if (!WALK.walk(x, z, 2)) continue;
    if (R() < Math.max(floor, zw(list, x, z))) return [x, z];
  }
  if (caveOn(LV)) { const r = LV.terrain.cave.rooms[0]; return [r[0], r[1]]; }
  return [rr(-HALF, HALF), rr(-HALF, HALF)];
}
const aoSpots = [];

const cSA = new THREE.Color(0xc6b99b), cSB = new THREE.Color(0xa99b80), cMoss = new THREE.Color(0x69745a), cRock = new THREE.Color(0x626963);
const tKelp = new THREE.Color(0x657454), tReef = new THREE.Color(0xa88c77), tAsh = new THREE.Color(0x4a4a50), tCany = new THREE.Color(0x8a8272);
/**
 * Calcule la couleur du fond marin en un point : sable, mousse, roche, cendre, teinte des zones, selon l'altitude et la pente. Écrit le résultat dans c, sans rien renvoyer.
 * @param {number} x position
 * @param {number} z position
 * @param {number} h hauteur du relief
 * @param {number} sl pente locale
 * @param {THREE.Color} c couleur de sortie, modifiée sur place
 */
function groundColor(x, z, h, sl, c) {
  c.copy(cSB).lerp(cSA, 0.5 + 0.5 * nz(x * 0.4, z * 0.4));
  c.lerp(cMoss, smooth(0.35, 0.8, nz(x * 0.15 + 9, z * 0.15)) * 0.35);
  c.lerp(tKelp, zw(KELPZ, x, z) * 0.45).lerp(tReef, zw(REEFZ, x, z) * 0.42).lerp(tAsh, zw(VENTZ, x, z) * 0.7).lerp(tCany, zw(CANYZ, x, z) * 0.5);
  const rockMask = clamp(smooth(0.3, 0.95, sl) + smooth(7, 15, h), 0, 1);
  c.lerp(cRock, rockMask);
  const strata = Math.sin(h * 1.15 + nz(x * 0.065, z * 0.065) * 2.4);
  c.multiplyScalar(1 - rockMask * (0.045 + 0.045 * strata));
  // Ondulations de sable adoucies sur les pentes et les zones rocheuses (couleur uniquement).
  const sandMask = (1 - smooth(0.15, 0.65, sl)) * (1 - smooth(5, 12, h));
  const drift = nz(x * 0.045, z * 0.045);
  const bands = Math.sin(x * 0.55 + z * 0.85 + drift * 3.2);
  c.multiplyScalar(1 - sandMask * (0.035 + 0.035 * bands));
  const sediment = smooth(0.12, 0.72, nz(x * 0.085 + 17, z * 0.085 - 11));
  c.lerp(cSB, sandMask * sediment * 0.18);
}

/* terrain en tuiles : chaque tuile est culling par la caméra et par la lumière, donc le monde peut être immense */
const terrainMat = surf(new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1, metalness: 0 }), { a: TX.sand, b: TX.rock, mixB: true, space: 'world', scale: 0.19, amt: 0.95, bump: 0.095, caus: 1 });
const TH = WORLD + 46, NCH = 8, CHS = (2 * TH) / NCH, TSEG = [30, 54, 76];
const terrainRoot = new THREE.Group(); scene.add(terrainRoot);
const terrainCache = {};
/**
 * Hauteur du fond avec ou sans micro-relief fin, estompé près du bord de la carte.
 * @param {number} x position
 * @param {number} z position
 * @param {boolean} hi vrai pour ajouter le micro-relief
 * @returns {number} hauteur
 */
const hgt = (x, z, hi) => H(x, z) + (hi ? micro(x, z) * (1 - smooth(0, 10, WALK.sd(x, z))) : 0);
/**
 * Construit la forme (géométrie) d'une tuile du terrain, une case de la grille, avec le nombre de segments et le détail demandés.
 * @param {number} ci colonne de la tuile
 * @param {number} cj ligne de la tuile
 * @param {number} seg segments par côté
 * @param {boolean} hi vrai pour le relief fin
 * @param {any[]} spots zones d'occlusion ambiante à peindre dans les sommets
 * @returns {THREE.BufferGeometry} la forme de la tuile
 */
function buildTile(ci, cj, seg, hi, spots) {
  const x0 = -TH + ci * CHS, z0 = -TH + cj * CHS, cell = CHS / seg, S1 = seg + 1, B = seg + 3;
  const hs = new Float32Array(B * B);
  for (let j = 0; j < B; j++) for (let i = 0; i < B; i++) hs[j * B + i] = hgt(x0 + (i - 1) * cell, z0 + (j - 1) * cell, hi);
  const n = S1 * S1, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3), c = new THREE.Color();
  const near = spots.filter((s) => { const rm = s.r * 2.6; return s.x + rm > x0 && s.x - rm < x0 + CHS && s.z + rm > z0 && s.z - rm < z0 + CHS; });
  for (let j = 0; j < S1; j++) for (let i = 0; i < S1; i++) {
    const k = j * S1 + i, x = x0 + i * cell, z = z0 + j * cell, h = hs[(j + 1) * B + i + 1];
    const hx = hs[(j + 1) * B + i + 2] - hs[(j + 1) * B + i], hz = hs[(j + 2) * B + i + 1] - hs[j * B + i + 1];
    const gx = -hx / (2 * cell), gz = -hz / (2 * cell), il = 1 / Math.hypot(gx, 1, gz);
    pos[k * 3] = x; pos[k * 3 + 1] = h; pos[k * 3 + 2] = z; nor[k * 3] = gx * il; nor[k * 3 + 1] = il; nor[k * 3 + 2] = gz * il;
    groundColor(x, z, h, Math.hypot(hx, hz) / (2 * cell), c);
    let ao = 1;
    for (let q = 0; q < near.length; q++) { const s = near[q], dx = x - s.x, dz = z - s.z, rm = s.r * 2.6; if (dx > rm || dx < -rm || dz > rm || dz < -rm) continue; ao *= 1 - 0.34 * (1 - smooth(s.r * 0.7, rm, Math.hypot(dx, dz))); }
    c.multiplyScalar(Math.max(ao, 0.5)); col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b;
  }
  const idx = new Uint16Array(seg * seg * 6); let o = 0;
  for (let j = 0; j < seg; j++) for (let i = 0; i < seg; i++) { const a = j * S1 + i, b = a + 1, cc = a + S1, d = cc + 1; idx[o++] = a; idx[o++] = cc; idx[o++] = b; idx[o++] = b; idx[o++] = cc; idx[o++] = d; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeBoundingSphere(); return g;
}
/**
 * Choisit le niveau de détail du terrain (0 simple à 2 fin) et reconstruit les tuiles si besoin. Appelée par setQ.
 * @param {number} level niveau de détail du terrain
 */
function setTerrain(level) {
  if (level === curTerr) return; curTerr = level;
  if (!terrainCache[level]) {
    const grp = new THREE.Group(), hi = level > 0, seg = TSEG[level], spots = hi ? aoSpots : aoSpots.filter((s) => s.core);
    for (let cj = 0; cj < NCH; cj++) for (let ci = 0; ci < NCH; ci++) { const m = new THREE.Mesh(buildTile(ci, cj, seg, hi, spots), terrainMat); m.receiveShadow = true; grp.add(m); }
    terrainCache[level] = grp; terrainRoot.add(grp);
  }
  Object.keys(terrainCache).forEach((k) => { terrainCache[k].visible = +k === level; });
  terrainMat.flatShading = level === 0; terrainMat.needsUpdate = true;
}
/**
 * Retire toutes les tuiles du terrain et leurs ressources. Appelée par clearWorld avant de charger un niveau.
 */
function resetTerrain() {
  Object.keys(terrainCache).forEach((k) => { terrainCache[k].children.forEach((m) => m.geometry.dispose()); terrainRoot.remove(terrainCache[k]); delete terrainCache[k]; });
  curTerr = -1;
}

/* ------------------------------------------------------------ décor instancié */
const qualityMeshes = [], lodDecor = [], worldObjs = [];
/** Parties du monde que construit buildObjects (piliers, coraux, arches, zones dangereuses) : de quoi les refaire seules. */
const objParts = [];
const CELL = 55;
const ONCE = {};
/**
 * Mémorise le résultat d'une fabrique sous une clé, pour ne créer qu'une fois un matériau ou une géométrie partagés.
 * @param {string} k clé de mémorisation
 * @param {() => any} f fabrique appelée à la première demande
 * @returns {any} valeur mémorisée
 */
const once = (k, f) => (k in ONCE ? ONCE[k] : (ONCE[k] = f()));
/**
 * Variation stable d'un objet à l'autre, déduite de sa position : le même objet garde la même teinte d'un chargement à l'autre.
 * @param {number} x position
 * @param {number} z position
 * @param {number} s graine de la variation
 * @returns {number} valeur dans [0, 1[
 */
/** Réglage du rendu marin des falaises intermédiaires : 1 à la qualité 3 et au dessus, 0 sinon (NIV23). */
const uSea = { value: 0 };
/**
 * Matériau des murs (falaises intermédiaires) : la roche habituelle, plus une arête irrégulière (déplacement par bruit déterministe, collision inchangée),
 * des filets de strates tous les 8 m (une règle visuelle des niveaux), des fissures et un pied teinté de sable. Le déplacement et la teinte sont coupés par `uSea` à faible qualité.
 * @returns {THREE.Material}
 */
function wallSeaMaterial() {
  const m = env(0xffffff, 'rock', 0.4, 0.95, 0.14), prev = m.onBeforeCompile;
  const baseKey = m.customProgramCacheKey();
  m.customProgramCacheKey = () => baseKey + '|wall-sea-v4';
  m.onBeforeCompile = (sh, r) => {
    prev.call(m, sh, r); sh.uniforms.uSea = uSea;
    const N = 'float wh(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }\nfloat wn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(wh(i), wh(i + vec3(1,0,0)), f.x), mix(wh(i + vec3(0,1,0)), wh(i + vec3(1,1,0)), f.x), f.y), mix(mix(wh(i + vec3(0,0,1)), wh(i + vec3(1,0,1)), f.x), mix(wh(i + vec3(0,1,1)), wh(i + vec3(1,1,1)), f.x), f.y), f.z); }\n';
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uSea;\n' + N)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n{ vec4 iw = instanceMatrix * vec4(transformed, 1.0); float sc = max(length(instanceMatrix * vec4(normal, 0.0)), 0.01); float amp = (wn(iw.xyz * 0.35) - 0.5) * 0.65 + (wn(iw.xyz * 1.3) - 0.5) * 0.22; transformed += normal * (uSea * amp / sc); }');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uSea;\n' + N)
      .replace('#include <color_fragment>', '#include <color_fragment>\n{ float course = vWP.y / 1.65; float row = floor(course); float along = (vWP.x + vWP.z * 0.73) / 2.8 + mod(row, 2.0) * 0.5; float warp = (wn(vWP * 0.7) - 0.5) * 0.12; vec2 cell = fract(vec2(along, course) + warp); float edge = min(min(cell.x, 1.0-cell.x), min(cell.y, 1.0-cell.y)); float mortar = 1.0-smoothstep(0.018, 0.055, edge); float block = wh(vec3(floor(along), row, 0.0)); float patina = wn(vWP * 0.22); diffuseColor.rgb *= mix(1.0, (0.88 + 0.24 * block) * (1.0 - 0.32 * mortar), uSea); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.76, 0.88, 0.68), smoothstep(0.48, 0.8, patina) * 0.55 * uSea); float band = fract(vWP.y / 8.0); float line = smoothstep(0.0, 0.03, band) * (1.0 - smoothstep(0.05, 0.1, band)); float fis = wn(vec3(vWP.x * 0.5, vWP.y * 1.7, vWP.z * 0.5)); vec3 sandC = vec3(0.62, 0.58, 0.42); float foot = 1.0 - smoothstep(0.4, 4.0 + 1.8 * patina, vWP.y); float growth = smoothstep(0.53, 0.76, patina + 0.12 * fis + 0.15 * foot); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.65, 0.78, 0.48), growth * 0.38 * uSea); diffuseColor.rgb *= mix(1.0, (0.72 + 0.5 * fis) * (1.0 - 0.3 * line * step(0.5, 1.0 - band)), uSea); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * sandC * 1.7, foot * (0.25 + 0.25 * fis) * uSea); diffuseColor.rgb *= 1.0 - 0.28 * line * uSea; }');
  };
  return m;
}
const hv = (x, z, s) => hash2(Math.round(x * 10), Math.round(z * 10), s); // variation stable d'un objet à l'autre
/**
 * Crée un maillage instancié (milliers de copies d'une forme) posé sur le fond marin selon une fonction de placement, avec un nombre de copies proportionnel à la densité du niveau et de la qualité.
 * @param {THREE.BufferGeometry} geo forme
 * @param {THREE.Material} mat matériau
 * @param {number} base nombre de copies visé à qualité moyenne
 * @param {Function} fn place la copie i : (i, dummy, couleur) => void
 * @param {any} [o] options : minQ, fish, couleurs...
 * @returns {THREE.InstancedMesh[]} un maillage instancié par groupe de variantes
 */
function inst(geo, mat, base, fn, o = {}) {
  base *= LV.decor.density;
  const N = Math.ceil(base * 2), g0 = o.lod ? o.lod[0] : geo, d = new THREE.Object3D(), c = new THREE.Color(), cells = new Map(), out = [];
  if (!N) return out;
  for (let i = 0; i < N; i++) {
    d.position.set(0, 0, 0); d.rotation.set(0, 0, 0); d.scale.set(1, 1, 1); c.set(0xffffff); fn(i, d, c); d.updateMatrix();
    const k = Math.floor((d.position.x + WORLD) / CELL) * 16 + Math.floor((d.position.z + WORLD) / CELL); let a = cells.get(k); if (!a) cells.set(k, a = []);
    a.push([d.matrix.clone(), c.clone()]);
  }
  cells.forEach((a) => {
    const m = new THREE.InstancedMesh(g0, mat, a.length);
    a.forEach(([mx, col], i) => { m.setMatrixAt(i, mx); m.setColorAt(i, col); });
    m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true;
    m.castShadow = !!o.cast; m.receiveShadow = true; m.computeBoundingSphere();
    m.userData = { base: a.length / 2, N: a.length, minQ: o.minQ || 0 }; scene.add(m); qualityMeshes.push(m); worldObjs.push(m);
    if (o.lod) lodDecor.push([m, o.lod]); out.push(m);
  });
  return out;
}
const obstacles = [];
/** Toits du niveau (NIV25) : ferment un volume par le haut sans gêner la marche. */
/** @type {{x0:number,z0:number,x1:number,z1:number,y:number,top:number,o:number}[]} */
const ROOFS = [];
/**
 * Niveau plancher d'un héros : obstacles et toits au dessous de lui.
 * @param {any} h héros
 * @returns {number}
 */
const floorOf = (h) => Math.max(obstacles.length ? levelFloor(obstacles, h.pos.x, h.pos.y, h.alt, HERO_PAD) : 0, ROOFS.length ? roofFloor(ROOFS, h.pos.x, h.pos.y, h.alt) : 0);
/** Zones de corail dangereux du niveau : disques où aucun héros n'entre, à aucune altitude (voir hazardsOf). */
const hazards = [];
/** Marge de sécurité que prennent les ordres des héros autour d'une zone dangereuse : plus que la portée de l'embuscade, car le trajet coupe les angles. */
const HAZ_MARGIN = AMBUSH.reach + 1;
/** Matériaux partagés par les anneaux des zones dangereuses, pulsés à chaque image. */
// zone des plantes-poissons : un sol vaseux et sombre (mélange normal qui assombrit) et un anneau rouge terni, bien moins vif que le corail ordinaire
const hazMats = { ring: new THREE.MeshBasicMaterial({ color: 0x9a3340, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }), fill: new THREE.MeshBasicMaterial({ color: 0x1a0c14, transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide }) };

// géométries communes à tous les niveaux (créées une seule fois)
const rockLod = [2, 3, 4].map((d, i) => {
  const g = jitterGeo(new THREE.IcosahedronGeometry(1, d), [0.42, 0.4, 0.38][i]);
  const p = g.attributes.position;
  for (let j = 0; j < p.count; j++) {
    const x = p.getX(j), y = p.getY(j), z = p.getZ(j);
    const strata = 0.92 + 0.08 * Math.cos(9 * y + 2 * x);
    const erosion = 1 - 0.09 * Math.max(0, Math.sin(4 * x + 3 * z + 2 * y));
    const ledge = 1 - 0.10 * Math.exp(-Math.pow((y + 0.22) / 0.24, 2));
    p.setXYZ(j, x * strata * erosion * ledge + 0.10 * y * y, y * 0.88, z * strata * erosion * ledge);
  }
  p.needsUpdate = true;
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
});
const pilLod = [[10, 5, 0.34], [20, 10, 0.3], [32, 18, 0.26]].map(([r, h, a]) => {
  const g = jitterGeo(new THREE.CylinderGeometry(0.7, 1.05, 1, r, h), a);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i), collar = 1 + 0.12 * Math.exp(-Math.pow((Math.abs(y) - 0.39) / 0.065, 2));
    p.setXYZ(i, p.getX(i) * collar, y, p.getZ(i) * collar);
  }
  p.needsUpdate = true; g.computeVertexNormals(); g.computeBoundingSphere();
  return g;
});
const kelpLod = [[5, 12], [7, 18], [9, 28]].map(([r, h]) => {
  const g = new THREE.ConeGeometry(0.2, 4, r, h, true);
  g.translate(0, 2, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), t = clamp(y / 4, 0, 1);
    const blade = 0.65 + 1.65 * Math.sin(Math.PI * t);
    p.setXYZ(i, x * blade + 0.28 * t * t * Math.sin(4.5 * t), y, z * 0.38 + 0.12 * t * t);
  }
  p.needsUpdate = true; g.computeVertexNormals(); g.computeBoundingSphere();
  return g;
});
const kelpMat = std(0x79805a, { emissive: 0x080c04, side: THREE.DoubleSide });
sway(kelpMat, 'kelp', 0.18, 0.75);

/* ---- récifs coralliens : six espèces + formations fixes (têtes de corail et arches) */
const lod3 = (fn) => [0, 1, 2].map(fn);
/**
 * Forme d'un corail branchu à un niveau de détail donné.
 * @param {number} l niveau de détail de 0 à 2
 * @returns {THREE.BufferGeometry}
 */
function branchCoralGeo(l) {
  const rad = [5, 7, 10][l], nb = [5, 6, 8][l], parts = [];
  const trunk = new THREE.ConeGeometry(0.3, 1.7, rad, l + 1); trunk.translate(0, 0.85, 0); parts.push(ni(trunk));
  for (let i = 0; i < nb; i++) {
    const a = i * TAU / nb + 0.3 + 0.17 * Math.sin(i * 2.4), t = 0.55 + (i % 2) * 0.28 + 0.09 * Math.cos(i * 1.7), y0 = 0.6 + 0.12 * i;
    const b = new THREE.ConeGeometry(0.17, 1.15, rad, l + 1); b.translate(0, 0.575, 0); b.rotateZ(t); b.rotateY(a); b.translate(0, y0, 0); parts.push(ni(b));
    const tip = new THREE.IcosahedronGeometry(0.17, l); tip.translate(-Math.sin(t) * 1.15, Math.cos(t) * 1.15, 0); tip.rotateY(a); tip.translate(0, y0, 0); parts.push(ni(tip));
    if (l > 0) for (let s = -1; s <= 1; s += 2) {
      const sb = new THREE.ConeGeometry(0.1, 0.7, rad, 1); sb.translate(0, 0.35, 0); sb.rotateZ(t + 0.75 * s); sb.translate(-Math.sin(t) * 0.62, Math.cos(t) * 0.62, 0); sb.rotateY(a); sb.translate(0, y0, 0); parts.push(ni(sb));
      if (l > 1) { const st = new THREE.IcosahedronGeometry(0.1, 1); st.translate(-Math.sin(t + 0.75 * s) * 0.7, Math.cos(t + 0.75 * s) * 0.7, 0); st.translate(-Math.sin(t) * 0.62, Math.cos(t) * 0.62, 0); st.rotateY(a); st.translate(0, y0, 0); parts.push(ni(st)); }
    }
  }
  return mergeGeometries(parts);
}
/**
 * Forme d'un corail en table (plateau sur pied) à un niveau de détail donné.
 * @param {number} l niveau de détail de 0 à 2
 * @returns {THREE.BufferGeometry}
 */
function tableCoralGeo(l) {
  const rs = [12, 20, 34][l], parts = [];
  const stem = new THREE.CylinderGeometry(0.28, 0.42, 1.0, 7 + l * 3, 1 + l); stem.translate(0, 0.5, 0); parts.push(ni(stem));
  [[1.8, 1.25, 1.05, 0.17], [1.15, 0.8, 1.25, 0.14]].forEach(([r1, r2, y, hh]) => {
    const disc = new THREE.CylinderGeometry(r1, r2, hh, rs, 1 + l); const p = disc.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), r = Math.hypot(x, z); p.setY(i, p.getY(i) + Math.sin(Math.atan2(z, x) * 4 + r) * 0.08 * (r / r1)); }
    disc.translate(0, y, 0); parts.push(ni(jitterGeo(disc, 0.12)));
  });
  return mergeGeometries(parts);
}
/**
 * Forme d'une gorgone en éventail à un niveau de détail donné.
 * @param {number} l niveau de détail de 0 à 2
 * @returns {THREE.BufferGeometry}
 */
function fanCoralGeo(l) {
  const g = new THREE.PlaneGeometry(2.1, 1.9, [2, 4, 8][l], [4, 8, 14][l]); const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i); p.setZ(i, x * x * 0.2 + Math.sin(p.getY(i) * 2.2) * 0.08); p.setY(i, p.getY(i) + 1.0); }
  g.computeVertexNormals(); return g;
}
/**
 * Forme d'une anémone à tentacules à un niveau de détail donné.
 * @param {number} l niveau de détail de 0 à 2
 * @returns {THREE.BufferGeometry}
 */
function anemoneGeo(l) {
  const n = [14, 22, 34][l], parts = [], core = new THREE.CylinderGeometry(0.34, 0.3, 0.4, 8 + l * 4, 1); core.translate(0, 0.2, 0); parts.push(ni(core));
  for (let i = 0; i < n; i++) {
    const a = i * 2.399963, rr1 = 0.12 + 0.2 * ((i * 0.618) % 1), c = new THREE.ConeGeometry(0.05, 0.95, 4 + l, 4, true);
    c.translate(0, 0.475, 0); c.rotateZ(0.25 + 0.5 * ((i * 0.37) % 1)); c.translate(rr1, 0.35, 0); c.rotateY(a); parts.push(ni(c));
  }
  return mergeGeometries(parts);
}
/**
 * Forme d'un groupe de tubes de corail à un niveau de détail donné.
 * @param {number} l niveau de détail de 0 à 2
 * @returns {THREE.BufferGeometry}
 */
const tubeGeo = (l) => { const parts = []; [[0, 0, 1.4], [0.35, 0.1, 1.0], [-0.3, 0.2, 1.2], [0.1, -0.35, 0.8], [-0.15, 0.4, 0.7]].forEach(([x, z, h]) => { const g = new THREE.CylinderGeometry(0.14, 0.2, h, 6 + l * 4, 1 + l, true); g.translate(x, h / 2, z); parts.push(ni(g)); }); return mergeGeometries(parts); };
/**
 * Forme d'un rocher de corail rond (bommie) à un niveau de détail donné.
 * @param {number} l niveau de détail de 0 à 2
 * @returns {THREE.BufferGeometry}
 */
const bommieGeo = (l) => { const parts = []; [[0, 0, 0, 1.0], [0.9, -0.1, 0.4, 0.7], [-0.8, -0.1, 0.5, 0.75], [0.2, 0.1, -0.9, 0.65], [-0.2, 0.55, 0.1, 0.6]].forEach(([x, y, z, s]) => { const g = new THREE.IcosahedronGeometry(s, [2, 3, 4][l]); g.translate(x, y, z); parts.push(ni(jitterGeo(g, 0.2, 0.1))); }); return mergeGeometries(parts); };
/**
 * Forme d'une arche de roche à un niveau de détail donné.
 * @param {number} l niveau de détail de 0 à 2
 * @returns {THREE.BufferGeometry}
 */
const archGeoF = (l) => {
  const g = new THREE.TorusGeometry(3.6, 1.05, [10, 16, 26][l], [18, 30, 52][l], Math.PI);
  const p = g.attributes.position;
  // Érosion asymétrique du volume, sans déplacer les pieds ni réduire le passage.
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const a = Math.atan2(y, x), fade = Math.max(0, Math.sin(a));
    const k = fade * (0.10 * Math.sin(3 * a) + 0.06 * Math.cos(7 * a));
    p.setXYZ(i, x, y * (1 + k), z * (1 + 0.22 * fade * Math.cos(4 * a)));
  }
  p.needsUpdate = true;
  g.computeVertexNormals();
  return jitterGeo(g, 0.16);
};
/**
 * Forme d'une étoile de mer à cinq bras à un niveau de détail donné.
 * @param {number} l niveau de détail de 0 à 2
 * @returns {THREE.BufferGeometry}
 */
const starGeo = (l) => { const arms = []; for (let k = 0; k < 5; k++) { const a = new THREE.ConeGeometry(0.14, 0.8, 4 + l * 2, 1 + l); a.rotateZ(-Math.PI / 2); a.translate(0.4, 0, 0); a.scale(1, 0.4, 1); a.rotateY(k * TAU / 5); arms.push(ni(a)); } return mergeGeometries(arms); };
/**
 * Forme d'un oursin hérissé d'épines à un niveau de détail donné.
 * @param {number} l niveau de détail de 0 à 2
 * @returns {THREE.BufferGeometry}
 */
const urchinGeo = (l) => {
  const sp = [], up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion(), n = [26, 40, 64][l];
  sp.push(ni(new THREE.IcosahedronGeometry(0.2, 1 + l)));
  for (let k = 0; k < n; k++) {
    const y = 1 - (k / (n - 1)) * 2, rad = Math.sqrt(1 - y * y), th = k * 2.399963, dir = new THREE.Vector3(Math.cos(th) * rad, y, Math.sin(th) * rad);
    const s = new THREE.ConeGeometry(0.025, 0.5, 4, 1); s.translate(0, 0.38, 0); q.setFromUnitVectors(up, dir); s.applyQuaternion(q); sp.push(ni(s));
  }
  return mergeGeometries(sp);
};
/**
 * Forme d'une algue à bulbe sur tige à un niveau de détail donné.
 * @param {number} l niveau de détail de 0 à 2
 * @returns {THREE.BufferGeometry}
 */
const bulbGeo = (l) => { const stalk = new THREE.CylinderGeometry(0.02, 0.03, 0.6, 4 + l * 2, 1); stalk.translate(0, 0.3, 0); const orb = new THREE.IcosahedronGeometry(0.11, l); orb.translate(0, 0.65, 0); return mergeGeometries([ni(stalk), ni(orb)]); };
/**
 * Fabrique la fonction de couleur d'une instance : une teinte choisie parmi une liste, légèrement variée au hasard.
 * @param {number[]} hues teintes de 0 à 1
 * @param {number} sat saturation
 * @param {number} lo luminosité minimale
 * @param {number} hi luminosité maximale
 * @returns {(i: number, c: THREE.Color) => THREE.Color} fonction de coloration
 */
const cInst = (hues, sat, lo, hi) => (i, c) => c.setHSL(hues[i % hues.length] + rr(-0.025, 0.025), sat, rr(lo, hi), THREE.SRGBColorSpace);
const REEFHUE = [0.04, 0.08, 0.12, 0.95, 0.46, 0.17];

/* décor d'ambiance : dépend des zones du niveau et de sa graine, jamais des objets posés à la main */
/**
 * Construit le décor d'ambiance (rochers, algues, coraux, herbiers) à partir des zones et de la graine du niveau chargé.
 * Ne dépend jamais des objets posés à la main : ceux-ci sont dans buildObjects.
 */
function buildDecor() {
  // rochers
  inst(null, once('mRock', () => env(0xffffff, 'rock', 0.55, 0.95, 0.12)), 190, (i, d, c) => {
    const [x, z] = sampleZ(ROCKZ, 0.06, 9), s = 0.3 + Math.pow(R(), 1.6) * 1.9;
    d.position.set(x, H(x, z) + s * 0.15, z); d.rotation.set(R() * 3, R() * 3, R() * 3);
    const slab = hv(x,z,81) > 0.65;
    d.scale.set(s * rr(0.8, 1.4) * (slab ? 1.35 : 1), s * rr(0.5, 0.9) * (slab ? 0.65 : 1), s * rr(0.8, 1.4));
    c.setHSL(0.12 + rr(-0.03, 0.03), rr(0.05, 0.16), rr(0.3, 0.46), THREE.SRGBColorSpace);
    if (s > 1.0) aoSpots.push({ x, z, r: s * 1.2, core: i < 140 });
  }, { cast: true, lod: rockLod });
  // algues
  {
    const centers = Array.from({ length: 24 }, () => sampleZ(KELPZ, 0.03, 9));
    inst(null, kelpMat, 140, (i, d, c) => {
      const [cx, cz] = centers[i % 24], spread = 0.55 + hv(cx,cz,82) * 0.65, x = cx + rr(-2.8, 2.8) * spread, z = cz + rr(-2.8, 2.8) / spread;
      d.position.set(x, H(x, z) - 0.1, z); d.scale.set(rr(0.8, 1.4), rr(0.7, 1.7), rr(0.8, 1.4));
      c.setHSL(rr(0.19, 0.28), rr(0.22, 0.38), rr(0.3, 0.42), THREE.SRGBColorSpace);
    }, { cast: true, lod: kelpLod });
  }
  inst(null, once('mBranch', () => env(0xffffff, 'pore', 1.0, 0.8, 0.05, { emissive: 0x100908 })), 90, (i, d, c) => {
    const [x, z] = sampleZ(REEFZ, 0.02, 9), s = rr(0.7, 1.8);
    d.position.set(x, H(x, z) - 0.1, z); d.rotation.y = R() * TAU; d.scale.set(s, s * rr(0.8, 1.3), s); cInst(REEFHUE, 0.32, 0.36, 0.48)(i, c);
  }, { cast: true, lod: once('gBranch', () => lod3(branchCoralGeo)) });
  inst(null, once('mTable', () => env(0xffffff, 'pore', 0.8, 0.8, 0.08, { emissive: 0x090c04 })), 28, (i, d, c) => {
    const [x, z] = sampleZ(REEFZ, 0.02, 9), s = rr(0.7, 1.5);
    d.position.set(x, H(x, z) - 0.1, z); d.rotation.y = R() * TAU; d.scale.set(s, s * rr(0.8, 1.2), s); cInst([0.52, 0.13, 0.07, 0.9], 0.5, 0.42, 0.54)(i, c);
  }, { cast: true, lod: once('gTable', () => lod3(tableCoralGeo)) });
  inst(null, once('mBrain', () => env(0xffffff, 'pore', 0.8, 0.8, 0.18, { emissive: 0x0c0b04 })), 40, (i, d, c) => {
    const [x, z] = sampleZ(REEFZ, 0.02, 9), s = rr(0.5, 1.3);
    d.position.set(x, H(x, z) + s * 0.1, z); d.rotation.y = R() * TAU; d.scale.set(s * 1.25, s * 0.75, s * 1.25); cInst([0.14, 0.2, 0.04], 0.55, 0.4, 0.52)(i, c);
  }, { lod: rockLod.map((g) => g) });
  {
    const fanMat = once('mFan', () => { const m = new THREE.MeshStandardMaterial({ color: 0xffffff, alphaMap: TX.fanA, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.8, emissive: 0x0c0608 }); smoothMats.push(m); return m; });
    inst(null, fanMat, 46, (i, d, c) => {
      const [x, z] = sampleZ(REEFZ, 0.015, 9), s = rr(0.8, 1.7);
      d.position.set(x, H(x, z) - 0.15, z); d.rotation.y = R() * TAU; d.scale.set(s, s, s); cInst([0.78, 0.02, 0.1, 0.92], 0.6, 0.45, 0.58)(i, c);
    }, { cast: true, lod: once('gFan', () => lod3(fanCoralGeo)) });
    const anMat = once('mAnem', () => { const m = std(0xffffff, { emissive: 0x10090c, side: THREE.DoubleSide }); sway(m, 'anemone', 0.22, 1.4); return m; });
    inst(null, anMat, 36, (i, d, c) => {
      const [x, z] = sampleZ([...REEFZ, ...GRASSZ], 0.015, 9), s = rr(0.8, 1.6);
      d.position.set(x, H(x, z) - 0.05, z); d.rotation.y = R() * TAU; d.scale.set(s, s, s); cInst([0.88, 0.05, 0.75, 0.55], 0.7, 0.5, 0.62)(i, c);
    }, { minQ: 2, lod: once('gAnem', () => lod3(anemoneGeo)) });
  }
  inst(null, once('mTube', () => env(0xffffff, 'spot', 1.6, 0.7, 0.04, { emissive: 0x081015, side: THREE.DoubleSide })), 36, (i, d, c) => {
    const [x, z] = sampleZ(REEFZ, 0.015, 9), s = rr(0.8, 1.8);
    d.position.set(x, H(x, z) - 0.05, z); d.rotation.y = R() * TAU; d.scale.set(s, s, s); c.setHSL(rr(0.52, 0.72), 0.8, rr(0.5, 0.62), THREE.SRGBColorSpace);
  }, { lod: once('gTube', () => lod3(tubeGeo)) });
  // herbiers, étoiles de mer, oursins (niveaux élevés)
  {
    const grassMat = once('mGrass', () => { const m = std(0xffffff, { side: THREE.DoubleSide, emissive: 0x040a04 }); sway(m, 'grass', 0.16, 0.85); return m; });
    const gl = once('gGrass', () => [[1, 4], [2, 6], [2, 10]].map(([w, h]) => { const g = new THREE.PlaneGeometry(0.16, 1.3, w, h); g.translate(0, 0.65, 0); return g; }));
    const gc = Array.from({ length: 30 }, () => sampleZ(GRASSZ, 0.01, 5));
    inst(null, grassMat, 520, (i, d, c) => {
      const [cx, cz] = gc[i % 30], x = cx + rr(-2.4, 2.4), z = cz + rr(-2.4, 2.4), s = rr(0.6, 1.5);
      d.position.set(x, H(x, z) - 0.05, z); d.rotation.y = R() * TAU; d.scale.set(s, s, s);
      c.setHSL(rr(0.18, 0.29), 0.32, rr(0.30, 0.44), THREE.SRGBColorSpace);
    }, { minQ: 3, lod: gl });
    inst(null, once('mStar', () => env(0xffffff, 'spot', 1.8, 0.7, 0.04, { emissive: 0x401400 })), 40, (i, d, c) => {
      const [x, z] = sampleZ([...GRASSZ, ...REEFZ], 0.02, 6), s = rr(0.7, 1.3);
      d.position.set(x, H(x, z) + 0.06, z); d.rotation.y = R() * TAU; d.scale.set(s, s, s);
      c.setHSL(rr(0.02, 0.08), 0.85, rr(0.45, 0.58), THREE.SRGBColorSpace);
    }, { minQ: 3, lod: once('gStar', () => lod3(starGeo)) });
    inst(null, once('mUrchin', () => std(0xffffff, { emissive: 0x180830 })), 34, (i, d, c) => {
      const [x, z] = sampleZ(ROCKZ, 0.02, 7), s = rr(0.8, 1.5);
      d.position.set(x, H(x, z) + 0.2 * s, z); d.rotation.y = R() * TAU; d.scale.set(s, s, s);
      c.setHSL(rr(0.72, 0.8), 0.55, rr(0.22, 0.34), THREE.SRGBColorSpace);
    }, { minQ: 3, lod: once('gUrchin', () => lod3(urchinGeo)) });
  }
  // bulbes lumineux près des cheminées
  {
    const vz = [...VENTZ, ...(LV.zones.reef.length ? [LV.zones.reef[0].slice(0, 2).concat([34, 0.35])] : [])];
    inst(null, once('mBulb', () => new THREE.MeshBasicMaterial({ color: 0xffffff })), 80, (i, d, c) => {
      const [x, z] = sampleZ(vz, 0.01, 9), s = rr(0.7, 1.6);
      d.position.set(x, H(x, z), z); d.scale.set(s, s, s); c.setHSL([0.48, 0.45, 0.12, 0.48][i % 4], 0.28, 0.34, THREE.SRGBColorSpace);
    }, { lod: once('gBulb', () => lod3(bulbGeo)) });
  }
  // Galets bas : groupes irréguliers, sans ombre portée ni collision.
  const pebbleCenters = Array.from({length: 18}, () => sampleZ(ROCKZ, 0.02, 5));
  inst(once('gPebbleV4', () => new THREE.IcosahedronGeometry(1,0)), once('mPebbleV4', () => env(0xffffff,'rock',1.2,0.65,0.035)), 72, (i,d,c) => {
    const [cx,cz] = pebbleCenters[i % pebbleCenters.length], x = cx + rr(-1.6,1.6), z = cz + rr(-1.1,1.1), size = rr(0.10,0.32);
    d.position.set(x,H(x,z)-size*0.08,z); d.rotation.set(0.1,R()*TAU,0.2); d.scale.set(size,size*0.40,size*0.72);
    c.setHSL(0.10+hv(x,z,83)*0.05,0.12,0.34+hv(x,z,84)*0.12);
  }, {minQ:3});
}

/* objets posés (piliers, têtes de corail, arches) : ce sont eux que l'éditeur déplace et que la validation vérifie */
/**
 * Dessine une zone de corail dangereux : un disque et un anneau rouges qui suivent le relief du fond.
 * @param {{x:number,z:number,r:number}} z zone (centre et rayon, en mètres)
 * @returns {THREE.Group} groupe ajouté à la scène
 */
function hazardZone(z, all = [], self = 0) {
  const grp = new THREE.Group(), seg = 72, rings = Math.max(3, Math.round(z.r / 2.5));
  /** Disque ou anneau dont chaque sommet est posé sur le relief : de r0 à r1, en n anneaux. */
  const skin = (r0, r1, n, ring) => {
    const pos = [], idx = [];
    // zones qui se recouvrent : le sol sombre n'est dessiné qu'une fois et l'anneau suit le contour de l'ensemble (pas de trait au milieu)
    const inside = (x, zz) => all.some((o, j) => o !== z && (ring || j < self) && Math.hypot(x - o.x, zz - o.z) < o.r - (ring ? 0.3 : 0));
    for (let k = 0; k <= n; k++) for (let i = 0; i < seg; i++) { const a = i / seg * TAU, r = r0 + (r1 - r0) * k / n, x = z.x + Math.cos(a) * r, zz = z.z + Math.sin(a) * r; pos.push(x, H(x, zz) + 0.22, zz); }
    for (let k = 0; k < n; k++) for (let i = 0; i < seg; i++) { const a = k * seg + i, b = k * seg + (i + 1) % seg, c = (k + 1) * seg + i, d = (k + 1) * seg + (i + 1) % seg; { const cx = (pos[a * 3] + pos[b * 3] + pos[c * 3] + pos[d * 3]) / 4, cz = (pos[a * 3 + 2] + pos[b * 3 + 2] + pos[c * 3 + 2] + pos[d * 3 + 2]) / 4; if (!inside(cx, cz)) idx.push(a, c, b, b, c, d); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); return g;
  };
  const fill = new THREE.Mesh(skin(0.01, z.r, rings), hazMats.fill), edge = new THREE.Mesh(skin(Math.max(0.1, z.r - 0.5), z.r, 1, true), hazMats.ring);
  fill.renderOrder = edge.renderOrder = 4; fill.frustumCulled = edge.frustumCulled = false; grp.add(fill, edge); scene.add(grp); return grp;
}
/**
 * Rendu des formes de corail posées à la main : géométrie à trois niveaux de détail, matériau, placement d'une instance et couleur.
 * Les matériaux et les formes sont partagés avec le décor d'ambiance (même clé dans `once`).
 * @type {Record<string, {geo: () => THREE.BufferGeometry[], mat: () => THREE.Material, place: (d: THREE.Object3D, x: number, z: number, s: number, sy: number, yaw: number) => void, color: (i: number, c: THREE.Color, x: number, z: number) => void}>}
 */
const CORAL_RENDER = {
  head: {
    geo: () => once('gBommie', () => lod3(bommieGeo)), mat: () => once('mBommie', () => env(0xffffff, 'pore', 0.5, 0.85, 0.2, { emissive: 0x2a1020 })),
    place: (d, x, z, s, sy, yaw) => { d.position.set(x, H(x, z) + s * 0.35, z); d.rotation.set(0, yaw, 0); d.scale.set(s, s * sy, s); },
    color: (i, c, x, z) => c.setHSL(REEFHUE[i % 6] + (hv(x, z, 3) - 0.5) * 0.06, 0.5, 0.4 + hv(x, z, 4) * 0.14, THREE.SRGBColorSpace),
  },
  branch: {
    geo: () => once('gBranch', () => lod3(branchCoralGeo)), mat: () => once('mBranch', () => env(0xffffff, 'pore', 1.0, 0.8, 0.05, { emissive: 0x100908 })),
    place: (d, x, z, s, sy, yaw) => { d.position.set(x, H(x, z) - 0.1, z); d.rotation.set(0, yaw, 0); d.scale.set(s * 0.8, s * 0.8 * sy, s * 0.8); },
    color: (i, c, x, z) => c.setHSL(REEFHUE[i % 6] + (hv(x, z, 3) - 0.5) * 0.05, 0.6, 0.44 + hv(x, z, 4) * 0.12, THREE.SRGBColorSpace),
  },
  table: {
    geo: () => once('gTable', () => lod3(tableCoralGeo)), mat: () => once('mTable', () => env(0xffffff, 'pore', 0.8, 0.8, 0.08, { emissive: 0x090c04 })),
    place: (d, x, z, s, sy, yaw) => { d.position.set(x, H(x, z) - 0.1, z); d.rotation.set(0, yaw, 0); d.scale.set(s * 0.7, s * 0.7 * sy, s * 0.7); },
    color: (i, c, x, z) => c.setHSL([0.52, 0.13, 0.07, 0.9][i % 4] + (hv(x, z, 3) - 0.5) * 0.04, 0.5, 0.42 + hv(x, z, 4) * 0.12, THREE.SRGBColorSpace),
  },
  brain: {
    geo: () => rockLod, mat: () => once('mBrain', () => env(0xffffff, 'pore', 0.8, 0.8, 0.18, { emissive: 0x0c0b04 })),
    place: (d, x, z, s, sy, yaw) => { d.position.set(x, H(x, z) + s * 0.1, z); d.rotation.set(0, yaw, 0); d.scale.set(s * 1.05, s * 0.65 * sy, s * 1.05); },
    color: (i, c, x, z) => c.setHSL([0.14, 0.2, 0.04][i % 3] + (hv(x, z, 3) - 0.5) * 0.03, 0.55, 0.4 + hv(x, z, 4) * 0.12, THREE.SRGBColorSpace),
  },
  fan: {
    geo: () => once('gFan', () => lod3(fanCoralGeo)), mat: () => once('mFan', () => { const m = new THREE.MeshStandardMaterial({ color: 0xffffff, alphaMap: TX.fanA, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.8, emissive: 0x0c0608 }); smoothMats.push(m); return m; }),
    place: (d, x, z, s, sy, yaw) => { d.position.set(x, H(x, z) - 0.15, z); d.rotation.set(0, yaw, 0); d.scale.set(s * 0.9, s * 0.9 * sy, s * 0.9); },
    color: (i, c, x, z) => c.setHSL([0.78, 0.02, 0.1, 0.92][i % 4] + (hv(x, z, 3) - 0.5) * 0.04, 0.6, 0.45 + hv(x, z, 4) * 0.12, THREE.SRGBColorSpace),
  },
  tube: {
    geo: () => once('gTube', () => lod3(tubeGeo)), mat: () => once('mTube', () => env(0xffffff, 'spot', 1.6, 0.7, 0.04, { emissive: 0x081015, side: THREE.DoubleSide })),
    place: (d, x, z, s, sy, yaw) => { d.position.set(x, H(x, z) - 0.05, z); d.rotation.set(0, yaw, 0); d.scale.set(s * 1.1, s * 1.1 * sy, s * 1.1); },
    color: (i, c, x, z) => c.setHSL(0.52 + hv(x, z, 3) * 0.2, 0.8, 0.5 + hv(x, z, 4) * 0.12, THREE.SRGBColorSpace),
  },
};
/**
 * Construit les objets posés du niveau (piliers, têtes de corail, arches) et remplit la liste des obstacles utilisée par les règles.

 * @param {any} L niveau au format de level.js
 */
function buildObjects(L) {
  objParts.length = 0;
  obstacles.length = 0; obstaclesOf(L).forEach((o) => obstacles.push(o)); ROOFS.length = 0; roofsOf(L).forEach((r) => ROOFS.push(r)); buildProps(L);
  hazards.length = 0; hazardsOf(L).forEach((o) => hazards.push(o)); hazards.forEach((z, zi) => { const hz = hazardZone(z, hazards, zi); hz.userData.cat = 'hazard'; worldObjs.push(hz); objParts.push(hz); });
  const d = new THREE.Object3D(), c = new THREE.Color();
  const P = L.objects.filter((b) => b.t === 'pillar');
  if (P.length) {
    const m = new THREE.InstancedMesh(pilLod[0], once('mPil', () => env(0xffffff, 'rock', 0.4, 0.95, 0.14)), P.length);
    P.forEach(({ x, z, r, h, yaw }, i) => {
      d.position.set(x, H(x, z) + h / 2 - 0.4, z); d.scale.set(r, h, r); d.rotation.set(0, yaw, 0); d.updateMatrix(); m.setMatrixAt(i, d.matrix);
      c.setHSL(0.12 + (hv(x, z, 1) - 0.5) * 0.06, 0.13, 0.34 + hv(x, z, 2) * 0.12); m.setColorAt(i, c); aoSpots.push({ x, z, r: r * 1.1, core: true, obj: true });
    });
    m.castShadow = true; m.receiveShadow = true; m.userData.cat = 'pillar'; scene.add(m); lodDecor.push([m, pilLod]); worldObjs.push(m); objParts.push(m);
  }
  // coraux : une série d'instances par forme (tête, branchu, table, cerveau, éventail, orgue), les dangereux à part pour pouvoir les masquer ; ceux d'un relief infranchissable sont des têtes dangereuses
  const BK = {};
  L.objects.filter((o) => o.t === 'bommie').concat(reliefCorals(L), wallCorals(L)).forEach((o) => { const key = (o.k || 'head') + (o.hz > 0 ? ':h' : ''); (BK[key] = BK[key] || []).push(o); });
  Object.keys(BK).forEach((key) => {
    const kind = key.split(':')[0], B = BK[key], cr = CORAL_RENDER[kind], bg = cr.geo(), m = new THREE.InstancedMesh(bg[0], cr.mat(), B.length);
    B.forEach(({ x, z, s, sy, yaw, hz, up }, i) => {
      cr.place(d, x, z, s, sy, yaw); if (up) d.position.y += up; d.updateMatrix(); m.setMatrixAt(i, d.matrix);
      if (hz > 0) c.setHSL(0.96 + (hv(x, z, 3) - 0.5) * 0.04, 0.34, 0.26 + hv(x, z, 4) * 0.07, THREE.SRGBColorSpace);
      else cr.color(i, c, x, z);
      m.setColorAt(i, c); aoSpots.push({ x, z, r: s * CORAL[kind].r * 1.3, core: true, obj: true });
    });
    m.castShadow = kind !== 'fan'; m.receiveShadow = true; m.userData.cat = key.endsWith(':h') ? 'hazard' : 'coral'; scene.add(m); lodDecor.push([m, bg]); worldObjs.push(m); objParts.push(m);
  });
  const A = L.objects.filter((b) => b.t === 'arch');
  if (A.length) {
    const ag = once('gArch', () => lod3(archGeoF)), m = new THREE.InstancedMesh(ag[0], once('mArch', () => env(0xffffff, 'rock', 0.45, 0.95, 0.14)), A.length);
    A.forEach(({ x, z, s, yaw }, i) => {
      d.position.set(x, H(x, z) - 0.4, z); d.rotation.set(0, yaw, 0); d.scale.set(s, s, s); d.updateMatrix(); m.setMatrixAt(i, d.matrix);
      c.setHSL(0.13 + (hv(x, z, 1) - 0.5) * 0.08, 0.14, 0.32 + hv(x, z, 2) * 0.14, THREE.SRGBColorSpace); m.setColorAt(i, c);
      [-1, 1].forEach((k) => aoSpots.push({ x: x + k * 3.6 * s * Math.cos(yaw), z: z - k * 3.6 * s * Math.sin(yaw), r: 1.8 * s, core: true, obj: true }));
    });
    m.castShadow = true; m.receiveShadow = true; m.userData.cat = 'arch'; scene.add(m); lodDecor.push([m, ag]); worldObjs.push(m); objParts.push(m);
  }
  // Petits fragments enfouis autour des fondations, sans obstacle ni emprise jouable supplémentaire.
  const rubble = [];
  const scatterFoot = (/** @type {number} */ x, /** @type {number} */ z, /** @type {number} */ r, /** @type {string} */ cat) => {
    for (let j = 0; j < 5; j++) {
      const angle = j * Math.PI * 0.4 + hv(x, z, 70) * 2;
      const dist = r * (0.65 + 0.30 * hv(x, z, 71 + j));
      const px = x + Math.cos(angle) * dist, pz = z + Math.sin(angle) * dist;
      const size = Math.min(0.42, r * 0.18) * (0.55 + hv(px, pz, 77) * 0.45);
      if (size > 0.04) rubble.push({ x: px, z: pz, size, angle, cat });
    }
  };
  P.forEach(({x,z,r}) => scatterFoot(x,z,r,'pillar'));
  A.forEach(({x,z,s,yaw}) => {
    for (const k of [-1,1]) scatterFoot(x+k*3.6*s*Math.cos(yaw),z-k*3.6*s*Math.sin(yaw),s,'arch');
  });
  for (const cat of ['pillar','arch']) {
    const pieces = rubble.filter(p => p.cat === cat);
    if (!pieces.length) continue;
    const g = once('gFootRubbleV4', () => new THREE.IcosahedronGeometry(1,0));
    const mat = once('mFootRubbleV4', () => env(0xffffff,'rock',0.8,0.8,0.06));
    const m = new THREE.InstancedMesh(g,mat,pieces.length);
    pieces.forEach(({x,z,size,angle},i) => {
      d.position.set(x,H(x,z)-size*0.12,z); d.rotation.set(0.2,angle,0.3); d.scale.set(size,size*0.48,size*0.75); d.updateMatrix();
      m.setMatrixAt(i,d.matrix); c.setHSL(0.12,0.12,0.30+hv(x,z,78)*0.12); m.setColorAt(i,c);
    });
    m.receiveShadow = true; m.userData = {cat,base:pieces.length,N:pieces.length,minQ:3};
    m.visible = qi >= 3; scene.add(m); worldObjs.push(m); objParts.push(m); qualityMeshes.push(m);
  }
  // murs : un parallélépipède par mur, arrondi à chaque bout par un cylindre (même forme que la capsule des règles)
  const WL = L.objects.filter((b) => b.t === 'wall');
  if (WL.length) {
    const mat = once('mWallSea', wallSeaMaterial), box = once('gWallBoxSea', () => new THREE.BoxGeometry(1, 1, 1, 16, 10, 2)), cyl = once('gWallCylSea', () => new THREE.CylinderGeometry(0.5, 0.5, 1, 18, 10));
    const mb = new THREE.InstancedMesh(box, mat, WL.length), mc = new THREE.InstancedMesh(cyl, mat, WL.length * 2);
    WL.forEach((w, i) => {
      const len = Math.hypot(w.bx - w.ax, w.bz - w.az), top = H(w.x, w.z) + w.h, base = Math.min(H(w.ax, w.az), H(w.bx, w.bz), H(w.x, w.z)) - 2, ht = top - base, yy = -Math.atan2(w.bz - w.az, w.bx - w.ax);
      d.position.set(w.x, base + ht / 2, w.z); d.rotation.set(0, yy, 0); d.scale.set(len, ht, w.w); d.updateMatrix(); mb.setMatrixAt(i, d.matrix);
      [[w.ax, w.az], [w.bx, w.bz]].forEach(([ex, ez], k) => { d.position.set(ex, base + ht / 2, ez); d.rotation.set(0, 0, 0); d.scale.set(w.w, ht, w.w); d.updateMatrix(); mc.setMatrixAt(i * 2 + k, d.matrix); });
      c.setHSL(0.12 + (hv(w.x, w.z, 1) - 0.5) * 0.06, 0.12, 0.32 + hv(w.x, w.z, 2) * 0.1); mb.setColorAt(i, c); mc.setColorAt(i * 2, c); mc.setColorAt(i * 2 + 1, c);
    });
    [mb, mc].forEach((m) => { m.castShadow = true; m.receiveShadow = true; m.userData.cat = 'wall'; scene.add(m); worldObjs.push(m); objParts.push(m); });
    // concrétions (rochers coquillés, coraux inertes, algues en rideau) au pied et sur le sommet : deux lots d'instances pour tous les murs, qualité 3 et au dessus, aucun travail par image
    const rocks = [], weeds = [], coping = [];
    WL.forEach((w) => {
      const len = Math.hypot(w.bx - w.ax, w.bz - w.az), ux = (w.bx - w.ax) / (len || 1), uz = (w.bz - w.az) / (len || 1), nx = -uz, nz = ux, top = H(w.x, w.z) + w.h;
      // Couronnement de pierres disjointes, légèrement saillant, sans obstacle supplémentaire.
      const blocks = Math.max(1, Math.ceil(len / 2.4)), span = len / blocks;
      for (let j = 0; j < blocks; j++) {
        const t = (j + 0.5) * span, x = w.ax + ux * t, z = w.az + uz * t;
        const h = Math.min(w.h * 0.12, 0.22 + hv(x, z, 61) * 0.18);
        if (h > 0 && span > 0.1 && hv(x, z, 62) > 0.12) coping.push([x, top - h * 0.25, z, span * 0.94, h, w.w * 0.96, -Math.atan2(uz, ux)]);
      }
      for (let s = 0; s <= len; s += 1.8) {
        const px = w.ax + ux * s, pz = w.az + uz * s, side = hv(px, pz, 41) < 0.5 ? -1 : 1, off = w.w / 2 + (hv(px, pz, 42) - 0.3) * 0.8, x = px + nx * off * side, z = pz + nz * off * side;
        if (hv(px, pz, 43) < 0.7) rocks.push([x, H(x, z) + 0.1, z, 0.5 + hv(px, pz, 44) * 0.9]);
        if (hv(px, pz, 45) < 0.45) weeds.push([x, H(x, z), z, 1.4 + hv(px, pz, 46) * 2.6, hv(px, pz, 47)]);
        if (hv(px, pz, 48) < 0.25) weeds.push([px, top, pz, 1.0 + hv(px, pz, 49) * 1.8, hv(px, pz, 50)]);
      }
    });
    const mkInst = (/** @type {THREE.BufferGeometry} */ g, /** @type {any[]} */ list, /** @type {(a:any[], i:number, m:THREE.InstancedMesh)=>void} */ put, /** @type {THREE.Material} */ mt) => {
      if (!list.length) return; const m = new THREE.InstancedMesh(g, mt, list.length);
      list.forEach((a, i) => put(a, i, m)); m.userData = { base: list.length, N: list.length, minQ: 3, cat: 'wall' }; m.castShadow = false; m.receiveShadow = true; scene.add(m); qualityMeshes.push(m); worldObjs.push(m); objParts.push(m); m.visible = qi >= 3;
    };
    mkInst(once('gCopingV4', () => new THREE.BoxGeometry(1, 1, 1)), coping, (a, i, m) => { d.position.set(a[0], a[1], a[2]); d.rotation.set(0, a[6], 0); d.scale.set(a[3], a[4], a[5]); d.updateMatrix(); m.setMatrixAt(i, d.matrix); c.setHSL(0.11, 0.14, 0.40 + hv(a[0], a[2], 63) * 0.10); m.setColorAt(i, c); }, once('mCopingV4', () => env(0xffffff, 'rock', 0.65, 0.8, 0.07)));
    mkInst(once('gWallRock', () => new THREE.IcosahedronGeometry(1, 0)), rocks, (a, i, m) => { d.position.set(a[0], a[1], a[2]); d.rotation.set(a[3], a[3] * 3, 0); d.scale.set(a[3], a[3] * 0.7, a[3]); d.updateMatrix(); m.setMatrixAt(i, d.matrix); c.setHSL(0.09 + (a[3] % 0.1), 0.13, 0.34 + (a[3] % 0.2)); m.setColorAt(i, c); }, once('mWallRock', () => std(0xffffff, { roughness: 0.9 })));
    mkInst(once('gWallWeed', () => new THREE.ConeGeometry(0.16, 1, 5, 1, true)), weeds, (a, i, m) => { d.position.set(a[0], a[1] + a[3] / 2, a[2]); d.rotation.set((a[4] - 0.5) * 0.4, a[4] * 6, (a[4] - 0.5) * 0.3); d.scale.set(1, a[3], 1); d.updateMatrix(); m.setMatrixAt(i, d.matrix); c.setHSL(0.19 + a[4] * 0.09, 0.30, 0.28 + a[4] * 0.12); m.setColorAt(i, c); }, once('mWallWeed', () => std(0xffffff, { roughness: 0.8, side: THREE.DoubleSide })));
  }
  // toits : une grille de barreaux et de poutres (grille de cachot vue d'en haut), jamais une dalle pleine ; un seul lot d'instances, aucun travail par image
  const RF = L.objects.filter((b) => b.t === 'toit');
  if (RF.length) {
    const mat = once('mWall', () => env(0xffffff, 'rock', 0.4, 0.95, 0.14)), box = once('gWallBox', () => new THREE.BoxGeometry(1, 1, 1)), bars = [];
    RF.forEach((r) => {
      const y = r.y + ROOF.th / 2;
      for (let x = r.x - r.w / 2; x <= r.x + r.w / 2 + 1e-6; x += 3) bars.push([x, y, r.z, 0.5, ROOF.th * 0.5, r.d]);
      for (let z = r.z - r.d / 2; z <= r.z + r.d / 2 + 1e-6; z += 8) bars.push([r.x, y - 0.3, z, r.w, ROOF.th * 0.8, 0.9]);
    });
    const m = new THREE.InstancedMesh(box, mat, bars.length);
    bars.forEach(([x, y, z, sx, sy, sz], i) => { d.position.set(x, y, z); d.rotation.set(0, 0, 0); d.scale.set(sx, sy, sz); d.updateMatrix(); m.setMatrixAt(i, d.matrix); c.setHSL(0.56, 0.12, 0.3 + hv(x, z, 5) * 0.08); m.setColorAt(i, c); });
    m.castShadow = false; m.receiveShadow = true; m.userData.cat = 'wall'; scene.add(m); worldObjs.push(m); objParts.push(m);
  }
}

/**
 * Crée un nuage de points (neige marine ou plancton) réparti au hasard dans un volume autour de la caméra.
 * @param {number} n nombre de points
 * @param {number} size taille d'un point
 * @param {number} color couleur
 * @param {number} op opacité
 * @param {number} spread demi largeur du volume
 * @param {number} yMax hauteur maximale
 * @returns {THREE.Points}
 */
function points(n, size, color, op, spread, yMax) {
  const pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { pos[i * 3] = rr(-spread, spread); pos[i * 3 + 1] = rr(0.3, yMax); pos[i * 3 + 2] = rr(-spread, spread); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const p = new THREE.Points(g, new THREE.PointsMaterial({ map: GLOW, size, color, transparent: true, opacity: op, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true }));
  p.frustumCulled = false; p.userData = { n, spread, yMax }; scene.add(p); return p;
}
const snow = points(3000, 0.22, 0xcdeeff, 0.55, 50, 24);
const plankton = points(600, 0.19, 0x9caea5, 0.32, 44, 14);
/**
 * Fait dériver un nuage de points : chute lente, balancement latéral, rebouclage en haut quand un point touche le fond.
 * @param {THREE.Points} p nuage créé par points
 * @param {number} dt temps écoulé
 * @param {number} t temps de jeu
 * @param {number} fall vitesse de chute
 * @param {number} sway2 amplitude du balancement
 */
function driftPoints(p, dt, t, fall, sway2) {
  const a = p.geometry.attributes.position, { n, yMax } = p.userData, n2 = p.geometry.drawRange.count === Infinity ? n : Math.min(n, p.geometry.drawRange.count);
  const arr = /** @type {Float32Array} */ (a.array), sx = sway2 * dt, fd = fall * dt;
  for (let i = 0, j = 0; i < n2; i++, j += 3) {
    let y = arr[j + 1] - fd * (0.6 + (i % 5) * 0.2);
    if (y < 0.2) y = yMax;
    arr[j + 1] = y;
    arr[j] += (0.65 * Math.sin(t * 0.23 + i * 0.07) + 0.35 * Math.sin(t * 0.5 + i)) * sx;
    arr[j + 2] += (0.65 * Math.cos(t * 0.19 + i * 0.07) + 0.35 * Math.cos(t * 0.4 + i * 1.3)) * sx;
  }
  a.needsUpdate = true;
}
let bubbles = null;
/**
 * Construit les cheminées hydrothermales du niveau (cône, lueur, fumée) à partir de LV.vents.
 */
function buildVents() {
  if (!vents.length) { bubbles = null; return; }
  const per = 28, n = vents.length * per, pos = new Float32Array(n * 3);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const p = new THREE.Points(g, once('mBubbles', () => new THREE.PointsMaterial({ map: GLOW, size: 0.35, color: 0xdffbff, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending })));
  p.frustumCulled = false; p.userData = { per, n }; scene.add(p); worldObjs.push(p);
  const cg = once('gVent', () => jitterGeo(new THREE.CylinderGeometry(0.35, 0.9, 1, 7, 2), 0.3)), cm = once('mVent', () => env(0xffffff, 'rock', 0.8, 0.95, 0.1));
  vents.forEach(([x, z]) => {
    const m = new THREE.Mesh(cg, cm); const h = 1.8; m.scale.set(1, h, 1); m.position.set(x, H(x, z) + h / 2 - 0.2, z); m.castShadow = true; m.receiveShadow = true; scene.add(m); worldObjs.push(m);
    const hl = halo(0xd49b62, 3.2, 0.48); hl.position.set(x, H(x, z) + h, z); scene.add(hl); worldObjs.push(hl);
    aoSpots.push({ x, z, r: 1.0, core: true });
  });
  bubbles = p;
}
/**
 * Anime les bulles qui montent des cheminées.
 * @param {number} t temps de jeu
 */
function updateBubbles(t) {
  if (!bubbles) return;
  const { per, n } = bubbles.userData, a = bubbles.geometry.attributes.position, arr = /** @type {Float32Array} */ (a.array);
  // hauteur du sol de chaque source : calculée une fois par source, pas une fois par bulle
  const base = vents.map(([vx, vz]) => H(vx, vz) + 1.8);
  for (let i = 0, j = 0; i < n; i++, j += 3) {
    const v = Math.floor(i / per), k = (t * 0.35 + (i % per) / per) % 1, vx = vents[v][0], vz = vents[v][1];
    arr[j] = vx + Math.sin(i * 12.9 + t) * 0.35 * k; arr[j + 1] = base[v] + k * 13; arr[j + 2] = vz + Math.cos(i * 7.7 + t) * 0.35 * k;
  }
  a.needsUpdate = true;
}
const shafts = [];
for (let i = 0; i < 36; i++) {
  const m = new THREE.Mesh(new THREE.ConeGeometry(rr(3, 5.5), 70, 14, 1, true), new THREE.MeshBasicMaterial({ color: 0x9aada4, transparent: true, opacity: 0.022, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  m.position.set(rr(-WORLD, WORLD), 30, rr(-WORLD, WORLD)); m.rotation.z = 0.28; m.rotation.x = -0.1; m.userData = { ph: R() * 6, minQ: i < 16 ? 0 : 3 }; scene.add(m); shafts.push(m);
}

/* ------------------------------------------------------------ épave */
let objective = null;
/**
 * Construit l'épave objectif : coque, coffre lumineux, faisceau et halo. Fixe la position wreckPos que les héros doivent atteindre.
 */
function buildObjective() {
  const g = new THREE.Group(), wx = wreckPos.x, wz = wreckPos.z;
  g.position.set(wx, H(wx, wz) + 1.2, wz); g.rotation.set(0.05, 0.6, 0.15); g.scale.setScalar(1.7);
  const woodA = once('wA', () => env(0x4e3a2a, 'wood', 1.2, 0.95, 0.05, {}, { space: 'local', mode: 1 })), woodB = once('wB', () => env(0x7a5636, 'wood', 1.2, 0.95, 0.05, {}, { space: 'local', mode: 1 })), woodM = once('wM', () => env(0x7a5636, 'wood', 1.4, 0.95, 0.05, {}, { space: 'local', mode: 2 }));
  const keel = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.5, 21), woodA); keel.position.y = -0.1; g.add(keel);
  const ribPos = [];
  for (let k = 0; k <= 12; k++) {
    const z = -9 + k * 1.5, f = 1 - Math.pow(Math.abs(z) / 10.5, 2) * 0.6, rad = 4.3 * f;
    if (R() < 0.18) continue;
    const arc = Math.PI * (0.75 + R() * 0.25);
    const rib = new THREE.Mesh(new THREE.TorusGeometry(rad, 0.2, 5, 14, arc), woodA);
    rib.rotation.z = -Math.PI / 2 - arc / 2; rib.position.set(0, rad - 0.2, z); g.add(rib); ribPos.push([rad, z]);
  }
  for (let i = 0; i < 16; i++) {
    const [rad, z] = ribPos[i % ribPos.length], a = -Math.PI + 0.35 + R() * (Math.PI - 0.7);
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.0, 1.4), i % 3 ? woodB : woodA);
    b.position.set(rad * Math.cos(a), rad * Math.sin(a) + rad - 0.2, z + 0.75); b.rotation.z = a; g.add(b);
  }
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.32, 11, 6), woodM); mast.position.set(0.5, 3.6, -1.5); mast.rotation.z = 1.05; g.add(mast);
  const spar = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 6, 5), woodM); spar.position.set(4.0, 5.6, -1.5); spar.rotation.z = 0.35; spar.rotation.x = 0.2; g.add(spar);
  const chest = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.75, 0.85), woodB); chest.position.set(0, 0.45, 1.2); g.add(chest);
  const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.43, 0.43, 1.2, 8, 1, false, 0, Math.PI), once('mGold', () => std(0xc9a13c, { emissive: 0x6a4a00 }))); lid.rotation.z = Math.PI / 2; lid.rotation.y = Math.PI / 2; lid.position.set(0, 0.83, 1.2); g.add(lid);
  const hl = halo(0xffd25a, 7, 0.9); hl.position.set(0, 1.4, 1.2); g.add(hl);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 1.3, 20, 12, 1, true), new THREE.MeshBasicMaterial({ color: 0xffd25a, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  beam.position.set(0, 10.5, 1.2); g.add(beam);
  g.userData.beam = beam; g.userData.hl = hl;
  g.traverse((o) => { const m = /** @type {THREE.Mesh} */ (o); if (m.isMesh && o !== beam) { m.castShadow = true; m.receiveShadow = true; } });
  scene.add(g); g.updateMatrixWorld(true); objective = g; worldObjs.push(g);
  [[0, 0, 9], [-6, 6, 6], [6, -6, 6]].forEach(([dx, dz, r]) => aoSpots.push({ x: wx + dx, z: wz + dz, r, core: true }));
  chestLight.position.copy(g.localToWorld(new THREE.Vector3(0, 1.6, 1.2)));
}

/* ------------------------------------------------------------ cônes de vision */
/**
 * Crée un éventail de vision posé au sol : maillage translucide dont la transparence s'estompe vers les bords et le fond.
 * @param {number} range portée en mètres
 * @param {number} fov angle d'ouverture total en radians
 * @param {number} [yo] hauteur au dessus du sol en mètres
 * @returns {{m: THREE.Mesh, range: number, fov: number, N: number, Mr: number, alpha: Float32Array, yo: number, rgb: number[]}} l'éventail, déjà ajouté à la scène
 */
function makeFan(range, fov, yo = 0.14) {
  const N = 24, Mr = 8, nv = 1 + Mr * (N + 1), alpha0 = fanAlphas(N, Mr);
  const RIB = fanRibbons(N, Mr), nt = nv + RIB.verts, pos = new Float32Array(nt * 3), col = new Float32Array(nt * 4), idx = [];
  const alpha = new Float32Array(nt); alpha.set(alpha0);
  for (let k = 0; k < N; k++) idx.push(0, 1 + k, 2 + k);
  for (let r = 0; r < Mr - 1; r++) for (let k = 0; k < N; k++) { const a = 1 + r * (N + 1) + k, b = a + 1, c = a + N + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
  for (let q = 0; q < RIB.quads; q++) { const v = nv + q * 4; idx.push(v, v + 1, v + 2, v + 2, v + 1, v + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 4)); g.setIndex(idx);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false }));
  m.frustumCulled = false; m.renderOrder = 5; scene.add(m);
  const fan = { m, range, fov, N, Mr, nv, alpha, yo, rgb: [1, 0.62, 0.08], rib: RIB, pattern: 'solid', palA: 1 };
  setFanColor(fan, fan.rgb); return fan;
}
/**
 * Découpe le liseré d'un éventail en rubans : l'arc, les deux bords et l'axe, chacun en deux exemplaires (le second sert au motif « double »).
 * @param {number} N divisions de l'arc
 * @param {number} Mr rangées de la pointe au bord
 * @returns {{quads: number, verts: number, lines: {kind: string, n: number, second: boolean}[]}} plan des rubans, un quadrilatère par segment
 */
function fanRibbons(N, Mr) {
  const lines = [];
  for (const second of [false, true]) { lines.push({ kind: 'arc', n: N, second }, { kind: 'left', n: Mr, second }, { kind: 'right', n: Mr, second }, { kind: 'axis', n: Mr, second }); }
  const quads = lines.reduce((s, l) => s + l.n, 0);
  return { quads, verts: quads * 4, lines };
}
/**
 * Colore un éventail de vision d'une couleur [r, g, b] de 0 à 1, en gardant la transparence propre à chaque sommet, et règle son liseré (DET16).
 * Motifs du liseré : plein au calme, tireté en soupçon, double en alerte, pour que l'état se lise aussi sans la couleur.
 * @param {{m: THREE.Mesh, alpha: Float32Array, nv?: number, rib?: any, pattern?: string, palA?: number}} f éventail créé par makeFan
 * @param {number[]} rgb composantes rouge, vert, bleu
 * @param {string} [pattern] 'solid', 'dash' ou 'double'
 * @param {number} [palA] coefficient de transparence de la palette
 */
function setFanColor(f, rgb, pattern = 'solid', palA = 1) {
  const c = f.m.geometry.attributes.color, nv = f.nv ?? c.count; f.pattern = pattern; f.palA = palA;
  for (let i = 0; i < nv; i++) c.setXYZW(i, rgb[0], rgb[1], rgb[2], Math.min(FAN_ALPHA_MAX, f.alpha[i] * palA));
  if (f.rib) {
    const e = rgb.map((v) => v * 0.55 + 0.45); let q = 0;
    for (const l of f.rib.lines) for (let s = 0; s < l.n; s++, q++) {
      const on = l.second ? pattern === 'double' : true, hole = pattern === 'dash' && s % 2 === 1, a = on && !hole ? 1 : 0;
      for (let v = 0; v < 4; v++) c.setXYZW(nv + q * 4 + v, e[0], e[1], e[2], a);
    }
  }
  c.needsUpdate = true;
}
/**
 * Pose un éventail de vision au sol en (x, z) avec le cap yaw, en suivant le relief sommet par sommet, liseré compris.
 * @param {{m: THREE.Mesh, range: number, fov: number, N: number, Mr: number, nv: number, rib: any, yo: number}} f éventail créé par makeFan
 * @param {number} x position en mètres
 * @param {number} z position en mètres
 * @param {number} yaw cap en radians
 */
function updateFan(f, x, z, yaw) {
  const p = f.m.geometry.attributes.position, { N, Mr, range, fov, nv } = f;
  p.setXYZ(0, x, H(x, z) + f.yo, z);
  for (let r = 0; r < Mr; r++) { const dist = range * (r + 1) / Mr; for (let k = 0; k <= N; k++) { const ang = yaw + ((k / N) * 2 - 1) * fov / 2, px = x + Math.sin(ang) * dist, pz = z + Math.cos(ang) * dist; p.setXYZ(1 + r * (N + 1) + k, px, H(px, pz) + f.yo, pz); } }
  let q = 0; const hw = FAN_EDGE_W / 2, pts = [];
  for (const l of f.rib.lines) {
    const sc = l.second ? 0.9 : 1; pts.length = 0;
    for (let s = 0; s <= l.n; s++) {
      const t = s / l.n; let ang, dist;
      if (l.kind === 'arc') { ang = yaw + (t * 2 - 1) * fov * sc / 2; dist = range * sc; } else { ang = yaw + (l.kind === 'left' ? -1 : l.kind === 'right' ? 1 : 0) * fov * sc / 2; dist = range * sc * t; }
      const px = x + Math.sin(ang) * dist, pz = z + Math.cos(ang) * dist; pts.push(px, H(px, pz) + f.yo + 0.03, pz);
    }
    for (let s = 0; s < l.n; s++, q++) {
      const ax = pts[s * 3], ay = pts[s * 3 + 1], az = pts[s * 3 + 2], bx = pts[s * 3 + 3], by = pts[s * 3 + 4], bz = pts[s * 3 + 5];
      const sx = bx - ax, sz = bz - az, dl = Math.hypot(sx, sz) || 1, dx = -sz / dl * hw, dz = sx / dl * hw;
      const o = nv + q * 4; p.setXYZ(o, ax - dx, ay, az - dz); p.setXYZ(o + 1, ax + dx, ay, az + dz); p.setXYZ(o + 2, bx - dx, by, bz - dz); p.setXYZ(o + 3, bx + dx, by, bz + dz);
    }
  }
  p.needsUpdate = true;
}

/* ------------------------------------------------------------ niveaux d'altitude, zones sphériques */
/**
 * Crée la zone de détection sphérique d'un garde de niveau 2 à 4 : coque, fil de fer et anneau d'atteinte au sol.
 * Elle est cachée au départ ; le jeu l'affiche au clic sur le garde, à la touche V ou dans l'éditeur.
 * @param {number} rad rayon de la sphère en mètres
 * @param {number} rg rayon du cercle d'atteinte au sol en mètres
 * @returns {{shell: THREE.Mesh, wire: THREE.Mesh, ring: THREE.Mesh, rad: number, rg: number, show: (v: boolean) => void, color: (rgb: number[]) => void, setRad: (r: number, g: number) => void}} la zone, déjà ajoutée à la scène
 */
function makeSphereZone(rad, rg) {
  /** Fabrique un matériau transparent sans profondeur, sans brouillard ni correction de ton, pour les zones sphériques. */
  const mk = (o) => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false, fog: false, ...o });
  const shell = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 18), mk({ color: 0xffa010, opacity: 0.075, side: THREE.DoubleSide }));
  const wire = new THREE.Mesh(new THREE.SphereGeometry(1, 22, 14), mk({ color: 0xffb040, opacity: 0.15, wireframe: true }));
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.965, 1, 72).rotateX(-Math.PI / 2), mk({ color: 0xffa010, opacity: 0.6, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
  shell.scale.setScalar(rad); wire.scale.setScalar(rad); ring.scale.set(Math.max(rg, 0.01), 1, Math.max(rg, 0.01));
  [shell, wire, ring].forEach((m) => { m.renderOrder = 5; m.frustumCulled = false; m.visible = false; scene.add(m); });
  const z = {
    shell, wire, ring, rad, rg,
    show(v) { shell.visible = wire.visible = v; ring.visible = v && z.rg > 0.5; },
    color(rgb) { const c = new THREE.Color(rgb[0], rgb[1], rgb[2]); shell.material.color.copy(c); wire.material.color.copy(c); ring.material.color.copy(c); },
    setRad(r, g) { z.rad = r; z.rg = g; shell.scale.setScalar(r); wire.scale.setScalar(r); ring.scale.set(Math.max(g, 0.01), 1, Math.max(g, 0.01)); },
  };
  return z;
}
const badgeTex = [0, 1, 2, 3, 4].map((n) => {
  const c = document.createElement('canvas'); c.width = 128; c.height = 64; const x = c.getContext('2d');
  x.fillStyle = 'rgba(6,30,44,0.85)'; x.strokeStyle = 'rgba(160,230,255,0.75)'; x.lineWidth = 3; x.beginPath();
  if (x.roundRect) x.roundRect(4, 8, 120, 48, 16); else x.rect(4, 8, 120, 48);
  x.fill(); x.stroke(); x.fillStyle = '#e9f8ff'; x.font = 'bold 30px system-ui,sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('Niv ' + n, 64, 33);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
});
/**
 * Crée l'étiquette « Niv n » qui flotte au dessus d'un garde, à partir de la texture badgeTex du niveau.
 * @param {number} n niveau d'altitude de 0 à 4
 * @returns {THREE.Sprite}
 */
function badge(n) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: badgeTex[n], depthTest: false, transparent: true, fog: false })); s.scale.set(2.6, 1.3, 1); s.renderOrder = 8; scene.add(s); return s; }
/** Nombre de crans de la jauge de détection affichée au dessus d'un garde en suspicion. */
const GAUGE_STEPS = 16;
/**
 * Fabrique les GAUGE_STEPS + 1 textures d'un anneau qui se remplit dans le sens des aiguilles d'une montre.
 * @param {(k:number) => string} color couleur du remplissage selon la fraction k de 0 à 1
 * @returns {THREE.CanvasTexture[]}
 */
function arcTextures(color) {
  return Array.from({ length: GAUGE_STEPS + 1 }, (_, n) => {
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), k = n / GAUGE_STEPS;
    x.lineCap = 'round'; x.lineWidth = 9; x.strokeStyle = 'rgba(6,30,44,0.75)'; x.beginPath(); x.arc(32, 32, 22, 0, TAU); x.stroke();
    if (k > 0) { x.strokeStyle = color(k); x.beginPath(); x.arc(32, 32, 22, -Math.PI / 2, -Math.PI / 2 + TAU * k); x.stroke(); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  });
}
/** Textures de la jauge de détection : un arc du jaune au rouge. Partagées par tous les gardes. */
const gaugeTex = arcTextures((k) => 'rgb(255,' + Math.round(230 - 170 * k) + ',40)');
/** Textures de l'anneau de secours d'un héros blessé : un arc vert. Partagées par les héros. */
const rescueTex = arcTextures(() => 'rgb(90,235,150)');
/**
 * Crée une jauge en arc : celle de détection d'un garde (cachée tant qu'il est calme) ou l'anneau de secours d'un héros blessé.
 * @param {THREE.CanvasTexture[]} [tex] textures de l'arc (gaugeTex par défaut)
 * @returns {THREE.Sprite}
 */
function gaugeSprite(tex = gaugeTex) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex[0], depthTest: false, transparent: true, fog: false })); s.scale.set(1.5, 1.5, 1); s.renderOrder = 9; s.visible = false; s.userData.n = 0; scene.add(s); return s; }

/**
 * Crée la ligne verticale qui relie une créature en altitude à sa position au sol.
 * @param {THREE.ColorRepresentation} color couleur de la ligne
 * @returns {THREE.Line}
 */
function makeDrop(color) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
  const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false, fog: false }));
  l.frustumCulled = false; l.visible = false; l.renderOrder = 5; scene.add(l); return l;
}
/**
 * Déplace la ligne verticale créée par makeDrop entre deux hauteurs.
 * @param {THREE.Line} l ligne à déplacer
 * @param {number} x position au sol
 * @param {number} y0 hauteur du bas
 * @param {number} y1 hauteur du haut
 * @param {number} z position au sol
 */
function setDrop(l, x, y0, y1, z) { const p = l.geometry.attributes.position; p.setXYZ(0, x, y0, z); p.setXYZ(1, x, y1, z); p.needsUpdate = true; }

/* ------------------------------------------------------------ héros */
const blobs = [];
const blobTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(0,18,30,0.75)'); g.addColorStop(0.55, 'rgba(0,18,30,0.38)'); g.addColorStop(1, 'rgba(0,18,30,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
const blobMat = new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
const blobGeo = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
/**
 * Crée une petite tache ronde d'ombre posée au sol, partagée par les héros et les petites créatures.
 * @param {number} r rayon de la tache
 * @returns {THREE.Mesh}
 */
function blob(r) { const b = new THREE.Mesh(blobGeo, blobMat); b.scale.set(r, 1, r); scene.add(b); blobs.push(b); return b; }
/** Matériau des grandes ombres au sol : plus doux que blobMat, car l'ombre est vue de loin et très étalée. */
const bigShadowMat = new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, opacity: 0.55 });
/**
 * Ombre étendue d'une grande créature (niveau 0), plus longue que large et orientée comme elle.
 * @param {number} size taille de l'espèce (species.js)
 * @returns {THREE.Mesh}
 */
function bigShadow(size) {
  const b = new THREE.Mesh(blobGeo, bigShadowMat); b.userData.big = { w: size * 0.34, l: size * 0.52 };
  b.scale.set(b.userData.big.w, 1, b.userData.big.l); scene.add(b); blobs.push(b); return b;
}
/**
 * Ombre au sol d'une espèce : étendue si elle est plus grande que la raie, petite tache ronde sinon.
 * @param {string} key clé d'espèce
 * @param {number} r rayon de la tache ronde
 * @returns {THREE.Mesh}
 */
function shadowFor(key, r) { return castsGroundShadow(key) ? bigShadow(SPECIES[key].size) : blob(r); }
/**
 * Pose une ombre sous une créature ; une grande ombre suit le cap et s'élargit avec l'altitude.
 * @param {THREE.Mesh} sh ombre créée par blob ou bigShadow
 * @param {number} x position au sol
 * @param {number} gy hauteur du fond marin à cet endroit
 * @param {number} z position au sol
 * @param {number} yaw cap de la créature en radians
 * @param {number} alt hauteur de la créature au dessus du fond
 */
function placeShadow(sh, x, gy, z, yaw, alt) {
  sh.position.set(x, gy + 0.08, z);
  const b = sh.userData.big; if (!b) return;
  const k = 1 + Math.min(alt, 40) * 0.008; sh.rotation.y = yaw; sh.scale.set(b.w * k, 1, b.l * k);
}

const HEROES = [
  { id: 'murene', name: 'Murène', role: 'Fine lame', css: '#6fcf7a', make: makeMurene, speed: 4.0, hover: 0, lvMax: 4, fish: true, r: 1.3, x: SPAWN.x, z: SPAWN.z },
  { id: 'crabe', name: 'Crabe', role: 'Gros bras', css: '#f0693a', make: makeCrabe, speed: 2.6, hover: 0, lvMax: 1, r: 1.3, x: SPAWN.x - 3, z: SPAWN.z - 1.5 },
  { id: 'calamar', name: 'Calamar', role: 'Dix bras', css: '#e06fb0', make: makeCalamar, speed: 3.6, hover: 0.3, lvMax: 3, r: 1.3, x: SPAWN.x - 1.5, z: SPAWN.z - 3.5 },
  { id: 'seiche', name: 'Seiche', role: 'Caméléon', css: '#e9c46a', make: makeSeiche, speed: 3.4, hover: 0.45, lvMax: 2, r: 1.3, x: SPAWN.x + 2.5, z: SPAWN.z - 2.5 },
];
HEROES.forEach((h) => {
  const c = h.make(); h.def = { speed: h.speed, lvMax: h.lvMax, css: h.css }; h.c = c; h.g = c.g; h.g.rotation.order = 'YXZ'; h.pos = new THREE.Vector2(h.x, h.z); h.target = null; h.queue = []; h.stuck = 0; h.yaw = 0.9; h.pitch = 0; h.roll = 0; h.mv = 0; h.shadow = blob(1.5); h.camo = false; h.camoT = 0; h.camoSent = false;
  h.lvl = 0; h.alt = 0; h.lvT = 0; h.autoDown = false; h.run = false; h.rs = 0; h.active = true; h.state = 'free'; h.rescueT = 0; h.alSeen = 0; h.locked = false; h.lockLv = 0; h.useP = null; h.act = null; h.net = false; h.cd = 0; h.dash = null; h.skTxt = ''; h.skCls = ''; h.skP = -1; h.seenT = 0; h.chipCls = 0; h.at = 1.3 * HEROES.indexOf(h);
  h.drop = makeDrop(h.css); h.rescueS = gaugeSprite(rescueTex); h.rescueS.scale.set(2.4, 2.4, 1);
  h.mkM = new THREE.MeshBasicMaterial({ color: h.css, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  h.mk = new THREE.Group(); h.mk.add(new THREE.Mesh(new THREE.RingGeometry(0.42, 0.58, 32).rotateX(-Math.PI / 2), h.mkM));
  h.mk2 = new THREE.Mesh(new THREE.RingGeometry(0.82, 0.94, 32).rotateX(-Math.PI / 2), h.mkM); h.mk.add(h.mk2); h.mk2.visible = false;
  h.mk.traverse((o) => { o.renderOrder = 6; }); h.mk.visible = false; scene.add(h.mk);
  scene.add(h.g);
});
let selected = 0;
/** Instant du dernier message « zone infranchissable », pour ne pas le répéter à chaque image. */
let hazMsgT = -99;
const selRing = new THREE.Mesh(new THREE.RingGeometry(1.5, 1.85, 64).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, depthWrite: false, toneMapped: false }));
selRing.renderOrder = 6; scene.add(selRing);
const ripple = new THREE.Mesh(new THREE.RingGeometry(0.4, 0.58, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
ripple.renderOrder = 6; scene.add(ripple); let rippleT = 9;

/* ------------------------------------------------------------ ennemis */
class Patrol {
  constructor(pts, speed, o = {}) { this.pts = pts; this.speed = speed; this.i = 0; this.wait = 0; this.t = 0; this.amp = o.amp ?? 0.7; this.sp = o.sp ?? 1.6; this.still = !!o.still; this.w = o.wait ?? 1.6; }
  step(e, dt) {
    this.t += dt;
    if (this.still) { e.scan = Math.sin(this.t * this.sp) * this.amp; e.mv = 0; return; }
    if (this.wait > 0) { this.wait -= dt; e.scan = Math.sin(this.t * this.sp) * this.amp; e.mv = 0; return; }
    e.scan = lerp(e.scan, 0, 0.1);
    const [tx, tz] = this.pts[this.i], dx = tx - e.x, dz = tz - e.z, d = Math.hypot(dx, dz);
    if (d < 0.3) { this.i = (this.i + 1) % this.pts.length; this.wait = this.w; return; }
    e.heading = Math.atan2(dx, dz); const st = Math.min(d, this.speed * dt); e.x += dx / d * st; e.z += dz / d * st; e.mv = 1;
  }
}
const ENEMIES = [];
const ENEMY_DEF = {
  baudroie: { label: 'Baudroie', make: makeBaudroie, range: 10, fov: 1.15, ahead: 1.8, speed: 1.6, hover: 0.9, bob: 0.12, blob: 2.2, turn: 5, cast: true, sph: 10 },
  requin: { label: 'Requin', make: makeRequin, range: 26, fov: 0.55, ahead: 3.2, speed: 3.6, hover: 4.4, bob: 0.3, blob: 3.2, turn: 2.6, cast: true, wait: 0.25, sph: 14 },
  homard: { label: 'Homard', make: makeHomard, range: 8, fov: 1.5, ahead: 1.7, speed: 1.1, hover: 0, bob: 0, blob: 1.9, turn: 4, cast: true, sph: 8 },
  globe: { label: 'Poisson-globe', make: makeGlobe, range: 9.5, fov: 1.3, ahead: 1.0, speed: 0, hover: 1.7, bob: 0.2, blob: 1.5, turn: 6, cast: true, still: true, sph: 9 },
  // PNJ neutres : ils n'utilisent ces fiches que si la case Ennemi de l'atelier est cochée, auquel cas ils deviennent des gardes de leur parcours
  tortue: { label: 'Tortue', make: makeTortue, range: 9, fov: 1.4, ahead: 2.2, speed: 1.4, hover: 3.2, bob: 0.25, blob: 2.6, turn: 1.2, cast: true, sph: 9 },
  raie: { label: 'Raie', make: makeRaie, range: 10, fov: 1.2, ahead: 3, speed: 1.9, hover: 0.55, bob: 0.08, blob: 2.4, turn: 1.6, cast: true, sph: 10 },
  hippo: { label: 'Hippocampe', make: makeHippocampe, range: 4.5, fov: 1.6, ahead: 0.6, speed: 0, hover: 1.3, bob: 0.4, blob: 1.5, turn: 1.5, cast: false, still: true, sph: 5 },
  baleine: { label: 'Baleine', make: makeBaleine, range: 30, fov: 0.7, ahead: 9, speed: 1.5, hover: 12, bob: 0.35, blob: 9, turn: 0.9, cast: true, wait: 0.4, sph: 22 },
};
/**
 * Crée un garde : modèle 3D, patrouille, zone de vision (cône aux niveaux 0 et 1, sphère aux niveaux 2 à 4), pastille de niveau et ombre. La baleine reste au niveau 4 quelle que soit la demande. La zone est masquée par défaut.
 * @param {string} kind espèce : baudroie, requin, homard, globe ou baleine
 * @param {number[][]} pts points de passage de la patrouille
 * @param {number} [heading] cap initial en radians
 * @param {any} [o] options : level, amp, test, spawned, rad
 * @returns {any} le garde, ajouté à ENEMIES
 */
function addEnemy(kind, pts, heading = 0, o = {}) {
  const ch = CHARS[kind] || {}, vm = ch.vision ?? 1, d = vm === 1 && ch.speed == null ? ENEMY_DEF[kind] : { ...ENEMY_DEF[kind], range: ENEMY_DEF[kind].range * vm, sph: ENEMY_DEF[kind].sph * vm, speed: ch.speed ?? ENEMY_DEF[kind].speed };
  const hostile = isEnemy(kind, CHARS), c = buildCreature(d.make), lv = fixedLevelOf(kind) ?? o.level ?? 0, sky = isSky(kind);
  styleCreature(c, SPECIES[kind].base, ch, hostile);
  const e = { harmless: !hostile, kind, d, c, g: c.g, fan: null, fan2: null, zone: null, lv, x: pts[0][0], z: pts[0][1], heading, h0: heading, scan: 0, mv: 0, alert: 0, gauge: 0, inv: null, last: null, chase: null, chaseRoute: null, chaseRouteAt: 0, chaseRouteTarget: null, shot: null, shotCooldown: 0, callCooldown: 0, callMuted: 0, zoneOn: false, patrol: new Patrol(pts, d.speed, { still: d.still, amp: o.amp ?? (d.still ? 2.4 : 0.7), sp: d.still ? 0.5 : 1.6, wait: d.wait }), shadow: shadowFor(kind, d.blob), yaw: heading, test: !!o.test, spawned: !!o.spawned, sky, base: o.rad ?? d.sph };
  e.grp = o.grp || ''; e.vm = 1; e.hunter = !!o.hunter; e.retreat = null;
  const vs = game.vision;
  if (lv <= 1) { const sh = coneShape(d, vs, opts.cones); e.fan = makeFan(sh.range, sh.fov); if (lv === 1) e.fan2 = makeFan(sh.range, sh.fov, LV_H + 0.14); }
  else { const s = guardSphere(e.base, lv, sky, vs); e.zone = makeSphereZone(s.rad, s.reach); }
  e.badge = badge(lv); e.gaugeS = gaugeSprite(); e.drop = lv && !sky ? makeDrop(0xffc060) : null;
  scene.add(c.g); ENEMIES.push(e); castTree(c.g, !!d.cast); return e;
}
/**
 * Crée une méduse sonar : détection circulaire fixe au sol, avec anneau et onde pulsée. Zone masquée par défaut.
 * @param {number} x position
 * @param {number} z position
 * @returns {any} le sonar, ajouté à ENEMIES
 */
function addSonar(x, z) {
  const c = buildCreature(makeMeduse); styleCreature(c, SPECIES.meduse.base, CHARS.meduse);
  const ring = new THREE.Mesh(new THREE.RingGeometry(4.6, 5.0, 64).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x66e6ff, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }));
  const pulse = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.0, 64).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x66e6ff, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }));
  ring.renderOrder = pulse.renderOrder = 5; ring.position.set(x, H(x, z) + 0.15, z); pulse.position.copy(ring.position); scene.add(ring, pulse); scene.add(c.g);
  const e = { harmless: !isEnemy('meduse', CHARS), kind: 'meduse', d: { label: 'Méduse sonar' }, c, g: c.g, x, z, ring, pulse, alert: 0, zoneOn: false, lv: null, shadow: blob(1.8), baseY: H(x, z) + 3.6 };
  ENEMIES.push(e); castTree(c.g, false); return e;
}
/**
 * Crée tous les gardes et sonars d'un niveau.
 * @param {any} L niveau normalisé
 */
function spawnEnemies(L) {
  L.enemies.forEach((e) => addEnemy(e.k, e.pts.map((p) => [p[0], p[1]]), e.heading, { level: e.lv, amp: e.amp, test: e.test, grp: e.grp }));
  L.sonars.forEach(([x, z]) => addSonar(x, z));
}

/* PNJ neutres : ils vivent dans le décor, sans cône de vision */
const NPCS = [];
/**
 * Crée un PNJ neutre (tortue, raie, hippocampe) avec son modèle, son parcours, son ombre et un cône de vision purement visuel, masqué par défaut.
 * @param {string} kind espèce
 * @param {(...a: any[]) => any} make fabrique de la créature
 * @param {number[][]} pts points de passage
 * @param {any} o réglages : vitesse, altitude, qualité minimale, ombre, cône
 */
function addNPC(kind, make, pts, o) {
  const view0 = { range: o.view?.[0] ?? 8, fov: o.view?.[1] ?? 1.3 }, sh = coneShape(view0, 1, opts.cones);
  const c = buildCreature(make), fan = makeFan(sh.range, sh.fov); styleCreature(c, SPECIES[kind].base, CHARS[kind]); setFanColor(fan, [0.35, 0.95, 0.8]); fan.m.visible = false;
  const n = { fan, view0, zoneOn: false, ahead: o.view?.[2] ?? 1.5, kind, li: o.li, hid: o.hid || '', c, g: c.g, pts, i: 0, x: pts[0][0], z: pts[0][1], yaw: o.yaw ?? 0, heading: 0, speed: o.speed || 0, hover: o.hover, bob: o.bob ?? 0.25, turn: o.turn || 1.2, minQ: o.minQ, ph: R() * 6, shadow: o.blob ? shadowFor(kind, o.blob) : null, cast: !!o.cast, bank: o.bank ?? 0.5 };
  scene.add(c.g); NPCS.push(n); castTree(c.g, n.cast);
}
/**
 * Retire un PNJ de la scène et libère son modèle, son cône et son ombre.
 * @param {any} n PNJ à retirer
 */
function removeNPC(n) {
  const i = NPCS.indexOf(n); if (i >= 0) NPCS.splice(i, 1);
  scene.remove(n.g); if (n.fan) { scene.remove(n.fan.m); n.fan.m.geometry.dispose(); n.fan.m.material.dispose(); }
  if (n.shadow) { scene.remove(n.shadow); const b = blobs.indexOf(n.shadow); if (b >= 0) blobs.splice(b, 1); }
  dropCreature(n.c);
}
/**
 * Crée tous les PNJ neutres d'un niveau avec des réglages variés selon leur rang.
 * @param {any} L niveau normalisé
 */
function spawnNPCs(L) {
  const cnt = { tortue: 0, raie: 0, hippo: 0, lampion: 0 };
  L.npcs.forEach((n, li) => {
    const i = cnt[n.k]++;
    if (n.k === 'lampion') { addNPC('lampion', makeLampion, n.pts, { li, hover: LAMPION.hover, minQ: 0, bob: 0.25, blob: 4, cast: true, yaw: LAMPION.yaw, hid: n.hidden, view: [1, 1, 1] }); return; }
    // case Ennemi cochée dans l'atelier : le PNJ devient un garde qui parcourt sa trajectoire, détecte et attaque
    if (isEnemy(n.k, CHARS)) { addEnemy(n.k, n.pts.map((p) => [p[0], p[1]]), 0, { level: 0, amp: n.k === 'hippo' ? 2.4 : undefined }); return; }
    if (n.k === 'tortue') addNPC('tortue', makeTortue, n.pts, { li, speed: 1.4 + i * 0.1, hover: 3.2 + i * 0.3, minQ: 1, blob: 2.6, cast: true, view: [9, 1.4, 2.2] });
    else if (n.k === 'raie') addNPC('raie', makeRaie, n.pts, { li, speed: 1.9 + i * 0.1, hover: 0.55, bob: 0.08, minQ: 2, blob: 2.4, cast: true, turn: 1.6, bank: 0.3, view: [10, 1.2, 3] });
    else addNPC('hippo', makeHippocampe, n.pts, { li, hover: 1.3 + (i % 3) * 0.5, minQ: 3, bob: 0.4, view: [4.5, 1.6, 0.6] });
  });
}

// faune d'ambiance des niveaux élevés
/** Raies d'ambiance : instances du modèle de la raie, agrandies, sans garde ni zone. L'indicateur `ambient` les distingue des PNJ : elles ne sont jamais ennemies. */
const raiesAmbiance = [0, 1].map((i) => { const c = makeRaie(); c.ambient = true; c.g.scale.setScalar(RAIE_AMBIANCE_SCALE); c.minExtra = i ? 3 : 1; c.g.visible = false; scene.add(c.g); c.shadow = bigShadow(SPECIES.raie.size * RAIE_AMBIANCE_SCALE); c.shadow.visible = false; return c; });
const minis = Array.from({ length: 18 }, (_, i) => {
  const c = makeMeduse(i % 2 ? 0xffa6e8 : 0x8be0ff, i % 2 ? 0xc03a9a : 0x2aa0d8);
  Object.assign(c, { minExtra: i < 8 ? 2 : 3, bx: rr(-100, 100), bz: rr(-100, 100), by: rr(3.5, 9), ph: R() * 6 });
  c.g.scale.setScalar(rr(0.28, 0.5)); c.g.visible = false; scene.add(c.g); return c;
});
track.on = false;
/** Orbite des raies d'ambiance : centre, rayon de la première et écart avec la seconde. Autour du monde dans un récif, dans la plus grande salle dans une grotte. */
const RAIE_ORBIT = { cx: 0, cz: 0, r: 62, dr: 26 };
/**
 * Range la faune d'ambiance et les rayons de lumière du niveau : dans les salles d'une grotte (bancs de poissons, méduses, raies, puits de lumière), sinon à leur place d'origine.
 * Le hasard n'est pas utilisé ici (positions calculées), pour ne pas décaler la suite du décor.
 * @param {any} L niveau normalisé
 */
function placeAmbient(L) {
  const cave = caveOn(L), all = cave ? L.terrain.cave.rooms : [], big = all.filter((r) => Math.min(r[2], r[3]) >= 14), rs = big.length ? big : all, mn = (r) => Math.min(r[2], r[3]);
  const gold = 2.39996, frac = (v) => v - Math.floor(v);
  schools.forEach((m, i) => {
    const u = m.userData;
    if (cave) { const r = rs[i % rs.length], a = i * gold; u.cx = r[0] + Math.cos(a) * mn(r) * 0.22; u.cz = r[1] + Math.sin(a) * mn(r) * 0.22; u.cy = 4 + (i % 3) * 1.6; } else { u.cx = u.cx0; u.cz = u.cz0; u.cy = u.cy0; }
  });
  minis.forEach((/** @type {any} */ m, i) => {
    if (m.bx0 === undefined) { m.bx0 = m.bx; m.bz0 = m.bz; }
    if (cave) { const r = rs[i % rs.length], a = i * gold, d = (0.15 + 0.5 * frac(i * 0.618)) * mn(r); m.bx = r[0] + Math.cos(a) * d; m.bz = r[1] + Math.sin(a) * d; } else { m.bx = m.bx0; m.bz = m.bz0; }
  });
  shafts.forEach((m, i) => {
    const u = m.userData; if (!u.p0) u.p0 = [m.position.x, m.position.z];
    const M = cave ? L.terrain.cave.mouths : [], j = i - M.length;
    if (cave && i < M.length) { const g = mouthGeom(M[i]); u.on = true; m.position.x = g.x - g.dx * 14; m.position.z = g.z - g.dz * 14; }
    else if (cave) { const r = rs[j % rs.length]; u.on = j < Math.min(6, rs.length); m.position.x = r[0] + Math.cos(j * gold) * mn(r) * 0.3; m.position.z = r[1] + Math.sin(j * gold) * mn(r) * 0.3; } else { u.on = true; m.position.x = u.p0[0]; m.position.z = u.p0[1]; }
  });
  if (cave) { const b = all.reduce((a, r) => (mn(r) > mn(a) ? r : a), all[0]); Object.assign(RAIE_ORBIT, { cx: b[0], cz: b[1], r: mn(b) * 0.3, dr: mn(b) * 0.12 }); } else Object.assign(RAIE_ORBIT, { cx: 0, cz: 0, r: 62, dr: 26 });
}

/**
 * Active ou coupe la projection d'ombres sur tous les maillages d'un groupe, hors halos additifs.
 * @param {THREE.Object3D} g groupe à régler
 * @param {boolean} cast vrai pour projeter des ombres
 */
function castTree(g, cast) { g.traverse((o) => { const m = /** @type {THREE.Mesh} */ (o); if (m.isMesh) { m.castShadow = cast && /** @type {THREE.Material} */ (m.material).blending !== THREE.AdditiveBlending; m.receiveShadow = true; } }); }
HEROES.forEach((h) => castTree(h.g, true));
raiesAmbiance.forEach((m) => castTree(m.g, true));

/* ------------------------------------------------------------ caractéristiques personnalisées (atelier) */
/** Réglages enregistrés par le joueur : couleur, vitesse, taille, vision, altitude maximale, par espèce (chars.js). */
let CHARS = loadChars();
/** Brouillon de l'atelier : réglages en cours de modification, visibles dans la visionneuse, pas encore enregistrés. */
const DRAFT = /** @type {Record<string, any>} */ ({});
let charsReload = false;
/**
 * Valeurs d'origine d'une espèce : couleur du corps, taille et portée à 1, vitesse et altitude maximale du catalogue du jeu.
 * @param {string} key clé d'espèce
 * @returns {{color:string,size:number,vision:number,speed?:number,lvMax?:number,enemy?:boolean}}
 */
function charDefaults(key) {
  const h = HEROES.find((x) => x.id === key), d = /** @type {any} */ (ENEMY_DEF)[key];
  return { color: SPECIES[key].base, size: 1, vision: 1, ...(traitsOf(key).includes('enemy') ? { enemy: defaultEnemy(key) } : {}), ...(h ? { speed: h.def.speed, lvMax: h.def.lvMax } : d && d.speed ? { speed: d.speed } : {}) };
}
/**
 * Réglages à appliquer à une espèce : le brouillon de l'atelier s'il existe, sinon les réglages enregistrés.
 * @param {string} key clé d'espèce
 * @returns {Record<string, any>}
 */
const charsOf = (key) => DRAFT[key] ?? CHARS[key] ?? {};
/**
 * Applique les réglages enregistrés à un héros : vitesse, altitude maximale, couleur, taille, couleur d'accent de l'interface.
 * @param {any} h héros de HEROES
 */
function applyHero(h) {
  const ch = CHARS[h.id] || {};
  h.speed = ch.speed ?? h.def.speed; h.lvMax = ch.lvMax ?? h.def.lvMax;
  styleCreature(h.c, SPECIES[h.id].base, ch);
  h.css = ch.color ? accentOf(ch.color) : h.def.css;
  h.mkM.color.set(h.css); h.drop.material.color.set(h.css);
}
/**
 * Applique tous les réglages enregistrés aux créatures déjà dans la scène (héros et raies d'ambiance), puis rafraîchit les portraits et la barre des héros.
 * Les gardes, sonars et PNJ les lisent à leur création : ils changent au prochain chargement du niveau.
 * @param {boolean} [portraits] vrai pour refaire les portraits (faux au démarrage, où ils sont faits ensuite)
 */
function applyChars(portraits = true) {
  HEROES.forEach(applyHero);
  raiesAmbiance.forEach((m) => styleCreature(m, SPECIES.raie.base, CHARS.raie));
  select(selected);
  if (portraits) capturePortraits();
}
minis.forEach((m) => castTree(m.g, false));

const lureLights = [0, 1, 2].map(() => { const l = new THREE.PointLight(0xe5b875, 32, 14, 2); l.visible = false; scene.add(l); return l; });
const chestLight = new THREE.PointLight(0xe7b56b, 42, 18, 2); chestLight.visible = false; scene.add(chestLight);

// bancs de poissons
const fishGeo = mergeGeometries([ni(new THREE.IcosahedronGeometry(0.5, 1).scale(0.36, 0.4, 1.1)), ni(new THREE.ConeGeometry(0.2, 0.45, 5).rotateX(-Math.PI / 2).translate(0, 0, -0.75))]);
const schools = [[-30, 26, 5.5, 0], [26, -14, 6, 0], [-60, -50, 7, 0], [70, 46, 5, 0], [0, -70, 6, 3], [10, 60, 6, 3], [-84, 10, 5.5, 3], [94, -30, 6.5, 3]].map(([cx, cz, cy, minQ], s) => {
  const base = 28, N = base * 2, m = new THREE.InstancedMesh(fishGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, flatShading: true, emissive: 0x1a2a3a }), N);
  const c = new THREE.Color(); const dat = [];
  for (let i = 0; i < N; i++) { dat.push({ rad: rr(3, 6), w: rr(0.5, 0.9), ph: R() * TAU, dy: rr(-1.5, 1.5), sc: rr(0.7, 1.2) }); c.setHSL(s % 3 === 1 ? rr(0.08, 0.14) : s % 3 === 2 ? rr(0.9, 0.99) : rr(0.5, 0.58), 0.7, 0.62, THREE.SRGBColorSpace); m.setColorAt(i, c); }
  m.frustumCulled = false; m.userData = { cx, cz, cy, cx0: cx, cz0: cz, cy0: cy, dat, base, N, minQ, fish: true }; scene.add(m); qualityMeshes.push(m); return m;
});
const _d = new THREE.Object3D();
/**
 * Anime les bancs de poissons instanciés : déplacement le long de leur trajet et battement de queue.
 * @param {number} t temps de jeu
 */
function updateFish(t) {
  schools.forEach((m) => {
    if (!m.visible) return;
    const { cx, cz, cy, dat } = m.userData;
    for (let i = 0; i < m.count; i++) {
      const f = dat[i], a = t * f.w + f.ph, r = f.rad + Math.sin(t * 0.6 + f.ph) * 1.2;
      _d.position.set(cx + Math.cos(a) * r, cy + f.dy + Math.sin(a * 1.7) * 0.6, cz + Math.sin(a) * r * 0.8);
      _d.rotation.set(0.035 * Math.sin(a * 1.7), -a + 0.1, 0.08 * Math.sin(a + f.ph)); _d.scale.setScalar(f.sc); _d.updateMatrix(); m.setMatrixAt(i, _d.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
  });
}

/* ------------------------------------------------------------ caméra et entrées */
const camS = { tx: SPAWN.x + 4, tz: SPAWN.z - 4, yaw: Math.PI / 4, yawT: Math.PI / 4, pitch: 0.95, dist: coarse ? 50 : 42 };
let camGoto = null;
/** Flèches tenues, pour déplacer la vue (en jeu et en pause). */
const panHeld = { up: false, down: false, left: false, right: false };
const PAN_CODES = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
/** Relâche toutes les flèches (perte de focus, changement d'état). */
const panRelease = () => { panHeld.up = panHeld.down = panHeld.left = panHeld.right = false; };
/** Hauteur suivie par la caméra : une partie de l'altitude du héros sélectionné, pour que les niveaux hauts restent à l'écran. */
let camAlt = 0;
/**
 * Fait suivre à la caméra la cible, l'angle et la distance demandés, avec lissage, puis met à jour sa matrice. Appelée à chaque image.
 */
function updateCam(rdtCam = 0) {
  // Même réponse à 60 Hz, amortissement indépendant de la fréquence d'image.
  const ease = (/** @type {number} */ k) => rdtCam > 0 ? 1 - Math.pow(1 - k, Math.min(rdtCam, 0.1) * 60) : k;
  camS.yaw = lerp(camS.yaw, camS.yawT, ease(0.14));
  if ((game.state === 'play' || game.state === 'edit') && !cinemaOn()) {
    const p = panStep(panHeld, camS.yaw, camS.dist, rdtCam);
    if (p.dx || p.dz) { camS.tx = clamp(camS.tx + p.dx, -PAN, PAN); camS.tz = clamp(camS.tz + p.dz, -PAN, PAN); camGoto = null; }
  }
  if (camGoto) { camS.tx += (camGoto.x - camS.tx) * ease(0.12); camS.tz += (camGoto.z - camS.tz) * ease(0.12); if (Math.hypot(camGoto.x - camS.tx, camGoto.z - camS.tz) < 0.3) camGoto = null; }
  const sh = HEROES[selected], follow = (game.state === 'play' || game.state === 'pause') && sh && sh.active ? sh.alt * 0.7 : 0;
  camAlt = lerp(camAlt, follow, ease(0.08));
  const cp = Math.cos(camS.pitch), ty = H(camS.tx, camS.tz) * 0.5 + camAlt;
  cam.position.set(camS.tx + Math.sin(camS.yaw) * cp * camS.dist, ty + Math.sin(camS.pitch) * camS.dist, camS.tz + Math.cos(camS.yaw) * cp * camS.dist);
  cam.lookAt(camS.tx, ty, camS.tz);
}
const canvas = /** @type {HTMLCanvasElement} */ ($('#c'));
let W = 1, Hh = 1;
const bench = { on: false };

/* ------------------------------------------------------------ post-traitement */
/** Contours des PNJ (touche H) : créé à la première demande. */
let hl = opts.hl ? createHighlight({ renderer, scene, cam }) : null;
let composer = null, outPass = null, bloomPass = null, bokehPass = null, gtaoPass = null, grainPass = null, noDepth = null;
/**
 * Dresse la liste des objets sans profondeur (sprites, points, matériaux transparents ou additifs) à masquer pendant les passes d'occlusion ambiante et de flou.
 */
function collectNoDepth() { noDepth = []; scene.traverse((x) => { const o = /** @type {any} */ (x); if (o.isSprite || o.isPoints || (o.isMesh && o.material && !Array.isArray(o.material) && (o.material.transparent || o.material.blending === THREE.AdditiveBlending))) noDepth.push(o); }); }
/**
 * Enveloppe une passe de post-traitement pour masquer les objets sans profondeur pendant son rendu.
 * @param {any} pass passe de EffectComposer à protéger
 */
function guard(pass) {
  const orig = pass.render.bind(pass);
  pass.render = (...a) => {
    if (!noDepth) collectNoDepth();
    const vis = noDepth.map((o) => o.visible); noDepth.forEach((o) => { o.visible = false; });
    try { orig(...a); } finally { noDepth.forEach((o, i) => { o.visible = vis[i]; }); }
  };
}
/**
 * Crée à la demande le compositeur de post-traitement : rendu de la scène, bloom, sortie, grain.
 */
function ensureComposer() {
  if (composer) return;
  const rt = new THREE.WebGLRenderTarget(W, Hh, { type: THREE.HalfFloatType, samples: 4 });
  composer = new EffectComposer(renderer, rt);
  composer.setPixelRatio(curPR); composer.setSize(W, Hh);
  composer.addPass(new RenderPass(scene, cam));
  bloomPass = new UnrealBloomPass(new THREE.Vector2(W, Hh), 0.22, 0.5, 1.45); composer.addPass(bloomPass);
  outPass = new OutputPass(); composer.addPass(outPass);
  grainPass = new ShaderPass(GrainShader); composer.addPass(grainPass);
}
/**
 * Ajoute au compositeur les passes du niveau Cinéma : occlusion ambiante GTAO et profondeur de champ.
 */
function ensureCinema() {
  if (gtaoPass) return;
  ensureComposer();
  gtaoPass = new GTAOPass(scene, cam, Math.floor(W * curPR), Math.floor(Hh * curPR));
  gtaoPass.updateGtaoMaterial({ radius: 1.7, distanceExponent: 1.3, thickness: 1.2, scale: 1.15, samples: 12, distanceFallOff: 1.0, screenSpaceRadius: false });
  gtaoPass.blendIntensity = 0.85;
  guard(gtaoPass); composer.insertPass(gtaoPass, 1);
  bokehPass = new BokehPass(scene, cam, { focus: camS.dist, aperture: 0.00030, maxblur: 0.0045 });
  guard(bokehPass); composer.insertPass(bokehPass, 2);
}
/**
 * Applique la densité de pixels de la qualité active au renderer et au compositeur, avec un plafond de 8,5 millions de pixels.
 */
function applyRes() {
  const q = QUAL[qi]; let pr = q.pr(); const px = W * Hh * pr * pr; if (px > 8.5e6) pr *= Math.sqrt(8.5e6 / px);
  curPR = pr; renderer.setPixelRatio(pr); renderer.setSize(W, Hh, false);
  if (composer) { composer.setPixelRatio(pr); composer.setSize(W, Hh); }
  if (bokehPass) bokehPass.uniforms.aspect.value = cam.aspect;
  if (hl) hl.resize(W, Hh, pr);
}
/**
 * Décale la vue pour laisser de la place au panneau de gauche dans le menu et l'éditeur, ou la remet au centre.
 */
function applyViewOffset() { if (game.state === 'menu' && W > 700) cam.setViewOffset(W, Hh, -W * 0.2, 0, W, Hh); else if (game.state === 'edit' && W > 900) cam.setViewOffset(W, Hh, 68, 0, W, Hh); else cam.clearViewOffset(); }
/**
 * Adapte le rendu et la caméra à la taille de la zone d'affichage. Appelée à chaque changement de fenêtre.
 */
function resize() {
  const r = canvas.parentElement.getBoundingClientRect(); W = Math.max(2, Math.floor(r.width)); Hh = Math.max(2, Math.floor(r.height));
  cam.aspect = W / Hh; cam.fov = Hh > W ? 34 : 28; applyViewOffset(); cam.updateProjectionMatrix(); applyRes();
}
new ResizeObserver(resize).observe(canvas.parentElement);

const ptrs = new Map(); let tapStart = null, pinch0 = 0, dist0 = 0, moved = false, edDrag = null;
/** Rotation de la caméra au clic molette : identifiant du pointeur et dernière abscisse, ou null. */
let rotDrag = null;
/** Radians de rotation de la caméra par pixel parcouru avec le bouton du milieu. */
const ROT_PX = 0.007;
canvas.addEventListener('contextmenu', (e) => { if (game.state === 'edit') e.preventDefault(); });
canvas.addEventListener('mousedown', (e) => { if (e.button === 1) e.preventDefault(); });
canvas.addEventListener('auxclick', (e) => { if (e.button === 1) e.preventDefault(); });
canvas.addEventListener('pointerdown', (e) => {
  if (game.state === 'atelier') { canvas.setPointerCapture(e.pointerId); viewer.pointer('down', e); return; }
  if (bench.on) return;
  if (e.button === 1 && (game.state === 'play' || game.state === 'paused' || game.state === 'edit') && rotDrag == null) { e.preventDefault(); rotDrag = { id: e.pointerId, x: e.clientX }; canvas.setPointerCapture(e.pointerId); hideHint(); camGoto = null; return; }
  if (game.state === 'edit' && e.button === 0 && ptrs.size === 0 && edDrag == null) { edDrag = e.pointerId; canvas.setPointerCapture(e.pointerId); editor.pointer('down', e); return; }
  canvas.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  hideHint(); camGoto = null;
  if (ptrs.size === 1) { tapStart = { x: e.clientX, y: e.clientY, t: performance.now() }; moved = false; }
  if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch0 = Math.hypot(a.x - b.x, a.y - b.y); dist0 = camS.dist; moved = true; }
});
canvas.addEventListener('pointermove', (e) => {
  if (game.state === 'atelier') { viewer.pointer('move', e); return; }
  if (rotDrag && rotDrag.id === e.pointerId) { const a = (e.clientX - rotDrag.x) * ROT_PX; rotDrag.x = e.clientX; camS.yawT -= a; camS.yaw -= a; return; }
  if (game.state === 'edit' && edDrag === e.pointerId) { editor.pointer('move', e); return; }
  if (game.state === 'edit' && edDrag == null && !ptrs.has(e.pointerId)) { editor.pointer('hover', e); return; }
  const p = ptrs.get(e.pointerId); if (!p) return;
  const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
  if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch0 > 0) camS.dist = clamp(dist0 * pinch0 / d, 22, 190); return; }
  if (tapStart && Math.hypot(e.clientX - tapStart.x, e.clientY - tapStart.y) > 7) moved = true;
  if (moved && ptrs.size === 1) {
    const s = 2 * camS.dist * Math.tan(cam.fov * Math.PI / 360) / Hh, sy = s / Math.sin(camS.pitch);
    const rx = Math.cos(camS.yaw), rz = -Math.sin(camS.yaw), fx = -Math.sin(camS.yaw), fz = -Math.cos(camS.yaw);
    camS.tx = clamp(camS.tx - rx * dx * s + fx * dy * sy, -PAN, PAN); camS.tz = clamp(camS.tz - rz * dx * s + fz * dy * sy, -PAN, PAN);
  }
});
/**
 * Termine un contact de pointeur : fin d'un glisser dans l'éditeur ou de l'atelier, ou tap court qui devient un ordre ou une sélection.
 * @param {PointerEvent} e évènement de pointeur
 */
function endPtr(e) {
  if (game.state === 'atelier') { viewer.pointer('up', e); return; }
  if (rotDrag && rotDrag.id === e.pointerId) { rotDrag = null; return; }
  if (edDrag === e.pointerId) { edDrag = null; editor.pointer('up', e); return; }
  const had = ptrs.has(e.pointerId); ptrs.delete(e.pointerId);
  if (had && ptrs.size === 0 && !moved && tapStart && game.state !== 'edit') onTap(e.clientX, e.clientY);
  if (ptrs.size === 0) tapStart = null; pinch0 = 0;
}
canvas.addEventListener('pointerup', endPtr); canvas.addEventListener('pointercancel', (e) => { if (rotDrag && rotDrag.id === e.pointerId) { rotDrag = null; return; } if (edDrag === e.pointerId) { edDrag = null; editor.pointer('cancel', e); return; } ptrs.delete(e.pointerId); moved = true; });
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  if (game.state === 'atelier') { viewer.wheel(e); return; }
  if (game.state === 'edit' && e.shiftKey) {
    const k = camS.dist * 0.004 * e.deltaY;
    camS.tx = clamp(camS.tx + Math.cos(camS.yaw) * k, -PAN, PAN);
    camS.tz = clamp(camS.tz - Math.sin(camS.yaw) * k, -PAN, PAN);
    camGoto = null; return;
  }
  camS.dist = clamp(camS.dist * (1 + Math.sign(e.deltaY) * 0.08), 22, game.state === 'edit' ? 300 : 190);
}, { passive: false });
const rc = new THREE.Raycaster(), v2 = new THREE.Vector2(), v3 = new THREE.Vector3();
/**
 * Trouve le point du fond marin visé par un rayon, par pas puis dichotomie.
 * @param {THREE.Ray} ray rayon issu de la caméra
 * @returns {THREE.Vector3|null} point au sol, null si le rayon ne touche rien
 */
function pickGround(ray) {
  const o = ray.origin, d = ray.direction; let t0 = 0;
  for (let t = 1; t < 1000; t += 0.9) {
    const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t;
    if (y < H(x, z)) {
      let a = t0, b = t;
      for (let k = 0; k < 12; k++) { const m = (a + b) / 2; if (o.y + d.y * m < H(o.x + d.x * m, o.z + d.z * m)) b = m; else a = m; }
      return new THREE.Vector3(o.x + d.x * b, 0, o.z + d.z * b);
    }
    t0 = t;
  }
  return null;
}
let lastTap = null;
/**
 * Fonction « ce point est dans un mur qui me bloque » pour le chemin d'un héros : les murs dont la hauteur bloque son niveau sont contournés, un héros assez haut passe par dessus. Null s'il n'y a rien à contourner.
 * @param {any} h héros
 * @returns {((x:number,z:number)=>boolean)|null}
 */
function wallsFor(h) {
  const ws = obstacles.filter((o) => (o.t === 'wall' || o.t === 'herse') && blocksAt(o, h.lvl));
  return ws.length ? (x, z) => ws.some((o) => obsDist(o, x, z) < o.r + HERO_PAD + 0.4) : null;
}
/**
 * Donne un ordre de marche ou de course à un héros et pose les repères visuels de destination. Sans effet pour un héros mort.
 * @param {number} i index du héros
 * @param {number} x destination
 * @param {number} z destination
 * @param {boolean} run vrai pour courir
 */
function orderMove(i, x, z, run) {
  if (!HEROES[i] || !isFree(HEROES[i]) || cinemaDeny()) return;
  cancelUse(HEROES[i]);
  [x, z] = outOfHazards(hazards, x, z, HAZ_MARGIN);
  const h = HEROES[i], wp = detour([[h.pos.x, h.pos.y], ...WALK.route(h.pos.x, h.pos.y, x, z, undefined, wallsFor(h))], hazards, HAZ_MARGIN).slice(1); h.target = new THREE.Vector2(wp[0][0], wp[0][1]); h.queue = wp.slice(1); h.run = !!run;
  h.mkM.color.set(run ? 0xfff2a8 : h.css); h.mk2.visible = !!run;
  h.mk.position.set(x, H(x, z) + 0.16, z); h.mk.visible = true;
  ripple.position.set(x, H(x, z) + 0.15, z); rippleT = 0; ripple.material.color.set(run ? 0xfff2a8 : h.css);
}
/**
 * Interprète un clic court : sélection d'un héros, zone d'un garde, téléportation de debug ou ordre de déplacement (double clic pour courir).
 * @param {number} cx abscisse écran
 * @param {number} cy ordonnée écran
 */
function onTap(cx, cy) {
  if (game.state !== 'play' || cinemaDeny()) return;
  const r = canvas.getBoundingClientRect(), px = cx - r.left, py = cy - r.top, now = performance.now();
  if (aim) {
    v2.set((px / W) * 2 - 1, -(py / Hh) * 2 + 1); rc.setFromCamera(v2, cam);
    const g = pickGround(rc.ray); lastTap = null;
    if (g) castSkill(aim.i, { x: g.x, z: g.z });
    return;
  }
  let best = -1, bd = ACT.heroPx + 0, eb = null, ebd = 46;
  HEROES.forEach((h, i) => { if (!isFree(h)) return; v3.set(h.pos.x, h.g.position.y + 0.9, h.pos.y).project(cam); const sx = (v3.x * 0.5 + 0.5) * W, sy = (-v3.y * 0.5 + 0.5) * Hh, d = Math.hypot(sx - px, sy - py); if (d < bd) { bd = d; best = i; } });
  ENEMIES.forEach((e) => { if (!e.g.visible) return; v3.set(e.g.position.x, e.g.position.y + 0.9, e.g.position.z).project(cam); if (v3.z > 1) return; const sx = (v3.x * 0.5 + 0.5) * W, sy = (-v3.y * 0.5 + 0.5) * Hh, d = Math.hypot(sx - px, sy - py); if (d < ebd) { ebd = d; eb = e; } });
  if (best >= 0 && (!eb || bd <= ebd)) { select(best); lastTap = null; return; }
  if (eb) { toggleZone(eb); lastTap = null; return; }
  const pi = game.tp ? -1 : propAt(px, py);
  if (pi >= 0) {
    const p = PROPS[pi], actor = propActor(selected, p);
    if (speedIdx === 0 && actor >= 0 && canUse(p.d, HEROES[actor].id, HEROES[actor].alt, firedEv, p.st).ok) {
      if (actor !== selected) select(actor);
      queueOrder(actor, { k: 'use', id: p.d.id, x: p.d.x, z: p.d.z });
    } else useProp(selected, p);
    lastTap = null; return;
  }
  v2.set((px / W) * 2 - 1, -(py / Hh) * 2 + 1); rc.setFromCamera(v2, cam);
  const hit = pickGround(rc.ray);
  if (hit) {
    if (game.tp) { const [tx, tz] = WALK.clampTo(hit.x, hit.z, WPAD); teleport(selected, tx, tz); return; }
    const [x, z] = WALK.clampTo(hit.x, hit.z, WPAD), dbl = !!lastTap && now - lastTap.t < 360 && Math.hypot(cx - lastTap.x, cy - lastTap.y) < 30;
    if (speedIdx === 0) {
      // en pause : l'ordre part en file ; un double clic sur le même point fait courir le dernier ordre au lieu d'en ajouter un
      const l = ORD[selected], last = l[l.length - 1];
      if (dbl && last && last.k === 'move' && Math.hypot(last.x - x, last.z - z) < 3) { last.run = true; ui.log(HEROES[selected].name + ' : ordre ' + l.length + ', ' + describeOrder(last), 'info'); }
      else queueOrder(selected, { k: 'move', x, z, run: false });
      lastTap = { t: now, x: cx, y: cy }; return;
    }
    orderMove(selected, x, z, dbl); audio.play('order'); lastTap = { t: now, x: cx, y: cy };
  }
}
/**
 * Une zone de vision se dessine si l'utilisateur l'a demandée (clic, touche V) ou si l'éditeur est ouvert.
 * @param {{ zoneOn: boolean }} e garde ou PNJ neutre
 * @returns {boolean}
 */
function zoneShown(e) { return e.zoneOn || game.state === 'edit'; }
/**
 * Affiche ou masque la zone de vision d'un seul garde (clic sur le garde).
 * @param {any} e garde visé
 */
function toggleZone(e) {
  e.zoneOn = !e.zoneOn; audio.play('zone');
  toast(e.d.label + (e.lv != null ? ' (niveau ' + e.lv + ')' : '') + ' : zone ' + (e.zoneOn ? 'affichée' : 'masquée'), true);
}
/**
 * Affiche ou masque d'un coup toutes les zones, gardes et PNJ neutres. Utilisée aussi par le debug.
 * @param {boolean} on état voulu
 */
function setAllZones(on) { ENEMIES.forEach((x) => { x.zoneOn = on; }); NPCS.forEach((x) => { x.zoneOn = on; }); }
/**
 * Active ou coupe les contours lumineux des PNJ (touche H).
 * @param {boolean} [on] état voulu ; sans argument, bascule
 */
function toggleHighlight(on = !game.hl) {
  game.hl = on; opts.hl = on; store.set('opts', opts);
  if (on && !hl) hl = createHighlight({ renderer, scene, cam });
  audio.play('zone'); toast('Contours des PNJ : ' + (on ? 'affichés' : 'masqués'), true);
}
/**
 * Bascule l'affichage de toutes les zones (touche V) et annonce le nouvel état.
 */
function toggleAllZones() { const on = !ENEMIES.some((x) => x.zoneOn) && !NPCS.some((x) => x.zoneOn); setAllZones(on); audio.play('zone'); toast('Zones de détection : ' + (on ? 'toutes affichées' : 'toutes masquées'), true); }
/**
 * Fait monter un héros d'un niveau d'altitude, dans la limite de son maximum, et lance le minuteur de redescente.
 * @param {number} i index du héros
 */
function climb(i) {
  const h = HEROES[i];
  if (!isFree(h) || game.state !== 'play' || cinemaDeny()) return;
  if (speedIdx === 0) { toast('Jeu en pause : touches 1, 2 ou 3 pour reprendre', true); return; }
  const ceil = ROOFS.length ? levelCeiling(ROOFS, h.pos.x, h.pos.y, h.alt) : MAX_LEVEL;
  if (h.lvl >= ceil) { toast(h.name + ' : Plafond', true); audio.play('denied'); return; }
  const r = climbRule(h.lvl, h.lvMax); h.lvT = HOVER_T; h.autoDown = false;
  if (r.atMax) { toast(h.name + ' : niveau maximum (' + h.lvMax + ')', true); audio.play('denied'); return; }
  h.lvl = r.lvl; audio.play('climb');
}
/**
 * Fait redescendre un héros d'un niveau d'altitude.
 * @param {number} i index du héros
 */
function dive(i) {
  const h = HEROES[i];
  if (!isFree(h) || game.state !== 'play' || cinemaDeny()) return;
  if (speedIdx === 0) { toast('Jeu en pause : touches 1, 2 ou 3 pour reprendre', true); return; }
  const fl = floorOf(h), r = diveRule(h.lvl, fl);
  if (r.changed) { h.lvl = r.lvl; h.lvT = r.timer; h.autoDown = false; audio.play('dive'); }
}
/**
 * Place un héros directement à un endroit (outil de debug).
 * @param {number} i index du héros
 * @param {number} x destination
 * @param {number} z destination
 */
function teleport(i, x, z) { const h = HEROES[i]; h.pos.set(x, z); h.target = null; h.queue = []; h.mk.visible = false; game.tp = false; dbg.disarm(); toast(h.name + ' téléporté', true); }
let speedIdx = 1;
/**
 * Règle la vitesse du jeu : 0 pause, 1 à 3 vitesses normales.
 * @param {number} i index de vitesse
 */
function setSpeed(i) {
  const was = speedIdx; speedIdx = i;
  document.querySelectorAll('#speed .tb').forEach((b) => b.classList.toggle('on', +/** @type {HTMLElement} */ (b).dataset.s === i));
  updatePauseTag();
  if (was === 0 && i > 0) launchOrders();
}

/* ------------------------------------------------------------ ordres en pause (TPS03) et lancement synchronisé (TPS04) */
/** Files d'ordres des héros (orders.js) : remplies en pause, vidées au lancement. Ni enregistrées ni gardées d'une partie à l'autre. */
const ORD = createOrders(4);
/** Dernier lancement : instant du temps de jeu, genre d'ordre et héros de chaque départ, écart entre le premier et le dernier départ. */
let lastLaunch = { t: 0, starts: /** @type {{ i: number, t: number, k: string }[]} */ ([]), gap: 0 };
/** Marqueurs numérotés des ordres en file : un sprite par héros et par rang, créé à la demande. */
const ordMk = HEROES.map(() => /** @type {any[]} */ ([]));
/**
 * Dessine la pastille d'un marqueur : disque de la couleur du héros, numéro au centre, liseré blanc épais pour une compétence.
 * @param {string} css couleur du héros
 * @param {number} n rang de l'ordre, à partir de 1
 * @param {boolean} skill vrai pour une compétence
 * @returns {THREE.CanvasTexture}
 */
function orderTexture(css, n, skill) {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  g.fillStyle = css; g.beginPath(); g.arc(32, 32, 26, 0, Math.PI * 2); g.fill();
  g.lineWidth = skill ? 7 : 3; g.strokeStyle = skill ? '#ffffff' : 'rgba(6,30,44,.85)'; g.stroke();
  g.fillStyle = '#06202c'; g.font = 'bold 34px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(n), 32, 35);
  return new THREE.CanvasTexture(c);
}
/**
 * Met les marqueurs à jour : un par ordre en file, numéroté de 1 à 3 de la couleur de son héros, posé sur le point visé (sur le héros pour l'Encre) ; tous cachés hors partie.
 */
function refreshOrderMarkers() {
  const show = game.state === 'play' || game.state === 'paused';
  ordMk.forEach((l) => l.forEach((s) => { s.visible = false; }));
  if (!show) return;
  markers(ORD).forEach(({ i, n, o }) => {
    const h = HEROES[i], skill = o.k === 'skill', use = o.k === 'use', key = n + (skill ? 's' : use ? 'u' : 'm');
    let s = ordMk[i][n - 1];
    if (!s || s.userData.key !== key) {
      if (s) { s.material.map.dispose(); s.material.dispose(); scene.remove(s); }
      s = new THREE.Sprite(new THREE.SpriteMaterial({ map: orderTexture(h.css, n, skill), transparent: true, depthTest: false, toneMapped: false, fog: false }));
      s.scale.set(2.2, 2.2, 1); s.renderOrder = 9; s.userData.key = key; scene.add(s); ordMk[i][n - 1] = s;
    }
    const x = o.x == null ? h.pos.x : o.x, z = o.z == null ? h.pos.y : o.z;
    s.position.set(x, H(x, z) + 2.4, z); s.visible = true;
  });
}
/**
 * Étiquette de la pause : « Pause » seule, ou le nombre d'ordres en file et la façon de les lancer ou de les vider.
 */
function updatePauseTag() {
  const t = $('#pauseTag'), n = orderCount(ORD), on = game.state === 'play' && speedIdx === 0;
  t.classList.toggle('on', on);
  t.textContent = 'Pause';
  if (n) { const s = document.createElement('small'); s.textContent = n + (n > 1 ? ' ordres' : ' ordre') + ' en file : touche 1, 2 ou 3 ou L pour lancer, Retour arrière pour vider'; t.appendChild(s); }
}
/**
 * Met un ordre en file pour un héros pendant la pause (3 ordres au plus, une compétence au plus) et le journalise.
 * @param {number} i index du héros
 * @param {any} order ordre brut (`{k:'move', x, z, run}` ou `{k:'skill', x, z}`)
 * @returns {boolean} faux si l'ordre est refusé (hors pause, héros pris, file pleine)
 */
function queueOrder(i, order) {
  const h = HEROES[i];
  if (!h || !isFree(h) || game.state !== 'play' || speedIdx !== 0 || cinemaDeny()) return false;
  const r = enqueue(ORD, i, order);
  if (!r.ok) {
    toast(h.name + ' : ' + (r.why === 'full' ? ORDERS.max + ' ordres en file au plus' : r.why === 'skill' ? 'une compétence est déjà en file' : 'ordre refusé'), true); audio.play('denied'); return false;
  }
  ui.log(h.name + ' : ordre ' + r.n + ', ' + describeOrder(ORD[i][r.n - 1]), 'info'); audio.play('order');
  refreshOrderMarkers(); updatePauseTag(); return true;
}
/**
 * Fait partir un ordre de la file : déplacement ou compétence. Une compétence que la recharge refuse est abandonnée avec un message.
 * @param {number} i index du héros
 * @param {import('./orders.js').Order} o ordre
 */
function startOrder(i, o) {
  const h = HEROES[i]; if (!isFree(h)) return;
  h.ordT = T;
  if (o.k === 'move') orderMove(i, o.x, o.z, o.run);
  else if (o.k === 'use') {
    const p = PROPS.find((item) => item.d.id === o.id);
    if (!p || !useProp(i,p)) ui.log(h.name+' : objet indisponible, ordre abandonné','info');
  } else if (!castSkill(i, o.x == null ? null : { x: o.x, z: /** @type {number} */ (o.z) }, true)) ui.log(h.name + ' : compétence impossible, ordre abandonné', 'info');
}
/**
 * Lancement synchronisé : le premier ordre de chaque héros part dans la même image, au même instant du temps de jeu ; les suivants partent un par un (`stepOrders`).
 */
function launchOrders() {
  if (game.state !== 'play' || cinemaOn()) return;
  HEROES.forEach((h, i) => { if (!isFree(h)) clearHero(ORD, i); });
  const r = launch(ORD, T);
  lastLaunch = { t: r.t, starts: r.starts.map((s) => ({ i: s.i, t: s.t, k: s.o.k })), gap: startGap(r.starts) };
  r.starts.forEach((s) => startOrder(s.i, s.o));
  if (r.starts.length) { ui.log('Lancement : ' + r.starts.length + (r.starts.length > 1 ? ' ordres partent' : ' ordre part') + ' en même temps', 'info'); toast('Lancement : ' + r.starts.length + (r.starts.length > 1 ? ' héros agissent' : ' héros agit') + ' ensemble', true); }
  refreshOrderMarkers(); updatePauseTag();
}
/**
 * Fait avancer les files : un héros libre qui a fini son ordre (ni déplacement, ni élan, ni action d'objet) lance le suivant. Les héros pris (blessé, capturé, mort, enfermé) perdent leur file.
 */
function stepOrders() {
  if (speedIdx === 0 || cinemaOn()) return;
  HEROES.forEach((h, i) => {
    if (!ORD[i].length) return;
    if (!isFree(h)) { clearHero(ORD, i); refreshOrderMarkers(); return; }
    if (h.target || (h.queue && h.queue.length) || h.dash || h.useP || h.act) return;
    const o = takeNext(ORD, i); if (o) { startOrder(i, o); refreshOrderMarkers(); }
  });
}
/**
 * Vide les files de tous les héros (touche Retour arrière) et dit combien d'ordres sont retirés.
 */
function clearOrders() {
  const n = clearAll(ORD); refreshOrderMarkers(); updatePauseTag();
  toast(n ? n + (n > 1 ? ' ordres retirés' : ' ordre retiré') : 'Aucun ordre en file', true); if (n) audio.play('denied');
}
/**
 * Touche Lancer : reprend le jeu à la vitesse 1, ce qui lance les ordres en file ; sans ordre, le dit.
 */
function launchKey() {
  if (!orderCount(ORD)) { toast('Aucun ordre en file : en pause, cliquez pour en donner', true); return; }
  if (speedIdx === 0) setSpeed(1);
}
/**
 * Remet les files à zéro pour une nouvelle partie ou un chargement : aucun ordre, aucun marqueur, aucun lancement mémorisé.
 */
function resetOrders() { clearAll(ORD); lastLaunch = { t: 0, starts: [], gap: 0 }; HEROES.forEach((h) => { h.ordT = -1; }); refreshOrderMarkers(); updatePauseTag(); }
/**
 * Multiplie la distance de la caméra, bornée par le mode courant.
 * @param {number} f facteur, inférieur à 1 pour zoomer
 */
function zoomBy(f) { camS.dist = clamp(camS.dist * f, 22, game.state === 'edit' ? 300 : 190); camGoto = null; hideHint(); }
/**
 * Sélectionne un héros et recentre la caméra sur lui.
 * @param {number} k index du héros
 */
function pickHero(k) { if (!HEROES[k] || !isFree(HEROES[k])) return; hideHint(); select(k); camGoto = { x: HEROES[k].pos.x, z: HEROES[k].pos.y }; }
/**
 * Sélectionne le héros actif suivant (touche Tab).
 */
function nextHero() { for (let k = 1; k <= HEROES.length; k++) { const j = (selected + k) % HEROES.length; if (isFree(HEROES[j])) { pickHero(j); return; } } }
/**
 * Coupe ou rétablit le son et enregistre le réglage (touche M).
 */
function toggleMute() { const m = audio.toggleMute(); opts.muted = m; store.set('opts', opts); toast(m ? 'Son coupé' : 'Son activé', true); }
window.addEventListener('keydown', (e) => {
  if (ui.capturing) return;
  if (game.state === 'edit' && !bench.on && !$('#rep').classList.contains('on')) {
    audio.unlock();
    if (PAN_CODES[e.code] && !e.shiftKey && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement)) {
      e.preventDefault(); panHeld[PAN_CODES[e.code]] = true; hideHint(); return;
    }
    if (editor.key(e)) e.preventDefault(); return;
  }
  if (e.ctrlKey || e.metaKey || e.altKey || bench.on || $('#rep').classList.contains('on')) return;
  audio.unlock();
  if (PAN_CODES[e.code] && game.state === 'play' && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement)) { e.preventDefault(); panHeld[PAN_CODES[e.code]] = true; hideHint(); return; }
  if (e.code === 'Escape') { e.preventDefault(); if (aim) { cancelAim(); return; } ui.escape(); return; }
  const act = matchAction(keymap, e); if (!act) return;
  if (act === 'mute') { e.preventDefault(); if (!e.repeat) toggleMute(); return; }
  if (act === 'quicksave' || act === 'quickload') { e.preventDefault(); if (!e.repeat) { if (act === 'quicksave') saveGame(QUICK); else loadGame(QUICK); } return; }
  if (game.state !== 'play') return;
  e.preventDefault(); const rep = e.repeat;
  switch (act) {
    case 'climb': if (!rep) climb(selected); hideHint(); break;
    case 'dive': if (!rep) dive(selected); hideHint(); break;
    case SKILL_ACTION: if (!rep) useSkill(selected); hideHint(); break;
    case 'skip': if (!rep) cinemaSkip(); break;
    case 'clearOrders': if (!rep) clearOrders(); break;
    case 'launch': if (!rep) launchKey(); break;
    case 'pause': setSpeed(0); break;
    case 'speed1': setSpeed(1); break;
    case 'speed2': setSpeed(2); break;
    case 'speed3': setSpeed(3); break;
    case 'zoomOut': zoomBy(1.1); break;
    case 'zoomIn': zoomBy(1 / 1.1); break;
    case 'zones': if (!rep) toggleAllZones(); break;
    case 'highlight': if (!rep) toggleHighlight(); break;
    case 'lastDialog': if (!rep) replayLastDialog(); break;
    case 'nextHero': if (!rep) nextHero(); break;
    case 'hero1': case 'hero2': case 'hero3': case 'hero4': if (!rep) pickHero(+act.slice(4) - 1); break;
    case 'debug': if (!rep) dbg.toggle(); break;
    default: break;
  }
});
window.addEventListener('keyup', (e) => { if (PAN_CODES[e.code]) panHeld[PAN_CODES[e.code]] = false; if (e.code === 'Space' && game.state === 'play') e.preventDefault(); });
window.addEventListener('blur', panRelease);
window.addEventListener('pointerdown', () => audio.unlock(), true);
document.addEventListener('click', (e) => { const t = /** @type {HTMLElement} */ (e.target), b = /** @type {HTMLButtonElement|null} */ (t.closest && t.closest('button')); if (b) { b.blur(); if (!b.disabled) audio.play('click'); } });


/* ---------- choix du niveau, éditeur, fichiers */
let loadedKey = 'recif';
/**
 * Clé qui identifie le niveau choisi (nom ou graine de génération), pour savoir s'il faut le recharger.
 * @param {any} sel choix courant : { level, gen }
 * @returns {string}
 */
const levelKey = (sel) => (sel.level === 'gen' ? 'gen:' + JSON.stringify(sel.gen) : sel.level);
/**
 * Obtient le niveau correspondant au choix : niveau par défaut, niveau généré ou niveau enregistré.
 * @param {any} sel choix courant
 * @returns {any} niveau normalisé
 */
function levelFor(sel) {
  if (sel.level === 'gen') return generateLevel(sel.gen.seed, sel.gen);
  if (sel.level.startsWith('slot:')) { const e = getSavedLevel(sel.level.slice(5)); if (e) return e.data; sel.level = 'recif'; store.set('sel', sel); }
  return (BUILTIN_LEVELS[/** @type {keyof typeof BUILTIN_LEVELS} */ (sel.level)] || defaultLevel)();
}
/**
 * Charge le niveau choisi s'il n'est pas déjà celui de la scène.
 * @returns {boolean} vrai si un chargement a eu lieu
 */
function ensureLevel() { const k = levelKey(game.sel); if (k === loadedKey) return false; loadLevel(levelFor(game.sel)); loadedKey = k; return true; }
/**
 * Propose un texte en téléchargement sous un nom de fichier (export de niveau).
 * @param {string} name nom du fichier
 * @param {string|Blob} text contenu, texte ou fichier binaire
 * @param {string} [mime] type du texte, JSON par défaut
 * @returns {boolean} faux si le navigateur refuse le téléchargement
 */
function download(name, text, mime = 'application/json') {
  try {
    const url = URL.createObjectURL(text instanceof Blob ? text : new Blob([text], { type: mime })), a = document.createElement('a');
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000); return true;
  } catch (e) { return false; }
}
/**
 * Transforme un nom en nom de fichier : minuscules, sans accents, tirets.
 * @param {string} n nom libre
 * @returns {string}
 */
const slug = (n) => String(n || 'niveau').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'niveau';
/**
 * Lit un fichier de niveaux (un niveau ou un lot), les enregistre dans les niveaux de l'utilisateur, choisit le premier et le charge.
 * @param {string} text contenu du fichier
 * @returns {{ok:boolean,error?:string,id?:string,name?:string,count?:number,dup?:number,skipped?:number,errors?:number}} résultat (niveau choisi, nombre enregistré, déjà présent et ignoré), avec message d'erreur si le fichier est invalide
 */
function importLevelText(text) {
  const r = parseLevels(text); if (r.error) return { ok: false, error: r.error };
  let first = null, saved = 0, dup = 0, err = '';
  for (const lv of r.levels) {
    const twin = listLevels().find((e) => sameLevel(e.data, lv));
    if (twin) { dup++; if (!first) first = { id: twin.id, level: lv }; continue; }
    const sv = saveLevel(lv); if (!sv.ok) { err = sv.error || ''; break; } saved++; if (!first) first = { id: sv.id, level: lv };
  }
  if (!first) return { ok: false, error: err || 'Aucun niveau enregistré.' };
  game.sel.level = 'slot:' + first.id; store.set('sel', game.sel); ensureLevel();
  return { ok: true, id: first.id, name: first.level.name, count: saved, dup, skipped: r.skipped + (r.levels.length - saved - dup), errors: validateLevel(first.level).errors };
}
/**
 * Exporte un niveau enregistré en fichier JSON.
 * @param {string} id identifiant du niveau enregistré
 * @returns {boolean} faux si le niveau n'existe pas
 */
function exportSaved(id) { const e = getSavedLevel(id); if (!e) return false; return download('niveau-' + slug(e.name) + '.json', JSON.stringify(e.data, null, 1)); }
/**
 * Exporte toutes les cartes enregistrées dans le navigateur en un seul fichier (depuis l'écran de sélection).
 * @returns {number} nombre de cartes exportées, 0 s'il n'y en a pas ou si le navigateur refuse
 */
function exportSavedAll() {
  const l = listLevels(); if (!l.length) return 0;
  return download('cartes-bas-fonds.json', serializeBundle(l.map((e) => e.data))) ? l.length : 0;
}
/**
 * Exporte le plan de la carte ouverte dans l'éditeur en image PNG : relief vu du dessus, parcours des gardes, départ, objectif, légende.
 * @param {any} L niveau ouvert dans l'éditeur
 * @returns {Promise<boolean>} faux si l'image ne peut pas être produite ou téléchargée
 */
async function exportPlan(L) {
  try {
    const side = 1024, { w, h } = planSize(side), cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const g = cv.getContext('2d'); if (!g) return false;
    drawPlan(g, side, normalizeLevel(L), ensureMini(), MW);
    const blob = await new Promise((res) => cv.toBlob(res, 'image/png'));
    return blob ? download('plan-' + slug(L.name) + '.png', blob) : false;
  } catch (e) { return false; }
}
/**
 * Fabrique un niveau vide prêt à éditer.
 * @returns {any}
 */
function blankLevel() {
  const L = emptyLevel('Niveau vide'); L.seed = 1 + Math.floor(Math.random() * 99999); L.half = 90;
  L.start = { x: -64, z: 56 }; L.objective = { x: 60, z: -56 }; L.terrain.ox = Math.round(Math.random() * 400 - 200); L.terrain.oz = Math.round(Math.random() * 400 - 200);
  return normalizeLevel(L);
}
const editor = createEditor({
  scene, canvas, camS, getH: () => H, getLevel: () => LV, game,
  ground: (cx, cy) => { const r = canvas.getBoundingClientRect(); v2.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1); rc.setFromCamera(v2, cam); const hit = pickGround(rc.ray); return hit ? { x: hit.x, z: hit.z } : null; },
  setView: (v) => { Object.assign(editView, v); applyEditView(); },
  quality: () => qi, qualityNames: () => QUAL.map((q) => q.name), setQuality: (i) => { opts.quality = i; store.set('opts', opts); setQ(i); },
  rebuildObjects: (L) => { rebuildObjects(L); loadedKey = 'editor'; },
  rebuild: (L, o = {}) => { loadLevel(L, { keepCam: !!o.keepCam }); loadedKey = 'editor'; if (!o.keepCam && game.state === 'edit') { camS.dist = 88; camS.pitch = 1.05; } },
  pan: (f, r) => { const k = camS.dist * 0.035, fx = -Math.sin(camS.yaw), fz = -Math.cos(camS.yaw), rx = Math.cos(camS.yaw), rz = -Math.sin(camS.yaw); camS.tx = clamp(camS.tx + (fx * f + rx * r) * k, -PAN, PAN); camS.tz = clamp(camS.tz + (fz * f + rz * r) * k, -PAN, PAN); camGoto = null; },
  rotate: (d) => { camS.yawT += d * Math.PI / 2; }, zoom: (f) => zoomBy(f), focus: (x, z) => { camGoto = { x, z }; },
  toast, audio, download, slug, blank: () => blankLevel(), exportPlan,
  test: (L) => testFromEditor(L), exit: () => closeEditor(), validate: validateLevel,
  save: saveLevel, list: listLevels, remove: deleteLevel, get: getSavedLevel, importText: importLevelText,
  npcPos: (i) => { const n = NPCS.find((q) => q.li === i); return n ? { x: n.x, z: n.z } : null; },
  enemyInfo: (k) => ENEMY_DEF[k] && { ...coneShape(ENEMY_DEF[k], game.vision, opts.cones, (CHARS[k] || {}).vision ?? 1), sph: ENEMY_DEF[k].sph * ((CHARS[k] || {}).vision ?? 1), label: ENEMY_DEF[k].label },
});
/**
 * Ouvre l'éditeur sur un niveau vide ou sur une copie du niveau choisi (un niveau enregistré s'édite en place).
 * @param {string} mode 'blank' pour un niveau vide, toute autre valeur pour copier le niveau choisi
 */
function openEditor(mode) {
  let L, slotId = null;
  if (mode === 'blank') L = blankLevel();
  else {
    L = cloneLevel(levelFor(game.sel));
    if (game.sel.level.startsWith('slot:')) slotId = game.sel.level.slice(5);
    else L.name = game.sel.level === 'gen' ? 'Carte ' + (L.gen ? L.gen.seed : '') : L.name + ' copie';
    delete L.gen;
  }
  game.fromEditor = false; HEROES.forEach((h) => { h.active = true; });
  setState('edit', null); setSpeed(1);
  editor.open(L, { slotId });
}
/**
 * Referme l'éditeur et revient à l'écran Cartes et éditeur ; la carte choisie sera rechargée au prochain besoin.
 */
function closeEditor() { loadedKey = 'editor'; toMenu(); ui.go('select'); }
/**
 * Lance une partie d'essai sur le niveau en cours d'édition.
 * @param {any} L niveau en cours d'édition
 */
function testFromEditor(L) {
  const rep = validateLevel(L);
  if (!rep.ok) { toast(rep.errors + ' erreur' + (rep.errors > 1 ? 's' : '') + ' à corriger avant le test', false); audio.play('denied'); return false; }
  game.fromEditor = true; editor.pause();
  return startMission();
}
/**
 * Revient à l'éditeur depuis une partie d'essai.
 */
function backToEditor() {
  game.fromEditor = false; HEROES.forEach((h) => { h.active = true; });
  setState('edit', null); setSpeed(1); editor.resume();
}

/* ------------------------------------------------------------ interface */
/** Atelier des personnages : visionneuse sur fond noir (viewer.js). */
const viewer = createViewer({ onBeurk: () => audio.play('beurk'), renderer, refreshLod: () => { curLod = -1; applyLod(QUAL[qi].lod); }, styleOf: (k) => charsOf(k) });
let atelierPrevQ = -1;
/** Actions de l'atelier appelées par l'interface (ui.js). */
const atelier = {
  open() { if (game.state !== 'menu') return; atelierPrevQ = qi; viewer.select(viewer.state().key); setState('atelier', 'atelier'); },
  close() {
    viewer.close(); if (atelierPrevQ >= 0 && atelierPrevQ !== qi) setQ(atelierPrevQ); atelierPrevQ = -1;
    Object.keys(DRAFT).forEach((k) => { delete DRAFT[k]; });
    setState('menu', 'menu');
    if (charsReload) { charsReload = false; loadedKey = null; ensureLevel(); }
  },
  select: (k) => viewer.select(k), anim: (id) => viewer.setAnim(id), prey: (k) => viewer.setPrey(k), spin: (on) => viewer.setSpin(on), pause: (on) => viewer.setPaused(on), seek: (p) => viewer.seek(p),
  quality: () => qi, setQuality: (i) => { if (i >= 0 && i < NQ) setQ(i); },
  state: () => viewer.state(), measure: () => viewer.measure(),
  /** Caractéristiques réglables d'une espèce : liste, valeurs d'origine, valeurs actuelles (brouillon compris), état enregistré et modifié. */
  traits: (k) => ({ list: traitsOf(k), def: charDefaults(k), val: { ...charDefaults(k), ...charsOf(k) }, saved: !!CHARS[k], dirty: !sameTraits(charsOf(k), CHARS[k]), custom: Object.keys(charsOf(k)).length > 0 }),
  /** Change une caractéristique dans le brouillon (null : retour à la valeur d'origine) et le montre aussitôt dans la visionneuse. */
  setTrait(k, trait, v) { const cur = { ...charsOf(k) }; if (v == null || String(v).toLowerCase() === String(/** @type {any} */ (charDefaults(k))[trait]).toLowerCase()) delete cur[trait]; else cur[trait] = v; DRAFT[k] = cleanTraits(k, cur); viewer.restyle(); },
  /** Enregistre le brouillon de l'espèce dans le navigateur et l'applique au jeu. */
  save(k) {
    const d = cleanTraits(k, charsOf(k)); if (Object.keys(d).length) CHARS[k] = d; else delete CHARS[k];
    delete DRAFT[k]; const ok = saveChars(CHARS); charsReload = true; applyChars(); viewer.restyle();
    toast(ok ? SPECIES[k].label + ' : réglages enregistrés' : 'Réglages appliqués, mais le navigateur refuse l\'enregistrement', ok);
  },
  /** Remet l'espèce à ses valeurs d'origine dans le brouillon (à enregistrer pour que le jeu les reprenne). */
  reset(k) { DRAFT[k] = {}; viewer.restyle(); },
  /** Abandonne le brouillon : retour aux réglages enregistrés. */
  revert(k) { delete DRAFT[k]; viewer.restyle(); },
};
const ui = createUI({
  game, HEROES, QUAL, opts, audio, atelier,
  keymap: () => keymap, setKeymap(m) { keymap = m; store.set('keys', m); ui.refreshHint(); ui.refreshHeroBar(); },
  setAttackMode: (v) => { const mode = attackMode(v); opts.attack = mode; game.attack = mode; },
  setHighlightPref: (v) => { opts.hl = !!v; game.hl = opts.hl; if (game.hl && !hl) hl = createHighlight({ renderer, scene, cam }); },
  setBrightness: (v) => { opts.brightness = clamp(v, .65, 1.8); renderer.toneMappingExposure = opts.brightness; },
  nq: () => NQ, setCones, setPalette, qi: () => qi, setQ: (i) => { if (!bench.on) setQ(i); }, runBench: (auto) => startBench(false, auto), report: showReport,
  start: () => startMission(), resume: () => resume(), pause: () => pause(), restart: () => startMission(), toMenu: () => toMenu(), continuePlay: () => continuePlay(), fullscreen: () => toggleFullscreen(),
  saveSel: () => store.set('sel', game.sel), levelInfo: () => levelInfo(), pickHero: (k) => pickHero(k), useSkill: (k) => useSkill(k),
  levelChanged: () => { ensureLevel(); }, previewCanvas: () => ensureMini(), levelGeom: () => levelGeom(),
  saved: { list: () => listLevels(), remove: (id) => deleteLevel(id), importText: (t) => importLevelText(t), exportOne: (id) => exportSaved(id), exportCurrent: () => download('niveau-' + slug(LV.name) + '.json', JSON.stringify(LV, null, 1)), exportAll: () => exportSavedAll() },
  openEditor: (m) => openEditor(m), backToEditor: () => backToEditor(),
  saves: { list: () => listSaves(), latest: () => latestSave(), save: (id) => saveGame(id), load: (id) => loadGame(id), remove: (id) => deleteSave(id), canSave: () => !takeSnapshot().error, why: () => takeSnapshot().error || '' },
  scrolls: {
    list: () => PROPS.filter((p) => p.d.k === 'parchemin' && firedEv.has(scrollEvent(p.d.id))).map((p) => ({ id: p.d.id, title: p.d.title || 'Sans titre' })),
    get: (id) => { const p = PROPS.find((q) => q.d.k === 'parchemin' && q.d.id === id); return p && firedEv.has(scrollEvent(id)) ? p.d : null; },
  },
});
ui.buildHeroBar();
/**
 * Sélectionne un héros comme héros actif : anneau, puce de la barre des héros.
 * @param {number} i index du héros
 */
function select(i) { if (!isFree(HEROES[i])) return; if (i !== selected) audio.play('select'); selected = i; ui.setSelected(i); selRing.material.color.set(HEROES[i].css); }
select(0);
$('#rotL').addEventListener('click', () => { camS.yawT += Math.PI / 2; hideHint(); });
$('#rotR').addEventListener('click', () => { camS.yawT -= Math.PI / 2; hideHint(); });
document.querySelectorAll('#speed .tb').forEach((b) => b.addEventListener('click', () => { if (!bench.on && game.state === 'play') setSpeed(+/** @type {HTMLElement} */ (b).dataset.s); }));
setSpeed(1);
$('#qBtn').addEventListener('click', () => { if (!bench.on) ui.toggleQuality(); });
$('#menuBtn').addEventListener('click', () => pause());
$('#dialogBtn').addEventListener('click', () => replayLastDialog());
$('#dbgBtn').addEventListener('click', () => dbg.toggle());

// mini-carte
const mini = /** @type {HTMLCanvasElement} */ ($('#mini')), MS = 160; mini.width = mini.height = MS; const mctx = mini.getContext('2d');
const miniBase = document.createElement('canvas'); miniBase.width = miniBase.height = MS;
/** Vrai quand le fond de la mini carte ne correspond plus au niveau chargé : il est refait au premier besoin (mini carte, aperçu, export), pas à chaque modification de l'éditeur. */
let miniDirty = true;
/**
 * Refait le fond de la mini carte s'il est périmé.
 * @returns {HTMLCanvasElement} le fond à jour
 */
function ensureMini() { if (miniDirty) buildMiniBase(); return miniBase; }
/**
 * Dessine le fond de la mini carte : couleurs du relief vu de dessus. Refait à chaque niveau chargé.
 */
function buildMiniBase() {
  miniDirty = false;
  const g = miniBase.getContext('2d'), im = g.createImageData(MS, MS), c = new THREE.Color();
  for (let j = 0; j < MS; j++) for (let i = 0; i < MS; i++) {
    const x = ((i + 0.5) / MS * 2 - 1) * MW, z = ((j + 0.5) / MS * 2 - 1) * MW, h = H(x, z), sl = Math.hypot(H(x + 1, z) - H(x - 1, z), H(x, z + 1) - H(x, z - 1)) / 2;
    groundColor(x, z, h, sl, c);
    const wall = smooth(-3, 8, WALK.sd(x, z)), hx = c.getHex(), k = (0.9 - (MOOD === MOODS.cave ? 0.62 : 0.45) * wall) * (0.92 + 0.05 * clamp(h, -2, 3));
    const o = (j * MS + i) * 4; im.data[o] = ((hx >> 16) & 255) * k; im.data[o + 1] = ((hx >> 8) & 255) * k; im.data[o + 2] = (hx & 255) * k * 1.05; im.data[o + 3] = 255;
  }
  g.putImageData(im, 0, 0);
}
/**
 * Convertit une position du monde en position sur la mini carte.
 * @param {number} x position
 * @param {number} z position
 * @returns {number[]} pixel [x, y]
 */
const P = (x, z) => [(x / MW * 0.5 + 0.5) * MS, (z / MW * 0.5 + 0.5) * MS];
/**
 * Redessine la mini carte : fond, héros, gardes, sonars, épave, cadre de la vue. Appelée toutes les quatre images.
 */
function drawMini() {
  ensureMini(); mctx.drawImage(miniBase, 0, 0);
  const tn = Math.tan(cam.fov * Math.PI / 360), hw = camS.dist * tn * cam.aspect, hd = camS.dist * tn / Math.sin(camS.pitch), rx = Math.cos(camS.yaw), rz = -Math.sin(camS.yaw), fx = -Math.sin(camS.yaw), fz = -Math.cos(camS.yaw);
  mctx.strokeStyle = 'rgba(255,255,255,0.9)'; mctx.lineWidth = 1.5; mctx.beginPath();
  [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b], k) => { const [px, py] = P(camS.tx + rx * hw * a * 0.9 + fx * hd * b * 0.9, camS.tz + rz * hw * a * 0.9 + fz * hd * b * 0.9); if (k) mctx.lineTo(px, py); else mctx.moveTo(px, py); });
  mctx.closePath(); mctx.stroke();
  const [ox, oy] = P(wreckPos.x, wreckPos.z); mctx.fillStyle = '#ffd25a'; mctx.beginPath(); mctx.moveTo(ox, oy - 6); mctx.lineTo(ox + 5, oy); mctx.lineTo(ox, oy + 6); mctx.lineTo(ox - 5, oy); mctx.closePath(); mctx.fill(); mctx.strokeStyle = '#4a3200'; mctx.lineWidth = 1; mctx.stroke();
  ENEMIES.forEach((e) => { const [px, py] = P(e.x, e.z); mctx.fillStyle = e.alert > 0 ? '#ff3a30' : colorOf(e.kind); mctx.beginPath(); mctx.arc(px, py, 3.2, 0, TAU); mctx.fill(); mctx.strokeStyle = 'rgba(0,0,0,0.6)'; mctx.lineWidth = 1; mctx.stroke(); });
  HEROES.forEach((h, i) => { if (!isFree(h)) return; const [px, py] = P(h.pos.x, h.pos.y); mctx.fillStyle = h.css; mctx.beginPath(); mctx.arc(px, py, i === selected ? 4.6 : 3.4, 0, TAU); mctx.fill(); mctx.strokeStyle = i === selected ? '#fff' : 'rgba(0,0,0,0.7)'; mctx.lineWidth = i === selected ? 2 : 1; mctx.stroke(); });
}
let miniDown = false;
/**
 * Recentre la caméra sur le point cliqué de la mini carte.
 * @param {PointerEvent} e évènement de pointeur
 */
const miniGo = (e) => { const r = mini.getBoundingClientRect(); camS.tx = clamp(((e.clientX - r.left) / r.width * 2 - 1) * MW, -PAN, PAN); camS.tz = clamp(((e.clientY - r.top) / r.height * 2 - 1) * MW, -PAN, PAN); camGoto = null; };
mini.addEventListener('pointerdown', (e) => { if (bench.on) return; miniDown = true; mini.setPointerCapture(e.pointerId); hideHint(); miniGo(e); });
mini.addEventListener('pointermove', (e) => { if (miniDown) miniGo(e); });
mini.addEventListener('pointerup', () => { miniDown = false; }); mini.addEventListener('pointercancel', () => { miniDown = false; });

const fpsBuf = []; let lastInfo = { calls: 0, triangles: 0 };
/**
 * Change le niveau de détail des formes : créatures, décor, matériaux lisses ou facettés. Sans effet si le niveau est déjà appliqué.
 * @param {number} l niveau de détail de 0 à 2
 */
function applyLod(l) {
  if (l === curLod) return; curLod = l;
  applyCreatureLod(l);
  smoothMats.forEach((m) => { const flat = l === 0 && !m.userData.forceSmooth; if (m.flatShading !== flat) { m.flatShading = flat; m.needsUpdate = true; } });
  lodDecor.forEach(([m, gs]) => {
    if (m.geometry === gs[l]) return;
    m.geometry = gs[l];
    // Les limites de culling doivent suivre la géométrie active.
    if (m.isInstancedMesh) m.computeBoundingSphere();
    else m.geometry.computeBoundingSphere();
  });
}
/**
 * Applique un niveau de qualité : résolution, détail, textures, ombres, brouillard, instances, lumières, post-traitement. Appelée par le menu, le banc d'essai et l'atelier.
 * @param {number} i index dans le tableau QUAL
 */
function setQ(i) {
  qi = clamp(i, 0, NQ - 1); const q = QUAL[qi];
  try { if (q.post) ensureComposer(); if (q.post > 1) ensureCinema(); } catch (e) { NQ = qi; return setQ(Math.max(0, qi - 1)); }
  applyRes();
  uCaus.value = 0.65 * q.caus * opts.caus; uTQ.value = q.tex;
  snow.geometry.setDrawRange(0, q.snow); plankton.geometry.setDrawRange(0, q.plank);
  qualityMeshes.forEach((m) => { const u = m.userData, on = qi >= u.minQ; m.count = on ? Math.min(u.N, Math.max(u.fish ? 1 : 0, Math.round(u.base * (u.fish ? q.fish : q.inst)))) : 0; m.visible = on; });
  shafts.forEach((m) => { m.visible = qi >= m.userData.minQ && m.userData.on !== false; });
  uSea.value = qi >= 3 ? 1 : 0;
  applyLod(q.lod); setTerrain(q.terr);
  if (q.shadow !== curShadow) {
    curShadow = q.shadow; sun.castShadow = q.shadow > 0;
    if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
    if (q.shadow > 0) sun.shadow.mapSize.set(q.shadow, q.shadow);
  }
  blobMat.opacity = q.shadow ? 0.4 : 1; bigShadowMat.opacity = q.shadow ? 0.32 : 0.55;
  sun.intensity = q.sunI * MOOD.sun * 0.85; hemi.intensity = q.hemiI * MOOD.hemi * 0.9;
  sun.color.setHex(MOOD.key); hemi.color.setHex(MOOD.sky); hemi.groundColor.setHex(MOOD.ground);
  lureLights.forEach((l) => { l.visible = !!q.lights; }); chestLight.visible = !!q.lights;
  raiesAmbiance.forEach((m) => { m.g.visible = q.extra >= m.minExtra; m.shadow.visible = m.g.visible; }); minis.forEach((m) => { m.g.visible = q.extra >= m.minExtra; });
  NPCS.forEach((n) => { const on = qi >= n.minQ; n.g.visible = on; if (n.shadow) n.shadow.visible = on; });
  if (bloomPass) { bloomPass.enabled = !!q.post; bloomPass.strength = q.bloom || 0; }
  if (gtaoPass) gtaoPass.enabled = q.post > 1; if (bokehPass) bokehPass.enabled = q.post > 1;
  if (grainPass) grainPass.enabled = q.post > 1;
  ui.updateQualityLabel();
  fpsBuf.length = 0;
}
let hintShown = true;
/**
 * Masque l'aide de départ.
 */
function hideHint() { if (hintShown) { hintShown = false; $('#hint').classList.add('off'); } }
let hintTimer = setTimeout(hideHint, 16000);
let toastT = 0;
/**
 * Affiche un message bref en bas de l'écran.
 * @param {string} msg texte
 * @param {boolean} [info] vrai pour un style d'information
 */
function toast(msg, info) { const t = $('#toast'); t.textContent = msg; t.classList.toggle('info', !!info); t.classList.add('on'); toastT = info ? 1.8 : 2.2; }
/**
 * File des dialogues : les répliques d'une scène s'affichent l'une après l'autre en bas de l'écran, en temps réel, sans jamais mettre le jeu en pause.
 */
const dialog = createDialog();
/** Réplique actuellement dessinée dans la boîte de dialogue (pour ne reconstruire le DOM que quand elle change). */
let dlgCur = null;
/** Dernier dialogue de mission réellement prononcé, sans cartes-titres ni messages de zones. */
let lastDialogScene = null;
/** Met à jour l'état du bouton de relecture du dernier dialogue. */
function refreshReplayButton() {
  const b = /** @type {HTMLButtonElement|null} */ ($('#dialogBtn'));
  if (b) b.disabled = !lastDialogScene || !lastDialogScene.length;
}
/** Drapeau de fin associé à la scène de mort qui suit une dévoration. */
let deathScene = null;
/** Élément DOM de la boîte de dialogue, trouvé à la première image. */
let dlgEl = null;
/**
 * Fait avancer la boîte de dialogue : temps réel écoulé (gelé quand le menu de pause est ouvert), réplique courante dessinée avec la couleur et l'initiale de son locuteur.
 * Les répliques ne s'affichent qu'en partie (jeu ou pause), jamais dans le menu, l'éditeur ni l'atelier.
 * @param {number} rdt temps réel écoulé, en secondes
 */
function stepDialog(rdt) {
  const on = game.state === 'play' || game.state === 'paused';
  const el = dlgEl || (dlgEl = $('#dlg'));
  if (!on) { if (dlgCur) { dlgCur = null; el.classList.remove('on'); } return; }
  const c = dialog.step(game.state === 'paused' ? 0 : rdt);
  if (c === dlgCur) return;
  dlgCur = c; el.textContent = '';
  if (!c) {
    el.classList.remove('on');
    if (deathScene && dialog.pending === 0 && game.state === 'play') {
      const forceDefeat = deathScene.forceDefeat;
      deathScene = null; game.freeze = false;
      if (forceDefeat) defeat();
    }
    return;
  }
  const sp = c.who ? SPEAKERS[c.who] : null;
  if (sp) { const p = document.createElement('i'); p.textContent = sp.ini; p.style.background = sp.css; const n = document.createElement('b'); n.textContent = sp.name; n.style.color = sp.css; el.append(p, n); }
  const t = document.createElement('span'); t.textContent = c.text; el.append(t);
  el.classList.add('on'); el.classList.toggle('plain', !sp);
}
/** Événements nommés déjà émis pendant cette partie : un événement ne part qu'une fois. */
const firedEv = new Set();
/** Fenêtres des épreuves d'entrée du Bagne, indexées par héros. L'état n'est jamais une collision ni un verrou physique. */
const trialStates = new Map();
/** L'épreuve est propre à la mission intégrée, pas aux autres cartes. */
const currentBagneTrials = () => LV.name === 'Bagne de la Vase' ? BAGNE_TRIALS : [];
/** Le héros est-il dans la zone, au niveau autorisé, libre et non détecté ? */
function trialEligible(trial, h) {
  if (!h || Math.hypot(h.pos.x - trial.x, h.pos.y - trial.z) > trial.r) return false;
  return canEnterTrial(
    { active: h.active, dead: h.dead, locked: h.locked, state: h.state, level: h.lvl, alt: h.alt },
    trial,
    { seenT: h.seenT, alSeen: h.alSeen },
  );
}
/** Enregistre la bonne compétence si son héros l'emploie dans la zone pendant la fenêtre active. */
function registerTrialPower(heroId, skillId) {
  const trial = currentBagneTrials().find((t) => t.hero === heroId);
  if (!trial || firedEv.has(trial.event)) return false;
  const h = HEROES.find((x) => x.id === heroId);
  const state = trialStates.get(heroId) || null;
  if (!trialAccepts(state, trial, heroId, skillId, trialEligible(trial, h))) return false;
  trialStates.delete(heroId);
  if (!emitEvent(trial.event)) return false;
  ui.log('Épreuve réussie : ' + trial.label, 'ok');
  dialog.push([{ who: heroId, text: 'Épreuve réussie. La voie narrative est ouverte.' }]);
  toast('Épreuve réussie : ' + trial.label, true);
  if (currentBagneTrials().every((t) => firedEv.has(t.event))) emitEvent('epreuves_bagne');
  return true;
}
/** Démarre, décompte ou réarme les épreuves. Une sortie ou une détection annule l'essai sans pénalité. */
function updateTrials(dt) {
  currentBagneTrials().forEach((trial) => {
    if (firedEv.has(trial.event)) { trialStates.delete(trial.hero); return; }
    const h = HEROES.find((x) => x.id === trial.hero), eligible = trialEligible(trial, h);
    const previous = trialStates.get(trial.hero) || null;
    const next = trialStep(previous, eligible, dt);
    if (next.state) trialStates.set(trial.hero, next.state); else trialStates.delete(trial.hero);
    if (next.started) {
      ui.log('Épreuve d’entrée : ' + trial.label + '. Utilisez ce pouvoir dans la zone sous ' + TRIAL_WINDOW + ' s.', 'info');
      toast('Épreuve : ' + trial.label + ' (' + TRIAL_WINDOW + ' s)', true);
    } else if (next.failed) {
      ui.log('Épreuve manquée : ' + trial.label + '. Sortez de la zone pour réessayer.', 'info');
      toast('Épreuve manquée. Aucun malus : sortez de la zone et réessayez.', true);
    } else if (next.interrupted && previous && !previous.awaitExit) {
      ui.log('Épreuve interrompue : ' + trial.label + '. Vous pourrez réessayer.', 'info');
    }
  });
}
/**
 * Joue une scène du niveau : ses répliques entrent dans la file des dialogues.
 * @param {string} id identifiant de la scène (table `scenes` du niveau)
 * @returns {boolean} faux si la scène n'existe pas
 */
function playScene(id) {
  const s = (LV.scenes || []).find((x) => x.id === id); if (!s) return false;
  if (sceneKind(s) === 'talk' && !s.card) {
    lastDialogScene = (s.lines || []).map((line) => ({ who: line.who, text: line.text }));
    refreshReplayButton();
  }
  if (sceneKind(s) === 'talk' && !talkFreezes(s, opts.pauseDialog)) { dialog.push(s.lines); return true; }
  CIN.list.push(s); return true;
}
/**
 * Rejoue le dernier dialogue de mission prononcé. Les messages de zones, cartes-titres et dialogues de mort n'écrasent pas cette mémoire.
 */
function replayLastDialog() {
  if (!lastDialogScene || !lastDialogScene.length || !['play', 'paused'].includes(game.state) || deathScene || cinemaOn()) return false;
  dialog.clear(); dlgCur = null; dialog.push(lastDialogScene);
  return true;
}
/**
 * File des scènes figées (cartes-titres et caméra guidée, SCN02) : `cur` est la lecture en cours, `scene` sa scène, `skip` une demande de saut du joueur.
 * @type {{list:any[], cur:any|null, scene:any|null, skip:boolean, lastSkip:number|null}}
 */
const CIN = { ...createQueue(), scene: null, skip: false, lastSkip: /** @type {number|null} */ (null) };
/** Héros dont la fin de mission attend la fin des scènes figées (épilogue de la mission 1), ou null. */
let endAfter = null;
/**
 * Vrai pendant une carte-titre ou une caméra guidée : la simulation est figée et les ordres sont refusés.
 * @returns {boolean}
 */
const cinemaOn = () => !!CIN.cur;
document.getElementById('card')?.addEventListener('click', () => { cinemaSkip(); });
/**
 * Refuse un ordre pendant une scène figée : message court, son de refus.
 * @returns {boolean} vrai si une scène est en cours (l'ordre doit être abandonné)
 */
function cinemaDeny() {
  if (!CIN.cur) return false;
  toast('Scène en cours : Entrée pour la passer', true); audio.play('denied'); return true;
}
/**
 * Remet à zéro les scènes figées (nouvelle partie, chargement) : carte masquée, caméra libre.
 */
function resetCinema() {
  CIN.list.length = 0; CIN.cur = null; CIN.scene = null; CIN.skip = false; endAfter = null;
  document.body.classList.remove('cine'); const c = $('#card'); if (c) c.classList.remove('on');
}
/**
 * Remet en état sain les scènes et les dialogues après une exception : scène terminée, file vidée, boîte de réplique fermée, caméra libre.
 */
function healCinema() {
  resetCinema(); dialog.clear(); dlgCur = null; deathScene = null; game.freeze = false; const d = dlgEl || $('#dlg'); if (d) d.classList.remove('on');
}
/**
 * Passe la scène figée en cours (touche de saut, clic sur la carte).
 * @returns {boolean} vrai s'il y avait une scène à passer
 */
function cinemaSkip() {
  if (!CIN.cur) return false;
  const c = CIN.cur, now = performance.now() / 1000;
  // scène parlée figée : Entrée passe la réplique en cours, deux appuis en moins de CINEMA.doubleTap passent la scène entière
  if (c.lines && !(CIN.lastSkip != null && now - CIN.lastSkip < CINEMA.doubleTap)) {
    CIN.lastSkip = now; const i = lineAt(c.starts, c.t);
    if (i + 1 < c.starts.length) { c.t = c.starts[i + 1]; dialog.skip(); return true; }
  }
  CIN.lastSkip = now; CIN.skip = true; if (c.lines) dialog.clear(); return true;
}
/**
 * Position du locuteur d'une réplique, pour la caméra d'une scène parlée figée : un héros, le Lampion, un garde (le plus proche de la caméra, ou le point `garde` de la scène). L'avis n'a pas de position.
 * @param {string|null} who locuteur
 * @param {number[]|null} garde point imposé pour le garde
 * @returns {{x:number,z:number}|null}
 */
function speakerPos(who, garde) {
  if (!who) return null;
  const h = HEROES.find((x) => x.id === who); if (h) return { x: h.pos.x, z: h.pos.y };
  if (who === 'lampion') { const n = NPCS.find((x) => x.kind === 'lampion'); return n ? { x: n.x, z: n.z } : null; }
  if (who === 'garde') {
    if (garde) return { x: garde[0], z: garde[1] };
    let best = null, bd = Infinity; ENEMIES.forEach((e) => { if (e.kind === 'meduse') return; const d = Math.hypot(e.x - camS.tx, e.z - camS.tz); if (d < bd) { bd = d; best = e; } });
    return best ? { x: best.x, z: best.z } : null;
  }
  return null;
}
/**
 * Fait avancer les scènes figées : démarre la suivante quand la file n'est pas vide, déplace la caméra guidée, rend la main au héros choisi à la fin,
 * et termine la mission qui attendait la fin de l'épilogue. Ne tourne que pendant la partie (ni menu, ni pause menu).
 * @param {number} rdt temps réel écoulé, en secondes (déjà borné)
 */
function cinemaTick(rdt) {
  const card = $('#card');
  if (game.state !== 'play') { if (card) card.classList.remove('on'); return; }
  if (!CIN.cur && !CIN.list.length && sysLines.length) dialog.push(sysLines.splice(0).map((text) => ({ who: null, text })));
  if (stepsDone.length) refreshSteps();
  if (!CIN.cur && CIN.list.length) {
    const s = CIN.list.shift(); CIN.scene = s; CIN.cur = cinemaStart(s, { x: camS.tx, z: camS.tz }, sceneKind(s) === 'talk'); CIN.skip = false;
    document.body.classList.add('cine'); camGoto = null; ptrs.clear(); tapStart = null; if (aim) cancelAim();
    if (CIN.cur.kind === 'card') { card.querySelector('p').textContent = cardText(s); card.classList.add('on'); } else dialog.push(s.lines);
  }
  if (CIN.cur) {
    fault('scene');
    const r = cinemaStep(CIN.cur, rdt, CIN.skip, speakerPos); CIN.skip = false;
    if (r.cam) { camS.tx = r.cam.x; camS.tz = r.cam.z; }
    if (r.done) {
      const kind = CIN.cur.kind; CIN.cur = null; CIN.scene = null; card.classList.remove('on');
      if (!CIN.list.length) {
        document.body.classList.remove('cine');
        if (kind !== 'card') { const h = HEROES[selected]; if (h) camGoto = { x: h.pos.x, z: h.pos.y }; }
      }
    }
  }
  if (!CIN.cur && !CIN.list.length && endAfter) { const h = endAfter; endAfter = null; endMission(h); }
}
/**
 * Ce que chaque action de la table `events` du niveau fait. Les actions des lots suivants (déverrouiller un héros, ouvrir un objet, couper le coût de l'alerte, faire apparaître un PNJ, effet de vision) s'ajoutent ici.
 * @type {Record<string,(b:any)=>void>}
 */
const EV_DO = {
  scene: (b) => { playScene(b.id); },
  unlock: (b) => unlockHero(b.id),
  open: (b) => { const q = PROPS.find((x) => x.d.id === b.id); if (q) openProp(q); },
  cutcost: () => stopCost(),
  vision: (b) => addVision(b.grp || '', b.f, b.t),
  spawn: (b) => { const n = NPCS.find((x) => x.li === b.n); if (n) revealNpc(n); },
};
/**
 * Émet un événement nommé : toutes ses liaisons de la table `events` s'exécutent, une seule fois par partie.
 * @param {string} name nom de l'événement
 * @returns {boolean} faux si le nom est invalide ou si l'événement est déjà parti
 */
/** Étapes terminées depuis peu, affichées barrées quelques secondes : `{text, until}` (temps réel de la partie). */
const stepsDone = /** @type {{text:string,until:number}[]} */ ([]);
/** Lignes système (OBJ09) qui attendent la fin des scènes figées pour passer dans le dialogue. */
const sysLines = /** @type {string[]} */ ([]);
/**
 * Met à jour le panneau « Étapes » : étapes visibles (trois au plus) puis celles qui viennent d'être faites.
 */
function refreshSteps() {
  const st = LV.steps || []; if (!st.length || game.state === 'menu') { ui.setSteps([]); return; }
  const rows = panelSteps(st, firedEv).map((s) => ({ text: s.text, done: false }));
  const now = performance.now() / 1000; while (stepsDone.length && stepsDone[0].until < now) stepsDone.shift();
  ui.setSteps([...stepsDone.map((d) => ({ text: d.text, done: true })), ...rows]);
}
/**
 * Un événement vient d'avoir lieu : journal et message pour les étapes terminées ou devenues visibles, ligne système en attente de la fin des scènes.
 * @param {string} ev événement
 */
function stepsOnEvent(ev) {
  const st = LV.steps; if (!st || !st.length) return;
  st.filter((s) => s.done === ev && stepVisibleSince(s)).forEach((s) => { stepsDone.push({ text: s.text, until: performance.now() / 1000 + STEPS.doneShow }); ui.log('Étape faite : ' + s.text, 'ok'); });
  const open = unlockedBy(st, ev === 'debut' ? '' : ev, firedEv).concat(ev === 'debut' ? unlockedBy(st, 'debut', firedEv) : []);
  if (open.length) { open.forEach((s) => ui.log('Étape : ' + s.text, 'info')); toast('Nouvelle étape : ' + open[0].text, true); if (ev !== 'debut') sysLines.push(systemLine(open)); }
  refreshSteps();
}
/** Une étape terminée n'est annoncée que si elle était visible (son événement de départ a eu lieu). @param {any} s étape @returns {boolean} */
const stepVisibleSince = (s) => !s.from || firedEv.has(s.from);
function emitEvent(name) {
  const ev = evName(name); if (!ev || firedEv.has(ev)) return false;
  firedEv.add(ev);
  if (ev === COST_OFF_EVENT) stopCost();
  (LV.events || []).forEach((b) => { if (b.ev === ev && EV_DO[b.do]) EV_DO[b.do](b); });
  stepsOnEvent(ev);
  NPCS.forEach((n) => { if (n.hid === ev) revealNpc(n); });
  return true;
}

/* ------------------------------------------------------------ objets interactifs, herses, héros enfermés (v2, lot 5) */
/**
 * Objets interactifs vivants du niveau : définition du niveau (`d`), état (`st`), position d'une herse (`anim`, 0 ouverte à 1 fermée), maillage (`g`), obstacle de herse (`ob`),
 * demande de fermeture à l'alerte (`closeReq`, `retry`) et marque d'une herse fermée par l'alerte (`byAlert`).
 * @type {{d:any, st:'open'|'closed', anim:number, g:THREE.Group, ob:any, closeReq:boolean, retry:number, byAlert:boolean, dimUntil:number}[]}
 */
const PROPS = [];
/** Temps de calme écoulé (aucun garde en alerte), pour rouvrir les herses fermées par l'alerte. */
let calmT = 0;
/** Vrai si l'alarme scriptée d'une zone a déjà sonné pendant cette partie (le piège « hurt » n'agit qu'après elle). */
let alarmed = false;
/** Fermeture des herses à l'alerte : coupée par l'événement qui met fin à l'acte II (lots suivants). */
/** Dernier refus affiché par zone de victoire à quatre, pour ne pas répéter le message à chaque image. */
const trigDeny = [];
/**
 * Hauteur du pied d'un objet : le sol, relevé à l'altitude de son niveau minimal (un levier sur un rempart, une cage suspendue).
 * @param {any} d objet du niveau
 * @returns {number}
 */
function propY(d) { return H(d.x, d.z) + (d.lv ? d.lv * LV_H - 0.5 : 0); }
/**
 * Crée les objets interactifs d'un niveau (modèles, obstacles des herses) et leur état de départ. Appelée par `buildObjects`, après le retrait des anciens.
 * @param {any} L niveau normalisé
 */
function buildProps(L) {
  PROPS.length = 0;
  (L.props || []).forEach((d) => {
    const g = makePropMesh(d), p = { d, st: propStart(d), anim: 0, g, ob: null, closeReq: false, retry: 0, byAlert: false, dimUntil: 0 };
    if (d.k === 'caserne') {
      g.position.set(d.x, propY(d), d.z);
      p.ob = { x: d.x, z: d.z, r: d.r || CASERNE.radius, o: -1, t: 'caserne', top: CASERNE.height };
      obstacles.push(p.ob);
    } else if (d.k === 'herse') {
      const dx = d.x2 - d.x, dz = d.z2 - d.z, y = H((d.x + d.x2) / 2, (d.z + d.z2) / 2);
      g.position.set((d.x + d.x2) / 2, y, (d.z + d.z2) / 2); g.rotation.y = -Math.atan2(dz, dx);
      p.ob = { x: (d.x + d.x2) / 2, z: (d.z + d.z2) / 2, r: d.w / 2, o: -1, t: 'herse', top: 0, ax: d.x, az: d.z, bx: d.x2, bz: d.z2 };
      obstacles.push(p.ob);
    } else g.position.set(d.x, propY(d), d.z);
    p.anim = d.k === 'herse' ? (p.st === 'closed' ? 1 : 0) : 0; syncProp(p);
    scene.add(g); worldObjs.push(g); objParts.push(g); PROPS.push(p);
  });
}
/**
 * Remet les objets dans leur état de départ (nouvelle partie) : herses ouvertes ou fermées d'un coup, plus de demande de fermeture.
 */
function resetProps() {
  PROPS.forEach((p) => { p.st = propStart(p.d); p.anim = p.d.k === 'herse' && p.st === 'closed' ? 1 : 0; p.closeReq = false; p.retry = 0; p.byAlert = false; syncProp(p); });
  calmT = 0; alarmed = false; trigDeny.length = 0;
}
/**
 * Règle le modèle et l'obstacle d'un objet d'après son état.
 * @param {any} p objet vivant
 */
function syncProp(p) {
  const ed = game.state === 'edit';
  paintProp(p.g, p.d, ed && p.d.k !== 'parchemin' ? 'closed' : p.st, ed ? 1 : p.anim);
  if (p.ob) p.ob.top = p.d.k === 'herse' ? herseTop(p.d, p.anim) : CASERNE.height;
}
/**
 * Passe un objet à l'état ouvert (ou fait descendre sa herse), puis émet son événement. Sans effet s'il est déjà ouvert.
 * @param {any} p objet vivant
 * @returns {boolean} faux s'il l'était déjà
 */
function openProp(p) {
  if (p.st === 'open') return false;
  p.st = 'open'; p.closeReq = false; p.byAlert = false; syncProp(p);
  if (game.state === 'play') audio.emit(p.d.k === 'herse' ? 'herse' : 'mechanism', p.g.position.x, p.g.position.z);
  if (p.d.ev) emitEvent(p.d.ev);
  return true;
}
/**
 * Demande à la herse de se fermer (elle descend en 3 s) : appelée par l'alerte, jamais par un héros.
 * @param {any} p herse vivante
 * @param {boolean} byAlert vrai si c'est l'alerte qui la ferme (elle se rouvrira au retour au calme)
 */
function closeHerse(p, byAlert) { if (p.st !== 'closed' && game.state === 'play') audio.emit('herse', p.g.position.x, p.g.position.z); p.st = 'closed'; p.closeReq = false; p.byAlert = byAlert; }
/**
 * Un garde passe en alerte en (x, z) : la herse marquée `alert`, ouverte, la plus proche de lui reçoit une demande de fermeture. Sans effet si les herses d'alerte sont coupées.
 * @param {number|null} x position du garde ou du déclencheur
 * @param {number|null} z position du garde ou du déclencheur
 */
function alertHerse(x, z) {
  if (!herseCostNow(LV, firedEv) || x == null || z == null || !PROPS.length) return;
  const i = herseToClose(PROPS.map((p) => p.d), PROPS.map((p) => (p.st === 'open' ? 0 : 1)), x, z);
  if (i >= 0) { PROPS[i].closeReq = true; PROPS[i].retry = 0; }
}
/**
 * Un héros se trouve-t-il à moins de PROP_RULES.nearR mètres du segment de la herse (au sol) ?
 * @param {any} d herse du niveau
 * @returns {boolean}
 */
function heroNearHerse(d) { return HEROES.some((h) => h.active && !h.dead && segDist(h.pos.x, h.pos.y, d.x, d.z, d.x2, d.z2) < PROP_RULES.nearR + 1e-9); }
/**
 * Y a-t-il une alerte en ce moment ? Alarme scriptée en cours ou garde en alerte (renforts compris).
 * @returns {boolean}
 */
function alertedNow() { return alarmT > 0 || ENEMIES.some((e) => !e.harmless && !e.demo && e.alert > 0); }
/**
 * Fait vivre les herses : mouvement en 3 s, fermeture demandée par l'alerte (reportée d'une seconde tant qu'un héros est trop près), réouverture 8 s après le retour au calme.
 * @param {number} dt temps de jeu écoulé
 */
function stepProps(dt) {
  const alerted = alertedNow();
  calmT = calmStep(calmT, alerted, dt);
  PROPS.forEach((p) => {
    if (p.dimUntil && T >= p.dimUntil) { p.dimUntil = 0; p.st = propStart(p.d); syncProp(p); }
    if (p.d.k !== 'herse') return;
    if (p.closeReq) {
      if (!alerted) p.closeReq = false;
      else { const r = closeDecision(p.retry, heroNearHerse(p.d), dt); p.retry = r.retry; if (r.close) closeHerse(p, true); }
    }
    if (p.byAlert && p.st === 'closed' && reopenDue(calmT)) { p.st = 'open'; p.byAlert = false; }
    const a = herseStep(p.anim, p.st === 'closed', dt);
    if (a !== p.anim) { p.anim = a; syncProp(p); }
  });
}
/**
 * Ramasse automatiquement un parchemin au contact d'un héros libre, puis ouvre sa lecture en mettant la partie en pause.
 * L'événement de collecte est dans firedEv : il est donc restauré par les sauvegardes comme les autres événements.
 */
function stepScrollPickups() {
  if (game.state !== 'play' || game.freeze) return;
  for (const p of PROPS) {
    if (p.d.k !== 'parchemin' || p.st !== 'open') continue;
    const event = scrollEvent(p.d.id);
    if (firedEv.has(event)) { p.st = 'closed'; syncProp(p); continue; }
    const touched = HEROES.some((h) => canCollectScroll({ active: h.active, dead: h.dead, locked: h.locked, lock: h.lock, state: h.state }, Math.hypot(h.pos.x - p.d.x, h.pos.y - p.d.z), false));
    if (!touched) continue;
    p.st = 'closed'; syncProp(p);
    emitEvent(event);
    ui.log('Parchemin ramassé : ' + (p.d.title || 'Sans titre'), 'info');
    audio.play('select');
    pause();
    ui.openParchemin(p.d, () => resume());
    break;
  }
}

/**
 * Index de l'objet dont la boîte englobante projetée est la plus proche du pointeur.
 * La marge de 28 pixels facilite le ciblage des objets étroits sans créer de grandes zones concurrentes.
 * @param {number} px abscisse dans la zone d'affichage
 * @param {number} py ordonnée dans la zone d'affichage
 * @returns {number}
 */
const propPickBox = new THREE.Box3();
function propAt(px, py) {
  let best = -1, bestDistance = ACT.hoverPx + 1, bestCenter = Infinity;
  PROPS.forEach((p, i) => {
    if (p.g.userData.inert || !p.g.visible) return;
    p.g.updateWorldMatrix(true, true);
    propPickBox.setFromObject(p.g);
    if (propPickBox.isEmpty()) return;
    const min = propPickBox.min, max = propPickBox.max;
    const corners = [
      [min.x,min.y,min.z],[min.x,min.y,max.z],[min.x,max.y,min.z],[min.x,max.y,max.z],
      [max.x,min.y,min.z],[max.x,min.y,max.z],[max.x,max.y,min.z],[max.x,max.y,max.z],
    ];
    let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity, visible = 0;
    for (const [x,y,z] of corners) {
      v3.set(x,y,z).project(cam);
      if (v3.z < -1 || v3.z > 1) continue;
      const sx=(v3.x*0.5+0.5)*W, sy=(-v3.y*0.5+0.5)*Hh;
      left=Math.min(left,sx); right=Math.max(right,sx); top=Math.min(top,sy); bottom=Math.max(bottom,sy); visible++;
    }
    if (!visible) return;
    const dx=Math.max(left-px,0,px-right), dy=Math.max(top-py,0,py-bottom), distance=Math.hypot(dx,dy);
    if (distance > ACT.hoverPx) return;
    const center=Math.hypot((left+right)/2-px,(top+bottom)/2-py);
    if (distance < bestDistance || (distance === bestDistance && center < bestCenter)) { best=i; bestDistance=distance; bestCenter=center; }
  });
  return best;
}

/** Résout le héros autorisé, libre et de niveau suffisant le plus proche de l'objet. */
function propActor(index, p) {
  const valid = (h) => !!h && isFree(h) && canUse(p.d,h.id,h.alt,firedEv,p.st).ok;
  if (valid(HEROES[index])) return index;
  if (opts.autoHero !== false) {
    let best=-1, distance=Infinity;
    HEROES.forEach((h,i) => {
      if (!valid(h)) return;
      const d = p.d.k === 'herse' ? segDist(h.pos.x,h.pos.y,p.d.x,p.d.z,p.d.x2,p.d.z2) : Math.hypot(h.pos.x-p.d.x,h.pos.y-p.d.z);
      if (d < distance) { best=i; distance=d; }
    });
    if (best >= 0) return best;
  }
  return HEROES[index] && isFree(HEROES[index]) ? index : -1;
}

/** Infobulle de ciblage affichant l'action possible, son refus, et le héros retenu. */
const propTooltip = document.createElement('div');
propTooltip.id = 'propTooltip';
propTooltip.style.cssText = 'position:fixed;display:none;z-index:30;max-width:290px;padding:7px 10px;border:1px solid rgba(160,220,235,.55);border-radius:8px;background:rgba(4,20,29,.94);color:#eaf5f7;font:600 12px/1.35 system-ui,sans-serif;pointer-events:none;box-shadow:0 4px 16px rgba(0,0,0,.35)';
document.body.appendChild(propTooltip);
function hidePropTooltip() { propTooltip.style.display='none'; }
canvas.addEventListener('pointermove', (event) => {
  if (game.state !== 'play' || aim || ptrs.size || rotDrag || event.pointerType === 'touch') { hidePropTooltip(); return; }
  const rect=canvas.getBoundingClientRect(), i=propAt(event.clientX-rect.left,event.clientY-rect.top);
  if (i<0) { hidePropTooltip(); return; }
  const p=PROPS[i], actor=propActor(selected,p), h=actor>=0?HEROES[actor]:null;
  let label=PROP_NAMES[p.d.k]||'Objet';
  if (!h) label+=' · aucun héros libre';
  else {
    const r=canUse(p.d,h.id,h.alt,firedEv,p.st);
    label+=' · '+(r.ok?actionLabel(p.d):r.msg);
    if (actor!==selected) label+=' · '+h.name;
  }
  propTooltip.textContent=label;
  propTooltip.style.left=Math.max(8,Math.min(window.innerWidth-300,event.clientX+14))+'px';
  propTooltip.style.top=Math.max(8,Math.min(window.innerHeight-52,event.clientY+16))+'px';
  propTooltip.style.display='block';
});
canvas.addEventListener('pointerleave', hidePropTooltip);
/** Barre de progression d'une action, un élément par héros (créé à la demande). */
function actBar(h) {
  if (!h.actEl) { const e = document.createElement('div'); e.className = 'actbar'; e.appendChild(document.createElement('i')); $('#toast').parentElement.appendChild(e); h.actEl = e; }
  return h.actEl;
}
/**
 * Annule l'action ou la marche vers un objet d'un héros, sans effet : un ordre de déplacement, une capture ou une blessure arrêtent tout.
 * @param {any} h héros
 */
function cancelUse(h) { h.useP = null; h.act = null; if (h.actEl) h.actEl.classList.remove('on'); }
/**
 * Clic sur un objet : le héros choisi y va. Un refus (héros non autorisé, événement préalable manquant, altitude insuffisante, objet déjà fait) s'affiche en une ligne et rien ne change.
 * À 2 m l'action démarre toute seule (`stepUse`).
 * @param {number} i index du héros
 * @param {any} p objet vivant
 * @returns {boolean} faux si refusé
 */
function useProp(i, p) {
  if (!p || !p.d || cinemaDeny()) return false;
  const actor = propActor(i,p);
  if (actor < 0) { toast('Aucun héros libre pour cet objet',true); audio.play('denied'); return false; }
  if (actor !== i) { select(actor); ui.log(HEROES[actor].name+' prend le relais pour cet objet','info'); }
  const h = HEROES[actor]; if (!h || !isFree(h)) return false;
  const r = canUse(p.d, h.id, h.alt, firedEv, p.st);
  if (!r.ok) { toast(r.msg, true); ui.log(h.name + ' : ' + r.msg, 'info'); audio.play('denied'); return false; }
  const d = p.d; let nx = d.x, nz = d.z;
  if (d.k === 'herse') { const dx = d.x2 - d.x, dz = d.z2 - d.z, l2 = dx * dx + dz * dz || 1, t = clamp(((h.pos.x - d.x) * dx + (h.pos.y - d.z) * dz) / l2, 0, 1); nx = d.x + dx * t; nz = d.z + dz * t; }
  const dd = Math.hypot(nx - h.pos.x, nz - h.pos.y);
  if (dd <= PROP_RULES.reach) { cancelUse(h); h.target = null; h.queue = []; h.useP = p; h.act = { p, t: 0 }; }
  else { const k = Math.max(0, dd - PROP_RULES.stand) / dd; orderMove(i, h.pos.x + (nx - h.pos.x) * k, h.pos.y + (nz - h.pos.y) * k, false); h.useP = p; }
  audio.play('order'); return true;
}
/** Diagnostic opt-in borné, sans effet sur la simulation.
 * @param {any} h
 * @param {string} reason
 * @param {any} detail
 */
function traceCalamar(h, reason, detail) {
  const trace = (/** @type {any} */ (window)).__sea?.traceCalamar;
  if (h.id !== 'murene' || !Array.isArray(trace) || trace.length >= 40) return;
  trace.push({ T, reason, alt: h.alt, lvl: h.lvl, use: h.useP?.d.id, progress: h.act?.t, ...detail });
}
/**
 * Fait avancer l'action d'un héros : marche vers l'objet, puis progression pendant la durée de l'objet. Elle s'arrête sans effet si le héros n'est plus libre, s'il s'éloigne à plus de 2 m, si l'objet est devenu inutilisable ou si l'altitude requise est perdue.
 * @param {any} h héros
 * @param {number} dt temps de jeu écoulé
 */
function stepUse(h, dt) {
  if (!h.useP) { if (h.actEl && h.actEl.classList.contains('on')) h.actEl.classList.remove('on'); return; }
  const p = h.useP, d = p.d;
  if (!isFree(h) || game.state !== 'play') { cancelUse(h); return; }
  const near = d.k === 'herse' ? segDist(h.pos.x, h.pos.y, d.x, d.z, d.x2, d.z2) : Math.hypot(h.pos.x - d.x, h.pos.y - d.z);
  if (!h.act) {
    if (h.target || (h.queue && h.queue.length)) return;
    if (near <= PROP_RULES.reach) h.act = { p, t: 0 }; else { toast('Impossible d\'atteindre l\'objet', true); cancelUse(h); return; }
  }
  const r = canUse(d, h.id, h.alt, firedEv, p.st);
  if (!r.ok || near > PROP_RULES.reach + 0.5) { traceCalamar(h, 'annulation', { near, message: r.msg, ok: r.ok }); if (!r.ok && p.st !== 'open') { toast(r.msg, true); ui.log(h.name + ' : ' + r.msg, 'info'); } cancelUse(h); return; }
  const s = useStep(h.act.t, propDuration(d), dt); h.act.t = s.t;
  const bar = actBar(h); v3.set(d.k === 'herse' ? (d.x + d.x2) / 2 : d.x, propY(d) + (p.g.userData.pick || 1.4) + 1.4, d.k === 'herse' ? (d.z + d.z2) / 2 : d.z).project(cam);
  bar.classList.toggle('on', v3.z < 1); bar.style.left = ((v3.x * 0.5 + 0.5) * W) + 'px'; bar.style.top = ((-v3.y * 0.5 + 0.5) * Hh) + 'px'; bar.firstChild.style.width = Math.round(s.frac * 100) + '%';
  if (s.done) finishUse(h, p);
}
/**
 * Fin d'une action : l'objet passe à l'état ouvert, les objets qu'il ouvre aussi (`opens`) suivent, et l'événement de l'objet est émis.
 * @param {any} h héros qui a agi
 * @param {any} p objet vivant
 */
function finishUse(h, p) {
  cancelUse(h);
  ui.log(h.name + ' : ' + actionLabel(p.d).toLowerCase() + ' (' + PROP_NAMES[p.d.k].toLowerCase() + ')', 'info'); audio.play('zone');
  openProp(p);
  (p.d.opens || []).forEach((id) => { const q = PROPS.find((x) => x.d.id === id); if (q) openProp(q); });
  (p.d.closes || []).forEach((id) => {
    const q = PROPS.find((x) => x.d.id === id);
    if (q && q.d.k === 'caserne' && q.st !== 'closed') {
      q.st = 'closed'; q.closeReq = false; q.byAlert = false; syncProp(q);
      ui.log('La caserne ' + id + ' est condamnée', 'info');
    }
  });
}
/**
 * Déverrouille un héros enfermé, dans la même image : il redevient sélectionnable et commandable.
 * @param {string} id identifiant du héros
 */
function unlockHero(id) {
  const h = HEROES.find((x) => x.id === id); if (!h || !h.locked) return;
  h.locked = false; h.lvT = HOVER_T; ui.log(h.name + ' est libéré', 'info'); audio.play('select');
  // NIV26 : le second des deux héros libérés rencontre l'autre ; les scènes ne supposent aucun ordre
  const other = id === 'murene' ? 'crabe' : id === 'crabe' ? 'murene' : null, o = other && HEROES.find((x) => x.id === other);
  if (o && o.active && !o.locked) emitEvent(id === 'murene' ? 'm_apres_crabe' : 'c_apres_murene');
}

/* ------------------------------------------------------------ coût de l'alerte, renforts, effets de vision (v2, lot 6) */
/** Épisode de renforts en cours (voir alertcost.js). */
const REINF = createReinf();
/** Dernière position où un garde a vu un héros : les renforts s'y rendent. */
let lastSeen = null;
/**
 * Effets de vision en cours (treuil des lanternes, lampe du phare) : groupe visé ('' = tous), facteur et temps de fin.
 * @type {{grp:string,f:number,until:number}[]}
 */
const visionFx = [];
/** Renforts arrivés à leur point de retrait pendant l'image, retirés à la fin de la boucle des gardes. */
const retired = [];
/** Position et cap de la baie de Lampion : galerie de la grande herse au niveau 1 (hypothèse : voir le rapport). */
const LAMPION = { hover: LV_H, yaw: -Math.PI / 2 };
/**
 * Remet à zéro le coût de l'alerte pour une nouvelle partie ou un chargement : plus de renfort, plus d'effet de vision, épisode vide (arrêté si `acte3` est déjà venu).
 */
/** Points de renfort : sur un niveau qui possède des casernes, seules les casernes ouvertes sont actives. */
function reinforcementSites() {
  const hasBarracks = PROPS.some((p) => p.d.k === 'caserne');
  return hasBarracks
    ? PROPS.filter((p) => p.d.k === 'caserne' && p.st === 'open').map((p) => ({ x: p.d.x, z: p.d.z, r: p.d.r || CASERNE.radius }))
    : (LV.spawns || []);
}
/**
 * Remet à zéro le coût de l'alerte pour une nouvelle partie ou un chargement.
 */
function resetReinforce() {
  ENEMIES.filter((e) => e.hunter).forEach(removeEnemy);
  const fresh = createReinf(); Object.assign(REINF, fresh); REINF.stopped = firedEv.has(COST_OFF_EVENT);
  lastSeen = null; visionFx.length = 0; retired.length = 0;
  ENEMIES.forEach((e) => { if (e.kind !== 'meduse' && e.vm !== 1) { e.vm = 1; setGuardVision(e); } });
  PROPS.forEach((p) => { p.dimUntil = 0; });
}
/**
 * Arrête le coût de l'alerte (événement `acte3` ou action `cutcost`) : plus d'épisode, plus de fermeture de herse à l'alerte, les renforts en vie rentrent.
 */
function stopCost() {
  reinfStop(REINF); PROPS.forEach((p) => { p.closeReq = false; });
  retreatReinforcements();
}
/**
 * Ajoute un effet de vision : les gardes à lanterne du groupe voient `f` fois moins loin pendant `t` secondes, les lanternes du groupe s'éteignent si `f` est inférieur à 1.
 * @param {string} grp groupe visé ('' = tous les gardes à lanterne)
 * @param {number} f facteur de portée
 * @param {number} t durée en secondes
 * @param {boolean} [quiet] vrai pour un rechargement de sauvegarde : ni journal ni son
 */
function addVision(grp, f, t, quiet = false) {
  visionFx.push({ grp, f, until: T + t });
  if (f < 1) PROPS.forEach((p) => { if (p.d.k === 'lanterne' && grp && p.d.grp === grp) { p.st = 'closed'; p.dimUntil = T + t; syncProp(p); } });
  if (quiet) return;
  ui.log(f < 1 ? 'Les gardes voient moins loin pendant ' + Math.round(t) + ' s' : 'Les gardes voient plus loin pendant ' + Math.round(t) + ' s', 'info');
  audio.play('zone');
}
/**
 * Révèle un PNJ caché. Pour Lampion, l'événement `acte3` est émis à son arrivée : il arrête le coût de l'alerte.
 * @param {any} n PNJ vivant
 */
function revealNpc(n) {
  n.hid = '';
  if (n.kind === 'lampion') { ui.log('Lampion apparaît', 'alert'); emitEvent(COST_OFF_EVENT); }
}
/**
 * Fait faire demi-tour aux renforts en vie : chacun rejoint le point d'apparition le plus proche, puis il est retiré.
 */
function retreatReinforcements() {
  const sp = LV.spawns || [];
  ENEMIES.forEach((e) => { if (!e.hunter || e.retreat) return; const p = nearestSpawn(sp, e) || { x: e.x, z: e.z }; e.retreat = { x: p.x, z: p.z, t: 0 }; e.inv = null; });
}
/**
 * Un renfort qui rentre : marche vers son point de retrait et se fait retirer à l'arrivée, ou après `retreatMax` secondes au plus.
 * @param {any} e renfort
 * @param {number} dt durée du pas en secondes
 */
function stepRetreat(e, dt) {
  const r = e.retreat, dx = r.x - e.x, dz = r.z - e.z, d = Math.hypot(dx, dz); r.t += dt;
  if (d < 1 || r.t > ALERT_COST.retreatMax) { if (!retired.includes(e)) retired.push(e); return; }
  e.heading = Math.atan2(dx, dz); const st = Math.min(d, e.patrol.speed * dt); e.x += dx / d * st; e.z += dz / d * st; e.mv = 1; e.scan = lerp(e.scan, 0, 0.1);
}
/**
 * Fait apparaître des renforts au point donné : baudroies de niveau 0, marquées `spawned` et `hunter`, qui vont à la dernière position vue d'un héros puis cherchent 8 s.
 * @param {{x:number,z:number,r?:number}} p point d'apparition
 * @param {number} n nombre de renforts
 */
function spawnReinforcements(p, n) {
  if (n <= 0) return;
  const tgt = lastSeen || REINF.from || p, heading = Math.atan2(tgt.x - p.x, tgt.z - p.z);
  spawnSlots(p, n, heading).forEach((s) => {
    const e = spawnGuard('baudroie', 0, s.x, s.z, heading); e.hunter = true;
    e.inv = { x: tgt.x, z: tgt.z, phase: 'go', t: 0, stay: ALERT_COST.search };
  });
  ui.log('Des renforts arrivent', 'alert'); audio.play('alert');
}
/**
 * Fait vivre le coût de l'alerte : effets de vision, épisode de renforts (arrivée après 10 s, retrait après 20 s de calme).
 * @param {number} dt temps de jeu écoulé
 */
function stepReinforce(dt) {
  pruneFx(visionFx, T);
  const sites = reinforcementSites();
  if (!sites.length && !ENEMIES.some((e) => e.hunter)) {
    if (REINF.phase === 'wait') { REINF.phase = 'idle'; REINF.t = 0; }
    return;
  }
  const heroes = HEROES.filter((h) => h.active && !h.dead && !h.locked).map((h) => ({ x: h.pos.x, z: h.pos.y }));
  const clear = (/** @type {number} */ ax, /** @type {number} */ az, /** @type {number} */ bx, /** @type {number} */ bz) => WALK.clear(ax, az, bx, bz) && !(obstacles.length && wallBlocksView(obstacles, ax, az, 0, bx, bz, 0));
  const hasBarracks = PROPS.some((p) => p.d.k === 'caserne');
  const r = reinfStep(REINF, dt, { calmT, alive: ENEMIES.filter((e) => e.hunter).length, spawns: sites, heroes, clear, ...(hasBarracks ? { delay: CASERNE_DELAY } : {}) });
  if (r.spawn) spawnReinforcements(r.spawn, r.n);
  if (r.retreat) retreatReinforcements();
}
/**
 * Affiche l'aide de départ avec les touches actuelles.
 */
function showHint() { hintShown = !!opts.hint; $('#hint').classList.toggle('off', !opts.hint); ui.refreshHint(); clearTimeout(hintTimer); hintTimer = setTimeout(hideHint, 16000); }

/* ------------------------------------------------------------ compétences des héros (v2, lot 7) */
/**
 * Nuages d'encre en cours : centre, rayon, temps de fin et maillage.
 * @type {{x:number,z:number,r:number,until:number,t0:number,m:any}[]}
 */
const INK = [];
/**
 * Leurres du Mirage : position, altitude du point visé, temps de fin, maillage et gardes qui l'ont déjà examiné.
 * @type {{x:number,y:number,z:number,alt:number,until:number,t0:number,m:any,by:Set<any>}[]}
 */
const DECOYS = [];
/**
 * Anneaux d'effet (claquement du Fracas) : maillage, début, fin, rayon final.
 * @type {{m:any,t0:number,until:number,r:number}[]}
 */
const skillFx = [];
/** Visée en cours : index du héros qui attend le clic, ou null. */
let aim = null;
/**
 * Retire un maillage d'effet de la scène et libère sa géométrie et sa matière.
 * @param {{m:any}} f effet
 */
function dropFx(f) { scene.remove(f.m); noDepth = null; f.m.geometry.dispose(); f.m.material.dispose(); }
/**
 * Annule la visée en cours sans lancer la compétence ni démarrer la recharge.
 */
function cancelAim() { if (!aim) return; aim = null; document.body.classList.remove('aiming'); toast('Visée annulée', true); }
/**
 * Remet les compétences à zéro pour une nouvelle partie ou un chargement : recharges prêtes, aucun nuage, aucun leurre, plus d'élan ni de visée.
 */
function resetSkills() {
  aim = null; document.body.classList.remove('aiming');
  INK.splice(0).forEach(dropFx); DECOYS.splice(0).forEach(dropFx); skillFx.splice(0).forEach(dropFx);
  HEROES.forEach((h) => { h.cd = 0; h.dash = null; });
}
/**
 * Pose un anneau lumineux à plat sur le sol qui grandit puis s'efface (retour visuel du Fracas).
 * @param {number} x position au sol
 * @param {number} z position au sol
 * @param {number} r rayon final en mètres
 * @param {number} col couleur
 * @param {number} dur durée en secondes
 */
function addRing(x, z, r, col, dur) {
  const m = new THREE.Mesh(new THREE.RingGeometry(0.96, 1, 64).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.7, depthWrite: false, toneMapped: false }));
  m.position.set(x, H(x, z) + 0.3, z); m.scale.setScalar(0.5); m.renderOrder = 6; scene.add(m); noDepth = null; skillFx.push({ m, t0: T, until: T + dur, r });
}
/**
 * Lance la compétence d'un héros : vérifie qu'il le peut, puis demande la visée au clic ou la lance tout de suite (Encre). La touche E la lance pour le héros choisi, la puce du héros pour ce héros.
 * @param {number} i index du héros
 * @returns {boolean} vrai si la compétence est lancée ou si la visée commence
 */
function useSkill(i) {
  /** @type {any} */
  const h = HEROES[i], s = h && skillOf(h.id); if (!h || !s || game.state !== 'play' || cinemaDeny()) return false;
  const r = canCast(h, h.cd);
  if (!r.ok) { toast(s.name + ' : ' + r.msg, true); ui.log(h.name + ' : ' + s.name + ' impossible (' + r.msg.toLowerCase() + ')', 'info'); audio.play('denied'); return false; }
  if (aim && aim.i === i) { cancelAim(); return false; }
  if (s.aim === 'self') return castSkill(i, null);
  aim = { i }; document.body.classList.add('aiming'); select(i);
  toast(s.name + ' : cliquez ' + (s.aim === 'dir' ? 'la direction' : 'le point') + ' (Échap annule)', true); audio.play('select'); return true;
}
/**
 * Exécute la compétence d'un héros vers le point cliqué : élan de Murène, claquement du Crabe, nuage de Calamar, leurre de la Seiche. Lance la recharge.
 * @param {number} i index du héros
 * @param {{x:number,z:number}|null} to point cliqué (null pour l'Encre)
 * @param {boolean} [queued] vrai quand l'ordre sort d'une file : la compétence part pour de bon, même si le jeu vient de reprendre
 * @returns {boolean} faux si le clic ne donne pas de direction exploitable (la visée continue) ; en pause, vrai si l'ordre est mis en file
 */
function castSkill(i, to, queued = false) {
  /** @type {any} */
  const h = HEROES[i], s = h && skillOf(h.id); if (!h || !s) return false;
  const r = canCast(h, h.cd); if (!r.ok) { aim = null; document.body.classList.remove('aiming'); return false; }
  if (speedIdx === 0 && !queued) { aim = null; document.body.classList.remove('aiming'); return queueOrder(i, { k: 'skill', x: to ? to.x : null, z: to ? to.z : null }); }
  const from = { x: h.pos.x, z: h.pos.y };
  if (h.id === 'murene') {
    const p = to && aimPoint('dir', from, to, SKILL_RULES.dashDist); if (!p) { toast('Trop près : cliquez plus loin', true); return false; }
    cancelUse(h); h.target = null; h.queue = []; h.run = false; h.mk.visible = false;
    const dx = (p.x - from.x) / SKILL_RULES.dashDist, dz = (p.z - from.z) / SKILL_RULES.dashDist;
    h.dash = { dx, dz, left: SKILL_RULES.dashDist }; h.yaw = Math.atan2(dx, dz);
    // Éclair : sillage bref à l'altitude réelle du héros, purement visuel.
    const wake = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xb7c9bd, transparent: true, opacity: 0.45, depthWrite: false, toneMapped: false }));
    wake.position.set(from.x, H(from.x, from.z) + h.alt + 0.4, from.z); wake.scale.setScalar(0.5); wake.renderOrder = 6; scene.add(wake); noDepth = null;
    skillFx.push({ m: wake, t0: T, until: T + 0.35, r: 2.2 });
  } else if (h.id === 'crabe') {
    const p = to && aimPoint('dir', from, to, SKILL_RULES.noiseDist); if (!p) { toast('Trop près : cliquez plus loin', true); return false; }
    const n = emitNoise({ x: p.x, z: p.z, radius: SKILL_RULES.noiseR, source: 'fracas' });
    addRing(p.x, p.z, SKILL_RULES.noiseR, 0xd9b27c, 1.2); ui.log('Fracas : ' + (n > 0 ? n + (n > 1 ? ' gardes vont voir' : ' garde va voir') : 'personne n\'entend'), 'info');
  } else if (h.id === 'calamar') {
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 22, 16), new THREE.MeshBasicMaterial({ color: 0x20232b, transparent: true, opacity: 0.48, depthWrite: false, toneMapped: false }));
    m.position.set(from.x, H(from.x, from.z) + h.alt + 1.6, from.z); m.scale.setScalar(0.5); m.renderOrder = 5; scene.add(m);
    noDepth = null;
    INK.push({ x: from.x, z: from.z, r: SKILL_RULES.inkR, until: T + SKILL_RULES.inkT, t0: T, m });
    ui.log('Encre : les gardes dans le nuage ne voient plus personne pendant ' + SKILL_RULES.inkT + ' s', 'info');
  } else if (h.id === 'seiche') {
    const p = to && aimPoint('point', from, to, SKILL_RULES.decoyMax); if (!p) return false;
    const [qx, qz] = WALK.clampTo(p.x, p.z, WPAD), y = H(qx, qz) + h.hover + h.alt;
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), new THREE.MeshBasicMaterial({ color: new THREE.Color(h.css), transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false }));
    m.scale.set(1.2, 0.7, 0.9); m.position.set(qx, y + 0.5, qz); m.renderOrder = 5; scene.add(m);
    noDepth = null;
    DECOYS.push({ x: qx, y, z: qz, alt: h.alt, until: T + SKILL_RULES.decoyT, t0: T, m, by: new Set() });
    ui.log('Mirage : un leurre apparaît pour ' + SKILL_RULES.decoyT + ' s', 'info');
  }
  h.cd = s.cd; emitEvent('pouvoir_' + s.id); registerTrialPower(h.id, s.id);
  aim = null; document.body.classList.remove('aiming'); audio.play(s.id); return true;
}
/**
 * Marche de l'élan de Murène : avance de `dashAdvance` mètres en sondant tous les 0,25 m, et s'arrête devant la falaise, un mur de sa hauteur, un objet qui bloque ou une zone dangereuse. Silencieux : aucun bruit n'est émis.
 * @param {any} h héros en élan
 * @param {number} dt temps de jeu écoulé
 */
function stepDash(h, dt) {
  const d = h.dash, adv = dashAdvance(d.left, dt), n = Math.max(1, Math.ceil(adv / SKILL_RULES.step)), sx = d.dx * adv / n, sz = d.dz * adv / n;
  const blk = obstacles.filter((o) => blocksAt(o, h.alt / LV_H));
  h.yaw = Math.atan2(d.dx, d.dz);
  for (let k = 0; k < n; k++) {
    const nx = h.pos.x + sx, nz = h.pos.y + sz;
    if (!WALK.walk(nx, nz, WPAD) || (hazards.length && inHazard(hazards, nx, nz)) || blk.some((o) => pushOut(o, nx, nz, HERO_PAD + SKILL_RULES.stopPad))) { h.dash = null; return; }
    h.pos.x = nx; h.pos.y = nz; d.left -= Math.hypot(sx, sz);
  }
  if (d.left <= 1e-6) h.dash = null;
}
/**
 * Fait vivre les effets des compétences : nuages et leurres s'animent puis disparaissent, les gardes qui examinaient un leurre reprennent leur ronde, les anneaux s'effacent.
 * @param {number} dt temps de jeu écoulé
 */
function stepSkills(dt) {
  void dt;
  pruneTimed(INK, T).forEach(dropFx);
  pruneTimed(DECOYS, T).forEach((q) => { dropFx(q); ENEMIES.forEach((e) => { if (e.inv && e.inv.src === 'mirage' && Math.hypot(e.inv.x - q.x, e.inv.z - q.z) < 0.01) e.inv = null; }); });
  pruneTimed(skillFx, T).forEach(dropFx);
  INK.forEach((c) => { const a = T - c.t0, k = Math.min(1, a / 0.5), left = c.until - T; c.m.scale.setScalar(c.r * (0.5 + 0.5 * k) * (1 + Math.sin(RT * 2) * 0.02)); c.m.material.opacity = 0.48 * Math.min(1, left / 1.2); });
  DECOYS.forEach((q) => { const left = q.until - T; q.m.position.y = q.y + 0.5 + Math.sin(RT * 2.4) * 0.12; q.m.rotation.y = Math.sin(RT * 1.5) * 0.18; q.m.material.opacity = (0.46 + Math.sin(RT * 3.2) * 0.06) * Math.min(1, left / 0.8); });
  skillFx.forEach((f) => { const k = (T - f.t0) / (f.until - f.t0); f.m.scale.setScalar(0.5 + (f.r - 0.5) * (1 - Math.pow(1 - clamp(k * 1.4, 0, 1), 2))); f.m.material.opacity = 0.58 * (1 - clamp(k, 0, 1)); });
}
/**
 * Met à jour la pastille de compétence d'une puce : texte de recharge, anneau qui se remplit, classes prête, en recharge ou grisée.
 * @param {any} h héros
 * @param {import('./skills.js').Skill} sk sa compétence
 */
function updateSkillChip(h, sk) {
  if (!h.sk) return;
  const ok = canCast(h, h.cd), pr = Math.round(cdFrac(h.cd, sk) * 100), txt = h.cd > 0 ? Math.ceil(h.cd) + ' s' : '', aimed = !!aim && HEROES[aim.i] === h;
  const cls = (ok.ok ? 'rdy' : h.cd > 0 && h.state === 'free' && !h.locked && !h.dead ? 'cd' : 'off') + (aimed ? ' aim' : '');
  if (txt !== h.skTxt) { h.skTxt = txt; h.skNum.textContent = txt; }
  if (cls !== h.skCls) { h.skCls = cls; h.sk.className = 'sk ' + cls; h.sk.title = sk.name + ' (' + h.skKey.textContent + ') : ' + sk.hint + (ok.ok ? '' : ' [' + ok.msg + ']'); }
  if (pr !== h.skP) { h.skP = pr; h.sk.style.setProperty('--p', (pr / 100).toFixed(2)); }
}

/* ------------------------------------------------------------ état du jeu, mission, difficulté */
const isLive = () => game.state === 'play' && !bench.on;
/**
 * Change l'état du jeu (menu, play, paused, end, edit, atelier), le décalage de vue et l'écran affiché.
 * @param {string} st nouvel état
 * @param {string|null} screen écran d'interface à afficher
 */
function setState(st, screen) {
  const prev = game.state; game.state = st; applyEditView(); game.screen = screen ?? null; panRelease();
  document.body.dataset.state = st; PROPS.forEach(syncProp); editor.active(st === 'edit'); audio.setMusic(st !== 'edit' && st !== 'atelier');
  if (st === 'menu' && prev !== 'menu') enterMenuCam();
  applyViewOffset(); cam.updateProjectionMatrix();
  if (st !== 'play') { ptrs.clear(); tapStart = null; game.tp = false; dbg.disarm(); }
  updatePauseTag(); refreshOrderMarkers();
  ui.show(game.screen);
}
/**
 * Place la caméra pour le décor du menu.
 */
function enterMenuCam() { camS.tx = SPAWN.x + 6; camS.tz = SPAWN.z - 6; camS.dist = 38; camS.pitch = 0.5; camGoto = null; }
/**
 * Change la palette des cônes de vision (DET16) : tous les cônes de gardes reprennent leur couleur d'état dans la nouvelle palette.
 * @param {string} key clé de CONE_PALETTES
 */
function setPalette(key) {
  if (!Object.hasOwn(CONE_PALETTES, key)) return;
  opts.palette = key; store.set('opts', opts); ENEMIES.forEach((e) => { e.fs = undefined; });
}
/**
 * Change le réglage « Cônes de vision » : tous les cônes des gardes et des PNJ prennent la nouvelle portée et la nouvelle ouverture (DET15).
 * @param {string} key clé de CONE_SCALE
 */
function setCones(key) {
  if (!Object.hasOwn(CONE_SCALE, key)) return;
  opts.cones = key; store.set('opts', opts);
  ENEMIES.forEach((e) => { if (e.kind !== 'meduse') setGuardVision(e); });
  NPCS.forEach((n) => { const sh = coneShape(n.view0, 1, opts.cones); n.fan.range = sh.range; n.fan.fov = sh.fov; });
}
/**
 * Règle la portée de vision d'un garde : multiplicateur de difficulté (`game.vision`) fois celui des effets en cours (`e.vm`, treuil et lampe). Recalcule le cône ou la sphère.
 * @param {any} e garde (pas une méduse sonar)
 */
function setGuardVision(e) {
  const v = game.vision * (e.vm ?? 1);
  if (e.fan) { const sh = coneShape(e.d, v, opts.cones); e.fan.range = sh.range; e.fan.fov = sh.fov; if (e.fan2) { e.fan2.range = sh.range; e.fan2.fov = sh.fov; } }
  if (e.zone) { const s = guardSphere(e.base, e.lv, e.sky, v); e.zone.setRad(s.rad, s.reach); }
}
/**
 * Applique une difficulté : multiplie la portée de vision des gardes et recalcule leurs sphères.
 * @param {string} name 'facile', 'normal' ou 'difficile' (clé de DIFFICULTY)
 */
function applyDifficulty(name) {
  const v = (DIFFICULTY[name] || DIFFICULTY.normal).vision; game.vision = v;
  ENEMIES.forEach((e) => { if (e.kind !== 'meduse') setGuardVision(e); });
}
/**
 * Change la difficulté en cours de partie (panneau Debug) : portées des gardes recalculées, choix mémorisé pour les prochaines parties.
 * @param {string} name 'facile', 'normal' ou 'difficile'
 */
function setDifficulty(name) { if (!DIFFICULTY[name]) return; game.diff = game.sel.diff = name; store.set('sel', game.sel); applyDifficulty(name); }
/**
 * Remet la mission à zéro : héros au départ, minuteurs, compteurs, alertes, caméra.
 * @param {boolean} [keepCam] vrai pour ne pas toucher à la caméra
 */
function resetMission(keepCam) {
  stepsDone.length = 0; sysLines.length = 0;
  lastDialogScene = null; refreshReplayButton();
  HEROES.forEach((h) => { h.pos.set(h.x, h.z); h.target = null; h.queue = []; h.run = false; h.lvl = 0; h.alt = 0; h.lvT = 0; h.autoDown = false; h.seenT = 0; h.yaw = 0.9; h.mv = 0; h.rs = 0; h.camo = false; h.camoT = 0; h.camoSent = false; h.mk.visible = false; h.dead = false; h.state = 'free'; h.rescueT = 0; h.alSeen = 0; h.atk = null; h.useP = null; h.act = null; h.net = false; });
  HEROES.forEach((h, i) => { const k = heroLock(LV, i); h.locked = !!(k && h.active); h.lockLv = h.locked ? k.lv : 0; if (h.locked) { h.lvl = h.lockLv; h.alt = h.lockLv * LV_H; } });
  resetProps();
  ATTACKS.length = 0; clearAmbushes(); NPCS.forEach((n) => { n.eaten = false; n.amb = null; }); ENEMIES.forEach((e) => { e.atk = null; e.dy = 0; }); game.defT = 0;
  removeSpawned();
  ENEMIES.forEach((e) => {
    e.alert = 0; e.gauge = 0; e.inv = null; e.last = null; e.fs = undefined; if (e.kind === 'meduse') return;
    const p = e.patrol; p.i = 0; p.wait = 0; p.t = 0; e.x = p.pts[0][0]; e.z = p.pts[0][1]; e.heading = e.h0; e.yaw = e.h0; e.scan = 0; e.mv = 0;
  });
  game.time = 0; game.alerts = 0; game.captures = 0; game.maxLvl = 0; game.ended = false; game.god = false; game.tp = false;
  const f = HEROES.findIndex((h) => isFree(h)); select(f < 0 ? 0 : f);
  if (!keepCam) { camS.tx = SPAWN.x + 4; camS.tz = SPAWN.z - 4; camS.yaw = camS.yawT = Math.PI / 4; camS.pitch = 0.95; camS.dist = coarse ? 50 : 42; camGoto = null; }
  ui.clearLog(); ui.refreshHeroBar();
  firedEv.clear(); trialStates.clear(); stepsDone.length = 0; sysLines.length = 0; refreshSteps(); dialog.clear(); resetReinforce(); resetSkills(); resetCinema(); resetOrders();
}
/**
 * Lance une partie sur le niveau choisi et passe à l'état play.
 * @returns {boolean}
 */
function startMission() {
  if (!game.fromEditor) ensureLevel();
  const rep = validateLevel(LV);
  if (!rep.ok) { ui.notice('Ce niveau a ' + rep.errors + ' erreur' + (rep.errors > 1 ? 's' : '') + ' : ' + rep.issues.find((i) => i.sev === 'error').msg + (game.fromEditor ? '' : ' Ouvrez-le dans l\'éditeur pour le corriger.')); audio.play('denied'); return false; }
  const sel = game.sel; game.diff = sel.diff; applyDifficulty(sel.diff);
  const team = teamOf(LV); HEROES.forEach((h, i) => { h.active = !!team[i]; });
  if (!HEROES.some((h) => h.active)) HEROES[0].active = true;
  resetMission(); setSpeed(1); setState('play', null); showHint(); audio.unlock(); emitEvent('debut'); return true;
}
/**
 * Met la partie en pause et affiche le menu de pause.
 */
function pause() { if (game.state === 'play') setState('paused', 'pause'); }
/**
 * Reprend la partie depuis la pause.
 */
function resume() { if (game.state === 'paused') setState('play', null); }
/**
 * Reprend la partie après la fin de mission.
 */
function continuePlay() { setState('play', null); }
/**
 * Revient au menu titre, en réinitialisant la mission.
 */
function toMenu() { game.fromEditor = false; if (loadedKey === 'save') loadedKey = null; HEROES.forEach((h) => { h.active = true; }); ensureLevel(); resetMission(); applyDifficulty('normal'); setSpeed(1); setState('menu', 'menu'); }
/* ---------- sauvegardes de partie */
/** Identifiant de l'emplacement dont la vignette attend la prochaine image, ou null. */
let thumbFor = null;
/**
 * Désigne le niveau en cours pour une sauvegarde : carte fournie, carte générée (la graine suffit) ou niveau complet embarqué.
 * @returns {any} désignation au format de saves.js
 */
function levelRef() {
  const name = typeof LV.name === 'string' ? LV.name : '';
  if (!game.fromEditor && Object.prototype.hasOwnProperty.call(BUILTIN_LEVELS, loadedKey)) return { kind: 'builtin', key: loadedKey, name };
  if (!game.fromEditor && loadedKey && loadedKey.startsWith('gen:')) return { kind: 'gen', gen: JSON.parse(loadedKey.slice(4)), name };
  return { kind: 'custom', data: LV, name };
}
/**
 * Instantané de la partie en cours, ou la raison pour laquelle on ne peut pas sauvegarder maintenant.
 * @returns {{snap?: any, error?: string}}
 */
function takeSnapshot() {
  if (bench.on || (game.state !== 'play' && game.state !== 'paused')) return { error: 'Aucune partie en cours à sauvegarder' };
  if (game.ended) return { error: 'La mission est terminée' };
  if (cinemaOn() || (endAfter && cinemaBusy(CIN))) return { error: 'Sauvegarde impossible pendant une scène' };
  if (ATTACKS.length || eat || ENEMIES.some((e) => e.atk)) return { error: 'Sauvegarde impossible pendant une attaque' };
  if (!HEROES.some((h) => isFree(h))) return { error: 'Plus aucun héros libre' };
  const snap = {
    v: SAVE_VERSION, t: Date.now(), thumb: '', level: levelRef(), diff: game.diff, speed: speedIdx, time: game.time, alerts: game.alerts, cap: game.captures, maxLvl: game.maxLvl, sel: selected,
    heroes: HEROES.map((h) => ({ a: h.active, d: h.dead, lk: !!h.locked, nt: !!h.net, w: h.state === 'wounded' ? 'wounded' : 'free', rt: h.rescueT || 0, x: h.pos.x, z: h.pos.y, yaw: h.yaw, alt: h.alt, lvl: h.lvl, lvT: h.lvT, ad: !!h.autoDown, run: h.run, seen: h.seenT, tg: h.target ? [h.target.x, h.target.y] : null, q: h.queue || [], gy: 0, gp: 0, gr: 0, cd: h.cd || 0, pa: h.act && PROPS.includes(h.act.p) ? [PROPS.indexOf(h.act.p), h.act.t] : null })),
    enemies: ENEMIES.filter((e) => !e.spawned && !e.demo).map((e) => ({ k: e.kind, x: e.x, z: e.z, h: e.heading || 0, yaw: e.yaw || 0, scan: e.scan || 0, al: e.alert || 0, ga: e.gauge || 0, pi: e.patrol ? e.patrol.i : 0, pw: e.patrol ? e.patrol.wait : 0, pt: e.patrol ? e.patrol.t : 0 })),
    npcs: NPCS.map((n) => ({ li: n.li, x: n.x, z: n.z, yaw: n.yaw, wp: n.i })),
    rf: { p: REINF.phase, t: REINF.t, f: REINF.from ? [REINF.from.x, REINF.from.z] : null, s: REINF.stopped, n: REINF.episodes },
    hn: ENEMIES.filter((e) => e.hunter && !e.demo).map((e) => ({ x: e.x, z: e.z, h: e.heading || 0, yaw: e.yaw || 0, al: e.alert || 0, ga: e.gauge || 0, rt: e.retreat ? [e.retreat.x, e.retreat.z] : null, iv: e.inv ? [e.inv.x, e.inv.z] : null })),
    vf: visionFx.filter((f) => f.until > T).map((f) => ({ g: f.grp, f: f.f, l: f.until - T })), dl: dialog.remaining.map((l) => ({ who: l.who, text: l.text })), ld: (lastDialogScene || []).map((l) => ({ who: l.who, text: l.text })),
    trig: trigState.slice(), ev: [...firedEv], pr: PROPS.map((p) => (p.st === 'open' ? 1 : 0)), alarm: alarmT, cam: { tx: camS.tx, tz: camS.tz, yawT: camS.yawT, pitch: camS.pitch, dist: camS.dist },
  };
  return { snap };
}
/**
 * Sauvegarde la partie dans un emplacement. La vignette est prise à l'image suivante, quand la scène est rendue.
 * @param {string} id emplacement : 'q' (rapide) ou '1' à '10'
 * @returns {{ok:boolean, error:string|null}}
 */
function saveGame(id) {
  const r = takeSnapshot(); if (!r.snap) { toast(r.error || 'Sauvegarde impossible', true); return { ok: false, error: r.error || null }; }
  const w = putSave(id, r.snap);
  if (!w.ok) { toast(w.error || 'Sauvegarde impossible', true); audio.play('denied'); return w; }
  thumbFor = id; toast(id === QUICK ? 'Sauvegarde rapide effectuée' : 'Partie sauvegardée, emplacement ' + id, true); audio.play('click');
  return w;
}
/**
 * Prend la vignette de la scène juste rendue et l'ajoute à la sauvegarde en attente.
 */
function attachThumb() {
  const id = thumbFor; thumbFor = null; if (!id) return;
  const s = getSave(id); if (!s) return;
  const c = document.createElement('canvas'); c.width = 160; c.height = 90; const x = c.getContext('2d'); if (!x) return;
  const k = Math.max(160 / canvas.width, 90 / canvas.height), w = canvas.width * k, h = canvas.height * k;
  x.drawImage(canvas, (160 - w) / 2, (90 - h) / 2, w, h);
  let u = ''; try { u = c.toDataURL('image/jpeg', 0.6); } catch (e) { u = ''; }
  if (u) { s.thumb = u; putSave(id, s); ui.refreshSaves(); }
}
/**
 * Charge une sauvegarde : reconstruit le niveau si besoin, puis remet héros, gardes, PNJ, déclencheurs et caméra comme à la sauvegarde.
 * @param {string} id emplacement
 * @returns {boolean} faux si l'emplacement est vide ou si l'état du jeu ne le permet pas
 */
function loadGame(id) {
  const s = getSave(id);
  if (!s) { toast('Emplacement vide', true); return false; }
  if (bench.on || !['menu', 'play', 'paused', 'end'].includes(game.state)) return false;
  const sel = game.sel, lv = s.level;
  if (lv.kind === 'custom') { loadLevel(normalizeLevel(lv.data)); loadedKey = 'save'; }
  else { if (lv.kind === 'builtin') sel.level = lv.key; else { sel.level = 'gen'; sel.gen = { ...lv.gen }; } ensureLevel(); }
  game.fromEditor = false; game.diff = sel.diff = s.diff; applyDifficulty(s.diff);
  HEROES.forEach((h, i) => { h.active = !!(s.heroes[i] && s.heroes[i].a); });
  resetMission(true);
  let skipped = 0;
  HEROES.forEach((h, i) => {
    const o = s.heroes[i]; if (!o || !h.active) return;
    h.pos.set(o.x, o.z); h.yaw = o.yaw; h.lvl = o.lvl; h.alt = rebaseSavedAltitude(o.alt, o.lvl); h.lvT = o.lvT; h.autoDown = o.ad; h.run = o.run; h.seenT = o.seen;
    h.target = o.tg ? new THREE.Vector2(o.tg[0], o.tg[1]) : null; h.queue = o.q.map((p) => [p[0], p[1]]); h.dead = o.d; h.state = o.w === 'wounded' ? 'wounded' : 'free'; h.rescueT = o.rt || 0;
    if (o.d || h.state === 'wounded') { h.target = null; h.queue = []; h.run = false; h.lvl = 0; h.lvT = 0; h.autoDown = true; }
    h.locked = !!o.lk && !!heroLock(LV, i); h.net = !!o.nt; if (h.locked) { h.lvl = h.lockLv; h.alt = h.lockLv * LV_H; }
  });
  PROPS.forEach((p, i) => { p.st = (s.pr || [])[i] === 1 ? 'open' : (s.pr && s.pr.length > i ? 'closed' : propStart(p.d)); p.anim = p.d.k === 'herse' && p.st === 'closed' ? 1 : 0; p.byAlert = p.d.k === 'herse' && !!p.d.alert && p.st === 'closed' && propStart(p.d) === 'open'; syncProp(p); });
  const live = ENEMIES.filter((e) => !e.spawned && !e.demo);
  s.enemies.forEach((o, i) => {
    const e = live[i]; if (!e || e.kind !== o.k) { skipped++; return; }
    e.x = o.x; e.z = o.z; e.heading = o.h; e.yaw = o.yaw; e.scan = o.scan; e.alert = o.al; e.gauge = o.ga ?? (o.al > 0 ? 1 : 0); e.inv = null;
    if (e.patrol) { e.patrol.i = Math.min(o.pi, e.patrol.pts.length - 1); e.patrol.wait = o.pw; e.patrol.t = o.pt; }
  });
  s.npcs.forEach((o) => {
    const n = NPCS.find((q) => q.li === o.li); if (!n) { skipped++; return; }
    n.x = o.x; n.z = o.z; n.yaw = o.yaw; n.i = Math.min(o.wp, n.pts.length - 1);
  });
  trigState = LV.triggers.map((_, i) => !!s.trig[i]); alarmT = s.alarm; firedEv.clear(); (s.ev || []).forEach((n) => firedEv.add(n)); stepsDone.length = 0; sysLines.length = 0; refreshSteps(); dialog.clear(); resetReinforce(); resetSkills(); resetCinema();
  // v2 : recharges, actions sur un objet, épisode de renforts, renforts en vie, effets de vision, répliques en attente
  HEROES.forEach((h, i) => { const o = s.heroes[i]; if (!o || !h.active) return; h.cd = o.cd || 0; const pr = o.pa ? PROPS[o.pa[0]] : null; if (pr && isFree(h)) { h.useP = pr; h.act = { p: pr, t: o.pa[1] }; } });
  if (s.rf) Object.assign(REINF, { phase: s.rf.p, t: s.rf.t, from: s.rf.f ? { x: s.rf.f[0], z: s.rf.f[1] } : null, stopped: !!s.rf.s || firedEv.has(COST_OFF_EVENT), episodes: s.rf.n });
  (s.hn || []).forEach((o) => { const e = spawnGuard('baudroie', 0, o.x, o.z, o.h); e.hunter = true; e.yaw = o.yaw; e.alert = o.al; e.gauge = o.ga; e.inv = o.iv ? { x: o.iv[0], z: o.iv[1], phase: 'go', t: 0, stay: ALERT_COST.search } : null; e.retreat = o.rt ? { x: o.rt[0], z: o.rt[1], t: 0 } : null; });
  (s.vf || []).forEach((o) => addVision(o.g, o.f, o.l, true));
  if (s.dl && s.dl.length) dialog.push(s.dl);
  lastDialogScene = s.ld && s.ld.length ? s.ld.map((l) => ({ who: l.who, text: l.text })) : null;
  refreshReplayButton();
  game.time = s.time; game.alerts = s.alerts; game.captures = s.cap || 0; game.maxLvl = s.maxLvl; game.ended = false;
  camS.tx = s.cam.tx; camS.tz = s.cam.tz; camS.yaw = camS.yawT = s.cam.yawT; camS.pitch = s.cam.pitch; camS.dist = s.cam.dist; camGoto = null;
  const k = HEROES[s.sel] && isFree(HEROES[s.sel]) ? s.sel : HEROES.findIndex((h) => isFree(h)); select(k < 0 ? 0 : k);
  ui.refreshHeroBar(); setSpeed(s.speed); setState('play', null); hideHint(); audio.unlock();
  toast(id === QUICK ? 'Sauvegarde rapide chargée' : 'Partie chargée, emplacement ' + id, true);
  if (skipped) ui.log(skipped + ' personnage' + (skipped > 1 ? 's ont' : ' a') + ' changé depuis la sauvegarde et repart de son point de départ', 'info');
  return true;
}
/**
 * Termine la mission quand un héros atteint l'épave : son, écran de fin avec les statistiques.
 * @param {any} h héros arrivé
 */
function endMission(h) {
  if (cinemaBusy(CIN)) { endAfter = h; return; }
  game.ended = true; audio.play('win');
  ui.renderEnd({ won: true, time: game.time, alerts: game.alerts, captures: game.captures, heroes: HEROES.filter((x) => x.active && !x.dead).length, maxLvl: game.maxLvl, diff: game.diff, by: h.name });
  setState('end', 'end');
}
/**
 * Enregistre une détection : compteur d'alertes, journal, son.
 * @param {string} msg texte du journal
 * @param {any} [e] garde à l'origine de l'alerte, pour jouer son cri à sa position
 */
function detected(msg, e = null, at = null) {
  game.alerts++; ui.log(msg, 'alert'); audio.play('alert');
  alertHerse(e ? e.x : at ? at.x : null, e ? e.z : at ? at.z : null);
  if (e && !e.hunter && !e.demo && alertCostNow(LV, firedEv)) reinfAlert(REINF, true, reinforcementSites().length, { x: e.x, z: e.z });
  if (e) sfxAt(e.kind === 'meduse' ? 'sonar' : 'notice-' + e.kind, e.x, e.z);
}
/**
 * Joue un son du monde à une position : placé à gauche ou à droite de la caméra, plus faible au loin, étouffé si de la roche coupe la ligne droite.
 * @param {string} name nom du son
 * @param {number} x position au sol
 * @param {number} z position au sol
 */
function sfxAt(name, x, z) { audio.emit(name, x, z, { occ: caveOn(LV) && !WALK.clear(camS.tx, camS.tz, x, z, 0) }); }
/**
 * Résumé du niveau courant pour l'écran de sélection : nombre de gardes, zones, objets, erreurs et avertissements de validation.
 * @returns {any}
 */
function levelInfo() {
  const l = ENEMIES.filter((e) => !e.spawned), v = validateLevel(LV);
  return { name: LV.name, half: LV.half, guards: l.length, cones: l.filter((e) => e.fan).length, spheres: l.filter((e) => e.zone).length, sonars: l.filter((e) => e.kind === 'meduse').length, objects: LV.objects.length, errors: v.errors, warns: v.warns, issues: v.issues, distance: v.stats.distance, gen: LV.gen || null };
}
/**
 * Positions utiles du niveau courant pour l'aperçu de l'écran de sélection : départ, objectif, gardes.
 * @returns {any}
 */
function levelGeom() { return { mw: MW, start: { x: SPAWN.x, z: SPAWN.z }, goal: { x: wreckPos.x, z: wreckPos.z }, enemies: ENEMIES.map((e) => ({ x: e.x, z: e.z, kind: e.kind })) }; }
/**
 * Passe en plein écran ou en sort, avec un message si le navigateur refuse.
 */
function toggleFullscreen() {
  try {
    const d = document;
    if (d.fullscreenElement) { d.exitFullscreen(); return; }
    const r = d.documentElement.requestFullscreen ? d.documentElement.requestFullscreen() : null;
    if (r && r.catch) r.catch(() => ui.menuNote('Plein écran refusé par le navigateur.'));
    else if (!r) ui.menuNote('Plein écran indisponible ici.');
  } catch (e) { ui.menuNote('Plein écran indisponible ici.'); }
}
/* vérification d'un garde sur un héros : même règle pour le jeu et pour les tests (rules.js) */
/**
 * Dit si un garde voit un héros, avec la même règle que les tests (rules.js) : cône aux niveaux 0 et 1, sphère aux niveaux 2 à 4.
 * Renvoie faux si le héros est inactif ou si le mode dieu est actif.
 * @param {any} e garde (position, cap, niveau, éventail ou zone)
 * @param {any} h héros
 * @param {number} wy altitude du garde dans le monde, en mètres
 * @returns {boolean}
 */
function seesHero(e, h, wy) { return sight(e, h, wy) !== null; }
/**
 * Mesure la vue d'un garde sur un héros : null s'il ne le voit pas, sinon la fraction de portée (0 contre le garde, 1 à la limite du cône ou de la sphère),
 * qui fixe le temps de remplissage de la jauge (rules.js). La Seiche camouflée n'est cachée qu'au delà de DET.camoRadius.
 * @param {any} e garde
 * @param {any} h héros
 * @param {number} wy altitude du garde dans le monde, en mètres
 * @returns {number|null}
 */
function sight(e, h, wy) {
  if (!isFree(h) || game.god) return null;
  return sightAt(e, h.pos.x, h.g.position.y, h.pos.y, h.alt, h.camo, wy);
}
/**
 * Cœur de `sight` pour n'importe quel point : un héros, ou le leurre du Mirage.
 * @param {any} e garde
 * @param {number} hx position au sol
 * @param {number} hy altitude réelle du point dans le monde
 * @param {number} hz position au sol
 * @param {number} alt altitude du point au dessus du sol, en mètres
 * @param {boolean} camo vrai si le point est camouflé
 * @param {number} wy altitude du garde dans le monde, en mètres
 * @returns {number|null} fraction de la portée si le garde voit le point, sinon null
 */
function sightAt(e, hx, hy, hz, alt, camo, wy) {
  const hero = { camo: camoHides(camo, Math.hypot(e.x - hx, wy - hy, e.z - hz)), alt, x: hx, y: hy, z: hz };
  let seen, frac;
  if (e.lv <= 1) {
    const ax = e.x + Math.sin(e.yaw) * e.d.ahead, az = e.z + Math.cos(e.yaw) * e.d.ahead;
    seen = enemySees({ lv: e.lv, ax, az, yaw: e.yaw, range: e.fan.range, fov: e.fan.fov }, hero); frac = Math.hypot(hx - ax, hz - az) / e.fan.range;
  } else { seen = enemySees({ lv: e.lv, cx: e.x, cy: wy, cz: e.z, rad: e.zone.rad }, hero); frac = Math.hypot(hx - e.x, hy - wy, hz - e.z) / e.zone.rad; }
  return seen && WALK.clear(e.x, e.z, hx, hz) && !(obstacles.length && wallBlocksView(obstacles, e.x, e.z, e.lv, hx, hz, alt / LV_H)) ? clamp(frac, 0, 1) : null;
}
/**
 * Émet un bruit : tout garde non alerté dans le rayon d'écoute, sans roche entre lui et la source (même test que le son), va au point et y reste NOISE.stay secondes.
 * Les objets mur ne bloquent pas le bruit en v2 (WALK.clear tel quel).
 * @param {{x:number,z:number,radius:number,source:string}} n bruit
 * @returns {number} nombre de gardes qui enquêtent
 */
function emitNoise(n) {
  let c = 0;
  ENEMIES.forEach((e) => {
    if (e.kind === 'meduse' || e.harmless || e.sky || e.demo || e.atk || e.alert > 0 || !hearsNoise(n, e.x, e.z) || !WALK.clear(e.x, e.z, n.x, n.z)) return;
    if (n.source === 'guard_call') e.callMuted = CALL.cool;
    e.inv = { x: n.x, z: n.z, phase: e.patrol.still ? 'look' : 'go', t: 0 }; c++;
  });
  return c;
}
/**
 * Fait avancer l'enquête d'un garde sur un bruit : il va au point, regarde autour de lui, puis rejoint le point de passage le plus proche et reprend sa ronde.
 * @param {any} e garde qui enquête (e.inv défini)
 * @param {number} dt durée du pas en secondes
 */
function stepInvestigation(e, dt) {
  const inv = e.inv, r = investigateStep(inv, e.x, e.z, dt);
  if (r.phase === 'done') { e.inv = null; e.patrol.i = nearestPoint(e.patrol.pts, e.x, e.z); e.patrol.wait = 0; e.mv = 0; return; }
  inv.phase = r.phase; inv.t = r.t;
  const dx = inv.x - e.x, dz = inv.z - e.z, d = Math.hypot(dx, dz);
  if (r.phase === 'go' && d > 0.01) { e.heading = Math.atan2(dx, dz); const st = Math.min(d, e.patrol.speed * dt); e.x += dx / d * st; e.z += dz / d * st; e.mv = 1; e.scan = lerp(e.scan, 0, 0.1); }
  else { e.mv = 0; if (d > 0.5) e.heading = Math.atan2(dx, dz); e.scan = Math.sin(r.t * 1.8) * 0.8; }
}
/**
 * Déplace un garde vers un point en suivant le chemin le plus court qui évite la roche et les obstacles à son altitude.
 * La vitesse reste celle de sa ronde, multipliée par le réglage de poursuite.
 * @param {any} e garde mobile
 * @param {{x:number,z:number}} target destination
 * @param {number} dt pas de simulation
 * @returns {boolean} vrai lorsque le garde a atteint le dernier point
 */
function moveGuardAlongRoute(e, target, dt) {
  const changed = !e.chaseRouteTarget || Math.hypot(target.x - e.chaseRouteTarget.x, target.z - e.chaseRouteTarget.z) > 1;
  if (!e.chaseRoute || changed) {
    const blocked = (x, z) => obstacles.some((o) => blocksAt(o, e.lv) && obsDist(o, x, z) < o.r + 0.35);
    e.chaseRoute = WALK.route(e.x, e.z, target.x, target.z, 0.8, blocked);
    e.chaseRouteAt = 0;
    e.chaseRouteTarget = { x: target.x, z: target.z };
  }
  while (e.chaseRouteAt < e.chaseRoute.length) {
    const p = e.chaseRoute[e.chaseRouteAt];
    if (Math.hypot(p[0] - e.x, p[1] - e.z) > 0.35) break;
    e.chaseRouteAt++;
  }
  if (e.chaseRouteAt >= e.chaseRoute.length) { e.mv = 0; return true; }
  const p = e.chaseRoute[e.chaseRouteAt], dx = p[0] - e.x, dz = p[1] - e.z, d = Math.hypot(dx, dz);
  if (d < 0.01) { e.mv = 0; return false; }
  e.heading = Math.atan2(dx, dz);
  const st = Math.min(d, e.patrol.speed * CHASE.speedK * dt);
  e.x += dx / d * st; e.z += dz / d * st; e.mv = 1; e.scan = lerp(e.scan, 0, 0.1);
  return false;
}

/**
 * Fait avancer la poursuite d'un garde : dernière position vue, recherche, retour au point de ronde.
 * Les gardes immobiles et les créatures aériennes sont exclus lors de la création de l'état.
 * @param {any} e garde en poursuite
 * @param {number} dt pas de simulation
 */
function stepGuardChase(e, dt) {
  const r = chaseStep(e.chase, { x: e.x, z: e.z }, e.patrol.pts, dt);
  e.chase = r.state;
  if (r.done) {
    e.chase = null; e.chaseRoute = null; e.chaseRouteTarget = null;
    e.patrol.i = nearestPoint(e.patrol.pts, e.x, e.z); e.patrol.wait = 0; e.mv = 0; e.scan = 0;
    return;
  }
  if (r.target) moveGuardAlongRoute(e, r.target, dt);
  else { e.mv = 0; e.scan = Math.sin(T * 1.8) * 0.8; }
}

/**
 * Libère les ressources visuelles d'un tir en cours.
 * @param {any} e garde tireur
 */
function clearGuardShot(e) {
  const shot = e.shot; if (!shot) return;
  if (shot.trace) { scene.remove(shot.trace); shot.trace.geometry.dispose(); shot.trace.material.dispose(); }
  if (shot.mesh) { scene.remove(shot.mesh); shot.mesh.geometry.dispose(); shot.mesh.material.dispose(); }
  e.shot = null;
}

/**
 * Prend un héros dans un filet : ses ordres sont annulés, il reste immobile et un maillage le signale.
 * @param {any} h héros touché
 * @param {any} e garde tireur
 */
function netHero(h, e) {
  if (!isFree(h)) return false;
  h.state = 'netted'; h.nettedByShot = true; h.netLeft = NET_T; h.target = null; h.queue = []; h.run = false; h.rescueT = 0;
  h.mk.visible = false;
  if (!h.netMesh) {
    h.netMesh = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1, 1),
      new THREE.MeshBasicMaterial({ color: 0xb9f1f3, wireframe: true, transparent: true, opacity: 0.78, depthWrite: false })
    );
    h.netMesh.scale.set(1.7, 1.25, 1.7); h.netMesh.position.y = 0.7; h.g.add(h.netMesh);
  }
  h.netMesh.visible = true;
  ui.log(h.name + ' est pris dans un filet lancé par ' + e.d.label, 'alert'); audio.play('alert');
  return true;
}

/**
 * Démarre la mise en joue si un garde hostile en alerte voit une cible dans sa portée de tir.
 * @param {any} e garde
 * @param {any} h héros vu
 * @param {number} wy altitude du garde
 */
function tryStartGuardShot(e, h, wy) {
  if (e.shot || e.shotCooldown > 0 || !canShoot(e.kind, { harmless: e.harmless, sky: e.sky, hostile: !e.harmless })) return;
  if (alarmT > 0 || game.attack === 'off' || game.state !== 'play' || game.freeze) return;
  const dist = Math.hypot(h.pos.x - e.x, h.g.position.y - wy, h.pos.y - e.z);
  const blind = INK.length > 0 && inkOn(INK, T, e.x, e.z);
  if (!canStartShot({ alerted: e.alert > 0, visible: true, mode: game.attack, cooldown: e.shotCooldown, dist, ink: blind })) return;
  const trace = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0x9befff, transparent: true, opacity: 0.9 }));
  trace.renderOrder = 8; scene.add(trace);
  e.shot = { phase: 'aim', hero: h, t: 0, duration: aimDuration(game.diff), trace, mesh: null, projectile: null };
  e.shotCooldown = SHOT.cool;
  if (canIssueCall(e.callCooldown, e.callMuted)) {
    emitNoise({ x: e.x, z: e.z, radius: CALL.radius, source: 'guard_call' });
    e.callCooldown = CALL.cool;
  }
}

/**
 * Fait avancer la visée ou le projectile d'un garde. Le projectile est bloqué par le relief et les murs à son altitude.
 * @param {any} e garde
 * @param {number} dt pas de simulation
 * @param {number} wy altitude du garde
 */
function stepGuardShot(e, dt, wy) {
  if (game.state !== 'play' || game.freeze) { if (e.shot) clearGuardShot(e); return; }
  e.shotCooldown = Math.max(0, (e.shotCooldown || 0) - dt);
  e.callCooldown = Math.max(0, (e.callCooldown || 0) - dt);
  e.callMuted = Math.max(0, (e.callMuted || 0) - dt);
  const shot = e.shot; if (!shot) return;
  if (shot.phase === 'aim') {
    const h = shot.hero, blind = INK.length > 0 && inkOn(INK, T, e.x, e.z);
    if (!isFree(h) || game.attack === 'off' || alarmT > 0 || blind || sightAt(e, h.pos.x, h.g.position.y, h.pos.y, h.alt, h.camo, wy) === null) { clearGuardShot(e); return; }
    const from = new THREE.Vector3(e.x, wy + 0.4, e.z);
    const to = new THREE.Vector3(h.g.position.x, h.g.position.y, h.g.position.z);
    shot.trace.geometry.setFromPoints([from, to]);
    shot.t += dt;
    if (shot.t < shot.duration) return;
    const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z, distance = Math.hypot(dx, dy, dz);
    if (distance < 0.01) { clearGuardShot(e); return; }
    shot.projectile = { x: from.x, y: from.y, z: from.z, vx: dx / distance * SHOT.speed, vy: dy / distance * SHOT.speed, vz: dz / distance * SHOT.speed, remaining: distance, speed: SHOT.speed };
    shot.mesh = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 6), new THREE.MeshBasicMaterial({ color: 0xe7fbff, transparent: true, opacity: 0.95 }));
    shot.mesh.position.copy(from); shot.mesh.renderOrder = 9; scene.add(shot.mesh);
    scene.remove(shot.trace); shot.trace.geometry.dispose(); shot.trace.material.dispose(); shot.trace = null; shot.phase = 'fly';
    audio.play('alert');
    return;
  }
  if (shot.phase !== 'fly' || !shot.projectile) return;
  const p = shot.projectile, step = projectileStep(p, dt), n = step.projectile;
  const la = (p.y - H(p.x, p.z)) / LV_H, lb = (n.y - H(n.x, n.z)) / LV_H;
  const blocked = !WALK.clear(p.x, p.z, n.x, n.z, 0.2) || wallBlocksView(obstacles, p.x, p.z, la, n.x, n.z, lb);
  if (blocked) { clearGuardShot(e); return; }
  const hit = HEROES.find((h) => isFree(h) && !h.camo && Math.hypot(h.pos.x - n.x, h.g.position.y - n.y, h.pos.y - n.z) <= SHOT.hit);
  if (hit) { netHero(hit, e); clearGuardShot(e); return; }
  shot.projectile = n; shot.mesh.position.set(n.x, n.y, n.z);
  if (step.done) clearGuardShot(e);
}

/** Libère les héros pris dans un filet après dix secondes, sauf s'ils sont secourus avant. */
function stepNettedHeroes(dt) {
  HEROES.forEach((h) => {
    if (h.state !== 'netted' || !h.nettedByShot) return;
    h.netLeft = Math.max(0, (h.netLeft || 0) - dt);
    if (h.netLeft <= 0) {
      h.state = 'free'; h.nettedByShot = false; h.netLeft = 0;
      if (h.netMesh) h.netMesh.visible = false;
      ui.log(h.name + ' se libère de son filet', 'info');
    }
  });
}

/**
 * Retire un garde de la scène et libère ses ressources (zone, anneau, étiquette, modèle).
 * @param {any} e garde à retirer
 */
function removeEnemy(e) {
  clearGuardShot(e);
  const i = ENEMIES.indexOf(e); if (i >= 0) ENEMIES.splice(i, 1);
  const bi = blobs.indexOf(e.shadow); if (bi >= 0) blobs.splice(bi, 1);
  [e.g, e.shadow, e.badge, e.gaugeS, e.drop, e.ring, e.pulse, e.fan && e.fan.m, e.fan2 && e.fan2.m, e.zone && e.zone.shell, e.zone && e.zone.wire, e.zone && e.zone.ring].forEach((o) => {
    if (!o) return; scene.remove(o);
    if (o !== e.g && o !== e.shadow) { if (o.geometry) o.geometry.dispose(); if (o.material) { if (o.material.map && o === e.badge) { /* texture partagée */ } o.material.dispose(); } }
  });
  dropCreature(e.c); noDepth = null;
}
/**
 * Crée un garde à la volée, sans passer par le niveau (outil de debug et scénarios de test).
 * @param {string} kind espèce
 * @param {number} level niveau d'altitude
 * @param {number} x position
 * @param {number} z position
 * @param {number} heading cap
 * @param {any} [o] options
 * @returns {any} le garde créé
 */
function spawnGuard(kind, level, x, z, heading, o = {}) { const e = addEnemy(kind, [[x, z]], heading, { level, spawned: true, amp: o.amp ?? 0.05 }); e.yaw = heading; noDepth = null; return e; }

/**
 * Attaque en cours (outil de debug) : un garde posé devant un héros le dévore pour la vue, sans effet sur la partie.
 * @type {null | { e: any, h: any, t: number, stage: THREE.Vector3, scale0: number }}
 */
/** @type {{e:any,h:any,t:number,stage:THREE.Vector3,scale0:number,sfx:boolean}|null} */
let eat = null;
/**
 * Lance une attaque de démonstration : pose un garde de l'espèce demandée face au héros sélectionné, qui se tourne vers lui, puis le garde le dévore.
 * Le garde posé ne détecte personne et disparaît à la fin ; le héros réapparaît à sa place. Aucun effet sur les alertes ni sur la mission.
 * @param {string} kind espèce du garde (baudroie, requin, homard, globe, baleine)
 * @param {number} level niveau d'altitude du garde (la baleine reste au niveau 4)
 * @returns {boolean} faux si aucun héros actif ou si une attaque est déjà en cours
 */
function startEat(kind, level) {
  const h = HEROES[selected];
  if (eat || !h || !h.active || !ENEMY_DEF[kind]) return false;
  const size = SPECIES[kind].size, dist = stageDistance(size), mo = mouthOffset(kind), off = mo.fwd;
  if (!mo.ok) { dbg.note('startEat : ' + kind + ' n\'a pas de gueule, démonstration refusée'); return false; }
  const hy = h.yaw, e = spawnGuard(kind, level, h.pos.x + Math.sin(hy) * (dist + off), h.pos.y + Math.cos(hy) * (dist + off), hy + Math.PI, { amp: 0 });
  e.demo = true; h.target = null;
  eat = { e, h, t: 0, stage: new THREE.Vector3(h.pos.x, h.g.position.y, h.pos.y), scale0: h.g.scale.x, sfx: false };
  return true;
}
/**
 * Remet en état sain l'attaque de démonstration fautive : héros rendu à sa taille, garde retiré.
 */
function healEat() {
  if (!eat) return;
  const { e, h } = eat; h.g.scale.setScalar(eat.scale0); h.g.visible = h.active; h.shadow.visible = h.active;
  try { removeEnemy(e); } catch (err) { /* le garde a déjà disparu */ } eat = null;
}
/**
 * Fait avancer l'attaque de démonstration : place le héros-proie d'après la gueule du garde, et la termine au bout de ATTACK_PERIOD.
 * @param {number} dt temps de jeu écoulé, en secondes
 */
function stepEat(dt) {
  if (!eat) return;
  const { e, h } = eat; eat.t += dt; h.target = null;
  const p = eat.t / ATTACK_PERIOD;
  if (!eat.sfx && p > 0.3) { eat.sfx = true; sfxAt('devour', eat.stage.x, eat.stage.z); }
  if (p >= 1 || !h.active || !ENEMIES.includes(e)) { h.g.scale.setScalar(eat.scale0); h.g.visible = h.active; h.shadow.visible = h.active; removeEnemy(e); eat = null; return; }
  e.g.updateMatrixWorld(true); e.c.mouth.getWorldPosition(tmpV);
  placePrey(h.g, eat.stage, tmpV, p, T, h.yaw, eat.scale0);
  h.shadow.visible = h.g.visible && p < 0.5; h.drop.visible = false;
}
/**
 * Retire tous les gardes créés à la volée par spawnGuard.
 * @returns {number} nombre de gardes retirés
 */
function removeSpawned() { const l = ENEMIES.filter((e) => e.spawned); l.forEach(removeEnemy); return l.length; }

/**
 * Règle une option du panneau de debug et l'enregistre avec les réglages : brouillard de vision, mode attaque, son coupé, reflets des vagues.
 * @param {string} k nom de l'option : fow, attack, muted ou caus
 * @param {boolean|number|string} v nouvelle valeur (booléen, nombre de 0 à 1 pour caus, ou off, capture, mort pour attack)
 */
function setDebugOpt(k, v) {
  if (k === 'fow') game.fow = opts.fow = !!v;
  else if (k === 'attack') game.attack = opts.attack = attackMode(v);
  else if (k === 'muted') { opts.muted = !!v; audio.setMuted(!!v); }
  else if (k === 'caus') { opts.caus = clamp(+v, 0, 1); uCaus.value = 0.65 * QUAL[qi].caus * opts.caus; }
  store.set('opts', opts);
}

/* ------------------------------------------------------------ brouillard de vision */
/** Vrai quand le brouillard de vision est actif à cette image. */
let fowOn = false;
/**
 * Positions au sol des héros qui voient (vivants, ou en train d'être attaqués), pour le brouillard de vision.
 * @type {{x:number,z:number}[]}
 */
let seers = [];
/**
 * Met à jour le brouillard de vision : écrit les positions des héros dans le tableau partagé uFow lu par les shaders, et retient qui voit pour masquer les gardes lointains. Actif en partie seulement (pas dans le menu, l'éditeur ni l'atelier).
 */
function stepFow() {
  fowOn = game.fow && (game.state === 'play' || game.state === 'paused');
  seers = fowOn ? HEROES.filter((h) => isFree(h) || (h.active && h.atk)).map((h) => ({ x: h.pos.x, z: h.pos.y })) : [];
  uFow.fill(0);
  if (fowOn) { seers.forEach((s, i) => { uFow[i * 4] = s.x; uFow[i * 4 + 1] = s.z; uFow[i * 4 + 2] = 1; }); uFow[16] = 1; uFow[17] = FOW_R; uFow[18] = FOW_DARK; }
}

/* ------------------------------------------------------------ garde des étapes de simulation (TEC15) */
/** Étapes de la boucle déjà consignées en erreur : une seule consignation par étape, pour ne pas inonder la console à chaque image. */
const FAULTS = new Set();
/** Fautes à déclencher à la prochaine étape concernée : réservé au panneau Debug et aux tests, jamais armé en partie. */
const INJECT = { attack: false, scene: false };
/**
 * Arme une faute pour la prochaine attaque ou la prochaine scène (panneau Debug, tests de robustesse).
 * @param {'attack'|'scene'} kind étape visée
 * @returns {boolean} faux si le nom est inconnu
 */
function injectFault(kind) { if (!(kind in INJECT)) return false; INJECT[kind] = true; return true; }
/**
 * Lève la faute armée pour cette étape, si elle l'est (une seule fois). L'erreur porte `injected` pour que la garde ne la relance pas vers la page.
 * @param {'attack'|'scene'} kind étape
 */
function fault(kind) { if (INJECT[kind]) { INJECT[kind] = false; throw Object.assign(new Error('faute injectée : ' + kind), { injected: true }); } }
/**
 * Exécute une étape de simulation sans qu'une exception ne saute le reste de l'image (rendu compris).
 * En cas d'erreur : consignée une seule fois par étape (console et panneau Debug), l'élément fautif est remis en état sain par `heal`,
 * et l'erreur est relancée hors de l'image (setTimeout) pour que les tests qui surveillent les erreurs de page la voient : seule une faute injectée est tolérée.
 * @param {string} name nom de l'étape
 * @param {() => void} fn étape à exécuter
 * @param {(err:any) => void} [heal] remise en état de l'élément fautif
 */
function guarded(name, fn, heal) {
  try { fn(); } catch (err) {
    const first = !FAULTS.has(name);
    if (first) { FAULTS.add(name); console.error('[étape ' + name + ']', err); try { dbg.note(name + ' : ' + (err && err.message ? err.message : err)); } catch (e) { /* le panneau n'existe pas encore */ } }
    try { if (heal) heal(err); } catch (e2) { console.error('[remise en état ' + name + ']', e2); }
    if (first && !(err && err.injected)) setTimeout(() => { throw err; });
  }
}

/* ------------------------------------------------------------ mode attaque */
/**
 * Attaques en cours : un garde qui a repéré un héros fonce sur lui (approche, en montant ou descendant à sa hauteur), le mord, puis le héros reste ventre en l'air.
 * @type {{e:any,h:any,t:number,ang:number,from:{x:number,z:number},to:{x:number,z:number},ty:number,stage:THREE.Vector3,scale0:number,sfx:boolean}[]}
 */
const ATTACKS = [];
/** Mesures de gueule déjà prises, par espèce et par taille réglée dans l'atelier : un modèle neuf n'est construit qu'une fois. */
const MOUTHS = new Map();
/**
 * Position de la gueule d'un garde par rapport à son centre au repos, mesurée sur un modèle neuf de l'espèce (repère de gueule dans le monde, taille de l'atelier comprise).
 * Une espèce sans repère `mouth` ne peut pas attaquer : `ok` est faux et `fwd`, `up` gardent un repli qui ne sert qu'à ne pas planter l'appelant.
 * @param {string} kind espèce du garde
 * @returns {{ok:boolean,fwd:number,up:number}} ok si l'espèce a une gueule, distance vers l'avant et hauteur au dessus du centre, en mètres
 */
function mouthOffset(kind) {
  const sz = (CHARS[kind] || {}).size || 1, key = kind + '@' + sz, hit = MOUTHS.get(key); if (hit) return hit;
  const probe = buildCreature(ENEMY_DEF[kind].make); let off = { ok: false, fwd: 1, up: 0 };
  if (probe.mouth) { probe.g.scale.multiplyScalar(sz); probe.g.updateMatrixWorld(true); probe.mouth.getWorldPosition(tmpV); off = { ok: true, fwd: tmpV.z, up: tmpV.y }; }
  dropCreature(probe); MOUTHS.set(key, off); return off;
}
/**
 * Lance l'attaque d'un garde sur un héros libre, si le mode attaque n'est pas désactivé (en mode capture l'appelant n'y vient que pour un garde en alerte à CAPTURE.reach mètres au plus, voir `canCapture`) : le garde s'approche en rejoignant la hauteur du héros (il descend ou monte, le héros ne bouge pas en hauteur), le héros se tourne vers lui, est mordu puis reste ventre en l'air.
 * Le héros est capturé dès le début de l'attaque (mort en mode mort) : on ne peut plus le commander et les autres gardes l'ignorent. À la fin de la boucle il est recraché blessé sur place (`endAttack`). Ni les sonars, ni la baleine (qui vole au dessus des falaises) n'attaquent.
 * @param {any} e garde qui attaque
 * @param {any} h héros repéré
 * @returns {boolean} faux si l'attaque n'a pas lieu
 */
function startAttack(e, h) {
  const trapped = h.state === 'netted' && h.nettedByShot && !h.dead;
  if (game.attack === 'off' || e.atk || e.demo || e.sky || e.kind === 'meduse' || (!isFree(h) && !trapped) || game.state !== 'play') return false;
  const mouth = mouthOffset(e.kind);
  if (!mouth.ok || !e.c.mouth) { dbg.note('startAttack : ' + e.kind + ' n\'a pas de gueule, attaque refusée'); return false; }
  const ang = Math.atan2(e.x - h.pos.x, e.z - h.pos.y), dist = stageDistance(SPECIES[e.kind].size) + mouth.fwd;
  const to = { x: h.pos.x + Math.sin(ang) * dist, z: h.pos.y + Math.cos(ang) * dist }, ty = biteHeight(h.g.position.y, mouth.up, guardY(false, H(to.x, to.z), 0, e.d.hover));
  const a = { e, h, t: -APPROACH_T, ang, from: { x: e.x, z: e.z }, to, ty, stage: new THREE.Vector3(h.pos.x, h.g.position.y, h.pos.y), scale0: h.g.scale.x, sfx: false };
  ATTACKS.push(a); e.atk = h.atk = a;
  const devouring = game.attack === 'devore' && alarmT <= 0;
  if (h.netMesh) h.netMesh.visible = false;
  h.nettedByShot = false; h.netLeft = 0;
  if (devouring) { h.state = 'devouring'; h.dead = false; }
  else if (game.attack === 'mort') { h.dead = true; }
  else { h.state = 'captured'; game.captures++; }
  h.target = null; h.queue = []; h.run = false; h.lvl = 0; h.lvT = 0; h.autoDown = true; h.mk.visible = false; h.rescueT = 0;
  if (HEROES[selected] === h) { const n = HEROES.findIndex((x) => isFree(x)); if (n >= 0) select(n); }
  ui.log(devouring ? h.name + ' est sur le point d’être dévoré par ' + e.d.label : game.attack === 'mort' ? h.name + ' est attaqué par ' + e.d.label : h.name + ' est capturé', 'alert');
  if (!devouring && game.attack !== 'mort') emitEvent('capture');
  return true;
}
/**
 * Remet en état sain une attaque dont une étape a levé une exception : attaque retirée, garde de nouveau libre de patrouiller, héros ni capturé ni mort (libre, ou blessé s'il reste quelqu'un pour le relever).
 * @param {any} a attaque fautive
 */
function healAttack(a) {
  const i = ATTACKS.indexOf(a); if (i >= 0) ATTACKS.splice(i, 1);
  const { e, h } = a; if (e) { e.atk = null; e.dy = 0; e.mv = 0; }
  if (!h) return;
  h.atk = null; h.shadow.visible = true; h.drop.visible = false; h.g.scale.setScalar(a.scale0); h.dead = false;
  if (h.state === 'devouring' || h.state === 'dead') h.state = 'free';
  if (h.state === 'captured') finishCapture(h);
}
/**
 * Termine une attaque : le garde reprend sa patrouille, le héros reste mort sur place.
 * @param {any} a attaque à terminer
 */
function endAttack(a) {
  const i = ATTACKS.indexOf(a); if (i >= 0) ATTACKS.splice(i, 1);
  const { e, h } = a; e.atk = null; h.atk = null; h.shadow.visible = true;
  if (h.state === 'devouring') {
    h.dead = true; h.state = 'dead'; h.target = null; h.queue = []; h.run = false;
    const forceDefeat = (LV.triggers || []).some((t) => t.all && t.t === 'win');
    deathScene = { hero: h.id, guard: e.kind, forceDefeat };
    game.freeze = true;
    const label = SPECIES[e.kind]?.label || e.d.label || e.kind;
    dialog.clear(); dlgCur = null; dialog.push(devourDialog(label, h.name, h.id));
    ui.log(h.name + ' a été dévoré', 'alert'); audio.play('denied');
    return;
  }
  if (h.state !== 'captured') return;
  if (ENEMIES.includes(e)) { e.gauge = 1; e.alert = Math.max(e.alert, DET.hold); }
  finishCapture(h);
}
/**
 * Fin d'une capture (garde ou plante-poisson) : le héros capturé est blessé sur place s'il reste un autre héros libre pour le relever, sinon il revient au point de départ.
 * @param {any} h héros capturé
 */
function finishCapture(h) {
  if (HEROES.some((x) => x !== h && x.active && !x.locked && !x.dead)) { h.state = 'wounded'; h.rescueT = 0; ui.log(h.name + ' est blessé', 'alert'); emitEvent('blesse'); }
  else returnToStart(h);
}
/**
 * Ramène à son point de départ le seul héros de l'équipe qu'un garde vient de capturer, et fait retomber toutes les alertes : il n'y a personne pour le relever (OBJ04, le retour à un point de reprise général, est hors de la v2).
 * @param {any} h héros capturé
 */
function returnToStart(h) {
  h.state = 'free'; h.pos.set(h.x, h.z); h.target = null; h.queue = []; h.run = false; h.lvl = 0; h.alt = 0; h.lvT = 0; h.autoDown = false; h.seenT = 0; h.mv = 0; h.px = null;
  ENEMIES.forEach((x) => { x.alert = 0; x.gauge = 0; x.inv = null; x.last = null; });
  ui.log(h.name + ' revient au point de départ', 'info');
  if (!isFree(HEROES[selected])) select(HEROES.indexOf(h));
}
/**
 * Fait avancer les attaques : approche du garde, morsure, héros lâché ventre en l'air (blessé, ou mort en mode mort) ; puis déclare la défaite quand plus aucun héros de l'équipe n'est libre depuis CAPTURE.defeatT secondes, sauf pendant l'alarme scriptée (`defeatStep`).
 * @param {number} dt temps de jeu écoulé, en secondes
 */
function stepAttacks(dt) {
  ATTACKS.slice().forEach((a) => guarded('stepAttacks', () => {
    fault('attack');
    const { e, h } = a; a.t += dt; h.target = null;
    if (!ENEMIES.includes(e)) { endAttack(a); return; }
    e.alert = Math.max(e.alert, 1.4); e.heading = a.ang + Math.PI; e.scan = 0;
    const k = a.t < 0 ? smooth(0, 1, (a.t + APPROACH_T) / APPROACH_T) : 1;
    e.dy = k * (a.ty - guardY(false, H(lerp(a.from.x, a.to.x, k), lerp(a.from.z, a.to.z, k)), e.lv, e.d.hover));
    if (a.t < 0) {
      e.x = lerp(a.from.x, a.to.x, k); e.z = lerp(a.from.z, a.to.z, k); e.mv = 1;
      h.yaw += angDiff(a.ang, h.yaw) * Math.min(1, dt * 6);
      return;
    }
    const p = a.t / ATTACK_PERIOD;
    e.x = a.to.x; e.z = a.to.z; e.mv = 0;
    if (!a.sfx && p > 0.3) { a.sfx = true; sfxAt('devour', a.stage.x, a.stage.z); }
    e.g.updateMatrixWorld(true); e.c.mouth.getWorldPosition(tmpV);
    placeVictim(h.g, a.stage, tmpV, Math.min(p, 1), T, h.yaw, a.scale0);
    h.shadow.visible = true; h.drop.visible = false;
    if (p >= 1) endAttack(a);
  }, () => healAttack(a)));
  if (game.state === 'play' && !game.ended) {
    const r = defeatStep(game.defT || 0, HEROES, alarmT > 0, ATTACKS.length > 0 || AMBUSHES.length > 0, dt);
    game.defT = r.t; if (r.defeat) defeat();
  } else game.defT = 0;
}
/**
 * Relève un blessé : il redevient libre à pleine forme, au même endroit.
 * @param {any} w héros blessé
 */
function reviveHero(w) {
  w.state = 'free'; w.rescueT = 0; w.seenT = 0; w.nettedByShot = false; w.netLeft = 0;
  if (w.netMesh) w.netMesh.visible = false;
  ui.log(w.name + ' est relevé', 'info'); audio.play('select');
  if (w.net) { w.net = false; PROPS.forEach((p) => { if (p.d.k === 'filet') openProp(p); }); }
  emitEvent('secours');
}
/**
 * Fait avancer le secours : un héros libre immobile à CAPTURE.rescueR mètres d'un blessé, sans ordre de déplacement et hors de vue d'un garde en alerte, remplit l'anneau de secours en CAPTURE.rescueT secondes (`rescueStep`) ; l'anneau repart de zéro dès qu'une condition tombe.
 * @param {number} dt temps de jeu écoulé, en secondes
 */
function stepRescue(dt) {
  stepNettedHeroes(dt);
  HEROES.forEach((w) => {
    if (!w.active || w.dead || (w.state !== 'wounded' && w.state !== 'netted') || game.state !== 'play') { w.rescueT = 0; return; }
    const wp = { x: w.pos.x, z: w.pos.y, alt: w.alt };
    const ok = HEROES.some((r) => isFree(r) && canRescue(wp, { x: r.pos.x, z: r.pos.y, alt: r.alt, spd: r.spd || 0, moving: !!r.target || !!(r.queue && r.queue.length), seenAlert: r.alSeen > 0 }));
    const s = rescueStep(w.rescueT, ok, dt); w.rescueT = s.t; if (s.done) reviveHero(w);
  });
}
/* ------------------------------------------------------------ embuscades des coraux dangereux */
/**
 * Embuscades en cours : une plante-poisson qui a jailli, sa proie (un héros ou un PNJ) et son chronomètre.
 * @type {{z:any,c:any,hero:any,npc:any,t:number,spot:{x:number,z:number,yaw:number},stage:THREE.Vector3,scale0:number,sfx:boolean}[]}
 */
const AMBUSHES = [];
/**
 * Libère toutes les plantes-poissons sorties du sol (nouveau niveau, nouvelle partie) et rend leurs proies à l'état normal.
 */
function clearAmbushes() {
  AMBUSHES.splice(0).forEach((a) => { scene.remove(a.c.g); dropCreature(a.c); if (a.hero) a.hero.atk = null; });
  hazards.forEach((z) => { z.cool = 0; });
}
/**
 * Déclenche l'embuscade d'une zone sur une proie : la plante-poisson surgit entre la proie et le centre de la zone. Un héros est capturé puis blessé sur place en mode attaque capture (NIV22), mort dans les autres modes ; un PNJ est mangé.
 * @param {any} z zone dangereuse
 * @param {{x:number,z:number,hero?:any,npc?:any}} prey proie visée
 */
function startAmbush(z, prey) {
  const spot = ambushSpot(z, prey), c = buildCreature(makeLurker), v = prey.hero || prey.npc;
  c.g.position.set(spot.x, H(spot.x, spot.z) - 6.5, spot.z); c.g.rotation.y = spot.yaw; c.g.visible = false; scene.add(c.g); castTree(c.g, true);
  const a = { z, c, hero: prey.hero || null, npc: prey.npc || null, t: 0, spot, stage: new THREE.Vector3(prey.x, v.g.position.y, prey.z), scale0: v.g.scale.x, sfx: false };
  AMBUSHES.push(a); z.busy = true;
  if (prey.hero) {
    const h = prey.hero, soft = game.attack === 'capture'; h.atk = { t: 0 }; if (soft) { h.state = 'captured'; game.captures++; emitEvent('capture'); } else h.dead = true; h.target = null; h.queue = []; h.run = false; h.lvl = 0; h.lvT = 0; h.autoDown = true; h.mk.visible = false;
    if (HEROES[selected] === h) { const n = HEROES.findIndex((x) => isFree(x)); if (n >= 0) select(n); }
    ui.log(h.name + (soft ? ' est capturé par une plante-poisson' : ' est dévoré par une plante-poisson'), 'alert');
  } else { prey.npc.amb = a; if (prey.npc.shadow) prey.npc.shadow.visible = false; }
}
/**
 * Fait avancer les embuscades : cherche une proie à portée du bord de chaque zone au repos, puis anime la plante-poisson (sortie du sol, morsure, retour sous le sol).
 * Les héros comme les PNJ sont des proies ; une zone qui vient d'attaquer se repose AMBUSH.rest secondes.
 * @param {number} dt temps de jeu écoulé, en secondes
 */
function stepAmbush(dt) {
  if (game.state !== 'play' || !hazards.length) return;
  hazards.forEach((z) => {
    if (z.busy) return; z.cool = Math.max(0, (z.cool || 0) - dt); if (z.cool > 0) return;
    /** @type {{x:number,z:number,hero?:any,npc?:any}[]} */ const preys = [];
    HEROES.forEach((h) => { if (isFree(h) && !h.atk) preys.push({ x: h.pos.x, z: h.pos.y, hero: h }); });
    NPCS.forEach((n) => { if (n.g.visible && !n.eaten && !n.amb) preys.push({ x: n.x, z: n.z, npc: n }); });
    const i = ambushTarget(z, preys); if (i >= 0) startAmbush(z, preys[i]);
  });
  AMBUSHES.slice().forEach((a) => guarded('stepAmbush', () => {
    a.t += dt; const ph = ambushPhase(a.t), c = a.c, v = a.hero || a.npc;
    c.g.visible = ph.up > 0.02; c.g.position.y = H(a.spot.x, a.spot.z) - (1 - ph.up) * 6.5;
    c.update(T, 0.35 + ph.up * 0.5, false, attackPose(ph.p));
    if (ph.p > 0) {
      if (!a.sfx && ph.p > 0.3) { a.sfx = true; sfxAt('devour', a.stage.x, a.stage.z); }
      c.g.updateMatrixWorld(true); c.mouth.getWorldPosition(tmpV);
      placeVictim(v.g, a.stage, tmpV, ph.p, T, a.hero ? a.hero.yaw : v.yaw, a.scale0);
      if (a.npc) v.g.scale.setScalar(a.scale0 * (1 - smooth(0.82, 1, ph.p)));
      if (a.hero) { a.hero.shadow.visible = true; a.hero.drop.visible = false; }
    }
    if (ph.done) {
      AMBUSHES.splice(AMBUSHES.indexOf(a), 1); scene.remove(c.g); dropCreature(c); a.z.busy = false; a.z.cool = AMBUSH.rest;
      if (a.hero) { a.hero.atk = null; if (a.hero.state === 'captured') finishCapture(a.hero); } else { a.npc.eaten = true; a.npc.amb = null; a.npc.g.scale.setScalar(a.scale0); }
    }
  }, () => healAmbush(a)));
}
/**
 * Remet en état sain une embuscade fautive : plante-poisson retirée, zone au repos, proie libérée (un héros capturé est blessé ou renvoyé au départ, un PNJ garde sa taille).
 * @param {any} a embuscade fautive
 */
function healAmbush(a) {
  const i = AMBUSHES.indexOf(a); if (i >= 0) AMBUSHES.splice(i, 1);
  try { scene.remove(a.c.g); dropCreature(a.c); } catch (e) { /* déjà retirée */ }
  a.z.busy = false; a.z.cool = AMBUSH.rest;
  if (a.hero) { const h = a.hero; h.atk = null; h.g.scale.setScalar(a.scale0); h.dead = false; h.shadow.visible = true; if (h.state === 'captured') finishCapture(h); }
  if (a.npc) { a.npc.amb = null; a.npc.g.scale.setScalar(a.scale0); }
}
/**
 * Termine la mission par une défaite : plus aucun héros de l'équipe n'est libre (blessés, capturés ou morts).
 */
function defeat() {
  game.ended = true; audio.play('denied');
  ui.renderEnd({ won: false, time: game.time, alerts: game.alerts, captures: game.captures, heroes: 0, maxLvl: game.maxLvl, diff: game.diff, by: '', dead: HEROES.some((h) => h.active && h.dead) });
  setState('end', 'end');
}

/* ------------------------------------------------------------ chargement d'un niveau */
/**
 * Libère la mémoire des géométries d'un groupe d'objets et de ses maillages instanciés.
 * @param {THREE.Object3D} o racine à parcourir
 */
function disposeTree(o) {
  // Les objets interactifs possèdent leurs matériaux ; les décors instanciés partagent les leurs.
  const owned = new Set();
  o.traverse((n) => {
    const x = /** @type {any} */ (n);
    if (x.isInstancedMesh) { x.dispose(); } else if (x.geometry) x.geometry.dispose();
    if (o.userData.cat === 'prop' && x.material) {
      for (const m of (Array.isArray(x.material) ? x.material : [x.material])) owned.add(m);
    }
  });
  owned.forEach((m) => m.dispose());
}
/** Ce que l'éditeur montre du monde : héros, PNJ, gardes, et chaque famille d'objets. Sans effet hors de l'éditeur. */
const editView = { heroes: true, npcs: true, guards: true, coral: true, hazard: true, pillar: true, arch: true, wall: true, prop: true };
/**
 * Applique l'affichage choisi dans l'éditeur aux objets (les héros, les PNJ et les gardes suivent à chaque image).
 */
function applyEditView() { const ed = game.state === 'edit'; objParts.forEach((o) => { o.visible = !ed || editView[o.userData.cat] !== false; }); }
let aoTimer = 0;
/**
 * Reconstruit seulement les objets (piliers, coraux, arches, zones dangereuses) d'un niveau déjà chargé, sans toucher au relief, aux gardes ni aux PNJ.
 * Sert à l'éditeur : poser ou retirer un corail ne doit pas relancer tout le monde. L'ombrage au sol sous les objets est refait un instant après la dernière modification.
 * @param {any} L niveau dont seuls les objets ont changé depuis le dernier chargement
 */
function rebuildObjects(L) {
  LV = L;
  objParts.forEach((o) => { scene.remove(o); disposeTree(o); const q = qualityMeshes.indexOf(o); if (q >= 0) qualityMeshes.splice(q, 1); const i = worldObjs.indexOf(o); if (i >= 0) worldObjs.splice(i, 1); const j = lodDecor.findIndex((e) => e[0] === o); if (j >= 0) lodDecor.splice(j, 1); });
  for (let i = aoSpots.length - 1; i >= 0; i--) if (aoSpots[i].obj) aoSpots.splice(i, 1);
  buildObjects(L); applyEditView(); curLod = -1; noDepth = null; miniDirty = true;
  clearTimeout(aoTimer); aoTimer = window.setTimeout(() => { resetTerrain(); setTerrain(QUAL[qi].terr); }, 500);
}
/**
 * Retire tout le contenu d'un niveau (objets, gardes, PNJ, terrain) avant d'en charger un autre.
 */
function clearWorld() {
  worldObjs.forEach((o) => { scene.remove(o); disposeTree(o); }); worldObjs.length = 0;
  for (let i = qualityMeshes.length - 1; i >= 0; i--) if (!qualityMeshes[i].userData.fish) qualityMeshes.splice(i, 1);
  lodDecor.length = 0; obstacles.length = 0; PROPS.length = 0; hazards.length = 0; aoSpots.length = 0; bubbles = null; objective = null;
  clearAmbushes(); ENEMIES.slice().forEach(removeEnemy); NPCS.slice().forEach(removeNPC);
  resetTerrain();
}
let trigState = [], alarmT = 0;
/**
 * Réarme toutes les zones de déclenchement du niveau et coupe l'alarme.
 */
function resetTriggers() { trigState = LV.triggers.map(() => false); alarmT = 0; alarmed = false; trialStates.clear(); }
/**
 * Zone à quatre (victoire, ou message avec `all`) : la mission ne finit, ou le message ne part, que si tous les héros de l'équipe sont libres dans la zone (un blessé, un capturé ou un enfermé ne comptent pas). Un héros seul qui entre reçoit un message de refus, au plus un toutes les 6 s.
 * @param {any} t zone de victoire (`all`)
 * @param {number} i index de la zone
 */
function stepWinAll(t, i) {
  const team = HEROES.filter((x) => x.active), inside = team.filter((x) => isFree(x) && Math.hypot(x.pos.x - t.x, x.pos.y - t.z) < t.r);
  if (!inside.length) return;
  if (inside.length === team.length) {
    trigState[i] = true;
    if (t.t === 'msg') {
      if (t.text) { ui.log(t.text, 'info'); dialog.push([{ who: null, text: t.text }]); audio.play('zone'); }
      if (t.ev) emitEvent(t.ev);
      return;
    }
    emitEvent('sortie_quatre'); if (t.ev) emitEvent(t.ev);
    if (!game.ended) endMission(inside[0]);
    return;
  }
  if (t.t === 'msg') return;
  if (T - (trigDeny[i] ?? -99) > 6) { trigDeny[i] = T; const m = 'Il manque des héros : toute l\'équipe doit être là'; toast(m, true); ui.log(m, 'info'); }
}
/**
 * Piège scripté (filet de l'acte III) : après l'alarme, le héros visé qui entre dans la zone est blessé sur place, sans animation de capture. Si un autre héros est déjà blessé, c'est lui qui est à secourir et le filet ne tombe pas : son secours relèvera le filet.
 * @param {any} t zone `hurt`
 * @param {any} h héros visé, libre et dans la zone
 * @returns {boolean} vrai si le piège est consommé
 */
function hurtTrap(t, h) {
  if (!alarmed && LV.triggers.some((q) => q.t === 'alarm')) return false;
  if (!h.active || h.locked) return false;
  const w = HEROES.find((x) => x !== h && x.active && !x.dead && x.state === 'wounded');
  if (w) { w.net = true; return true; }
  cancelUse(h); h.state = 'wounded'; h.rescueT = 0; h.net = true; h.target = null; h.queue = []; h.run = false; h.mk.visible = false;
  if (HEROES[selected] === h) { const n = HEROES.findIndex((x) => isFree(x)); if (n >= 0) select(n); }
  ui.log(h.name + ' est pris dans le filet', 'alert'); audio.play('alert'); emitEvent('blesse');
  return true;
}
/**
 * Fait vivre les zones de déclenchement : message, alarme ou victoire quand un héros y entre, et effet de l'alarme sur les gardes.
 * @param {number} dt temps écoulé
 */
function updateTriggers(dt) {
  if (alarmT > 0) { alarmT -= dt; ENEMIES.forEach((e) => { if (e.kind !== 'meduse' && !e.harmless) { e.alert = Math.max(e.alert, 0.5); e.gauge = 1; e.inv = null; } }); }
  LV.triggers.forEach((t, i) => {
    if (trigState[i]) return;
    if (t.need && !firedEv.has(t.need)) return;
    if (t.all && (t.t === 'win' || t.t === 'msg')) { stepWinAll(t, i); return; }
    const h = HEROES.find((x) => isFree(x) && Math.hypot(x.pos.x - t.x, x.pos.y - t.z) < t.r && (!t.hero || x.id === t.hero)); if (!h) return;
    if (t.t === 'hurt') { if (hurtTrap(t, h)) trigState[i] = true; if (trigState[i] && t.ev) emitEvent(t.ev); return; }
    trigState[i] = true;
    if (t.t === 'msg') { if (t.text || !t.ev) { ui.log(t.text || 'Zone franchie', 'info'); dialog.push([{ who: null, text: t.text || 'Zone franchie' }]); audio.play('zone'); } }
    else if (t.t === 'alarm') { detected('Alarme déclenchée par ' + h.name, null, { x: h.pos.x, z: h.pos.y }); alarmT = 8; alarmed = true; }
    else if (t.t === 'win' && !game.ended) endMission(h);
    if (t.ev) emitEvent(t.ev);
  });
}
/* reconstruit tout le monde à partir d'un niveau : relief, décor, objets, épave, ennemis, PNJ, départ */
/**
 * Reconstruit tout le monde à partir d'un niveau : relief, décor, objets, épave, gardes, PNJ, départ des héros, mission.
 * @param {any} L niveau au format de level.js
 * @param {{keepHeroes?: boolean, keepCam?: boolean, noQ?: boolean}} [o] garder les héros en place, garder la caméra, ne pas réappliquer la qualité
 */
function loadLevel(L, o = {}) {
  const ts = track.on; track.on = true;
  clearWorld(); applyLevelParams(L); placeAmbient(L);
  R = mulberry32(L.seed);
  buildDecor(); buildObjects(L); buildVents(); buildObjective();
  HEROES.forEach((h, i) => { const p = heroStart(L, i); h.x = p.x; h.z = p.z; });
  spawnEnemies(L); spawnNPCs(L);
  track.on = ts; curLod = -1; noDepth = null; curTerr = -1;
  miniDirty = true; resetTriggers(); applyEditView();
  if (!o.keepHeroes) resetMission(o.keepCam);
  applyDifficulty(game.diff);
  if (!o.noQ) setQ(qi);
}

/* portraits des héros : photo prise avec la vraie scène, puis recadrée */
/**
 * Prend en photo chaque héros avec la vraie scène, puis recadre en 96 par 96 pour la barre des héros.
 * Appelée une fois au démarrage ; masque le temps de la prise tout ce qui ne doit pas apparaître.
 */
function capturePortraits() {
  const pc = new THREE.PerspectiveCamera(24, canvas.width / canvas.height, 0.5, 220), cv = document.createElement('canvas'); cv.width = cv.height = 96; const cx = cv.getContext('2d');
  const keep = HEROES.map((h) => [h.g.visible, h.shadow.visible, h.drop.visible, h.mk.visible]), sv = [selRing.visible, ripple.visible];
  HEROES.forEach((h) => { h.g.visible = h.shadow.visible = h.drop.visible = h.mk.visible = false; }); selRing.visible = ripple.visible = false;
  HEROES.forEach((h) => {
    const gy = H(h.pos.x, h.pos.y), wy = gy + h.hover;
    h.g.visible = true; h.g.position.set(h.pos.x, wy, h.pos.y); h.g.rotation.set(0, h.yaw, 0); h.c.update(0.5, 0, false);
    const a = h.yaw + 0.55, D = 17; pc.position.set(h.pos.x + Math.sin(a) * D, wy + 5, h.pos.y + Math.cos(a) * D); pc.lookAt(h.pos.x, wy + 0.6, h.pos.y); pc.updateMatrixWorld();
    renderer.render(scene, pc);
    const sz = Math.floor(Math.min(canvas.width, canvas.height) * 0.7); cx.clearRect(0, 0, 96, 96); cx.drawImage(canvas, (canvas.width - sz) / 2, (canvas.height - sz) / 2, sz, sz, 0, 0, 96, 96);
    try { h.portrait = cv.toDataURL('image/png'); } catch (e) { h.portrait = ''; }
    h.g.visible = false;
  });
  HEROES.forEach((h, i) => { [h.g.visible, h.shadow.visible, h.drop.visible, h.mk.visible] = keep[i]; }); [selRing.visible, ripple.visible] = sv;
  ui.refreshHeroBar();
}

/* rapport et test des niveaux */
/**
 * Nom de la carte graphique tel que le navigateur le communique, pour le rapport de performance.
 * @returns {string} nom, ou « non communiqué »
 */
function gpuName() { try { const gl = renderer.getContext(), x = gl.getExtension('WEBGL_debug_renderer_info'); return x ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : 'non communiqué'; } catch (e) { return 'non communiqué'; } }
/**
 * Calcule la moyenne et le creux (5 % les plus lents) des images par seconde.
 * @param {number[]} a durées d'images en secondes
 * @returns {{avg:number,low:number}}
 */
function stats(a) {
  const tot = a.reduce((s, v) => s + v, 0), avg = a.length ? a.length / tot : 0;
  const s = [...a].sort((x, y) => y - x), low = s.length ? 1 / s[Math.floor(s.length * 0.05)] : 0;
  return { avg, low };
}
/**
 * Texte du rapport de performance : qualité, écran, images par seconde, triangles, carte graphique.
 * @returns {string}
 */
function report() {
  const q = QUAL[qi], s = stats(fpsBuf.slice(-600));
  return ['BANC D\'ESSAI BAS FONDS (grand récif)', 'Niveau : ' + q.name + ' (pixelRatio ' + curPR.toFixed(1) + ')', q.desc, 'Écran : ' + W + 'x' + Hh + ' · densité ' + dpr.toFixed(1),
    'Images/s moyennes : ' + s.avg.toFixed(0) + ' · creux (5 %) : ' + s.low.toFixed(0), 'Triangles : ' + Math.round(lastInfo.triangles / 1000) + ' k · appels de dessin : ' + lastInfo.calls, 'GPU : ' + gpuName()].join('\n');
}
/**
 * Affiche la fenêtre du rapport de performance.
 */
function showReport() { if (bench.on) return; $('#repTxt').textContent = report(); $('#repCopy').textContent = 'Copier'; $('#rep').classList.add('on'); }
$('#repClose').addEventListener('click', () => $('#rep').classList.remove('on'));
$('#repCopy').addEventListener('click', () => { try { navigator.clipboard.writeText($('#repTxt').textContent).then(() => { $('#repCopy').textContent = 'Copié'; }, () => { $('#repCopy').textContent = 'Copie refusée'; }); } catch (e) { $('#repCopy').textContent = 'Copie refusée'; } });

/**
 * Lance le test de performance des niveaux de qualité, l'un après l'autre.
 * @param {boolean} fast vrai pour une version courte
 * @param {boolean} auto vrai pour choisir ensuite le meilleur niveau
 */
function startBench(fast, auto) {
  bench.auto = !!auto; document.body.classList.add('benching');
  bench.on = true; bench.i = 0; bench.prev = qi; bench.res = []; bench.phase = 'warm'; bench.t = 0; bench.fr = []; bench.nw = 0;
  bench.warm = fast ? 0.3 : 1.6; bench.meas = fast ? 0.5 : 3.2; bench.minFr = fast ? 2 : 12;
  $('#rep').classList.remove('on'); hideHint(); setQ(0); benchLabel(); $('#benchBar').classList.add('on');
}
/**
 * Met à jour le bandeau de progression du test de performance.
 */
function benchLabel() { $('#benchBar').innerHTML = 'Test ' + (bench.i + 1) + ' sur ' + NQ + ' : ' + QUAL[bench.i].name + '. Ne touchez pas l\'écran.' + (bench.res.length ? '<br><span style="font-weight:500;color:#bfe6f5">' + bench.res.map((r) => r.name + ' ' + Math.round(r.avg)).join(' · ') + '</span>' : ''); }
/**
 * Fait avancer le test de performance d'une image : échauffement, mesure, passage au niveau suivant, résultat final.
 * @param {number} raw temps de l'image en secondes
 */
function benchStep(raw) {
  bench.t += raw;
  if (bench.phase === 'warm') { bench.nw++; if (bench.t > bench.warm && bench.nw > 4) { bench.phase = 'meas'; bench.t = 0; bench.fr = []; } return; }
  bench.fr.push(raw);
  if ((bench.t >= bench.meas && bench.fr.length >= bench.minFr) || bench.t >= 14) {
    const s = stats(bench.fr);
    bench.res.push({ name: QUAL[bench.i].name, avg: s.avg, low: s.low, tri: lastInfo.triangles, calls: lastInfo.calls, pr: curPR });
    bench.i++;
    if (bench.i < NQ) { setQ(bench.i); bench.phase = 'warm'; bench.t = 0; bench.nw = 0; benchLabel(); }
    else {
      const best = bestQuality();
      if (bench.auto) { opts.quality = 'auto'; opts.autoQ = best; setQ(best); } else setQ(bench.prev);
      store.set('opts', opts); store.set('bench', { at: Date.now(), res: bench.res.map((r) => ({ name: r.name, avg: r.avg, low: r.low })) });
      bench.on = false; document.body.classList.remove('benching'); $('#benchBar').classList.remove('on');
      $('#repTxt').textContent = benchText(); $('#rep').classList.add('on'); $('#repCopy').textContent = 'Copier';
    }
  }
}
/**
 * Choisit le meilleur niveau de qualité du test : le plus haut à 50 images par seconde ou plus, à défaut à 30 ou plus.
 * @returns {number} index du niveau
 */
function bestQuality() { let b = -1; bench.res.forEach((r, i) => { if (r.avg >= 50) b = i; }); if (b < 0) bench.res.forEach((r, i) => { if (r.avg >= 30) b = i; }); return Math.max(0, b); }
/**
 * Texte du résultat du test : tableau des images par seconde, triangles, appels de dessin, verdict.
 * @returns {string}
 */
function benchText() {
  const rows = bench.res.map((r) => r.name.padEnd(10) + (Math.round(r.avg) + ' (' + Math.round(r.low) + ')').padEnd(10) + (Math.round(r.tri / 1000) + 'k').padEnd(6) + r.calls);
  const ok = bench.res.filter((r) => r.avg >= 50), ok30 = bench.res.filter((r) => r.avg >= 30);
  const verdict = ok.length ? 'Meilleur niveau à 50 img/s ou plus : ' + ok[ok.length - 1].name : ok30.length ? 'Meilleur niveau à 30 img/s ou plus : ' + ok30[ok30.length - 1].name : 'Aucun niveau à 30 img/s';
  return ['TEST DES ' + NQ + ' NIVEAUX (grand récif)', 'Écran ' + W + 'x' + Hh + ' · densité ' + dpr.toFixed(1), 'Niveau    img/s     tri   appels', ...rows, verdict, 'GPU : ' + gpuName()].join('\n');
}
$('#benchBtn').textContent = 'Tester les ' + NQ + ' niveaux (environ ' + (NQ * 7) + ' s)';
$('#benchSub').textContent = LV.name + ' · ' + NQ + ' niveaux de qualité';
$('#benchBtn').addEventListener('click', () => { $('#rep').classList.remove('on'); startBench(false, false); });

/* ------------------------------------------------------------ boucle */
let last = performance.now(), T = 0, RT = 0, fpsShow = 0, fpsAcc = 0, fpsN = 0, frameN = 0;
const tmpV = new THREE.Vector3();
/** Mesures des tests : appelées après chaque pas simulé par `__sea.advance`. @type {Array<() => void>} */
const probes = [];
/** Profil de la boucle (TEC17) : temps de CPU par étape de `stepWorld`, rempli seulement quand `prof.on`. @type {{on:boolean,last:number,acc:Record<string,number[]>}} */
const prof = { on: false, last: 0, acc: {} };
/**
 * Note la fin d'une étape de la boucle dans le profil (sans effet hors mesure).
 * @param {string} name nom de l'étape qui vient de se terminer
 */
const pf = (name) => { if (!prof.on) return; const n = performance.now(); (prof.acc[name] || (prof.acc[name] = [])).push(n - prof.last); prof.last = n; };
/**
 * Un pas de simulation : cinéma, temps, héros, gardes, règles, caméra et brouillard. Aucun dessin : `__sea.advance` l'appelle seul pour avancer le monde sans le rendre (TEC16).
 * @param {number} rdt durée du pas en secondes, déjà bornée à 0,05
 * @param {number} raw durée réelle de l'image, pour les images par seconde
 * @returns {string|undefined} 'atelier' si l'atelier est ouvert : le monde n'est alors pas simulé
 */
function stepWorld(rdt, raw) {
  let dt = rdt; guarded('cinemaTick', () => cinemaTick(rdt), healCinema); dt = game.freeze || cinemaOn() ? 0 : rdt * timeScale(game.state, speedIdx, bench.on); T += dt; RT += rdt; uTime.value = T; frameN++;
  hazMats.ring.opacity = 0.34 + 0.14 * Math.sin(RT * 1.8); hazMats.fill.opacity = 0.4 + 0.05 * Math.sin(RT * 1.2);
  const live = isLive(); if (live) game.time += dt;
  fpsAcc += raw; fpsN++; if (fpsAcc > 0.6) { fpsShow = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0; $('#fps').textContent = Math.round(fpsShow) + ' fps'; $('#fps').dataset.l = fpsShow >= 50 ? 'ok' : fpsShow >= 30 ? 'mid' : 'low'; }
  const q = QUAL[qi];
  if (game.state === 'atelier') return 'atelier';

  if (prof.on) prof.last = performance.now();
  stepFow(); guarded('stepDialog', () => stepDialog(rdt), healCinema); pf('brouillard et dialogue');
  if (live) guarded('entryTrials', () => updateTrials(dt));
  HEROES.forEach((h, i) => {
    if (!h.active || (game.state === 'edit' && !editView.heroes)) { if (h.g.visible) { h.g.visible = false; h.shadow.visible = false; h.drop.visible = false; h.mk.visible = false; } h.rescueS.visible = false; return; }
    if (!h.g.visible) { h.g.visible = true; h.shadow.visible = true; }
    let moving = false; const ox = h.pos.x, oy = h.pos.y;
    // Un héros hors de combat ne doit jamais reprendre un ordre résiduel.
    if (h.dead || h.state !== 'free') {
      h.target = null; h.queue = []; h.run = false; h.dash = null; h.mk.visible = false; cancelUse(h);
    }
    if (h.dash && (h.locked || h.dead || h.state !== 'free' || game.state === 'edit')) h.dash = null;
    if (h.dash) { moving = true; stepDash(h, dt); }
    else if (h.target) {
      const dx = h.target.x - h.pos.x, dy = h.target.y - h.pos.y, d = Math.hypot(dx, dy);
      if (d < 0.15) { const nx = h.queue && h.queue.shift(); if (nx) h.target = new THREE.Vector2(nx[0], nx[1]); else { h.target = null; h.run = false; } }
      else {
        moving = true; const st = Math.min(d, h.speed * (h.run ? RUN : 1) * dt), nx = h.pos.x + dx / d * st, nz = h.pos.y + dy / d * st;
        // la falaise arrête : on avance, sinon on glisse le long de la paroi, sinon on reste sur place (et l'ordre est abandonné au bout d'une demi seconde)
        if (WALK.walk(nx, nz, WPAD)) { h.pos.x = nx; h.pos.y = nz; h.stuck = 0; }
        else if (WALK.walk(nx, h.pos.y, WPAD) && Math.abs(dx) > 0.02) { h.pos.x = nx; h.stuck = 0; }
        else if (WALK.walk(h.pos.x, nz, WPAD) && Math.abs(dy) > 0.02) { h.pos.y = nz; h.stuck = 0; }
        else { h.stuck = (h.stuck || 0) + dt; if (h.stuck > 0.5) { h.target = null; h.queue = []; h.run = false; h.stuck = 0; } }
        h.yaw += angDiff(Math.atan2(dx, dy), h.yaw) * Math.min(1, dt * 9);
      }
    }
    // obstacles : le pas est coupé en morceaux de 0,5 m au plus, pour qu'un grand pas (image lente, vitesse x3) ne traverse pas une herse fine
    const blk = obstacles.filter((o) => blocksAt(o, h.alt / LV_H));
    if (blk.length) {
      const ex = h.pos.x, ey = h.pos.y, n = Math.max(1, Math.ceil(Math.hypot(ex - ox, ey - oy) / PUSH_STEP)), sx = (ex - ox) / n, sy = (ey - oy) / n;
      h.pos.x = ox; h.pos.y = oy;
      for (let k = 0; k < n; k++) { h.pos.x += sx; h.pos.y += sy; blk.forEach((o) => { const p = pushOut(o, h.pos.x, h.pos.y, HERO_PAD); if (p) { traceCalamar(h, 'obstacle', { obstacle: { ...o }, before: [h.pos.x, h.pos.y], after: p }); h.pos.x = p[0]; h.pos.y = p[1]; } }); }
    }
    stepUse(h, dt);
    const gone = h.dead || h.state !== 'free';
    if (hazards.length && !gone && inHazard(hazards, h.pos.x, h.pos.y)) { const [hx, hz2] = outOfHazards(hazards, h.pos.x, h.pos.y, 0.05); traceCalamar(h, 'danger', { before: [h.pos.x, h.pos.y], after: [hx, hz2] }); h.pos.x = hx; h.pos.y = hz2; if (T - hazMsgT > 5) { hazMsgT = T; toast('Corail dangereux : une plante-poisson guette, il faut contourner la zone', true); } }
    if (!WALK.walk(h.pos.x, h.pos.y, WPAD)) { const [cx, cz] = WALK.clampTo(h.pos.x, h.pos.y, WPAD); traceCalamar(h, 'terrain', { before: [h.pos.x, h.pos.y], after: [cx, cz] }); h.pos.x = cx; h.pos.y = cz; }
    // au dessus d'un obstacle qui le bloquerait plus bas, un héros ne redescend pas : la descente automatique est suspendue et reprend dès qu'il en sort
    const fl = floorOf(h);
    if (h.lvl < fl && !h.atk && !gone) { h.lvl = fl; h.autoDown = false; }
    if (h.locked) { h.lvl = h.lockLv; h.lvT = 0; } else if (h.lvl > 0 && h.lvl - 1 >= fl) { const r = tickDescent(h.lvl, h.lvT, dt); if (r.lvl < h.lvl) h.autoDown = true; h.lvl = r.lvl; h.lvT = r.timer; }
    const alT = h.lvl * LV_H; if (!h.atk) h.alt = stepAlt(h.alt, alT, dt, !!h.autoDown); if (h.alt === alT) h.autoDown = false;
    h.mv = lerp(h.mv, moving ? 1 : 0, Math.min(1, dt * 8));
    h.rs = lerp(h.rs, moving && h.run ? 1 : 0, Math.min(1, dt * 6)); h.at += dt * (1 + 0.7 * h.rs);
    const px = h.pos.x, pz = h.pos.y, gy = H(px, pz), bob = h.hover > 0.3 ? Math.sin(T * 2 + i) * 0.06 : 0;
    const sy = Math.sin(h.yaw), cy = Math.cos(h.yaw), hf = H(px + sy * 0.9, pz + cy * 0.9), hb = H(px - sy * 0.9, pz - cy * 0.9), hr = H(px + cy * 0.7, pz - sy * 0.7), hl = H(px - cy * 0.7, pz + sy * 0.7);
    const flat = 1 - Math.min(1, h.alt / LV_H) * 0.85, k = Math.min(1, dt * 8); h.pitch = lerp(h.pitch, -Math.atan2(hf - hb, 1.8) * 0.9 * flat, k); h.roll = lerp(h.roll, Math.atan2(hr - hl, 1.4) * 0.9 * flat, k);
    const wy = gy + h.hover + bob + h.alt;
    if (!gone) { h.g.position.set(px, wy, pz); h.g.rotation.set(h.pitch, h.yaw, h.roll); }
    else if (!h.atk || h.atk.t < 0) { h.g.position.set(px, wy + (h.atk ? 0 : DEAD_LIFT) + Math.sin(T * 0.9 + i) * 0.07, pz); h.g.rotation.set(h.atk ? h.pitch : DEAD_PITCH, h.yaw, (h.atk ? h.roll : DEAD_ROLL + Math.sin(T * 0.7 + i) * 0.06)); }
    h.spd = dt > 1e-4 && h.px != null ? Math.hypot(px - h.px, pz - h.pz) / dt : 0; h.px = px; h.pz = pz;
    h.camo = !gone && h.id === 'seiche' && h.spd < DET.stillSpeed;
    if (h.id === 'seiche') {
      h.camoT = camoHoldStep(h.camoT || 0, h.camo, dt);
      if (h.camoT >= CAMO_HELD && !h.camoSent) { h.camoSent = true; emitEvent('pouvoir_camo'); registerTrialPower(h.id, 'camo'); }
      if (!h.camo) h.camoSent = false;
    }
    h.alSeen = Math.max(0, h.alSeen - dt);
    if (live && !gone && h.run && h.spd >= DET.stillSpeed) emitNoise({ x: px, z: pz, radius: NOISE.run, source: 'course' });
    h.c.update(h.at, h.mv, h.camo);
    const rn = (h.state === 'wounded' || h.state === 'netted') && !h.dead && game.state !== 'menu' ? Math.round(clamp(h.rescueT / CAPTURE.rescueT, 0, 1) * GAUGE_STEPS) : -1;
    h.rescueS.visible = rn >= 0;
    { const rp = (h.state === 'wounded' || h.state === 'netted') && !h.dead ? Math.round(clamp(h.rescueT / CAPTURE.rescueT, 0, 1) * 100) : -1; if (rp !== h.rgP && h.rg) { h.rgP = rp; h.rg.style.display = rp >= 0 ? 'block' : 'none'; if (rp >= 0) h.rg.style.setProperty('--r', (rp / 100).toFixed(2)); } }
    if (rn >= 0) { h.rescueS.position.set(px, wy + 2.4, pz); if (h.rescueS.userData.n !== rn) { h.rescueS.userData.n = rn; h.rescueS.material.map = rescueTex[rn]; } }
    const ss = 1.5 + h.hover * 0.2 + h.alt * 0.06; h.shadow.position.set(px, gy + 0.08, pz); h.shadow.scale.set(ss, 1, ss);
    if (h.alt > 0.5) {
      setDrop(h.drop, px, wy - 0.3, gy + 0.1, pz);
      h.drop.material.opacity = h === HEROES[selected] ? 0.88 : 0.46;
      h.drop.visible = true;
    } else h.drop.visible = false;
    if (h.target) { h.mk.visible = true; h.mk.scale.setScalar(1 + Math.sin(RT * (h.run ? 9 : 5)) * 0.08); } else h.mk.visible = false;
    h.seenT = Math.max(0, h.seenT - dt); if (live && h.lvl > game.maxLvl) game.maxLvl = h.lvl;
    if (live) h.cd = cdStep(h.cd, dt);
    const skl = skillOf(h.id); if (skl) updateSkillChip(h, skl);
    if (aim && aim.i === i && (h.state !== 'free' || h.locked || h.dead)) cancelAim();
    const lab = h.locked ? 'Enfermé' : h.dead ? 'Mort' : h.state === 'netted' ? 'Pris dans un filet' : h.state === 'captured' ? 'Capturé' : h.state === 'wounded' ? 'Blessé' : h.seenT > 0 ? 'Repéré' : h.camo ? 'Camouflée' : h.lvl > 0 ? 'Niveau ' + h.lvl + ' sur ' + h.lvMax + (', ' + Math.ceil(h.lvT) + ' s') : h.role;
    if (lab !== h.chipTxt) { h.chipTxt = lab; h.chipSpan.textContent = lab; }
    const cls = h.locked ? 5 : h.dead ? 3 : h.state !== 'free' ? 4 : h.seenT > 0 ? 1 : h.camo ? 2 : 0; if (cls !== h.chipCls) { h.chipCls = cls; h.chip.classList.toggle('seen', cls === 1); h.chip.classList.toggle('camo', cls === 2); h.chip.classList.toggle('dead', cls === 3); h.chip.classList.toggle('wounded', cls === 4); h.chip.classList.toggle('locked', cls === 5); }
    const lt = 'N' + h.lvl; if (lt !== h.chipLvTxt) { h.chipLvTxt = lt; h.chipLv.textContent = lt; h.chip.classList.toggle('up', h.lvl > 0); }
    if (h.lvl > 0) h.chipBar.style.transform = 'scaleX(' + clamp(h.lvT / HOVER_T, 0, 1).toFixed(3) + ')';
  });
  pf('héros');
  if (live) { guarded('updateTriggers', () => updateTriggers(dt)); guarded('stepProps', () => stepProps(dt)); guarded('stepReinforce', () => stepReinforce(dt)); guarded('stepSkills', () => stepSkills(dt)); guarded('stepOrders', () => stepOrders()); guarded('stepScrollPickups', stepScrollPickups); }
  if (orderCount(ORD)) refreshOrderMarkers();
  if (live && !game.ended && !LV.triggers.some((t) => t.t === 'win' && t.all)) { const w = HEROES.find((h) => isFree(h) && Math.hypot(h.pos.x - wreckPos.x, h.pos.y - wreckPos.z) < 7); if (w) endMission(w); }
  const sh = HEROES[selected]; selRing.visible = game.state !== 'menu' && isFree(sh); selRing.position.set(sh.pos.x, H(sh.pos.x, sh.pos.y) + 0.12, sh.pos.y); selRing.scale.setScalar(1 + Math.sin(RT * 2.5) * 0.025);
  if (rippleT < 0.9) { rippleT += rdt; const k = rippleT / 0.9; ripple.scale.setScalar(1 + k * 3); ripple.material.opacity = 0.9 * (1 - k * k); }

  // son : écouteur, altitude du héros choisi, mouvement, tension, étouffement pendant la pause
  {
    audio.setListener(camS.tx, camS.tz, camS.yaw);
    const act = game.state === 'play' || game.state === 'paused';
    let mv = 0, alarm = false;
    if (live) { HEROES.forEach((h) => { if (isFree(h)) mv = Math.max(mv, h.mv * (h.run ? 1 : 0.55)); }); alarm = ENEMIES.some((e) => !e.demo && e.alert > 0); }
    tens += ((alarm ? 1 : 0) - tens) * Math.min(1, dt * (alarm ? 1.5 : 0.18));
    audio.update({ alt: act && sh.active ? sh.lvl : 0, tension: act ? tens : 0, motion: mv });
    const ps = game.state === 'paused' || (game.state === 'play' && speedIdx === 0); if (ps !== audPaused) { audPaused = ps; audio.setPaused(ps); }
  }
  pf('règles (zones, objets, compétences, son)');
  let li = 0;
  const aids = game.state !== 'menu';
  ENEMIES.forEach((e) => {
    if (e.kind === 'meduse') {
      const gy = H(e.x, e.z); e.g.position.set(e.x, e.baseY + Math.sin(T * 1.2) * 0.35, e.z); e.c.update(T); e.shadow.position.set(e.x, gy + 0.08, e.z);
      const vs = game.vision, k = (T % 3.2) / 3.2; if (e.pk != null && k < e.pk && live && Math.hypot(e.x - camS.tx, e.z - camS.tz) < 70) sfxAt('sonar', e.x, e.z); e.pk = k; e.pulse.scale.setScalar((1 + k * 4.2) * vs); e.ring.scale.setScalar(vs); e.pulse.material.opacity = 0.55 * (1 - k);
      const hidS = (fowOn && !fowVisible(seers, e.x, e.z, e.alert > 0)) || (game.state === 'edit' && !editView.guards); e.g.visible = e.shadow.visible = !hidS; e.ring.visible = e.pulse.visible = zoneShown(e) && aids && !hidS && !e.harmless;
      let first = null;
      if (live && !game.god && !e.harmless) HEROES.forEach((h) => { if (isFree(h) && !h.camo && levelOfAlt(h.alt) <= 1 && Math.hypot(h.pos.x - e.x, h.pos.y - e.z) < 5 * vs && WALK.clear(e.x, e.z, h.pos.x, h.pos.y)) { h.seenT = 1.4; first = first || h; } });
      if (first) { if (e.alert <= 0) detected('Sonar : ' + first.name + ' détecté', e); e.alert = 1.4; }
      if (e.alert > 0) { e.alert -= dt; e.ring.material.color.set(0xff3a30); e.pulse.material.color.set(0xff3a30); } else { e.ring.material.color.set(0x66e6ff); e.pulse.material.color.set(0x66e6ff); }
      return;
    }
    const d = e.d, lv = e.lv;
    if (game.state !== 'edit' && !e.demo && !e.atk && !game.freeze) {
      if (e.hunter && e.retreat) stepRetreat(e, dt);
      else if (e.chase) stepGuardChase(e, dt);
      else if (e.alert <= 0 && e.gauge > 0 && e.last) { e.mv = 0; e.scan = 0; e.heading = Math.atan2(e.last.x - e.x, e.last.z - e.z); }
      else if (e.inv && (e.alert <= 0 || e.hunter)) stepInvestigation(e, dt);
      else { e.inv = null; e.patrol.step(e, dt); }
    }
    e.yaw += angDiff(e.heading + e.scan, e.yaw) * Math.min(1, dt * d.turn);
    if (!e.atk && e.dy) e.dy = Math.abs(e.dy) < 0.02 ? 0 : e.dy * Math.max(0, 1 - dt * 2.5);
    const gy = H(e.x, e.z), wy = guardY(e.sky, gy, lv, d.hover) + (e.dy || 0) + Math.sin(T * 1.6 + e.x) * d.bob, hid = (fowOn && !fowVisible(seers, e.x, e.z, e.alert > 0 || !!e.atk)) || (game.state === 'edit' && !editView.guards);
    e.g.visible = e.shadow.visible = !hid; e.g.position.set(e.x, wy, e.z); e.g.rotation.y = e.yaw; const biting = e.atk && e.atk.t >= 0; e.c.update(T, e.demo || biting ? 0.4 : e.mv, e.alert > 0, e.demo && eat ? attackPose(eat.t / ATTACK_PERIOD) : biting ? attackPose(e.atk.t / ATTACK_PERIOD) : undefined);
    placeShadow(e.shadow, e.x, gy, e.z, e.yaw, wy - gy);
    if (q.lights && e.kind === 'baudroie' && li < lureLights.length) { e.g.updateMatrixWorld(true); e.c.orb.getWorldPosition(tmpV); lureLights[li].position.copy(tmpV); li++; }
    const near = !hid && Math.hypot(e.x - camS.tx, e.z - camS.tz) < camS.dist * 1.7 + 40, vis = near && zoneShown(e) && aids && !e.harmless;
    e.badge.visible = near && aids && camS.dist < 90 && !e.sky; if (e.badge.visible) e.badge.position.set(e.x, wy + 2.7, e.z);
    if (e.drop) { e.drop.visible = near && aids; if (near) setDrop(e.drop, e.x, wy - 0.4, gy + 0.1, e.z); }
    if (lv <= 1) {
      const ax = e.x + Math.sin(e.yaw) * d.ahead, az = e.z + Math.cos(e.yaw) * d.ahead;
      e.fan.m.visible = vis; if (vis) updateFan(e.fan, ax, az, e.yaw);
      if (e.fan2) { e.fan2.m.visible = vis; if (vis) updateFan(e.fan2, ax, az, e.yaw); }
    } else {
      const z = e.zone; z.show(vis); if (vis) { z.shell.position.set(e.x, wy, e.z); z.wire.position.copy(z.shell.position); z.ring.position.set(e.x, gy + 0.16, e.z); }
    }
    const vm = visionMul(visionFx, e.grp, e.kind, T); if (vm !== e.vm) { e.vm = vm; setGuardVision(e); }
    let first = null, tFill = null; const seenL = [];
    const blind = INK.length > 0 && inkOn(INK, T, e.x, e.z);
    if (live && !e.demo && !e.atk && !e.harmless && !blind) HEROES.forEach((h) => {
      const fr = sight(e, h, wy); if (fr === null) return;
      seenL.push(h); if (e.alert > 0) h.alSeen = 0.2;
      const t = fillTime(fr, heroPace(h.spd || 0, h.run)); if (tFill === null || t < tFill) { tFill = t; first = h; }
    });
    if (first) { e.last = { x: first.pos.x, z: first.pos.y }; lastSeen = { x: first.pos.x, z: first.pos.y }; if (e.hunter && !e.retreat) e.inv = { x: first.pos.x, z: first.pos.y, phase: 'go', t: 0, stay: ALERT_COST.search }; }
    if (live && !e.demo && !e.atk && !e.harmless) {
      const r = gaugeStep({ g: e.gauge, alert: e.alert }, tFill, dt); e.gauge = r.g; e.alert = r.alert;
      if (first && e.alert > 0 && !e.patrol.still && !e.sky && e.kind !== 'meduse' && !e.inv && !e.hunter) {
        if (!e.chase) e.chase = startChase(e.last, e.patrol.pts, { x: e.x, z: e.z });
        else { e.chase.phase = 'go'; e.chase.x = first.pos.x; e.chase.z = first.pos.y; e.chase.t = 0; }
        e.chaseRoute = null; e.chaseRouteTarget = null;
      }
      if (r.fired) { if (!e.hunter) e.inv = null; detected(d.label + ' (niveau ' + lv + ') : ' + first.name + ' repéré', e); }
      if (first && e.alert > 0) {
        tryStartGuardShot(e, first, wy);
        first.seenT = DET.hold;
        let prey = null, pd = Infinity;
        seenL.forEach((h) => { const dh = Math.hypot(h.pos.x - e.x, h.pos.y - e.z); if (dh < pd && canCapture(game.attack, true, true, h, dh)) { pd = dh; prey = h; } });
        if (prey) startAttack(e, prey);
      }
      if (live && e.alert > 0 && !e.atk && !e.harmless && game.attack !== 'off') {
        const netted = HEROES.find((h) => h.active && !h.dead && canBiteNetted(h.state, Math.hypot(h.pos.x - e.x, h.pos.y - e.z), game.attack) && WALK.clear(e.x, e.z, h.pos.x, h.pos.y));
        if (netted) startAttack(e, netted);
      }
    }
    stepGuardShot(e, dt, wy);
    if (live && DECOYS.length && !blind && !e.demo && !e.atk && !e.harmless && !e.hunter && e.alert <= 0 && !(e.inv && e.inv.src === 'mirage')) {
      const dc = DECOYS.find((q) => !q.by.has(e) && sightAt(e, q.x, q.y, q.z, 0, false, wy) !== null);
      if (dc) { dc.by.add(e); e.inv = { x: dc.x, z: dc.z, phase: 'go', t: 0, src: 'mirage' }; }
    }
    const gs = guardState(e.gauge, e.alert, !!e.inv), st = gs === 'alerte' ? 1 : gs === 'suspicion' ? 2 : 0;
    const gn = e.alert <= 0 && e.gauge > 0 ? Math.max(1, Math.round(e.gauge * GAUGE_STEPS)) : 0, gv = gn > 0 && !hid && aids;
    e.gaugeS.visible = gv; if (gv) { e.gaugeS.position.set(e.x, wy + 3.9, e.z); if (e.gaugeS.userData.n !== gn) { e.gaugeS.userData.n = gn; e.gaugeS.material.map = gaugeTex[gn]; } }
    if (st !== e.fs) { e.fs = st; const P = CONE_PALETTES[opts.palette] || CONE_PALETTES.contraste, col = st === 1 ? P.alerte : st === 2 ? P.soupcon : P.calme, pat = st === 1 ? 'double' : st === 2 ? 'dash' : 'solid'; if (e.fan) setFanColor(e.fan, col, pat, P.alpha); if (e.fan2) setFanColor(e.fan2, col, pat, P.alpha); if (e.zone) e.zone.color(col); }
  });
  pf('gardes, cônes et détection');
  if (retired.length) retired.splice(0).forEach(removeEnemy);
  guarded('stepEat', () => stepEat(dt), healEat); guarded('stepAttacks', () => stepAttacks(dt)); guarded('stepAmbush', () => stepAmbush(dt)); guarded('stepRescue', () => stepRescue(dt), () => HEROES.forEach((w) => { w.rescueT = 0; }));
  pf('attaques');
  NPCS.forEach((n) => {
    n.g.visible = qi >= n.minQ && !n.eaten && (game.state !== 'edit' || editView.npcs) && (game.state === 'edit' || !n.hid || firedEv.has(n.hid)); if (n.shadow) n.shadow.visible = n.g.visible && !n.amb;
    if (!n.g.visible) { n.fan.m.visible = false; return; }
    if (n.amb) { n.c.update(T + n.ph, 0.3); n.fan.m.visible = false; return; }
    let gy;
    if (n.kind === 'lampion') {
      n.x = n.pts[0][0]; n.z = n.pts[0][1]; gy = H(n.x, n.z); n.g.position.set(n.x, gy + n.hover + Math.sin(T * 0.8 + n.ph) * n.bob, n.z); n.g.rotation.y = n.yaw;
    } else if (n.kind === 'hippo') {
      const bx = n.pts[0][0], bz = n.pts[0][1]; n.x = bx + Math.sin(T * 0.3 + n.ph) * 3; n.z = bz + Math.cos(T * 0.25 + n.ph) * 3; n.yaw = Math.sin(T * 0.2 + n.ph) * 1.2 + n.ph;
      gy = H(n.x, n.z); n.g.position.set(n.x, gy + n.hover + Math.sin(T * 0.8 + n.ph) * n.bob, n.z); n.g.rotation.y = n.yaw;
    } else {
      const [tx, tz] = n.pts[n.i], dx = tx - n.x, dz = tz - n.z; let bk = 0;
      if (Math.hypot(dx, dz) < 3) n.i = (n.i + 1) % n.pts.length;
      else { n.heading = Math.atan2(dx, dz); const dy = angDiff(n.heading, n.yaw); n.yaw += dy * Math.min(1, dt * n.turn); bk = clamp(dy * n.bank, -0.4, 0.4); }
      n.x += Math.sin(n.yaw) * n.speed * dt; n.z += Math.cos(n.yaw) * n.speed * dt;
      gy = H(n.x, n.z); n.g.position.set(n.x, gy + n.hover + Math.sin(T * 0.8 + n.ph) * n.bob, n.z); n.g.rotation.set(0, n.yaw, lerp(n.g.rotation.z, -bk, 0.05));
    }
    n.c.update(T + n.ph, 1);
    if (n.shadow) placeShadow(n.shadow, n.x, gy, n.z, n.yaw, n.hover);
    const nv = n.zoneOn && aids && Math.hypot(n.x - camS.tx, n.z - camS.tz) < camS.dist * 1.7 + 40;
    n.fan.m.visible = nv; if (nv) updateFan(n.fan, n.x + Math.sin(n.yaw) * n.ahead, n.z + Math.cos(n.yaw) * n.ahead, n.yaw);
  });
  pf('PNJ');
  if (game.state === 'edit') editor.update(rdt, RT);
  if (toastT > 0) { toastT -= rdt; if (toastT <= 0) $('#toast').classList.remove('on'); }

  raiesAmbiance.forEach((m, i) => {
    if (!m.g.visible) return;
    const w = i ? -1 : 1, r = RAIE_ORBIT.r + i * RAIE_ORBIT.dr, a = w * T * 0.07 * (62 / r) + i * 3;
    m.g.position.set(RAIE_ORBIT.cx + Math.cos(a) * r, 11 + i * 2.5 + Math.sin(T * 0.3 + i) * 0.8, RAIE_ORBIT.cz + Math.sin(a) * r); m.g.rotation.y = w > 0 ? -a : Math.PI - a; m.g.rotation.z = w * 0.12; m.update(T);
    placeShadow(m.shadow, m.g.position.x, H(m.g.position.x, m.g.position.z), m.g.position.z, m.g.rotation.y, m.g.position.y);
  });
  minis.forEach((m) => { if (!m.g.visible) return; m.g.position.set(m.bx + Math.sin(T * 0.2 + m.ph) * 2.2, m.by + Math.sin(T * 0.5 + m.ph * 2) * 0.9, m.bz + Math.cos(T * 0.17 + m.ph) * 2.2); m.update(T + m.ph); });
  if (q.lights) chestLight.intensity = 26 + 3 * Math.sin(T * 2);

  shafts.forEach((m) => { if (!m.visible) return; m.material.opacity = (MOOD === MOODS.cave ? 0.35 : 1) * (0.014 + 0.012 * (0.5 + 0.5 * Math.sin(T * 0.22 + m.userData.ph))); m.rotation.z = 0.28 + Math.sin(T * 0.10 + m.userData.ph) * 0.018; });
  objective.userData.beam.material.opacity = 0.14 + 0.07 * Math.sin(T * 1.5); objective.userData.hl.scale.setScalar(7 + Math.sin(T * 2) * 0.7);
  snow.position.set(camS.tx, 0, camS.tz); plankton.position.set(camS.tx, 0, camS.tz);
  driftPoints(snow, dt, T, 0.35, 0.25); driftPoints(plankton, dt, T, 0.035, 0.38); updateBubbles(T); updateFish(T);

  pf('décor animé');
  if (game.state === 'menu') camS.yawT += rdt * 0.07;
  updateCam(rdt); pf('caméra');
  /** @type {THREE.FogExp2} */ (scene.fog).density = q.fog * MOOD.k * clamp(54 / camS.dist, 0.22, 1);
}
/**
 * Le dessin d'une image : ombre du soleil, contours, composition et rendu, statistiques, mini carte, panneau debug.
 * @param {number} rdt durée du pas en secondes
 * @param {number} raw durée réelle de l'image
 */
function renderWorld(rdt, raw) {
  const q = QUAL[qi];
  if (q.shadow > 0) {
    const half = clamp(camS.dist * 0.9, 38, 100), snap = (2 * half) / q.shadow, sx = Math.round(camS.tx / snap) * snap, sz = Math.round(camS.tz / snap) * snap;
    sun.target.position.set(sx, 0, sz); sun.position.set(sx + SUN_OFF.x, SUN_OFF.y, sz + SUN_OFF.z);
    const sc = sun.shadow.camera; if (Math.abs(sc.right - half) > 0.01) { sc.left = -half; sc.right = half; sc.top = half; sc.bottom = -half; sc.updateProjectionMatrix(); }
  }
  renderer.info.reset();
  renderer.shadowMap.needsUpdate = q.shadow > 0;
  const outlined = game.hl && hl && game.state !== 'menu';
  if (outlined) {
    hl.setTargets(ENEMIES.filter((e) => e.g.visible).map((e) => e.g), [...NPCS.filter((n) => n.g.visible).map((n) => n.g), ...raiesAmbiance.filter((m) => m.g.visible).map((m) => m.g)]);
  } else if (hl) hl.release();
  if (q.post && composer) {
    if (bokehPass && q.post > 1) { bokehPass.uniforms.focus.value = camS.dist; bokehPass.uniforms.aperture.value = 0.00042 * 54 / camS.dist; }
    if (grainPass) grainPass.uniforms.uTime.value = RT;
    if (outlined) hl.render({ composer, before: outPass, dt: rdt, w: W, h: Hh, pr: curPR }); else composer.render(rdt);
  } else if (outlined) hl.render({ composer: null, dt: rdt, w: W, h: Hh, pr: curPR });
  else renderer.render(scene, cam);
  if (thumbFor) attachThumb();
  lastInfo = { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
  if (frameN % 4 === 0 && game.state !== 'menu') drawMini();
  dbg.update();
  if (bench.on) benchStep(raw);
}
/**
 * Boucle d'animation : mesure l'image, avance le monde puis le dessine.
 * @param {number} now horodatage du navigateur en millisecondes
 */
function frame(now) {
  requestAnimationFrame(frame);
  const dt = (now - last) / 1000; last = now; if (dt <= 0) return; fpsBuf.push(dt); if (fpsBuf.length > 900) fpsBuf.shift();
  const raw = dt, rdt = Math.min(dt, 0.05);
  if (stepWorld(rdt, raw) === 'atelier') {
    const q = QUAL[qi];
    viewer.render({ dt: rdt, w: W, h: Hh, pr: curPR, q });
    lastInfo = { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
    if (frameN % 15 === 0) ui.atelierTick();
    dbg.update(); return;
  }
  renderWorld(rdt, raw);
}
const dbg = createDebug({
  game, HEROES, ENEMIES, NPCS, QUAL, camS, obstacles, audio, opts, setOpt: setDebugOpt,
  T: () => T, speedIdx: () => speedIdx, setSpeed, orderMove, climb, dive, zoomBy, seesHero, sight, emitNoise, spawnGuard, removeSpawned, startEat, injectFault, applyDifficulty, setDifficulty, setAllZones,
  selected: () => selected, qi: () => qi, toast, report: showReport, restart: () => startMission(), start: () => startMission(),
  info: () => { const n = Math.min(60, fpsBuf.length), ms = n ? fpsBuf.slice(-n).reduce((a, b) => a + b, 0) / n * 1000 : 0; return { fps: fpsShow, ms, calls: lastInfo.calls, triangles: lastInfo.triangles, w: W, h: Hh, pr: curPR, gpu: gpuName() }; },
});
loadLevel(levelFor(game.sel), { noQ: true }); loadedKey = levelKey(game.sel);
resize(); setQ(qi); updateCam();
applyChars(false); capturePortraits();
document.body.classList.toggle('nofps', !opts.fps);
setState('menu', 'menu');
requestAnimationFrame(frame);
/** @type {any} */ (window).__sea = {
  screenOf(o) { v3.set(o.g.position.x, o.g.position.y + 0.9, o.g.position.z).project(cam); const r = canvas.getBoundingClientRect(); return [(v3.x * 0.5 + 0.5) * W + r.left, (-v3.y * 0.5 + 0.5) * Hh + r.top]; },
  get scene() { return scene; }, get H() { return H; }, get opts() { return opts; }, get level() { return LV; }, loadLevel, generateLevel, defaultLevel, BUILTIN_LEVELS, HEROES, ENEMIES, NPCS, camS, game, ui, audio, orderMove, climb, dive, setSpeed, toggleZone, onTap, seesHero, sight, emitNoise, spawnGuard, removeSpawned, applyDifficulty,
  setCones, setPalette, startMission, pause, resume, toMenu, continuePlay, endMission, select, report, setQ, bench: startBench, benchText, QUAL, LV_H, HOVER_T, RUN, zoomBy,
  /**
   * Avance le monde de `seconds` secondes de temps de jeu (le temps `T`, vitesse de jeu comprise) par pas fixes, sans dessiner, puis dessine une image : les tests n'attendent plus en temps réel.
   * En pause (vitesse 0) le temps de jeu ne coule pas : le nombre de pas est celui d'une durée réelle de `seconds`.
   * @param {number} seconds durée de temps de jeu
   * @param {number} [step] pas réel en secondes (borné à 0,05)
   * @returns {number} nombre de pas joués
   */
  /**
   * Profil de la boucle sur `n` pas de simulation (TEC17) : temps de CPU moyen et au 95e centile par étape, temps de dessin, et renderer.info.
   * @param {number} [n] nombre de pas (600 par défaut)
   * @returns {{n:number, steps:Record<string,{mean:number,p95:number}>, sim:{mean:number,p95:number}, draw:{mean:number}, info:{calls:number,triangles:number,geometries:number,textures:number}}}
   */
  profile(n = 600) {
    const h = 1 / 30, sc = timeScale(game.state, speedIdx, bench.on) || 1; prof.acc = {}; prof.on = true; /** @type {number[]} */ const whole = [], draw = [];
    for (let i = 0; i < n; i++) { const t0 = performance.now(); stepWorld(h, h); whole.push(performance.now() - t0); if (i % 30 === 0) { const t1 = performance.now(); renderWorld(h, h); draw.push(performance.now() - t1); } }
    prof.on = false; void sc;
    const stat = (/** @type {number[]} */ a) => { const s = [...a].sort((x, y) => x - y); return { mean: a.reduce((p, q) => p + q, 0) / (a.length || 1), p95: s[Math.floor(s.length * 0.95)] || 0 }; };
    /** @type {Record<string,{mean:number,p95:number}>} */ const steps = {}; Object.keys(prof.acc).forEach((k) => { steps[k] = stat(prof.acc[k]); });
    const ri = renderer.info;
    return { n, steps, sim: stat(whole), draw: { mean: stat(draw).mean }, info: { calls: ri.render.calls, triangles: ri.render.triangles, geometries: ri.memory.geometries, textures: ri.memory.textures } };
  },
  /** Fonctions appelées après chaque pas de `advance` (mesures des tests de bout en bout). */
  probes,
  advance(seconds, step = 1 / 30) { const h = Math.min(Math.max(step, 0.001), 0.05), sc = timeScale(game.state, speedIdx, bench.on), n = Math.max(0, Math.round(seconds / (h * (sc > 0 ? sc : 1)))); if (game.state === 'atelier') return 0; for (let i = 0; i < n; i++) { stepWorld(h, h); if (probes.length) probes.forEach((f) => f()); } renderWorld(h, h); return n; },
  injectFault, get faults() { return [...FAULTS]; }, healAttack,
  startEat, get eat() { return eat; }, get attacks() { return ATTACKS; }, get selected() { return selected; }, get props() { return PROPS; }, propAt, propActor, ACT, reinforcementSites, get npcs() { return NPCS; }, useSkill, castSkill, cancelAim, get aim() { return aim; }, get cinema() { return CIN; }, cinemaSkip, cinemaOn, get endAfter() { return endAfter; }, get ink() { return INK; }, get skillFxCount() { return skillFx.length; }, get decoys() { return DECOYS; }, get obstacles() { return obstacles; }, get reinf() { return REINF; }, get visionFx() { return visionFx; }, detected, get calmT() { return calmT; }, useProp, unlockHero, get dialog() { return dialog; }, emitEvent, get firedEv() { return firedEv; }, playScene, get trigState() { return trigState; }, get alarmT() { return alarmT; }, startAttack, setOpt: setDebugOpt, get fowOn() { return fowOn; },
  runTests: () => dbg.runTests(), debug: dbg, get keymap() { return keymap; },
  get editor() { return editor; }, screenAt(x, z) { v3.set(x, H(x, z), z).project(cam); const r = canvas.getBoundingClientRect(); return [(v3.x * 0.5 + 0.5) * W + r.left, (-v3.y * 0.5 + 0.5) * Hh + r.top]; },
  get ambushes() { return AMBUSHES; },
  get ORD() { return ORD; }, queueOrder, launchOrders, clearOrders, get lastLaunch() { return lastLaunch; }, get orderMarkers() { return ordMk.map((l) => l.filter((s) => s.visible).map((s) => s.userData.key)); },
  get objView() { return objParts.map((o) => ({ cat: o.userData.cat, vis: o.visible, n: /** @type {any} */ (o).count || 0 })); }, get editView() { return editView; },
  setDifficulty, saveGame, loadGame, takeSnapshot, atelier, viewer, toggleHighlight, get hl() { return hl; }, raiesAmbiance, blobs, SPECIES,
  /** Joue toutes les poses de repos, d'alerte et d'attaque d'une espèce sur un modèle neuf : une exception se voit dans la page (test de l'atelier, ANI04). */
  exerciseSpecies(key) { const c = buildCreature({ ...MAKERS }[key]); try { for (const a of [undefined, attackPose(0), attackPose(0.5), attackPose(1)]) for (const [mv, flag] of [[0, false], [1, false], [0.5, true]]) c.update(1.3, mv, flag, a); return { mouth: !!c.mouth }; } finally { dropCreature(c); } },
  measureSpecies(key) { const make = { ...MAKERS }[key]; const c = buildCreature(make); c.update(0.7, 1, false); c.g.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(c.g), v = b.getSize(new THREE.Vector3()); dropCreature(c); return Math.max(v.x, v.y, v.z); },
  get state() { return game.state; }, get speedIdx() { return speedIdx; }, get T() { return T; }, get qi() { return qi; }, get fps() { return fpsShow; }, get info() { return lastInfo; },
};
