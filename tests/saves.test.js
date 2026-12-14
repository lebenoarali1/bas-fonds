import test from 'node:test';
import assert from 'node:assert/strict';

function fakeStorage() { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => m.delete(k), _m: m }; }

/** Instantané type : trois héros dont un mort, deux gardes, un PNJ, un déclencheur franchi. */
const sample = (over = {}) => ({
  v: 1, t: 1000, thumb: '', level: { kind: 'builtin', key: 'recif', name: 'Grand récif' }, diff: 'normal', speed: 2, time: 192.4, alerts: 2, maxLvl: 1, sel: 1,
  heroes: [
    { a: true, d: false, x: 10.123456, z: -5, yaw: 1.2, alt: 3, lvl: 1, lvT: 4, ad: false, run: true, seen: 0, tg: [12, -5], q: [[14, 0], [20, 3]], gy: 0, gp: 0, gr: 0 },
    { a: true, d: true, x: 1, z: 2, yaw: 0.4, alt: 0, lvl: 0, lvT: 0, ad: true, run: false, seen: 0, tg: null, q: [], gy: 1.1, gp: 0.18, gr: 3.14 },
    { a: true, d: false, x: -4, z: 8, yaw: 0, alt: 0, lvl: 0, lvT: 0, ad: false, run: false, seen: 0, tg: null, q: [], gy: 0, gp: 0, gr: 0 },
    { a: false, d: false, x: 0, z: 0, yaw: 0, alt: 0, lvl: 0, lvT: 0, ad: false, run: false, seen: 0, tg: null, q: [], gy: 0, gp: 0, gr: 0 },
  ],
  enemies: [{ k: 'requin', x: 30, z: 40, h: 1, yaw: 1, scan: 0.1, al: 0.8, pi: 2, pw: 0, pt: 55 }, { k: 'globe', x: -20, z: 10, h: 0, yaw: 0, scan: 0, al: 0, pi: 0, pw: 0, pt: 3 }],
  npcs: [{ li: 0, x: 3, z: 4, yaw: 0.5, wp: 1 }], trig: [true, false], alarm: 0,
  cam: { tx: 8, tz: -3, yawT: 0.78, pitch: 0.95, dist: 42 }, ...over,
});

test('altitude sauvegardée : les paliers historiques sont recalés, le transit est conservé', async () => {
  const S = await import('../src/saves.js'), R = await import('../src/rules.js');
  assert.equal(S.LEGACY_LV_H, 8);
  assert.equal(S.rebaseSavedAltitude(16, 2), 2 * R.LV_H, 'ancien niveau 2 à 16 m devient 12 m');
  assert.equal(S.rebaseSavedAltitude(32, 4), 4 * R.LV_H, 'ancien niveau 4 à 32 m devient 24 m');
  assert.equal(S.rebaseSavedAltitude(13, 2), 13, 'altitude en transition conservée');
});

test('le dernier dialogue de mission est nettoyé et persistant dans l\'instantané', async () => {
  const S = await import('../src/saves.js');
  const source = [{ who: 'murene', text: 'On avance.' }, { who: 'garde', text: 'Halte !' }, { who: 'inconnu', text: 'Ignoré' }, null];
  const clean = S.cleanSnapshot(sample({ ld: source }));
  assert.deepEqual(clean.ld, [
    { who: 'murene', text: 'On avance.' },
    { who: 'garde', text: 'Halte !' },
    { who: null, text: 'Ignoré' },
  ]);
  assert.deepEqual(S.cleanSnapshot(clean).ld, clean.ld, 'le nettoyage est idempotent');
  assert.deepEqual(S.cleanSnapshot(sample()).ld, [], 'les anciennes sauvegardes restent compatibles');
  const big = S.cleanSnapshot(sample({ ld: Array.from({ length: 20 }, (_, i) => ({ who: 'avis', text: 'Réplique ' + i })) }));
  assert.equal(big.ld.length, 8, 'une scène mémorisée ne dépasse pas huit lignes');
});

test('un instantané valide traverse le nettoyage sans changer (à l\'arrondi près)', async () => {
  const S = await import('../src/saves.js'), a = S.cleanSnapshot(sample());
  assert.ok(a); assert.equal(a.heroes[0].x, 10.123, 'arrondi à trois décimales');
  assert.deepEqual(S.cleanSnapshot(a), a, 'nettoyer deux fois donne la même chose');
  assert.equal(a.heroes[1].d, true); assert.deepEqual(a.heroes[0].q, [[14, 0], [20, 3]]); assert.equal(a.sel, 1); assert.equal(a.speed, 2);
});

test('un instantané abîmé ou inconnu est refusé, un champ faux est ramené dans ses bornes', async () => {
  const S = await import('../src/saves.js');
  for (const bad of [null, 5, 'x', [], {}, sample({ v: 2 }), sample({ level: null }), sample({ level: { kind: 'builtin', key: 'inconnu' } }), sample({ level: { kind: 'custom' } }), sample({ heroes: [] }),
    sample({ heroes: [{ a: false }] })]) assert.equal(S.cleanSnapshot(bad), null, JSON.stringify(bad).slice(0, 40));
  const c = S.cleanSnapshot(sample({ speed: 99, time: -5, diff: 'x', heroes: [{ a: true, x: 1e9, z: NaN, lvl: 9, q: [[1, 2], 'a', [NaN, 1], [3, 4]] }], enemies: [null, { k: 7, x: 'a' }], thumb: 'http://pirate/x.jpg', trig: [1, 0, 'oui'] }));
  assert.equal(c.speed, 3); assert.equal(c.time, 0); assert.equal(c.diff, 'normal');
  assert.equal(c.heroes[0].x, 600); assert.equal(c.heroes[0].z, 0); assert.equal(c.heroes[0].lvl, 4); assert.deepEqual(c.heroes[0].q, [[1, 2], [3, 4]]);
  assert.deepEqual(c.enemies.map((e) => e.k), ['', '']); assert.equal(c.thumb, ''); assert.deepEqual(c.trig, [true, false, true]);
});

test('les listes sont plafonnées', async () => {
  const S = await import('../src/saves.js');
  const big = S.cleanSnapshot(sample({ enemies: Array.from({ length: 500 }, () => ({ k: 'requin' })), npcs: Array.from({ length: 500 }, (_, i) => ({ li: i })), trig: new Array(500).fill(true), heroes: new Array(9).fill({ a: true }) }));
  assert.equal(big.enemies.length, S.LIMITS.enemies); assert.equal(big.npcs.length, S.LIMITS.npcs); assert.equal(big.trig.length, S.LIMITS.triggers); assert.equal(big.heroes.length, S.LIMITS.heroes);
});

test('le niveau : clés connues, génération par la graine, niveau complet normalisé', async () => {
  const S = await import('../src/saves.js'), L = await import('../src/level.js');
  assert.equal(S.cleanSnapshot(sample({ level: { kind: 'builtin', key: 'grotte', name: 'Grande grotte' } })).level.key, 'grotte');
  const g = S.cleanSnapshot(sample({ level: { kind: 'gen', gen: { seed: 7.9, size: 'XL', density: 99 }, name: 'Carte 7' } })).level;
  assert.equal(g.kind, 'gen'); assert.deepEqual(g.gen, L.genParams({ seed: 7.9, size: 'XL', density: 99 }));
  const lv = L.generateLevel(5, { size: 'S' });
  const c = S.cleanSnapshot(sample({ level: { kind: 'custom', data: lv, name: 'Perso' } })).level;
  assert.equal(c.kind, 'custom'); assert.equal(JSON.stringify(c.data), JSON.stringify(L.normalizeLevel(lv)));
});

test('dix emplacements et la sauvegarde rapide : écrire, lire, remplacer, effacer', async () => {
  /** @type {any} */ (globalThis).localStorage = fakeStorage();
  const S = await import('../src/saves.js');
  assert.deepEqual(S.SLOT_IDS, ['q', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10']);
  assert.equal(S.listSaves().length, 11); assert.ok(S.listSaves().every((e) => e.snap === null)); assert.equal(S.latestSave(), null);
  assert.ok(S.putSave('3', sample({ t: 10 })).ok); assert.ok(S.putSave('q', sample({ t: 30 })).ok); assert.ok(S.putSave('10', sample({ t: 20 })).ok);
  const l = S.listSaves(); assert.equal(l.filter((e) => e.snap).length, 3); assert.equal(l[0].id, 'q'); assert.ok(l[0].snap && l[3].snap && l[10].snap);
  assert.equal(S.latestSave().id, 'q', 'le plus récent d\'après sa date');
  assert.ok(S.putSave('3', sample({ t: 99, alerts: 7 })).ok); assert.equal(S.getSave('3').alerts, 7); assert.equal(S.latestSave().id, '3');
  assert.equal(S.deleteSave('3'), true); assert.equal(S.getSave('3'), null); assert.equal(S.listSaves().filter((e) => e.snap).length, 2);
  for (const id of /** @type {any[]} */ (['0', '11', 'x', '', null, 3, '__proto__'])) { assert.equal(S.getSave(id), null); assert.equal(S.putSave(id, sample()).ok, false); assert.equal(S.deleteSave(id), false); }
  assert.equal(S.putSave('1', { n: 1 }).ok, false, 'instantané invalide refusé');
});

test('un stockage abîmé donne des emplacements vides, un stockage refusé une erreur claire', async () => {
  /** @type {any} */ (globalThis).localStorage = fakeStorage();
  const S = await import('../src/saves.js');
  localStorage.setItem('sls.saves', '{pas du json'); assert.ok(S.listSaves().every((e) => e.snap === null));
  localStorage.setItem('sls.saves', JSON.stringify({ 1: sample(), 2: { v: 1 }, 99: sample(), q: 'x' }));
  assert.deepEqual(S.listSaves().filter((e) => e.snap).map((e) => e.id), ['1']);
  /** @type {any} */ (globalThis).localStorage = { getItem() { return null; }, setItem() { throw new Error('plein'); }, removeItem() {} };
  const r = S.putSave('1', sample()); assert.equal(r.ok, false); assert.match(r.error, /refuse/);
});

test('libellés : durée et résumé d\'une sauvegarde', async () => {
  const S = await import('../src/saves.js');
  assert.equal(S.fmtTime(45), '45 s'); assert.equal(S.fmtTime(192.4), '3 min 12 s'); assert.equal(S.fmtTime(65), '1 min 05 s'); assert.equal(S.fmtTime(-3), '0 s');
  const d = S.describeSave(S.cleanSnapshot(sample()));
  assert.equal(d.title, 'Grand récif'); assert.match(d.detail, /^3 min 12 s · 2 héros sur 3 · 2 alertes · normal$/);
  assert.equal(S.describeSave(S.cleanSnapshot(sample({ alerts: 1, level: { kind: 'builtin', key: 'grotte', name: '' } }))).title, 'Grande grotte');
});

test('événements déjà émis : noms valides gardés, noms invalides écartés, plafond, nettoyage idempotent', async () => {
  const S = await import('../src/saves.js');
  const a = S.cleanSnapshot(sample({ ev: ['go', 'cle_prise', 'mauvais nom', 42, '', 'x'.repeat(40)] }));
  assert.deepEqual(a.ev, ['go', 'cle_prise', 'xxxxxxxxxxxxxxxx']);
  assert.deepEqual(S.cleanSnapshot(a), a);
  assert.deepEqual(S.cleanSnapshot(sample()).ev, [], 'une ancienne sauvegarde sans champ ev reste lisible');
  assert.equal(S.cleanSnapshot(sample({ ev: Array.from({ length: 200 }, (_, i) => 'e' + i) })).ev.length, 80);
});

test('v2 : recharges, action sur un objet, renforts, effets de vision et répliques en attente traversent le nettoyage', async () => {
  const S = await import('../src/saves.js');
  const h0 = { a: true, d: false, lk: false, nt: false, w: 'free', rt: 0, x: 1, z: 2, yaw: 0, alt: 0, lvl: 0, lvT: 0, ad: false, run: false, seen: 0, tg: null, q: [], gy: 0, gp: 0, gr: 0, cd: 7.5, pa: [3, 1.5] };
  const snap = sample({
    heroes: [h0, { ...h0, w: 'wounded', rt: 1.2, cd: 0, pa: null }],
    rf: { p: 'live', t: 4.5, f: [10, 20], s: false, n: 2 },
    hn: [{ x: 5, z: 6, h: 1, yaw: 1, al: 1, ga: 1, rt: [30, 40], iv: [8, 9] }],
    vf: [{ g: 'cour', f: 0.5, l: 12.5 }, { g: 'x', f: 1, l: 0 }],
    dl: [{ who: 'seiche', text: 'Bonjour' }, { who: 'inconnu', text: '' }, { who: 'avis', text: 'Avis' }],
  });
  const a = S.cleanSnapshot(snap);
  assert.equal(a.heroes[0].cd, 7.5); assert.deepEqual(a.heroes[0].pa, [3, 1.5]); assert.equal(a.heroes[1].w, 'wounded'); assert.equal(a.heroes[1].rt, 1.2); assert.equal(a.heroes[1].pa, null);
  assert.deepEqual(a.rf, { p: 'live', t: 4.5, f: [10, 20], s: false, n: 2 });
  assert.equal(a.hn.length, 1); assert.deepEqual(a.hn[0].rt, [30, 40]); assert.deepEqual(a.hn[0].iv, [8, 9]);
  assert.deepEqual(a.vf, [{ g: 'cour', f: 0.5, l: 12.5 }], 'un effet terminé est écarté');
  assert.deepEqual(a.dl.map((l) => l.text), ['Bonjour', 'Avis'], 'une réplique sans texte est écartée');
  assert.deepEqual(S.cleanSnapshot(a), a, 'nettoyer deux fois donne la même chose');
});

test('v2 : une sauvegarde d\'avant la v2 se charge, les champs nouveaux prennent leur valeur vide', async () => {
  const S = await import('../src/saves.js'), a = S.cleanSnapshot(sample());
  assert.ok(a); assert.deepEqual(a.rf, { p: 'idle', t: 0, f: null, s: false, n: 0 }); assert.deepEqual(a.hn, []); assert.deepEqual(a.vf, []); assert.deepEqual(a.dl, []);
  assert.ok(a.heroes.every((h) => h.cd === 0 && h.pa === null));
});

test('v2 : valeurs hors bornes ramenées, listes plafonnées, carte intégrée bagne reconnue', async () => {
  const S = await import('../src/saves.js');
  const a = S.cleanSnapshot(sample({
    rf: { p: 'inconnu', t: -3, f: 'x', n: 1e9 }, hn: new Array(40).fill({ x: 1e9 }), vf: new Array(40).fill({ g: 'cour', f: 99, l: 1e9 }), dl: new Array(60).fill({ who: 'seiche', text: 'a' }),
    heroes: [{ a: true, cd: 1e9, pa: [99, -4] }], level: { kind: 'builtin', key: 'bagne', name: 'Bagne de la Vase' },
  }));
  assert.equal(a.rf.p, 'idle'); assert.equal(a.rf.t, 0); assert.equal(a.rf.f, null); assert.equal(a.rf.n, 1000);
  assert.equal(a.hn.length, S.LIMITS.hunters); assert.equal(a.hn[0].x, 600); assert.equal(a.vf.length, S.LIMITS.vision); assert.equal(a.vf[0].f, 3); assert.equal(a.vf[0].l, 120); assert.equal(a.dl.length, S.LIMITS.lines);
  assert.equal(a.heroes[0].cd, 120); assert.deepEqual(a.heroes[0].pa, [S.LIMITS.props - 1, 0]);
  assert.equal(a.level.key, 'bagne');
  assert.equal(S.cleanSnapshot(sample({ level: { kind: 'builtin', key: 'constructor' } })), null, 'une clé héritée d\'Object n\'est pas une carte');
});
