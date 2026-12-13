// Contours des PNJ (H), zones de vision masquées par défaut, baleine au dernier niveau, ombres des grandes créatures.
import test from 'node:test';
import assert from 'node:assert/strict';
import { launch, settle } from './helpers.mjs';

test('contours, zones masquées, baleine et ombres au sol', { timeout: 900000 }, async (t) => {
  const { browser, page, errors } = await launch();
  const ev = (code) => page.evaluate(code);
  const step = (name, fn) => t.test(name, fn);
  try {
    await step('lancement du Grand récif', async () => {
      await page.click('.mb:has-text("Cartes et éditeur")');
      await page.click('.scr.on .mb.big:has-text("Jouer cette carte")');
      await page.waitForFunction('__sea.state === "play"');
      await settle(page, 0.4);
    });

    await step('toutes les zones de détection sont masquées au départ', async () => {
      const r = await ev('({ g: __sea.ENEMIES.filter((e) => e.zoneOn).length, n: __sea.NPCS.filter((e) => e.zoneOn).length })');
      assert.deepEqual(r, { g: 0, n: 0 });
      const vis = await ev('__sea.ENEMIES.filter((e) => (e.fan && e.fan.m.visible) || (e.zone && e.zone.shell.visible)).length');
      assert.equal(vis, 0);
    });

    await step('chaque garde a une zone, les PNJ neutres ont un cône purement visuel', async () => {
      const miss = await ev('__sea.ENEMIES.filter((e) => e.kind !== "meduse" && !e.fan && !e.zone).length');
      assert.equal(miss, 0);
      const npc = await ev('__sea.NPCS.filter((n) => n.fan && n.fan.m).length');
      assert.equal(npc, await ev('__sea.NPCS.length'));
      assert.ok(npc > 0);
    });

    await step('V affiche toutes les zones, V les masque', async () => {
      await page.keyboard.press('v'); await settle(page, 0.3);
      const on = await ev('__sea.ENEMIES.filter((e) => e.kind !== "meduse" && ((e.fan && e.fan.m.visible) || (e.zone && e.zone.shell.visible))).length');
      assert.ok(on > 0, 'zones visibles : ' + on);
      assert.equal(await ev('__sea.NPCS.every((n) => n.zoneOn)'), true);
      // un cône n'est dessiné que pour les PNJ proches de la caméra
      const near = await ev('__sea.NPCS.filter((n) => n.g.visible && Math.hypot(n.x - __sea.camS.tx, n.z - __sea.camS.tz) < __sea.camS.dist * 1.7 + 40).length');
      assert.equal(await ev('__sea.NPCS.filter((n) => n.fan.m.visible).length'), near);
      await page.keyboard.press('v'); await settle(page, 0.3);
      assert.equal(await ev('__sea.NPCS.filter((n) => n.fan.m.visible).length'), 0);
    });

    await step('H active les contours, H les coupe', async () => {
      assert.equal(await ev('__sea.game.hl'), false);
      await page.keyboard.press('h'); await settle(page, 0.5);
      assert.equal(await ev('__sea.game.hl'), true);
      assert.ok(await ev('!!__sea.hl'), 'le module de contours est créé');
      await page.keyboard.press('h'); await settle(page, 0.3);
      assert.equal(await ev('__sea.game.hl'), false);
    });

    await step('la baleine reste au niveau 4, avec une sphère et une grande ombre', async () => {
      const w = await ev('(() => { const e = __sea.ENEMIES.find((x) => x.kind === "baleine"); return e ? { lv: e.lv, zone: !!e.zone, shadow: !!e.shadow, sx: e.shadow.scale.x } : null; })()');
      assert.ok(w, 'baleine présente dans le Grand récif');
      assert.equal(w.lv, 4); assert.ok(w.zone); assert.ok(w.shadow);
      const small = await ev('(() => { const e = __sea.ENEMIES.find((x) => x.kind === "globe"); return e.shadow.scale.x; })()');
      assert.ok(w.sx > small, 'ombre de la baleine plus large que celle du globe');
    });

    await step('raies d\'ambiance : grande ombre au sol aussi, jamais ennemies', async () => {
      assert.ok(await ev('__sea.raiesAmbiance.every((m) => !!m.shadow && m.ambient === true)'));
      assert.ok(await ev('__sea.raiesAmbiance.every((m) => !__sea.ENEMIES.some((e) => e.g === m.g))'));
    });

    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
