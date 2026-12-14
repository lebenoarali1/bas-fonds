// SCN06/SCN07 : les quatre héros valident leur pouvoir dans la zone assignée avant l'ouverture narrative de la cour.
import test from 'node:test';
import assert from 'node:assert/strict';
import { launch, settle, until } from './helpers.mjs';

test('Bagne : les quatre épreuves d’entrée conditionnent la cour', { timeout: 300000 }, async (t) => {
  const { browser, page, errors } = await launch();
  const setHero = async (id, x, z, level = 0) => page.evaluate(({ id, x, z, level }) => {
    const h = window.__sea.HEROES.find(q => q.id === id);
    h.active = true; h.locked = false; h.dead = false; h.state = 'free';
    h.target = null; h.queue = []; h.useP = null; h.act = null; h.dash = null; h.cd = 0;
    h.lvl = level; h.alt = level * 6; h.lvT = 8; h.seenT = 0; h.alSeen = 0;
    h.camoT = 0; h.camoSent = false; h.pos.set(x, z);
    return window.__sea.HEROES.indexOf(h);
  }, { id, x, z, level });
  const start = async () => {
    await page.evaluate(() => {
      window.__sea.game.fromEditor = false;
      window.__sea.game.sel.level = 'bagne';
      window.__sea.startMission();
    });
    await until(page, '__sea.state === "play" && __sea.level.name === "Bagne de la Vase"', 60);
    for (let i = 0; i < 80; i++) {
      if (!(await page.evaluate(() => window.__sea.cinemaOn()))) break;
      await page.evaluate(() => window.__sea.cinemaSkip());
      await settle(page, 0.1);
    }
    await until(page, '!__sea.cinemaOn()', 60);
  };
  const cast = async (id, x, z, level, target) => {
    const index = await setHero(id, x, z, level);
    await settle(page, 0.1);
    const ok = await page.evaluate(({ index, target }) => window.__sea.castSkill(index, target), { index, target });
    assert.equal(ok, true, id + ' : pouvoir refusé');
  };
  try {
    await start();
    await page.evaluate(() => window.__sea.ENEMIES.forEach(e => { e.harmless = true; e.alert = 0; e.gauge = 0; }));

    await t.test('la cour à quatre reste verrouillée tant que les quatre épreuves ne sont pas acquises', async () => {
      for (const id of ['seiche', 'murene', 'crabe', 'calamar']) await setHero(id, 26, -30, 0);
      await settle(page, 0.2);
      assert.equal(await page.evaluate(() => window.__sea.firedEv.has('a5_cour')), false);
      assert.equal(await page.evaluate(() => window.__sea.firedEv.has('epreuves_bagne')), false);
    });

    await t.test('Seiche : Mirage ou camouflage au poste des cachots', async () => {
      await cast('seiche', -83, 56, 0, { x: -77, z: 56 });
      await until(page, "window.__sea.firedEv.has('trial_seiche')", 2, 0.1);
    });

    await t.test('Murène : Éclair au même poste, au niveau autorisé', async () => {
      await cast('murene', -70, 50, 4, { x: -60, z: 50 });
      await until(page, "window.__sea.firedEv.has('trial_murene')", 2, 0.1);
    });

    await t.test('Crabe : Fracas à la brèche', async () => {
      await cast('crabe', -30, 46, 1, { x: -24, z: 46 });
      await until(page, "window.__sea.firedEv.has('trial_crabe')", 2, 0.1);
    });

    await t.test('Calamar : Encre dans les archives', async () => {
      await cast('calamar', 10, -42, 3, null);
      await until(page, "window.__sea.firedEv.has('trial_calamar')", 2, 0.1);
      assert.equal(await page.evaluate(() => window.__sea.firedEv.has('epreuves_bagne')), true);
    });

    await t.test('après réussite des quatre épreuves, la cour peut être atteinte par l’équipe', async () => {
      for (const id of ['seiche', 'murene', 'crabe', 'calamar']) await setHero(id, 26, -30, 0);
      await until(page, "window.__sea.firedEv.has('a5_cour')", 5, 0.1);
      assert.equal(await page.evaluate(() => window.__sea.firedEv.has('epreuves_bagne')), true);
    });

    assert.deepEqual(errors, [], 'aucune erreur navigateur');
  } finally {
    await browser.close();
  }
});
