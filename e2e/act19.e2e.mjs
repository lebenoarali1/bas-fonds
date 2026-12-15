import test from 'node:test';
import assert from 'node:assert/strict';
import { launch, settle } from './helpers.mjs';

test('ACT19 : infobulle, sélection automatique et activation d’objet mise en file en pause', { timeout: 240000 }, async () => {
  const { browser, page, errors } = await launch();
  const ev = (code) => page.evaluate(code);
  try {
    await page.waitForFunction('__sea && __sea.state === "menu"');
    const setup = await ev(`(() => {
      const L = JSON.parse(JSON.stringify(__sea.level)), S = L.start;
      L.enemies = []; L.sonars = []; L.npcs = []; L.objects = []; L.triggers = [];
      L.props = [{ id: 'act19-levier', k: 'levier', x: S.x + 14, z: S.z, who: ['crabe'], t: 0.4, ev: 'act19_done' }];
      L.heroStarts = [
        { k: 'murene', x: S.x - 25, z: S.z },
        { k: 'crabe', x: S.x + 8, z: S.z },
        { k: 'calamar', x: S.x - 25, z: S.z + 24 },
        { k: 'seiche', x: S.x - 25, z: S.z - 24 },
      ];
      L.events = []; L.scenes = []; L.steps = []; L.spawns = [];
      __sea.loadLevel(L);
      __sea.game.fromEditor = true;
      __sea.startMission();
      return { x: S.x, z: S.z };
    })()`);
    await page.waitForFunction('__sea.state === "play"');
    await settle(page, 0.3);
    const indices = await ev(`(() => {
      const positions = {
        murene: [${setup.x - 25}, ${setup.z}],
        crabe: [${setup.x + 8}, ${setup.z}],
        calamar: [${setup.x - 25}, ${setup.z + 24}],
        seiche: [${setup.x - 25}, ${setup.z - 24}],
      };
      __sea.HEROES.forEach((h) => {
        const p = positions[h.id]; h.active = true; h.locked = false; h.lock = false;
        h.dead = false; h.state = 'free'; h.target = null; h.queue = []; h.useP = null; h.act = null;
        h.lvl = 0; h.alt = 0; h.lvT = 0; h.autoDown = false; h.rescueT = 0;
        if (p) h.pos.set(p[0], p[1]);
        h.g.visible = true; if (h.mk) h.mk.visible = true;
      });
      __sea.select(0);
      __sea.setSpeed(0);
      const p = __sea.props.find((x) => x.d.id === 'act19-levier');
      __sea.camS.tx = p.d.x; __sea.camS.tz = p.d.z;
      __sea.advance(0.3);
      return { selected: __sea.selected, actor: __sea.propActor(0, p), point: __sea.screenOf(p), ACT: __sea.ACT };
    })()`);
    assert.deepEqual(indices.ACT, { hoverPx: 28, heroPx: 24, autoHero: true });
    assert.equal(indices.selected, 0, 'Murène reste sélectionnée avant le clic');
    assert.equal(indices.actor, 1, 'Crabe est le seul héros autorisé');
    const hit = await page.evaluate(([x, y]) => {
      const canvas = document.elementFromPoint(x, y);
      if (!(canvas instanceof HTMLCanvasElement)) return { canvas: false, prop: -1 };
      const r = canvas.getBoundingClientRect();
      return { canvas: true, prop: __sea.propAt(x-r.left, y-r.top) };
    }, indices.point);
    assert.equal(hit.canvas, true, 'le point projeté est sur un canevas, hors interface');
    assert.equal(hit.prop, 0, 'le levier est effectivement ciblé');
    await page.mouse.move(indices.point[0], indices.point[1]);
    await settle(page, 0.1);
    const tooltip = await ev("document.querySelector('#propTooltip')?.textContent || ''");
    assert.equal(await ev("getComputedStyle(document.querySelector('#propTooltip')).display"), 'block', 'infobulle visible');
    assert.match(tooltip, /Crabe/, 'l’infobulle indique le héros retenu');
    assert.match(tooltip, /Levier/, 'l’infobulle identifie l’objet');
    await page.mouse.click(indices.point[0], indices.point[1]);
    await settle(page, 0.1);
    assert.equal(await ev('__sea.selected'), 1, 'le héros adapté est sélectionné automatiquement');
    assert.equal(await ev("__sea.ORD[1][0]?.k"), 'use', 'l’action est placée dans la file');
    assert.equal(await ev("__sea.ORD[1][0]?.id"), 'act19-levier');
    assert.deepEqual(await ev('__sea.orderMarkers[1]'), ['1u'], 'marqueur d’objet distinct des déplacements');
    await page.keyboard.press('l');
    await settle(page, 0.2);
    assert.equal(await ev('__sea.game.state'), 'play');
    assert.equal(await ev("__sea.HEROES[1].useP?.d.id"), 'act19-levier', 'l’action démarre à la reprise');
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});
