// TEC16 : `__sea.advance` fait avancer le monde sans attendre, de façon déterministe.
import test from 'node:test';
import assert from 'node:assert/strict';
import { launch } from './helpers.mjs';

test('advance : même résultat à chaque fois, quelle que soit la découpe', { timeout: 300000 }, async () => {
  const { browser, page, errors } = await launch();
  try {
    const run = (plan) => page.evaluate(`(() => {
      __sea.startMission();
      ${plan}
      const r = (n) => Math.round(n * 1e6) / 1e6;
      return JSON.stringify({ t: r(__sea.game.time), h: __sea.HEROES.map((h) => [r(h.pos.x), r(h.pos.y)]), e: __sea.ENEMIES.map((e) => [r(e.x), r(e.z), r(e.alert)]) });
    })()`);
    await page.waitForFunction('__sea.state === "menu"');
    const t0 = await page.evaluate('__sea.T');
    const a = await run('__sea.advance(60);');
    const b = await run('__sea.advance(60);');
    assert.equal(a, b, 'deux avances de 60 s donnent le même état');
    const c = await run('for (let i = 0; i < 600; i++) __sea.advance(0.1);');
    assert.equal(a, c, 'une avance de 60 s égale 600 avances de 0,1 s');
    const d = JSON.parse(a);
    assert.ok(d.t > 50, 'le temps de jeu a avancé : ' + d.t);
    assert.ok(await page.evaluate('__sea.T') > t0);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
