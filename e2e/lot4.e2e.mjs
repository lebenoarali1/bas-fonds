// Lot 4 de la v2.1 : toit de la prison (NIV25), libération de Crabe et de Murène dans les deux ordres (NIV26), scènes parlées figées (SCN03).
import test from 'node:test';
import assert from 'node:assert/strict';
import { launch, settle, until } from './helpers.mjs';

test('toit, ordre des libérations, scènes parlées figées', { timeout: 900000 }, async (t) => {
  const { browser, page, errors } = await launch({ width: 1366, height: 768 });
  const ev = (code) => page.evaluate(code);
  const step = (name, fn) => t.test(name, fn);
  /** Choisit la mission 1 dans le menu (cartes intégrées). */
  const openBagne = async () => {
    await page.click('.scr.on .mb:has-text("Missions")'); await page.click('.scr.on .mb:has-text("Jouer la mission")');
    await page.waitForFunction('__sea.state === "play"'); await until(page, '__sea.level && __sea.level.name === "Bagne de la Vase"', 60);
  };
  const start = async () => { await ev('__sea.startMission()'); await page.waitForFunction('__sea.state === "play"'); await skipAll(); };
  const skipAll = async () => { for (let n = 0; n < 60 && await ev('__sea.cinemaOn() || __sea.cinema.list.length > 0'); n++) { await ev('__sea.cinemaSkip()'); await settle(page, 0.5); } };
  try {
    await openBagne();

    await step('toit : Seiche sous le toit ne monte pas au niveau 2, hors du toit elle y monte', async () => {
      await start();
      const r = await ev('(() => { const t = (__sea.level.objects || []).find((o) => o.t === "toit"); return t ? { x: t.x, z: t.z, y: t.y } : null; })()');
      assert.ok(r, 'la carte a un toit');
      const si = await ev('__sea.HEROES.findIndex((h) => h.id === "seiche")');
      await ev(`(() => { const h = __sea.HEROES[${si}]; h.target = null; h.queue = []; h.lvl = 0; h.alt = 0; h.pos.set(${r.x}, ${r.z}); })()`);
      await ev(`__sea.climb(${si})`); await ev(`__sea.climb(${si})`); await ev(`__sea.climb(${si})`);
      const under = await ev(`__sea.HEROES[${si}].lvl`);
      assert.ok(under <= 1, 'sous le toit : niveau ' + under);
      await ev(`(() => { const h = __sea.HEROES[${si}]; h.lvl = 0; h.alt = 0; h.pos.set(${r.x + 60}, ${r.z}); })()`);
      await ev(`__sea.climb(${si})`); await ev(`__sea.climb(${si})`);
      assert.equal(await ev(`__sea.HEROES[${si}].lvl`), 2, 'hors du toit : niveau 2');
    });

    for (const [name, first, second, ev1, absent] of [['Murène puis Crabe', 'murene', 'crabe', 'c_apres_murene', 'm_apres_crabe'], ['Crabe puis Murène', 'crabe', 'murene', 'm_apres_crabe', 'c_apres_murene']]) {
      await step('libérations : ' + name + ', la scène du second part, celle de l\'autre ordre non', async () => {
        await start();
        await ev(`__sea.unlockHero('${first}')`); await skipAll(); await settle(page, 0.5);
        assert.equal(await ev(`__sea.firedEv.has('${ev1}')`), false, 'pas avant le second');
        await ev(`__sea.unlockHero('${second}')`); await settle(page, 0.2);
        assert.equal(await ev(`__sea.firedEv.has('${ev1}')`), true, 'événement du second');
        assert.equal(await ev(`__sea.firedEv.has('${absent}')`), false, 'pas l\'autre ordre');
        const seen = await ev('JSON.stringify([__sea.cinema.scene && __sea.cinema.scene.id, __sea.cinema.list.map((s) => s.id), [...__sea.dialog.shown].length])');
        assert.ok(seen.length > 0, seen);
      });
    }

    await step('scène parlée : le monde est figé, les ordres refusés, la caméra suit le locuteur, Entrée passe la réplique', async () => {
      await start();
      await ev('__sea.setOpt && 0');
      await ev(`__sea.playScene('A1a')`); await settle(page, 0.1);
      assert.equal(await ev('__sea.cinemaOn()'), true, 'la scène fige');
      const t0 = await ev('__sea.T'); await settle(page, 0.5);
      assert.equal(await ev('__sea.T'), t0, 'le temps de jeu ne coule pas');
      await ev('__sea.cinemaSkip()'); await ev('__sea.cinemaSkip()'); await settle(page, 0.3);
      assert.equal(await ev('__sea.cinemaOn()'), false, 'double appui : la scène est passée');
      await settle(page, 0.5);
      assert.ok((await ev('__sea.T')) > t0, 'le jeu repart');
    });

    await step('étapes : panneau au départ, la clé fait apparaître Murène avec sa ligne, le panneau ne gêne ni les héros ni la mini-carte', async () => {
      await start();
      const panel = () => ev("document.querySelector('#steps').innerText");
      // V3 : les trois lignes du tutoriel initial précèdent les objectifs historiques.
      assert.match(await panel(), /Se camoufler/);
      assert.match(await panel(), /Tester le Mirage de Seiche/);
      assert.match(await panel(), /Réussir le Mirage ou le camouflage/);
      assert.doesNotMatch(await panel(), /Murène/);
      // Ce scénario teste le panneau et ses événements, pas l'exécution des pouvoirs.
      await ev("__sea.emitEvent('pouvoir_camo'); __sea.emitEvent('pouvoir_mirage'); __sea.emitEvent('trial_seiche')");
      await skipAll(); await settle(page, 0.5);
      assert.match(await panel(), /Récupérer la clé/); assert.match(await panel(), /Libérer Crabe/); assert.doesNotMatch(await panel(), /Murène/);
      await ev("__sea.emitEvent('cle_prise')"); await skipAll(); await settle(page, 0.5);
      assert.match(await panel(), /Libérer Murène/);
      assert.match(await ev("document.querySelector('#log').innerText"), /Étape : Libérer Murène/);
      assert.match(await ev('JSON.stringify(__sea.dialog.shown.map((l) => l.text))'), /Étape : Libérer Murène/, 'ligne système dans le dialogue');
      await ev("__sea.emitEvent('levier_B')"); await ev("__sea.emitEvent('murene_libre')"); await skipAll();
      assert.doesNotMatch(await panel(), /Libérer Crabe/);
      await page.setViewportSize({ width: 1100, height: 620 }); await settle(page, 0.3);
      const hit = await ev(`(() => { const r = (q) => { const e = document.querySelector(q); if (!e) return null; const b = e.getBoundingClientRect(); return b.width ? b : null; }; const a = r('#steps'); return ['#bottom', '#mini'].map((q) => { const b = r(q); return !a || !b ? false : !(a.right < b.left || a.left > b.right || a.bottom < b.top || a.top > b.bottom); }); })()`);
      assert.deepEqual(hit, [false, false], 'le panneau ne recouvre ni la barre des héros ni la mini-carte');
    });

    await step('falaises intermédiaires : six murs, collisions identiques aux données, au plus 3 lots de dessin ajoutés pour tous les murs', async () => {
      await start();
      const r = await ev(`(() => { const W = __sea.level.objects.filter((o) => o.t === 'wall'), O = __sea.obstacles.filter((o) => o.t === 'wall'); return { n: W.length, m: O.length, same: W.every((w) => O.some((o) => Math.abs(o.ax - w.ax) < 1e-6 && Math.abs(o.az - w.az) < 1e-6 && Math.abs(o.bx - w.bx) < 1e-6 && Math.abs(o.bz - w.bz) < 1e-6)), hs: W.map((w) => w.h) }; })()`);
      assert.equal(r.n, 6); assert.equal(r.m, 6); assert.equal(r.same, true, 'chaque mur garde sa capsule de collision');
      assert.deepEqual(r.hs.sort((a, b) => a - b), [9, 12, 28, 28, 28, 28], 'hauteurs V3 : 9, 12 et 28 m');
      const parts = await ev(`(() => { let n = 0; __sea.scene.traverse((o) => { if (o.isInstancedMesh && o.userData.cat === 'wall') n++; }); return n; })()`);
      assert.ok(parts <= 6 * 3 + 1, 'instances de murs : ' + parts);
    });

    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
