import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../src/level.js';

test('150 cartes générées : départ et objectif toujours atteignables, rien dans un rocher', () => {
  for (const size of ['S', 'M', 'L']) for (let i = 1; i <= 50; i++) {
    const g = L.generateLevel(i * 7919, { size, enemies: 14, density: 1.6 }), v = L.validateLevel(g);
    assert.equal(v.errors, 0, size + ' graine ' + i * 7919 + ' : ' + JSON.stringify(v.issues.filter((x) => x.sev === 'error')));
    assert.ok(L.reachability(g).ok);
  }
});

test('failles générées : 2, 3 ou 4 selon la taille, au bord, loin du départ, cartes toujours valides', () => {
  const want = { S: 2, M: 3, L: 4 };
  for (let seed = 1; seed <= 60; seed++) for (const size of ['S', 'M', 'L']) {
    const g = L.generateLevel(seed, { size }), half = g.half;
    assert.ok(g.terrain.faults.length >= 1 && g.terrain.faults.length <= want[size], 'nombre de failles ' + g.terrain.faults.length + ' (graine ' + seed + ', ' + size + ')');
    g.terrain.faults.forEach((f) => {
      const x = Math.abs(f[0]), z = Math.abs(f[1]); assert.ok(Math.abs(Math.max(x, z) - half) < 0.01, 'bouche sur le bord');
      assert.ok(Math.hypot(f[0] - g.start.x, f[1] - g.start.z) >= 30 && Math.hypot(f[0] - g.objective.x, f[1] - g.objective.z) >= 24, 'loin du départ et de l\'objectif');
      const e = L.faultGeom(f); assert.ok(Math.max(Math.abs(e.ex), Math.abs(e.ez)) > half + 8, 'le fond est dans la falaise');
    });
    const v = L.validateLevel(g); assert.equal(v.errors, 0, 'graine ' + seed + ' ' + size + ' : ' + JSON.stringify(v.issues.filter((i) => i.sev === 'error')));
    assert.ok(g.terrain.canyonDepth >= 6.5 && g.terrain.canyonDepth <= 11, 'profondeur de canyon générée');
  }
  assert.equal(L.generateLevel(5, { faults: false }).terrain.faults.length, 0);
  assert.deepEqual(L.generateLevel(5).terrain.faults, L.generateLevel(5).terrain.faults, 'même graine, mêmes failles');
  assert.equal(L.genParams({}).faults, true); assert.equal(L.genParams({ faults: 0 }).faults, false);
});

