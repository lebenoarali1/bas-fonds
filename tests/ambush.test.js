/**
 * @file Tests de l'embuscade des coraux dangereux (ambush.js) : déclenchement, point de surgissement, chronologie.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AMBUSH, AMBUSH_TOTAL, ambushTarget, ambushSpot, ambushPhase } from '../src/ambush.js';

const zone = { x: 10, z: 20, r: 6 };

test('la proie à portée du bord déclenche, la plus proche du centre est choisie', () => {
  assert.equal(ambushTarget(zone, []), -1);
  assert.equal(ambushTarget(zone, [{ x: 10 + 6 + AMBUSH.reach + 0.5, z: 20 }]), -1, 'trop loin du bord');
  assert.equal(ambushTarget(zone, [{ x: 10 + 6 + AMBUSH.reach - 0.2, z: 20 }]), 0, 'au contact du bord');
  assert.equal(ambushTarget(zone, [{ x: 10, z: 20 + 5 }, { x: 10, z: 20 + 2 }, { x: 40, z: 40 }]), 1, 'la plus proche du centre');
});

test('la créature surgit entre la proie et le centre, tournée vers la proie', () => {
  const prey = { x: 10 + 6.5, z: 20 }, s = ambushSpot(zone, prey);
  assert.ok(Math.abs(Math.hypot(s.x - prey.x, s.z - prey.z) - AMBUSH.stage) < 1e-9);
  assert.ok(s.x < prey.x, 'du côté du centre');
  assert.ok(Math.abs(s.yaw - Math.PI / 2) < 1e-9, 'regarde vers +x, donc cap pi/2 (0 vers +z)');
  const c = ambushSpot(zone, { x: 10, z: 20 });
  assert.ok(Number.isFinite(c.x) && Number.isFinite(c.yaw), 'proie pile au centre : pas de division par zéro');
});

test('chronologie : sortie du sol, morsure, retour sous le sol', () => {
  const a = ambushPhase(0); assert.equal(a.up, 0); assert.equal(a.p, 0); assert.equal(a.done, false);
  const b = ambushPhase(AMBUSH.rise); assert.equal(b.up, 1); assert.equal(b.p, 0);
  const m = ambushPhase(AMBUSH.rise + AMBUSH.bite / 2); assert.equal(m.up, 1); assert.ok(Math.abs(m.p - 0.5) < 1e-9);
  const e = ambushPhase(AMBUSH.rise + AMBUSH.bite); assert.equal(e.p, 1); assert.equal(e.up, 1);
  const s = ambushPhase(AMBUSH_TOTAL - AMBUSH.sink / 2); assert.ok(s.up > 0 && s.up < 1);
  const z = ambushPhase(AMBUSH_TOTAL); assert.equal(z.up, 0); assert.equal(z.done, true);
  let prev = 0; for (let t = 0; t <= AMBUSH.rise; t += 0.05) { const u = ambushPhase(t).up; assert.ok(u >= prev - 1e-12, 'la montée ne recule pas'); prev = u; }
});
