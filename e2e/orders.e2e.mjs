// Ordres en pause et lancement synchronisé (lot 9, TPS03 et TPS04) : file de trois ordres, marqueurs numérotés, une compétence, vidage, départ ensemble.
import test from 'node:test';
import assert from 'node:assert/strict';
import { launch, settle } from './helpers.mjs';

test('en jeu : ordres en pause, marqueurs numérotés, vidage, lancement synchronisé', { timeout: 900000 }, async (t) => {
  const { browser, page, errors } = await launch({ width: 1100, height: 650 });
  const ev = (code) => page.evaluate(code);
  const step = (name, fn) => t.test(name, fn);
  const K = { murene: 0, crabe: 1, calamar: 2, seiche: 3 };
  const put = (k, x, z) => ev(`(() => { const h = __sea.HEROES[${k}]; h.target = null; h.queue = []; h.useP = null; h.act = null; h.dash = null; h.lvl = 0; h.alt = 0; h.lvT = 0; h.pos.set(${x}, ${z}); })()`);
  const pos = (k) => ev(`(() => { const h = __sea.HEROES[${k}]; return { x: h.pos.x, z: h.pos.y }; })()`);
  const speed = () => ev("+document.querySelector('#speed .tb.on').dataset.s");
  const lens = () => ev('__sea.ORD.map((l) => l.length)');
  const rec = (defs) => ev(`(() => { if (window.__recStop) window.__recStop(); const r = {}; window.__rec = r; const d = ${JSON.stringify(defs)};
    const id = setInterval(() => { for (const k in d) { if (r[k] === undefined && eval(d[k])) r[k] = { t: __sea.T }; } }, 20); window.__recStop = () => clearInterval(id); })()`);
  const got = (k) => page.waitForFunction(`window.__rec && window.__rec[${JSON.stringify(k)}] !== undefined`, null, { timeout: 200000 });
  const r = (k) => ev(`window.__rec[${JSON.stringify(k)}]`);
  /** Clic de souris sur le sol, à (x, z) du monde. */
  const click = async (x, z) => {
    await ev(`(() => { __sea.camS.tx = ${x}; __sea.camS.tz = ${z}; })()`); await page.waitForTimeout(500); // la vue se centre sur le point : aucun héros ne se trouve dessous
    const [sx, sy] = await ev(`__sea.screenAt(${x}, ${z})`); await page.mouse.click(sx, sy); await page.waitForTimeout(650);
  };
  try {
    await ev(`(() => { const L = JSON.parse(JSON.stringify(__sea.level)), S = L.start;
      L.enemies = []; L.sonars = []; L.npcs = []; L.objects = []; L.triggers = []; delete L.props; delete L.heroStarts; delete L.events; delete L.scenes; delete L.spawns; delete L.alertCost;
      __sea.loadLevel(L); __sea.game.fromEditor = true; __sea.setQ(0); })()`);
    await ev('__sea.startMission()'); await page.waitForFunction('__sea.state === "play"'); await settle(page, 0.4);
    const s = await ev('__sea.level.start');
    // les quatre héros loin les uns des autres : un clic de destination ne tombe jamais sur un héros
    await put(K.murene, s.x, s.z); await put(K.crabe, s.x - 30, s.z + 30); await put(K.calamar, s.x + 30, s.z + 30); await put(K.seiche, s.x - 30, s.z - 30);
    await ev('__sea.select(0)'); await ev('__sea.setSpeed(0)');

    await step('en pause, un clic met un ordre en file au lieu d\'être refusé : marqueur 1 et mention sur l\'étiquette', async () => {
      assert.equal(await speed(), 0);
      await click(s.x + 14, s.z - 6);
      assert.deepEqual(await lens(), [1, 0, 0, 0]);
      assert.equal(await ev('__sea.HEROES[0].target === null'), true, 'rien ne bouge en pause');
      assert.deepEqual(await ev('__sea.orderMarkers'), [['1m'], [], [], []], 'marqueur numéroté 1');
      assert.match(await ev("document.querySelector('#pauseTag small').textContent"), /1 ordre en file/);
    });

    await step('trois ordres au plus par héros : le quatrième est refusé, les marqueurs sont 1, 2 et 3', async () => {
      await click(s.x + 18, s.z + 6); await click(s.x + 10, s.z + 14);
      assert.deepEqual(await lens(), [3, 0, 0, 0]);
      await click(s.x + 4, s.z - 14);
      assert.deepEqual(await lens(), [3, 0, 0, 0], 'refusé');
      assert.deepEqual(await ev('__sea.orderMarkers[0]'), ['1m', '2m', '3m']);
    });

    await step('Retour arrière vide toutes les files et les marqueurs', async () => {
      await page.keyboard.press('Backspace'); await page.waitForTimeout(300);
      assert.deepEqual(await lens(), [0, 0, 0, 0]);
      assert.deepEqual(await ev('__sea.orderMarkers'), [[], [], [], []]);
      assert.equal(await ev("document.querySelector('#pauseTag small')"), null, 'l\'étiquette redevient Pause');
    });

    await step('une compétence se met en file avec la touche E (Encre de Calamar), une seule par héros', async () => {
      await ev(`__sea.select(${K.calamar})`);
      await page.keyboard.press('e'); await page.waitForTimeout(300);
      assert.deepEqual(await lens(), [0, 0, 1, 0]);
      assert.equal(await ev('__sea.ORD[2][0].k'), 'skill');
      assert.deepEqual(await ev('__sea.orderMarkers[2]'), ['1s'], 'marqueur de compétence');
      assert.equal(await ev('__sea.ink.length'), 0, 'rien n\'est lancé en pause');
      assert.equal(await ev('__sea.HEROES[2].cd'), 0, 'la recharge ne démarre pas');
      await page.keyboard.press('e'); await page.waitForTimeout(300);
      assert.deepEqual(await lens(), [0, 0, 1, 0], 'une deuxième compétence est refusée');
      await page.keyboard.press('Backspace'); await page.waitForTimeout(200);
    });

    await step('TPS04 : deux ordres pour deux héros partent ensemble à la reprise, écart de départ sous 0,1 s', async () => {
      await put(K.murene, s.x, s.z); await put(K.crabe, s.x - 30, s.z + 30);
      const m0 = await pos(K.murene), c0 = await pos(K.crabe);
      await ev('__sea.select(0)'); await click(s.x + 14, s.z - 6);
      await ev(`__sea.select(${K.crabe})`); await click(s.x - 30 + 12, s.z + 30 + 4);
      assert.deepEqual(await lens(), [1, 1, 0, 0]);
      assert.equal(await ev('__sea.lastLaunch.starts.length'), 0);
      await rec({ m: `Math.hypot(__sea.HEROES[0].pos.x - ${m0.x}, __sea.HEROES[0].pos.y - ${m0.z}) > 0.05`, c: `Math.hypot(__sea.HEROES[1].pos.x - ${c0.x}, __sea.HEROES[1].pos.y - ${c0.z}) > 0.05` });
      await page.keyboard.press('l');
      await got('m'); await got('c');
      assert.equal(await speed(), 1, 'la touche L reprend le jeu');
      const gap = Math.abs((await r('m')).t - (await r('c')).t);
      assert.ok(gap < 0.1, 'écart de départ ' + gap.toFixed(3) + ' s');
      const ll = await ev('__sea.lastLaunch');
      assert.deepEqual(ll.starts.map((x) => x.i), [0, 1]);
      assert.equal(ll.starts[0].t, ll.starts[1].t, 'même instant de lancement');
      assert.equal(ll.gap, 0);
      assert.deepEqual(await lens(), [0, 0, 0, 0]);
      assert.deepEqual(await ev('__sea.orderMarkers'), [[], [], [], []], 'les marqueurs disparaissent au départ');
    });

    await step('TPS03 : les ordres d\'une file s\'enchaînent, la compétence part en dernier à l\'arrivée', async () => {
      await ev('__sea.setSpeed(0)');
      await put(K.calamar, s.x + 30, s.z + 30); await put(K.murene, s.x, s.z); await put(K.crabe, s.x - 30, s.z + 30);
      const A = { x: s.x + 30 + 10, z: s.z + 30 }, B = { x: s.x + 30 + 10, z: s.z + 30 - 12 };
      await ev(`__sea.select(${K.calamar})`);
      await click(A.x, A.z); await click(B.x, B.z); await page.keyboard.press('e'); await page.waitForTimeout(300);
      assert.deepEqual(await ev('__sea.ORD[2].map((o) => o.k)'), ['move', 'move', 'skill']);
      assert.deepEqual(await ev('__sea.orderMarkers[2]'), ['1m', '2m', '3s']);
      await rec({ a: `Math.hypot(__sea.HEROES[2].pos.x - ${A.x}, __sea.HEROES[2].pos.y - ${A.z}) < 0.4`, b: `Math.hypot(__sea.HEROES[2].pos.x - ${B.x}, __sea.HEROES[2].pos.y - ${B.z}) < 0.4`, ink: '__sea.ink.length > 0' });
      await page.keyboard.press('3');
      await got('ink');
      const ta = (await r('a')).t, tb = (await r('b')).t, ti = (await r('ink')).t;
      assert.ok(ta < tb && tb <= ti, 'A, puis B, puis l\'Encre : ' + [ta, tb, ti].map((v) => v.toFixed(2)).join(', '));
      const ink = await ev('({ x: __sea.ink[0].x, z: __sea.ink[0].z })');
      assert.ok(Math.hypot(ink.x - B.x, ink.z - B.z) < 1, 'le nuage est lâché au point d\'arrivée');
      assert.equal(await ev('__sea.HEROES[2].cd > 0'), true, 'la recharge démarre au lancement de la compétence');
      assert.deepEqual(await lens(), [0, 0, 0, 0]);
    });

    await step('un héros blessé perd sa file ; un déplacement donné hors pause part tout de suite, sans file', async () => {
      await ev('__sea.setSpeed(0)');
      await put(K.seiche, s.x - 30, s.z - 30);
      await ev(`__sea.select(${K.seiche})`); await click(s.x - 30 + 12, s.z - 30); await click(s.x - 30 + 12, s.z - 30 - 8);
      assert.deepEqual(await lens(), [0, 0, 0, 2]);
      await ev(`__sea.HEROES[${K.seiche}].state = 'wounded'`);
      await ev('__sea.setSpeed(1)'); await settle(page, 0.3);
      assert.deepEqual(await lens(), [0, 0, 0, 0], 'la file d\'un héros blessé est vidée');
      assert.equal(await ev(`__sea.HEROES[${K.seiche}].target === null`), true);
      await ev(`__sea.HEROES[${K.seiche}].state = 'free'`);
      // hors pause : l'ordre part directement
      await ev('__sea.select(0)'); const m0 = await pos(0); await click(s.x + 14, s.z + 20);
      assert.deepEqual(await lens(), [0, 0, 0, 0], 'hors pause, rien n\'est mis en file');
      await settle(page, 0.5);
      const m1 = await pos(0); assert.ok(Math.hypot(m1.x - m0.x, m1.z - m0.z) > 0.5, 'le héros se déplace');
    });

    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
