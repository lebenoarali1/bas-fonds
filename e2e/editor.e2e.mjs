// Écran Cartes et éditeur, carte générée et éditeur de niveaux : parcours à la souris et au clavier.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch } from './helpers.mjs';

test('sélection, carte générée et éditeur', { timeout: 900000 }, async (t) => {
  const { browser, page, errors } = await launch({ width: 1366, height: 768 });
  const ev = (code) => page.evaluate(code);
  const step = (name, fn) => t.test(name, fn);
  const wait = (ms = 700) => page.waitForTimeout(ms);
  const ED = '__sea.editor.state';
  const counts = () => ev(`(() => { const e = ${ED}, L = e.L; return { o: L.objects.length, en: L.enemies.length, bumps: L.terrain.bumps.length, trig: L.triggers.length, vents: L.vents.length, sonars: L.sonars.length, hi: e.hi, sel: e.sel && e.sel.kind, tool: e.tool }; })()`);
  const clickAt = async (x, z, opts) => { const [sx, sy] = await ev(`__sea.screenAt(${x}, ${z})`); await page.mouse.click(sx, sy, opts); await wait(); };
  const tool = async (name) => { await page.click(`#ed-left .tl:has-text("${name}")`); await wait(150); };
  const dir = mkdtempSync(join(tmpdir(), 'sls-'));
  try {
    await step('même graine, même carte', async () => {
      await page.click('.scr.on .mb:has-text("Cartes et éditeur")');
      await page.click('.scr.on button[data-tab="gen"]'); await wait(1500);
      const sig = () => ev('JSON.stringify([__sea.level.objects.length, __sea.level.start, __sea.level.objective, __sea.level.enemies.length])');
      const seed = async (v) => { await page.fill('.scr.on .genbox input.num', String(v)); await page.press('.scr.on .genbox input.num', 'Enter'); await wait(1500); };
      await seed(777); const a = await sig();
      await seed(5); const mid = await sig();
      await seed(777); const b = await sig();
      assert.equal(a, b); assert.notEqual(a, mid);
      assert.match(await ev("document.querySelector('.scr.on .lvinfo').innerText"), /valide/i);
    });

    await step('création d\'un niveau vide dans l\'éditeur', async () => {
      await page.click('.scr.on button[data-tab="maps"]'); await wait(1500);
      await page.click('.scr.on button:has-text("Nouvelle carte vierge")'); await wait(2500);
      assert.equal(await ev('__sea.state'), 'edit');
      const c = await counts(); assert.equal(c.o, 0); assert.equal(c.en, 0);
    });

    await step('éditeur : le clic molette tourne la vue, Maj + molette la déplace et les flèches déplacent en continu', async () => {
      const v0 = await ev('({ yaw: __sea.camS.yawT, x: __sea.camS.tx, z: __sea.camS.tz })');
      await page.mouse.move(600, 400); await page.mouse.down({ button: 'middle' }); await page.mouse.move(680, 380, { steps: 5 }); await page.mouse.up({ button: 'middle' }); await wait(400);
      const v1 = await ev('({ yaw: __sea.camS.yawT, x: __sea.camS.tx, z: __sea.camS.tz })');
      assert.ok(Math.abs(v1.yaw - v0.yaw) > 0.2, 'la molette centrale fait tourner la vue');
      assert.ok(Math.hypot(v1.x - v0.x, v1.z - v0.z) < 0.1, 'la rotation ne déplace pas le centre');
      const p0 = await ev('({ x: __sea.camS.tx, z: __sea.camS.tz })');
      await page.keyboard.down('Shift'); await page.mouse.wheel(0, 180); await page.keyboard.up('Shift'); await wait(250);
      const p1 = await ev('({ x: __sea.camS.tx, z: __sea.camS.tz })');
      assert.ok(Math.hypot(p1.x - p0.x, p1.z - p0.z) > 1, 'Maj + molette panoramique la vue');
      const p2 = p1;
      await page.keyboard.down('ArrowUp'); await wait(350); await page.keyboard.up('ArrowUp'); await wait(200);
      const p3 = await ev('({ x: __sea.camS.tx, z: __sea.camS.tz })');
      assert.ok(Math.hypot(p3.x - p2.x, p3.z - p2.z) > 0.5, 'flèche maintenue : déplacement continu');
      await ev(`(() => { __sea.camS.tx = ${v0.x}; __sea.camS.tz = ${v0.z}; __sea.camS.yawT = ${v0.yaw}; })()`); await wait(300); // restaurer la vue pour les étapes suivantes
    });

    await step('PNJ : posé, sa trajectoire apparaît à la sélection et se modifie', async () => {
      const { x: sx, z: sz } = await ev(`${ED}.L.start`);
      await tool('Ennemis'); await page.click('#ed-right .seg3 button:has-text("Tortue")'); await clickAt(sx + 10, sz - 6);
      assert.equal(await ev(`${ED}.L.npcs.length`), 1); assert.equal(await ev(`${ED}.sel.kind`), 'npc');
      assert.equal(await ev(`${ED}.L.npcs[0].k`), 'tortue'); assert.equal(await ev(`${ED}.L.npcs[0].pts.length`), 4);
      assert.equal((await counts()).en, 0, 'un PNJ n\'est pas un ennemi');
      // boucle serrée, bien visible à l'écran
      await ev(`(() => { ${ED}.L.npcs[0].pts = [[${sx + 4}, ${sz - 12}], [${sx + 16}, ${sz - 12}], [${sx + 16}, ${sz}], [${sx + 4}, ${sz}]]; __sea.editor.commit('Boucle du PNJ'); })()`); await wait(600);
      // un point de plus avec l'outil Patrouille
      await tool('Patrouille'); await clickAt(sx + 10, sz + 6);
      assert.equal(await ev(`${ED}.L.npcs[0].pts.length`), 5);
      // désélection, puis un clic sur le PNJ le sélectionne : sa trajectoire s'affiche et ses points se déplacent
      await tool('Sélection'); await clickAt(sx - 2, sz + 10); assert.equal(await ev(`${ED}.sel`), null);
      await clickAt(sx + 4, sz - 12);
      assert.equal(await ev(`${ED}.sel && ${ED}.sel.kind`), 'npc');
      await clickAt(sx + 16, sz - 12); assert.equal(await ev(`${ED}.sel.wp`), 1, 'le deuxième point est choisi');
      const [x1, y1] = await ev(`__sea.screenAt(${sx + 16}, ${sz - 12})`), [x2, y2] = await ev(`__sea.screenAt(${sx + 10}, ${sz - 8})`);
      await page.mouse.move(x1, y1); await page.mouse.down(); await page.mouse.move(x2, y2, { steps: 6 }); await page.mouse.up(); await wait(700);
      const q1 = await ev(`${ED}.L.npcs[0].pts[1]`); assert.ok(Math.hypot(q1[0] - (sx + 16), q1[1] - (sz - 12)) > 3, 'le point a bougé : ' + JSON.stringify(q1));
      assert.equal(await ev(`${ED}.L.npcs[0].pts.length`), 5, 'sans perdre de point');
      // retirer ce point, annuler, puis supprimer le PNJ
      await page.click('#ed-right button:text-is("Retirer ce point")'); await wait(500);
      assert.equal(await ev(`${ED}.L.npcs[0].pts.length`), 4);
      await page.keyboard.press('Control+z'); await wait(500);
      assert.equal(await ev(`${ED}.L.npcs[0].pts.length`), 5, 'annuler rend le point');
      await page.keyboard.press('Delete'); await wait(500);
      assert.equal(await ev(`${ED}.L.npcs.length`), 0, 'PNJ supprimé');
    });

    await step('corail dangereux : posé avec une zone, réglable, validé', async () => {
      const { x: sx, z: sz } = await ev(`${ED}.L.start`);
      const errs = async () => +((await ev("document.querySelector('#ed-right .vsum').textContent")).match(/(\d+) erreur/) || [0, 0])[1];
      const base = await errs();
      await tool('Objets'); await page.click('#ed-right .seg3 button:text-is("Corail dangereux")'); await clickAt(sx + 10, sz - 6);
      const hz = () => ev(`${ED}.L.objects.filter((o) => o.hz > 0).map((o) => ({ t: o.t, hz: o.hz }))`);
      assert.deepEqual(await hz(), [{ t: 'bommie', hz: 6 }]);
      assert.equal(await ev(`${ED}.sel.kind`), 'object'); assert.equal(await errs(), base, 'une zone de 6 m à distance du départ ne gêne pas');
      const field = page.locator('#ed-right .rw:has-text("Zone dangereuse") input');
      await field.evaluate((i) => { i.value = '11'; i.dispatchEvent(new Event('change', { bubbles: true })); }); await wait(700);
      assert.deepEqual(await hz(), [{ t: 'bommie', hz: 11 }]);
      await field.evaluate((i) => { i.value = '99'; i.dispatchEvent(new Event('change', { bubbles: true })); }); await wait(700);
      assert.equal((await hz())[0].hz, 16, 'borné à 16 m');
      assert.ok(await errs() > base, 'une zone qui recouvre le départ est une erreur de validation');
      // un corail ordinaire n'a pas de zone
      await field.evaluate((i) => { i.value = '0'; i.dispatchEvent(new Event('change', { bubbles: true })); }); await wait(700);
      assert.deepEqual(await hz(), []);
      await page.keyboard.press('Control+z'); await wait(600);
      assert.equal((await hz()).length, 1, 'annuler rend la zone');
      await page.keyboard.press('Delete'); await wait(500);
      assert.equal((await counts()).o, 0, 'corail supprimé');
    });

    await step('coraux variés, affichage par famille, historique et équipe', async () => {
      const { x: sx, z: sz } = await ev(`${ED}.L.start`);
      await tool('Objets'); await page.click('#ed-right .seg3 button:text-is("Corail")');
      for (let i = 0; i < 8; i++) await clickAt(sx + 8 + (i % 4) * 5, sz - 6 - Math.floor(i / 4) * 5);
      const kinds = await ev(`[...new Set(${ED}.L.objects.map((o) => o.k || 'head'))].length`);
      assert.ok(kinds >= 3, 'la pose variée donne plusieurs formes : ' + kinds);
      await page.click('#ed-right .seg3 button:text-is("Corail dangereux")'); await clickAt(sx + 8, sz + 6);
      await page.click('#ed-right .seg3 button:text-is("Pilier")'); await clickAt(sx + 8, sz + 16);
      const cats = () => ev("[...new Set(__sea.objView.filter((o) => o.vis).map((o) => o.cat))].sort().join()");
      assert.equal(await cats(), 'coral,hazard,pillar', JSON.stringify(await ev(`${ED}.L.objects.map((o) => [o.t, o.k, o.hz])`)) + JSON.stringify(await ev('__sea.objView')));
      await page.click('#ed-left input[data-view="coral"]'); assert.equal(await cats(), 'hazard,pillar', 'coraux masqués');
      await page.click('#ed-left input[data-view="hazard"]'); await page.click('#ed-left input[data-view="pillar"]'); assert.equal(await cats(), '');
      for (const k of ['coral', 'hazard', 'pillar']) await page.click(`#ed-left input[data-view="${k}"]`);
      assert.equal(await cats(), 'coral,hazard,pillar');
      await clickAt(sx + 18, sz + 16); // un nouvel objet reste affiché selon les cases
      await page.click('#ed-left input[data-view="heroes"]'); await wait(300);
      assert.equal(await ev('__sea.HEROES.every((h) => !h.g.visible)'), true, 'héros masqués');
      await page.click('#ed-left input[data-view="heroes"]');
      await page.selectOption('#ed-left select[aria-label="Qualité d\'affichage"]', '1'); await wait(500);
      assert.equal(await ev('__sea.qi'), 1);
      // historique : revenir à une étape
      const n0 = await ev(`${ED}.hist.length`);
      await page.selectOption('#ed-hist', '0'); await wait(600);
      assert.equal(await ev(`${ED}.hi`), 0); assert.ok(n0 > 3);
      assert.equal((await counts()).o, 0, 'retour à l\'ouverture : plus d\'objets');
      await page.keyboard.press('Control+y'); await wait(400);
      assert.equal(await ev(`${ED}.hi`), 1);
      // équipe de départ, réglée dans le niveau
      await page.click('#ed-right input[data-hero="2"]'); await wait(300);
      assert.deepEqual(await ev(`${ED}.L.team`), [true, true, false, true]);
      await page.click('#ed-right input[data-hero="2"]'); await wait(300);
      assert.equal(await ev(`'team' in ${ED}.L`), false, 'équipe complète : champ omis');
      await page.selectOption('#ed-hist', '0'); await wait(500);
    });

    await step('relief : deux types, franchissable ou infranchissable, réglables sur un relief posé', async () => {
      const { x: sx, z: sz } = await ev(`${ED}.L.start`);
      const bumps = () => ev(`${ED}.L.terrain.bumps.map((b) => b.slice())`);
      assert.deepEqual(await bumps(), []);
      await tool('Relief');
      assert.ok(await page.locator('#ed-right button:text-is("Franchissable")').count() >= 1 && await page.locator('#ed-right button:text-is("Infranchissable")').count() >= 1, 'les deux types sont proposés');
      // par défaut, franchissable : pas de 5e valeur
      await clickAt(sx + 12, sz + 4);
      assert.equal((await bumps()).length, 1); assert.equal((await bumps())[0].length, 4);
      // type infranchissable : le coup de pinceau porte la 5e valeur
      await page.click('#ed-right button:text-is("Infranchissable")'); await wait(300);
      await clickAt(sx - 10, sz + 4);
      const b2 = await bumps(); assert.equal(b2.length, 2); assert.equal(b2[1][4], 1, 'relief infranchissable');
      // la sélection permet de changer le type d'un relief posé
      await tool('Sélection'); await page.click('#ed-left label:has-text("Relief et canyon") input'); await wait(200);
      await clickAt(sx - 10, sz + 4); await wait(300);
      const sel = page.locator('#ed-right select:has(option:text-is("Franchissable"))');
      assert.equal(await sel.count(), 1, 'le champ Type est proposé');
      assert.equal(await sel.inputValue(), '1');
      await sel.selectOption('0'); await wait(400);
      assert.equal((await bumps())[1].length, 4, 'repassé en franchissable');
      await sel.selectOption('1'); await wait(400);
      assert.equal((await bumps())[1][4], 1, 'et de nouveau infranchissable');
      // suppression de la sélection, puis du premier relief
      await page.keyboard.press('Delete'); await wait(300);
      assert.equal((await bumps()).length, 1);
      await clickAt(sx + 12, sz + 4); await wait(200); await page.keyboard.press('Delete'); await wait(300);
      assert.deepEqual(await bumps(), [], 'reliefs supprimés');
      // remet l'outil Relief en franchissable et masque le calque pour les étapes suivantes
      await tool('Relief'); await page.click('#ed-right button:text-is("Franchissable")'); await wait(200);
      await tool('Sélection'); await page.click('#ed-left label:has-text("Relief et canyon") input'); await wait(200);
    });

    let cx = 0, cz = 0;
    await step('poser un objet, un ennemi, une patrouille, du relief', async () => {
      ({ x: cx, z: cz } = await ev(`${ED}.L.start`));
      await tool('Objets'); await clickAt(cx + 10, cz - 6);
      assert.equal((await counts()).o, 1);
      await tool('Ennemis'); await page.click('#ed-right .seg3 button:has-text("Requin")'); await page.click('#ed-right button:text-is("N2")'); await clickAt(cx + 14, cz - 18);
      let c = await counts(); assert.equal(c.en, 1); assert.equal(c.sel, 'enemy');
      const pts0 = await ev(`${ED}.L.enemies[0].pts.length`);
      await tool('Patrouille'); await clickAt(cx + 2, cz - 14);
      assert.equal(await ev(`${ED}.L.enemies[0].pts.length`), pts0 + 1);
      await tool('Relief');
      const [x1, y1] = await ev(`__sea.screenAt(${cx + 4}, ${cz + 10})`), [x2, y2] = await ev(`__sea.screenAt(${cx + 14}, ${cz + 10})`);
      await page.mouse.move(x1, y1); await page.mouse.down(); await page.mouse.move((x1 + x2) / 2, (y1 + y2) / 2, { steps: 5 }); await page.mouse.move(x2, y2, { steps: 5 }); await page.mouse.up(); await wait(900);
      c = await counts(); assert.ok(c.bumps >= 2, 'le glissé doit peindre plusieurs coups de pinceau');
    });

    await step('annuler et rétablir', async () => {
      const before = await counts();
      await page.keyboard.press('Control+z'); await wait(500);
      assert.equal((await counts()).bumps, 0);
      await page.keyboard.press('Control+y'); await wait(500);
      assert.equal((await counts()).bumps, before.bumps);
    });

    await step('percer une faille dans la falaise, régler la profondeur du canyon', async () => {
      await tool('Relief'); await page.click('#ed-right button:text-is("Faille")');
      const st = await ev(`${ED}.L.start`); await clickAt(-82, st.z);
      const f = await ev(`${ED}.L.terrain.faults`); assert.equal(f.length, 1, 'une faille posée');
      assert.equal(f[0][0], -90, 'la bouche est sur le bord ouest'); assert.equal(f[0][1], st.z); assert.ok(Math.abs(f[0][2] + Math.PI / 2) < 0.01, 'le couloir part vers l\'extérieur');
      assert.equal(await ev(`${ED}.sel && ${ED}.sel.kind`), 'fault');
      const panel = await ev("document.querySelector('#ed-right').innerText"); assert.match(panel, /Longueur/); assert.match(panel, /Largeur/); assert.match(panel, /Direction/);
      await page.click('#ed-right button:text-is("Canyon")');
      await page.locator('#ed-right .rw:has-text("Profondeur du canyon") input').evaluate((i) => { i.value = '12'; i.dispatchEvent(new Event('change', { bubbles: true })); }); await wait(900);
      assert.equal(await ev(`${ED}.L.terrain.canyonDepth`), 12);
      // le monde est reconstruit : le relief suit la profondeur choisie, la falaise reste plus haute que le niveau 4
      assert.ok(await ev('__sea.H(-110, -20) - __sea.H(0, 0) > 36'), 'falaise de plus de 36 m');
      assert.equal(await ev(`${ED}.sel && ${ED}.sel.kind`), 'fault'); await page.click('#ed-right button:text-is("Supprimer")');
      await wait(500); assert.equal(await ev(`${ED}.L.terrain.faults.length`), 0, 'la faille est supprimée');
    });

    await step('sélection, déplacement avec aimantation, duplication, suppression', async () => {
      await tool('Sélection'); await clickAt(cx + 10, cz - 6);
      assert.equal((await counts()).sel, 'object');
      const [x1, y1] = await ev(`__sea.screenAt(${cx + 10}, ${cz - 6})`), [x2, y2] = await ev(`__sea.screenAt(${cx + 16}, ${cz - 12})`);
      await page.mouse.move(x1, y1); await page.mouse.down(); await page.mouse.move(x2, y2, { steps: 6 }); await page.mouse.up(); await wait(900);
      const o = await ev(`${ED}.L.objects[0]`);
      assert.ok(o.x % 2 === 0 && o.z % 2 === 0, 'aimantation sur la grille de 2 m : ' + o.x + ', ' + o.z);
      await page.keyboard.press('Control+d'); await wait(600); assert.equal((await counts()).o, 2);
      await page.keyboard.press('Delete'); await wait(600); assert.equal((await counts()).o, 1);
    });

    await step('déclencheurs, zones, cheminée', async () => {
      await tool('Déclencheurs'); await clickAt(cx + 10, cz + 14);
      assert.equal((await counts()).trig, 1);
      await tool('Zones de décor'); await clickAt(cx + 4, cz + 4);
      assert.equal(await ev(`Object.values(${ED}.L.zones).flat().length`) > 0, true);
      await tool('Objets'); await page.click('#ed-right .seg3 button:has-text("Cheminée")'); await clickAt(cx - 10, cz - 6);
      assert.equal((await counts()).vents, 1);
    });

    await step('une erreur de validation bloque le test', async () => {
      await ev(`(() => { const e = ${ED}; e.L.objects.push({ t: 'pillar', x: e.L.start.x, z: e.L.start.z, r: 4, h: 7, yaw: 0 }); __sea.editor.commit('Pilier sur le départ'); })()`); await wait(800);
      assert.match(await ev("document.querySelector('#ed-right .vsum').textContent"), /erreur/);
      await page.keyboard.press('Control+Enter'); await wait(600);
      assert.equal(await ev('__sea.state'), 'edit');
      await page.keyboard.press('Control+z'); await wait(800);
      assert.doesNotMatch(await ev("document.querySelector('#ed-right .vsum').textContent"), /erreur/);
    });

    await step('enregistrer, tester depuis l\'éditeur, revenir', async () => {
      await page.fill('#ed-right .rw:has(label:text-is("Nom")) input', 'Essai e2e'); await page.press('#ed-right .rw:has(label:text-is("Nom")) input', 'Enter'); await wait(600);
      await page.keyboard.press('Control+s'); await wait(600);
      assert.deepEqual(await ev("JSON.parse(localStorage.getItem('sls.levels')).map((e) => e.name)"), ['Essai e2e']);
      assert.doesNotMatch(await ev("document.querySelector('#ed-top .nm').textContent"), /modifié/);
      await page.keyboard.press('Control+Enter'); await wait(2500);
      assert.equal(await ev('__sea.state'), 'play'); assert.equal(await ev('__sea.game.fromEditor'), true);
      assert.equal(await ev('__sea.ENEMIES.length'), 1);
      await ev('__sea.pause()'); await wait(500);
      await page.click('.scr.on button:has-text("Retour à l\'éditeur")'); await wait(2500);
      assert.equal(await ev('__sea.state'), 'edit');
      assert.equal((await counts()).en, 1);
    });

    await step('exporter puis importer : niveau identique', async () => {
      const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#ed-right button:text-is("Cette carte (.json)")')]);
      const file = join(dir, 'niveau.json'); await dl.saveAs(file);
      const exported = JSON.parse(readFileSync(file, 'utf8'));
      assert.equal(exported.format, 'sls-level'); assert.equal(exported.name, 'Essai e2e');
      await page.click('#ed-right button:text-is("Nouveau niveau vide")'); if (await page.locator('#ed-right button.arm').count()) await page.click('#ed-right button.arm'); await wait(2000);
      assert.equal((await counts()).en, 0);
      await page.setInputFiles('#ed-right input[type=file]', file); await wait(2500);
      const sort = (x) => (Array.isArray(x) ? x.map(sort) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, sort(x[k])])) : x);
      assert.deepEqual(sort(await ev(`${ED}.L`)), sort(exported));
      const bad = join(dir, 'bad.json'); writeFileSync(bad, '{"format":"sls-level","v":1,"half":');
      await page.setInputFiles('#ed-right input[type=file]', bad); await wait(800);
      assert.match(await ev("document.querySelector('#toast').textContent"), /illisible|JSON/i);
      assert.equal((await counts()).en, 1, 'un fichier invalide ne doit pas remplacer le niveau ouvert');
    });

    await step('le panneau d\'export ne propose plus toutes les cartes en un fichier', async () => {
      assert.equal(await page.locator('#ed-right button:text-is("Toutes les cartes (.json)")').count(), 0);
      assert.equal(await page.locator('#ed-right button:text-is("Cette carte (.json)")').count(), 1);
      assert.match(await ev("document.querySelector('#ed-right').innerText"), /Exporter la carte/);
    });

    await step('exporter le plan de la carte en image PNG', async () => {
      const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#ed-right button:text-is("Plan de la carte (.png)")')]);
      assert.match(dl.suggestedFilename(), /^plan-.*\.png$/);
      const file = join(dir, 'plan.png'); await dl.saveAs(file);
      const buf = readFileSync(file);
      assert.deepEqual([...buf.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10], 'signature PNG');
      const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20);
      assert.ok(w >= 1000 && h > w, 'dimensions ' + w + 'x' + h);
      assert.ok(buf.length > 20000, 'image non vide : ' + buf.length + ' octets');
    });

    await step('quitter, retrouver le niveau enregistré et le jouer', async () => {
      await page.click('#ed-quit'); await wait(300);
      if (await ev('__sea.state') === 'edit') { await page.click('#ed-quit'); await wait(1500); }
      assert.equal(await ev('__sea.state'), 'menu'); assert.equal(await ev('__sea.game.screen'), 'select', 'on revient sur l\'écran Cartes et éditeur');
      await wait(600);
      assert.deepEqual(await ev("[...document.querySelectorAll('.scr.on .sv .svn b')].map((e) => e.textContent)"), ['Essai e2e']);
      await page.click('.scr.on .sv .svn'); await wait(1800);
      assert.equal(await ev('__sea.level.name'), 'Essai e2e');
      await page.click('.scr.on button:has-text("Jouer cette carte")'); await wait(2500);
      assert.equal(await ev('__sea.state'), 'play'); assert.equal(await ev('__sea.game.fromEditor'), false);
    });

    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
