// Coût de l'alerte (lot 6) : renforts 10 s après l'alerte, point utilisable, plafond de 4, repli après 20 s de calme, arrêt par acte3, treuil et lampe, lanternes, Lampion, éditeur.
import test from 'node:test';
import assert from 'node:assert/strict';
import { launch, settle, until } from './helpers.mjs';

test('en jeu : renforts à 10 s, point utilisable, plafond, repli, acte3', { timeout: 600000 }, async (t) => {
  const { browser, page, errors } = await launch();
  const ev = (code) => page.evaluate(code);
  const step = (name, fn) => t.test(name, fn);
  const hero = (id) => ev(`__sea.HEROES.findIndex((h) => h.id === '${id}')`);
  const S = () => ev('__sea.level.start');
  /** Charge une carte sans gardes avec les points d'apparition donnés (code exécuté dans la page, `S` = départ) et lance la mission. */
  const start = async (mk) => {
    await ev(`(() => { const L = JSON.parse(JSON.stringify(__sea.level)), S = L.start;
      L.enemies = []; L.sonars = []; L.npcs = []; L.objects = []; L.triggers = []; delete L.props; delete L.heroStarts; delete L.events; delete L.scenes; delete L.spawns; delete L.alertCost;
      ${mk}
      __sea.loadLevel(L); __sea.game.fromEditor = true; __sea.setQ(2); })()`);
    await ev('__sea.startMission()'); await page.waitForFunction('__sea.state === "play"'); await settle(page, 0.4);
    await ev('__sea.trigState.fill(false); __sea.setSpeed(3)');
  };
  /** Pose un héros à (x, z), sans ordre, au niveau 0. */
  const put = (k, x, z) => ev(`(() => { const h = __sea.HEROES[${k}]; h.target = null; h.queue = []; h.useP = null; h.act = null; h.lvl = 0; h.alt = 0; h.lvT = 0; h.pos.set(${x}, ${z}); })()`);
  /** Chronomètres : pour chaque nom, premier temps de jeu où la condition est vraie, et un instantané pris à cet instant (chaque appel a son propre objet). */
  const rec = (defs) => ev(`(() => { if (window.__recStop) window.__recStop(); const r = {}; window.__rec = r; const d = ${JSON.stringify(defs)};
    const id = setInterval(() => { for (const k in d) { if (r[k] === undefined && eval(d[k][0])) r[k] = { t: __sea.T, s: d[k][1] ? eval(d[k][1]) : null }; } }, 30); window.__recStop = () => clearInterval(id); })()`);
  const got = (k) => page.waitForFunction(`window.__rec && window.__rec[${JSON.stringify(k)}] !== undefined`, null, { timeout: 400000 });
  const r = (k) => ev(`window.__rec[${JSON.stringify(k)}]`);
  const hunters = () => ev('__sea.ENEMIES.filter((e) => e.hunter).length');
  /** Garde en vue d'un héros posé devant lui : la détection part d'elle même. */
  const alert = async (k, gx, gz) => {
    await put(k, gx + 6, gz);
    await ev(`__sea.spawnGuard('baudroie', 0, ${gx}, ${gz}, Math.PI / 2)`);
  };
  try {
    await start('L.spawns = [{ x: S.x + 85, z: S.z - 40 }, { x: S.x + 55, z: S.z - 40 }];');
    const s = await S(), gx = s.x + 10, gz = s.z - 40;
    const B = { x: s.x + 55, z: s.z - 40 }, A = { x: s.x + 85, z: s.z - 40 };
    const crabe = await hero('crabe'), murene = await hero('murene');
    assert.equal(await ev('__sea.level.spawns.length'), 2);
    await ev('__sea.select(' + crabe + ')');

    await step('un point d\'apparition à moins de 14 m d\'un héros est écarté : les renforts arrivent au suivant, 10 s après l\'alerte', async () => {
      await put(murene, B.x - 8, B.z);
      await rec({ a: ['__sea.game.alerts >= 1'], b: ['__sea.ENEMIES.filter((e) => e.hunter).length >= 2', '__sea.ENEMIES.filter((e) => e.hunter).map((e) => ({ x: e.x, z: e.z }))'] });
      await alert(crabe, gx, gz);
      await got('b');
      const a = await r('a'), b = await r('b');
      const dt = b.t - a.t;
      assert.ok(dt >= 9.5 && dt <= 10.6, 'arrivée ' + dt.toFixed(2) + ' s après l\'alerte');
      assert.equal(b.s.length, 2, 'deux renforts');
      b.s.forEach((p) => { assert.ok(Math.hypot(p.x - A.x, p.z - A.z) < 3, 'au point A, pas au point B'); assert.ok(Math.hypot(p.x - (B.x - 8), p.z - B.z) >= 14, 'à 14 m au moins du héros'); });
      assert.equal(await ev('__sea.reinf.phase'), 'live');
      assert.equal(await hunters(), 2);
    });

    await step('une nouvelle partie remet tout à zéro, puis le point le plus proche du garde est utilisé', async () => {
      await ev('__sea.startMission()'); await page.waitForFunction('__sea.state === "play"'); await settle(page, 0.4);
      await ev('__sea.trigState.fill(false); __sea.setSpeed(3)');
      assert.equal(await hunters(), 0, 'les renforts ne survivent pas à la nouvelle partie');
      assert.equal(await ev('__sea.reinf.phase'), 'idle');
      await ev('__sea.select(' + crabe + ')');
      await rec({ a: ['__sea.game.alerts >= 1'], b: ['__sea.ENEMIES.filter((e) => e.hunter).length >= 2', '({ p: __sea.ENEMIES.filter((e) => e.hunter).map((e) => ({ x: e.x, z: e.z, inv: e.inv && { x: e.inv.x, z: e.inv.z, stay: e.inv.stay } })), hero: { x: __sea.HEROES[' + crabe + '].pos.x, z: __sea.HEROES[' + crabe + '].pos.y } })'] });
      await alert(crabe, gx, gz);
      await got('b');
      const a = await r('a'), b = await r('b'), dt = b.t - a.t;
      assert.ok(dt >= 9.5 && dt <= 10.6, 'arrivée ' + dt.toFixed(2) + ' s après l\'alerte');
      b.s.p.forEach((p) => {
        assert.ok(Math.hypot(p.x - B.x, p.z - B.z) < 3, 'au point B, le plus proche du garde');
        assert.ok(p.inv && Math.hypot(p.inv.x - b.s.hero.x, p.inv.z - b.s.hero.z) < 4, 'ils vont à la dernière position vue');
        assert.equal(p.inv.stay, 8, 'ils cherchent 8 s sur place');
      });
      assert.ok(await ev('__sea.ENEMIES.filter((e) => e.hunter).every((e) => e.kind === "baudroie" && e.lv === 0)'), 'baudroies de niveau 0');
    });

    await step('les renforts vont au dernier endroit vu, cherchent 8 s, puis rentrent après 20 s de calme', async () => {
      // Point à 8 m de la dernière position vue, mais loin du héros une fois replié :
      // laisser les 8 s de recherche se terminer avant le repli obligatoire à 20 s de calme.
      await start('L.spawns = [{ x: S.x + 24, z: S.z - 40 }];');
      await ev('__sea.setOpt("attack", "off")'); // isoler la recherche du combat V3
      await ev('__sea.select(' + crabe + ')');
      await alert(crabe, gx, gz);
      await until(page, '__sea.game.alerts >= 1', 120);
      await settle(page, 7);
      // le héros s'éloigne avant l'arrivée des renforts : plus personne ne le voit, le calme commence
      await put(crabe, s.x, s.z);
      await rec({ look: ['__sea.ENEMIES.some((e) => e.hunter && e.inv && e.inv.phase === "look")'], done: ['window.__rec.look !== undefined && __sea.ENEMIES.some((e) => e.hunter) && __sea.ENEMIES.filter((e) => e.hunter).every((e) => !e.inv)'], calm: ['__sea.calmT >= 20'], idle: ['window.__rec.calm !== undefined && __sea.reinf.phase === "idle"', '__sea.ENEMIES.filter((e) => e.hunter).map((e) => !!e.retreat)'], gone: ['window.__rec.calm !== undefined && !__sea.ENEMIES.some((e) => e.hunter)'] });
      await got('look'); await got('done');
      const look = await r('look'), done = await r('done');
      assert.ok(done.t - look.t >= 7.5 && done.t - look.t <= 8.8, 'recherche ' + (done.t - look.t).toFixed(2) + ' s');
      await got('idle');
      const calm = await r('calm'), idle = await r('idle');
      assert.ok(idle.t - calm.t < 0.6, 'l\'épisode se termine dès 20 s de calme');
      assert.ok(idle.s.length >= 1 && idle.s.every(Boolean), 'tous les renforts en vie rentrent');
      await got('gone');
      const gone = await r('gone');
      assert.ok(gone.t - calm.t <= 46, 'retirés ' + (gone.t - calm.t).toFixed(1) + ' s après le début du repli (45 s au plus)');
    });

    await step('le total de renforts en vie ne dépasse jamais 4, même avec des épisodes enchaînés', async () => {
      await start('L.spawns = [{ x: S.x + 85, z: S.z - 40 }, { x: S.x + 55, z: S.z - 40 }];');
      await ev('__sea.select(' + crabe + ')');
      await rec({ h2: ['__sea.ENEMIES.filter((e) => e.hunter).length >= 2'] });
      await alert(crabe, gx, gz);
      await got('h2');
      assert.equal(await hunters(), 2);
      // fin forcée de l'épisode puis nouvelle alerte : deux renforts de plus
      await ev('__sea.reinf.phase = "idle"; __sea.detected("Garde en alerte", __sea.ENEMIES.find((e) => !e.hunter))');
      await rec({ h4: ['__sea.ENEMIES.filter((e) => e.hunter).length >= 4'] }); await got('h4');
      assert.equal(await hunters(), 4);
      // troisième épisode : le plafond retient tout
      await ev('__sea.reinf.phase = "idle"; __sea.detected("Garde en alerte", __sea.ENEMIES.find((e) => !e.hunter))');
      const t0 = await ev('__sea.T'); await until(page, `__sea.T - ${t0} >= 11`, 15, 0.1);
      assert.equal(await hunters(), 4, 'toujours 4');
      assert.ok(await ev('__sea.T') - t0 >= 11);
    });

    await step('acte3 arrête le coût : les renforts rentrent, aucun épisode ne repart', async () => {
      assert.equal(await ev('__sea.emitEvent("acte3")'), true);
      await settle(page, 0.3);
      assert.ok(await ev('__sea.ENEMIES.filter((e) => e.hunter).every((e) => !!e.retreat)'), 'les 4 rentrent');
      assert.equal(await ev('__sea.reinf.stopped'), true);
      await ev('__sea.detected("Garde en alerte", __sea.ENEMIES.find((e) => !e.hunter))');
      assert.equal(await ev('__sea.reinf.phase'), 'idle', 'aucun épisode programmé');
      await settle(page, 11);
      assert.equal(await ev('__sea.ENEMIES.filter((e) => e.hunter && !e.retreat).length'), 0, 'aucun nouveau renfort');
    });
    assert.deepEqual(errors, [], 'aucune erreur de page : ' + errors.join(' | '));
  } finally { await browser.close(); }
});

test('en jeu : treuil et lampe, groupes, lanternes, Lampion', { timeout: 900000 }, async (t) => {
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
    await ev('__sea.trigState.fill(false); __sea.setSpeed(3)');
  };
  const put = (k, x, z, lvl = 0) => ev(`(() => { const h = __sea.HEROES[${k}]; h.target = null; h.queue = []; h.useP = null; h.act = null; h.lvl = ${lvl}; h.alt = ${lvl * 8}; h.lvT = 8; h.pos.set(${x}, ${z}); })()`);
  const rec = (defs) => ev(`(() => { if (window.__recStop) window.__recStop(); const r = {}; window.__rec = r; const d = ${JSON.stringify(defs)};
    const id = setInterval(() => { for (const k in d) { if (r[k] === undefined && eval(d[k][0])) r[k] = { t: __sea.T, s: d[k][1] ? eval(d[k][1]) : null }; } }, 30); window.__recStop = () => clearInterval(id); })()`);
  const got = (k) => page.waitForFunction(`window.__rec && window.__rec[${JSON.stringify(k)}] !== undefined`, null, { timeout: 300000 });
  const r = (k) => ev(`window.__rec[${JSON.stringify(k)}]`);
  try {
    await start(`
      L.enemies = [
        { k: 'baudroie', lv: 0, heading: 0, pts: [[S.x + 30, S.z - 30]], grp: 'gr' },
        { k: 'baudroie', lv: 0, heading: 0, pts: [[S.x + 30, S.z - 45]], grp: 'zz' },
        { k: 'globe', lv: 2, heading: 0, pts: [[S.x + 45, S.z - 30]], grp: 'gr' }
      ];
      L.props = [
        { id: 'tr', k: 'treuil', x: S.x + 6, z: S.z, lv: 4, who: ['murene'], ev: 'treuil_ok' },
        { id: 'lp', k: 'lampe', x: S.x + 6, z: S.z + 10, lv: 4, who: ['murene'], ev: 'phare_ok' },
        { id: 'la1', k: 'lanterne', x: S.x + 28, z: S.z - 30, grp: 'gr' },
        { id: 'la2', k: 'lanterne', x: S.x + 28, z: S.z - 45, grp: 'zz' }
      ];
      L.events = [
        { ev: 'treuil_ok', do: 'vision', grp: 'gr', f: 0.5, t: 20 },
        { ev: 'phare_ok', do: 'vision', grp: '', f: 0.5, t: 6 }
      ];`);
    const murene = await hero('murene'), calamar = await hero('calamar'), s = await ev('__sea.level.start');
    const E = (i) => `__sea.ENEMIES[${i}]`;
    const pi = (id) => ev(`__sea.props.findIndex((p) => p.d.id === '${id}')`);
    const [tr, lp, la1, la2] = [await pi('tr'), await pi('lp'), await pi('la1'), await pi('la2')];
    const range0 = await ev(`${E(0)}.fan.range`);
    assert.ok(range0 > 0);

    await step('refus : Calamar ne peut pas se servir du treuil, Murène au niveau 3 est trop basse', async () => {
      await put(calamar, s.x + 4, s.z, 4);
      assert.equal(await ev(`__sea.useProp(${calamar}, __sea.props[${tr}])`), false);
      assert.match(await ev("document.querySelector('#log').innerText"), /Réservé : Murène/);
      await put(murene, s.x + 4, s.z, 3);
      assert.equal(await ev(`__sea.useProp(${murene}, __sea.props[${tr}])`), false);
      assert.match(await ev("document.querySelector('#log').innerText"), /Trop bas : niveau 4 requis/);
      assert.equal(await ev('__sea.visionFx.length'), 0, 'aucun effet');
    });

    await step('treuil (Murène niveau 4, 3 s) : baudroies du groupe à moitié portée pendant 20 s, globes inchangés, lanternes du groupe éteintes puis rallumées', async () => {
      assert.equal(await ev(`__sea.props[${la1}].st`), 'open', 'la lanterne est allumée au départ');
      await put(murene, s.x + 5, s.z, 4);
      await rec({ fx: ['__sea.visionFx.length > 0', `({ r0: ${E(0)}.fan.range, vm0: ${E(0)}.vm, vm1: ${E(1)}.vm, vm2: ${E(2)}.vm, l1: __sea.props[${la1}].st, l2: __sea.props[${la2}].st })`], back: ['window.__rec.fx !== undefined && __sea.visionFx.length === 0', `({ r0: ${E(0)}.fan.range, vm0: ${E(0)}.vm, l1: __sea.props[${la1}].st })`] });
      await ev(`__sea.useProp(${murene}, __sea.props[${tr}])`);
      await got('fx');
      const fx = await r('fx');
      assert.ok(Math.abs(fx.s.vm0 - 0.5) < 1e-6, 'baudroie du groupe : x0,5');
      assert.equal(fx.s.vm1, 1, 'baudroie d\'un autre groupe : inchangée');
      assert.equal(fx.s.vm2, 1, 'globe : inchangé');
      assert.ok(Math.abs(fx.s.r0 - range0 / 2) < 1e-3, 'cône 5 m au lieu de 10 m');
      assert.equal(fx.s.l1, 'closed', 'lanterne du groupe éteinte');
      assert.equal(fx.s.l2, 'open', 'lanterne d\'un autre groupe allumée');
      assert.match(await ev("document.querySelector('#log').innerText"), /voient moins loin pendant 20 s/);
      await got('back');
      const back = await r('back');
      assert.ok(Math.abs(back.t - fx.t - 20) <= 0.5, 'effet de ' + (back.t - fx.t).toFixed(2) + ' s');
      await settle(page, 0.5);
      assert.ok(Math.abs(await ev(`${E(0)}.fan.range`) - range0) < 1e-3, 'portée rétablie');
      assert.equal(await ev(`__sea.props[${la1}].st`), 'open', 'lanterne rallumée');
    });

    await step('lampe du phare : effet sans groupe, toutes les baudroies, les lanternes restent allumées', async () => {
      await put(murene, s.x + 5, s.z + 10, 4);
      await rec({ fx: ['__sea.visionFx.length > 0', `({ vm0: ${E(0)}.vm, vm1: ${E(1)}.vm, l1: __sea.props[${la1}].st })`] });
      assert.equal(await ev(`__sea.useProp(${murene}, __sea.props[${lp}])`), true);
      await got('fx');
      const fx = await r('fx');
      assert.ok(Math.abs(fx.s.vm0 - 0.5) < 1e-6 && Math.abs(fx.s.vm1 - 0.5) < 1e-6, 'les deux groupes');
      assert.equal(fx.s.l1, 'open', 'sans groupe : aucune lanterne éteinte');
      await settle(page, 7);
      assert.equal(await ev(`${E(0)}.vm`), 1); assert.equal(await ev(`${E(1)}.vm`), 1);
    });
    assert.deepEqual(errors, [], 'aucune erreur de page : ' + errors.join(' | '));
  } finally { await browser.close(); }
});

test('en jeu : Lampion caché puis révélé, acte3 émis à son arrivée', { timeout: 600000 }, async (t) => {
  const { browser, page, errors } = await launch();
  const ev = (code) => page.evaluate(code);
  const step = (name, fn) => t.test(name, fn);
  try {
    await ev(`(() => { const L = JSON.parse(JSON.stringify(__sea.level)), S = L.start;
      L.enemies = []; L.sonars = []; L.objects = []; L.triggers = []; delete L.props; delete L.heroStarts; delete L.events; delete L.scenes; delete L.alertCost;
      L.npcs = [{ k: 'lampion', pts: [[S.x + 8, S.z - 8]], hidden: 'C1' }]; L.spawns = [{ x: S.x + 70, z: S.z - 40 }];
      __sea.loadLevel(L); __sea.game.fromEditor = true; __sea.setQ(2); })()`);
    await ev('__sea.startMission()'); await page.waitForFunction('__sea.state === "play"'); await settle(page, 0.6);
    await ev('__sea.trigState.fill(false)');

    await step('avant l\'événement : invisible, ne détecte personne', async () => {
      assert.equal(await ev('__sea.npcs.length'), 1);
      assert.equal(await ev('__sea.npcs[0].kind'), 'lampion');
      assert.equal(await ev('__sea.npcs[0].g.visible'), false);
      assert.equal(await ev('__sea.firedEv.has("acte3")'), false);
      await settle(page, 1.5);
      assert.equal(await ev('__sea.game.alerts'), 0);
    });
    await step('l\'événement C1 le fait apparaître : visible, à 6 m de hauteur, sans jauge, et acte3 part', async () => {
      assert.equal(await ev('__sea.emitEvent("C1")'), true);
      await settle(page, 0.6);
      assert.equal(await ev('__sea.npcs[0].g.visible'), true);
      assert.equal(await ev('__sea.npcs[0].hover'), 6);
      assert.equal(await ev('__sea.firedEv.has("acte3")'), true, 'acte3 émis à l\'arrivée');
      assert.equal(await ev('__sea.reinf.stopped'), true, 'le coût de l\'alerte est coupé');
      await settle(page, 1.5);
      assert.equal(await ev('__sea.game.alerts'), 0, 'ni jauge ni alerte');
      assert.equal(await ev('__sea.attacks.length'), 0);
    });
    await step('après acte3, une alerte ne programme plus de renforts', async () => {
      await ev('__sea.spawnGuard("baudroie", 0, __sea.level.start.x + 20, __sea.level.start.z - 20, 0)');
      await ev('__sea.detected("Garde en alerte", __sea.ENEMIES.find((e) => !e.hunter))');
      assert.equal(await ev('__sea.reinf.phase'), 'idle');
    });
    assert.deepEqual(errors, [], 'aucune erreur de page : ' + errors.join(' | '));
  } finally { await browser.close(); }
});

test('éditeur : point d\'apparition, groupe d\'un garde, Lampion, coût de l\'alerte, annuler', { timeout: 600000 }, async (t) => {
  const { browser, page, errors } = await launch({ width: 1366, height: 768 });
  const ev = (code) => page.evaluate(code);
  const step = (name, fn) => t.test(name, fn);
  const wait = (ms = 600) => page.waitForTimeout(ms);
  const ED = '__sea.editor.state';
  const clickAt = async (x, z) => { const [sx, sy] = await ev(`__sea.screenAt(${x}, ${z})`); await page.mouse.click(sx, sy); await wait(); };
  const tool = async (name) => { await page.click(`#ed-left .tl:has-text("${name}")`); await wait(150); };
  try {
    await page.click('.scr.on .mb:has-text("Cartes et éditeur")'); await wait(800);
    await page.click('.scr.on button[data-tab="maps"]'); await wait(1200);
    await page.click('.scr.on button:has-text("Nouvelle carte vierge")'); await wait(2500);
    const { x: sx, z: sz } = await ev(`${ED}.L.start`);
    await step('un clic pose un point d\'apparition, annuler le retire', async () => {
      await tool('Point d\'apparition');
      await clickAt(sx + 16, sz - 8);
      assert.equal(await ev(`${ED}.L.spawns.length`), 1);
      assert.equal(await ev(`${ED}.sel.kind`), 'spawn');
      assert.match(await ev("document.querySelector('#ed-hist').innerText"), /Point d'apparition/);
      await page.keyboard.press('Control+z'); await wait(300);
      assert.equal(await ev(`${ED}.L.spawns`), undefined, 'rien : le champ disparaît');
      await page.keyboard.press('Control+y'); await wait(300);
      assert.equal(await ev(`${ED}.L.spawns.length`), 1);
    });
    await step('le coût de l\'alerte est actif sans réglage avec un point, et se force à Inactif', async () => {
      assert.equal(await ev(`${ED}.L.alertCost`), undefined);
      const sel = '#ed-right select[aria-label="Coût de l\'alerte"]';
      assert.ok(await page.$(sel), 'le réglage existe dans la fiche du niveau');
      await page.selectOption(sel, 'off'); await wait(300);
      assert.equal(await ev(`${ED}.L.alertCost`), false);
      await page.selectOption(sel, 'auto'); await wait(300);
      assert.equal(await ev(`${ED}.L.alertCost`), undefined, 'automatique : champ omis');
    });
    await step('un garde a un champ Groupe de 8 caractères', async () => {
      await tool('Ennemis et PNJ');
      await clickAt(sx + 20, sz + 10);
      assert.equal(await ev(`${ED}.sel.kind`), 'enemy');
      const inp = await page.$('#ed-right input[aria-label="Groupe"]');
      assert.ok(inp, 'le champ Groupe existe');
      await inp.fill('cour_nord_longue'); await inp.press('Enter'); await wait(300);
      const g = await ev(`${ED}.L.enemies.at(-1).grp`);
      assert.equal(g, 'cour_nor', 'tronqué à 8 caractères');
    });
    await step('Lampion : un seul par carte, champ Caché jusqu\'à l\'événement', async () => {
      await tool('Ennemis et PNJ');
      await page.click('#ed-right button:has-text("Lampion")'); await wait(200);
      // points au milieu de l'écran : plus haut, la barre du haut de l'éditeur peut recouvrir le clic selon la hauteur de la vue
      await clickAt(sx - 20, sz + 12);
      assert.equal(await ev(`${ED}.L.npcs.filter((n) => n.k === 'lampion').length`), 1);
      await clickAt(sx - 26, sz + 16);
      assert.equal(await ev(`${ED}.L.npcs.filter((n) => n.k === 'lampion').length`), 1, 'un seul');
      await ev(`${ED}.sel = { kind: 'npc', i: ${ED}.L.npcs.findIndex((n) => n.k === 'lampion'), wp: 0 }`); await wait(300);
      const inp = await page.$('#ed-right input[aria-label^="Caché jusqu"]');
      assert.ok(inp, 'le champ existe');
      await inp.fill('C1'); await inp.press('Enter'); await wait(300);
      assert.equal(await ev(`${ED}.L.npcs.find((n) => n.k === 'lampion').hidden`), 'C1');
    });
    assert.deepEqual(errors, [], 'aucune erreur de page : ' + errors.join(' | '));
  } finally { await browser.close(); }
});
