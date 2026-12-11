// Sauvegardes de partie (dix emplacements et sauvegarde rapide) et déplacement de la caméra aux flèches du clavier.
import test from 'node:test';
import assert from 'node:assert/strict';
import { launch, settle } from './helpers.mjs';

test('sauvegarder, charger, emplacements, sauvegarde rapide, flèches de la caméra', { timeout: 900000 }, async (t) => {
  const { browser, page, errors } = await launch({ width: 1100, height: 700 });
  const ev = (code) => page.evaluate(code);
  const step = (name, fn) => t.test(name, fn);
  const wait = (ms = 400) => page.waitForTimeout(ms);
  const stored = () => ev("JSON.parse(localStorage.getItem('sls.saves') || '{}')");
  /** Photographie ce qui compte pour la comparaison avant et après chargement. */
  const state = () => ev(`(() => { const s = __sea; return { time: s.game.time, alerts: s.game.alerts, sel: s.HEROES.findIndex((h) => h.chip.classList.contains('on')),
    heroes: s.HEROES.map((h) => ({ a: h.active, d: h.dead, x: h.pos.x, z: h.pos.y, lvl: h.lvl, run: h.run, t: !!h.target })),
    enemies: s.ENEMIES.filter((e) => !e.spawned).map((e) => [e.kind, e.x, e.z, e.alert]), npcs: s.NPCS.map((n) => [n.li, n.x, n.z]), cam: [s.camS.tx, s.camS.tz, s.camS.dist] }; })()`);
  const near = (a, b, m) => assert.ok(Math.abs(a - b) < 0.02, m + ' : ' + a + ' contre ' + b);
  try {
    await step('flèches : la caméra se déplace en jeu, pas en pause, et s\'arrête au relâchement', async () => {
      await ev('__sea.startMission()'); await wait(600);
      const c0 = await ev('[__sea.camS.tx, __sea.camS.tz]');
      await page.keyboard.down('ArrowRight'); await wait(700); await page.keyboard.up('ArrowRight');
      const c1 = await ev('[__sea.camS.tx, __sea.camS.tz]');
      assert.ok(Math.hypot(c1[0] - c0[0], c1[1] - c0[1]) > 1, 'la vue a bougé : ' + c0 + ' puis ' + c1);
      await wait(400); const c2 = await ev('[__sea.camS.tx, __sea.camS.tz]');
      assert.deepEqual(c2, c1, 'elle s\'arrête quand on relâche');
      await page.keyboard.down('ArrowUp'); await wait(400); await page.keyboard.up('ArrowUp');
      const c3 = await ev('[__sea.camS.tx, __sea.camS.tz]'); assert.ok(Math.hypot(c3[0] - c2[0], c3[1] - c2[1]) > 0.5, 'haut aussi');
      await ev('__sea.pause()'); await wait(300);
      await page.keyboard.down('ArrowLeft'); await wait(400); await page.keyboard.up('ArrowLeft');
      assert.deepEqual(await ev('[__sea.camS.tx, __sea.camS.tz]'), c3, 'rien en pause');
      await ev('__sea.resume()');
    });

    await step('sauvegarde rapide F6 puis chargement rapide F7 : tout est restitué', async () => {
      await ev('__sea.setSpeed(2)');
      await ev('__sea.orderMove(0, __sea.HEROES[0].pos.x + 7, __sea.HEROES[0].pos.y + 4, true); __sea.orderMove(2, __sea.HEROES[2].pos.x - 5, __sea.HEROES[2].pos.y + 3, false); __sea.climb(0)');
      await ev('__sea.HEROES[1].dead = true'); await settle(page, 1.5);
      await ev('__sea.select(2)'); await ev('__sea.setSpeed(0)'); await wait(300);
      const before = await state();
      await page.keyboard.press('F6'); await wait(700);
      const s = (await stored()).q; assert.ok(s, 'enregistré'); assert.equal(s.v, 1); assert.ok(s.thumb.startsWith('data:image/jpeg;base64,'), 'vignette prise à l\'image suivante'); assert.ok(s.thumb.length < 40000);
      assert.equal(s.heroes[1].d, true); assert.equal(s.sel, 2);
      // la partie continue et change
      await ev('__sea.setSpeed(3)'); await ev('__sea.orderMove(0, __sea.HEROES[0].pos.x - 12, __sea.HEROES[0].pos.y, true); __sea.game.alerts = 9; __sea.select(0)'); await settle(page, 2.5);
      await page.keyboard.down('ArrowLeft'); await wait(300); await page.keyboard.up('ArrowLeft');
      await page.keyboard.press('F7'); await wait(600);
      assert.equal(await ev('__sea.state'), 'play');
      const after = await state();
      near(after.time, before.time, 'temps'); assert.equal(after.alerts, before.alerts); assert.equal(after.sel, before.sel, 'héros sélectionné');
      after.heroes.forEach((h, i) => { const b = before.heroes[i]; assert.equal(h.a, b.a, 'actif ' + i); assert.equal(h.d, b.d, 'mort ' + i); near(h.x, b.x, 'x héros ' + i); near(h.z, b.z, 'z héros ' + i); assert.equal(h.lvl, b.lvl, 'niveau ' + i); assert.equal(h.t, b.t, 'cible ' + i); });
      assert.equal(await ev('__sea.speedIdx'), 0, 'vitesse restituée (pause)');
      assert.equal(after.enemies.length, before.enemies.length);
      after.enemies.forEach((e, i) => { assert.equal(e[0], before.enemies[i][0]); near(e[1], before.enemies[i][1], 'x garde ' + i); near(e[2], before.enemies[i][2], 'z garde ' + i); });
      after.npcs.forEach((n, i) => { near(n[1], before.npcs[i][1], 'x PNJ ' + i); near(n[2], before.npcs[i][2], 'z PNJ ' + i); });
      near(after.cam[0], before.cam[0], 'caméra x'); near(after.cam[2], before.cam[2], 'zoom');
      await ev('__sea.setSpeed(1)'); await settle(page, 1); assert.ok(await ev('__sea.game.time') > before.time, 'le temps repart');
    });

    await step('l\'écran des sauvegardes depuis la pause : onze emplacements, écraser et supprimer en deux temps', async () => {
      await ev('__sea.setSpeed(1); __sea.pause()'); await wait(300);
      await page.click('#s-pause .mb:has-text("Sauvegarder et charger")'); await wait(300);
      assert.equal(await ev('document.querySelectorAll("#s-saves .svrow").length'), 11);
      assert.equal(await ev('document.querySelector("#s-saves .svrow[data-slot=q] .svLoad").disabled'), false, 'la rapide est pleine');
      assert.equal(await ev('document.querySelector("#s-saves .svrow[data-slot=\'1\'] .svLoad").disabled'), true, 'emplacement vide');
      assert.match(await ev('document.querySelector("#s-saves .svrow[data-slot=\'1\'] .svtx").textContent'), /Vide/);
      await page.click('#s-saves .svrow[data-slot="3"] .svSave'); await wait(700);
      assert.ok((await stored())['3'], 'emplacement 3 rempli');
      assert.match(await ev('document.querySelector("#s-saves .svrow[data-slot=\'3\'] .svtx").textContent'), /Grand récif/);
      assert.equal(await ev('!!document.querySelector("#s-saves .svrow[data-slot=\'3\'] img.svth")'), true, 'vignette affichée');
      const t1 = (await stored())['3'].t;
      await page.click('#s-saves .svrow[data-slot="3"] .svSave'); await wait(200);
      assert.equal((await stored())['3'].t, t1, 'premier clic : demande de confirmation seulement');
      assert.match(await ev('document.querySelector("#s-saves .svrow[data-slot=\'3\'] .svSave").textContent'), /Écraser/);
      await wait(1100); await page.click('#s-saves .svrow[data-slot="3"] .svSave'); await wait(500);
      assert.ok((await stored())['3'].t > t1, 'second clic : écrasé');
      await page.click('#s-saves .svrow[data-slot="3"] .svDel'); await wait(200);
      assert.ok((await stored())['3'], 'pas encore supprimé');
      await page.click('#s-saves .svrow[data-slot="3"] .svDel'); await wait(200);
      assert.equal((await stored())['3'], undefined, 'supprimé après confirmation');
      await page.keyboard.press('Escape'); await wait(300);
      assert.equal(await ev('__sea.game.screen'), 'pause', 'Échap revient à la pause');
    });

    await step('dix emplacements pleins, charger l\'un d\'eux depuis la pause', async () => {
      for (let i = 1; i <= 10; i++) { await ev(`__sea.game.time = ${100 + i}; __sea.saveGame('${i}')`); await wait(150); }
      await wait(500);
      const all = await stored(); assert.equal(Object.keys(all).length, 11);
      assert.equal(Math.round(all['7'].time), 107);
      await page.click('#s-pause .mb:has-text("Sauvegarder et charger")'); await wait(300);
      await page.click('#s-saves .svrow[data-slot="7"] .svLoad'); await wait(500);
      assert.equal(await ev('__sea.state'), 'play'); assert.ok(Math.abs(await ev('__sea.game.time') - 107) < 1.5);
    });

    await step('depuis le titre : Continuer charge la plus récente, Charger une partie ouvre la liste', async () => {
      await ev('__sea.toMenu()'); await wait(500);
      assert.equal(await ev('[...document.querySelectorAll("#s-menu .mb")].find((b) => b.textContent.startsWith("Continuer")).disabled'), false);
      assert.match(await ev('[...document.querySelectorAll("#s-menu .mb")].find((b) => b.textContent.startsWith("Continuer")).querySelector("i").textContent'), /Grand récif/);
      await page.click('#s-menu .mb:has-text("Charger une partie")'); await wait(300);
      assert.equal(await ev('document.querySelector("#s-saves .svrow[data-slot=\'2\'] .svSave").disabled'), true, 'on ne sauvegarde pas depuis le titre');
      await page.click('#s-saves .svrow[data-slot="4"] .svLoad'); await wait(500);
      assert.equal(await ev('__sea.state'), 'play'); assert.ok(Math.abs(await ev('__sea.game.time') - 104) < 1.5);
      await ev('__sea.toMenu()'); await wait(400);
      await page.click('#s-menu .mb:has-text("Continuer")'); await wait(500);
      assert.equal(await ev('__sea.state'), 'play'); assert.ok(Math.abs(await ev('__sea.game.time') - 110) < 1.5, 'la dernière écrite est le 10');
    });

    await step('une carte générée et un niveau venu de l\'éditeur reviennent à l\'identique', async () => {
      await ev('__sea.toMenu()'); await wait(300);
      await ev('__sea.game.sel.level = "gen"; __sea.game.sel.gen = { ...__sea.game.sel.gen, seed: 7, size: "S" }'); await ev('__sea.startMission()'); await wait(600);
      const n = await ev('__sea.ENEMIES.length'), seed = await ev('__sea.level.seed');
      await ev('__sea.saveGame("1")'); await wait(400);
      assert.equal((await stored())['1'].level.kind, 'gen');
      await ev('__sea.toMenu()'); await ev('__sea.game.sel.level = "grotte"'); await wait(300);
      await ev('__sea.loadGame("1")'); await wait(800);
      assert.equal(await ev('__sea.state'), 'play'); assert.equal(await ev('__sea.level.seed'), seed); assert.equal(await ev('__sea.ENEMIES.length'), n);
      // niveau complet embarqué
      await ev('__sea.game.fromEditor = true; __sea.saveGame("2"); __sea.game.fromEditor = false'); await wait(500);
      assert.equal((await stored())['2'].level.kind, 'custom');
      await ev('__sea.toMenu()'); await wait(300); await ev('__sea.loadGame("2")'); await wait(800);
      assert.equal(await ev('__sea.state'), 'play'); assert.equal(await ev('__sea.ENEMIES.length'), n);
      await ev('__sea.startMission()'); await wait(500);
      assert.equal(await ev('__sea.ENEMIES.length'), n, 'recommencer garde le niveau chargé');
      await ev('__sea.toMenu()'); await wait(400);
      assert.equal(await ev('__sea.state'), 'menu'); assert.equal(await ev('__sea.level.seed'), seed, 'le menu retrouve la carte choisie (rechargée après le niveau embarqué)');
    });

    await step('refus : aucune partie, tous les héros morts, fin de mission, stockage abîmé', async () => {
      assert.equal((await ev('__sea.saveGame("5")')).ok, false, 'pas de partie en cours au menu');
      await ev('__sea.startMission()'); await wait(400);
      await ev('__sea.HEROES.forEach((h) => { h.dead = true; })');
      const r = await ev('__sea.saveGame("5")'); assert.equal(r.ok, false); assert.match(r.error, /héros/);
      await ev('__sea.HEROES.forEach((h) => { h.dead = false; }); __sea.game.ended = true');
      assert.equal((await ev('__sea.saveGame("5")')).ok, false, 'mission terminée');
      await ev('__sea.game.ended = false'); await ev('__sea.toMenu()'); await wait(300);
      await ev("localStorage.setItem('sls.saves', '{pas du json')");
      await ev('__sea.toMenu()'); await wait(300);
      assert.equal(await ev('[...document.querySelectorAll("#s-menu .mb")].find((b) => b.textContent.startsWith("Continuer")).disabled'), true, 'rien de lisible');
      assert.equal(await ev('__sea.loadGame("q")'), false);
      assert.equal(await ev('__sea.state'), 'menu');
    });

    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
