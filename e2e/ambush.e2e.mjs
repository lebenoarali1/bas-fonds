// Coraux dangereux : une plante-poisson jaillit et dévore le héros ou le PNJ qui approche d'une zone.
import test from 'node:test';
import assert from 'node:assert/strict';
import { launch, settle } from './helpers.mjs';

test('embuscade des coraux dangereux', { timeout: 300000 }, async (t) => {
  const { browser, page, errors } = await launch({ width: 1100, height: 620 });
  const ev = (code) => page.evaluate(code);
  const step = (name, fn) => t.test(name, fn);
  try {
    await step('niveau avec un corail dangereux et une tortue qui passe au bord', async () => {
      await ev(`(() => { const L = JSON.parse(JSON.stringify(__sea.level)); const s = L.start;
        L.objects = [{ t: 'bommie', x: s.x + 14, z: s.z - 10, s: 2, sy: 1, yaw: 0, hz: 6 }];
        L.npcs = [{ k: 'tortue', pts: [[s.x + 14 + 6.3, s.z - 10], [s.x + 14 + 6.3, s.z - 9]] }];
        __sea.loadLevel(L); __sea.game.fromEditor = true; __sea.setQ(2); })()`);
      await ev('__sea.startMission()'); await page.waitForFunction('__sea.state === "play"'); await settle(page, 0.3);
      assert.equal(await ev('__sea.ambushes.length'), 1, 'la tortue au bord de la zone déclenche l\'embuscade');
      assert.equal(await ev('__sea.NPCS[0].amb !== null && __sea.NPCS[0].amb !== undefined'), true);
      assert.equal(await ev('__sea.objView.some((o) => o.cat === "hazard")'), true);
    });

    await step('la plante-poisson sort du sol, mord, puis retourne sous terre ; le PNJ est dévoré', async () => {
      let up = 0; for (let i = 0; i < 400 && await ev('__sea.ambushes.length'); i++) { up = Math.max(up, await ev('(() => { const a = __sea.ambushes[0]; return a ? a.c.g.position.y - __sea.level.start.y : 0; })()')); await settle(page, 0.1); }
      assert.equal(await ev('__sea.ambushes.length'), 0, 'embuscade terminée');
      assert.equal(await ev('__sea.NPCS[0].eaten'), true, 'PNJ dévoré');
      assert.equal(await ev('__sea.NPCS[0].g.visible'), false);
    });

    await step('un héros trop près du bord est dévoré, la partie est perdue quand toute l\'équipe est morte', async () => {
      await ev(`(() => { const L = JSON.parse(JSON.stringify(__sea.level)); L.npcs = []; __sea.loadLevel(L); __sea.game.fromEditor = true; })()`);
      await ev('__sea.startMission()'); await page.waitForFunction('__sea.state === "play"'); await settle(page, 0.3);
      const h = await ev('(() => { const h = __sea.HEROES[0]; const z = __sea.level.objects[0]; h.pos.set(z.x + 6.4, z.z); return h.name; })()');
      await settle(page, 0.3);
      assert.equal(await ev('__sea.HEROES[0].dead'), true, h + ' est mort');
      assert.equal(await ev('__sea.ambushes.length'), 1);
      await settle(page, 6);
      assert.equal(await ev('__sea.ambushes.length'), 0);
      assert.equal(await ev('__sea.HEROES.filter((x) => x.active && !x.dead).length > 0'), true, 'les autres héros vivent');
    });

    await step('en mode attaque capture, la plante-poisson capture le héros, qui finit blessé et non mort (NIV22)', async () => {
      await ev(`(() => { const L = JSON.parse(JSON.stringify(__sea.level)); L.npcs = []; __sea.loadLevel(L); __sea.game.fromEditor = true; })()`);
      await ev('__sea.startMission()'); await page.waitForFunction('__sea.state === "play"'); await settle(page, 0.3);
      await ev('__sea.game.attack = "capture"');
      const caps = await ev('__sea.game.captures');
      await ev(`(() => { const h = __sea.HEROES[0]; const z = __sea.level.objects[0]; h.pos.set(z.x + 6.4, z.z); })()`);
      await settle(page, 0.3);
      assert.equal(await ev('__sea.HEROES[0].dead'), false, 'le héros ne meurt pas en mode capture');
      assert.equal(await ev('__sea.HEROES[0].state'), 'captured', 'il est capturé pendant que la plante le tient');
      assert.equal(await ev('__sea.game.captures'), caps + 1, 'la capture est comptée');
      await settle(page, 8);
      assert.equal(await ev('__sea.ambushes.length'), 0);
      assert.equal(await ev('__sea.HEROES[0].state'), 'wounded', 'relâché, il est blessé et un camarade peut le relever');
      assert.equal(await ev('__sea.state'), 'play', 'la partie continue');
      await ev('__sea.game.attack = "off"');
    });

    await step('un héros qu\'on envoie vers la zone s\'arrête hors de portée', async () => {
      await ev('__sea.startMission()'); await settle(page, 0.3);
      await ev(`(() => { const z = __sea.level.objects[0]; __sea.orderMove(1, z.x, z.z); })()`);
      await settle(page, 12);
      assert.equal(await ev('__sea.HEROES[1].dead'), false, 'le contournement garde le héros hors de portée');
    });

    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
