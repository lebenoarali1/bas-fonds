// Caméra au clic molette, redescente automatique, baleine au dessus des falaises, brouillard de vision, options du panneau debug, mode attaque et défaite.
import test from 'node:test';
import assert from 'node:assert/strict';
import { launch, settle } from './helpers.mjs';
import { LV_H } from '../src/rules.js';

/** Luminosité moyenne de la page affichée (0 à 255), pour vérifier que le brouillard assombrit bien le décor. */
async function meanLuma(page) {
  const b64 = (await page.screenshot({ type: 'png' })).toString('base64');
  return page.evaluate(async (s) => {
    const img = await createImageBitmap(await (await fetch('data:image/png;base64,' + s)).blob());
    const c = new OffscreenCanvas(img.width, img.height), g = c.getContext('2d'); g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, img.width, img.height).data; let t = 0, n = 0;
    for (let i = 0; i < d.length; i += 16) { t += d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11; n++; }
    return t / n;
  }, b64);
}

test('caméra, descente, baleine, brouillard, options debug et mode attaque', { timeout: 1200000 }, async (t) => {
  const { browser, page, errors } = await launch();
  const ev = (code) => page.evaluate(code);
  const step = (name, fn) => t.test(name, fn);
  /** Pose un baudroie de niveau 0 à 7 m du héros i, tourné vers lui : il le voit tout de suite. */
  const hunter = (i) => ev(`(() => { const h = __sea.HEROES[${i}], e = __sea.spawnGuard('baudroie', 0, h.pos.x, h.pos.y + 7, Math.PI); e.alert = 0; return __sea.ENEMIES.indexOf(e); })()`);
  try {
    await page.click('.mb.big:has-text("Jouer")');
    await page.waitForFunction('__sea.state === "play"'); await settle(page, 0.4);

    await step('clic molette : glisser fait pivoter la caméra sans donner d\'ordre', async () => {
      const y0 = await ev('__sea.camS.yawT'), tgt0 = await ev('__sea.HEROES.map((h) => !!h.target)');
      await page.mouse.move(550, 250); await page.mouse.down({ button: 'middle' });
      await page.mouse.move(600, 250, { steps: 4 }); await page.mouse.move(650, 250, { steps: 4 }); await page.mouse.up({ button: 'middle' });
      const y1 = await ev('__sea.camS.yawT'), d = y1 - y0;
      assert.ok(Math.abs(Math.abs(d) - 0.7) < 0.06, 'cent pixels font environ 0,7 rad : ' + d);
      assert.deepEqual(await ev('__sea.HEROES.map((h) => !!h.target)'), tgt0, 'aucun ordre donné');
      await settle(page, 0.5);
      assert.ok(Math.abs(await ev('__sea.camS.yaw') - y1) < 0.05, 'la vue rejoint la nouvelle orientation');
      // dans l'autre sens, et un simple clic molette sans glisser ne change rien
      await page.mouse.move(650, 250); await page.mouse.down({ button: 'middle' }); await page.mouse.move(600, 250, { steps: 5 }); await page.mouse.up({ button: 'middle' });
      assert.ok(Math.abs((await ev('__sea.camS.yawT')) - (y1 - d / 2)) < 0.05, 'cinquante pixels en sens inverse font la moitié en sens inverse');
      const y2 = await ev('__sea.camS.yawT'); await page.mouse.click(500, 300, { button: 'middle' });
      assert.equal(await ev('__sea.camS.yawT'), y2);
    });

    await step('redescente automatique : environ 3 m par seconde, bien plus lente que la plongée', async () => {
      const hi = await ev('__sea.HEROES.findIndex((h) => h.active && !h.fish)'); assert.ok(hi >= 0, 'un héros qui redescend tout seul');
      const H = `__sea.HEROES[${hi}]`;
      await ev(`(() => { const h = ${H}; h.lvl = 1; h.alt = 8; h.lvT = 0.05; h.autoDown = false; })()`);
      await page.waitForFunction(`${H}.autoDown === true`, null, { timeout: 60000 });
      const a0 = await ev(`${H}.alt`), t0 = await ev('__sea.T');
      await settle(page, 1.2);
      const a1 = await ev(`${H}.alt`), t1 = await ev('__sea.T'), v = (a0 - a1) / (t1 - t0);
      assert.ok(v > 2.4 && v < 3.6, 'vitesse de redescente ' + v.toFixed(2) + ' m/s');
      await page.waitForFunction(`${H}.alt === 0`, null, { timeout: 120000 });
      assert.equal(await ev(`${H}.autoDown`), false, 'le drapeau retombe à l\'arrivée');
      // la plongée voulue reste vive
      await ev(`(() => { const h = ${H}; h.lvl = 1; h.alt = 8; h.lvT = 9; })()`); await ev(`__sea.dive(${hi})`);
      const t2 = await ev('__sea.T'); await page.waitForFunction(`${H}.alt < 2`, null, { timeout: 60000 });
      assert.ok(await ev(`__sea.T - ${t2}`) < 1.2, 'plongée manuelle rapide');
      assert.equal(await ev(`${H}.autoDown`), false);
    });

    await step('baleine : en plein ciel au dessus des falaises, ne détecte personne', async () => {
      const p = await ev('({ x: __sea.HEROES[1].pos.x, z: __sea.HEROES[1].pos.y })');
      const w = await ev(`(() => { const e = __sea.spawnGuard('baleine', 4, ${p.x}, ${p.z}, 0); return __sea.ENEMIES.indexOf(e); })()`);
      await ev('(() => { const h = __sea.HEROES[1]; h.lvl = 4; h.alt = 32; h.lvT = 30; })()');
      const alerts = await ev('__sea.game.alerts'); await settle(page, 1.2);
      const r = await ev(`(() => { const e = __sea.ENEMIES[${w}], h = __sea.HEROES[1]; return { sky: e.sky, y: e.g.position.y, alert: e.alert, sees: __sea.seesHero(e, h, e.g.position.y), cliff: Math.max(__sea.H(110, 0), __sea.H(0, 110), __sea.H(-115, 20)), hy: h.g.position.y }; })()`);
      assert.equal(r.sky, true);
      assert.ok(r.y >= 55, 'au dessus des falaises (hauteur du sol sous elle + 46 m) : ' + r.y);
      assert.ok(r.y > r.cliff + 8, 'plus haut que le sommet des falaises : ' + JSON.stringify(r));
      assert.equal(r.sees, false); assert.ok(r.alert <= 0);
      assert.equal(await ev('__sea.game.alerts'), alerts, 'aucune alerte');
      await ev('__sea.removeSpawned()'); await ev('(() => { const h = __sea.HEROES[1]; h.lvl = 0; h.lvT = 0; })()');
    });

    await step('brouillard de vision : décor assombri loin des héros, gardes lointains cachés', async () => {
      await ev('__sea.game.god = true'); await ev('__sea.setOpt("fow", false)'); await settle(page, 0.5);
      assert.equal(await ev('__sea.fowOn'), false);
      const bright = await meanLuma(page);
      const far = await ev('(() => { const h = __sea.HEROES[0]; const e = __sea.spawnGuard("requin", 1, h.pos.x + 90, h.pos.y, 0); return __sea.ENEMIES.indexOf(e); })()');
      const near = await ev('(() => { const h = __sea.HEROES[0]; const e = __sea.spawnGuard("requin", 1, h.pos.x, h.pos.y + 12, 0); return __sea.ENEMIES.indexOf(e); })()');
      await settle(page, 0.4);
      assert.equal(await ev(`__sea.ENEMIES[${far}].g.visible`), true, 'sans brouillard, tout est visible');
      await ev('__sea.setOpt("fow", true)'); await settle(page, 0.6);
      assert.equal(await ev('__sea.fowOn'), true);
      assert.equal(await ev(`__sea.ENEMIES[${far}].g.visible`), false, 'garde lointain caché');
      assert.equal(await ev(`__sea.ENEMIES[${near}].g.visible`), true, 'garde proche visible');
      const dark = await meanLuma(page);
      assert.ok(dark < bright - 1, 'le décor est plus sombre avec le brouillard : ' + bright.toFixed(1) + ' puis ' + dark.toFixed(1));
      // un garde en alerte reste visible de loin
      await ev(`__sea.ENEMIES[${far}].alert = 3`); await settle(page, 0.3);
      assert.equal(await ev(`__sea.ENEMIES[${far}].g.visible`), true, 'un garde en alerte reste visible');
      await ev('__sea.setOpt("fow", false)'); await settle(page, 0.4);
      assert.equal(await ev('__sea.fowOn'), false); assert.equal(await ev(`__sea.ENEMIES[${far}].g.visible`), true);
      await ev('__sea.removeSpawned()'); await ev('__sea.game.god = false');
    });

    await step('panneau debug : brouillard, mode attaque, son, gardes figés, reflets, réglages enregistrés', async () => {
      await page.keyboard.press('F9'); await page.waitForSelector('button:text-is("Brouillard de vision")', { state: 'visible' });
      const flag = (k) => ev(`JSON.parse(localStorage.getItem('sls.opts') || '{}').${k}`);
      assert.equal(await ev('__sea.game.fow'), false); assert.equal(await ev('__sea.game.attack'), 'off');
      await page.click('button:text-is("Brouillard de vision")'); await settle(page, 0.3);
      assert.equal(await ev('__sea.game.fow'), true); assert.equal(await flag('fow'), true); assert.equal(await ev('__sea.fowOn'), true);
      await page.click('button:text-is("Brouillard de vision")'); assert.equal(await ev('__sea.game.fow'), false); assert.equal(await flag('fow'), false);
      await page.click('button[data-attack="capture"]'); assert.equal(await ev('__sea.game.attack'), 'capture'); assert.equal(await flag('attack'), 'capture');
      await page.click('button[data-attack="mort"]'); assert.equal(await ev('__sea.game.attack'), 'mort'); assert.equal(await flag('attack'), 'mort');
      await page.click('button[data-attack="off"]'); assert.equal(await ev('__sea.game.attack'), 'off'); assert.equal(await flag('attack'), 'off');
      await page.click('button:text-is("Son coupé")'); assert.equal(await ev('__sea.opts.muted'), true); assert.equal(await flag('muted'), true);
      await page.click('button:text-is("Son coupé")'); assert.equal(await ev('__sea.opts.muted'), false);
      await page.click('button:text-is("Gardes figés")'); assert.equal(await ev('__sea.game.freeze'), true);
      await page.click('button:text-is("Gardes figés")'); assert.equal(await ev('__sea.game.freeze'), false);
      const slider = page.locator('input[title^="Opacité des reflets"]');
      await slider.evaluate((i) => { i.value = '10'; i.dispatchEvent(new Event('input', { bubbles: true })); });
      assert.equal(await ev('__sea.opts.caus'), 0.1); assert.equal(await flag('caus'), 0.1);
      assert.match(await ev('document.body.innerText'), /Reflets des vagues 10 %/);
      await page.keyboard.press('F9');
    });

    await step('mode attaque désactivé : un héros repéré déclenche seulement l\'alerte', async () => {
      assert.equal(await ev('__sea.game.attack'), 'off');
      const a0 = await ev('__sea.game.alerts'); await hunter(0);
      await ev('__sea.setSpeed(3)'); await page.waitForFunction(`__sea.game.alerts > ${a0}`, null, { timeout: 60000 });
      await settle(page, 1);
      assert.equal(await ev('__sea.HEROES[0].dead'), false); assert.equal(await ev('__sea.attacks.length'), 0);
      assert.equal(await ev('__sea.game.state'), 'play');
    });

    await step('mode mort : le héros repéré est dévoré, reste ventre en l\'air, sa taille ne change pas', async () => {
      await ev('__sea.startMission()'); await page.waitForFunction('__sea.state === "play"'); await settle(page, 0.5);
      await ev('__sea.setOpt("attack", "mort")'); await ev('__sea.setSpeed(3)');
      const s0 = await ev('__sea.HEROES[0].g.scale.x'); await hunter(0);
      await page.waitForFunction('__sea.HEROES[0].dead === true', null, { timeout: 90000 });
      assert.equal(await ev('__sea.attacks.length'), 1, 'une attaque en cours');
      assert.equal(await ev('__sea.game.state'), 'play', 'les autres héros continuent');
      assert.match(await ev("[...document.querySelectorAll('.chip.dead')].map((c) => c.textContent).join('|')"), /Mort/);
      await page.waitForFunction('__sea.attacks.length === 0', null, { timeout: 120000 });
      const end = await ev('(() => { const h = __sea.HEROES[0]; return { vis: h.g.visible, s: h.g.scale.x, rz: h.g.rotation.z, y: h.g.position.y, dead: h.dead, alt: h.alt }; })()');
      assert.equal(end.dead, true); assert.equal(end.vis, true, 'le héros mort reste dans la scène');
      assert.ok(Math.abs(end.s - s0) < 1e-6, 'taille inchangée : ' + end.s + ' contre ' + s0);
      assert.ok(Math.abs(end.rz - Math.PI) < 0.05, 'ventre en l\'air : ' + end.rz);
      assert.ok(end.alt < 0.5, 'le héros mort est redescendu');
      assert.equal(await ev('__sea.game.state'), 'play');
      // un héros mort ne bouge plus et ne se laisse pas commander
      await ev('__sea.orderMove(0, 0, 0, true)'); await settle(page, 0.5);
      assert.equal(await ev('!!__sea.HEROES[0].target'), false);
    });

    await step('mode mort : la Seiche camouflée à l\'arrêt n\'est pas repérée', async () => {
      const si = await ev('__sea.HEROES.findIndex((h) => h.id === "seiche")'); assert.ok(si >= 0);
      await settle(page, 0.5); assert.equal(await ev(`__sea.HEROES[${si}].camo`), true, 'camouflée quand elle ne bouge pas');
      await hunter(si); await settle(page, 2.5);
      assert.equal(await ev(`__sea.HEROES[${si}].dead`), false); assert.equal(await ev(`!!__sea.HEROES[${si}].atk`), false, 'aucune attaque sur la Seiche (le garde peut se tourner vers un autre héros)');
      await ev('__sea.removeSpawned()');
    });

    await step('mode mort : le garde descend jusqu\'au héros, le héros ne remonte pas vers lui', async () => {
      await ev('__sea.setSpeed(3)');
      // un poisson globe de niveau 3, à 24 m au dessus, repère un héros resté au sol
      await ev(`(() => { const h = __sea.HEROES[1]; h.lvl = 0; h.alt = 0; h.lvT = 0; __sea.HEROES.forEach((o, i) => { if (i !== 1 && !o.dead) o.pos.set(o.pos.x < 0 ? o.pos.x + 90 : o.pos.x - 90, o.pos.y); }); })()`); await settle(page, 0.5);
      const gi = await ev('(() => { const h = __sea.HEROES[1], e = __sea.spawnGuard("globe", 3, h.pos.x, h.pos.y + 7, Math.PI); e.alert = 0; return __sea.ENEMIES.indexOf(e); })()');
      const nominal = await ev(`(() => { const e = __sea.ENEMIES[${gi}]; return __sea.H(e.x, e.z) + ${3 * LV_H}; })()`);
      await ev(`(() => {
        const h = __sea.HEROES[1], e = __sea.ENEMIES[${gi}]; window.__s = { y0: h.g.position.y, gMin: 1e9, hMax: -1e9, gap: 1e9, done: false };
        const f = () => {
          const a = h.atk;
          if (a) { window.__s.gMin = Math.min(window.__s.gMin, e.g.position.y); window.__s.hMax = Math.max(window.__s.hMax, h.g.position.y);
            if (a.t >= 0.5) { e.c.mouth.updateWorldMatrix(true, false); window.__s.gap = Math.min(window.__s.gap, Math.abs(e.c.mouth.matrixWorld.elements[13] - window.__s.y0)); } }
          if (h.dead && !a && window.__s.hMax > -1e9) window.__s.done = true; else requestAnimationFrame(f);
        };
        requestAnimationFrame(f);
      })()`);
      await page.waitForFunction('window.__s && window.__s.done', null, { timeout: 180000 });
      const s = await ev('window.__s');
      assert.equal(await ev('__sea.HEROES[1].dead'), true);
      assert.ok(nominal - s.gMin > 15, 'le garde est descendu de ' + (nominal - s.gMin).toFixed(1) + ' m');
      assert.ok(s.gMin < s.y0 + 4, 'son centre arrive près de la hauteur du héros : ' + s.gMin.toFixed(1) + ' contre ' + s.y0.toFixed(1));
      // le garde ne descend pas sous sa lévitation : un héros posé au fond est relevé de deux mètres au plus, et non de vingt et quelques comme avant
      assert.ok(s.hMax - s.y0 < 3, 'le héros ne remonte pas vers le garde : ' + (s.hMax - s.y0).toFixed(2) + ' m');
      assert.ok(s.gap < 2.5, 'la gueule se trouve à la hauteur du héros : ' + s.gap.toFixed(2) + ' m d\'écart');
      // la morsure finie, le garde regagne son niveau
      await settle(page, 4);
      const [back, nominalNow] = await ev(`(() => { const e = __sea.ENEMIES[${gi}]; return [e.g.position.y, __sea.H(e.x, e.z) + ${3 * LV_H}]; })()`);
      assert.ok(Math.abs(back - nominalNow) < 0.6, 'le garde remonte à son niveau : ' + back.toFixed(1) + ' contre ' + nominalNow.toFixed(1));
      await ev('__sea.removeSpawned()');
    });

    await step('mode mort : toute l\'équipe dévorée donne l\'écran de défaite', async () => {
      const idx = await ev('__sea.HEROES.map((h, i) => (h.active && !h.dead ? i : -1)).filter((i) => i >= 0)');
      assert.ok(idx.length >= 1);
      for (const i of idx) {
        const k = await hunter(i);
        // un héros camouflé échappe au repérage : on le fait attaquer directement pour tester la défaite
        if (await ev(`__sea.HEROES[${i}].camo`)) assert.equal(await ev(`__sea.startAttack(__sea.ENEMIES[${k}], __sea.HEROES[${i}])`), true);
      }
      await page.waitForFunction('__sea.game.state === "end"', null, { timeout: 240000 });
      assert.equal(await ev('__sea.HEROES.filter((h) => h.active).every((h) => h.dead)'), true);
      const txt = await ev('document.body.innerText');
      assert.match(txt, /équipe dévorée/i); assert.match(txt, /mission échouée/i);
      assert.equal(await page.locator('button:has-text("Continuer à jouer")').isVisible(), false, 'pas de suite possible après la défaite');
    });

    await step('nouvelle mission : tout le monde revit', async () => {
      await ev('__sea.startMission()'); await page.waitForFunction('__sea.state === "play"'); await settle(page, 0.5);
      assert.equal(await ev('__sea.HEROES.filter((h) => h.active).some((h) => h.dead || h.atk)'), false);
      assert.equal(await ev('__sea.attacks.length'), 0);
      assert.equal(await page.locator('.chip.dead').count(), 0);
      assert.ok(Math.abs(await ev('__sea.HEROES[0].g.rotation.z')) < 0.05, 'plus ventre en l\'air');
    });

    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
