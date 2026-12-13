/**
 * @file Panneau de debug, outils de test et scénarios automatiques à l'intérieur du jeu.
 *
 * Rôle : donner des raccourcis pour tester (niveau d'altitude, détection, vitesse) et rejouer en un clic les vérifications
 * faites à la main sous forme de scénarios qui répondent PASS, FAIL ou SKIP.
 * Utilisé par : main.js (createDebug, fourni avec l'accès à l'état du jeu), exposé aussi dans window.__sea.runTests().
 * Comment : le panneau est un morceau de DOM construit avec dom.js ; les scénarios appellent les règles pures de rules.js
 * et lisent l'état réel du jeu (héros, gardes, caméra) sans le modifier de façon durable. Les onze scénarios de la mission 1 (DBG08) viennent de scenarios1.js
 * et écrivent leur résultat attendu sous le résultat obtenu.
 * Manipule : l'état du jeu fourni par main.js, les règles de rules.js, les scénarios de scenarios1.js, le DOM du panneau.
 */

import { el } from './dom.js';
import { LV_H, HOVER_T, RUN, MAX_LEVEL, DIFFICULTY, levelOfAlt, sphereRadius, groundReach, climb as climbRule } from './rules.js';
import { mission1Scenarios } from './scenarios1.js';

/**
 * Attend un délai en millisecondes (pour les scénarios asynchrones).
 * @param {number} ms durée
 * @returns {Promise<void>}
 */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/**
 * Deux nombres sont-ils égaux à une tolérance près ?
 * @param {number} a premier nombre
 * @param {number} b second nombre
 * @param {number} tol écart toléré
 * @returns {boolean}
 */
const near = (a, b, tol) => Math.abs(a - b) <= tol;

/**
 * Construit le panneau de debug (touche F9) : état en direct, actions sur les héros et les gardes, et les scénarios automatiques qui donnent PASS ou FAIL. Le jeu lui fournit ses fonctions et ses listes dans A.
 * @param {any} A accès au jeu : game, HEROES, ENEMIES, NPCS, QUAL, camS, T(), setSpeed, spawnGuard, seesHero, applyDifficulty, etc.
 * @returns {{toggle:(v?:boolean)=>void,update:(force?:boolean)=>void,runTests:()=>Promise<any[]>,note:(msg:string)=>void,notes:string[],open:boolean,armed:boolean,disarm:()=>void,SCENARIOS:any[]}} commandes du panneau
 */
export function createDebug(A) {
  const { game, HEROES, ENEMIES, NPCS } = A;
  const root = document.getElementById('dbg');
  const perfEl = el('pre'), simEl = el('pre'), heroEl = el('pre'), guardEl = el('pre'), testEl = el('pre'), errEl = el('pre');
  /** Erreurs consignées par la garde des étapes de simulation (TEC15) : une ligne par message, sans doublon. */
  const notes = [];
  let open = false, lastUp = 0, armedTp = false, testing = false, lastTests = [];
  const flags = { zones: true, god: false };

  /* ---------- construction de l'interface */
  const hd = el('div', 'hd', '<b>Debug</b>');
  const close = el('button', 'sb', 'Fermer'); close.addEventListener('click', () => toggle(false)); hd.appendChild(close);
  root.appendChild(hd);
  /**
   * Ajoute une section avec un titre au panneau.
   * @param {string} title titre de la section
   * @param {HTMLElement} node contenu de la section
   */
  const sec = (title, node) => { root.appendChild(el('h4', '', title)); root.appendChild(node); };
  sec('Performance', perfEl); sec('Simulation', simEl); sec('Héros', heroEl); sec('Gardes proches', guardEl); errEl.textContent = 'Aucune erreur.'; sec('Erreurs consignées', errEl);

  const tools = el('div', 'g');
  /**
   * Fabrique un bouton du panneau, qui appelle fn au clic (un interrupteur si toggle est vrai).
   * @param {string} label texte du bouton
   * @param {(b:HTMLElement)=>any} fn action
   * @param {boolean} [toggle] vrai pour un bouton qui reste enfoncé
   * @returns {HTMLElement}
   */
  const mk = (label, fn, toggle) => { const b = el('button', 'sb', label); b.addEventListener('click', () => { const r = fn(b); if (toggle) b.classList.toggle('on', !!r); }); tools.appendChild(b); return b; };
  mk('Zones : toutes', () => { flags.zones = !flags.zones; A.setAllZones(flags.zones); return flags.zones; }, true).classList.add('on');
  mk('Mode invisible', () => { game.god = !game.god; flags.god = game.god; return game.god; }, true);
  mk('Alerter tous les gardes', () => { ENEMIES.forEach((e) => { e.alert = 3; }); A.toast('Tous les gardes en alerte', true); });
  const tpBtn = mk('Téléporter au prochain clic', (b) => { armedTp = !armedTp; game.tp = armedTp; b.classList.toggle('on', armedTp); A.toast(armedTp ? 'Cliquez sur le fond marin' : 'Téléportation annulée', true); return armedTp; });
  mk('Recommencer la mission', () => { A.restart(); });
  mk('Rapport de performance', () => { A.report(); });
  sec('Outils', tools);

  // options classiques : brouillard de vision, son, mode attaque, reflets, gardes figés. Les trois premières et les reflets sont enregistrées avec les réglages.
  const optBox = el('div', 'g');
  /**
   * Fabrique un interrupteur d'option : le bouton reste enfoncé tant que l'option est active.
   * @param {string} label texte du bouton
   * @param {() => boolean} get lit l'état de l'option
   * @param {(v:boolean) => void} set change l'option
   * @returns {HTMLElement}
   */
  const mkOpt = (label, get, set) => { const b = el('button', 'sb', label); b.classList.toggle('on', !!get()); b.addEventListener('click', () => { set(!get()); b.classList.toggle('on', !!get()); }); optBox.appendChild(b); return b; };
  mkOpt('Brouillard de vision', () => game.fow, (v) => A.setOpt('fow', v));
  const atkL = el('span', '', 'Mode attaque : capture (un garde en alerte à 3 m attrape), mort (tout héros repéré est dévoré)'), atkRow = el('div', 'g');
  /** @type {[string,string][]} */ ([['off', 'Désactivé'], ['capture', 'Capture'], ['mort', 'Mort']]).forEach(([k, lab]) => {
    const b = el('button', 'sb', lab); b.dataset.attack = k; b.classList.toggle('on', game.attack === k);
    b.addEventListener('click', () => { A.setOpt('attack', k); atkRow.querySelectorAll('button').forEach((x) => x.classList.toggle('on', /** @type {HTMLElement} */ (x).dataset.attack === game.attack)); });
    atkRow.appendChild(b);
  });
  optBox.append(atkL, atkRow);
  mkOpt('Son coupé', () => A.opts.muted, (v) => A.setOpt('muted', v));
  mkOpt('Gardes figés', () => game.freeze, (v) => { game.freeze = v; });
  const diffL = el('span', '', 'Difficulté : ' + DIFFICULTY[game.diff].label + ' (' + DIFFICULTY[game.diff].note.toLowerCase() + ')'), diffRow = el('div', 'g');
  Object.keys(DIFFICULTY).forEach((k) => {
    const b = el('button', 'sb', DIFFICULTY[k].label); b.dataset.diff = k; b.classList.toggle('on', game.diff === k);
    b.addEventListener('click', () => { A.setDifficulty(k); diffRow.querySelectorAll('button').forEach((x) => x.classList.toggle('on', /** @type {HTMLElement} */ (x).dataset.diff === k)); diffL.textContent = 'Difficulté : ' + DIFFICULTY[k].label + ' (' + DIFFICULTY[k].note.toLowerCase() + ')'; A.toast('Difficulté : ' + DIFFICULTY[k].label, true); });
    diffRow.appendChild(b);
  });
  optBox.append(diffL, diffRow);
  const causL = el('span', '', 'Reflets des vagues ' + Math.round(A.opts.caus * 100) + ' %'), caus = el('input'); caus.type = 'range'; caus.min = '0'; caus.max = '100'; caus.value = String(Math.round(A.opts.caus * 100)); caus.title = 'Opacité des reflets d\'eau sur le sol';
  caus.addEventListener('input', () => { causL.textContent = 'Reflets des vagues ' + caus.value + ' %'; A.setOpt('caus', +caus.value / 100); });
  optBox.append(causL, caus); sec('Options', optBox);

  const spawn = el('div', 'g');
  const selKind = el('select'); ['baudroie', 'requin', 'homard', 'globe', 'baleine', 'tortue', 'raie', 'hippo'].forEach((k) => selKind.appendChild(new Option(k, k)));
  const selLv = el('select'); [0, 1, 2, 3, 4].forEach((l) => selLv.appendChild(new Option('niveau ' + l, String(l))));
  const bSpawn = el('button', 'sb', 'Poser près du héros'); bSpawn.addEventListener('click', () => {
    const h = HEROES[A.selected()], a = h.yaw;
    const e = A.spawnGuard(selKind.value, +selLv.value, h.pos.x + Math.sin(a) * 7, h.pos.y + Math.cos(a) * 7, a + Math.PI);
    A.toast(e.d.label + ' posé, niveau ' + e.lv, true);
  });
  const bClear = el('button', 'sb', 'Retirer les gardes posés'); bClear.addEventListener('click', () => { const n = A.removeSpawned(); A.toast(n + ' garde(s) retiré(s)', true); });
  const bEat = el('button', 'sb', 'Attaque : dévorer le héros'); bEat.addEventListener('click', () => {
    const ok = A.startEat(selKind.value, +selLv.value);
    A.toast(ok ? 'Attaque de démonstration, sans effet sur la partie' : 'Impossible : héros inactif ou attaque en cours', true);
  });
  spawn.append(selKind, selLv, bSpawn, bClear, bEat); sec('Gardes de test', spawn);
  // robustesse : arme une exception dans la prochaine attaque ou la prochaine scène, pour vérifier que le jeu continue (jamais appelé en partie)
  const fl = el('div', 'g');
  [['attack', 'Injecter une faute : attaque'], ['scene', 'Injecter une faute : scène']].forEach(([k, lab]) => { const b = el('button', 'sb', lab); b.addEventListener('click', () => { A.injectFault(k); A.toast('Faute armée : ' + k, true); }); fl.appendChild(b); });
  sec('Robustesse', fl);

  const lvl = el('div', 'g');
  const selHl = el('select'); [0, 1, 2, 3, 4].forEach((l) => selHl.appendChild(new Option('niveau ' + l, String(l))));
  const bHl = el('button', 'sb', 'Forcer le niveau du héros'); bHl.addEventListener('click', () => { const h = HEROES[A.selected()]; h.lvl = +selHl.value; h.lvT = HOVER_T; A.toast(h.name + ' forcé au niveau ' + h.lvl, true); });
  lvl.append(selHl, bHl); sec('Altitude (ignore la limite du héros)', lvl);

  // banc d'essai sonore : écouter chaque son, par ambiance, position et tension, et le mesurer sans haut parleur
  if (A.audio) {
    const au = A.audio, box = el('div', 'g'), out = el('pre');
    const selScene = el('select'); [['reef', 'Ambiance : récif'], ['cave', 'Ambiance : grotte']].forEach(([v, n]) => selScene.appendChild(new Option(n, v)));
    selScene.addEventListener('change', () => au.setScene(selScene.value));
    const POS = { centre: [0, 0, false], gauche: [-14, 0, false], droite: [14, 0, false], loin: [0, 55, false], 'derrière la roche': [10, 0, true] };
    const selPos = el('select'); Object.keys(POS).forEach((k) => selPos.appendChild(new Option('Position : ' + k, k)));
    const tens = el('input'); tens.type = 'range'; tens.min = '0'; tens.max = '100'; tens.value = '0'; tens.title = 'Tension de la musique';
    const tl = el('span', '', 'Tension 0 %'); tens.addEventListener('input', () => { tl.textContent = 'Tension ' + tens.value + ' %'; A.audioTension = +tens.value / 100; au.update({ tension: A.audioTension }, 1e9 + performance.now()); });
    box.append(selScene, selPos, tl, tens);
    const names = au.names();
    for (const [fam, list] of Object.entries(names)) {
      box.appendChild(el('div', 'tip', fam));
      list.forEach((n) => {
        const b = el('button', 'sb', n);
        b.addEventListener('click', () => {
          au.unlock(); const [dx, dz, occ] = POS[selPos.value];
          if (fam === 'monde') { au.setListener(0, 0, 0); au.emit(n, dx, dz, { occ }); } else au.play(n, n === 'pluck' ? { f: 587 } : undefined);
        });
        box.appendChild(b);
      });
    }
    const bMeas = el('button', 'sb', 'Mesurer tous les sons (hors ligne)');
    bMeas.addEventListener('click', async () => {
      out.textContent = 'Mesure en cours';
      const rows = [], db = (v) => (v > 0 ? (20 * Math.log10(v)).toFixed(1) : '-inf');
      try {
        for (const sc of ['reef', 'cave']) { const r = await au.render({ scene: sc, seconds: 6, tension: 0 }); rows.push('ambiance ' + sc + ' : efficace ' + db(r.rms) + ' dB, crête ' + db(r.peak) + ' dB'); }
        for (const [fam, list] of Object.entries(names)) for (const n of list) { const r = await au.render({ sound: n, solo: true, seconds: 3, scene: 'cave' }); rows.push(fam + ' ' + n + ' : crête ' + db(r.peak) + ' dB, efficace ' + db(r.rms) + ' dB' + (r.clipped ? ', SATURÉ' : '') + (r.peak < 0.005 ? ', MUET' : '')); }
        out.textContent = rows.join('\n');
      } catch (e) { out.textContent = 'Mesure impossible : ' + e; }
    });
    box.appendChild(bMeas); sec('Sons (banc d\'essai)', box); root.appendChild(out);
  }

  const run = el('div', 'g');
  const bRun = el('button', 'sb', 'Lancer les tests automatiques'); bRun.addEventListener('click', () => runTests());
  const bCopy = el('button', 'sb', 'Copier'); bCopy.addEventListener('click', () => { try { navigator.clipboard.writeText(testEl.textContent).then(() => { bCopy.textContent = 'Copié'; }, () => { bCopy.textContent = 'Copie refusée'; }); } catch (e) { bCopy.textContent = 'Copie refusée'; } });
  run.append(bRun, bCopy); sec('Scénarios', run); root.appendChild(testEl);
  testEl.textContent = 'Aucun test lancé.';

  /**
   * Ouvre ou ferme le panneau de debug ; en le fermant, désarme la téléportation.
   * @param {boolean} [v] état voulu, bascule si absent
   */
  function toggle(v) {
    open = v === undefined ? !open : v; root.classList.toggle('on', open);
    if (!open && armedTp) { armedTp = false; game.tp = false; }
    if (open) update(true);
  }
  /**
   * Nombre avec une décimale.
   * @param {number} v valeur
   * @returns {string}
   */
  const f1 = (v) => v.toFixed(1);
  /**
   * Rafraîchit le texte d'état en direct (au plus tous les quatre dixièmes de seconde, sauf si force).
   * @param {boolean} [force] vrai pour rafraîchir sans attendre
   */
  function update(force) {
    if (!open) return; const now = performance.now(); if (!force && now - lastUp < 250) return; lastUp = now;
    const i = A.info(), q = A.QUAL[A.qi()];
    diffRow.querySelectorAll('button').forEach((x) => x.classList.toggle('on', /** @type {HTMLElement} */ (x).dataset.diff === game.diff)); diffL.textContent = 'Difficulté : ' + DIFFICULTY[game.diff].label + ' (' + DIFFICULTY[game.diff].note.toLowerCase() + ')';
    perfEl.textContent = ['Images par seconde : ' + Math.round(i.fps) + ' (' + f1(i.ms) + ' ms)', 'Triangles : ' + Math.round(i.triangles / 1000) + ' k · appels : ' + i.calls, 'Qualité : ' + q.name + ' · ' + i.w + 'x' + i.h + ' · densité ' + i.pr.toFixed(1), 'GPU : ' + i.gpu].join('\n');
    const cones = ENEMIES.filter((e) => e.fan).length, sph = ENEMIES.filter((e) => e.zone).length, son = ENEMIES.filter((e) => e.kind === 'meduse').length, posed = ENEMIES.filter((e) => e.spawned).length;
    simEl.textContent = ['État : ' + game.state + (game.screen ? ' (' + game.screen + ')' : '') + ' · vitesse ' + A.speedIdx(), 'Temps de jeu : ' + f1(game.time) + ' s · alertes : ' + game.alerts, 'Difficulté : ' + game.diff + ' · vision x' + game.vision,
      'Gardes : ' + cones + ' cônes, ' + sph + ' sphères, ' + son + ' sonars, ' + posed + ' posés', 'PNJ : ' + NPCS.length + ' · héros actifs : ' + HEROES.filter((h) => h.active).length,
      'Caméra : ' + Math.round(A.camS.tx) + ', ' + Math.round(A.camS.tz) + ' · distance ' + Math.round(A.camS.dist), 'Invisible : ' + (game.god ? 'oui' : 'non')].join('\n');
    heroEl.textContent = HEROES.map((h, k) => (k === A.selected() ? '>' : ' ') + h.name.padEnd(8) + (h.active ? 'N' + h.lvl + '/' + h.lvMax : 'absent').padEnd(7) + 'alt ' + f1(h.alt).padStart(4) + (h.camo ? ' camo' : h.seenT > 0 ? ' VU  ' : h.target ? (h.run ? ' cours' : ' marche') : ' arret').padEnd(8) + ' ' + Math.round(h.pos.x) + ',' + Math.round(h.pos.y)).join('\n');
    const sh = HEROES[A.selected()];
    const list = ENEMIES.filter((e) => e.kind !== 'meduse').map((e) => ({ e, d: Math.hypot(e.x - sh.pos.x, e.z - sh.pos.y) })).sort((a, b) => a.d - b.d).slice(0, 6);
    guardEl.textContent = list.map(({ e, d }) => (e.d.label.slice(0, 10)).padEnd(11) + ('N' + e.lv).padEnd(4) + (e.fan ? 'cône   ' : 'sphère ') + (Math.round(d) + ' m').padEnd(6) + (e.alert > 0 ? ' ALERTE' : '') + (e.spawned ? ' posé' : '')).join('\n') || 'Aucun';
  }

  /**
   * Attend que le temps de jeu avance de sec secondes ; échoue si le jeu est bloqué plus de cap millisecondes réelles.
   * @param {number} sec secondes de jeu à attendre
   * @param {number} [cap] délai réel maximal en millisecondes
   * @returns {Promise<void>}
   */
  function waitSim(sec, cap = 25000) {
    return new Promise((res, rej) => {
      const t0 = A.T(), r0 = performance.now();
      /** Vérifie à chaque image si le temps de jeu voulu est écoulé, sinon réessaie ; échoue si la limite de temps réel est dépassée. */
      const chk = () => { if (A.T() - t0 >= sec) res(); else if (performance.now() - r0 > cap) rej(new Error('temps de jeu bloqué')); else requestAnimationFrame(chk); };
      chk();
    });
  }
  /**
   * Héros factice pour les tests de géométrie : position, altitude et camouflage sans passer par le jeu.
   * @param {number} lv niveau d'altitude
   * @param {number} x position
   * @param {number} z position
   * @param {boolean} [camo] vrai si camouflé
   * @returns {any}
   */
  const fake = (lv, x, z, camo = false) => ({ active: true, camo, alt: lv * LV_H, pos: { x, y: z }, g: { position: { y: lv * LV_H } } });
  /**
   * Fabriques de résultat de scénario : PASS (réussi), FAIL (échoué) et SKIP (ignoré), chacune avec un détail affiché.
   * @param {string} [d] détail affiché
   * @returns {{status:string,detail:string}}
   */
  const PASS = (d) => ({ status: 'pass', detail: d || '' }), FAIL = (d) => ({ status: 'fail', detail: d || '' }), SKIP = (d) => ({ status: 'skip', detail: d || '' });

  /**
   * Garde posé à l'origine, tourné vers +z (cap 0), pour des tests de géométrie pure.
   * @param {string} kind espèce
   * @param {number} lv niveau d'altitude
   * @returns {any}
   */
  const guardAt = (kind, lv) => { const e = A.spawnGuard(kind, lv, 0, 0, 0); e.x = 0; e.z = 0; e.yaw = 0; e.heading = 0; return e; };
  /**
   * Le garde voit-il ce héros, d'après la règle commune du jeu (rules.js) ?
   * @param {any} e garde
   * @param {any} h héros
   * @returns {boolean}
   */
  const sees = (e, h) => A.seesHero(e, h, e.lv * LV_H);

  /** @type {[string, () => any, string?][]} */
  const SCENARIOS = [
    ['Cône niveau 0 : voit le niveau 0, ignore le niveau 1', () => {
      const e = guardAt('baudroie', 0);
      if (!sees(e, fake(0, 0, 5))) return FAIL('héros au sol à 5 m non vu');
      if (sees(e, fake(1, 0, 5))) return FAIL('héros au niveau 1 vu par un cône de niveau 0');
      return PASS();
    }],
    ['Cône niveau 1 : voit les niveaux 0 et 1, ignore le niveau 2', () => {
      const e = guardAt('requin', 1); const z = 12;
      if (!sees(e, fake(0, 0, z))) return FAIL('niveau 0 non vu');
      if (!sees(e, fake(1, 0, z))) return FAIL('niveau 1 non vu');
      if (sees(e, fake(2, 0, z))) return FAIL('niveau 2 vu par un cône de niveau 1');
      return PASS();
    }],
    ['Cône : hors portée, hors angle et derrière le garde, pas vu', () => {
      const e = guardAt('baudroie', 0), r = e.fan.range, a = e.d.ahead; // le cône part de a mètres devant le garde
      if (sees(e, fake(0, 0, a + r + 1))) return FAIL('vu au delà de la portée');
      if (sees(e, fake(0, 0, -4))) return FAIL('vu derrière le garde');
      if (sees(e, fake(0, 6, a + 3))) return FAIL('vu hors de l\'angle');
      if (!sees(e, fake(0, 0, a + r - 1))) return FAIL('non vu juste dans la portée');
      return PASS('portée ' + r.toFixed(1));
    }],
    ['Sphères niveaux 2, 3 et 4 : portée au sol conforme au calcul', () => {
      const out = [];
      for (const lv of [2, 3, 4]) {
        const e = guardAt('globe', lv), rad = e.zone.rad, reach = groundReach(rad, lv);
        if (rad < lv * LV_H + 4 - 1e-9) return FAIL('rayon trop court au niveau ' + lv);
        if (reach > 0.5) {
          if (!sees(e, fake(0, reach - 0.4, 0))) return FAIL('niveau ' + lv + ' : non vu juste dans la portée au sol');
          if (sees(e, fake(0, reach + 0.4, 0))) return FAIL('niveau ' + lv + ' : vu juste hors de la portée au sol');
        }
        if (!sees(e, fake(lv, rad - 0.5, 0))) return FAIL('niveau ' + lv + ' : non vu à la même altitude');
        out.push('N' + lv + ' rayon ' + rad.toFixed(1) + ' sol ' + reach.toFixed(1));
      }
      return PASS(out.join(' · '));
    }],
    ['Sphère : un héros camouflé n\'est pas vu', () => {
      const e = guardAt('globe', 3);
      if (sees(e, fake(3, 3, 0, true))) return FAIL('héros camouflé vu à 3 m');
      if (!sees(e, fake(3, 3, 0, false))) return FAIL('même héros non camouflé non vu');
      if (!sees(e, fake(3, 1, 0, true))) return FAIL('héros camouflé à moins de 2 m non vu');
      return PASS();
    }],
    ['Mode invisible : plus aucune détection', () => {
      const e = guardAt('baudroie', 0), save = game.god;
      game.god = true; const a = sees(e, fake(0, 0, 4)); game.god = save;
      return a ? FAIL('héros vu en mode invisible') : PASS();
    }],
    ['Difficulté : portées multipliées (facile, normal, difficile)', () => {
      const ec = guardAt('baudroie', 0), es = guardAt('globe', 3), save = game.diff, out = [];
      for (const k of ['facile', 'normal', 'difficile']) {
        A.applyDifficulty(k); const v = DIFFICULTY[k].vision;
        if (!near(ec.fan.range, ec.d.range * v, 1e-6)) return FAIL(k + ' : portée du cône ' + ec.fan.range);
        if (!near(es.zone.rad, sphereRadius(es.base, 3, v), 1e-6)) return FAIL(k + ' : rayon de la sphère ' + es.zone.rad);
        out.push(k + ' ' + ec.fan.range.toFixed(1) + ' / ' + es.zone.rad.toFixed(1));
      }
      A.applyDifficulty(save); return PASS(out.join(' · '));
    }],
    ['Limites d\'altitude : Murène 4, Calamar 3, Seiche 2, Crabe 1', () => {
      const want = { murene: 4, calamar: 3, seiche: 2, crabe: 1 };
      for (const h of HEROES) { if (h.lvMax !== want[h.id]) return FAIL(h.name + ' : limite ' + h.lvMax); if (!!h.fish !== (h.id === 'murene')) return FAIL(h.name + ' : statut poisson inattendu'); }
      for (const h of HEROES) { let l = 0; for (let k = 0; k < 8; k++) l = climbRule(l, h.lvMax).lvl; if (l !== h.lvMax) return FAIL('règle de montée de ' + h.name); }
      return PASS('seule la Murène est poisson');
    }],
    ['Touches de montée et de descente : jamais au delà de la limite', () => {
      const act = HEROES.filter((h) => h.active); if (!act.length) return SKIP('aucun héros actif');
      for (const h of act) {
        const i = HEROES.indexOf(h); h.lvl = 0;
        for (let k = 0; k < h.lvMax + 3; k++) A.climb(i);
        if (h.lvl !== h.lvMax) return FAIL(h.name + ' : niveau ' + h.lvl + ' au lieu de ' + h.lvMax);
        A.dive(i); if (h.lvl !== 0) return FAIL(h.name + ' : redescente refusée');
      }
      return PASS(act.length + ' héros');
    }],
    ['Redescente automatique, sauf pour la Murène', async () => {
      const out = []; const h = HEROES.find((x) => x.active && !x.fish), f = HEROES.find((x) => x.active && x.fish);
      if (!h && !f) return SKIP('aucun héros actif');
      if (h) { h.lvl = 1; h.lvT = 0.3; await waitSim(0.7); if (h.lvl !== 0) return FAIL(h.name + ' reste en altitude'); out.push(h.name + ' redescend'); }
      if (f) { f.lvl = 2; f.lvT = 0.3; await waitSim(0.7); const ok = f.lvl === 2; f.lvl = 0; if (!ok) return FAIL('la Murène redescend seule'); out.push('Murène reste'); }
      return PASS(out.join(' · '));
    }],
    ['Marche et course : vitesses conformes, rapport 1,8', async () => {
      const i = HEROES.findIndex((x) => x.active); if (i < 0) return SKIP('aucun héros actif');
      const h = HEROES[i]; let best = null, bc = -1;
      for (let k = 0; k < 8; k++) { // direction la plus dégagée
        const a = k * Math.PI / 4; let c = 99;
        for (let t = 2; t <= 16; t += 2) A.obstacles.forEach((o) => { c = Math.min(c, Math.hypot(h.pos.x + Math.sin(a) * t - o.x, h.pos.y + Math.cos(a) * t - o.z) - o.r - 0.8); });
        if (c > bc) { bc = c; best = a; }
      }
      if (bc < 0.5) return SKIP('aucune direction dégagée');
      const x0 = h.pos.x, z0 = h.pos.y, dx = Math.sin(best), dz = Math.cos(best), sp = [];
      for (const rn of [false, true]) {
        h.pos.x = x0; h.pos.y = z0; A.orderMove(i, x0 + dx * 16, z0 + dz * 16, rn); const t0 = A.T(); await waitSim(0.8);
        sp.push(Math.hypot(h.pos.x - x0, h.pos.y - z0) / (A.T() - t0)); h.target = null; h.run = false;
      }
      h.pos.x = x0; h.pos.y = z0;
      if (!near(sp[0], h.speed, h.speed * 0.08)) return FAIL('marche ' + sp[0].toFixed(2) + ' au lieu de ' + h.speed);
      if (!near(sp[1] / sp[0], RUN, 0.15)) return FAIL('rapport course sur marche ' + (sp[1] / sp[0]).toFixed(2));
      return PASS('marche ' + sp[0].toFixed(2) + ' · course ' + sp[1].toFixed(2));
    }],
    ['Seiche : immobile elle n\'est pas vue, en mouvement elle l\'est', async () => {
      const i = HEROES.findIndex((x) => x.id === 'seiche' && x.active); if (i < 0) return SKIP('Seiche absente de l\'équipe');
      const h = HEROES[i], a = 0.8, gx = h.pos.x + Math.sin(a) * 4, gz = h.pos.y + Math.cos(a) * 4;
      h.target = null; h.lvl = 0; h.seenT = 0;
      const e = A.spawnGuard('globe', 0, gx, gz, a + Math.PI, { amp: 0.01 }); e.yaw = e.heading = a + Math.PI;
      // les autres héros, tout près, peuvent être vus et feraient monter la jauge : seule la Seiche compte, les autres sont mis de côté le temps du test
      const others = HEROES.filter((x, k) => k !== i && x.active); others.forEach((o) => { o.active = false; });
      try {
        await waitSim(0.9);
        if (!h.camo) return FAIL('la Seiche immobile n\'est pas camouflée');
        if (A.seesHero(e, h, 0) || e.gauge > 0) return FAIL('un garde voit la Seiche camouflée');
        const sx = Math.cos(a), sz = -Math.sin(a), x0 = h.pos.x, z0 = h.pos.y;
        A.orderMove(i, x0 + sx * 2.5, z0 + sz * 2.5, false); await waitSim(0.5);
        const seen = A.seesHero(e, h, 0); h.target = null; h.pos.x = x0; h.pos.y = z0;
        return seen ? PASS() : FAIL('la Seiche en mouvement n\'est pas vue');
      } finally { others.forEach((o) => { o.active = true; }); }
    }],
    ['Pause : le temps de jeu est gelé', async () => {
      const prev = A.speedIdx(); A.setSpeed(0); const t0 = A.T(); await sleep(350); const t1 = A.T(); A.setSpeed(prev || 1);
      return near(t0, t1, 1e-9) ? PASS() : FAIL('le temps a avancé de ' + (t1 - t0).toFixed(3));
    }],
    ['Zoom : bornes 22 et 190', () => {
      const d0 = A.camS.dist; for (let k = 0; k < 40; k++) A.zoomBy(0.8); const lo = A.camS.dist; for (let k = 0; k < 60; k++) A.zoomBy(1.25); const hi = A.camS.dist; A.camS.dist = d0;
      return near(lo, 22, 1e-6) && near(hi, 190, 1e-6) ? PASS() : FAIL('bornes ' + lo + ' et ' + hi);
    }],
    ['Niveaux de hauteur : arrondi et plafond', () => {
      const ok = levelOfAlt(0) === 0 && levelOfAlt(LV_H * 1.4) === 1 && levelOfAlt(LV_H * 1.6) === 2 && levelOfAlt(99) === MAX_LEVEL;
      return ok ? PASS() : FAIL('arrondi inattendu');
    }],
    // DBG08 : scénarios de la mission 1 (règles pures de scenarios1.js, avec les valeurs d'origine des héros)
    ...mission1Scenarios(HEROES.map((h) => ({ id: h.id, speed: h.def.speed, lvMax: h.def.lvMax }))),
  ];

  /**
   * Lance les scénarios l'un après l'autre : état sauvegardé avant, restauré après, résultat PASS, FAIL ou SKIP pour chacun. Appelée par le bouton du panneau et par window.__sea.runTests.
   * @returns {Promise<{name:string,status:string,detail:string,want:string}[]>}
   */
  async function runTests() {
    if (testing) return lastTests; testing = true; bRun.disabled = true;
    if (game.state !== 'play') A.start();
    const saved = HEROES.map((h) => ({ x: h.pos.x, y: h.pos.y, lvl: h.lvl, lvT: h.lvT, alt: h.alt, yaw: h.yaw, target: h.target, run: h.run }));
    const sp = A.speedIdx(), god = game.god, diff = game.diff, dist = A.camS.dist, alerts = game.alerts;
    A.setSpeed(1); game.god = false; A.applyDifficulty('normal');
    const res = []; testEl.textContent = 'Tests en cours (' + SCENARIOS.length + ')';
    for (const [name, fn, want] of SCENARIOS) {
      let r; try { r = await fn(); } catch (err) { const e = /** @type {any} */ (err); r = FAIL('erreur : ' + (e && e.message ? e.message : e)); }
      A.removeSpawned(); res.push({ name, ...r, want: want || '' });
      testEl.innerHTML = res.map((x) => '<span class="' + (x.status === 'fail' ? 'fail' : 'pass') + '">' + (x.status === 'pass' ? 'PASS' : x.status === 'fail' ? 'FAIL' : 'SKIP') + '</span> ' + x.name + (x.detail ? '\n       ' + x.detail : '') + (x.want ? '\n       attendu : ' + x.want : '')).join('\n');
    }
    HEROES.forEach((h, k) => { const s = saved[k]; h.pos.x = s.x; h.pos.y = s.y; h.lvl = s.lvl; h.lvT = s.lvT; h.alt = s.alt; h.yaw = s.yaw; h.target = s.target; h.run = s.run; });
    game.god = god; game.alerts = alerts; A.applyDifficulty(diff); A.setSpeed(sp); A.camS.dist = dist;
    const nf = res.filter((r) => r.status === 'fail').length, ns = res.filter((r) => r.status === 'skip').length;
    testEl.innerHTML += '\n\n' + (nf ? '<span class="fail">' + nf + ' échec(s)</span>' : '<span class="pass">Tout est conforme</span>') + ' : ' + res.length + ' scénarios, ' + ns + ' ignoré(s)';
    lastTests = res; testing = false; bRun.disabled = false; return res;
  }

  /**
   * Consigne une erreur ou un refus dans le panneau (une seule ligne par message).
   * @param {string} msg texte consigné
   */
  function note(msg) { if (notes.includes(msg)) return; notes.push(msg); if (notes.length > 12) notes.shift(); errEl.textContent = notes.join('\n'); }
  return { toggle, update, runTests, note, get notes() { return notes; }, get open() { return open; }, get armed() { return armedTp; }, disarm() { armedTp = false; game.tp = false; tpBtn.classList.remove('on'); }, SCENARIOS };
}
