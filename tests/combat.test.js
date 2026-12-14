import test from 'node:test';
import assert from 'node:assert/strict';
import { SHOT, NET_T, NET_BITE_RANGE, CHASE, CALL, canShoot, canIssueCall, aimDuration, canStartShot, startChase, chaseStep, nearestPatrol, projectileStep, netStep, devourDialog, canBiteNetted } from '../src/combat.js';

const near = (a, b, e = 1e-8) => assert.ok(Math.abs(a - b) <= e, a + ' vs ' + b);

test('un garde hostile tire, une baleine, un sonar ou un neutre non', () => {
  assert.equal(canShoot('baudroie'), true);
  assert.equal(canShoot('requin'), true);
  assert.equal(canShoot('homard'), true);
  assert.equal(canShoot('globe'), true);
  assert.equal(canShoot('lampion', { hostile: true }), true);
  assert.equal(canShoot('baudroie', { harmless: true }), false);
  assert.equal(canShoot('raie', { hostile: false }), false);
  assert.equal(canShoot('baleine', { sky: true }), false);
  assert.equal(canShoot('meduse'), false);
});

test('la visée varie selon la difficulté', () => {
  near(aimDuration('facile'), 1.04);
  near(aimDuration('normal'), 0.8);
  near(aimDuration('difficile'), 0.64);
  assert.equal(SHOT.speed, 9);
  assert.equal(SHOT.hit, 1.2);
  assert.equal(SHOT.maxRange, 14);
  assert.equal(SHOT.cool, 4);
  assert.equal(NET_T, 10);
  assert.equal(CALL.radius, 25);
  assert.equal(CALL.cool, 6);
});

test('la mise en joue exige alerte, visibilité, portée et recharge disponible', () => {
  const ok = { alerted: true, visible: true, mode: 'capture', cooldown: 0, dist: 8, ink: false };
  assert.equal(canStartShot(ok), true);
  assert.equal(canStartShot({ ...ok, alerted: false }), false);
  assert.equal(canStartShot({ ...ok, visible: false }), false);
  assert.equal(canStartShot({ ...ok, mode: 'off' }), false);
  assert.equal(canStartShot({ ...ok, cooldown: 0.1 }), false);
  assert.equal(canStartShot({ ...ok, dist: 3 }), false);
  assert.equal(canStartShot({ ...ok, dist: 14.1 }), false);
  assert.equal(canStartShot({ ...ok, ink: true }), false);
});

test('la poursuite part de la dernière position vue et respecte la laisse', () => {
  const patrol = [[0, 0], [10, 0], [10, 10]];
  assert.equal(nearestPatrol(patrol, 9, 1), 1);
  const chase = startChase({ x: 8, z: 2 }, patrol, { x: 0, z: 0 });
  assert.equal(chase.phase, 'go');
  assert.deepEqual({ x: chase.x, z: chase.z }, { x: 8, z: 2 });
  const held = startChase({ x: 45, z: 0 }, patrol, { x: 0, z: 0 });
  assert.equal(held.phase, 'look', 'hors laisse, le garde ne part pas au loin');
});

test('la poursuite va, cherche 8 s, revient à la ronde puis termine', () => {
  const patrol = [[0, 0], [10, 0]];
  let state = startChase({ x: 4, z: 0 }, patrol, { x: 0, z: 0 });
  let r = chaseStep(state, { x: 0, z: 0 }, patrol, 0.2);
  assert.deepEqual(r.target, { x: 4, z: 0 });
  state = chaseStep(state, { x: 4, z: 0 }, patrol, 0.2).state;
  assert.equal(state.phase, 'look');
  for (let i = 0; i < 39; i++) state = chaseStep(state, { x: 4, z: 0 }, patrol, 0.2).state;
  assert.equal(state.phase, 'look');
  r = chaseStep(state, { x: 4, z: 0 }, patrol, 0.2);
  assert.equal(r.state.phase, 'return');
  assert.deepEqual(r.target, { x: 0, z: 0 });
  assert.equal(chaseStep(r.state, { x: 0, z: 0 }, patrol, 0.2).done, true);
});

test('une poursuite est interrompue au bord de la laisse', () => {
  const patrol = [[0, 0], [20, 0]];
  const state = { phase: 'go', x: 35, z: 0, t: 0, anchor: 0 };
  const r = chaseStep(state, { x: 29.5, z: 0 }, patrol, 0.2);
  assert.equal(r.state.phase, 'look');
});

test('un cri de garde est soumis à une recharge et à un verrou anti-écho', () => {
  assert.equal(canIssueCall(0, 0), true);
  assert.equal(canIssueCall(0.1, 0), false);
  assert.equal(canIssueCall(0, 0.1), false);
  assert.equal(CALL.radius, 25);
  assert.equal(CALL.cool, 6);
});

test('un projectile avance de 9 m/s et s arrête à sa cible', () => {
  const p = { x: 0, y: 1, z: 0, vx: 9, vy: 0, vz: 0, remaining: 4, speed: 9 };
  const a = projectileStep(p, 0.2);
  near(a.projectile.x, 1.8);
  near(a.projectile.remaining, 2.2);
  assert.equal(a.done, false);
  const b = projectileStep(a.projectile, 1);
  near(b.projectile.x, 4);
  assert.equal(b.projectile.remaining, 0);
  assert.equal(b.done, true);
});

test('le filet libère spontanément au bout de 10 s', () => {
  assert.deepEqual(netStep(NET_T, 3), { remaining: 7, free: false });
  assert.deepEqual(netStep(0.1, 0.2), { remaining: 0, free: true });
});

test('le dialogue de dévoration nomme le garde et accorde le héros', () => {
  assert.deepEqual(devourDialog('Baudroie', 'Murène', 'murene'), [
    { who: 'garde', text: 'Baudroie a dévoré Murène.' },
    { who: 'murene', text: 'Elle ne se relèvera pas.' },
  ]);
  assert.equal(devourDialog('Requin', 'Crabe', 'crabe')[1].text, 'Il ne se relèvera pas.');
});

test('un garde en alerte mord un héros pris dans son filet à trois mètres', () => {
  assert.equal(NET_BITE_RANGE, 3);
  assert.equal(canBiteNetted('netted', 3, 'devore'), true);
  assert.equal(canBiteNetted('netted', 3.01, 'devore'), false);
  assert.equal(canBiteNetted('free', 2, 'devore'), false);
  assert.equal(canBiteNetted('netted', 2, 'off'), false);
});
