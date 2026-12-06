// Atelier : régler, enregistrer et retrouver les caractéristiques d'un personnage (couleur, vitesse, taille, vision, altitude maximale).
import test from 'node:test';
import assert from 'node:assert/strict';
import { launch, settle } from './helpers.mjs';

test('caractéristiques des personnages : régler, enregistrer, jouer, retrouver au rechargement, rétablir', { timeout: 900000 }, async (t) => {
  const { browser, page, errors } = await launch({ width: 1366, height: 768 });
  const ev = (code) => page.evaluate(code);
  const step = (name, fn) => t.test(name, fn);
  const wait = (ms = 500) => page.waitForTimeout(ms);
  /** Règle un curseur ou un sélecteur de couleur comme le ferait un doigt, puis déclenche l'évènement input. */
  const setInput = (sel, value) => page.locator(sel).evaluate((i, v) => { i.value = String(v); i.dispatchEvent(new Event('input', { bubbles: true })); }, value);
  const openAtelier = async (key) => { await page.click('.scr.on .mb:has-text("Atelier des personnages")'); await page.waitForFunction('__sea.state === "atelier"'); await page.click(`.atb[data-k="${key}"]`); await wait(300); };
  const closeAtelier = async () => { await page.click('#atBack'); await page.waitForFunction('__sea.state === "menu"'); await wait(1500); };
  const stored = () => ev("JSON.parse(localStorage.getItem('sls.chars') || '{}')");
  try {
    await step('les réglages d\'un héros : couleur, vitesse, taille, altitude maximale', async () => {
      await openAtelier('murene');
      const rows = await ev("[...document.querySelectorAll('#atTraits .atr label')].map((l) => l.textContent)");
      assert.deepEqual(rows, ['Couleur', 'Vitesse de déplacement', 'Taille', 'Altitude maximale']);
      assert.equal(await ev("document.querySelector('#atStat').textContent"), 'Valeurs d\'origine');
      assert.equal(await ev("document.querySelector('#atSave').disabled"), true, 'rien à enregistrer');
      assert.equal(await ev("document.querySelector('#atTraits input[data-t=speed]').value"), '4', 'vitesse d\'origine de la murène');
    });

    await step('modifier : l\'état passe à modifié, rien n\'est enregistré tant qu\'on ne valide pas', async () => {
      await setInput('#atTraits input[data-t=speed]', 5.5); await setInput('#atColor', '#ff00aa'); await setInput('#atTraits input[data-t=size]', 1.3); await setInput('#atTraits input[data-t=lvMax]', 2);
      assert.equal(await ev("document.querySelector('#atStat').textContent"), 'Modifié, pas encore enregistré');
      assert.equal(await ev("document.querySelector('#atSave').disabled"), false);
      assert.deepEqual(await ev("__sea.atelier.traits('murene').val"), { color: '#ff00aa', size: 1.3, vision: 1, speed: 5.5, lvMax: 2 });
      assert.deepEqual(await stored(), {}, 'pas encore dans le navigateur');
      assert.equal(await ev('__sea.HEROES[0].speed'), 4, 'le jeu n\'a pas changé');
      await page.screenshot({ path: process.env.SHOT_DIR ? process.env.SHOT_DIR + '/atelier_murene.png' : '/tmp/atelier_murene.png' });
      // annuler : retour aux valeurs enregistrées (d'origine ici)
      await page.click('#atRevert'); await wait(300);
      assert.equal(await ev("document.querySelector('#atStat').textContent"), 'Valeurs d\'origine');
      assert.equal(await ev("document.querySelector('#atTraits input[data-t=speed]').value"), '4');
    });

    await step('enregistrer : le navigateur garde les réglages et le jeu les applique', async () => {
      await setInput('#atTraits input[data-t=speed]', 5.5); await setInput('#atColor', '#ff00aa'); await setInput('#atTraits input[data-t=size]', 1.3); await setInput('#atTraits input[data-t=lvMax]', 2);
      await page.click('#atSave'); await wait(600);
      assert.equal(await ev("document.querySelector('#atStat').textContent"), 'Personnalisé, enregistré');
      assert.deepEqual((await stored()).murene, { color: '#ff00aa', speed: 5.5, size: 1.3, lvMax: 2 });
      assert.equal(await ev('__sea.HEROES[0].speed'), 5.5); assert.equal(await ev('__sea.HEROES[0].lvMax'), 2);
      const css = await ev('__sea.HEROES[0].css'); assert.match(css, /^#[0-9a-f]{6}$/); assert.notEqual(css, '#ff00aa', 'couleur d\'accent éclaircie pour rester lisible'); assert.ok(css.startsWith('#ff'), 'teinte conservée : ' + css);
    });

    await step('un garde : vision et vitesse, appliquées au prochain niveau chargé', async () => {
      await page.click('.atb[data-k="requin"]'); await wait(300);
      const rows = await ev("[...document.querySelectorAll('#atTraits .atr label')].map((l) => l.textContent)");
      assert.deepEqual(rows, ['Couleur', 'Vitesse de déplacement', 'Portée de vision', 'Taille']);
      await setInput('#atTraits input[data-t=vision]', 1.5); await setInput('#atTraits input[data-t=speed]', 2);
      await page.click('#atSave'); await wait(400);
      await page.click('.atb[data-k="globe"]'); await wait(300);
      assert.deepEqual(await ev("[...document.querySelectorAll('#atTraits .atr label')].map((l) => l.textContent)"), ['Couleur', 'Portée de vision', 'Taille'], 'poisson-globe : pas de vitesse');
      await closeAtelier();
      assert.equal(await ev("__sea.ENEMIES.filter((e) => e.kind === 'requin').every((e) => Math.abs(e.d.range - 39) < 1e-6 && e.d.speed === 2)"), true, 'requins rechargés avec leurs réglages');
      assert.equal(await ev("__sea.ENEMIES.filter((e) => e.kind === 'baudroie').every((e) => e.d.range === 10)"), true, 'les autres gardes sont intacts');
    });

    await step('en partie : le héros réglé va plus vite, monte moins haut', async () => {
      await page.click('.scr.on .mb.big:has-text("Jouer")'); await page.waitForFunction('__sea.state === "play"');
      assert.equal(await ev('__sea.HEROES[0].speed'), 5.5); assert.equal(await ev('__sea.HEROES[0].lvMax'), 2);
      const x0 = await ev('__sea.HEROES[0].pos.x'); await ev('__sea.setSpeed(3)'); await ev('__sea.orderMove(0, __sea.HEROES[0].pos.x + 30, __sea.HEROES[0].pos.y, false)'); await settle(page, 2);
      const moved = (await ev('__sea.HEROES[0].pos.x')) - x0; assert.ok(moved > 6, 'a parcouru ' + moved.toFixed(1) + ' m');
      assert.equal(await ev("document.querySelector('#chips, #bottom') !== null"), true);
    });

    await step('rechargement de la page : les réglages sont retrouvés', async () => {
      await page.reload(); await page.waitForFunction('window.__sea && window.__sea.T > 0.3', null, { timeout: 120000 });
      assert.equal(await ev('__sea.HEROES[0].speed'), 5.5); assert.equal(await ev('__sea.HEROES[0].lvMax'), 2);
      assert.equal(await ev("__sea.atelier.traits('requin').val.vision"), 1.5);
      assert.equal(await ev("__sea.atelier.traits('requin').saved"), true);
    });

    await step('valeurs d\'origine : le brouillon est vidé, puis enregistré, le jeu reprend le catalogue', async () => {
      await openAtelier('murene');
      await page.click('#atReset'); await wait(300);
      assert.equal(await ev("document.querySelector('#atTraits input[data-t=speed]').value"), '4');
      assert.equal(await ev("document.querySelector('#atStat').textContent"), 'Modifié, pas encore enregistré', 'rétablir se valide comme le reste');
      await page.click('#atSave'); await wait(500);
      assert.equal((await stored()).murene, undefined);
      await page.click('.atb[data-k="requin"]'); await wait(200); await page.click('#atReset'); await wait(200); await page.click('#atSave'); await wait(400);
      assert.deepEqual(await stored(), {});
      await closeAtelier();
      assert.equal(await ev('__sea.HEROES[0].speed'), 4); assert.equal(await ev('__sea.HEROES[0].lvMax'), 4);
      assert.equal(await ev("__sea.ENEMIES.filter((e) => e.kind === 'requin').every((e) => e.d.range === 26 && e.d.speed === 3.6)"), true);
    });

    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
