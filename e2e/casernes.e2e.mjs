// NIV29 : casernes ouvertes au départ, fermées par le levier réservé au Crabe, puis rouvertes au redémarrage.
import test from 'node:test';
import assert from 'node:assert/strict';
import { launch, settle, until } from './helpers.mjs';

test('Bagne : casernes et renforts commandés par le levier du Crabe', { timeout: 300000 }, async (t) => {
  const { browser, page, errors } = await launch();
  const ev = (code) => page.evaluate(code);
  const start = async () => {
    await ev("__sea.game.fromEditor = false; __sea.game.sel.level = 'bagne'; __sea.startMission()");
    await until(page, '__sea.state === "play" && __sea.level.name === "Bagne de la Vase"', 60);
    for (let i = 0; i < 50; i++) {
      if (!(await ev('__sea.cinemaOn()'))) break;
      await ev('__sea.cinemaSkip()');
      await settle(page, 0.1);
    }
    await until(page, '!__sea.cinemaOn()', 60);
  };
  const barracks = () => ev('__sea.props.filter((p) => p.d.k === "caserne")');
  try {
    await start();
    await t.test('deux casernes ouvertes, rayon 3 m et obstacle de 9 m', async () => {
      const bs = await barracks();
      assert.equal(bs.length, 2);
      assert.deepEqual(bs.map(p => p.d.id).sort(), ['caserneNord', 'caserneSud']);
      assert.ok(bs.every(p => p.st === 'open' && p.d.r === 3));
      const obs = await ev('__sea.obstacles.filter(o => o.t === "caserne").map(o => ({ r:o.r, top:o.top }))');
      assert.deepEqual(obs, [{ r: 3, top: 9 }, { r: 3, top: 9 }]);
      const sites = await ev('__sea.reinforcementSites()');
      assert.equal(sites.length, 2);
      assert.ok(sites.every(p => p.r === 3));
    });

    await t.test('le levier est réservé au Crabe puis condamne les deux casernes', async () => {
      const lever = "__sea.props.find(p => p.d.id === 'levierCaser')";
      const setHero = async (id) => ev("(() => { const h = __sea.HEROES.find(x => x.id === '" + id + "'); h.active = true; h.locked = false; h.dead = false; h.state = 'free'; h.target = null; h.queue = []; h.useP = null; h.act = null; h.lvl = 1; h.alt = 6; h.lvT = 8; h.pos.set(49.5, 52.5); return __sea.HEROES.indexOf(h); })()");
      const seiche = await setHero('seiche');
      assert.equal(await ev("__sea.useProp(" + seiche + ", " + lever + ")"), false, 'Seiche n’est pas autorisée');
      const crabe = await setHero('crabe');
      assert.equal(await ev("__sea.useProp(" + crabe + ", " + lever + ")"), true, 'Crabe peut actionner le levier');
      await until(page, "__sea.props.filter(p => p.d.k === 'caserne').every(p => p.st === 'closed')", 15, 0.25);
      assert.equal(await ev('__sea.reinforcementSites().length'), 0, 'aucune caserne ouverte ne reste active');
    });

    await t.test('le redémarrage rouvre les casernes', async () => {
      assert.equal(await ev('__sea.startMission()'), true);
      await until(page, '__sea.props.filter(p => p.d.k === "caserne").every(p => p.st === "open")', 60);
      assert.equal(await ev('__sea.reinforcementSites().length'), 2);
    });

    assert.deepEqual(errors, [], 'aucune erreur navigateur');
  } finally {
    await browser.close();
  }
});
