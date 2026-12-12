// Coraux dangereux en jeu : zone infranchissable pour les héros, ordres contournés, héros sorti de force d'une zone.
import test from 'node:test';
import assert from 'node:assert/strict';
import { launch, settle } from './helpers.mjs';

test('coraux dangereux : les héros contournent la zone et n\'y entrent jamais', { timeout: 600000 }, async (t) => {
  const { browser, page, errors } = await launch();
  const ev = (code) => page.evaluate(code);
  const step = (name, fn) => t.test(name, fn);
  const R = 8;
  try {
    await page.click('.mb.big:has-text("Jouer")');
    await page.waitForFunction('__sea.state === "play"'); await settle(page, 0.4);

    await step('un niveau avec un corail dangereux au centre, sans roche alentour', async () => {
      await ev(`(() => {
        const L = __sea.generateLevel(777), b = L.objects.find((o) => o.t === 'bommie');
        L.objects = L.objects.filter((o) => Math.hypot(o.x, o.z) > 30); L.objects.push({ ...b, x: 0, z: 0, hz: ${R} });
        __sea.loadLevel(L);
      })()`);
      await settle(page, 0.6);
      assert.equal(await ev('__sea.level.objects.filter((o) => o.hz > 0).length'), 1);
      assert.equal(await ev('__sea.state'), 'play');
      await ev('__sea.setSpeed(3)');
    });

    await step('un héros placé dans la zone est dévoré par la plante-poisson, puis la partie repart', async () => {
      await ev('__sea.HEROES[1].pos.set(2, 1)'); await settle(page, 0.5);
      assert.equal(await ev('__sea.HEROES[1].dead'), true, 'dévoré');
      assert.equal(await ev('__sea.ambushes.length'), 1);
      await settle(page, 6);
      assert.equal(await ev('__sea.ambushes.length'), 0, 'la créature est repartie sous terre');
      await ev('__sea.game.fromEditor = true; __sea.startMission(); __sea.setSpeed(3)'); await settle(page, 0.4);
      assert.equal(await ev('__sea.HEROES[1].dead'), false, 'nouvelle partie : le héros est de retour');
    });

    await step('un ordre à travers la zone est contourné : aucun point du trajet n\'entre dans la zone', async () => {
      await ev('(() => { const h = __sea.HEROES[1]; h.pos.set(-22, 0); h.target = null; h.queue = []; })()'); await settle(page, 0.3);
      await ev(`(() => { window.__minD = Infinity; const f = () => { const h = __sea.HEROES[1]; window.__minD = Math.min(window.__minD, Math.hypot(h.pos.x, h.pos.y)); requestAnimationFrame(f); }; f(); })()`);
      await ev('__sea.orderMove(1, 22, 0, true)');
      assert.ok(await ev('__sea.HEROES[1].queue.length') >= 1, 'des points de passage contournent la zone');
      // tous les points de passage restent hors de la zone
      const wps = await ev('(() => { const h = __sea.HEROES[1]; return [[h.target.x, h.target.y], ...h.queue.map((q) => [q[0] ?? q.x, q[1] ?? q.y])]; })()');
      for (const [x, z] of wps) assert.ok(Math.hypot(x, z) >= R - 0.01, 'point de passage dans la zone : ' + x + ', ' + z);
      const t0 = await ev('__sea.T');
      await page.waitForFunction(`(() => { const h = __sea.HEROES[1]; return (!h.target && !(h.queue && h.queue.length)) || __sea.T > ${t0 + 60}; })()`, null, { timeout: 240000 });
      const end = await ev('({ x: __sea.HEROES[1].pos.x, z: __sea.HEROES[1].pos.y, minD: window.__minD })');
      assert.ok(end.minD >= R - 0.1, 'le héros n\'est jamais entré dans la zone : ' + end.minD);
      assert.ok(Math.hypot(end.x - 22, end.z) < 2.5, 'il est arrivé de l\'autre côté : ' + JSON.stringify(end));
    });

    await step('un ordre vers l\'intérieur de la zone s\'arrête au bord', async () => {
      await ev('(() => { const h = __sea.HEROES[1]; h.pos.set(-22, 0); h.target = null; h.queue = []; })()'); await settle(page, 0.3);
      await ev('__sea.orderMove(1, 1, 1, false)');
      const t0 = await ev('__sea.T');
      await page.waitForFunction(`(() => { const h = __sea.HEROES[1]; return (!h.target && !(h.queue && h.queue.length)) || __sea.T > ${t0 + 60}; })()`, null, { timeout: 240000 });
      const d = await ev('Math.hypot(__sea.HEROES[1].pos.x, __sea.HEROES[1].pos.y)');
      assert.ok(d >= R - 0.1 && d < R + 2, 'arrêté au bord de la zone : ' + d);
    });

    await step('la zone ne gêne pas les gardes : une patrouille peut la traverser', async () => {
      const e = await ev(`(() => { const e = __sea.spawnGuard('baudroie', 0, -4, 0, 0); return __sea.ENEMIES.indexOf(e); })()`);
      assert.ok(await ev(`Math.hypot(__sea.ENEMIES[${e}].x, __sea.ENEMIES[${e}].z) < ${R}`), 'le garde est posé dans la zone');
      await settle(page, 0.5);
      assert.ok(await ev(`Math.hypot(__sea.ENEMIES[${e}].x, __sea.ENEMIES[${e}].z) < ${R}`), 'le garde n\'est pas repoussé hors de la zone');
      await ev('__sea.removeSpawned()');
    });

    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test('relief infranchissable : une bosse déclarée infranchissable est une zone interdite aux héros, qu\'ils contournent', { timeout: 600000 }, async (t) => {
  const { browser, page, errors } = await launch();
  const ev = (code) => page.evaluate(code);
  const step = (name, fn) => t.test(name, fn);
  const R = 10;
  try {
    await page.click('.mb.big:has-text("Jouer")');
    await page.waitForFunction('__sea.state === "play"'); await settle(page, 0.4);

    await step('un niveau avec une bosse infranchissable au centre, et une bosse ordinaire à côté', async () => {
      await ev(`(() => {
        const L = __sea.generateLevel(777);
        L.objects = L.objects.filter((o) => Math.hypot(o.x, o.z) > 30 && Math.hypot(o.x, o.z - 40) > 20);
        L.terrain.bumps = L.terrain.bumps.filter((b) => Math.hypot(b[0], b[1]) > 45 && Math.hypot(b[0], b[1] - 40) > 25);
        L.terrain.bumps.push([0, 0, ${R}, 1.4, 1], [0, 40, ${R}, 1.4]);
        __sea.loadLevel(L);
      })()`);
      await settle(page, 0.6);
      assert.equal(await ev('__sea.level.terrain.bumps.filter((b) => b[4] === 1).length'), 1);
      assert.equal(await ev('__sea.state'), 'play');
      await ev('__sea.setSpeed(3)');
    });

    await step('un héros placé sur la bosse infranchissable est dévoré par la plante-poisson, puis la partie repart', async () => {
      await ev('__sea.HEROES[1].pos.set(2, 1)'); await settle(page, 0.5);
      assert.equal(await ev('__sea.HEROES[1].dead'), true, 'dévoré');
      assert.equal(await ev('__sea.ambushes.length'), 1);
      await settle(page, 6);
      assert.equal(await ev('__sea.ambushes.length'), 0, 'la créature est repartie sous terre');
      await ev('__sea.game.fromEditor = true; __sea.startMission(); __sea.setSpeed(3)'); await settle(page, 0.4);
      assert.equal(await ev('__sea.HEROES[1].dead'), false, 'nouvelle partie : le héros est de retour');
    });

    await step('un ordre à travers la bosse est contourné, un ordre vers la bosse ordinaire passe dessus', async () => {
      await ev('(() => { const h = __sea.HEROES[1]; h.pos.set(-22, 0); h.target = null; h.queue = []; })()'); await settle(page, 0.3);
      await ev(`(() => { window.__minD = Infinity; const f = () => { const h = __sea.HEROES[1]; window.__minD = Math.min(window.__minD, Math.hypot(h.pos.x, h.pos.y)); requestAnimationFrame(f); }; f(); })()`);
      await ev('__sea.orderMove(1, 22, 0, true)');
      assert.ok(await ev('__sea.HEROES[1].queue.length') >= 1, 'des points de passage contournent la bosse');
      const t0 = await ev('__sea.T');
      await page.waitForFunction(`(() => { const h = __sea.HEROES[1]; return (!h.target && !(h.queue && h.queue.length)) || __sea.T > ${t0 + 60}; })()`, null, { timeout: 240000 });
      const end = await ev('({ x: __sea.HEROES[1].pos.x, z: __sea.HEROES[1].pos.y, minD: window.__minD })');
      assert.ok(end.minD >= R - 0.1, 'jamais entré sur la bosse : ' + end.minD);
      assert.ok(Math.hypot(end.x - 22, end.z) < 2.5, 'arrivé de l\'autre côté : ' + JSON.stringify(end));
      // la bosse ordinaire se traverse en ligne droite, jusqu'à son sommet
      await ev('(() => { const h = __sea.HEROES[1]; h.pos.set(-20, 40); h.target = null; h.queue = []; })()'); await settle(page, 0.3);
      await ev('__sea.orderMove(1, 0, 40, false)');
      const t1 = await ev('__sea.T');
      await page.waitForFunction(`(() => { const h = __sea.HEROES[1]; return (!h.target && !(h.queue && h.queue.length)) || __sea.T > ${t1 + 60}; })()`, null, { timeout: 240000 });
      assert.ok(await ev('Math.hypot(__sea.HEROES[1].pos.x, __sea.HEROES[1].pos.y - 40)') < 2.5, 'il est monté sur la bosse ordinaire');
    });

    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
