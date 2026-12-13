// Dialogues et événements (SCN01, NIV18) : trois répliques d'une scène s'affichent dans l'ordre sans mettre le jeu en pause, un événement émis deux fois ne joue la scène qu'une fois, une vieille carte à messages simples joue comme avant, et l'éditeur a ses panneaux Événements et Scènes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { launch, settle } from './helpers.mjs';

test('dialogues : scène en trois répliques, événement unique, ancien message, panneaux de l\'éditeur', { timeout: 900000 }, async (t) => {
  const { browser, page, errors } = await launch({ width: 1366, height: 768 });
  const ev = (code) => page.evaluate(code);
  const step = (name, fn) => t.test(name, fn);
  const wait = (ms = 500) => page.waitForTimeout(ms);
  const DLG = "document.querySelector('#dlg')";
  /**
   * Charge la carte courante vidée de ses gardes, avec les champs donnés (scenes, events) et des déclencheurs placés autour du départ (dx, dz relatifs), puis lance la mission.
   * @param {{scenes?:any[], events?:any[], triggers?:any[]}} x
   */
  const start = async (x) => {
    await ev(`(() => { const x = ${JSON.stringify(x)}, L = JSON.parse(JSON.stringify(__sea.level)), s = L.start;
      L.enemies = []; L.sonars = []; L.npcs = []; L.objects = [];
      L.triggers = (x.triggers || []).map((q) => ({ t: q.t, x: s.x + (q.dx || 0), z: s.z + (q.dz || 0), r: q.r || 12, text: q.text || '', ...(q.ev ? { ev: q.ev } : {}) }));
      if (x.scenes) L.scenes = x.scenes; else delete L.scenes;
      if (x.events) L.events = x.events; else delete L.events;
      __sea.loadLevel(L); __sea.game.fromEditor = true; __sea.setQ(2); })()`);
    await ev('__sea.startMission()'); await page.waitForFunction('__sea.state === "play"');
    if (!(x.triggers || []).some((q) => q.ev)) { await ev('__sea.trigState.fill(false)'); await settle(page, 0.3); }
  };
  /** Relève, toutes les 250 ms, les répliques distinctes affichées dans la boîte, jusqu'à n répliques ou 40 s. */
  const watch = async (re, n) => {
    const seen = [];
    for (let i = 0; i < 160 && seen.length < n; i++) {
      const txt = await ev(`${DLG}.classList.contains('on') ? ${DLG}.innerText : ''`);
      const m = re.exec(txt); if (m && seen[seen.length - 1] !== m[1]) seen.push(m[1]);
      await wait(250);
    }
    return seen;
  };
  try {
    await step('trois répliques d\'une scène passent l\'une après l\'autre, le jeu ne s\'arrête pas (option Pause pendant les dialogues coupée, ou scène live)', async () => {
      await ev('__sea.opts.pauseDialog = false');
      await start({
        triggers: [{ t: 'msg', ev: 'go' }],
        scenes: [{ id: 'S1', lines: [{ who: 'murene', text: 'Premier mot' }, { who: 'crabe', text: 'Deuxième mot' }, { who: 'seiche', text: 'Troisième mot' }] }],
        events: [{ ev: 'go', do: 'scene', id: 'S1' }],
      });
      const t0 = await ev('__sea.T');
      const seen = await watch(/(Premier|Deuxième|Troisième) mot/, 3);
      assert.deepEqual(seen, ['Premier', 'Deuxième', 'Troisième'], 'les répliques arrivent dans l\'ordre');
      assert.ok(await ev('__sea.T') > t0 + 3, 'le temps de jeu a avancé pendant les dialogues');
      assert.equal(await ev('__sea.state'), 'play');
    });
    await step('le locuteur est affiché avec son nom et son initiale', async () => {
      await ev('__sea.dialog.clear()'); await ev("__sea.dialog.push([{ who: 'calamar', text: 'Bonjour' }])"); await wait(500);
      assert.match(await ev(`${DLG}.innerText`), /Calamar/);
      assert.equal(await ev(`${DLG}.querySelector('i').textContent`), 'C');
      await ev('__sea.dialog.clear()'); await wait(400);
      assert.equal(await ev(`${DLG}.classList.contains('on')`), false);
    });
    await step('un événement émis deux fois ne joue sa scène qu\'une fois', async () => {
      await start({
        scenes: [{ id: 'S1', lines: [{ who: 'garde', text: 'Une seule fois' }] }],
        events: [{ ev: 'go', do: 'scene', id: 'S1' }],
      });
      assert.equal(await ev('__sea.emitEvent("go")'), true);
      assert.equal(await ev('__sea.emitEvent("go")'), false, 'le second appel est ignoré');
      assert.equal(await ev('__sea.dialog.pending + (__sea.dialog.current ? 1 : 0)'), 1, 'une seule réplique en file');
      assert.equal(await ev('__sea.emitEvent("inconnu")'), true, 'un événement sans liaison part sans rien jouer');
      assert.equal(await ev('__sea.emitEvent("bad name")'), false, 'nom invalide');
    });
    await step('une carte à simples messages joue comme avant : texte dans la boîte et dans le journal', async () => {
      await start({ triggers: [{ t: 'msg', text: 'Ancien message de zone' }] });
      await wait(1500);
      assert.match(await ev(`${DLG}.innerText`), /Ancien message de zone/);
      assert.match(await ev("document.querySelector('#log').innerText"), /Ancien message de zone/);
      assert.equal(await ev(`${DLG}.querySelector('i')`), null, 'pas de pastille : message sans locuteur');
    });
  } finally { await browser.close(); }
  assert.deepEqual(errors, [], 'aucune erreur de console');
});

test('éditeur : panneaux Événements et Scènes, compteur de caractères, annuler et rétablir', { timeout: 600000 }, async (t) => {
  const { browser, page, errors } = await launch({ width: 1366, height: 768 });
  const ev = (code) => page.evaluate(code);
  const step = (name, fn) => t.test(name, fn);
  const wait = (ms = 500) => page.waitForTimeout(ms);
  try {
    await step('les panneaux existent et fonctionnent', async () => {
      await page.click('.scr.on .mb:has-text("Cartes et éditeur")'); await wait(800);
      await page.click('.scr.on button[data-tab="maps"]'); await wait(1200);
      await page.click('.scr.on button:has-text("Nouvelle carte vierge")'); await wait(2500);
      const ED = '__sea.editor.state';
      assert.equal(await ev("!!document.querySelector('#ed-right section[data-panel=scenes]')"), true);
      assert.equal(await ev("!!document.querySelector('#ed-right section[data-panel=events]')"), true);
      await page.click('#ed-right section[data-panel=scenes] button:has-text("Ajouter une scène")'); await wait(400);
      assert.equal(await ev(`${ED}.L.scenes.length`), 1);
      await page.click('#ed-right section[data-panel=scenes] button:has-text("Ajouter une réplique")'); await wait(400);
      const input = '#ed-right section[data-panel=scenes] .sline input.txt';
      await page.fill(input, 'x'.repeat(150)); await page.dispatchEvent(input, 'input'); await wait(200);
      const txt = await ev(`document.querySelector('${input}').value.length`);
      assert.ok(txt <= 100, 'le champ ne dépasse pas 100 caractères : ' + txt);
      await page.dispatchEvent(input, 'change'); await wait(400);
      const room = await ev(`${ED}.L.scenes[0].lines[0].text.length`);
      assert.equal(room, 100 - 'Seiche'.length - 2, 'le nom du locuteur et sa séparation comptent dans les 100 caractères');
      assert.equal(await ev("document.querySelector('#ed-right section[data-panel=scenes] .cnt').innerText"), '100/100');
      await page.click('#ed-right section[data-panel=events] button:has-text("Ajouter une liaison")'); await wait(400);
      assert.equal(await ev(`${ED}.L.events.length`), 1);
      assert.equal(await ev(`${ED}.L.events[0].id`), 'S1', 'la liaison cible la première scène');
      assert.match(await ev("document.querySelector('#ed-hist').innerText"), /Événement : ajouter/);
      await page.keyboard.press('Control+z'); await wait(400);
      assert.equal(await ev(`(${ED}.L.events || []).length`), 0, 'annuler retire la liaison');
      await page.keyboard.press('Control+y'); await wait(400);
      assert.equal(await ev(`${ED}.L.events.length`), 1, 'rétablir la remet');
      // étapes (OBJ09) : ajout, texte, événement de fin, annuler, rétablir
      await page.click('#ed-right section[data-panel=steps] button:has-text("Ajouter une étape")'); await wait(400);
      assert.equal(await ev(`${ED}.L.steps.length`), 1);
      const st = '#ed-right section[data-panel=steps] input.txt';
      await page.fill(st, 'Ouvrir la porte'); await page.dispatchEvent(st, 'change'); await wait(300);
      assert.equal(await ev(`${ED}.L.steps[0].text`), 'Ouvrir la porte');
      assert.match(await ev("document.querySelector('#ed-hist').innerText"), /Étape : texte/);
      await ev('document.activeElement.blur()');
      for (let n = 0; n < 4 && (await ev(`(${ED}.L.steps || []).length`)) > 0; n++) { await page.keyboard.press('Control+z'); await wait(300); }
      assert.equal(await ev(`(${ED}.L.steps || []).length`), 0, 'annuler retire l\'étape');
      await page.keyboard.press('Control+y'); await wait(300);
      assert.ok((await ev(`(${ED}.L.steps || []).length`)) >= 1, 'rétablir la remet');
      await page.click('#ed-right section[data-panel=scenes] input[type=checkbox]'); await wait(300);
      assert.equal(await ev(`${ED}.L.scenes[0].live`), true, 'scène en direct réglable');
    });
  } finally { await browser.close(); }
  assert.deepEqual(errors, [], 'aucune erreur de console');
});
