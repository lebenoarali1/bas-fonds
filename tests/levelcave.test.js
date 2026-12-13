import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../src/level.js';

test('génération en grotte : valide, déterministe, dans toutes les tailles', () => {
  for (const size of ['S', 'M', 'L']) {
    for (let seed = 1; seed <= 12; seed++) {
      const g = L.generateLevel(seed, { size, shape: 'cave', rooms: 3 + (seed % 5), enemies: 8 }), v = L.validateLevel(g);
      assert.ok(L.caveOn(g), 'cave ' + size + seed);
      assert.equal(v.errors, 0, size + ' ' + seed + ' ' + JSON.stringify(v.issues.filter((i) => i.sev === 'error')));
      assert.equal(JSON.stringify(g), JSON.stringify(L.generateLevel(seed, { size, shape: 'cave', rooms: 3 + (seed % 5), enemies: 8 })));
    }
  }
});

test('le nombre de salles demandé est respecté (avec alcôves en plus)', () => {
  for (const n of [3, 5, 7]) {
    const g = L.generateLevel(9, { size: 'L', shape: 'cave', rooms: n });
    assert.ok(g.terrain.cave.rooms.length >= n && g.terrain.cave.rooms.length <= L.LIMITS.rooms, n + ' -> ' + g.terrain.cave.rooms.length);
    assert.ok(g.terrain.cave.passages.length >= n - 1);
  }
});

test('grottes générées : une entrée près du départ, une sortie près de l\'épave, toujours valides', () => {
  let n = 0;
  for (const size of ['S', 'M', 'L']) for (let s = 1; s <= 12; s++) {
    const g = L.generateLevel(s * 6151 + 5, { shape: 'cave', size }), M = g.terrain.cave.mouths, v = L.validateLevel(g), tag = size + s;
    assert.equal(v.errors, 0, tag + ' ' + JSON.stringify(v.issues));
    assert.equal(v.warns, 0, tag + ' ' + JSON.stringify(v.issues));
    assert.equal(M.length, 2, tag);
    assert.deepEqual(L.mouthRoles(g), ['Entrée', 'Sortie'], tag);
    M.forEach((m) => assert.ok(Math.max(Math.abs(m[0]), Math.abs(m[1])) === g.half, tag + ' sur le bord'));
    assert.ok(Math.hypot(g.start.x - M[0][0], g.start.z - M[0][1]) < 40, tag + ' départ près de l\'entrée');
    assert.ok(Math.hypot(g.objective.x - M[1][0], g.objective.z - M[1][1]) < 14, tag + ' épave près de la sortie');
    assert.ok(g.terrain.cave.passages.length <= L.LIMITS.passages, tag);
    assert.equal(JSON.stringify(g), JSON.stringify(L.generateLevel(s * 6151 + 5, { shape: 'cave', size })), tag + ' déterministe');
    n++;
  }
  assert.equal(n, 36);
});

