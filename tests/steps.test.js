import test from 'node:test';
import assert from 'node:assert/strict';
import { STEPS, stepVisible, panelSteps, unlockedBy, systemLine } from '../src/steps.js';
import { normalizeLevel, serializeLevel, parseLevel, validateLevel, BUILTIN_LEVELS } from '../src/level.js';

const S = [
  { id: 'a', text: 'Récupérer la clé', done: 'cle' },
  { id: 'b', text: 'Libérer Murène', from: 'cle', done: 'mur' },
  { id: 'c', text: 'Libérer Crabe', done: 'lev' },
  { id: 'd', text: 'Rejoindre la cour', from: 'mur', done: 'cour' },
];

test('étapes : visibles quand from a eu lieu et done non ; deux étapes indépendantes en parallèle', () => {
  const f = new Set();
  assert.deepEqual(panelSteps(S, f).map((s) => s.id), ['c', 'a'], 'départ : clé et levier de Crabe, les plus récentes d\'abord');
  f.add('cle');
  assert.equal(stepVisible(S[0], f), false); assert.equal(stepVisible(S[1], f), true);
  assert.deepEqual(panelSteps(S, f).map((s) => s.id), ['c', 'b']);
  f.add('lev'); assert.deepEqual(panelSteps(S, f).map((s) => s.id), ['b'], 'Crabe d\'abord : Murène reste disponible');
  f.add('mur'); assert.deepEqual(panelSteps(S, f).map((s) => s.id), ['d']);
});

test('étapes : au plus trois au panneau, étapes rendues visibles par un événement', () => {
  const many = ['a', 'b', 'c', 'd', 'e'].map((k) => ({ id: k, text: 'Étape ' + k, done: 'x' + k }));
  assert.equal(panelSteps(many, new Set()).length, STEPS.panel);
  assert.deepEqual(unlockedBy(S, 'cle', new Set(['cle'])).map((s) => s.id), ['b']);
  assert.deepEqual(unlockedBy(S, '', new Set()).map((s) => s.id), ['a', 'c']);
});

test('ligne système : composée des textes, 100 caractères au plus, coupée aux étapes les plus utiles', () => {
  assert.equal(systemLine([S[1]]), 'Étape : Libérer Murène');
  assert.equal(systemLine([S[1], S[2]]), 'Étapes : Libérer Murène ; Libérer Crabe');
  const long = [{ text: 'a'.repeat(50) }, { text: 'b'.repeat(40) }, { text: 'c'.repeat(30) }];
  const l = systemLine(long); assert.ok(l.length <= STEPS.line); assert.ok(l.includes('aaaa') && !l.includes('cccc'));
  assert.equal(systemLine([]), '');
});

test('format : steps normalisé (24, 60 caractères), aller-retour, carte sans steps inchangée', () => {
  const base = BUILTIN_LEVELS.recif();
  const L = normalizeLevel({ ...base, steps: [...S, { id: 'x', text: 'z'.repeat(90), done: 'e' }, { id: 'a', text: 'doublon', done: 'e' }, { id: '', text: 'sans id', done: 'e' }, { id: 'y', text: '', done: 'e' }] });
  assert.equal(L.steps.length, 5); assert.equal(L.steps[4].text.length, STEPS.text);
  const R = /** @type {any} */ (parseLevel(serializeLevel(L)).level); assert.deepEqual(R.steps, L.steps);
  const many = normalizeLevel({ ...base, steps: Array.from({ length: 40 }, (_, i) => ({ id: 's' + i, text: 't', done: 'e' + i })) });
  assert.equal(many.steps.length, STEPS.max);
  assert.equal(normalizeLevel(base).steps, undefined);
});

test('validation : étape-événement inconnu signalé, mission 1 sans avertissement d\'étape', () => {
  const m = BUILTIN_LEVELS.bagne();
  assert.ok(m.steps.length === 21 && m.steps.every((s) => s.text.length <= STEPS.text));
  assert.ok(!validateLevel(normalizeLevel(m)).issues.some((i) => i.code === 'step-event-unknown'));
  const bad = normalizeLevel({ ...m, steps: [...m.steps, { id: 'z', text: 'Rien', done: 'jamais_emis' }] });
  assert.ok(validateLevel(bad).issues.some((i) => i.code === 'step-event-unknown'));
});
