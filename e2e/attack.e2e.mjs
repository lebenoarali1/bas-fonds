// Animation d'attaque : visionneuse de l'atelier (gardes, proie au choix) et démonstration en jeu (garde qui dévore un héros, sans effet sur la partie).
import test from 'node:test';
import assert from 'node:assert/strict';
import { launch, settle } from './helpers.mjs';

const GUARDS = ['baudroie', 'requin', 'homard', 'globe', 'baleine', 'tortue', 'raie', 'hippo', 'lampion'];

test('attaque des gardes : atelier et démonstration en jeu', { timeout: 900000 }, async (t) => {
  const { browser, page, errors } = await launch();
  const ev = (code) => page.evaluate(code);
  const step = (name, fn) => t.test(name, fn);
  try {
    await step('toute espèce qui peut attaquer a une animation d\'attaque, et elles seules', async () => {
      const r = await ev('Object.values(__sea.SPECIES).filter((s) => s.anims.some((a) => a.id === "attack")).map((s) => s.key).sort()');
      assert.deepEqual(r, [...GUARDS].sort());
    });

    await step('atelier : attaque de chaque garde avec une proie', async () => {
      await page.click('.mb:has-text("Atelier des personnages")');
      await page.waitForFunction('__sea.state === "atelier"');
      for (const k of GUARDS) {
        await page.click(`#s-atelier .atb[data-k="${k}"]`);
        await page.click('#s-atelier .atb[data-a="attack"]');
        assert.equal(await ev('__sea.atelier.state().anim'), 'attack', k);
        assert.equal(await page.locator('#atPrey .atb').count(), 4, 'quatre héros proposés comme proie');
        await ev('__sea.atelier.pause(true)'); await ev('__sea.atelier.seek(0.5)'); await settle(page, 0.3);
        const st = await ev('__sea.atelier.state()');
        assert.ok(Math.abs(st.attackP - 0.5) < 0.02, k + ' progression ' + st.attackP);
        const m = await ev('__sea.atelier.measure()');
        const sp = await ev(`__sea.SPECIES.${k}.size`);
        assert.ok(Math.abs(m.size - sp) / sp < 0.25, `${k} : taille ${m.size} contre ${sp} au catalogue (la proie ne doit pas compter)`);
        assert.ok(m.triangles > 100);
      }
      await ev('__sea.atelier.pause(false)');
    });

    await step('atelier : la proie est recrachée avec une bulle Beurk', async () => {
      await page.click('#s-atelier .atb[data-k="requin"]'); await page.click('#s-atelier .atb[data-a="attack"]');
      await ev('__sea.atelier.pause(true)');
      await ev('__sea.atelier.seek(0.5)'); await settle(page, 0.3); assert.equal(await ev('__sea.viewer.beurkVisible()'), false, 'pas de bulle pendant la morsure');
      await ev('__sea.atelier.seek(0.83)'); await settle(page, 0.3); assert.equal(await ev('__sea.viewer.beurkVisible()'), true, 'la bulle apparaît quand la proie est recrachée');
      await ev('__sea.atelier.seek(0.9999)'); await settle(page, 0.3); assert.equal(await ev('__sea.viewer.beurkVisible()'), false, 'elle disparaît');
      await ev('__sea.atelier.pause(false)');
    });

    await step('atelier : choix de la proie et pause', async () => {
      await page.click('#s-atelier .atb[data-k="requin"]'); await page.click('#s-atelier .atb[data-a="attack"]');
      await page.click('#atPrey .atb[data-p="calamar"]');
      assert.equal(await ev('__sea.atelier.state().prey'), 'calamar');
      assert.equal(await page.locator('#atPrey .atb.on').getAttribute('data-p'), 'calamar');
      await page.click('#atPause'); assert.equal(await ev('__sea.atelier.state().paused'), true);
      const p0 = await ev('__sea.atelier.state().attackP'); await settle(page, 0.5);
      assert.equal(await ev('__sea.atelier.state().attackP'), p0, 'la pause fige l\'animation');
      await page.click('#atPause'); assert.equal(await ev('__sea.atelier.state().paused'), false);
    });

    await step('atelier : hors attaque, pas de sélecteur de proie ni de proie dans la scène', async () => {
      await page.click('#s-atelier .atb[data-a="swim"]');
      assert.equal(await page.locator('#atPrey').count(), 0);
      await page.click('#s-atelier .atb[data-k="murene"]');
      assert.equal(await page.locator('#s-atelier .atb[data-a="attack"]').count(), 0);
    });

    await step('atelier : changer de garde puis revenir au menu ne laisse aucune erreur', async () => {
      await page.click('#s-atelier .atb[data-k="homard"]'); await page.click('#s-atelier .atb[data-a="attack"]');
      await page.click('#atBack'); await page.waitForFunction('__sea.state === "menu"');
    });

    await step('en jeu : un garde posé dévore le héros sélectionné, sans effet sur la partie', async () => {
      await page.click('.mb:has-text("Cartes et éditeur")');
      await page.click('.scr.on .mb.big:has-text("Jouer cette carte")');
      await page.waitForFunction('__sea.state === "play"'); await settle(page, 0.4);
      const before = await ev('({ n: __sea.ENEMIES.length, alerts: __sea.game.alerts, s: __sea.HEROES[0].g.scale.x, a: __sea.HEROES.filter((h) => h.active).length })');
      assert.equal(await ev('__sea.startEat("requin", 0)'), true);
      assert.equal(await ev('__sea.startEat("requin", 0)'), false, 'une seule attaque à la fois');
      assert.equal(await ev('__sea.ENEMIES.length'), before.n + 1);
      let minScale = 1, seen = false;
      for (let i = 0; i < 400 && await ev('!!__sea.eat'); i++) {
        const s = await ev('(() => { const e = __sea.eat; return e ? { sc: e.h.g.scale.x / e.scale0, p: e.t, vis: e.h.g.visible } : null; })()');
        if (s) { minScale = Math.min(minScale, s.sc); seen = true; }
        await settle(page, 0.2);
      }
      assert.ok(seen, 'attaque observée');
      assert.ok(minScale < 0.3, 'le héros rétrécit en étant avalé : ' + minScale);
      assert.equal(await ev('!!__sea.eat'), false, 'attaque terminée');
      const after = await ev('({ n: __sea.ENEMIES.length, alerts: __sea.game.alerts, s: __sea.HEROES[0].g.scale.x, vis: __sea.HEROES[0].g.visible, a: __sea.HEROES.filter((h) => h.active).length })');
      assert.equal(after.n, before.n, 'le garde de démonstration est retiré');
      assert.equal(after.alerts, before.alerts, 'aucune alerte déclenchée');
      assert.ok(Math.abs(after.s - before.s) < 1e-6, 'taille du héros restaurée');
      assert.equal(after.vis, true); assert.equal(after.a, before.a);
    });

    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
