// Capture, blessure et défaite (OBJ06) : un garde en alerte à moins de 3 m attrape, le héros est recraché blessé sur place, la défaite vient quand plus personne n'est libre.
import test from 'node:test';
import assert from 'node:assert/strict';
import { launch, settle, until } from './helpers.mjs';

test('en jeu : capture à 3 m, héros recraché blessé, sélection, défaite, alarme scriptée', { timeout: 900000 }, async (t) => {
  const { browser, page, errors } = await launch();
  const ev = (code) => page.evaluate(code);
  const step = (name, fn) => t.test(name, fn);
  const hero = (id) => ev(`__sea.HEROES.findIndex((h) => h.id === '${id}')`);
  /** Charge une carte sans gardes, avec un déclencheur d'alarme sur le départ si demandé, et lance la mission. */
  const start = async (alarm) => {
    await ev(`(() => { const L = JSON.parse(JSON.stringify(__sea.level)), s = L.start;
      L.enemies = []; L.sonars = []; L.npcs = []; L.objects = []; L.triggers = ${alarm ? "[{ t: 'alarm', x: s.x, z: s.z, r: 12 }]" : '[]'};
      __sea.loadLevel(L); __sea.game.fromEditor = true; __sea.setQ(2); })()`);
    await ev('__sea.startMission()'); await page.waitForFunction('__sea.state === "play"'); await settle(page, 0.4);
    await ev('__sea.setOpt("attack", "capture"); __sea.setSpeed(3)');
  };
  /** Pose un garde de niveau 0 en alerte et un héros à d mètres devant lui, les autres héros restent au départ (loin). */
  const face = async (k, d) => {
    await ev('__sea.removeSpawned()');
    const S = await ev('__sea.level.start'); const gx = S.x + 10, gz = S.z - 40;
    await ev(`(() => { const h = __sea.HEROES[${k}]; h.target = null; h.queue = []; h.lvl = 0; h.alt = 0; h.pos.set(${gx} + ${d}, ${gz}); })()`);
    const gi = await ev(`(() => { const e = __sea.spawnGuard('baudroie', 0, ${gx}, ${gz}, Math.PI / 2); e.gauge = 1; e.alert = 1.4; return __sea.ENEMIES.indexOf(e); })()`);
    return { gi, gx, gz };
  };
  try {
    await start(false);
    const k = await hero('crabe');
    await ev(`__sea.select(${k})`);
    let ctx;

    await step('un héros entravé ne reprend aucun ordre résiduel', async () => {
      await ev(`(() => { const h = __sea.HEROES[${k}]; h.state = 'netted'; h.nettedByShot = true; h.netLeft = 10;
        h.target = new h.pos.constructor(h.pos.x + 5, h.pos.y); h.queue = [[h.pos.x + 8, h.pos.y]]; h.run = true; })()`);
      await settle(page, 0.1);
      assert.equal(await ev(`__sea.HEROES[${k}].state`), 'netted');
      assert.equal(await ev(`__sea.HEROES[${k}].target`), null);
      assert.equal(await ev(`__sea.HEROES[${k}].queue.length`), 0);
      assert.equal(await ev(`__sea.HEROES[${k}].run`), false);
    });
    await start(false);
    await ev(`__sea.select(${k})`);

    await step('garde en alerte à 3,1 m : pas de capture', async () => {
      await ev('__sea.setSpeed(0)');
      ctx = await face(k, 3.1);
      // V3 : une poursuite peut franchir 3 m en 1,5 s. Mesurer la frontière
      // sur un seul pas, avec placement et assertions dans la même tâche JS.
      const boundary = await ev(`(() => {
        const e = __sea.ENEMIES[${ctx.gi}], h = __sea.HEROES[${k}];
        e.x = ${ctx.gx}; e.z = ${ctx.gz}; h.pos.set(e.x + 3.1, e.z);
        __sea.setSpeed(3); __sea.advance(0.003, 0.001);
        return { distance: Math.hypot(h.pos.x - e.x, h.pos.y - e.z),
          attacks: __sea.attacks.length, state: h.state, alert: e.alert };
      })()`);
      assert.ok(boundary.distance > 3, 'distance encore supérieure à 3 m');
      assert.equal(boundary.attacks, 0);
      assert.equal(boundary.state, 'free');
      assert.ok(boundary.alert > 0, 'le garde voit toujours le héros');
    });

    await start(false);
    await ev(`__sea.select(${k})`);
    let at;
    await step('garde en alerte à 2,9 m : capture, ordres perdus, la sélection passe à un héros libre', async () => {
      // Nouveau garde et héros libre : ne pas réutiliser une poursuite déjà engagée au sous-test précédent.
      await ev('__sea.setSpeed(0)');
      ctx = await face(k, 2.9);
      await ev(`(() => { const h = __sea.HEROES[${k}]; if (h.state !== 'free') throw new Error('héros déjà capturé avant le scénario'); h.target = new h.pos.constructor(${ctx.gx} + 2.5, ${ctx.gz}); h.queue = [[${ctx.gx} + 2.2, ${ctx.gz}]]; h.lvl = 1; __sea.setSpeed(3); })()`);
      await until(page, `__sea.HEROES[${k}].state === 'captured'`, 30);
      at = await ev(`(() => { const h = __sea.HEROES[${k}]; return { x: h.pos.x, z: h.pos.y }; })()`);
      assert.equal(await ev('__sea.attacks.length'), 1);
      assert.equal(await ev(`__sea.HEROES[${k}].target`), null, 'ordres perdus');
      assert.equal(await ev(`__sea.HEROES[${k}].lvl`), 0, 'redescend au niveau 0');
      assert.equal(await ev(`__sea.HEROES[${k}].dead`), false, 'capturé n\'est pas mort');
      assert.notEqual(await ev('__sea.selected'), k, 'la sélection a changé');
      assert.equal(await ev('__sea.game.captures'), 1);
      assert.match(await ev("document.querySelector('#log').innerText"), /Crabe est capturé/);
      assert.match(await ev("[...document.querySelectorAll('.chip.wounded')].map((c) => c.textContent).join('|')"), /Capturé/);
    });

    await step('un seul héros à la fois : le garde qui attaque n\'en attrape pas un second', async () => {
      const o = await hero('murene');
      await ev(`(() => { const h = __sea.HEROES[${o}]; h.pos.set(${ctx.gx} - 2, ${ctx.gz} + 1); })()`);
      await settle(page, 1);
      assert.equal(await ev(`__sea.HEROES[${o}].state`), 'free');
      assert.equal(await ev('__sea.attacks.length'), 1);
      await ev(`(() => { const h = __sea.HEROES[${o}]; h.pos.set(__sea.level.start.x + 5, __sea.level.start.z - 5); })()`);
    });

    await step('au bout de la boucle : recraché blessé sur place (à 0,1 m), le garde reste en alerte, plus personne ne le voit', async () => {
      await until(page, `__sea.HEROES[${k}].state === 'wounded'`, 120);
      const p = await ev(`(() => { const h = __sea.HEROES[${k}]; return { x: h.pos.x, z: h.pos.y }; })()`);
      assert.ok(Math.hypot(p.x - at.x, p.z - at.z) < 0.1, 'même endroit : ' + JSON.stringify([p, at]));
      assert.equal(await ev('__sea.attacks.length'), 0);
      assert.equal(await ev(`__sea.HEROES[${k}].dead`), false);
      assert.match(await ev("document.querySelector('#log').innerText"), /Crabe est blessé/);
      assert.match(await ev("[...document.querySelectorAll('.chip.wounded')].map((c) => c.textContent).join('|')"), /Blessé/);
      assert.ok(await ev(`__sea.ENEMIES[${ctx.gi}].gauge >= 1 || __sea.ENEMIES[${ctx.gi}].alert > 0`), 'le garde reste en alerte');
      await settle(page, 3);
      assert.equal(await ev(`__sea.HEROES[${k}].state`), 'wounded', 'pas attrapé de nouveau');
      assert.equal(await ev('__sea.attacks.length'), 0);
      assert.equal(await ev(`__sea.HEROES[${k}].alt`), 0, 'niveau 0');
      assert.equal(await ev(`(() => { const e = __sea.ENEMIES[${ctx.gi}], h = __sea.HEROES[${k}]; return __sea.sight(e, h, e.g.position.y); })()`), null, 'le blessé n\'est vu par personne');
    });

    await step('un blessé ne se sélectionne ni ne se commande', async () => {
      const before = await ev('__sea.selected');
      await ev(`__sea.select(${k})`);
      assert.equal(await ev('__sea.selected'), before);
      await ev(`__sea.orderMove(${k}, ${at.x} + 10, ${at.z}, false)`);
      await settle(page, 1);
      assert.equal(await ev(`__sea.HEROES[${k}].target`), null);
      await ev(`__sea.climb(${k})`);
      assert.equal(await ev(`__sea.HEROES[${k}].lvl`), 0);
    });

    const heroAt = (i, x, z) => ev(`(() => { const h = __sea.HEROES[${i}]; h.target = null; h.queue = []; h.lvl = 0; h.alt = 0; h.pos.set(${x}, ${z}); })()`);
    await step('secours : à 1,6 m aucune jauge, à 1,4 m l\'anneau se remplit puis le blessé est relevé en 3 s', async () => {
      await ev('__sea.removeSpawned()');
      const r = await hero('murene');
      await heroAt(r, at.x + 1.6, at.z); await settle(page, 3.5);
      assert.equal(await ev(`__sea.HEROES[${k}].rescueT`), 0, 'à 1,6 m : aucune jauge');
      assert.equal(await ev(`__sea.HEROES[${k}].state`), 'wounded');
      await heroAt(r, at.x + 1.4, at.z); await settle(page, 1.6);
      assert.equal(await ev(`__sea.HEROES[${k}].state`), 'wounded', 'pas relevé avant 3 s');
      assert.ok(await ev(`__sea.HEROES[${k}].rescueT > 0.8`), 'la jauge monte');
      assert.equal(await ev(`__sea.HEROES[${k}].rescueS.visible`), true, 'anneau visible');
      assert.ok(await ev(`__sea.HEROES[${k}].rescueS.userData.n > 0`), 'anneau rempli en partie');
      await until(page, `__sea.HEROES[${k}].state === 'free'`, 30);
      assert.match(await ev("document.querySelector('#log').innerText"), /Crabe est relevé/);
      assert.equal(await ev(`__sea.HEROES[${k}].rescueS.visible`), false);
      assert.equal(await page.locator('.chip.wounded').count(), 0, 'plus de héros grisé');
      await ev(`__sea.select(${k})`); assert.equal(await ev('__sea.selected'), k, 'sélectionnable de nouveau');
    });

    await step('secours : la jauge repart de zéro si le secoureur reçoit un ordre ou si un garde en alerte le voit', async () => {
      const r = await hero('murene');
      await ev(`__sea.HEROES[${k}].state = 'wounded'`); await heroAt(r, at.x + 1.4, at.z); await heroAt(k, at.x, at.z);
      await settle(page, 1.5); assert.ok(await ev(`__sea.HEROES[${k}].rescueT > 0.5`), 'elle monte');
      await ev(`(() => { const h = __sea.HEROES[${r}]; h.target = new h.pos.constructor(h.pos.x + 0.6, h.pos.y); })()`);
      await settle(page, 0.5);
      assert.equal(await ev(`__sea.HEROES[${k}].rescueT`), 0, 'ordre de déplacement : repart de zéro');
      await ev(`__sea.HEROES[${r}].target = null`); await heroAt(r, at.x + 1.4, at.z);
      await ev(`(() => { const e = __sea.spawnGuard('baudroie', 0, ${at.x} + 1.4 - 8, ${at.z}, Math.PI / 2); e.gauge = 1; e.alert = 1.4; })()`);
      await settle(page, 2.5);
      assert.equal(await ev(`__sea.HEROES[${k}].rescueT`), 0, 'vu par un garde en alerte : aucune jauge');
      // V3 : à 8 m le filet est autorisé, mais pas la morsure à courte portée.
      assert.equal(await ev(`__sea.HEROES[${r}].state`), 'netted', 'à 8 m, le tir de filet entrave le secoureur');
      assert.equal(await ev(`__sea.HEROES[${r}].nettedByShot`), true, 'entrave due au projectile');
      assert.equal(await ev('__sea.attacks.length'), 0, 'aucune morsure à cette distance');
      assert.equal(await ev(`__sea.HEROES[${r}].dead`), false);
      await ev('__sea.removeSpawned()');
    });

    await step('défaite : trois blessés et un libre, pas de défaite ; le quatrième blessé, défaite 1,8 s plus tard', async () => {
      await ev('__sea.removeSpawned()');
      await ev('__sea.HEROES.forEach((h, i) => { if (i !== 3) h.state = "wounded"; })');
      await settle(page, 3);
      assert.equal(await ev('__sea.state'), 'play', 'un héros libre : pas de défaite');
      await ev('__sea.HEROES[3].state = "wounded"');
      await settle(page, 1.0);
      assert.equal(await ev('__sea.state'), 'play', 'pas encore au bout de 1 s');
      await until(page, '__sea.state === "end"', 30);
      assert.match(await ev("document.querySelector('#s-end').innerText"), /hors de combat/i);
      assert.match(await ev("document.querySelector('#s-end').innerText"), /Captures/);
    });

    await step('seul héros de l\'équipe capturé : il revient au point de départ, alertes retombées, pas de défaite', async () => {
      await start(false);
      const s = await hero('seiche');
      await ev(`__sea.HEROES.forEach((h, i) => { h.active = i === ${s}; })`); await ev(`__sea.select(${s})`);
      const c = await face(s, 2.5);
      await until(page, `__sea.HEROES[${s}].state === 'captured'`, 30);
      await until(page, `__sea.attacks.length === 0`, 120);
      const st = await ev(`(() => { const h = __sea.HEROES[${s}], S = __sea.level.start; return { state: h.state, d: Math.hypot(h.pos.x - h.x, h.pos.y - h.z), alert: __sea.ENEMIES.some((e) => e.alert > 0 || e.gauge > 0) }; })()`);
      assert.equal(st.state, 'free'); assert.ok(st.d < 0.5, 'au point de départ : ' + st.d); assert.equal(st.alert, false, 'alertes retombées');
      await settle(page, 3);
      assert.equal(await ev('__sea.state'), 'play');
      assert.equal(await ev('__sea.game.captures'), 1);
    });

    await step('alarme générale scriptée : aucune défaite pendant ses 8 secondes', async () => {
      await start(true);
      await ev('__sea.trigState.fill(false)'); // le déclencheur a pu partir pendant le chargement, avant la remise à zéro de la mission
      await settle(page, 0.6);
      assert.ok(await ev('__sea.game.alerts >= 1'), 'l\'alarme est partie : ' + await ev('JSON.stringify({ a: __sea.game.alerts, t: __sea.level.triggers, h: __sea.HEROES.map((h) => [h.active, h.state, h.pos.x, h.pos.y]), s: __sea.state })'));
      await ev('__sea.HEROES.forEach((h) => { h.state = "wounded"; })');
      await settle(page, 4);
      assert.equal(await ev('__sea.state'), 'play', 'jamais perdu pendant l\'alarme');
      await until(page, '__sea.state === "end"', 60);
    });
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
