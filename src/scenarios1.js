/**
 * @file Scénarios automatiques de la mission 1 pour le panneau Debug (DBG08) : chacun répond PASS ou FAIL et écrit le résultat attendu à l'écran.
 *
 * Rôle : vérifier en un clic, avec les mêmes règles que le moteur, que la carte « Bagne de la Vase » et les règles de la v2 font ce que la spécification demande :
 * jauge et états, capture et secours jusqu'à la défaite, murs de 9 m, 12 m et 28 m, herses, pouvoirs réservés, renforts puis acte3, départs et libération,
 * traversée de la cour, parcours du départ à la sortie, aller-retour de fichier, cartes-titres et caméra guidée.
 * Utilisé par : debug.js (ajoute ces scénarios à la liste du panneau), tests/scenarios1.test.js (les lance sous Node sans navigateur).
 * Comment : module pur. `mission1Scenarios(HEROES)` renvoie des triplets [nom, fonction, résultat attendu] ; la fonction renvoie `{ status, detail }`.
 * Les scénarios n'agissent pas sur la partie en cours : ils construisent la carte `bagne` à part et appellent les règles de rules.js, props.js, alertcost.js, level.js et cinema.js.
 * Manipule : la carte de mission1.js, les règles pures, la liste des héros du jeu (identifiant, vitesse, altitude maximale).
 */

import { CAPTURE, DET, canCapture, canRescue, defeatStep, fillTime, gaugeStep, guardState, isFree, rescueStep, heroPace, LV_H } from './rules.js';
import { bagne, emptyLevel, normalizeLevel, validateLevel, obstaclesOf, obsDist, blocksAt, reachability, heroLock, HERO_R, teamOf, HERO_IDS } from './level.js';
import { canUse, altNeeded, herseTop, propStart, PROP_RULES } from './props.js';
import { ALERT_COST, COST_OFF_EVENT, alertCostNow, herseCostNow, createReinf, reinfAlert, reinfStep, reinfStop, visionMul } from './alertcost.js';
import { CINEMA, cinemaStart, cinemaStep, sceneKind, sceneLength } from './cinema.js';
import { BAGNE_ROUTE, BAGNE_ROUTE_SPEC, BAGNE_LENGTH, WINDOWS, LIGHT_FX, pathLength } from './mission1.js';

/**
 * Deux nombres sont-ils égaux à une tolérance près ?
 * @param {number} a premier nombre
 * @param {number} b second nombre
 * @param {number} tol écart toléré
 * @returns {boolean}
 */
const near = (a, b, tol) => Math.abs(a - b) <= tol;
/**
 * Formate un nombre avec une virgule décimale française.
 * @param {number} v valeur
 * @param {number} [d] décimales
 * @returns {string}
 */
const fr = (v, d = 1) => v.toFixed(d).replace('.', ',');
/**
 * Un héros de test : libre, actif, déverrouillé, dans l'état donné.
 * @param {string} [state] 'free' (défaut), 'wounded' ou 'captured'
 * @param {boolean} [locked] vrai pour un héros enfermé
 * @returns {{active:boolean,dead:boolean,locked:boolean,state:string}}
 */
const hero = (state = 'free', locked = false) => ({ active: true, dead: false, locked, state });
/**
 * Réponse de scénario.
 * @param {string} status 'pass' ou 'fail'
 * @param {string} detail explication
 * @returns {{status:string,detail:string}}
 */
const res = (status, detail) => ({ status, detail });
const PASS = (/** @type {string} */ d) => res('pass', d), FAIL = (/** @type {string} */ d) => res('fail', d);

/**
 * Marge minimale d'un tracé avec les obstacles de la carte, rayon du héros compris, en mètres (négative si le tracé entre dans un obstacle).
 * @param {any} L niveau
 * @param {number[][]} route points [x, z]
 * @returns {number}
 */
export function routeClearance(L, route) {
  const obs = obstaclesOf(L); let m = Infinity;
  for (let s = 1; s < route.length; s++) {
    const [ax, az] = route[s - 1], [bx, bz] = route[s], n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.25);
    for (let i = 0; i <= n; i++) { const x = ax + (bx - ax) * i / n, z = az + (bz - az) * i / n; for (const o of obs) m = Math.min(m, obsDist(o, x, z) - o.r - HERO_R); }
  }
  return m;
}

/**
 * Les scénarios de la mission 1.
 * @param {{id:string,speed:number,lvMax:number}[]} HEROES héros du jeu (identifiant, vitesse en m/s, altitude maximale)
 * @returns {[string, () => {status:string,detail:string}, string][]} triplets [nom, scénario, résultat attendu]
 */
export function mission1Scenarios(HEROES) {
  const L = bagne(), by = (/** @type {string} */ id) => /** @type {any} */ (HEROES.find((h) => h.id === id) || { id, speed: 3, lvMax: 1 });
  const prop = (/** @type {string} */ id) => L.props.find((/** @type {any} */ p) => p.id === id);
  const walls = L.objects.filter((/** @type {any} */ o) => o.t === 'wall');
  /** @type {[string, () => {status:string,detail:string}, string][]} */
  return [
    ['Mission 1 : jauge et états', () => {
      const w = fillTime(0, 'walk'), f = fillTime(1, 'walk'), r = fillTime(0, 'run'), s = fillTime(0, 'still');
      if (!near(w, 0.6, 1e-9) || !near(f, 2.4, 1e-9)) return FAIL('marche : ' + fr(w) + ' s au contact, ' + fr(f) + ' s à la portée');
      if (!near(r, 0.3, 1e-9) || !near(s, 0.9, 1e-9)) return FAIL('course ' + fr(r) + ' s, immobile ' + fr(s) + ' s au contact');
      if (heroPace(0.05, true) !== 'still' || heroPace(2, true) !== 'run' || heroPace(2, false) !== 'walk') return FAIL('allures mal reconnues');
      let g = { g: 0, alert: 0 }, st = guardState(g.g, g.alert); if (st !== 'calme') return FAIL('départ pas calme');
      g = { ...gaugeStep(g, 0.6, 0.3) }; if (!near(g.g, 0.5, 1e-9) || guardState(g.g, g.alert) !== 'suspicion') return FAIL('à mi-chemin : ' + guardState(g.g, g.alert));
      const a = gaugeStep(g, 0.6, 0.3); if (!a.fired || guardState(a.g, a.alert) !== 'alerte' || !near(a.alert, DET.hold, 1e-9)) return FAIL('la jauge pleine ne déclenche pas l\'alerte');
      const b = gaugeStep(a, null, DET.hold + 0.01); if (b.g !== 0 || guardState(b.g, b.alert) !== 'calme') return FAIL('l\'alerte ne retombe pas à calme après ' + DET.hold + ' s');
      const c = gaugeStep({ g: 1, alert: 0 }, null, DET.decay); if (c.g > 1e-9) return FAIL('jauge pleine non vidée en ' + DET.decay + ' s');
      return PASS('marche 0,6 à 2,4 s, course 0,3 à 1,2 s, immobile 0,9 à 3,6 s ; calme, suspicion à 0,5, alerte à 1, retour au calme après 1,4 s');
    }, 'Marche : 0,6 s au contact et 2,4 s à portée ; course deux fois plus vite ; immobile 1,5 fois plus lent. États : calme à 0, suspicion entre 0 et 1, alerte à 1, retour au calme 1,4 s après la dernière vue.'],

    ['Mission 1 : capture et secours jusqu\'à la défaite', () => {
      if (!canCapture('capture', true, true, hero(), CAPTURE.reach - 0.1)) return FAIL('pas de capture à 2,9 m');
      if (canCapture('capture', true, true, hero(), CAPTURE.reach + 0.1)) return FAIL('capture à 3,1 m');
      if (canCapture('capture', false, true, hero(), 1) || canCapture('capture', true, false, hero(), 1)) return FAIL('capture sans alerte ou sans vue');
      if (canCapture('capture', true, true, hero('wounded'), 1) || canCapture('capture', true, true, hero('free', true), 1)) return FAIL('un blessé ou un enfermé est capturé');
      if (!canCapture('mort', true, true, hero(), 50) || canCapture('off', true, true, hero(), 1)) return FAIL('modes mort et désactivé');
      let t = 0, d = false; for (let i = 0; i < 29 && !d; i++) { const r = rescueStep(t, true, 0.1); t = r.t; d = r.done; }
      if (d) return FAIL('secours fini avant 3 s'); const r3 = rescueStep(t, true, 0.1); if (!r3.done) return FAIL('secours pas fini à 3 s');
      if (rescueStep(2.5, false, 0.1).t !== 0) return FAIL('la jauge de secours ne repart pas de zéro');
      const w = { x: 0, z: 0, alt: 0 }, ok = { x: 1.4, z: 0, alt: 0, spd: 0, moving: false, seenAlert: false };
      if (!canRescue(w, ok) || canRescue(w, { ...ok, x: 1.6 }) || canRescue(w, { ...ok, moving: true }) || canRescue(w, { ...ok, seenAlert: true })) return FAIL('conditions du secoureur');
      const team = [hero('wounded'), hero('wounded'), hero('wounded'), hero('wounded', true)];
      let s = defeatStep(0, team, false, false, CAPTURE.defeatT - 0.1); if (s.defeat) return FAIL('défaite avant ' + CAPTURE.defeatT + ' s');
      s = defeatStep(s.t, team, false, false, 0.2); if (!s.defeat) return FAIL('pas de défaite quand tous les libres sont blessés');
      if (defeatStep(1.7, [hero('wounded'), hero()], false, false, 1).defeat) return FAIL('défaite alors qu\'un héros est libre');
      if (defeatStep(1.7, team, true, false, 1).defeat) return FAIL('défaite pendant l\'alarme scriptée');
      return PASS('capture à 3 m, secours en 3 s, défaite après ' + fr(CAPTURE.defeatT) + ' s sans héros libre, jamais pendant l\'alarme de l\'acte III');
    }, 'Le garde en alerte capture à 3 m au plus ; le secoureur immobile à 1,5 m relève en 3 s ; défaite seulement quand tous les héros libres sont blessés pendant plus de 1,8 s, jamais pendant l\'alarme scriptée.'],

    ['Mission 1 : murs de 9 m, 12 m et 28 m et altitude', () => {
      const hs = walls.map((/** @type {any} */ o) => o.h).join(',');
      if (hs !== '9,12,28,28,28,28') return FAIL('hauteurs des murs ' + hs);
      const row = (/** @type {number} */ h) => [0, 1, 2, 3, 4].map((lv) => blocksAt({ top: h }, lv) ? 'x' : '.').join('');
      if (row(9) !== 'xx...' || row(12) !== 'xx...' || row(28) !== 'xxxxx') return FAIL('blocage par niveau : 9 m ' + row(9) + ', 12 m ' + row(12) + ', 28 m ' + row(28));
      const pass28 = HEROES.filter((h) => !blocksAt({ top: 28 }, h.lvMax)).map((h) => h.id), pass12 = HEROES.filter((h) => !blocksAt({ top: 12 }, h.lvMax)).map((h) => h.id).sort().join(',');
      if (pass28.length) return FAIL('au dessus des murs de 28 m : ' + pass28.join(','));
      if (pass12 !== 'calamar,murene,seiche') return FAIL('au dessus des murs de 12 m : ' + pass12);
      if (altNeeded(2) !== 2 * LV_H - 0.5) return FAIL('altitude du niveau 2');
      return PASS('murs de 9 et 12 m : niveaux 0 et 1 bloqués ; murs de 28 m : niveaux 0 à 4 bloqués ; aucun héros ne les survole');
    }, 'Les murs de 9 et 12 m arrêtent les niveaux 0 et 1 ; les murs de 28 m arrêtent tous les niveaux, y compris le niveau 4 à 24 m. Seiche, Calamar et Murène passent par dessus les murs de 12 m.'],

    ['Mission 1 : herse du bloc B, grande herse et fermeture à l\'alerte', () => {
      const hb = prop('herseB'), gh = prop('grandeHerse'), lv = prop('levierB');
      if (propStart(hb) !== 'closed' || hb.h !== 28) return FAIL('la herse du bloc B n\'est pas fermée de 28 m');
      if (!lv || !lv.opens.includes('herseB') || lv.lv !== 2 || lv.ev !== 'levier_B') return FAIL('le levier du bloc B n\'ouvre pas la herse');
      if (herseTop(hb, 1) !== 28 || herseTop(hb, 0) !== 0) return FAIL('hauteur de blocage de la herse B');
      if (herseTop(gh, 1) !== PROP_RULES.ceiling || !gh.full || !gh.alert || propStart(gh) !== 'open') return FAIL('la grande herse n\'a pas le plafond ou n\'est pas marquée alerte');
      const al = L.props.filter((/** @type {any} */ p) => p.k === 'herse' && p.alert).map((/** @type {any} */ p) => p.id).sort().join(',');
      if (al !== 'grandeHerse,herseCour,herseEnc') return FAIL('herses marquées alerte : ' + al);
      const fired = new Set(['debut']);
      if (!herseCostNow(L, fired) || !alertCostNow(L, fired)) return FAIL('le coût de l\'alerte ne fonctionne pas avant acte3');
      fired.add(COST_OFF_EVENT); if (herseCostNow(L, fired) || alertCostNow(L, fired)) return FAIL('les herses se ferment encore après acte3');
      return PASS('herse B fermée (28 m), levier niveau 2 qui l\'ouvre ; grande herse plafond ; 3 herses se ferment à l\'alerte, plus aucune après acte3');
    }, 'La herse du bloc B est fermée (28 m) jusqu\'au levier du niveau 2 ; la grande herse arrête tous les niveaux jusqu\'au plafond ; trois herses se ferment à l\'alerte tant que l\'événement acte3 n\'est pas venu.'],

    ['Mission 1 : pouvoirs réservés', () => {
      const none = new Set(), cle = new Set(['cle_prise']);
      // Le scénario contrôle les droits après que les prérequis narratifs ont été validés.
      const trials = new Set(['trial_seiche', 'trial_murene', 'trial_crabe', 'trial_calamar']);
      const ok = (/** @type {string} */ id, /** @type {string} */ h, /** @type {number} */ lvl, /** @type {Set<string>} */ fired = none) => canUse(prop(id), h, lvl * LV_H, fired, propStart(prop(id))).ok;
      const checks = [
        ['râtelier : Seiche après son épreuve', ok('ratelier', 'seiche', 0, trials) && !ok('ratelier', 'murene', 0, trials) && !ok('ratelier', 'crabe', 0, trials)],
        ['cellule de Murène : Seiche avec la clé seulement', !ok('celMurene', 'seiche', 0) && ok('celMurene', 'seiche', 0, cle) && !ok('celMurene', 'crabe', 0, cle)],
        ['levier du bloc B : niveau 2 requis', ok('levierB', 'seiche', 2) && !ok('levierB', 'seiche', 0) && !ok('levierB', 'crabe', 1)],
        ['cage de Calamar : Murène après son épreuve au niveau 3', ok('cageCalamar', 'murene', 3, trials) && !ok('cageCalamar', 'murene', 2, trials) && !ok('cageCalamar', 'seiche', 3, trials)],
        ['lampe du phare : Murène au niveau 4', ok('lampe', 'murene', 4) && !ok('lampe', 'murene', 3) && !ok('lampe', 'calamar', 4)],
        ['treuil : Murène au niveau 4', ok('treuil', 'murene', 4) && !ok('treuil', 'seiche', 2) && !ok('treuil', 'calamar', 3)],
        ['registre : Calamar après son épreuve', ok('registre', 'calamar', 0, trials) && !ok('registre', 'murene', 0, trials)],
        ['grandes cages : Crabe après son épreuve', ok('cageGrande', 'crabe', 0, trials) && !ok('cageGrande', 'seiche', 0, trials)],
      ];
      const bad = checks.filter((c) => !c[1]).map((c) => c[0]); if (bad.length) return FAIL('refus ou accord inattendu : ' + bad.join(' ; '));
      const msg = canUse(prop('treuil'), 'seiche', 16, none, 'closed').msg; if (!/Réservé : Murène/.test(msg)) return FAIL('message de refus : ' + msg);
      return PASS(checks.length + ' objets réservés vérifiés ; refus « ' + msg + ' »');
    }, 'Chaque objet réservé n\'accepte que son héros (et la clé, le niveau ou l\'altitude demandés) ; tout autre héros reçoit « Réservé : » suivi du nom.'],

    ['Mission 1 : renforts puis événement acte3', () => {
      const st = createReinf(); if (!reinfAlert(st, true, L.spawns.length, { x: 0, z: 0 })) return FAIL('l\'alerte ne programme pas de renforts');
      const far = [{ x: 200, z: 200 }], clear = () => true, ctx = (/** @type {number} */ alive) => ({ calmT: 0, alive, spawns: [{ x: -36, z: 46 }, { x: 60, z: 38 }], heroes: far, clear });
      let r = reinfStep(st, ALERT_COST.delay - 0.5, ctx(0)); if (r.spawn) return FAIL('renforts avant ' + ALERT_COST.delay + ' s');
      r = reinfStep(st, 0.6, ctx(0)); if (!r.spawn || r.n !== ALERT_COST.count) return FAIL('pas de ' + ALERT_COST.count + ' renforts à ' + ALERT_COST.delay + ' s');
      reinfStop(st); r = reinfStep(st, 0.1, ctx(2)); if (!r.retreat) return FAIL('les renforts ne rentrent pas après l\'arrêt du coût');
      const lam = L.npcs.find((/** @type {any} */ n) => n.k === 'lampion'); if (!lam || lam.hidden !== COST_OFF_EVENT) return FAIL('Lampion n\'est pas caché derrière acte3');
      if (!L.events.some((/** @type {any} */ b) => b.ev === COST_OFF_EVENT && b.do === 'scene' && b.id === 'C1')) return FAIL('la scène C1 n\'est pas liée à acte3');
      const fx = [{ grp: 'cour', f: LIGHT_FX.treuil.f, until: 20 }];
      if (visionMul(fx, 'cour', 'baudroie', 0) !== 0.5 || visionMul(fx, 'cour', 'globe', 0) !== 1 || visionMul(fx, 'herse', 'baudroie', 0) !== 1 || visionMul(fx, 'cour', 'baudroie', 20) !== 1) return FAIL('effet du treuil');
      return PASS('2 renforts à 10 s, retrait quand le coût s\'arrête, Lampion caché derrière acte3, treuil : moitié de portée sur le groupe cour pendant 20 s, globes inchangés');
    }, 'Une alerte fait venir 2 renforts après 10 s ; l\'événement acte3 (arrivée de Lampion) arrête le coût et fait rentrer les renforts ; le treuil divise par deux la portée des baudroies de la cour pendant 20 s sans toucher les globes.'],

    ['Mission 1 : départs et libération', () => {
      const st = L.heroStarts, free = st.filter((/** @type {any} */ e) => !e.locked).map((/** @type {any} */ e) => e.k);
      if (free.join() !== 'seiche') return FAIL('héros libres au départ : ' + free.join(','));
      if (teamOf(L).filter(Boolean).length !== 4) return FAIL('l\'équipe n\'est pas de quatre');
      const lockLv = HERO_IDS.map((k, i) => (heroLock(L, i) ? k + ':' + heroLock(L, i)?.lv : k + ':libre')).join(' ');
      if (!/calamar:3/.test(lockLv) || !/seiche:libre/.test(lockLv)) return FAIL('verrous : ' + lockLv);
      const unlocked = new Set(free), fired = ['murene_libre', 'levier_B', 'calamar_libre'];
      const order = [];
      fired.forEach((ev) => { L.events.filter((/** @type {any} */ b) => b.ev === ev && b.do === 'unlock').forEach((/** @type {any} */ b) => { unlocked.add(b.id); order.push(b.id); }); });
      if (order.join() !== 'murene,crabe,calamar' || unlocked.size !== 4) return FAIL('libérations dans l\'ordre : ' + order.join(','));
      const closed = [hero('free', true), hero('free', true), hero('free', true), hero()];
      if (closed.filter(isFree).length !== 1) return FAIL('seul un héros devrait être libre au départ');
      return PASS('Seiche libre ; Murène, Crabe puis Calamar se libèrent sur murene_libre, levier_B, calamar_libre ; verrous : ' + lockLv);
    }, 'Seiche seule est libre au départ ; la cellule de Murène (clé), le levier du bloc B (Crabe) et la cage de Calamar libèrent les trois autres, dans cet ordre, jusqu\'à quatre héros libres.'],

    ['Mission 1 : traversée de la cour, voie basse et voie haute', () => {
      const ground = reachability(L); if (!ground.ok) return FAIL('la sortie n\'est pas atteignable à pied');
      const low = HEROES.filter((h) => h.id !== 'murene' && blocksAt({ top: 28 }, h.lvMax)).map((h) => h.id).sort().join();
      if (low !== 'calamar,crabe,seiche') return FAIL('héros de la voie basse : ' + low);
      const hi = by('murene'); if (!blocksAt({ top: 28 }, hi.lvMax)) return FAIL('la Murène peut survoler le mur de 28 m');
      if (herseTop(prop('grandeHerse'), 1) < 4 * LV_H + 0.5) return FAIL('la grande herse laisse passer le niveau 4 quand elle est fermée');
      const win = [['crabe', WINDOWS.crabe], ['seiche', WINDOWS.seiche]].map(([k, t]) => by(/** @type {string} */ (k)).speed * /** @type {number} */ (t));
      if (Math.abs(win[0] - win[1]) > 3) return FAIL('fenêtres incohérentes : ' + fr(win[0]) + ' m et ' + fr(win[1]) + ' m');
      const t = prop('treuil'); if (!t || t.who.join() !== 'murene' || t.lv !== 4) return FAIL('le treuil n\'est pas réservé à la Murène au niveau 4');
      const wins = L.events.filter((/** @type {any} */ b) => b.do === 'vision').map((/** @type {any} */ b) => b.ev + ':' + b.grp + ':' + b.f + ':' + b.t).join(' ');
      if (!/treuil:cour:0.5:20/.test(wins) || !/lampe::0.75:20/.test(wins)) return FAIL('effets de vision : ' + wins);
      return PASS('voie commune par les portes : ' + low + ' ; Murène doit aussi éviter le mur de 28 m avant le treuil ; fenêtres ' + WINDOWS.crabe + ' s (Crabe, ' + fr(win[0]) + ' m) et ' + WINDOWS.seiche + ' s (Seiche, ' + fr(win[1]) + ' m)');
    }, 'Les quatre héros doivent traverser la cour par les portes, les murs de 28 m bloquent le niveau 4 ; la Murène conserve son accès au treuil par le chemin praticable ; les fenêtres de 14 s (Crabe) et 11 s (Seiche) couvrent la même distance, à trois mètres près.'],

    ['Mission 1 : du départ à la sortie sans garde', () => {
      const m = routeClearance(L, BAGNE_ROUTE); if (m < 0.9) return FAIL('le tracé frôle un obstacle : marge ' + fr(m, 2) + ' m');
      const spec = routeClearance(L, BAGNE_ROUTE_SPEC), len = pathLength(BAGNE_ROUTE), lenSpec = pathLength(BAGNE_ROUTE_SPEC);
      if (!near(lenSpec, BAGNE_LENGTH, 1) || spec >= 0) return FAIL('le tracé de l\'annexe a changé : ' + fr(lenSpec) + ' m, marge ' + fr(spec, 2));
      const first = BAGNE_ROUTE[0], last = BAGNE_ROUTE[BAGNE_ROUTE.length - 1];
      if (Math.hypot(first[0] - L.start.x, first[1] - L.start.z) > 1 || Math.hypot(last[0] - L.objective.x, last[1] - L.objective.z) > 1) return FAIL('extrémités du tracé');
      const times = HEROES.map((h) => h.id + ' ' + fr(len / h.speed, 0) + ' s').join(', ');
      return PASS('tracé praticable de ' + fr(len) + ' m (annexe : ' + fr(lenSpec) + ' m, coupe des murs), marge ' + fr(m, 1) + ' m ; temps de marche : ' + times);
    }, 'Le tracé du départ (-82,5 ; 67,5) à la sortie (66 ; -61,5) passe par les portes avec 1 m de marge au moins ; sans garde, chaque héros l\'achève en un temps de marche calculable (longueur divisée par la vitesse).'],

    ['Mission 1 : aller-retour de fichier de chaque champ nouveau', () => {
      const clone = (/** @type {any} */ x) => JSON.parse(JSON.stringify(x)), again = (/** @type {any} */ x) => normalizeLevel(clone(x));
      if (JSON.stringify(again(L)) !== JSON.stringify(L)) return FAIL('la carte du bagne change après un aller-retour');
      const e = emptyLevel('Vide'), v = validateLevel(again(e)); if (v.errors) return FAIL('carte vide invalide');
      const added = ['props', 'heroStarts', 'spawns', 'events', 'scenes', 'alertCost', 'team'].filter((k) => k in /** @type {any} */ (again(e)));
      if (added.length) return FAIL('champs v2 écrits dans une carte vide : ' + added.join(','));
      const probes = /** @type {[string, () => boolean][]} */ ([
        ['scènes (carte-titre, caméra)', () => { const a = again({ ...e, scenes: [{ id: 'a', card: true, lines: [{ who: 'avis', text: 'x' }] }, { id: 'b', cam: [[1, 2], [3, 4]], lines: [{ who: 'seiche', text: 'y' }] }] }); return a.scenes.length === 2 && a.scenes[0].card === true && a.scenes[1].cam.length === 2; }],
        ['zones (ev, tous, héros)', () => { const a = again({ ...e, triggers: [{ t: 'msg', x: 0, z: 0, r: 5, text: 't', ev: 'ev1', all: true, hero: 'seiche' }, { t: 'win', x: 1, z: 1, r: 5, all: true }] }); return a.triggers[0].all === true && a.triggers[0].hero === 'seiche' && a.triggers[0].ev === 'ev1' && a.triggers[1].all === true; }],
        ['objets', () => { const a = again({ ...e, props: [{ id: 'p1', k: 'levier', x: 1, z: 1, who: ['seiche'], lv: 2, t: 3, ev: 'ev1', opens: ['p2'], need: 'ev0' }, { id: 'p2', k: 'herse', x: 5, z: 5, x2: 5, z2: 15, w: 2, h: 28, alert: true, full: true }] }); return a.props.length === 2 && a.props[0].opens[0] === 'p2' && a.props[0].lv === 2 && a.props[1].full === true && a.props[1].alert === true; }],
        ['départs', () => { const a = again({ ...e, heroStarts: [{ k: 'seiche', x: 1, z: 2 }, { k: 'murene', x: 3, z: 4, locked: true, lv: 3 }] }); return a.heroStarts.length === 2 && a.heroStarts[1].locked === true && a.heroStarts[1].lv === 3; }],
        ['renforts', () => { const a = again({ ...e, spawns: [{ x: 1, z: 1 }], alertCost: false, enemies: [{ k: 'baudroie', lv: 0, heading: 0, pts: [[0, 0], [5, 0]], grp: 'cour' }] }); return a.spawns.length === 1 && a.alertCost === false && a.enemies[0].grp === 'cour'; }],
        ['liaisons', () => { const a = again({ ...e, events: [{ ev: 'e1', do: 'scene', id: 's1' }, { ev: 'e2', do: 'unlock', id: 'crabe' }, { ev: 'e3', do: 'vision', grp: 'cour', f: 0.5, t: 20 }, { ev: 'e4', do: 'spawn', n: 2 }] }); return a.events.length === 4 && a.events[2].f === 0.5; }],
        ['Lampion', () => { const a = again({ ...e, npcs: [{ k: 'lampion', pts: [[3, 3]], hidden: 'acte3' }] }); return a.npcs[0].hidden === 'acte3'; }],
      ]);
      const bad = probes.filter(([, f]) => { try { return !f(); } catch (err) { return true; } }).map(([k]) => k);
      if (bad.length) return FAIL('aller-retour perdu pour : ' + bad.join(', '));
      return PASS(probes.length + ' familles de champs gardées ; une carte vide n\'en écrit aucune ; la carte du bagne est identique après relecture');
    }, 'Chaque champ nouveau (scènes, cartes-titres, caméra, zones à tous les héros, objets, départs, renforts, liaisons, Lampion) se relit identique ; une carte sans ces champs reste identique à celle d\'avant.'],

    ['Mission 1 : cartes-titres et caméra guidée', () => {
      const sc = L.scenes.find((/** @type {any} */ s) => s.id === 'P0'), p1 = L.scenes.find((/** @type {any} */ s) => s.id === 'P1');
      // P1 est une scène parlée (SCN03) ; la caméra guidée se vérifie sur une scène de démonstration
      const cam = { id: 'demo', cam: [[-70, 68], [-59, 68], [-83, 68]], lines: [{ who: null, text: 'Démonstration' }] };
      if (!sc || sceneKind(sc) !== 'card' || !p1 || sceneKind(p1) !== 'talk' || sceneKind(cam) !== 'cam') return FAIL('P0, P1 ou la démonstration mal typées');
      let c = cinemaStart(sc, { x: 0, z: 0 }), t = 0, o = { done: false, cam: null };
      while (!o.done && t < 10) { o = cinemaStep(c, 0.05, false); t += 0.05; }
      if (!near(t, CINEMA.cardT, 0.2)) return FAIL('carte-titre de ' + fr(t) + ' s');
      c = cinemaStart(sc, { x: 0, z: 0 }); if (!cinemaStep(c, 0.05, true).done) return FAIL('la carte ne se passe pas');
      c = cinemaStart(cam, { x: 0, z: 0 }); let reach = 0, tt = 0;
      while (tt < 60) { const s = cinemaStep(c, 0.05, false); tt += 0.05; if (s.cam && reach < cam.cam.length && Math.hypot(s.cam.x - cam.cam[reach][0], s.cam.z - cam.cam[reach][1]) < 0.5) reach++; if (s.done) break; }
      if (reach !== cam.cam.length) return FAIL('la caméra n\'a passé que ' + reach + ' points sur ' + cam.cam.length);
      return PASS('carte-titre de ' + fr(t) + ' s, passable ; caméra par ' + cam.cam.length + ' points dans l\'ordre en ' + fr(tt) + ' s (longueur annoncée ' + fr(sceneLength(cam)) + ' s)');
    }, 'La carte-titre dure 4 s plus ou moins 0,2 s et se passe au clavier ; la caméra guidée passe par chaque point dans l\'ordre puis la scène s\'achève.'],
  ];
}
