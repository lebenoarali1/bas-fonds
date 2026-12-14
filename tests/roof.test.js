// NIV25 : la prison est fermée par le haut (objet `toit`).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../src/level.js';
import { recif } from './fixtures.js';

const roofLevel = (extra = {}) => { const lv = recif(); lv.objects = [{ t: 'toit', x: 0, z: 0, w: 20, d: 20, ...extra }]; return L.normalizeLevel(lv); };

test('toit : normalisation, altitude au pas d'un demi-niveau, aller-retour', () => {
  const a = roofLevel(), b = roofLevel({ y: 13 }), c = roofLevel({ y: 99, w: 1000 }), d = roofLevel({ y: 2 });
  assert.deepEqual(a.objects[0], { t: 'toit', x: 0, z: 0, w: 20, d: 20, y: 9 });
  assert.equal(b.objects[0].y, 12); assert.equal(c.objects[0].y, 24); assert.equal(c.objects[0].w, L.ROOF.sMax); assert.equal(d.objects[0].y, 6);
  assert.equal(JSON.stringify(L.parseLevel(L.serializeLevel(a)).level.objects), JSON.stringify(a.objects));
  assert.equal(L.obstaclesOf(a).length, 0, 'un toit ne gêne pas la marche');
  assert.equal(L.roofsOf(a).length, 1);
});

test('levelCeiling : sous le toit, au dessus, hors emprise, au bord', () => {
  const roofs = L.roofsOf(roofLevel());
  assert.equal(L.levelCeiling(roofs, 0, 0, 0), 1, 'sous un toit à 9 m : niveau 1 au plus');
  assert.equal(L.levelCeiling(roofs, 0, 0, 6), 1);
  assert.equal(L.levelCeiling(roofs, 0, 0, 20), 4, 'au dessus du toit : plus de plafond');
  assert.equal(L.levelCeiling(roofs, 30, 0, 0), 4, 'hors emprise');
  assert.equal(L.levelCeiling(roofs, 10, 10, 0), 1, 'le bord compte');
  assert.equal(L.levelCeiling(roofs, 10.01, 0, 0), 4);
  assert.equal(L.levelCeiling(L.roofsOf(roofLevel({ y: 6 })), 0, 0, 0), 0, 'un toit à 6 m ne laisse que le sol');
});

test('roofFloor : au dessus du toit un héros ne descend pas dessous', () => {
  const roofs = L.roofsOf(roofLevel());
  assert.equal(L.roofFloor(roofs, 0, 0, 12), 2);
  assert.equal(L.roofFloor(roofs, 0, 0, 6), 0, 'dessous : pas de plancher');
  assert.equal(L.roofFloor(roofs, 40, 0, 12), 0, 'hors emprise');
  assert.equal(L.roofFloor(roofs, 0, 0, 24), 2);
});

test('mission 1 : un toit couvre toute la prison à 9 m', () => {
  const m = L.BUILTIN_LEVELS.bagne, lv = typeof m === 'function' ? m() : m, nl = L.normalizeLevel(lv.level || lv), roofs = L.roofsOf(nl);
  assert.equal(roofs.length, 1);
  const r = roofs[0]; assert.equal(r.x0, -90); assert.equal(r.x1, -54); assert.equal(r.z0, 44); assert.equal(r.z1, 76); assert.equal(r.y, 9);
  assert.equal(L.levelCeiling(roofs, -72, 60, 0), 1, 'cachots : niveau 1 au plus');
});
