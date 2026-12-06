/**
 * @file Tests du plan de carte (plan.js) : conversion des positions en pixels et taille de l'image.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planCoords, planSize } from '../src/plan.js';

test('le centre de la carte est au centre de la zone de dessin', () => {
  assert.deepEqual(planCoords(0, 0, 90, 1000), [500, 500]);
  assert.deepEqual(planCoords(0, 0, 90, 1000, 28, 72), [528, 572]);
});

test('les bords de la carte tombent sur les bords de la zone', () => {
  assert.deepEqual(planCoords(-90, -90, 90, 1000), [0, 0]);
  assert.deepEqual(planCoords(90, 90, 90, 1000), [1000, 1000]);
  assert.deepEqual(planCoords(45, -45, 90, 800), [600, 200]);
});

test('x va vers la droite et z vers le bas', () => {
  const [a] = planCoords(10, 0, 90, 900), [b] = planCoords(-10, 0, 90, 900);
  assert.ok(a > b);
  const [, c] = planCoords(0, 10, 90, 900), [, d] = planCoords(0, -10, 90, 900);
  assert.ok(c > d);
});

test('l\'image est plus grande que la carte : marges, titre et légende', () => {
  const { w, h } = planSize(1000);
  assert.ok(w > 1000 && h > w);
});
