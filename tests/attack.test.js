/**
 * @file Tests de la chronologie d'attaque (attack.js) : poses du garde, état de la proie, tailles.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { SPIT_FROM, beurk, ATTACK_PERIOD, APPROACH_T, DEAD_LIFT, DEAD_ROLL, DEAD_PITCH, NO_ATTACK, attackPose, preyState, preyScale, stageDistance, biteHeight, victimState, placeVictim } from '../src/attack.js';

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
  assert.equal(preyState(0.97).reach, 0, 'retombée au départ');
  assert.equal(preyState(1).scale, 1);
});

test('la proie est recrachée de la gueule avec dégoût, puis le Beurk retombe', () => {
  assert.ok(preyState(SPIT_FROM - 0.01).scale < 0.01, 'avalée juste avant');
  const a = preyState(SPIT_FROM + 0.06), b = preyState(SPIT_FROM + 0.12);
  assert.ok(a.scale === 1 && a.reach > 0.8 && a.struggle > 0.3, 'elle sort de la gueule en se débattant');
  assert.ok(b.reach < a.reach, 'elle s\'éloigne de la gueule');
  for (let i = 0; i <= 200; i++) { const p = i / 200, s = preyState(p); assert.ok(s.reach >= 0 && s.reach <= 1 && s.scale >= 0 && s.scale <= 1 && s.struggle >= 0 && s.struggle <= 1, 'bornes à p=' + p); }
  assert.equal(beurk(0.5), 0); assert.ok(beurk(SPIT_FROM + 0.05) > 0.9); assert.equal(beurk(1), 0);
});

test('la proie ne rétrécit jamais avant d\'avoir atteint la gueule', () => {
  for (let i = 0; i <= 200; i++) {
    const p = i / 200, s = preyState(p);
    if (p < SPIT_FROM && s.scale < 1 - 1e-9) assert.ok(s.reach > 0.5, 'p=' + p);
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

test('héros attaqué : tiré vers la gueule, lâché, puis ventre en l\'air sans jamais disparaître', () => {
  assert.deepEqual(victimState(0), { reach: 0, struggle: 0, limp: 0 });
  const mid = victimState(0.48), end = victimState(1);
  assert.ok(mid.reach > 0.5, 'proche de la gueule au moment de la morsure : ' + mid.reach);
  assert.ok(mid.struggle > 0.2, 'il se débat');
  assert.equal(end.reach, 0); assert.equal(end.struggle, 0); assert.equal(end.limp, 1);
  let prev = 0; for (let p = 0.4; p <= 1; p += 0.02) { const l = victimState(p).limp; assert.ok(l >= prev - 1e-9, 'la pose morte ne fait que progresser'); prev = l; }
  assert.ok(APPROACH_T > 0.5 && APPROACH_T < 2.5, 'approche courte');
});

test('placeVictim : à la fin, position du départ relevée et pose morte ; la taille ne change jamais', () => {
  const g = new THREE.Group(), stage = new THREE.Vector3(3, 2, -4), mouth = new THREE.Vector3(8, 6, -4);
  placeVictim(g, stage, mouth, 0.48, 1.3, 0.7, 1.4);
  assert.ok(g.visible); assert.equal(g.scale.x, 1.4, 'jamais rétréci');
  assert.ok(g.position.distanceTo(mouth) < g.position.distanceTo(stage), 'plus près de la gueule que du départ');
  placeVictim(g, stage, mouth, 1, 9, 0.7, 1.4);
  assert.ok(g.visible); assert.equal(g.scale.x, 1.4);
  assert.ok(Math.abs(g.position.x - 3) < 1e-9 && Math.abs(g.position.z + 4) < 1e-9);
  assert.ok(Math.abs(g.position.y - (2 + DEAD_LIFT)) < 1e-9);
  assert.ok(Math.abs(g.rotation.z - DEAD_ROLL) < 1e-9 && Math.abs(g.rotation.x - DEAD_PITCH) < 1e-9 && Math.abs(g.rotation.y - 0.7) < 1e-9, 'ventre en l\'air, cap conservé');
});

test('hauteur de morsure : le garde rejoint la hauteur du héros, sans passer sous le sol', () => {
  assert.equal(biteHeight(30, 1.5, 1), 28.5, 'un héros en altitude : le garde monte jusqu\'à lui');
  assert.equal(biteHeight(0.6, 1.5, 3), 3, 'un héros au sol : le garde descend, mais pas sous sa lévitation');
  assert.equal(biteHeight(12, 0, 2), 12);
  assert.equal(biteHeight(12, -0.8, 2), 12.8, 'gueule sous le centre : le centre se place plus haut');
  // la gueule se retrouve à la hauteur du héros dès que le plancher ne gêne pas
  for (const hy of [4, 9, 17, 33]) assert.ok(Math.abs(biteHeight(hy, 1.2, 0.5) + 1.2 - hy) < 1e-9);
});
