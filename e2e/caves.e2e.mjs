// Grottes : falaise en salles et passages. Menu, héros enfermés dans la grotte, trajet de salle en salle, gardes aveugles à travers la roche, éditeur de salles et de passages.
import test from 'node:test';
import assert from 'node:assert/strict';
import { launch } from './helpers.mjs';

/** Vrai si le point (x, z) est dans une salle ou un passage de la grotte (marge en mètres). */
const INSIDE = `(function (x, z, m) {
  const C = __sea.level.terrain.cave;
  for (const [cx, cz, rx, rz, yaw] of C.rooms) {
    const c = Math.cos(yaw), s = Math.sin(yaw), dx = x - cx, dz = z - cz, u = (dx * c + dz * s) / (rx + m), v = (-dx * s + dz * c) / (rz + m);
    if (u * u + v * v <= 1) return true;
  }
  for (const [x1, z1, x2, z2, w] of C.passages) {
    const ex = x2 - x1, ez = z2 - z1, l2 = ex * ex + ez * ez || 1, t = Math.max(0, Math.min(1, ((x - x1) * ex + (z - z1) * ez) / l2));
    if (Math.hypot(x - (x1 + ex * t), z - (z1 + ez * t)) <= w / 2 + m) return true;
  }
  return false;
})`;

/** Attend que le héros 0 n'ait plus d'ordre en cours (ou que sec secondes de jeu passent), en relevant sa position à chaque pas. */
async function follow(page, sec, trail) {
  const t0 = await page.evaluate('__sea.T');
  for (let i = 0; i < 400; i++) {
    const s = await page.evaluate('(() => { const h = __sea.HEROES[0]; return { x: h.pos.x, z: h.pos.y, idle: !h.target && !(h.queue && h.queue.length), T: __sea.T }; })()');
    if (trail) trail.push([s.x, s.z]);
    if (s.idle || s.T > t0 + sec) return s;
    await page.waitForTimeout(250);
  }
  return page.evaluate('({ x: __sea.HEROES[0].pos.x, z: __sea.HEROES[0].pos.y })');
}

test('menu : la Grande grotte se choisit et se lance, le générateur propose la forme de la carte', { timeout: 600000 }, async () => {
  const { browser, page, errors } = await launch({ width: 1366, height: 768 });
  try {
    await page.click('.scr.on .mb:has-text("Cartes et éditeur")');
    await page.click('.scr.on .lc:has-text("Grande grotte")');
    await page.waitForFunction('__sea.level && __sea.level.name === "Grande grotte"', null, { timeout: 60000 });
    assert.match(await page.evaluate("document.querySelector('.scr.on .lvinfo').innerText"), /valide/i);
    assert.equal(await page.evaluate('__sea.level.terrain.cave.rooms.length >= 6'), true);
    // le générateur : forme de la carte
    await page.click('.scr.on .lc:has-text("Carte générée")'); await page.waitForTimeout(1500);
    assert.match(await page.evaluate("document.querySelector('.scr.on .genbox').innerText"), /Forme de la carte/);
    await page.click('.scr.on .genbox button:has-text("Grotte à salles")'); await page.waitForTimeout(2500);
    assert.equal(await page.evaluate('!!(__sea.level.terrain.cave && __sea.level.terrain.cave.rooms.length >= 3)'), true);
    assert.match(await page.evaluate("document.querySelector('.scr.on .genbox').innerText"), /Salles/);
    assert.match(await page.evaluate("document.querySelector('.scr.on .lvinfo').innerText"), /valide/i);
    await page.click('.scr.on .genbox button:has-text("Carré")'); await page.waitForTimeout(2500);
    assert.equal(await page.evaluate('__sea.level.terrain.cave.rooms.length'), 0);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test('grotte : les héros restent dans la grotte, vont de salle en salle par les passages, et les gardes ne voient pas à travers la roche', { timeout: 900000 }, async () => {
  const { browser, page, errors } = await launch({ width: 1366, height: 768 });
  try {
    await page.click('.scr.on .mb:has-text("Cartes et éditeur")');
    await page.click('.scr.on .lc:has-text("Grande grotte")');
    await page.waitForFunction('__sea.level && __sea.level.name === "Grande grotte"', null, { timeout: 60000 });
    await page.click('.scr.on .mb.big:has-text("Lancer la mission")');
    await page.waitForFunction('__sea.state === "play"', null, { timeout: 120000 });
    await page.evaluate('__sea.setSpeed(3)');
    const inside = (x, z, m) => page.evaluate(`${INSIDE}(${x}, ${z}, ${m})`);

    // 1. le départ est dans la grotte
    const st = await page.evaluate('({ x: __sea.HEROES[0].pos.x, z: __sea.HEROES[0].pos.y })');
    assert.equal(await inside(st.x, st.z, 0.5), true, 'départ dans la grotte : ' + JSON.stringify(st));

    // 2. un ordre vers la roche s'arrête au bord, sans entrer dedans
    await page.evaluate('(() => { __sea.orderMove(0, 100, 105, true); })()');
    let trail = [];
    let p = await follow(page, 25, trail);
    for (const [x, z] of trail) assert.equal(await inside(x, z, 1.2), true, 'le héros est sorti de la grotte en (' + x.toFixed(1) + ', ' + z.toFixed(1) + ')');

    // 3. trajet de la première à la dernière salle par les passages : toute la trace reste dans la grotte
    const rooms = await page.evaluate('__sea.level.terrain.cave.rooms');
    const first = rooms[0], far = rooms[4];
    await page.evaluate(`(() => { const h = __sea.HEROES[0]; h.pos.set(${first[0]}, ${first[1]}); h.target = null; })()`);
    await page.evaluate(`__sea.orderMove(0, ${far[0]}, ${far[1]}, true)`);
    trail = [];
    p = await follow(page, 120, trail);
    assert.ok(Math.hypot(p.x - far[0], p.z - far[1]) < 4, 'le héros est arrivé dans la salle : ' + JSON.stringify(p));
    for (const [x, z] of trail) assert.equal(await inside(x, z, 1.2), true, 'trace hors de la grotte en (' + x.toFixed(1) + ', ' + z.toFixed(1) + ')');
    assert.ok(trail.length > 4, 'le trajet a duré');

    // 4. relief : le sol des salles reste bas, la roche monte en falaise
    const hts = await page.evaluate(`({ room: __sea.H(${far[0]}, ${far[1]}), rock: __sea.H(100, -105) })`);
    assert.ok(hts.rock - hts.room > 20, 'la roche est haute : ' + JSON.stringify(hts));

    // 5. un garde ne voit pas un héros caché derrière la roche, même tout près en ligne droite
    const res = await page.evaluate(`(() => {
      const h = __sea.HEROES[0], e = __sea.ENEMIES.find((g) => g.lv >= 2 && !g.test) || __sea.ENEMIES[0];
      const C = __sea.level.terrain.cave, d = 1;
      // cherche un point de roche, un héros collé à lui de l'autre côté, et vérifie la vue : la roche coupe
      let best = null;
      for (let a = 0; a < 360 && !best; a += 5) for (let r = 6; r < 40 && !best; r += 2) {
        const x = e.x + Math.cos(a * Math.PI / 180) * r, z = e.z + Math.sin(a * Math.PI / 180) * r;
        if (!(${INSIDE})(x, z, 0.5) && (${INSIDE})(e.x, e.z, 0.5)) best = [x, z, r];
      }
      if (!best) return { skip: true };
      h.pos.set(best[0], best[1]); h.g.position.set(best[0], h.g.position.y, best[1]);
      return { skip: false, sees: __sea.seesHero(e, h), r: best[2], lv: e.lv };
    })()`);
    assert.equal(res.skip, false, 'un garde a de la roche à portée');
    assert.equal(res.sees, false, 'un garde de niveau ' + res.lv + ' ne voit pas dans la roche : ' + JSON.stringify(res));
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test('éditeur : passer en grotte, poser une salle et un passage, déplacer, annuler, repasser en carré', { timeout: 900000 }, async () => {
  const { browser, page, errors } = await launch({ width: 1366, height: 768 });
  const ev = (code) => page.evaluate(code);
  const wait = (ms = 700) => page.waitForTimeout(ms);
  const ED = '__sea.editor.state';
  /** Centre la caméra sur le point, puis clique dessus. */
  const clickAt = async (x, z) => { await ev(`(() => { __sea.camS.tx = ${x}; __sea.camS.tz = ${z}; })()`); await wait(350); const [sx, sy] = await ev(`__sea.screenAt(${x}, ${z})`); await page.mouse.click(sx, sy); await wait(); };
  const tool = async (name) => { await page.click(`#ed-left .tl:has-text("${name}")`); await wait(150); };
  const cave = () => ev(`(() => { const C = ${ED}.L.terrain.cave; return { rooms: C.rooms.map((r) => r.slice()), passages: C.passages.map((p) => p.slice()) }; })()`);
  try {
    await page.click('.scr.on .mb:has-text("Cartes et éditeur")');
    await page.click('.scr.on button:has-text("Nouvelle carte vierge")'); await wait(2500);
    assert.equal(await ev('__sea.state'), 'edit');
    assert.equal((await cave()).rooms.length, 0);

    // bascule en grotte depuis le panneau Niveau : 3 salles reliées, départ et objectif dedans
    await page.click('#ed-right .seg3 button:has-text("Grotte à salles")'); await wait(1500);
    let c = await cave();
    assert.equal(c.rooms.length, 3); assert.equal(c.passages.length, 2);
    assert.equal(await ev(`${INSIDE.replace('__sea.level', `${ED}.L`)}(${ED}.L.start.x, ${ED}.L.start.z, 0.5)`), true, 'départ dans la grotte');
    assert.equal(await ev(`${INSIDE.replace('__sea.level', `${ED}.L`)}(${ED}.L.objective.x, ${ED}.L.objective.z, 0.5)`), true, 'objectif dans la grotte');
    const v0 = await ev("document.querySelector('#ed-right .vsum').textContent");
    assert.doesNotMatch(v0, /erreur\(s\)/, v0);

    // pose d'une salle (outil Relief, mode Salle) puis d'un passage entre la nouvelle salle et la dernière
    await tool('Relief'); await page.click('#ed-right button:text-is("Salle")');
    const last = c.rooms[2], nx = Math.round(last[0]), nz = Math.round(last[1] + 60);
    await clickAt(nx, nz);
    c = await cave(); assert.equal(c.rooms.length, 4);
    assert.equal(await ev(`${ED}.sel && ${ED}.sel.kind`), 'room');
    assert.match(await ev("document.querySelector('#ed-right .props').innerText"), /Rayon le long/);

    await page.click('#ed-right button:text-is("Passage")');
    await clickAt(last[0], last[1]); await wait(300);
    assert.equal((await cave()).passages.length, 2, 'un seul clic ne crée rien');
    await clickAt(nx, nz);
    c = await cave(); assert.equal(c.passages.length, 3);
    assert.equal(await ev(`${ED}.sel && ${ED}.sel.kind`), 'passage');
    assert.match(await ev("document.querySelector('#ed-right .props').innerText"), /Largeur/);

    // déplacer une salle entraîne ses passages
    await tool('Sélection');
    const before = await cave(), ri = 3, ox = before.rooms[ri][0], oz = before.rooms[ri][1];
    await clickAt(ox, oz);
    assert.equal(await ev(`${ED}.sel && ${ED}.sel.kind + ':' + ${ED}.sel.i`), 'room:' + ri);
    await page.locator('#ed-right .props .rw:has(label:text-is("x")) input').evaluate((i, v) => { i.value = String(v); i.dispatchEvent(new Event('change', { bubbles: true })); }, ox - 8); await wait(500);
    const after = await cave();
    assert.ok(Math.abs(after.rooms[ri][0] - (ox - 8)) < 0.6, 'la salle a bougé : ' + after.rooms[ri][0]);
    const att = after.passages.find((p) => Math.abs(p[2] - after.rooms[ri][0]) < 0.05 && Math.abs(p[3] - after.rooms[ri][1]) < 0.05 || Math.abs(p[0] - after.rooms[ri][0]) < 0.05 && Math.abs(p[1] - after.rooms[ri][1]) < 0.05);
    assert.ok(att, 'le passage suit la salle');

    // annuler deux fois, rétablir
    const hi = await ev(`${ED}.hi`);
    await page.keyboard.press('Control+z'); await wait(300);
    assert.equal(await ev(`${ED}.hi`), hi - 1);
    await page.keyboard.press('Control+y'); await wait(300);
    assert.equal(await ev(`${ED}.hi`), hi);

    // suppression d'une salle : ses passages partent avec elle
    await clickAt(after.rooms[ri][0], after.rooms[ri][1]);
    assert.equal(await ev(`${ED}.sel && ${ED}.sel.kind + ':' + ${ED}.sel.i`), 'room:' + ri);
    await page.keyboard.press('Delete'); await wait(500);
    c = await cave();
    assert.equal(c.rooms.length, 3); assert.equal(c.passages.length, 2);

    // retour en carré
    await page.click('#ed-right .seg3 button:has-text("Carré")'); await wait(1200);
    assert.equal((await cave()).rooms.length, 0);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
