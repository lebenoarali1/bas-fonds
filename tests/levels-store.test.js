import test from 'node:test';
import assert from 'node:assert/strict';

function fakeStorage() { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => m.delete(k), _m: m }; }

test('enregistrer, relire, remplacer et supprimer un niveau', async () => {
  /** @type {any} */ (globalThis).localStorage = fakeStorage();
  const S = await import('../src/levels-store.js'), L = await import('../src/level.js');
  assert.deepEqual(S.listLevels(), []);
  const lv = L.generateLevel(5, { size: 'S' }); lv.name = 'Mon essai';
  const r = S.saveLevel(lv); assert.ok(r.ok && r.id);
  assert.equal(S.listLevels().length, 1); assert.equal(S.getLevel(r.id).name, 'Mon essai');
  assert.equal(JSON.stringify(S.getLevel(r.id).data), JSON.stringify(L.normalizeLevel(lv)));
  lv.name = 'Renommé'; const r2 = S.saveLevel(lv, r.id); assert.equal(r2.id, r.id); assert.equal(S.listLevels().length, 1); assert.equal(S.getLevel(r.id).name, 'Renommé');
  assert.ok(S.deleteLevel(r.id)); assert.equal(S.listLevels().length, 0); assert.equal(S.deleteLevel('nope'), false);
});

test('plafond de niveaux et stockage refusé', async () => {
  /** @type {any} */ (globalThis).localStorage = fakeStorage();
  const S = await import('../src/levels-store.js'), L = await import('../src/level.js'), lv = L.emptyLevel();
  for (let i = 0; i < S.MAX_SAVED; i++) assert.ok(S.saveLevel(lv).ok);
  const r = S.saveLevel(lv); assert.ok(!r.ok); assert.match(r.error, /Trop de niveaux/);
  /** @type {any} */ (globalThis).localStorage = { getItem() { return null; }, setItem() { throw new Error('plein'); }, removeItem() {} };
  const r2 = S.saveLevel(lv); assert.ok(!r2.ok); assert.match(r2.error, /refuse le stockage/);
});

test('des données abîmées dans le stockage ne cassent pas la liste', async () => {
  /** @type {any} */ (globalThis).localStorage = fakeStorage(); globalThis.localStorage.setItem('sls.levels', JSON.stringify([null, { id: 1 }, { id: 'a', data: 'x' }, { id: 'b', name: 'ok', t: 1, data: { format: 'sls-level', v: 1, objects: [{ t: 'pillar', x: 1, z: 2 }] } }]));
  const S = await import('../src/levels-store.js'), l = S.listLevels(); assert.equal(l.length, 1); assert.equal(l[0].id, 'b'); assert.equal(l[0].data.objects.length, 1);
  globalThis.localStorage.setItem('sls.levels', '{pas du json'); assert.deepEqual(S.listLevels(), []);
});
