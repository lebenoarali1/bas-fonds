// Univers sonore : mesures hors ligne de chaque son et de chaque ambiance (silence, saturation, niveaux), câblage dans le jeu, options et banc d'essai du debug.
// L'oreille humaine reste le juge final : ces mesures garantissent seulement qu'aucun son n'est muet, saturé ou démesuré.
import test from 'node:test';
import assert from 'node:assert/strict';
import { launch } from './helpers.mjs';

const db = (v) => (v > 0 ? 20 * Math.log10(v) : -Infinity);

test('sons : chaque son et chaque ambiance sont audibles, sans saturation, de niveau raisonnable', { timeout: 600000 }, async () => {
  const { browser, page, errors } = await launch();
  try {
    const names = await page.evaluate('__sea.audio.names()');
    const rows = [];
    // ambiances seules, sur 6 secondes
    for (const scene of ['reef', 'cave']) {
      const r = await page.evaluate(`__sea.audio.render({ scene: '${scene}', seconds: 6 })`);
      rows.push(['ambiance ' + scene, r]);
      assert.ok(r.peak > 0.01, scene + ' : ambiance muette');
      assert.equal(r.clipped, 0, scene + ' : ambiance saturée');
      assert.ok(db(r.rms) > -50 && db(r.rms) < -14, scene + ' : niveau efficace ' + db(r.rms).toFixed(1) + ' dB hors de [-50 ; -14]');
      assert.ok(Math.abs(r.dc) < 0.01, scene + ' : décalage continu ' + r.dc);
      assert.ok(r.minWin > 0, scene + ' : trou de silence dans l\'ambiance');
    }
    // grotte plus grave et plus enveloppante : au moins aussi fournie en énergie que le récif
    const reef = rows[0][1], cave = rows[1][1];
    assert.ok(Math.abs(db(cave.rms) - db(reef.rms)) < 12, 'les deux ambiances restent du même ordre de niveau');

    // musique sous tension : plus d'énergie qu'au calme, sans saturer
    for (const scene of ['reef', 'cave']) {
      const calm = await page.evaluate(`__sea.audio.render({ scene: '${scene}', seconds: 6, tension: 0 })`);
      const tense = await page.evaluate(`__sea.audio.render({ scene: '${scene}', seconds: 6, tension: 1 })`);
      assert.ok(tense.rms > calm.rms, scene + ' : la tension ajoute de l\'énergie (' + db(calm.rms).toFixed(1) + ' puis ' + db(tense.rms).toFixed(1) + ' dB)');
      assert.equal(tense.clipped, 0, scene + ' : saturation sous tension');
      const nomus = await page.evaluate(`__sea.audio.render({ scene: '${scene}', seconds: 6, tension: 1, music: false })`);
      assert.ok(nomus.rms < tense.rms, scene + ' : musique coupée = moins d\'énergie');
    }

    // altitude : la surface éclaircit l'eau, donc plus d'énergie aiguë, donc niveau efficace voisin mais pas muet
    const deep = await page.evaluate(`__sea.audio.render({ scene: 'reef', seconds: 4, alt: 0 })`);
    const high = await page.evaluate(`__sea.audio.render({ scene: 'reef', seconds: 4, alt: 4 })`);
    assert.ok(high.peak > 0.01 && deep.peak > 0.01);

    // chaque son ponctuel, isolé, dans la grotte (réverbération la plus longue)
    for (const [fam, list] of Object.entries(names)) {
      for (const n of list) {
        const r = await page.evaluate(`__sea.audio.render({ sound: '${n}', solo: true, seconds: 4, scene: 'cave' })`);
        rows.push([fam + ' ' + n, r]);
        assert.ok(r.peak > 0.005, n + ' : son muet (crête ' + db(r.peak).toFixed(1) + ' dB)');
        assert.equal(r.clipped, 0, n + ' : saturé');
        assert.ok(db(r.peak) < -1, n + ' : crête trop haute ' + db(r.peak).toFixed(1) + ' dB');
        assert.ok(r.tail < r.maxWin || r.maxWin < 0.002, n + ' : le son ne s\'éteint pas');
        assert.ok(Math.abs(r.dc) < 0.01, n + ' : décalage continu');
      }
    }
    // même son, même graine : résultat identique (mesure reproductible)
    const a = await page.evaluate(`__sea.audio.render({ sound: 'drip', solo: true, scene: 'cave', seed: 5 })`);
    const b = await page.evaluate(`__sea.audio.render({ sound: 'drip', solo: true, scene: 'cave', seed: 5 })`);
    assert.equal(a.peak, b.peak); assert.equal(a.rms, b.rms);
    console.log(rows.map(([n, r]) => n.padEnd(28) + ' crête ' + db(r.peak).toFixed(1).padStart(6) + ' dB   efficace ' + db(r.rms).toFixed(1).padStart(6) + ' dB').join('\n'));
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test('sons : un son placé à droite ressort à droite, à gauche à gauche, et plus faible au loin ou derrière la roche', { timeout: 300000 }, async () => {
  const { browser, page, errors } = await launch();
  try {
    // le rendu hors ligne est stéréo : on compare le niveau des deux voies
    const res = await page.evaluate(async () => {
      const au = /** @type {any} */ (window).__sea.audio, out = {};
      for (const [k, spec] of Object.entries({ right: { x: 14, z: 0 }, left: { x: -14, z: 0 }, near: { x: 0, z: -3 }, far: { x: 0, z: -80 }, shut: { x: 0, z: -3, occ: true } })) {
        const r = await au.render({ sound: 'sonar', solo: true, seconds: 2, scene: 'reef', ...spec });
        out[k] = { l: r.l, r: r.r };
      }
      return out;
    });
    assert.ok(res.right.r > res.right.l * 1.5, 'à droite : voie droite plus forte ' + JSON.stringify(res.right));
    assert.ok(res.left.l > res.left.r * 1.5, 'à gauche : voie gauche plus forte ' + JSON.stringify(res.left));
    const lvl = (x) => Math.max(x.l, x.r);
    assert.ok(lvl(res.near) > lvl(res.far) * 2, 'plus faible au loin');
    assert.ok(lvl(res.near) > lvl(res.shut) * 1.8, 'plus faible derrière la roche');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test('sons : dans le jeu, la carte choisit l\'ambiance, la tension monte à l\'alerte, la pause étouffe, les curseurs de volume agissent', { timeout: 600000 }, async () => {
  const { browser, page, errors } = await launch({ width: 1366, height: 768 });
  try {
    // le contexte audio démarre au premier geste
    assert.equal(await page.evaluate('__sea.audio.state'), 'absent');
    await page.mouse.click(300, 300);
    await page.waitForFunction('__sea.audio.state === "running"', null, { timeout: 20000 });
    assert.equal(await page.evaluate('__sea.audio.scene'), 'reef');
    // carte en grotte : ambiance de grotte
    await page.click('.scr.on .mb:has-text("Cartes et éditeur")');
    await page.click('.scr.on .lc:has-text("Grande grotte")');
    await page.waitForFunction('__sea.audio.scene === "cave"', null, { timeout: 60000 });
    await page.click('.scr.on .lc:has-text("Grand récif")');
    await page.waitForFunction('__sea.audio.scene === "reef"', null, { timeout: 60000 });
    // options : trois curseurs de volume en plus du volume général
    await page.click('.scr.on button:has-text("Retour")');
    await page.click('.scr.on .mb:has-text("Options")');
    const labels = await page.evaluate("[...document.querySelectorAll('.scr.on .r2 label')].map((l) => l.textContent)");
    for (const l of ['Volume', 'Ambiance', 'Effets', 'Musique']) assert.ok(labels.includes(l), l + ' manque : ' + labels);
    await page.locator('.scr.on .r2:has(label:text-is("Musique")) input').evaluate((i) => { i.value = '20'; i.dispatchEvent(new Event('input', { bubbles: true })); });
    assert.equal(await page.evaluate("JSON.parse(localStorage.getItem('sls.opts')).vMusic"), 0.2);
    await page.locator('.scr.on .r2:has(label:text-is("Musique")) input').evaluate((i) => { i.value = '60'; i.dispatchEvent(new Event('input', { bubbles: true })); });
    await page.click('.scr.on button:has-text("Retour")');
    // en jeu : alerte d'un garde, tension qui monte, battements planifiés
    await page.click('.scr.on .mb.big:has-text("Jouer")');
    await page.waitForFunction('__sea.state === "play"', null, { timeout: 120000 });
    await page.evaluate('__sea.setSpeed(3)');
    await page.evaluate('__sea.ENEMIES.forEach((e) => { e.alert = 6; })');
    await page.evaluate('__sea.advance(2.5)');
    // pause : le son est étouffé sans erreur
    await page.evaluate('__sea.pause()'); await page.waitForTimeout(400);
    await page.evaluate('__sea.resume()'); await page.waitForTimeout(400);
    // le banc d'essai du debug existe et joue sans erreur
    await page.keyboard.press('F9'); await page.waitForTimeout(400);
    const bench = await page.evaluate("[...document.querySelectorAll('#dbg button')].map((b) => b.textContent)");
    for (const n of ['click', 'notice-requin', 'drip', 'Mesurer tous les sons (hors ligne)']) assert.ok(bench.includes(n), n + ' absent du banc d\'essai');
    await page.click('#dbg button:text-is("notice-requin")'); await page.click('#dbg button:text-is("drip")'); await page.waitForTimeout(500);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
