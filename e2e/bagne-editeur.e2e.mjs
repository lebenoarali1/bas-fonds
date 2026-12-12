// Critère de sortie de la v2 : la carte de la mission 1 s'ouvre dans l'éditeur sans erreur de validation, avec tous ses objets, zones et scènes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { launch } from './helpers.mjs';

test('mission 1 : la carte du Bagne de la Vase s\'ouvre dans l\'éditeur sans erreur de validation', { timeout: 300000 }, async () => {
  const { browser, page, errors } = await launch({ width: 1366, height: 768 });
  const ev = (code) => page.evaluate(code);
  try {
    await page.click('.scr.on .mb:has-text("Cartes et éditeur")');
    await page.click('.scr.on .lc:has-text("Mission 1")');
    await page.waitForFunction('__sea.level && __sea.level.name === "Bagne de la Vase"', null, { timeout: 60000 });
    await page.click('.scr.on .acts button:has-text("Modifier une copie")'); await page.waitForFunction('__sea.state === "edit"', null, { timeout: 60000 });
    await page.waitForSelector('#ed-right .vsum', { timeout: 30000 });
    const sum = await ev("document.querySelector('#ed-right .vsum').textContent");
    assert.doesNotMatch(sum, /erreur/, 'aucune erreur de validation : ' + sum);
    assert.match(sum, /valide/i);
    const c = await ev(`(() => { const L = __sea.editor.state.L; return { o: L.objects.length, p: L.props.length, t: L.triggers.length, s: L.scenes.length, e: L.enemies.length, h: (L.heroStarts || []).length }; })()`);
    assert.deepEqual(c, { o: 91, p: 16, t: 17, s: 22, e: 13, h: 4 }, 'tout le contenu de la mission est dans l\'éditeur');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
