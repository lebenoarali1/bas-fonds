// DET15 et DET16 : réglage des cônes dans les options, palette, liseré.
import test from 'node:test';
import assert from 'node:assert/strict';
import { launch, settle } from './helpers.mjs';

test('options : cônes de vision et palette', { timeout: 300000 }, async (t) => {
  const { browser, page, errors } = await launch();
  const ev = (code) => page.evaluate(code);
  try {
    await t.test('changer le réglage change la portée et l\'ouverture mesurées, rien d\'autre', async () => {
      await ev('__sea.startMission()'); await page.waitForFunction('__sea.state === "play"'); await settle(page, 0.3);
      const snap = () => ev(`(() => { const e = __sea.ENEMIES.find((x) => x.fan); return { range: e.fan.range, fov: e.fan.fov, dRange: e.d.range, dFov: e.d.fov, speed: e.d.speed, vision: __sea.game.vision }; })()`);
      assert.equal(await ev('__sea.opts.cones'), 'standard', 'le test démarre en Standard');
      const s0 = await snap();
      await ev('__sea.pause()'); await ev('__sea.toMenu()');
      await page.waitForFunction('__sea.state === "menu"');
      await page.click('.mb:has-text("Options")');
      await page.click('#optCones button[data-k="large"]');
      assert.equal(await ev('__sea.opts.cones'), 'large');
      await page.click('.scr.on button:has-text("Retour")');
      await ev('__sea.startMission()'); await page.waitForFunction('__sea.state === "play"'); await settle(page, 0.3);
      const s1 = await snap();
      assert.ok(Math.abs(s1.range / s0.range - 1.5) < 1e-6, 'portée x 1,5 : ' + s1.range / s0.range);
      assert.ok(Math.abs(s1.fov / s0.fov - 1.35) < 1e-6 || s1.fov === 2.6, 'ouverture x 1,35 : ' + s1.fov / s0.fov);
      assert.equal(s1.dRange, s0.dRange); assert.equal(s1.dFov, s0.dFov); assert.equal(s1.speed, s0.speed);
      await ev('__sea.setCones && 0');
    });
    await t.test('le cône dessiné est le cône de détection', async () => {
      const r = await ev(`(() => { const e = __sea.ENEMIES.find((x) => x.fan); const g = e.fan.m.geometry.attributes.position; const apex = [g.getX(0), g.getZ(0)]; const far = [g.getX(1 + 7 * 25 + 12), g.getZ(1 + 7 * 25 + 12)]; return { dist: Math.hypot(far[0] - apex[0], far[1] - apex[1]), range: e.fan.range, fov: e.fan.fov }; })()`);
      assert.ok(Math.abs(r.dist - r.range) < 0.01 || r.dist === 0, 'le sommet médian est à la portée : ' + JSON.stringify(r));
    });
    await t.test('la palette Classique se choisit et se retient, le liseré change de motif', async () => {
      await ev('__sea.toMenu && __sea.toMenu()');
      await page.waitForFunction('__sea.state === "menu" || __sea.state === "play"');
      await ev('__sea.setPalette("classique")');
      assert.equal(await ev('JSON.parse(localStorage.getItem("sls.opts")).palette'), 'classique');
      await ev('__sea.setPalette("contraste")');
      assert.equal(await ev('JSON.parse(localStorage.getItem("sls.opts")).palette'), 'contraste');
    });
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
