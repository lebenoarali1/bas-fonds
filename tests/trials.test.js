import test from 'node:test';
import assert from 'node:assert/strict';
import { TRIAL_WINDOW, canEnterTrial, trialStep, trialAccepts } from '../src/trials.js';

const hero = { active: true, dead: false, locked: false, state: 'free', level: 1, alt: 6 };
const trial = { hero: 'crabe', lv: 1, skills: ['fracas'] };

test('une épreuve exige le bon état, une altitude autorisée et aucune détection', () => {
  assert.equal(canEnterTrial(hero, trial), true);
  assert.equal(canEnterTrial({ ...hero, dead: true }, trial), false);
  assert.equal(canEnterTrial({ ...hero, state: 'wounded' }, trial), false);
  assert.equal(canEnterTrial({ ...hero, locked: true }, trial), false);
  assert.equal(canEnterTrial({ ...hero, level: 2, alt: 12 }, trial), false);
  assert.equal(canEnterTrial(hero, trial, { seenT: 0.1 }), false);
  assert.equal(canEnterTrial(hero, trial, { alSeen: 0.1 }), false);
});

test('la fenêtre démarre à 12 s, décompte en jeu et réussit uniquement avec le bon héros et pouvoir', () => {
  assert.equal(TRIAL_WINDOW, 12);
  let state = null;
  let r = trialStep(state, true, 0.1); state = r.state;
  assert.equal(r.started, true); assert.equal(state.remaining, 12);
  r = trialStep(state, true, 2); state = r.state;
  assert.equal(state.remaining, 10);
  assert.equal(trialAccepts(state, trial, 'crabe', 'fracas', true), true);
  assert.equal(trialAccepts(state, trial, 'crabe', 'eclair', true), false);
  assert.equal(trialAccepts(state, trial, 'murene', 'fracas', true), false);
  assert.equal(trialAccepts(state, trial, 'crabe', 'fracas', false), false);
});

test('sortir ou être détecté interrompt l’essai ; le délai expiré attend une sortie avant réarmement', () => {
  let state = trialStep(null, true, 0).state;
  let r = trialStep(state, true, 12);
  assert.equal(r.failed, true); assert.equal(r.state.awaitExit, true);
  r = trialStep(r.state, true, 1);
  assert.equal(r.started, false, 'pas de redémarrage en boucle tant que le héros reste dans la zone');
  r = trialStep(r.state, false, 0.1);
  assert.equal(r.state, null); assert.equal(r.interrupted, true);
  r = trialStep(null, true, 0);
  assert.equal(r.started, true, 'réarmement à la prochaine entrée');
  r = trialStep(r.state, false, 0.1);
  assert.equal(r.state, null);
});
