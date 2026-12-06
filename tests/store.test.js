import test from 'node:test';
import assert from 'node:assert/strict';

function fakeStorage(initial = {}) {
  const m = new Map(Object.entries(initial));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); }, _m: m };
}

test('réglages par défaut sans stockage', async () => {
  delete /** @type {any} */ (globalThis).localStorage;
  const { loadOpts, loadSel, DEFAULT_OPTS } = await import(/** @type {string} */ ('../src/store.js?a'));
  assert.deepEqual(loadOpts(), DEFAULT_OPTS);
  assert.deepEqual(loadSel().heroes, [true, true, true, true]);
});

test('lecture, écriture et valeurs invalides', async () => {
  /** @type {any} */ (globalThis).localStorage = fakeStorage({
    'sls.opts': JSON.stringify({ volume: 7, muted: true, fps: 'oui', quality: 4, autoQ: 2 }),
    'sls.sel': JSON.stringify({ level: 'recif', heroes: [false, false, false, false], diff: 'enfer' }),
  });
  const { store, loadOpts, loadSel } = await import(/** @type {string} */ ('../src/store.js?b'));
  const o = loadOpts();
  assert.equal(o.volume, 0.6); // 7 est hors de 0 à 1
  assert.equal(o.muted, true);
  assert.equal(o.fps, true); // valeur de mauvais type ignorée
  assert.equal(o.quality, 4);
  assert.equal(o.autoQ, 2);
  const s = loadSel();
  assert.deepEqual(s.heroes, [true, true, true, true]); // aucun héros actif : refusé
  assert.equal(s.diff, 'normal');
  assert.equal(store.set('x', { a: 1 }), true);
  assert.deepEqual(store.get('x'), { a: 1 });
  store.remove('x');
  assert.equal(store.get('x', 'vide'), 'vide');
});

test('stockage refusé : aucune erreur', async () => {
  /** @type {any} */ (globalThis).localStorage = { getItem() { throw new Error('refusé'); }, setItem() { throw new Error('refusé'); }, removeItem() { throw new Error('refusé'); } };
  const { store, loadOpts } = await import(/** @type {string} */ ('../src/store.js?c'));
  assert.equal(store.set('a', 1), false);
  assert.equal(store.get('a', 5), 5);
  assert.equal(loadOpts().volume, 0.6);
});

test('sélection de niveau : identifiants et paramètres de carte générée contrôlés', async () => {
  /** @type {any} */ (globalThis).localStorage = fakeStorage({ 'sls.sel': JSON.stringify({ level: 'gen', gen: { seed: 777, size: 'L', enemies: 500, density: -3, zones: 'x', canyon: false } }) });
  const { loadSel } = await import(/** @type {string} */ ('../src/store.js?c'));
  const s = loadSel();
  assert.equal(s.level, 'gen'); assert.equal(s.gen.seed, 777); assert.equal(s.gen.size, 'L'); assert.equal(s.gen.enemies, 24); assert.equal(s.gen.density, 0.3); assert.equal(s.gen.zones, 1); assert.equal(s.gen.canyon, false);
  /** @type {any} */ (globalThis).localStorage = fakeStorage({ 'sls.sel': JSON.stringify({ level: 'slot:abc12' }) });
  assert.equal((await import(/** @type {string} */ ('../src/store.js?d'))).loadSel().level, 'slot:abc12');
  /** @type {any} */ (globalThis).localStorage = fakeStorage({ 'sls.sel': JSON.stringify({ level: 'edit' }) });
  assert.equal((await import(/** @type {string} */ ('../src/store.js?e'))).loadSel().level, 'recif');
});
