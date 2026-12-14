// Murs : outil Mur de l'éditeur (deux clics, poignées, annuler, Affichage), blocage selon l'altitude, descente suspendue, contournement, vue coupée.
import test from 'node:test';
import assert from 'node:assert/strict';
import { launch, settle, until } from './helpers.mjs';
import { LV_H } from '../src/rules.js';

test('éditeur : outil Mur, poignées, annuler et rétablir, Affichage', { timeout: 600000 }, async (t) => {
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
    await step('deux clics posent un mur de 8 m d\'épaisseur et 9 m de haut', async () => {
      await tool('Falaise');
      await clickAt(sx + 12, sz - 14); assert.equal(await ev(`${ED}.L.objects.length`), 0, 'un seul clic ne pose rien');
      await clickAt(sx + 12, sz + 14);
      assert.equal(await ev(`${ED}.L.objects.length`), 1);
      const w = await ev(`${ED}.L.objects[0]`);
      assert.equal(w.t, 'wall'); assert.equal(w.w, 8); assert.equal(w.h, 9);
      assert.ok(Math.abs(Math.hypot(w.bx - w.ax, w.bz - w.az) - 28) < 3, 'longueur d\'environ 28 m : ' + JSON.stringify(w));
      assert.equal(await ev(`${ED}.sel.kind`), 'object');
      assert.match(await ev("document.querySelector('#ed-hist').innerText"), /Falaise|Mur/);
    });
    await step('corail dangereux sur la falaise : réglable, annulable, couronne le mur dans les données', async () => {
      assert.equal(await ev(`${ED}.L.objects[0].hz`), undefined);
      await ev(`(() => { const rows = [...document.querySelectorAll('#ed-right *')].filter((e) => e.children.length < 4 && /Corail dangereux/.test(e.textContent) && e.querySelector('select')); const sel = rows[rows.length - 1].querySelector('select'); sel.value = '1'; sel.dispatchEvent(new Event('change', { bubbles: true })); })()`); await wait(300);
      assert.ok((await ev(`${ED}.L.objects[0].hz`)) > 0, 'hz posé');
      await ev('document.activeElement && document.activeElement.blur()');
      await page.keyboard.press('Control+z'); await wait(300);
      assert.equal(await ev(`${ED}.L.objects[0].hz`), undefined, 'annuler retire le corail');
      await page.keyboard.press('Control+y'); await wait(300);
      assert.ok((await ev(`${ED}.L.objects[0].hz`)) > 0, 'rétablir le remet');
      await page.keyboard.press('Control+z'); await wait(300);
      assert.equal(await ev(`${ED}.L.objects[0].hz`), undefined);
    });
    await step('annuler et rétablir', async () => {
      await page.keyboard.press('Control+z'); await wait(300); assert.equal(await ev(`${ED}.L.objects.length`), 0);
      await page.keyboard.press('Control+y'); await wait(300); assert.equal(await ev(`${ED}.L.objects.length`), 1);
    });
    await step('épaisseur et hauteur modifiables, aperçu du volume', async () => {
      await tool('Sélection'); await clickAt(sx + 12, sz);
      assert.equal(await ev(`${ED}.sel.kind`), 'object');
      await page.fill('#ed-right input.num >> nth=2', '6'); await page.keyboard.press('Enter'); await wait(300);
      const w = await ev(`${ED}.L.objects[0]`); assert.ok(w.w === 6 || w.h === 6, 'une valeur du mur a changé : ' + JSON.stringify(w));
    });
    await step('glisser une poignée allonge le mur', async () => {
      const a = await ev(`({ x: ${ED}.L.objects[0].bx, z: ${ED}.L.objects[0].bz })`);
      const [px, py] = await ev(`__sea.screenAt(${a.x}, ${a.z})`), [qx, qy] = await ev(`__sea.screenAt(${a.x}, ${a.z + 12})`);
      await page.mouse.move(px, py); await page.mouse.down(); await page.mouse.move((px + qx) / 2, (py + qy) / 2, { steps: 4 }); await page.mouse.move(qx, qy, { steps: 4 }); await page.mouse.up(); await wait(400);
      const w = await ev(`${ED}.L.objects[0]`); assert.ok(w.bz > a.z + 6, 'le bout a suivi la souris : ' + a.z + ' puis ' + w.bz);
      assert.ok(Math.abs(w.z - (w.az + w.bz) / 2) < 0.05, 'le milieu est recalculé');
    });
    await step('Affichage : la case Murs masque les murs', async () => {
      assert.equal(await ev('__sea.objView.some((o) => o.cat === "wall" && o.vis)'), true);
      await page.uncheck('#ed-left input[data-view="wall"]'); await wait(300);
      assert.equal(await ev('__sea.objView.some((o) => o.cat === "wall" && o.vis)'), false);
      await page.check('#ed-left input[data-view="wall"]'); await wait(300);
    });
    await step('validation : un mur sur le départ est une erreur', async () => {
      await tool('Falaise'); await clickAt(sx, sz - 10); await clickAt(sx, sz + 10);
      await wait(600);
      const codes = await ev(`${ED}.issues ? ${ED}.issues.issues.map((i) => i.code) : []`);
      assert.ok(codes.includes('wall-out'), 'wall-out : ' + JSON.stringify(codes));
    });
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test('en jeu : altitude, descente suspendue, contournement et vue coupée', { timeout: 900000 }, async (t) => {
  const { browser, page, errors } = await launch();
  const ev = (code) => page.evaluate(code);
  const step = (name, fn) => t.test(name, fn);
  const hero = (id) => ev(`__sea.HEROES.findIndex((h) => h.id === '${id}')`);
  try {
    // deux murs de 12 m (x = départ + 12) avec une porte de 8 m en face du départ
    await ev(`(() => { const L = JSON.parse(JSON.stringify(__sea.level)), s = L.start, x = s.x + 12;
      L.enemies = []; L.sonars = []; L.npcs = []; L.objects = [
        { t: 'wall', ax: x, az: s.z - 50, bx: x, bz: s.z - 8, w: 8, h: 12 },
        { t: 'wall', ax: x, az: s.z + 8, bx: x, bz: Math.min(s.z + 40, L.half - 4), w: 8, h: 12 }];
      __sea.loadLevel(L); __sea.game.fromEditor = true; __sea.setQ(2); })()`);
    await ev('__sea.startMission()'); await page.waitForFunction('__sea.state === "play"'); await settle(page, 0.4);
    const S = await ev('__sea.level.start'); const X = S.x + 12;
    await ev('__sea.setSpeed(3)');

    await step('niveau 0 : le mur repousse un héros qui veut le traverser', async () => {
      const k = await hero('crabe');
      await ev(`(() => { const h = __sea.HEROES[${k}]; h.pos.set(${X - 9}, ${S.z + 30}); h.target = new h.pos.constructor(${X + 12}, ${S.z + 30}); h.queue = []; })()`);
      await settle(page, 4);
      const x = await ev(`__sea.HEROES[${k}].pos.x`); assert.ok(x < X - 4, 'bloqué contre la face du mur : x = ' + x + ' pour un mur en ' + X);
    });

    await step('niveau 2 : un héros passe au dessus d\'un mur de 12 m', async () => {
      const k = await hero('seiche');
      await ev(`(() => { const h = __sea.HEROES[${k}]; h.pos.set(${X - 9}, ${S.z + 30}); h.lvl = 2; h.alt = ${2 * LV_H}; h.lvT = 30; h.autoDown = false; h.target = new h.pos.constructor(${X + 12}, ${S.z + 30}); h.queue = []; })()`);
      await until(page, `__sea.HEROES[${k}].pos.x > ${X + 8}`, 60);
      assert.equal(await ev(`__sea.HEROES[${k}].lvl`), 2);
    });

    await step('descente automatique suspendue au dessus du mur, reprise dès qu\'il en sort', async () => {
      const k = await hero('seiche');
      await ev(`(() => { const h = __sea.HEROES[${k}]; h.target = null; h.queue = []; h.pos.set(${X}, ${S.z + 30}); h.lvl = 2; h.alt = ${2 * LV_H}; h.lvT = 0.05; h.autoDown = false; })()`);
      await settle(page, 3);
      assert.equal(await ev(`__sea.HEROES[${k}].lvl`), 2, 'toujours au niveau 2 au dessus du mur');
      assert.ok(await ev(`__sea.HEROES[${k}].alt`) > 2 * LV_H - 0.1, 'altitude gardée');
      await ev(`(() => { const h = __sea.HEROES[${k}]; h.pos.set(${X + 20}, ${S.z + 30}); })()`);
      await until(page, `__sea.HEROES[${k}].lvl < 2`, 60);
    });

    await step('un ordre derrière le mur passe par la porte, sans rester coincé (Crabe, niveau maximal 1)', async () => {
      const k = await hero('crabe');
      await ev(`(() => { const h = __sea.HEROES[${k}]; h.target = null; h.queue = []; h.lvl = 0; h.alt = 0; h.pos.set(${X - 12}, ${S.z + 14}); })()`);
      await ev(`__sea.orderMove(${k}, ${X + 14}, ${S.z + 22}, false)`);
      const wp = await ev(`(() => { const h = __sea.HEROES[${k}]; return [[h.target.x, h.target.y], ...h.queue]; })()`);
      assert.ok(wp.length >= 2, 'au moins un point de détour : ' + JSON.stringify(wp));
      assert.ok(wp.some((p) => Math.abs(p[1] - S.z) < 7), 'un point passe par la porte : ' + JSON.stringify(wp));
      await until(page, `Math.hypot(__sea.HEROES[${k}].pos.x - ${X + 14}, __sea.HEROES[${k}].pos.y - ${S.z + 22}) < 2.5`, 90);
    });

    await step('vue : un garde de niveau 0 ne voit pas à travers le mur, un garde de niveau 2 oui', async () => {
      const k = await hero('murene');
      await ev(`__sea.HEROES.forEach((h, i) => { h.active = i === ${k}; }); (() => { const h = __sea.HEROES[${k}]; h.target = null; h.queue = []; h.lvl = 0; h.alt = 0; h.pos.set(${X + 5}, ${S.z + 30}); h.dead = false; })()`);
      await settle(page, 0.3);
      const g0 = await ev(`(() => { const e = __sea.spawnGuard('baudroie', 0, ${X - 5}, ${S.z + 30}, Math.PI / 2); return __sea.ENEMIES.indexOf(e); })()`);
      await settle(page, 5);
      assert.equal(await ev(`__sea.ENEMIES[${g0}].gauge`), 0, 'rien de vu à travers le mur');
      assert.equal(await ev(`__sea.ENEMIES[${g0}].alert`), 0);
      await ev('__sea.removeSpawned()');
      const g2 = await ev(`(() => { const e = __sea.spawnGuard('baudroie', 2, ${X - 5}, ${S.z + 30}, Math.PI / 2); return __sea.ENEMIES.indexOf(e); })()`);
      await settle(page, 4);
      assert.ok(await ev(`__sea.ENEMIES[${g2}].gauge > 0 || __sea.ENEMIES[${g2}].alert > 0`), 'le garde de niveau 2 voit par dessus le mur');
    });
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
