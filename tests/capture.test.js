/**
 * @file Tests de la capture, de la blessure et du secours des héros (OBJ06), sans navigateur.
 *
 * Rôle : verrouiller les règles pures de rules.js (canCapture, canRescue, rescueStep, defeatStep, isFree, attackMode) avec les valeurs de la spécification.
 * Utilisé par : npm test.
 * Comment : node:test, sans DOM ni Three.js.
 * Manipule : des héros réduits à `{active, dead, state}`.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CAPTURE, DET, attackMode, isFree, canCapture, canRescue, rescueStep, defeatStep } from '../src/rules.js';

/** @returns {{active:boolean,state:string,dead?:boolean,locked?:boolean}} un héros libre */
const free = () => ({ active: true, state: 'free' });

test('états : seul un héros actif, vivant, déverrouillé et libre est libre', () => {
  assert.equal(isFree(free()), true);
  assert.equal(isFree({ active: true }), true, 'état absent : libre');
  assert.equal(isFree({ active: true, state: 'captured' }), false);
  assert.equal(isFree({ active: true, state: 'wounded' }), false);
  assert.equal(isFree({ active: true, state: 'free', dead: true }), false);
  assert.equal(isFree({ active: true, state: 'free', locked: true }), false);
  assert.equal(isFree({ active: false, state: 'free' }), false);
});

test('mode attaque : dévoration par défaut, modes nommés et booléens historiques', () => {
  assert.equal(attackMode('off'), 'off'); assert.equal(attackMode('capture'), 'capture'); assert.equal(attackMode('mort'), 'mort');
  assert.equal(attackMode(true), 'capture'); assert.equal(attackMode(false), 'off');
  assert.equal(attackMode('devore'), 'devore'); assert.equal(attackMode(undefined), 'devore'); assert.equal(attackMode('autre'), 'devore');
});

test('capture : garde en alerte à 2,9 m oui, à 3,1 m non, en suspicion à 2 m non', () => {
  assert.equal(canCapture('capture', true, true, free(), 2.9), true);
  assert.equal(canCapture('capture', true, true, free(), 3.1), false);
  assert.equal(canCapture('capture', true, true, free(), CAPTURE.reach), true, 'à 3 m pile');
  assert.equal(canCapture('capture', false, true, free(), 2), false, 'suspicion ou calme : pas de capture');
  assert.equal(canCapture('capture', true, false, free(), 2), false, 'un héros non vu n\'est pas attrapé');
});

test('capture : un héros capturé, blessé, mort ou verrouillé n\'est pas attrapé de nouveau', () => {
  for (const h of [{ active: true, state: 'captured' }, { active: true, state: 'wounded' }, { active: true, state: 'free', dead: true }, { active: true, state: 'free', locked: true }]) {
    assert.equal(canCapture('capture', true, true, h, 1), false);
  }
});

test('mode mort : tout héros libre vu par un garde en alerte est visé à toute distance ; mode désactivé : jamais', () => {
  assert.equal(canCapture('mort', true, true, free(), 40), true);
  assert.equal(canCapture('mort', false, true, free(), 1), false);
  assert.equal(canCapture('off', true, true, free(), 1), false);
});

test('secours : un héros libre immobile à 1,4 m convient, à 1,6 m non', () => {
  const w = { x: 0, z: 0, alt: 0 }, r = (x) => ({ x, z: 0, alt: 0, spd: 0, moving: false, seenAlert: false });
  assert.equal(canRescue(w, r(1.4)), true);
  assert.equal(canRescue(w, r(1.6)), false);
  assert.equal(canRescue(w, { ...r(1), moving: true }), false, 'un ordre de déplacement l\'écarte');
  assert.equal(canRescue(w, { ...r(1), spd: DET.stillSpeed + 0.1 }), false, 'il doit être immobile');
  assert.equal(canRescue(w, { ...r(1), seenAlert: true }), false, 'vu par un garde en alerte');
  assert.equal(canRescue(w, { x: 1, z: 0, alt: 8, spd: 0, moving: false, seenAlert: false }), false, 'un niveau plus haut : trop loin en trois dimensions');
});

test('secours : relevé entre 2,9 et 3,1 s, la jauge repart de zéro si les conditions tombent', () => {
  let t = 0, done = false;
  for (let i = 0; i < 29; i++) ({ t, done } = rescueStep(t, true, 0.1));
  assert.equal(done, false, 'à 2,9 s pas encore');
  ({ t, done } = rescueStep(t, true, 0.1)); assert.equal(done, true, 'à 3,0 s relevé');
  assert.deepEqual(rescueStep(2.5, false, 0.1), { t: 0, done: false });
  assert.ok(rescueStep(0, true, 10).t <= CAPTURE.rescueT, 'la jauge ne dépasse pas 3 s');
});

test('défaite : trois blessés et un libre, pas de défaite ; le quatrième blessé, défaite 1,8 s plus tard', () => {
  const team = [{ active: true, state: 'wounded' }, { active: true, state: 'wounded' }, { active: true, state: 'wounded' }, free()];
  let t = 0;
  for (let i = 0; i < 100; i++) { const r = defeatStep(t, team, false, false, 0.1); t = r.t; assert.equal(r.defeat, false); }
  assert.equal(t, 0);
  team[3].state = 'wounded';
  let n = 0, lost = false;
  while (!lost && n < 100) { const r = defeatStep(t, team, false, false, 0.1); t = r.t; lost = r.defeat; n++; }
  assert.ok(lost, 'défaite');
  assert.ok(n * 0.1 >= CAPTURE.defeatT && n * 0.1 < CAPTURE.defeatT + 0.25, 'au bout de 1,8 s : ' + n * 0.1);
});

test('défaite : jamais pendant l\'alarme scriptée, pendant une attaque, ni sans héros actif déverrouillé ; les morts comptent comme perdus', () => {
  const down = [{ active: true, state: 'wounded' }, { active: true, state: 'free', dead: true }];
  assert.deepEqual(defeatStep(1.7, down, true, false, 0.5), { t: 0, defeat: false }, 'alarme scriptée');
  assert.deepEqual(defeatStep(1.7, down, false, true, 0.5), { t: 0, defeat: false }, 'attaque en cours');
  assert.equal(defeatStep(1.7, down, false, false, 0.5).defeat, true);
  assert.equal(defeatStep(5, [{ active: true, locked: true, state: 'free' }], false, false, 1).defeat, false, 'un héros verrouillé ne compte pas');
  assert.equal(defeatStep(5, [], false, false, 1).defeat, false);
  assert.equal(defeatStep(5, [{ active: true, locked: true }, { active: true, state: 'wounded' }], false, false, 1).defeat, true, 'le blessé est seul déverrouillé');
});
