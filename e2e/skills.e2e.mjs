// Compétences des héros et barre des héros (lot 7) : Éclair, Fracas, Encre, Mirage, visée, recharge, refus, puces.
import test from 'node:test';
import assert from 'node:assert/strict';
import { launch, settle } from './helpers.mjs';

test('en jeu : Éclair, recharge, refus, visée, puces de la barre des héros', { timeout: 1200000 }, async (t) => {
  const { browser, page, errors } = await launch();
  const ev = (code) => page.evaluate(code);
  const step = (name, fn) => t.test(name, fn);
  const hero = (id) => ev(`__sea.HEROES.findIndex((h) => h.id === '${id}')`);
  const start = async (mk) => {
    await ev(`(() => { const L = JSON.parse(JSON.stringify(__sea.level)), S = L.start;
      L.enemies = []; L.sonars = []; L.npcs = []; L.objects = []; L.triggers = []; delete L.props; delete L.heroStarts; delete L.events; delete L.scenes; delete L.spawns; delete L.alertCost;
      ${mk}
      __sea.loadLevel(L); __sea.game.fromEditor = true; __sea.setQ(2); })()`);
    await ev('__sea.startMission()'); await page.waitForFunction('__sea.state === "play"'); await settle(page, 0.4);
    await ev('__sea.trigState.fill(false)');
  };
  const put = (k, x, z) => ev(`(() => { const h = __sea.HEROES[${k}]; h.target = null; h.queue = []; h.useP = null; h.act = null; h.dash = null; h.lvl = 0; h.alt = 0; h.lvT = 0; h.pos.set(${x}, ${z}); })()`);
  const pos = (k) => ev(`(() => { const h = __sea.HEROES[${k}]; return { x: h.pos.x, z: h.pos.y }; })()`);
  const rec = (defs) => ev(`(() => { if (window.__recStop) window.__recStop(); const r = {}; window.__rec = r; const d = ${JSON.stringify(defs)};
    const id = setInterval(() => { for (const k in d) { if (r[k] === undefined && eval(d[k][0])) r[k] = { t: __sea.T, s: d[k][1] ? eval(d[k][1]) : null }; } }, 20); window.__recStop = () => clearInterval(id); })()`);
  const got = (k) => page.waitForFunction(`window.__rec && window.__rec[${JSON.stringify(k)}] !== undefined`, null, { timeout: 200000 });
  const r = (k) => ev(`window.__rec[${JSON.stringify(k)}]`);
  try {
    await start('');
    const s = await ev('__sea.level.start');
    const K = { murene: await hero('murene'), crabe: await hero('crabe'), calamar: await hero('calamar'), seiche: await hero('seiche') };

    await step('les quatre puces portent la compétence, la touche E et un anneau plein quand elle est prête', async () => {
      const chips = await ev(`[...document.querySelectorAll('.chip .sk')].map((e) => ({ t: e.querySelector('i').textContent, k: e.querySelector('kbd').textContent, cls: e.className, p: e.style.getPropertyValue('--p') }))`);
      assert.deepEqual(chips.map((c) => c.t), ['Éclair', 'Fracas', 'Encre', 'Mirage']);
      chips.forEach((c) => { assert.equal(c.k, 'E'); assert.match(c.cls, /rdy/); });
    });

    await step('Éclair : 10 m en 0,8 s, silencieux, recharge de 15 s', async () => {
      await put(K.murene, s.x, s.z);
      // les trois autres héros loin du garde : sa jauge ne doit dépendre que de la Murène
      for (const k of [K.crabe, K.calamar, K.seiche]) await put(k, s.x - 60, s.z + 60);
      // un garde calme à 11 m du couloir de l'élan (hors de sa portée de vue de 10 m, dans les 12 m d'une course), dos tourné : une course l'attirerait, l'élan non
      const gz = s.z - 11;
      await ev(`__sea.spawnGuard('baudroie', 0, ${s.x + 5}, ${gz}, -Math.PI / 2)`);
      const gi = await ev('__sea.ENEMIES.length - 1');
      assert.ok(await ev(`__sea.emitNoise({ x: ${s.x + 5}, z: ${s.z}, radius: 12, source: 'course' })`) >= 1, 'contrôle : une course à cet endroit l\'attirerait');
      // le contrôle a fait tourner ce garde : on le retire et on en pose un neuf au même endroit
      await ev('__sea.removeSpawned()');
      await ev(`__sea.spawnGuard('baudroie', 0, ${s.x + 5}, ${gz}, -Math.PI / 2)`);
      assert.equal(await ev(`__sea.ENEMIES[${gi}].inv`), null);
      await ev('__sea.setSpeed(1)');
      await rec({ end: [`__sea.HEROES[${K.murene}].cd > 0 && __sea.HEROES[${K.murene}].dash === null`, `({ x: __sea.HEROES[${K.murene}].pos.x, z: __sea.HEROES[${K.murene}].pos.y })`] });
      // le lancer et la lecture de l'instant partent dans le même appel : aucune image n'a eu lieu entre les deux
      const a = await ev(`(() => { const h = __sea.HEROES[${K.murene}], ok = __sea.castSkill(${K.murene}, { x: ${s.x + 30}, z: ${s.z} }); return { ok, t: __sea.T, x: h.pos.x, z: h.pos.y, cd: h.cd }; })()`);
      assert.equal(a.ok, true);
      await got('end');
      const b = await r('end');
      const d = Math.hypot(b.s.x - a.x, b.s.z - a.z), dt = b.t - a.t;
      assert.ok(Math.abs(d - 10) <= 0.2, 'distance ' + d.toFixed(2) + ' m');
      assert.ok(Math.abs(dt - 0.8) <= 0.1, 'durée ' + dt.toFixed(2) + ' s');
      assert.equal(await ev(`__sea.ENEMIES[${gi}].inv`), null, 'aucun bruit : le garde ne vient pas');
      assert.equal(await ev(`__sea.ENEMIES[${gi}].gauge`), 0);
      assert.equal(a.cd, 15, 'recharge de 15 s au lancer');
    });

    await step('la recharge est figée en pause, court avec le temps de jeu, accélère avec la vitesse, puis la compétence revient', async () => {
      await ev('__sea.setSpeed(0)');
      const c0 = await ev(`__sea.HEROES[${K.murene}].cd`); await page.waitForTimeout(1200);
      assert.equal(await ev(`__sea.HEROES[${K.murene}].cd`), c0, 'figée en pause');
      assert.equal(await ev(`__sea.useSkill(${K.murene})`), false, 'refusée en pause');
      await ev('__sea.setSpeed(3)');
      const rd = () => ev(`({ t: __sea.T, c: __sea.HEROES[${K.murene}].cd })`);
      const m0 = await rd(); await settle(page, 3); const m1 = await rd();
      assert.ok(Math.abs((m0.c - m1.c) - (m1.t - m0.t)) < 0.02, 'la recharge suit le temps de jeu : ' + (m0.c - m1.c).toFixed(2) + ' contre ' + (m1.t - m0.t).toFixed(2));
      assert.equal(await ev(`__sea.useSkill(${K.murene})`), false, 'refusée pendant la recharge');
      assert.match(await ev("document.querySelector('#log').innerText"), /Éclair impossible \(recharge/);
      const chip = await ev(`(() => { const e = document.querySelectorAll('.chip .sk')[${K.murene}]; return { cls: e.className, n: e.querySelector('b').textContent, p: +e.style.getPropertyValue('--p') }; })()`);
      assert.match(chip.cls, /cd/); assert.match(chip.n, /^\d+ s$/); assert.ok(chip.p > 0.1 && chip.p < 0.9, 'anneau en cours de remplissage : ' + chip.p);
      await page.waitForFunction(`__sea.HEROES[${K.murene}].cd === 0`, null, { timeout: 120000 });
      assert.match(await ev(`document.querySelectorAll('.chip .sk')[${K.murene}].className`), /rdy/);
    });

    await step('Éclair s\'arrête au pied d\'un mur de 12 m', async () => {
      await start(`L.objects = [{ t: 'wall', ax: S.x + 5, az: S.z - 30, bx: S.x + 5, bz: S.z + 30, w: 2, h: 12 }];`);
      await ev('__sea.setSpeed(3)');
      await put(K.murene, s.x, s.z);
      assert.equal(await ev(`__sea.castSkill(${K.murene}, { x: ${s.x + 30}, z: ${s.z} })`), true);
      await page.waitForFunction(`__sea.HEROES[${K.murene}].dash === null`, null, { timeout: 60000 });
      const p = await pos(K.murene);
      assert.ok(p.x > s.x + 5 - 3 && p.x < s.x + 5 - 1.5, 'arrêté au pied du mur : x = ' + (p.x - s.x).toFixed(2) + ' pour un mur à 5 m');
      assert.ok(Math.abs(p.z - s.z) < 0.05, 'droit devant');
    });

    await step('un héros capturé, blessé ou enfermé ne peut pas, la puce se grise', async () => {
      const cp = await pos(K.crabe); await put(K.murene, cp.x + 1, cp.z);
      await ev(`__sea.setSpeed(1); (() => { const h = __sea.HEROES[${K.crabe}]; h.cd = 0; h.state = 'wounded'; h.rescueT = 0.3; })()`);
      assert.equal(await ev(`__sea.useSkill(${K.crabe})`), false);
      assert.match(await ev("document.querySelector('#log').innerText"), /Fracas impossible \(blessé/);
      await settle(page, 0.8);
      assert.match(await ev(`document.querySelectorAll('.chip .sk')[${K.crabe}].className`), /off/);
      const rg = await ev(`(() => { const e = document.querySelectorAll('.chip .rg')[${K.crabe}]; return { d: e.style.display, r: +e.style.getPropertyValue('--r') }; })()`);
      assert.equal(rg.d, 'block', 'anneau de secours autour du blessé'); assert.ok(rg.r > 0 && rg.r < 1, 'secours en cours : ' + rg.r);
      assert.match(await ev(`document.querySelectorAll('.chip')[${K.crabe}].querySelector('.st').textContent`), /Blessé/);
      await ev(`(() => { const h = __sea.HEROES[${K.crabe}]; h.state = 'captured'; })()`);
      assert.equal(await ev(`__sea.useSkill(${K.crabe})`), false);
      assert.match(await ev("document.querySelector('#log').innerText"), /Fracas impossible \(capturé/);
      await ev(`(() => { const h = __sea.HEROES[${K.crabe}]; h.state = 'free'; h.rescueT = 0; h.locked = true; })()`);
      assert.equal(await ev(`__sea.useSkill(${K.crabe})`), false);
      assert.match(await ev("document.querySelector('#log').innerText"), /impossible \(verrouillée/);
      await ev(`(() => { const h = __sea.HEROES[${K.crabe}]; h.locked = false; })()`);
      await settle(page, 0.4);
      assert.match(await ev(`document.querySelectorAll('.chip .sk')[${K.crabe}].className`), /rdy/);
    });

    await step('touche E : le clic suivant donne la direction, Échap annule sans recharge, un clic trop près est refusé', async () => {
      await ev(`__sea.setSpeed(3); __sea.select(${K.murene})`);
      await put(K.murene, s.x - 10, s.z + 20);
      await ev(`__sea.HEROES[${K.murene}].cd = 0`);
      // lot 9 : en pause la visée s'ouvre pour mettre l'ordre en file ; Échap l'annule sans rien lancer ni mettre en file
      await ev('__sea.setSpeed(0)'); await page.keyboard.press('KeyE'); await page.waitForTimeout(300);
      assert.equal(await ev('__sea.aim && __sea.aim.i'), K.murene, 'en pause : la visée s\'ouvre');
      await page.keyboard.press('Escape'); await page.waitForTimeout(300);
      assert.equal(await ev('__sea.aim'), null, 'Échap annule la visée en pause');
      assert.equal(await ev('__sea.ORD.reduce((n, l) => n + l.length, 0)'), 0, 'rien en file'); await ev('__sea.setSpeed(3)');
      await page.keyboard.press('KeyE'); await settle(page, 0.5);
      assert.equal(await ev('__sea.aim && __sea.aim.i'), K.murene, 'visée en cours');
      assert.equal(await ev('document.body.classList.contains("aiming")'), true);
      await page.keyboard.press('Escape'); await settle(page, 0.2);
      assert.equal(await ev('__sea.aim'), null, 'Échap annule');
      assert.equal(await ev(`__sea.HEROES[${K.murene}].cd`), 0, 'pas de recharge');
      assert.equal(await ev(`__sea.castSkill(${K.murene}, { x: ${s.x - 10}, z: ${s.z + 20.1} })`), false, 'clic sur le héros : pas de direction');
      await page.keyboard.press('KeyE'); await settle(page, 0.2);
      // la caméra est centrée sur le héros, pour que le point cliqué soit à l'écran
      await ev(`(() => { __sea.camS.tx = ${s.x - 10}; __sea.camS.tz = ${s.z + 20}; })()`); await page.waitForTimeout(800);
      // clic à 120 px à droite et 70 px au dessus du héros (hors de la barre des héros) ; la direction de l'élan doit être alignée à l'écran sur ce clic
      const hp = await pos(K.murene), [hx, hy] = await ev(`__sea.screenAt(${hp.x}, ${hp.z})`), cx = hx + 120, cy = hy - 70;
      await page.mouse.click(cx, cy);
      await page.waitForFunction(`__sea.HEROES[${K.murene}].cd > 0`, null, { timeout: 30000 });
      const dd = await ev(`(() => { const d = __sea.HEROES[${K.murene}].dash; return d ? { dx: d.dx, dz: d.dz } : null; })()`);
      assert.ok(dd, 'élan en cours juste après le clic');
      const n = Math.hypot(dd.dx, dd.dz), [ex, ey] = await ev(`__sea.screenAt(${hp.x + 10 * dd.dx / n}, ${hp.z + 10 * dd.dz / n})`);
      const ang = Math.abs(Math.atan2(cy - hy, cx - hx) - Math.atan2(ey - hy, ex - hx));
      assert.ok(ang < 0.07, 'direction de l\'élan alignée sur le clic : écart ' + ang.toFixed(3) + ' rad');
      await page.waitForFunction(`__sea.HEROES[${K.murene}].dash === null`, null, { timeout: 30000 });
      const p = await pos(K.murene);
      assert.ok(Math.abs(Math.hypot(p.x - hp.x, p.z - hp.z) - 10) < 0.3, 'dix mètres parcourus');
      assert.equal(await ev('__sea.aim'), null);
    });
    assert.deepEqual(errors, [], 'aucune erreur de page : ' + errors.join(' | '));
  } finally { await browser.close(); }
});

test('en jeu : Fracas, Encre, Mirage', { timeout: 1200000 }, async (t) => {
  const { browser, page, errors } = await launch();
  const ev = (code) => page.evaluate(code);
  const step = (name, fn) => t.test(name, fn);
  const hero = (id) => ev(`__sea.HEROES.findIndex((h) => h.id === '${id}')`);
  const start = async () => {
    await ev(`(() => { const L = JSON.parse(JSON.stringify(__sea.level));
      L.enemies = []; L.sonars = []; L.npcs = []; L.objects = []; L.triggers = []; delete L.props; delete L.heroStarts; delete L.events; delete L.scenes; delete L.spawns; delete L.alertCost;
      __sea.loadLevel(L); __sea.game.fromEditor = true; __sea.setQ(2); })()`);
    await ev('__sea.startMission()'); await page.waitForFunction('__sea.state === "play"'); await settle(page, 0.4);
    await ev('__sea.trigState.fill(false); __sea.setSpeed(3)');
  };
  const put = (k, x, z) => ev(`(() => { const h = __sea.HEROES[${k}]; h.target = null; h.queue = []; h.useP = null; h.act = null; h.dash = null; h.lvl = 0; h.alt = 0; h.lvT = 0; h.pos.set(${x}, ${z}); })()`);
  const guard = (x, z, heading) => ev(`(() => { __sea.spawnGuard('baudroie', 0, ${x}, ${z}, ${heading}); return __sea.ENEMIES.length - 1; })()`);
  const rec = (defs) => ev(`(() => { if (window.__recStop) window.__recStop(); const r = {}; window.__rec = r; const d = ${JSON.stringify(defs)};
    const id = setInterval(() => { for (const k in d) { if (r[k] === undefined && eval(d[k][0])) r[k] = { t: __sea.T, s: d[k][1] ? eval(d[k][1]) : null }; } }, 20); window.__recStop = () => clearInterval(id); })()`);
  const got = (k) => page.waitForFunction(`window.__rec && window.__rec[${JSON.stringify(k)}] !== undefined`, null, { timeout: 200000 });
  const r = (k) => ev(`window.__rec[${JSON.stringify(k)}]`);
  try {
    await start();
    const s = await ev('__sea.level.start');
    const K = { crabe: await hero('crabe'), calamar: await hero('calamar'), seiche: await hero('seiche') };
    const gx = s.x + 10, gz = s.z - 40;

    await step('Fracas : le claquement tombe à 6 m, un garde calme à 20 m du point enquête, un autre à 30 m non, puis il reprend sa route', async () => {
      // point du claquement : 6 m à l'est du Crabe ; gardes à 20 m et 30 m du point, dos tournés
      const px = gx + 6, near = await guard(px + 20, gz, Math.PI / 2), far = await guard(px + 30, gz + 0.5, Math.PI / 2);
      const fi = await ev(`(() => { const h = __sea.HEROES[${K.crabe}]; h.pos.set(${gx}, ${gz}); const ok = __sea.castSkill(${K.crabe}, { x: ${gx + 40}, z: ${gz} }), cd = h.cd; h.pos.set(${s.x}, ${s.z}); return { ok, cd }; })()`);
      assert.equal(fi.ok, true); assert.equal(fi.cd, 20, 'recharge de 20 s au lancer');
      assert.equal(await ev('__sea.ENEMIES.length'), 2);
      const a = await ev(`(() => { const e = __sea.ENEMIES[${near}], f = __sea.ENEMIES[${far}]; return { n: e.inv && { x: e.inv.x, z: e.inv.z }, f: f.inv }; })()`);
      assert.ok(a.n && Math.abs(a.n.x - px) < 0.1 && Math.abs(a.n.z - gz) < 0.1, 'le garde à 20 m va au point : ' + JSON.stringify(a.n));
      assert.equal(a.f, null, 'le garde à 30 m n\'entend pas');
      assert.equal(await ev('__sea.skillFxCount'), 1, 'anneau visible');
      await rec({ at: [`Math.hypot(__sea.ENEMIES[${near}].x - ${px}, __sea.ENEMIES[${near}].z - ${gz}) < 1.5`], back: [`window.__rec.at !== undefined && !__sea.ENEMIES[${near}].inv`] });
      await got('at'); await got('back');
      const at = await r('at'), back = await r('back');
      assert.ok(back.t - at.t >= 3.5 && back.t - at.t <= 5, 'il reste environ 4 s : ' + (back.t - at.t).toFixed(2));
      assert.equal(await ev(`__sea.ENEMIES[${far}].inv`), null, 'l\'autre n\'a pas bougé de sa ronde');
      assert.equal(await ev('__sea.game.alerts'), 0, 'aucune alerte');
    });

    await step('Encre : un garde dans le nuage ne voit rien pendant 8 s, un garde hors du nuage voit normalement', async () => {
      await ev('__sea.removeSpawned()'); await ev('__sea.startMission()'); await page.waitForFunction('__sea.state === "play"'); await settle(page, 0.4);
      await ev('__sea.trigState.fill(false); __sea.setSpeed(3)');
      // Calamar à (gx + 3), garde 1 devant lui à 3 m (dans le cône), garde 2 à 9 m, hors du nuage de 6 m, face à lui
      const g1 = await guard(gx, gz, Math.PI / 2), g2 = await guard(gx + 12, gz, -Math.PI / 2);
      const ci = await ev(`(() => { const h = __sea.HEROES[${K.calamar}]; h.pos.set(${gx + 3}, ${gz}); const ok = __sea.castSkill(${K.calamar}, null); return { ok, cd: h.cd }; })()`);
      assert.equal(ci.ok, true); assert.equal(ci.cd, 25, 'recharge de 25 s au lancer');
      assert.equal(await ev('__sea.ink.length'), 1);
      const c = await ev('({ r: __sea.ink[0].r, until: __sea.ink[0].until, t0: __sea.ink[0].t0 })');
      assert.equal(c.r, 6); assert.ok(Math.abs((c.until - c.t0) - 8) < 1e-6, 'nuage de 8 s');
      await rec({ g2: [`__sea.ENEMIES[${g2}].gauge > 0 || __sea.ENEMIES[${g2}].alert > 0`], over: [`__sea.T >= ${c.until} - 0.05`], g1after: [`window.__rec.over !== undefined && (__sea.ENEMIES[${g1}].gauge > 0 || __sea.ENEMIES[${g1}].alert > 0)`] });
      // pendant 8 s, la jauge du garde 1 reste à zéro
      await ev(`window.__gmax = 0; window.__gid = setInterval(() => { if (__sea.T < ${c.until} - 0.1) window.__gmax = Math.max(window.__gmax, __sea.ENEMIES[${g1}].gauge, __sea.ENEMIES[${g1}].alert); }, 20)`);
      await got('over');
      await ev('clearInterval(window.__gid)');
      assert.equal(await ev('window.__gmax'), 0, 'jauge à 0 pendant les 8 s');
      assert.ok(await r('g2'), 'le garde hors du nuage monte normalement');
      assert.ok((await r('g2')).t < c.until - 1, 'et il monte avant la fin du nuage');
      await got('g1after');
      assert.ok((await r('g1after')).t - c.until < 1.5, 'le garde 1 voit de nouveau dès que le nuage s\'est dissipé');
      assert.equal(await ev('__sea.ink.length'), 0, 'nuage retiré');
    });

    await step('Mirage : un garde dont le cône couvre le leurre va l\'examiner, rien ne le capture, puis il reprend sa ronde à la disparition', async () => {
      await ev('__sea.removeSpawned()'); await ev('__sea.startMission()'); await page.waitForFunction('__sea.state === "play"'); await settle(page, 0.4);
      await ev('__sea.trigState.fill(false); __sea.setSpeed(3)');
      // Seiche derrière le garde (hors de son cône), leurre à 9 m, devant lui
      const g = await guard(gx, gz, Math.PI / 2);
      const mi = await ev(`(() => { const h = __sea.HEROES[${K.seiche}]; h.pos.set(${gx - 3}, ${gz}); const ok = __sea.castSkill(${K.seiche}, { x: ${gx + 6}, z: ${gz} }); return { ok, cd: h.cd }; })()`);
      assert.equal(mi.ok, true); assert.equal(mi.cd, 20, 'recharge de 20 s au lancer');
      assert.equal(await ev('__sea.decoys.length'), 1);
      const dc = await ev('({ x: __sea.decoys[0].x, z: __sea.decoys[0].z, until: __sea.decoys[0].until, t0: __sea.decoys[0].t0, vis: __sea.decoys[0].m.visible })');
      assert.ok(Math.abs(dc.x - (gx + 6)) < 0.01 && dc.vis, 'leurre posé et visible');
      assert.ok(Math.abs((dc.until - dc.t0) - 6) < 1e-6, 'leurre de 6 s');
      await rec({ inv: [`!!__sea.ENEMIES[${g}].inv`, `({ src: __sea.ENEMIES[${g}].inv.src })`], gone: [`window.__rec.inv !== undefined && __sea.decoys.length === 0`], resumed: [`window.__rec.gone !== undefined && !__sea.ENEMIES[${g}].inv`] });
      await got('inv');
      assert.equal((await r('inv')).s.src, 'mirage');
      await got('resumed');
      const gone = await r('gone'), res = await r('resumed');
      assert.ok(Math.abs(gone.t - dc.until) < 0.3, 'le leurre disparaît à 6 s : ' + (gone.t - dc.t0).toFixed(2));
      assert.ok(res.t - gone.t < 0.4, 'le garde reprend sa ronde à la disparition');
      assert.equal(await ev('__sea.game.alerts'), 0, 'aucune alerte');
      assert.equal(await ev('__sea.attacks.length'), 0, 'aucune capture');
      assert.equal(await ev(`__sea.ENEMIES[${g}].gauge`), 0);
    });

    await step('un leurre à plus de 10 m est ramené à 10 m de la Seiche', async () => {
      await ev(`__sea.HEROES[${K.seiche}].cd = 0`);
      await put(K.seiche, gx - 20, gz + 10);
      assert.equal(await ev(`__sea.castSkill(${K.seiche}, { x: ${gx + 20}, z: ${gz + 10} })`), true);
      const d = await ev(`Math.hypot(__sea.decoys.at(-1).x - (${gx} - 20), __sea.decoys.at(-1).z - (${gz} + 10))`);
      assert.ok(Math.abs(d - 10) < 0.05, 'distance ' + d);
    });
    assert.deepEqual(errors, [], 'aucune erreur de page : ' + errors.join(' | '));
  } finally { await browser.close(); }
});
