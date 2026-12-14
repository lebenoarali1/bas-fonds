/**
 * @file Tests des scénarios de la mission 1 du panneau Debug (DBG08) : tous répondent PASS sous Node, chacun écrit son résultat attendu.
 *
 * Rôle : les scénarios sont des fonctions pures ; ce test les lance sans navigateur avec des héros de test qui reprennent les valeurs de main.js
 * (vitesse et altitude maximale), et vérifie qu'un scénario détecte bien une règle cassée.
 * Utilisé par : npm test.
 * Comment : node --test.
 * Manipule : scenarios1.js.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mission1Scenarios, routeClearance } from '../src/scenarios1.js';
import { bagne } from '../src/level.js';
import { BAGNE_ROUTE } from '../src/mission1.js';

/** Héros de main.js : identifiant, vitesse en m/s, altitude maximale. */
const HEROES = [
  { id: 'murene', speed: 4.0, lvMax: 4 }, { id: 'crabe', speed: 2.6, lvMax: 1 }, { id: 'calamar', speed: 3.6, lvMax: 3 }, { id: 'seiche', speed: 3.4, lvMax: 2 },
];

test('onze scénarios de la mission 1, chacun avec un résultat attendu écrit', () => {
  const list = mission1Scenarios(HEROES);
  assert.equal(list.length, 11);
  list.forEach(([name, fn, want]) => { assert.match(name, /^Mission 1 : /); assert.equal(typeof fn, 'function'); assert.ok(want.length > 40, 'résultat attendu de « ' + name + ' »'); assert.ok(!/[—…]/.test(name + want)); });
});

test('tous les scénarios de la mission 1 répondent PASS', () => {
  for (const [name, fn] of mission1Scenarios(HEROES)) { const r = fn(); assert.equal(r.status, 'pass', name + ' : ' + r.detail); assert.ok(r.detail.length > 10, name); assert.ok(!/[—…]/.test(r.detail), name); }
});

test('un héros de test qui monte trop haut fait échouer les murs de 28 m et la traversée', () => {
  const bad = HEROES.map((h) => (h.id === 'calamar' ? { ...h, lvMax: 5 } : h)), list = mission1Scenarios(bad);
  const names = list.filter(([, fn]) => fn().status === 'fail').map(([n]) => n);
  assert.deepEqual(names, ['Mission 1 : murs de 9 m, 12 m et 28 m et altitude', 'Mission 1 : traversée de la cour, voie basse et voie haute']);
});

test('la marge du tracé praticable est positive, celle d\'un tracé qui coupe un mur est négative', () => {
  const L = bagne();
  assert.ok(routeClearance(L, BAGNE_ROUTE) >= 0.9);
  assert.ok(routeClearance(L, [[-40, 46], [-20, 20], [26, -22.5]]) < 0);
});
