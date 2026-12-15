// Objets interactifs, herses, héros enfermés, sortie à quatre et filet (lot 5) : durées, refus, altitude, fermeture à l'alerte, déverrouillage, victoire, piège, éditeur.
import test from 'node:test';
import assert from 'node:assert/strict';
import { launch, settle, until } from './helpers.mjs';
import { LV_H } from '../src/rules.js';

test('en jeu : actions, refus, herses, altitude, héros enfermé, victoire à quatre, filet', { timeout: 600000 }, async (t) => {
  const { browser, page, errors } = await launch();
  const ev = (code) => page.evaluate(code);
  const step = (name, fn) => t.test(name, fn);
  const hero = (id) => ev(`__sea.HEROES.findIndex((h) => h.id === '${id}')`);
  /** Charge une carte sans gardes avec les objets, zones et liaisons donnés (code exécuté dans la page, `S` = départ), puis lance la mission. */
  const start = async (mk) => {
    await ev(`(() => { const L = JSON.parse(JSON.stringify(__sea.level)), S = L.start;
      L.enemies = []; L.sonars = []; L.npcs = []; L.objects = []; L.triggers = []; delete L.props; delete L.heroStarts; delete L.events; delete L.scenes;
      ${mk}
      __sea.loadLevel(L); __sea.game.fromEditor = true; __sea.setQ(2); })()`);
    await ev('__sea.startMission()'); await page.waitForFunction('__sea.state === "play"'); await settle(page, 0.4);
    await ev('__sea.trigState.fill(false)');
  };
  /** Pose un héros à (x, z) au niveau lvl, sans ordre ni action. */
  const put = (k, x, z, lvl = 0) => ev(`(() => { const h = __sea.HEROES[${k}]; h.target = null; h.queue = []; h.useP = null; h.act = null; h.lvl = ${lvl}; h.alt = ${lvl * LV_H}; h.lvT = 8; h.pos.set(${x}, ${z}); })()`);
  /** Ordre direct (sans contournement) : teste le blocage lui-même, pas le choix du chemin. */
  const go = (k, x, z) => ev(`(() => { const h = __sea.HEROES[${k}]; h.queue = []; h.target = new h.pos.constructor(${x}, ${z}); })()`);
  const pos = (k) => ev(`(() => { const h = __sea.HEROES[${k}]; return { x: h.pos.x, z: h.pos.y }; })()`);
  const S = () => ev('__sea.level.start');
  /** Pose un chronomètre dans la page : `a` = premier temps de jeu où la condition a est vraie, `b` = idem pour b (chaque pose a son propre objet et s'arrête seule). */
  const record = (a, b) => ev(`(() => { const r = { a: null, b: null }; window.__rec = r; __sea.probes.length = 0; const f = () => { if (r.a === null && (${a})) r.a = __sea.T; if (r.b === null && (${b})) { r.b = __sea.T; const i = __sea.probes.indexOf(f); if (i >= 0) __sea.probes.splice(i, 1); } }; __sea.probes.push(f); })()`);
  try {
    await start(`
      L.props = [
        { id: 'cage1', k: 'cage', x: S.x + 8, z: S.z - 6, who: ['crabe'], t: 4, ev: 'cage_ok' },
        { id: 'lev1', k: 'levier', x: S.x + 8, z: S.z + 6, lv: 2, opens: ['hb'], ev: 'lev_ok' },
        { id: 'hb', k: 'herse', x: S.x + 14, z: S.z - 12, x2: S.x + 14, z2: S.z + 12, w: 2, h: 28, st: 'closed' },
        { id: 'hc', k: 'herse', x: S.x + 20, z: S.z - 12, x2: S.x + 20, z2: S.z + 12, w: 2, h: 28, st: 'closed' },
        { id: 'hf', k: 'herse', x: S.x + 26, z: S.z - 12, x2: S.x + 26, z2: S.z + 12, w: 2, h: 28, st: 'closed', full: true },
        { id: 'ha', k: 'herse', x: S.x - 10, z: S.z - 12, x2: S.x - 10, z2: S.z + 12, w: 2, h: 28, st: 'open', alert: true },
        { id: 'lu', k: 'levier', x: S.x - 4, z: S.z - 8, ev: 'calamar_libre' },
        { id: 'fil1', k: 'filet', x: S.x, z: S.z + 16, ev: 'filet_leve' }
      ];
      L.heroStarts = [{ k: 'calamar', x: S.x, z: S.z - 18, locked: true, lv: 3 }];
      L.events = [{ ev: 'calamar_libre', do: 'unlock', id: 'calamar' }];
      L.triggers = [{ t: 'alarm', x: S.x + 2, z: S.z + 30, r: 4 }];`);
    const K = { crabe: await hero('crabe'), murene: await hero('murene'), seiche: await hero('seiche'), calamar: await hero('calamar') };
    const s = await S();
    const pi = (id) => ev(`__sea.props.findIndex((p) => p.d.id === '${id}')`);
    await ev('__sea.setSpeed(3)');

    await step('Calamar enfermé : grisé, non sélectionnable, sans ordre, au niveau de sa cage', async () => {
      assert.equal(await ev(`__sea.HEROES[${K.calamar}].locked`), true);
      assert.equal(await ev(`__sea.HEROES[${K.calamar}].lvl`), 3, 'cage suspendue au niveau 3');
      assert.match(await ev("[...document.querySelectorAll('.chip.locked')].map((c) => c.textContent).join('|')"), /Enfermé/);
      const before = await ev('__sea.selected');
      await ev(`__sea.select(${K.calamar})`);
      assert.equal(await ev('__sea.selected'), before, 'la sélection ne change pas');
      const p0 = await pos(K.calamar);
      await ev(`__sea.orderMove(${K.calamar}, ${p0.x + 6}, ${p0.z}, false)`); await settle(page, 1);
      const p1 = await pos(K.calamar);
      assert.ok(Math.hypot(p1.x - p0.x, p1.z - p0.z) < 0.2, 'il ne bouge pas');
    });

    await step('refus : Calamar ne peut pas forcer la cage du Crabe, Crabe ne monte pas au levier de niveau 2', async () => {
      await ev(`__sea.select(${K.murene})`);
      const cg = await pi('cage1'), lv = await pi('lev1');
      // ACT19 : vérifier le refus individuel sans délégation, puis la délégation automatique.
      await ev('__sea.opts.autoHero = false');
      await put(K.murene, s.x + 7, s.z - 6);
      assert.equal(await ev(`__sea.useProp(${K.murene}, __sea.props[${cg}])`), false, 'Murène est refusée aussi');
      assert.match(await ev("document.querySelector('#log').innerText"), /Réservé/);
      await put(K.crabe, s.x + 7, s.z + 6);
      assert.equal(await ev(`__sea.useProp(${K.crabe}, __sea.props[${lv}])`), false);
      assert.match(await ev("document.querySelector('#log').innerText"), /Trop bas : niveau 2 requis/);
      assert.equal(await ev(`__sea.HEROES[${K.crabe}].useP`), null);
      assert.equal(await ev('__sea.firedEv.has("lev_ok")'), false);
      await ev('__sea.opts.autoHero = true');
      assert.equal(await ev(`__sea.propActor(${K.murene}, __sea.props[${cg}])`), K.crabe, 'ACT19 : Crabe éligible prend le relais');
    });

    await step('Crabe force la cage en 4 s, l\'événement part à la fin', async () => {
      await ev('__sea.setSpeed(1)');
      const cg = await pi('cage1');
      await put(K.crabe, s.x + 6.8, s.z - 6);
      await record(`!!__sea.HEROES[${K.crabe}].act`, `__sea.firedEv.has('cage_ok')`);
      assert.equal(await ev(`__sea.useProp(${K.crabe}, __sea.props[${cg}])`), true);
      await until(page, 'window.__rec.b !== null', 120);
      const r = await ev('window.__rec');
      assert.ok(r.a !== null && Math.abs(r.b - r.a - 4) <= 0.15, 'durée de 4 s à une image près : ' + (r.b - r.a));
      assert.equal(await ev(`__sea.props[${cg}].st`), 'open');
      assert.equal(await ev(`__sea.HEROES[${K.crabe}].act`), null);
      await ev('__sea.setSpeed(3)');
    });

    await step('un ordre de déplacement pendant l\'action la supprime sans effet', async () => {
      const lv = await pi('lev1');
      await put(K.seiche, s.x + 7, s.z + 6, 2);
      assert.equal(await ev(`__sea.useProp(${K.seiche}, __sea.props[${lv}])`), true, 'Seiche à 12 m est acceptée');
      await settle(page, 0.8);
      assert.ok(await ev(`!!__sea.HEROES[${K.seiche}].act`), 'action en cours');
      await ev(`__sea.orderMove(${K.seiche}, ${s.x + 7}, ${s.z + 12}, false)`);
      assert.equal(await ev(`__sea.HEROES[${K.seiche}].act`), null);
      assert.equal(await ev(`__sea.HEROES[${K.seiche}].useP`), null);
      await settle(page, 3);
      assert.equal(await ev(`__sea.props[${lv}].st`), 'closed', 'le levier n\'a pas bougé');
      assert.equal(await ev('__sea.firedEv.has("lev_ok")'), false);
    });

    await step('herse du bloc B fermée : Crabe bloqué ; le levier de Seiche à 16 m l\'ouvre en 3 s', async () => {
      await put(K.crabe, s.x + 11, s.z);
      await go(K.crabe, s.x + 18, s.z); await settle(page, 3);
      assert.ok((await pos(K.crabe)).x < s.x + 14, 'Crabe reste avant la herse');
      const lv = await pi('lev1'), hb = await pi('hb');
      await put(K.seiche, s.x + 7, s.z + 6, 2);
      await ev('__sea.setSpeed(1)');
      await record(`__sea.props[${hb}].anim < 1`, `__sea.props[${hb}].anim === 0`);
      assert.equal(await ev(`__sea.useProp(${K.seiche}, __sea.props[${lv}])`), true);
      await until(page, '__sea.firedEv.has("lev_ok")', 120);
      await until(page, 'window.__rec.b !== null', 120);
      const r = await ev('window.__rec');
      assert.ok(Math.abs(r.b - r.a - 3) <= 0.2, 'la herse monte en 3 s ± 0,2 : ' + (r.b - r.a));
      assert.equal(await ev(`__sea.props[${hb}].st`), 'open');
      await ev('__sea.setSpeed(3)');
      await go(K.crabe, s.x + 17, s.z); await settle(page, 4);
      assert.ok((await pos(K.crabe)).x > s.x + 15, 'Crabe passe maintenant');
    });

    await step('Murène au niveau 4 ne survole pas une herse de 28 m', async () => {
      await put(K.murene, s.x + 17, s.z, 4);
      await go(K.murene, s.x + 33, s.z); await settle(page, 5);
      const p = await pos(K.murene);
      assert.ok(p.x < s.x + 20.5 && p.x > s.x + 18, 'bloquée avant la herse de 28 m : x = ' + (p.x - s.x));
    });

    await step('alerte : la herse la plus proche se ferme en 3 s, pas tant qu\'un héros est à moins de 2 m', async () => {
      const ha = await pi('ha');
      assert.equal(await ev(`__sea.props[${ha}].st`), 'open');
      await put(K.seiche, s.x - 8.5, s.z);
      await put(K.crabe, s.x + 2, s.z + 30);
      await ev('__sea.setSpeed(1)');
      await record(`__sea.props[${ha}].anim > 0`, `__sea.props[${ha}].anim === 1`);
      await until(page, '__sea.alarmT > 0', 120);
      await settle(page, 2.5);
      assert.equal(await ev(`__sea.props[${ha}].anim`), 0, 'Seiche à 1,5 m : la herse attend');
      assert.equal(await ev(`__sea.props[${ha}].closeReq`), true);
      await put(K.seiche, s.x + 2, s.z);
      await until(page, 'window.__rec.b !== null', 120);
      const r = await ev('window.__rec');
      assert.ok(Math.abs(r.b - r.a - 3) <= 0.2, 'fermeture en 3 s ± 0,2 : ' + (r.b - r.a));
      assert.equal(await ev(`__sea.props[${ha}].st`), 'closed');
      await ev('__sea.setSpeed(3)');
    });

    await step('retour au calme : la herse fermée par l\'alerte se rouvre 8 s plus tard', async () => {
      const ha = await pi('ha');
      await until(page, `__sea.props[${ha}].st === 'open'`, 240);
      await until(page, `__sea.props[${ha}].anim === 0`, 120);
      assert.ok(await ev('__sea.calmT') >= 8, 'au moins 8 s de calme');
    });

    await step('le levier de Crabe déverrouille Calamar dans la même image', async () => {
      const lu = await pi('lu');
      await put(K.crabe, s.x - 5.5, s.z - 8);
      await ev('__sea.setSpeed(3)');
      assert.equal(await ev(`__sea.useProp(${K.crabe}, __sea.props[${lu}])`), true);
      await until(page, '__sea.firedEv.has("calamar_libre")', 120);
      assert.equal(await ev(`__sea.HEROES[${K.calamar}].locked`), false, 'libéré au moment de l\'événement');
      await settle(page, 0.5);
      assert.equal(await ev("document.querySelectorAll('.chip.locked').length"), 0);
      await ev(`__sea.select(${K.calamar})`);
      assert.equal(await ev('__sea.selected'), K.calamar, 'sélectionnable');
    });
    assert.deepEqual(errors, [], 'aucune erreur de page : ' + errors.join(' | '));

    // victoire à quatre
    // zone de victoire loin du départ : sinon les quatre héros y sont dès le début et la partie finit avant le test
    await start(`L.triggers = [{ t: 'win', x: S.x + 40, z: S.z + 40, r: 14, all: true }];`);
    await ev('__sea.setSpeed(3)');
    await step('victoire à quatre : trois héros dedans, rien ; le quatrième, victoire ; un blessé, rien', async () => {
      for (const k of [0, 1, 2]) await put(k, s.x + 40 + 2 * k, s.z + 42);
      await put(3, s.x, s.z);
      await settle(page, 1.5);
      assert.equal(await ev('__sea.game.ended'), false, 'trois sur quatre : pas de victoire');
      assert.match(await ev("document.querySelector('#log').innerText"), /Il manque des héros/);
      await ev('(() => { const h = __sea.HEROES[2]; h.state = "wounded"; })()');
      await put(3, s.x + 38, s.z + 38);
      await settle(page, 1.5);
      assert.equal(await ev('__sea.game.ended'), false, 'un héros blessé : pas de victoire');
      await ev('(() => { const h = __sea.HEROES[2]; h.state = "free"; })()');
      // la victoire fige le temps de jeu : on attend la fin de partie, pas un écoulement de temps
      await until(page, '__sea.game.ended === true', 60);
      assert.equal(await ev('__sea.game.ended'), true, 'quatre héros libres dans la zone : victoire');
      assert.ok(await ev('__sea.firedEv.has("sortie_quatre")'));
    });
    assert.deepEqual(errors, []);

    // piège du filet
    await start(`
      L.props = [{ id: 'fil1', k: 'filet', x: S.x, z: S.z + 16, ev: 'filet_leve' }];
      L.triggers = [{ t: 'alarm', x: S.x + 2, z: S.z + 30, r: 4 }, { t: 'hurt', x: S.x + 20, z: S.z + 10, r: 4, hero: 'crabe', ev: 'filet_tombe' }];`);
    await ev('__sea.setSpeed(3)');
    await step('filet : sans alarme, rien ; après l\'alarme, Crabe est blessé sans capture ; son secours émet filet_leve', async () => {
      const c = await hero('crabe'), m = await hero('murene'), se = await hero('seiche');
      await put(c, s.x + 20, s.z + 10); await settle(page, 1);
      assert.equal(await ev(`__sea.HEROES[${c}].state`), 'free', 'avant l\'alarme, le filet ne tombe pas');
      await put(m, s.x + 2, s.z + 30); await settle(page, 1);
      assert.ok(await ev('__sea.alarmT > 0'));
      await put(m, s.x - 20, s.z - 20); await put(c, s.x + 30, s.z + 10); await settle(page, 0.3);
      await put(c, s.x + 20, s.z + 10); await settle(page, 1.5);
      assert.equal(await ev(`__sea.HEROES[${c}].state`), 'wounded');
      assert.equal(await ev(`__sea.HEROES[${c}].net`), true);
      assert.equal(await ev('__sea.attacks.length'), 0, 'pas de capture');
      assert.equal(await ev('__sea.game.captures'), 0);
      assert.ok(await ev('__sea.firedEv.has("filet_tombe")'));
      assert.ok(await ev('__sea.firedEv.has("blesse")'));
      assert.equal(await ev('__sea.firedEv.has("filet_leve")'), false);
      await put(se, s.x + 20.8, s.z + 10);
      await until(page, '__sea.firedEv.has("filet_leve")', 120);
      assert.equal(await ev(`__sea.HEROES[${c}].state`), 'free');
      assert.ok(await ev('__sea.firedEv.has("secours")'));
    });
    await step('filet : si un autre héros est déjà blessé, c\'est lui qui est dans le filet, et Crabe reste libre', async () => {
      await start(`
        L.props = [{ id: 'fil1', k: 'filet', x: S.x, z: S.z + 16, ev: 'filet_leve' }];
        L.triggers = [{ t: 'hurt', x: S.x + 20, z: S.z + 10, r: 4, hero: 'crabe' }];`);
      await ev('__sea.setSpeed(3)');
      const c = await hero('crabe'), m = await hero('murene');
      await ev(`(() => { const h = __sea.HEROES[${m}]; h.state = 'wounded'; h.rescueT = 0; })()`);
      await put(c, s.x + 20, s.z + 10); await settle(page, 1.5);
      assert.equal(await ev(`__sea.HEROES[${c}].state`), 'free');
      assert.equal(await ev(`__sea.HEROES[${m}].net`), true, 'Murène prend le rôle du héros dans le filet');
    });
    assert.deepEqual(errors, [], 'aucune erreur de page : ' + errors.join(' | '));
  } finally { await browser.close(); }
});

test('éditeur : outils Interactifs et Départ par héros, panneau, annuler, Affichage, victoire à quatre', { timeout: 600000 }, async (t) => {
  const { browser, page, errors } = await launch({ width: 1366, height: 768 });
  const ev = (code) => page.evaluate(code);
  const step = (name, fn) => t.test(name, fn);
  const wait = (ms = 600) => page.waitForTimeout(ms);
  const ED = '__sea.editor.state';
  const clickAt = async (x, z) => { const [sx, sy] = await ev(`__sea.screenAt(${x}, ${z})`); await page.mouse.click(sx, sy); await wait(); };
  const tool = async (name) => { await page.click(`#ed-left .tl:has-text("${name}")`); await wait(150); };
  try {
    await page.click('.scr.on .mb:has-text("Cartes et éditeur")'); await wait(800);
    await page.click('.scr.on button[data-tab="maps"]'); await wait(1200);
    await page.click('.scr.on button:has-text("Nouvelle carte vierge")'); await wait(2500);
    const { x: sx, z: sz } = await ev(`${ED}.L.start`);
    await step('un clic pose un levier, avec un identifiant et dans l\'Historique', async () => {
      await tool('Interactifs');
      await clickAt(sx + 12, sz - 6);
      assert.equal(await ev(`${ED}.L.props.length`), 1);
      const p = await ev(`${ED}.L.props[0]`);
      assert.equal(p.k, 'levier'); assert.ok(p.id && p.id.length <= 12);
      assert.equal(await ev(`${ED}.sel.kind`), 'prop');
      assert.match(await ev("document.querySelector('#ed-hist').innerText"), /Levier/);
    });
    await step('annuler et rétablir', async () => {
      await page.keyboard.press('Control+z'); await wait(300); assert.equal(await ev(`${ED}.L.props`), undefined, 'rien : le champ disparaît');
      await page.keyboard.press('Control+y'); await wait(300); assert.equal(await ev(`${ED}.L.props.length`), 1);
    });
    await step('héros autorisés, niveau minimal et durée se règlent à droite', async () => {
      await tool('Sélection'); await clickAt(sx + 12, sz - 6);
      assert.equal(await ev(`${ED}.sel.kind`), 'prop', 'le levier est choisi');
      await page.uncheck('#ed-right input[data-who="crabe"]'); await wait(300);
      assert.deepEqual(await ev(`${ED}.L.props[0].who`), ['murene', 'calamar', 'seiche']);
      await page.check('#ed-right input[data-who="crabe"]'); await wait(300);
      assert.equal(await ev(`${ED}.L.props[0].who`), undefined, 'les quatre : champ omis');
      assert.match(await ev("document.querySelector('#ed-right').innerText"), /Niveau minimal/);
    });
    await step('la herse demande deux clics ; les poignées la déplacent', async () => {
      await tool('Interactifs');
      await page.click('#ed-right button:has-text("Herse")'); await wait(200);
      await clickAt(sx + 20, sz - 10); assert.equal(await ev(`${ED}.L.props.length`), 1, 'un clic ne pose rien');
      await clickAt(sx + 20, sz + 10);
      assert.equal(await ev(`${ED}.L.props.length`), 2);
      const h = await ev(`${ED}.L.props[1]`); assert.equal(h.k, 'herse'); assert.ok(Math.abs(Math.hypot(h.x2 - h.x, h.z2 - h.z) - 20) < 3);
      assert.equal(h.h, 28); assert.equal(h.w, 2);
    });
    await step('Affichage : la case Interactifs masque les objets', async () => {
      assert.equal(await ev('__sea.objView.some((o) => o.cat === "prop" && o.vis)'), true);
      await ev('document.querySelector("#ed-left input[data-view=prop]").click()'); await wait(300);
      assert.equal(await ev('__sea.objView.some((o) => o.cat === "prop" && o.vis)'), false);
      await ev('document.querySelector("#ed-left input[data-view=prop]").click()'); await wait(300);
    });
    await step('Départ par héros : Calamar enfermé au niveau 3, un seul départ par héros', async () => {
      await tool('Départ par héros');
      await page.click('#ed-right button:has-text("Calamar")'); await wait(200);
      await page.check('#ed-right input[data-locked="1"]'); await wait(200);
      await clickAt(sx - 12, sz - 10);
      const a = await ev(`${ED}.L.heroStarts`);
      assert.equal(a.length, 1); assert.equal(a[0].k, 'calamar'); assert.equal(a[0].locked, true);
      await clickAt(sx - 12, sz + 8);
      assert.equal(await ev(`${ED}.L.heroStarts.length`), 1, 'le départ de Calamar est déplacé, pas dupliqué');
      assert.ok(await ev(`${ED}.L.heroStarts[0].z`) > sz, 'au nouvel endroit');
      await page.click('#ed-right button:has-text("Crabe")'); await wait(200);
      await clickAt(sx - 12, sz - 10);
      assert.equal(await ev(`${ED}.L.heroStarts.length`), 2);
    });
    await step('zone de victoire : case « Tous les héros »', async () => {
      await tool('Déclencheurs');
      await page.click('#ed-right button:has-text("Victoire")'); await wait(200);
      await page.check('#ed-right input[data-all="1"]'); await wait(200);
      await clickAt(sx + 24, sz);
      const tr = await ev(`${ED}.L.triggers.at(-1)`);
      assert.equal(tr.t, 'win'); assert.equal(tr.all, true);
    });
    assert.deepEqual(errors, [], 'aucune erreur de page : ' + errors.join(' | '));
  } finally { await browser.close(); }
});
