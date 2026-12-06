// Falaises de bord infranchissables et failles : les héros restent dans le carré de la carte et dans les failles, et passent par la bouche d'une faille.
import test from 'node:test';
import assert from 'node:assert/strict';
import { launch } from './helpers.mjs';

/** Attend que le héros 0 n'ait plus d'ordre en cours (ou que sec secondes de jeu passent). */
async function arrive(page, sec) {
  const t0 = await page.evaluate('__sea.T');
  await page.waitForFunction(`(() => { const h = __sea.HEROES[0]; return (!h.target && !(h.queue && h.queue.length)) || __sea.T > ${t0 + sec}; })()`, null, { timeout: 180000 });
  return page.evaluate('({ x: __sea.HEROES[0].pos.x, z: __sea.HEROES[0].pos.y, t: !!__sea.HEROES[0].target })');
}

test('falaise : un héros ne sort pas de la carte, mais entre dans une faille et en ressort', { timeout: 600000 }, async () => {
  const { browser, page, errors } = await launch();
  try {
    await page.click('.mb.big:has-text("Jouer")');
    await page.waitForFunction('__sea.state === "play"');
    await page.evaluate('__sea.setSpeed(3)');
    const half = await page.evaluate('__sea.level.half');
    // 1. un ordre vers l'extérieur ne passe pas la falaise (loin de toute faille : z = 0)
    await page.evaluate('(() => { const h = __sea.HEROES[0]; h.pos.set(95, 0); h.target = null; __sea.orderMove(0, 140, 0, true); })()');
    let p = await arrive(page, 12);
    assert.ok(p.x <= half - 0.8, 'le héros est resté dans la carte : x = ' + p.x);
    assert.ok(p.x > half - 3, 'il est allé jusqu\'à la falaise : x = ' + p.x);
    // 2. une faille s'ouvre dans le bord est de la carte du Grand récif : bouche en (110, 38), salle vers x = 136
    await page.evaluate('(() => { const h = __sea.HEROES[0]; h.pos.set(80, 10); h.target = null; __sea.orderMove(0, 134, 38, true); })()');
    p = await arrive(page, 25);
    assert.ok(p.x > 126 && Math.abs(p.z - 38) < 8, 'le héros est dans la salle de la faille : ' + JSON.stringify(p));
    // 3. de la salle, il retourne dans la carte par la bouche
    await page.evaluate('__sea.orderMove(0, 70, 0, true)');
    p = await arrive(page, 30);
    assert.ok(Math.hypot(p.x - 70, p.z) < 2, 'le héros est revenu dans la carte : ' + JSON.stringify(p));
    // 4. relief : la falaise dépasse le niveau 4 (32 m) et la faille garde un sol bas
    const hts = await page.evaluate('({ wall: __sea.H(120, -30), mouth: __sea.H(120, 38), room: __sea.H(134, 38), floor: __sea.H(60, 0) })');
    assert.ok(hts.wall - hts.floor > 36, 'la falaise est haute : ' + JSON.stringify(hts));
    assert.ok(hts.room - hts.floor < 8 && hts.mouth - hts.floor < 8, 'le fond de la faille reste bas : ' + JSON.stringify(hts));
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
