// TEC15 : une exception dans une étape de la simulation ne fige plus le jeu. Une faute est injectée par le panneau Debug dans une attaque, puis dans une scène.
import test from 'node:test';
import assert from 'node:assert/strict';
import { launch, settle } from './helpers.mjs';

test('une erreur dans une attaque ou une scène est consignée, l\'élément est remis en état et le jeu continue', { timeout: 900000 }, async (t) => {
  const { browser, page, errors } = await launch();
  const ev = (code) => page.evaluate(code);
  const step = (name, fn) => t.test(name, fn);
  const frames = () => ev('__sea.T');
  try {
    await ev(`(() => { const L = JSON.parse(JSON.stringify(__sea.level));
      L.enemies = []; L.sonars = []; L.npcs = []; L.objects = []; L.triggers = [];
      L.scenes = [{ id: 'carte', card: true, lines: [{ who: null, text: 'Essai' }] }];
      __sea.loadLevel(L); __sea.game.fromEditor = true; __sea.setQ(2); })()`);
    await ev('__sea.startMission()'); await page.waitForFunction('__sea.state === "play"'); await settle(page, 0.4);
    await ev('__sea.setOpt("attack", "capture"); __sea.setSpeed(3)');

    await step('faute dans une attaque : héros non capturé, erreur consignée une fois, le jeu continue', async () => {
      const S = await ev('__sea.level.start'), gx = S.x + 10, gz = S.z - 40, k = await ev("__sea.HEROES.findIndex((h) => h.id === 'crabe')");
      await ev(`__sea.select(${k})`);
      await ev(`(() => { const h = __sea.HEROES[${k}]; h.target = null; h.queue = []; h.lvl = 0; h.alt = 0; h.pos.set(${gx} + 2.2, ${gz}); })()`);
      assert.equal(await ev("__sea.injectFault('attack')"), true);
      await ev(`(() => { const e = __sea.spawnGuard('baudroie', 0, ${gx}, ${gz}, Math.PI / 2); e.gauge = 1; e.alert = 1.4; })()`);
      await page.waitForFunction("__sea.faults.includes('stepAttacks')", null, { timeout: 60000 });
      assert.notEqual(await ev(`__sea.HEROES[${k}].state`), 'captured', 'le héros n\'est plus capturé');
      assert.equal(await ev(`__sea.HEROES[${k}].dead`), false);
      assert.equal(await ev('__sea.attacks.length'), 0);
      assert.equal(await ev(`__sea.HEROES[${k}].atk`), null);
      assert.ok(await ev('__sea.debug.notes.some((n) => /stepAttacks/.test(n))'), 'consignée dans le panneau Debug');
      const t0 = await frames(); await settle(page, 0.6); assert.ok((await frames()) > t0, 'le jeu continue');
      assert.equal(await ev('__sea.faults.filter((f) => f === "stepAttacks").length'), 1, 'consignée une seule fois');
      await ev('__sea.removeSpawned()');
    });

    await step('faute dans une scène : scène terminée, caméra libre, le jeu continue', async () => {
      assert.equal(await ev("__sea.injectFault('scene')"), true);
      assert.equal(await ev("__sea.playScene('carte')"), true);
      await page.waitForFunction("__sea.faults.includes('cinemaTick')", null, { timeout: 60000 });
      assert.equal(await ev('__sea.cinemaOn()'), false, 'la scène est terminée');
      assert.equal(await ev("document.body.classList.contains('cine')"), false);
      const t0 = await frames(); await settle(page, 0.6); assert.ok((await frames()) > t0);
    });

    await step('une scène saine se joue encore après la faute', async () => {
      assert.equal(await ev("__sea.playScene('carte')"), true);
      await page.waitForFunction('__sea.cinemaOn()', null, { timeout: 30000 });
      await ev('__sea.cinemaSkip()'); await page.waitForFunction('!__sea.cinemaOn()', null, { timeout: 30000 });
    });

    // seules les deux fautes injectées sont tolérées : toute autre erreur de page ferait échouer le test
    const bad = errors.filter((e) => !/faute injectée|\[étape (stepAttacks|cinemaTick)\]/.test(e));
    assert.deepEqual(bad, []);
    assert.ok(errors.every((e) => !e.startsWith('PAGEERROR')), 'aucune erreur de page : les fautes injectées ne sont pas relancées');
  } finally { await browser.close(); }
});
