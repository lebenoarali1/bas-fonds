// Parcours complet de l'interface : menus, sélection, pause, touches, détection, fin de mission, debug, qualité.
import test from 'node:test';
import assert from 'node:assert/strict';
import { launch, settle } from './helpers.mjs';

test('parcours de l\'interface', { timeout: 900000 }, async (t) => {
  const { browser, page, errors } = await launch();
  const ev = (code) => page.evaluate(code);
  const step = (name, fn) => t.test(name, fn);
  try {
    await step('démarrage sur le menu principal', async () => { assert.equal(await ev('__sea.state'), 'menu'); });

    await step('difficulté facile appliquée aux cônes', async () => {
      await ev('__sea.setDifficulty("facile")');
      await page.click('.mb:has-text("Cartes et éditeur")');
      await page.click('.scr.on .mb.big:has-text("Jouer cette carte")');
      await page.waitForFunction('__sea.state === "play"');
      const r = await ev('(() => { const e = __sea.ENEMIES.find((x) => x.kind === "baudroie"); return e.fan.range / e.d.range; })()');
      assert.ok(Math.abs(r - 0.8) < 1e-6, String(r));
    });

    await step('barre des héros et sélection au clavier', async () => {
      assert.equal(await ev('document.querySelectorAll("#chips .chip").length'), 4);
      await page.keyboard.press('F2'); await page.waitForTimeout(200);
      assert.equal(await ev('__sea.HEROES.findIndex((h) => h.chip.classList.contains("on"))'), 1);
      await page.keyboard.press('Tab'); await page.waitForTimeout(200);
      assert.equal(await ev('__sea.HEROES.findIndex((h) => h.chip.classList.contains("on"))'), 2);
      await page.keyboard.press('F1'); await page.waitForTimeout(100);
    });

    await step('espace monte la Murène', async () => {
      await page.keyboard.press('Space'); await page.waitForTimeout(150);
      assert.equal(await ev('__sea.HEROES[0].lvl'), 1);
    });

    await step('pause, commandes et réaffectation avec conflit', async () => {
      await page.keyboard.press('Escape');
      assert.equal(await ev('__sea.game.screen'), 'pause');
      await page.click('.scr.on .mb:has-text("Commandes")');
      assert.equal(await ev('__sea.state'), 'paused');
      await page.click('.kb[data-id=dive]'); await page.keyboard.press('x'); await page.waitForTimeout(150);
      assert.deepEqual(await ev('__sea.keymap.dive'), ['code:KeyX']);
      await page.click('.kb[data-id=climb]'); await page.keyboard.press('x'); await page.waitForTimeout(150);
      const msg = await ev('document.querySelector("#s-keys .msg").textContent');
      assert.ok(msg.includes('retirée') && msg.includes('Redescendre'), msg);
      assert.deepEqual(await ev('__sea.keymap.dive'), []);
      await page.click('.scr.on .mb:has-text("Touches par défaut")'); await page.waitForTimeout(100);
      assert.deepEqual(await ev('__sea.keymap.dive'), ['code:KeyB']);
    });

    await step('options depuis la pause, puis reprise', async () => {
      await page.keyboard.press('Escape');
      assert.equal(await ev('__sea.game.screen'), 'pause');
      await page.click('.scr.on .mb:has-text("Options")');
      assert.equal(await ev('__sea.state'), 'paused');
      await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
      assert.equal(await ev('__sea.state'), 'play');
    });

    await step('touche V : zones masquées au départ, puis affichées, puis masquées', async () => {
      assert.equal(await ev('__sea.ENEMIES.every((e) => !e.zoneOn)'), true);
      await page.keyboard.press('KeyV'); await page.waitForTimeout(100);
      assert.equal(await ev('__sea.ENEMIES.every((e) => e.zoneOn)'), true);
      await page.keyboard.press('KeyV'); await page.waitForTimeout(100);
      assert.equal(await ev('__sea.ENEMIES.every((e) => !e.zoneOn)'), true);
    });

    await step('menu de qualité : choix enregistré', async () => {
      await page.click('#qBtn'); await page.waitForTimeout(150);
      assert.equal(await ev('document.querySelectorAll("#qpop .qr").length'), 7);
      await page.click('#qpop .qr >> nth=2'); await page.waitForTimeout(1500);
      assert.equal(await ev('__sea.qi'), 1);
      assert.equal(await ev('JSON.parse(localStorage.getItem("sls.opts")).quality'), 1);
      await ev('__sea.setQ(0)');
    });

    await step('détection : journal, carte du héros, compteur', async () => {
      await ev('(() => { const h = __sea.HEROES[0]; __sea.spawnGuard("baudroie", 0, h.pos.x + Math.sin(0.5) * 5, h.pos.y + Math.cos(0.5) * 5, 0.5 + Math.PI); })()');
      await settle(page, 4); // la jauge de détection met jusqu'à 3,6 s à se remplir pour un héros immobile
      assert.ok(await ev('document.querySelectorAll("#log .ev.alert").length') >= 1);
      assert.equal(await ev('document.querySelector("#chips .chip.seen") !== null'), true);
      assert.ok(await ev('__sea.game.alerts') >= 1);
      await ev('__sea.removeSpawned()');
    });

    await step('fin de mission à l\'épave, continuer, recommencer', async () => {
      await ev('__sea.HEROES[0].pos.set(76, -74)');
      await page.waitForFunction('__sea.state === "end"', null, { timeout: 60000 });
      assert.equal(await ev('__sea.game.screen'), 'end');
      await page.click('.scr.on .mb:has-text("Continuer à jouer")');
      await settle(page, 0.4);
      assert.equal(await ev('__sea.state'), 'play');
      await page.click('#menuBtn');
      await page.click('.scr.on .mb:has-text("Recommencer")');
      await settle(page, 0.3);
      assert.ok(await ev('__sea.game.time') < 2);
      assert.ok(await ev('__sea.HEROES[0].pos.x') < -70);
    });

    await step('retour au menu et équipe réduite à un héros', async () => {
      await page.click('#menuBtn'); await page.click('.scr.on .mb:has-text("Menu principal")');
      assert.equal(await ev('__sea.state'), 'menu');
      await page.click('.mb:has-text("Cartes et éditeur")');
      assert.equal(await page.locator('.scr.on:has-text("Équipe")').count(), 0, 'plus de rubrique Équipe dans le menu');
      assert.equal(await page.locator('.scr.on:has-text("Difficulté")').count(), 0, 'plus de rubrique Difficulté dans le menu');
      await page.click('.scr.on .acts button:has-text("Modifier une copie")'); await page.waitForFunction('__sea.state === "edit"');
      for (const i of [1, 2, 3]) await page.click(`#ed input[data-hero="${i}"]`);
      await page.click('#ed button:has-text("Tester")'); await page.waitForFunction('__sea.state === "play"');
      await settle(page, 0.3);
      assert.equal(await ev('__sea.HEROES.filter((h) => h.active).length'), 1);
      assert.equal(await ev('[...document.querySelectorAll("#chips .chip")].filter((c) => c.style.display !== "none").length'), 1);
    });

    await step('debug : mode invisible, pose et retrait de gardes', async () => {
      await page.click('#dbgBtn');
      await page.click('#dbg .sb:has-text("Mode invisible")');
      await ev('(() => { const h = __sea.HEROES[0]; __sea.spawnGuard("baudroie", 0, h.pos.x + 3, h.pos.y + 3, 0.8 + Math.PI); })()');
      await settle(page, 0.5);
      assert.equal(await ev('__sea.game.alerts'), 0);
      await page.click('#dbg .sb:has-text("Poser près du héros")');
      assert.equal(await ev('__sea.ENEMIES.filter((e) => e.spawned).length'), 2);
      await page.click('#dbg .sb:has-text("Retirer les gardes posés")');
      assert.equal(await ev('__sea.ENEMIES.filter((e) => e.spawned).length'), 0);
    });

    await step('banc d\'essai automatique (version rapide)', async () => {
      await ev('__sea.bench(true, true)');
      await page.waitForFunction('!document.body.classList.contains("benching")', null, { timeout: 300000 });
      const o = await ev('JSON.parse(localStorage.getItem("sls.opts"))');
      assert.equal(o.quality, 'auto');
      assert.ok(Number.isInteger(o.autoQ));
    });

    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
