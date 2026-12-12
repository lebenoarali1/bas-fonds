// Détection progressive (jauge), états du garde, bruit de la course, enquête, camouflage de la Seiche à 2 m.
import test from 'node:test';
import assert from 'node:assert/strict';
import { launch, settle } from './helpers.mjs';

test('jauge de détection, suspicion, alerte, bruit et camouflage', { timeout: 900000 }, async (t) => {
  const { browser, page, errors } = await launch();
  const ev = (code) => page.evaluate(code);
  const step = (name, fn) => t.test(name, fn);
  /** Ne garde actif que le héros d'identifiant id et renvoie son index. */
  const only = (id) => ev(`(() => { let k = -1; __sea.HEROES.forEach((h, i) => { h.active = h.id === '${id}'; if (h.active) k = i; }); return k; })()`);
  /** Pose un baudroie de niveau 0 à dist mètres au sud du héros k, tourné vers lui (face = true) ou dos à lui. */
  const guard = (k, dist, face = true, kind = 'baudroie') => ev(`(() => { const h = __sea.HEROES[${k}], e = __sea.spawnGuard('${kind}', 0, h.pos.x, h.pos.y + ${dist}, ${face ? 'Math.PI' : '0'}); return __sea.ENEMIES.indexOf(e); })()`);
  const E = (i) => `__sea.ENEMIES[${i}]`;
  try {
    await page.click('.mb.big:has-text("Jouer")');
    await page.waitForFunction('__sea.state === "play"'); await settle(page, 0.4);
    const k = await only('crabe');

    await step('un héros immobile vu : la jauge monte, suspicion jaune, puis alerte rouge', async () => {
      const i = await guard(k, 7); const e = E(i);
      await settle(page, 0.9);
      const g = await ev(`${e}.gauge`);
      assert.ok(g > 0.1 && g < 0.95, 'jauge en cours de remplissage : ' + g);
      assert.equal(await ev(`${e}.alert`), 0, 'pas encore d\'alerte');
      assert.equal(await ev(`${e}.fs`), 2, 'zone jaune en suspicion');
      assert.equal(await ev(`${e}.gaugeS.visible`), true, 'arc de jauge affiché');
      assert.equal(await ev(`${e}.mv`), 0, 'la ronde est arrêtée');
      await settle(page, 2.6);
      assert.ok(await ev(`${e}.alert`) > 0, 'alerte après le temps de remplissage');
      assert.equal(await ev(`${e}.fs`), 1, 'zone rouge en alerte');
      assert.equal(await ev(`${e}.gaugeS.visible`), false, 'plus d\'arc en alerte');
      assert.ok(await ev('__sea.HEROES[' + k + '].seenT') > 0, 'le héros est signalé repéré');
      assert.ok(await ev('__sea.game.alerts') >= 1);
      await ev('__sea.removeSpawned()');
    });

    await step('héros qui sort du champ à g = 0,5 : jauge vide en 1,5 s, zone orange', async () => {
      const i = await guard(k, 7, false); const e = E(i);
      await ev(`${e}.gauge = 0.5`); const t0 = await ev('__sea.T');
      await page.waitForFunction(`${e}.gauge === 0`, null, { timeout: 60000 });
      const dt = (await ev('__sea.T')) - t0; assert.ok(dt > 1.3 && dt < 1.9, 'durée de retombée ' + dt.toFixed(2));
      await settle(page, 0.1);
      assert.equal(await ev(`${e}.fs`), 0, 'zone orange au calme');
      await ev('__sea.removeSpawned()');
    });

    await step('bruit : à 10 m le garde calme enquête, à 14 m non ; il revient ensuite à sa ronde', async () => {
      const i = await guard(k, 10, false), j = await guard(k, 14, false);
      const p = await ev(`({ x: __sea.HEROES[${k}].pos.x, z: __sea.HEROES[${k}].pos.y })`);
      await ev(`__sea.emitNoise({ x: ${p.x}, z: ${p.z}, radius: 12, source: 'test' })`);
      assert.ok(await ev(`!!${E(i)}.inv`), 'le garde à 10 m enquête');
      assert.ok(await ev(`!${E(j)}.inv`), 'le garde à 14 m ne bouge pas');
      await ev(`__sea.emitNoise({ x: ${p.x}, z: ${p.z}, radius: 25, source: 'test' })`);
      assert.ok(await ev(`!!${E(j)}.inv`), 'distraction bruyante : le garde à 14 m entend à 25 m');
      await ev(`__sea.HEROES[${k}].active = false`); // la source du bruit disparaît : le garde ne la verra pas en arrivant
      await ev('__sea.setSpeed(3)');
      await page.waitForFunction(`${E(i)}.inv && ${E(i)}.inv.phase === 'look'`, null, { timeout: 120000 });
      assert.equal(await ev(`${E(i)}.fs`), 2, 'zone jaune pendant l\'enquête');
      const t0 = await ev('__sea.T');
      await page.waitForFunction(`!${E(i)}.inv`, null, { timeout: 120000 });
      const dt = (await ev('__sea.T')) - t0; assert.ok(dt > 3.5 && dt < 4.8, 'attente sur place ' + dt.toFixed(2));
      assert.equal(await ev(`${E(i)}.fs`), 0, 'zone orange après l\'enquête');
      await ev(`__sea.setSpeed(1); __sea.removeSpawned(); __sea.HEROES[${k}].active = true`);
    });

    await step('un héros qui court émet du bruit, un héros qui marche non', async () => {
      const hx = await ev(`__sea.HEROES[${k}].pos.x`), hz = await ev(`__sea.HEROES[${k}].pos.y`);
      const i = await ev(`(() => { const e = __sea.spawnGuard('baudroie', 0, ${hx} + 6, ${hz} + 6, 0); return __sea.ENEMIES.indexOf(e); })()`);
      await ev(`__sea.orderMove(${k}, ${hx} + 3, ${hz} - 1, false)`); await settle(page, 0.5);
      assert.ok(await ev(`!${E(i)}.inv`), 'la marche est silencieuse');
      await ev(`${E(i)}.gauge = 0`);
      await ev(`__sea.orderMove(${k}, ${hx} - 3, ${hz} + 2, true)`); await settle(page, 0.5);
      assert.ok(await ev(`!!${E(i)}.inv || ${E(i)}.gauge > 0`), 'la course est entendue');
      await ev('__sea.removeSpawned()');
    });

    await step('Seiche immobile : invisible à 3 m, repérée à 1,7 m (3D)', async () => {
      const s = await only('seiche');
      await settle(page, 0.5);
      assert.equal(await ev(`__sea.HEROES[${s}].camo`), true, 'camouflée à l\'arrêt');
      const far = await guard(s, 3, true, 'globe'), e = E(far);
      await settle(page, 4);
      assert.equal(await ev(`${e}.gauge`), 0, 'jauge à 0 à 3 m');
      assert.equal(await ev(`${e}.alert`), 0);
      await ev('__sea.removeSpawned()');
      const near = await guard(s, 1.2, true, 'globe'), f = E(near);
      await settle(page, 1.2);
      assert.ok(await ev(`${f}.gauge > 0 || ${f}.alert > 0`), 'la jauge monte à moins de 2 m');
      await ev('__sea.removeSpawned()');
    });

    assert.deepEqual(errors, [], 'aucune erreur dans la console');
  } finally { await browser.close(); }
});
