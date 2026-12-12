// Mission 1, le Bagne de la Vase, de bout en bout (lot 8) : menu, carte-titre figée, caméra guidée, seule Seiche sélectionnable, libérations en chaîne,
// épilogue puis statistiques, défaite quand tous les héros libres sont blessés, sauvegarde, parcours automatique du départ à la sortie à quatre sans garde.
// Rendu logiciel : les images par seconde ne veulent rien dire, les durées de scène sont lues en temps de scène (pas en secondes réelles).
import test from 'node:test';
import assert from 'node:assert/strict';
import { launch, settle } from './helpers.mjs';
import { BAGNE_ROUTE } from '../src/mission1.js';

test('mission 1 : du menu à la victoire à quatre et à la défaite', { timeout: 3000000 }, async (t) => {
  const { browser, page, errors } = await launch({ width: 1366, height: 768 });
  const ev = (code) => page.evaluate(code);
  const step = (name, fn) => t.test(name, fn);
  const K = { murene: 0, crabe: 1, calamar: 2, seiche: 3 };
  /** Pose un héros à (x, z) au niveau lvl, sans ordre ni action. */
  const put = (k, x, z, lvl = 0) => ev(`(() => { const h = __sea.HEROES[${k}]; h.target = null; h.queue = []; h.useP = null; h.act = null; h.lvl = ${lvl}; h.alt = ${lvl * 8}; h.lvT = 8; h.pos.set(${x}, ${z}); })()`);
  const pos = (k) => ev(`(() => { const h = __sea.HEROES[${k}]; return { x: h.pos.x, z: h.pos.y }; })()`);
  const pi = (id) => ev(`__sea.props.findIndex((p) => p.d.id === '${id}')`);
  /** Passe toutes les scènes figées en cours et à venir (touche Entrée), une touche par scène. */
  const skipAll = async (max = 60) => {
    for (let n = 0; n < max; n++) {
      const busy = await ev('__sea.cinemaOn() || __sea.cinema.list.length > 0');
      if (!busy) return;
      await page.keyboard.press('Enter'); await page.waitForTimeout(180);
    }
  };
  /** Joue une action d'objet jusqu'à son événement. */
  const useUntil = async (k, id, ev1) => {
    assert.equal(await ev(`__sea.useProp(${k}, __sea.props[${await pi(id)}])`), true, id + ' refusé');
    await page.waitForFunction(`__sea.firedEv.has('${ev1}')`, null, { timeout: 120000 });
  };
  try {
    await step('menu : la Mission 1 se range parmi les cartes intégrées, valide, équipe de quatre', async () => {
      await page.click('.scr.on .mb:has-text("Cartes et éditeur")');
      await page.click('.scr.on .lc:has-text("Mission 1")');
      await page.waitForFunction('__sea.level && __sea.level.name === "Bagne de la Vase"', null, { timeout: 60000 });
      assert.match(await ev("document.querySelector('.scr.on .lvinfo').innerText"), /valide/i);
      assert.equal(await ev('__sea.level.enemies.filter((e) => e.k === "baudroie").length'), 9);
      assert.equal(await ev('__sea.level.enemies.filter((e) => e.k === "globe").length'), 4);
      assert.equal(await ev('__sea.HEROES.filter((h) => h.active).length'), 4, 'équipe de quatre');
      assert.equal(await ev('__sea.game.sel.level'), 'bagne');
    });

    await step('carte-titre : simulation figée, ordres refusés, flèches sans effet, sauvegarde refusée, durée de 4 s', async () => {
      await page.click('.scr.on .mb.big:has-text("Jouer cette carte")');
      await page.waitForFunction('__sea.state === "play" && __sea.cinema.cur && __sea.cinema.cur.id === "P0"', null, { timeout: 120000 });
      assert.equal(await ev("document.querySelector('#card').classList.contains('on')"), true);
      assert.match(await ev("document.querySelector('#card').innerText"), /4112/);
      assert.equal(await ev('__sea.cinema.cur.total'), 4);
      // enregistre le temps de scène atteint avant la fin de la carte
      await ev(`(() => { const r = { max: 0 }; window.__card = r; const id = setInterval(() => { const c = __sea.cinema.cur; if (c && c.id === 'P0') r.max = Math.max(r.max, c.t); else clearInterval(id); }, 20); })()`);
      const T0 = await ev('__sea.T'), s0 = await pos(K.seiche), cam0 = await ev('({ x: __sea.camS.tx, z: __sea.camS.tz })');
      await ev(`__sea.orderMove(${K.seiche}, ${s0.x + 10}, ${s0.z}, false)`);
      await page.keyboard.down('ArrowLeft'); await page.waitForTimeout(500); await page.keyboard.up('ArrowLeft');
      const snap = await ev('__sea.takeSnapshot()');
      assert.match(snap.error || '', /pendant une scène/);
      assert.ok(Math.abs((await ev('__sea.T')) - T0) < 0.001, 'le temps de jeu est figé');
      const s1 = await pos(K.seiche);
      assert.ok(Math.hypot(s1.x - s0.x, s1.z - s0.z) < 0.05, 'aucun ordre pris');
      assert.equal(await ev('!!__sea.HEROES[3].target'), false);
      const cam1 = await ev('({ x: __sea.camS.tx, z: __sea.camS.tz })');
      assert.ok(Math.hypot(cam1.x - cam0.x, cam1.z - cam0.z) < 0.5, 'les flèches ne bougent pas la caméra');
      await page.waitForFunction('!__sea.cinema.cur || __sea.cinema.cur.id !== "P0"', null, { timeout: 300000 });
      const r = await ev('window.__card');
      assert.ok(r.max >= 3.8 && r.max <= 4.2, 'carte de 4 s à 0,2 s près : ' + r.max);
      assert.equal(await ev("document.querySelector('#card').classList.contains('on')"), false);
    });

    await step('caméra guidée P1 : passe par les trois points dans l\'ordre, puis revient sur Seiche', async () => {
      await page.waitForFunction('__sea.cinema.cur && __sea.cinema.cur.id === "P1"', null, { timeout: 60000 });
      const pts = await ev('__sea.level.scenes.find((s) => s.id === "P1").cam');
      assert.equal(pts.length, 3);
      for (let i = 0; i < pts.length; i++) {
        // saute au début du séjour sur le point i, comme si le temps de scène s'était écoulé
        await ev(`(() => { const c = __sea.cinema.cur; c.t = ${i} * (1.2 + c.hold) + 1.6; })()`);
        await page.waitForFunction(`(() => { const c = __sea.cinema.cur; return c && c.i === ${i} && Math.hypot(__sea.camS.tx - ${pts[i][0]}, __sea.camS.tz - ${pts[i][1]}) < 1.5; })()`, null, { timeout: 60000 });
      }
      assert.equal(await ev('__sea.HEROES[3].target'), null);
      await page.keyboard.press('Enter');
      await page.waitForFunction('!__sea.cinema.cur', null, { timeout: 60000 });
      assert.equal(await ev("document.body.classList.contains('cine')"), false);
      const s = await pos(K.seiche);
      await page.waitForFunction(`Math.hypot(__sea.camS.tx - ${s.x}, __sea.camS.tz - ${s.z}) < 6`, null, { timeout: 120000 });
    });

    await step('au départ, seule Seiche est sélectionnable et commandable', async () => {
      assert.equal(await ev('__sea.selected'), K.seiche);
      for (const id of ['murene', 'crabe', 'calamar']) {
        const k = K[id];
        assert.equal(await ev(`__sea.HEROES[${k}].locked`), true, id + ' enfermé');
        await ev(`__sea.select(${k})`); assert.equal(await ev('__sea.selected'), K.seiche, id + ' non sélectionnable');
        const p0 = await pos(k); await ev(`__sea.orderMove(${k}, ${p0.x + 5}, ${p0.z}, false)`); await page.waitForTimeout(300);
        assert.equal(await ev(`!!__sea.HEROES[${k}].target`), false, id + ' sans ordre');
      }
      assert.equal(await page.locator('.chip.locked').count(), 3);
      assert.equal(await ev('__sea.HEROES[3].locked'), false);
    });

    await step('libérations en chaîne : clé, cellule de Murène, levier du bloc B, cage de Calamar, porte de la cour', async () => {
      await ev('__sea.game.god = true; __sea.setSpeed(3)');
      // 1. Seiche prend la clé au râtelier
      await put(K.seiche, -40, 47.2); await useUntil(K.seiche, 'ratelier', 'cle_prise');
      // la cellule de Murène exige la clé : refusée avant, acceptée après
      // 2. Seiche ouvre la cellule centrale : Murène est libérée
      await put(K.seiche, -70, 58.2); await useUntil(K.seiche, 'celMurene', 'murene_libre');
      assert.equal(await ev(`__sea.HEROES[${K.murene}].locked`), false, 'Murène libérée');
      assert.equal(await ev(`__sea.HEROES[${K.crabe}].locked`), true, 'Crabe encore enfermé');
      // 3. Seiche, au niveau 2 sur le rempart, tire le levier : la herse du bloc B s'ouvre et Crabe est libéré
      await put(K.seiche, -30, 68.5, 2); await useUntil(K.seiche, 'levierB', 'levier_B');
      assert.equal(await ev(`__sea.HEROES[${K.crabe}].locked`), false, 'Crabe libéré');
      const hb = await pi('herseB');
      await page.waitForFunction(`__sea.props[${hb}].st === 'open'`, null, { timeout: 60000 });
      // 4. Murène au niveau 3 ouvre la cage de Calamar à l'aplomb du phare
      await put(K.murene, 0.5, 0.5, 3); await useUntil(K.murene, 'cageCalamar', 'calamar_libre');
      assert.equal(await ev(`__sea.HEROES[${K.calamar}].locked`), false, 'Calamar libéré');
      assert.equal(await page.locator('.chip.locked').count(), 0);
      // 5. les quatre à la porte de la cour : scène A5
      await put(K.seiche, 24, -30); await put(K.murene, 24, -28); await put(K.crabe, 22, -31); await put(K.calamar, 23, -29);
      await page.waitForFunction("__sea.firedEv.has('a5_cour')", null, { timeout: 120000 });
    });

    await step('sauvegarde et rechargement : libérations, événements et état des objets reviennent', async () => {
      const snap = await ev('__sea.takeSnapshot()');
      assert.ok(snap.snap, snap.error);
      assert.ok(snap.snap.ev.includes('calamar_libre') && snap.snap.ev.includes('levier_B'));
      assert.deepEqual(snap.snap.heroes.map((h) => h.lk), [false, false, false, false]);
      assert.equal(snap.snap.level.kind, 'builtin'); assert.equal(snap.snap.level.key, 'bagne');
      assert.equal(await ev('__sea.saveGame("3").ok'), true);
      await ev('__sea.game.god = false');
      await ev('__sea.startMission()'); await skipAll();
      assert.equal(await ev(`__sea.HEROES[${K.murene}].locked`), true, 'départ de la mission : Murène de nouveau enfermée');
      assert.equal(await ev('__sea.loadGame("3")'), true);
      assert.equal(await ev(`__sea.HEROES.map((h) => h.locked).join()`), 'false,false,false,false');
      assert.equal(await ev("__sea.firedEv.has('calamar_libre') && __sea.firedEv.has('levier_B')"), true);
      const hb = await pi('herseB'); assert.equal(await ev(`__sea.props[${hb}].st`), 'open');
      await ev('__sea.game.god = true');
    });

    await step('sortie à quatre : épilogue (E1, carte E2) puis écran de statistiques', async () => {
      await ev(`(() => { window.__seen = []; setInterval(() => { const s = __sea.cinema.scene; if (s && !window.__seen.includes(s.id)) window.__seen.push(s.id); }, 20); })()`);
      const at = [[64, -60], [68, -60], [64, -64], [68, -64]];
      for (const [i, id] of ['murene', 'crabe', 'calamar', 'seiche'].entries()) await put(K[id], at[i][0], at[i][1]);
      await page.waitForFunction("__sea.firedEv.has('sortie_quatre')", null, { timeout: 120000 });
      await page.waitForFunction('__sea.endAfter !== null || __sea.state === "end"', null, { timeout: 60000 });
      assert.equal(await ev('__sea.state'), 'play', 'la fin attend la fin de l\'épilogue');
      assert.equal(await ev('__sea.game.ended'), false);
      for (let n = 0; n < 200 && (await ev('__sea.state')) !== 'end'; n++) {
        if (await ev('__sea.cinemaOn()')) await page.keyboard.press('Enter');
        await page.waitForTimeout(220);
      }
      assert.equal(await ev('__sea.state'), 'end');
      assert.deepEqual(await ev('window.__seen.filter((x) => /^E/.test(x))'), ['E1a', 'E1b', 'E2']);
      assert.equal(await ev('__sea.game.ended'), true);
      assert.match(await ev("document.querySelector('.scr.on').innerText"), /Mission accomplie/);
    });

    await step('défaite : seulement quand tous les héros libres sont blessés', async () => {
      await ev('__sea.startMission()'); await page.waitForFunction('__sea.state === "play"'); await skipAll();
      await ev('__sea.game.god = true; __sea.setSpeed(3)');
      // Seiche seule libre : blessée, la défaite tombe après 1,8 s
      await ev(`__sea.unlockHero('murene')`);
      await ev(`__sea.HEROES[${K.seiche}].state = 'wounded'`); await settle(page, 4);
      assert.equal(await ev('__sea.state'), 'play', 'Murène est libre : pas de défaite');
      assert.equal(await ev('__sea.game.ended'), false);
      await ev(`__sea.HEROES[${K.murene}].state = 'wounded'`);
      await page.waitForFunction('__sea.state === "end"', null, { timeout: 120000 });
      assert.equal(await ev('__sea.game.ended'), true);
      assert.match(await ev("document.querySelector('.scr.on').innerText"), /Mission échouée/);
    });

    await step('parcours automatique du départ à la sortie : quatre héros, aucun garde, victoire à quatre', async () => {
      // carte du bagne sans gardes ni sonar, tout le reste (murs, portes, herses, zones, scènes) inchangé
      await ev(`(() => { const L = JSON.parse(JSON.stringify(__sea.level)); L.enemies = []; L.sonars = []; __sea.loadLevel(L); __sea.game.fromEditor = true; __sea.setQ(2); })()`);
      await ev('__sea.startMission()'); await page.waitForFunction('__sea.state === "play"'); await skipAll();
      await ev('__sea.setSpeed(3)');
      assert.equal(await ev('__sea.ENEMIES.length'), 0, 'aucun garde');
      for (const id of ['murene', 'crabe', 'calamar']) await ev(`__sea.unlockHero('${id}')`);
      const route = BAGNE_ROUTE, offs = [[0, 0], [1.2, 0.4], [-1.2, 0.4], [0.4, -1.2]];
      for (const [k, o] of offs.entries()) await put(k, route[0][0] + o[0], route[0][1] + o[1]);
      await ev(`(() => { const R = ${JSON.stringify(route)}; __sea.HEROES.forEach((h) => { h.run = true; h.target = new h.pos.constructor(R[1][0], R[1][1]); h.queue = R.slice(2).map((p) => [p[0], p[1]]); }); })()`);
      // acte III : le filet blesse Crabe sur place (piège scripté) ; Seiche, la plus proche, revient le relever (immobile à moins de 1,5 m, 3 s), puis tous repartent
      await page.waitForFunction("__sea.firedEv.has('blesse')", null, { timeout: 600000 });
      assert.equal(await ev("__sea.HEROES[1].state"), 'wounded', 'le filet a blessé Crabe');
      const cr = await pos(1);
      await ev(`__sea.orderMove(3, ${cr.x + 1.0}, ${cr.z})`);
      await page.waitForFunction("__sea.firedEv.has('secours')", null, { timeout: 600000 });
      assert.equal(await ev("__sea.HEROES[1].state"), 'free', 'Crabe est relevé par son camarade');
      const last = route[route.length - 1], pre = route[route.length - 2];
      await ev(`(() => { [1, 3].forEach((k) => { const h = __sea.HEROES[k]; h.run = true; h.target = new h.pos.constructor(${pre[0]}, ${pre[1]}); h.queue = [[${last[0]}, ${last[1]}]]; }); })()`);
      await page.waitForFunction("__sea.firedEv.has('sortie_quatre')", null, { timeout: 900000 });
      for (let n = 0; n < 200 && (await ev('__sea.state')) !== 'end'; n++) { if (await ev('__sea.cinemaOn()')) await page.keyboard.press('Enter'); await page.waitForTimeout(220); }
      assert.equal(await ev('__sea.state'), 'end');
      assert.match(await ev("document.querySelector('.scr.on').innerText"), /Mission accomplie/);
      assert.equal(await ev("__sea.firedEv.has('acte3')"), true, "l'alarme scriptée de l'acte III a eu lieu");
      assert.equal(await ev('__sea.game.alerts'), 1, "sans garde, seule l'alarme scriptée de l'acte III compte comme alerte");
      assert.equal(await ev('__sea.HEROES.filter((h) => h.active && !h.dead).length'), 4);
    });
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
