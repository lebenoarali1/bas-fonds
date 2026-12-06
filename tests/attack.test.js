/**
 * @file Tests de la chronologie d'attaque (attack.js) : poses du garde, état de la proie, tailles.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ATTACK_PERIOD, NO_ATTACK, attackPose, preyState, preyScale, stageDistance } from '../src/attack.js';

test('au repos, la pose est neutre', () => {
  assert.deepEqual(attackPose(0), NO_ATTACK);
  assert.deepEqual(attackPose(-1), NO_ATTACK);
  assert.deepEqual(attackPose(NaN), NO_ATTACK);
});

test('la gueule s\'ouvre en grand avant l\'élan puis claque', () => {
  assert.ok(attackPose(0.3).open > 0.9);
  assert.ok(attackPose(0.45).open > 0.99);
  assert.ok(attackPose(0.45).lunge > 0.5);
  assert.ok(attackPose(0.6).open < 0.1);
  assert.ok(attackPose(0.5).lunge > 0.99);
});

test('le garde recule un peu avant de bondir', () => {
  assert.ok(attackPose(0.2).lunge < 0);
  assert.ok(attackPose(0.2).lunge > -0.2);
});

test('la déglutition a lieu après la morsure et le garde revient au calme', () => {
  assert.equal(attackPose(0.4).gulp, 0);
  assert.ok(attackPose(0.72).gulp > 0.9);
  const end = attackPose(1);
  assert.ok(Math.abs(end.open) < 1e-9 && Math.abs(end.lunge) < 1e-9 && end.gulp < 1e-9);
});

test('toutes les valeurs restent dans leur plage sur toute la durée', () => {
  for (let i = 0; i <= 200; i++) {
    const a = attackPose(i / 200);
    assert.ok(a.open >= 0 && a.open <= 1, 'open ' + i);
    assert.ok(a.lunge >= -0.18 - 1e-9 && a.lunge <= 1 + 1e-9, 'lunge ' + i);
    assert.ok(a.gulp >= 0 && a.gulp <= 1 + 1e-9, 'gulp ' + i);
  }
});

test('la proie est attirée vers la gueule, avalée, puis reparaît au départ', () => {
  assert.deepEqual(preyState(0), { reach: 0, scale: 1, struggle: 0 });
  assert.ok(preyState(0.4).struggle > 0);
  assert.ok(preyState(0.45).reach > 0.2 && preyState(0.45).reach < 1);
  assert.equal(preyState(0.55).reach, 1);
  assert.ok(preyState(0.7).scale < 0.01);
  assert.equal(preyState(0.92).reach, 0);
  assert.ok(preyState(0.95).scale > 0 && preyState(0.95).scale < 1);
  assert.equal(preyState(1).scale, 1);
});

test('la proie ne rétrécit jamais avant d\'avoir atteint la gueule', () => {
  for (let i = 0; i <= 200; i++) {
    const p = i / 200, s = preyState(p);
    if (p < 0.9 && s.scale < 1 - 1e-9) assert.ok(s.reach > 0.5, 'p=' + p);
  }
});

test('la proie est proportionnée au garde', () => {
  assert.equal(preyScale(34, 8.2), 1);
  assert.ok(Math.abs(preyScale(9.1, 8.2) - (9.1 * 0.4) / 8.2) < 1e-9);
  assert.equal(preyScale(2.8, 8.2), 0.25);
  assert.ok(preyScale(2.8, 3.1) >= 0.25 && preyScale(2.8, 3.1) <= 1);
});

test('la distance de départ de la proie suit la taille du garde, bornée', () => {
  assert.equal(stageDistance(1), 2.5);
  assert.equal(stageDistance(100), 12);
  assert.ok(Math.abs(stageDistance(20) - 7) < 1e-9);
  assert.ok(ATTACK_PERIOD > 2 && ATTACK_PERIOD < 8);
});
