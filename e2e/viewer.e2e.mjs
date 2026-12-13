// Atelier des personnages : ouverture, choix d'une créature, animation, qualité, retour, et tailles du catalogue.
import test from 'node:test';
import assert from 'node:assert/strict';
import { launch, settle } from './helpers.mjs';

test('atelier des personnages et tailles du catalogue', { timeout: 900000 }, async (t) => {
  const { browser, page, errors } = await launch();
  const ev = (code) => page.evaluate(code);
  const step = (name, fn) => t.test(name, fn);
  try {
    await step('le menu propose l\'atelier et l\'ouvre', async () => {
      await page.click('.mb:has-text("Atelier des personnages")');
      await page.waitForFunction('__sea.state === "atelier"');
      assert.equal(await ev('document.body.dataset.state'), 'atelier');
      await settle(page, 0.4);
    });

    await step('choix d\'une créature et d\'une animation', async () => {
      await ev('__sea.atelier.select("baleine")');
      await settle(page, 0.3);
      assert.equal(await ev('__sea.atelier.state().key'), 'baleine');
      await ev('__sea.atelier.anim("idle")');
      assert.equal(await ev('__sea.atelier.state().anim'), 'idle');
      await ev('__sea.atelier.select("seiche")'); await ev('__sea.atelier.anim("camo")');
      assert.equal(await ev('__sea.atelier.state().anim'), 'camo');
    });

    await step('la créature est cadrée dans la vue', async () => {
      const m = await ev('__sea.atelier.measure()');
      assert.ok(m.size > 1 && m.triangles > 100, JSON.stringify(m));
    });

    await step('changer la qualité dans l\'atelier puis revenir la restitue', async () => {
      const q0 = await ev('__sea.qi');
      const q1 = q0 === 1 ? 2 : 1;
      await ev(`__sea.atelier.setQuality(${q1})`); await settle(page, 0.3);
      assert.equal(await ev('__sea.qi'), q1);
      await page.click('#atBack'); await page.waitForFunction('__sea.state === "menu"');
      assert.equal(await ev('__sea.qi'), q0);
    });

    await step('tailles du catalogue : mesure du modèle à 10 % près', async () => {
      const keys = await ev('Object.keys(__sea.SPECIES).filter((k) => k !== "meduse")');
      for (const k of keys) {
        const want = await ev(`__sea.SPECIES.${k}.size`), got = await ev(`__sea.measureSpecies("${k}")`);
        assert.ok(Math.abs(got - want) / want < 0.1, `${k} : catalogue ${want}, mesuré ${got.toFixed(2)}`);
      }
    });

    await step('toutes les animations de toutes les espèces se jouent, et toute espèce qui attaque a une gueule', async () => {
      await page.click('.mb:has-text("Atelier des personnages")'); await page.waitForFunction('__sea.state === "atelier"');
      const keys = await ev('Object.keys(__sea.SPECIES)');
      for (const k of keys) {
        const r = await ev(`__sea.exerciseSpecies("${k}")`);
        const can = await ev(`(() => { const s = __sea.SPECIES.${k}; return s.role === 'guard' || s.role === 'neutral'; })()`);
        if (can) assert.equal(r.mouth, true, k + ' : repère de gueule');
        await ev(`__sea.atelier.select("${k}")`);
        for (const id of await ev(`__sea.SPECIES.${k}.anims.map((a) => a.id)`)) { await ev(`__sea.atelier.anim("${id}")`); await settle(page, 0.1); }
      }
    });

    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
