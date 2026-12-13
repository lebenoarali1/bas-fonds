// VER09 et VER10 : B redescend d'un niveau, la redescente automatique se fait par paliers, pour tous les héros dont la Murène.
import test from 'node:test';
import assert from 'node:assert/strict';
import { launch, settle } from './helpers.mjs';

test('redescente : un niveau par appui, un palier de HOVER_T à la fois, Murène comprise', { timeout: 300000 }, async (t) => {
  const { browser, page, errors } = await launch();
  const ev = (code) => page.evaluate(code);
  try {
    await ev('__sea.startMission()'); await page.waitForFunction('__sea.state === "play"'); await settle(page, 0.3);
    await ev(`(() => { const L = __sea.level; __sea.game.god = true; })()`);
    const ids = await ev('__sea.HEROES.map((h) => h.id)');
    for (const id of ids) {
      await t.test(id + ' : touche B puis paliers automatiques', async () => {
        const k = await ev(`__sea.HEROES.findIndex((h) => h.id === '${id}')`);
        const H = `__sea.HEROES[${k}]`;
        await ev(`(() => { const h = ${H}; h.active = true; h.state = 'free'; h.locked = false; h.target = null; h.queue = []; h.pos.set(__sea.level.start.x, __sea.level.start.z); h.lvl = 3; h.alt = 3 * __sea.LV_H; h.lvT = __sea.HOVER_T; h.autoDown = false; })()`);
        await ev(`__sea.select(${k})`);
        await ev(`__sea.dive(${k})`);
        assert.equal(await ev(`${H}.lvl`), 2, 'B : un seul niveau');
        assert.ok(await ev(`${H}.lvT > __sea.HOVER_T - 0.6`), 'le minuteur repart pour le palier');
        await ev(`__sea.advance(${await ev('__sea.HOVER_T')} - 1)`);
        assert.equal(await ev(`${H}.lvl`), 2, 'toujours au palier 2');
        await ev('__sea.advance(1.5)');
        assert.equal(await ev(`${H}.lvl`), 1, 'puis le palier 1');
        await ev(`__sea.advance(${await ev('__sea.HOVER_T')} + 0.5)`);
        assert.equal(await ev(`${H}.lvl`), 0, 'puis le sol');
        await ev(`${H}.lvl = 0; ${H}.alt = 0`);
      });
    }
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
