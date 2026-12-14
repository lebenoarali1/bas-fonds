import test from 'node:test';
import assert from 'node:assert/strict';
import { ACTIONS, defaultMap, mergeMap, matchAction, rebind, tokenOf, labelOf, describe, byKeyAction } from '../src/keymap.js';

test('touches par défaut', () => {
  const m = defaultMap();
  assert.equal(matchAction(m, { code: 'Space', key: ' ' }), 'climb');
  assert.equal(matchAction(m, { code: 'KeyB', key: 'b' }), 'dive');
  assert.equal(matchAction(m, { code: 'Digit0', key: 'à' }), 'pause'); // AZERTY : la touche 0 donne "à" sans majuscule
  assert.equal(matchAction(m, { code: 'Digit3', key: '"' }), 'speed3');
  assert.equal(matchAction(m, { code: 'Digit6', key: '-' }), 'zoomOut'); // AZERTY : le moins est sur la touche 6
  assert.equal(matchAction(m, { code: 'Equal', key: '=' }), 'zoomIn');
  assert.equal(matchAction(m, { code: 'Equal', key: '+' }), 'zoomIn');
  assert.equal(matchAction(m, { code: 'KeyQ', key: 'a' }), null);
});

test('chaque action a au moins une touche et il n\'y a pas de doublon', () => {
  const seen = new Map();
  for (const a of ACTIONS) {
    assert.ok(a.def.length >= 1, a.id);
    for (const t of a.def) { assert.ok(!seen.has(t), t + ' utilisé par ' + seen.get(t) + ' et ' + a.id); seen.set(t, a.id); }
  }
});

test('réaffectation : la touche est retirée de l\'ancienne action', () => {
  const m = defaultMap();
  const r = rebind(m, 'dive', 'code:Space');
  assert.deepEqual(r.displaced, ['climb']);
  assert.deepEqual(r.map.dive, ['code:Space']);
  assert.deepEqual(r.map.climb, []);
  assert.equal(matchAction(r.map, { code: 'Space', key: ' ' }), 'dive');
  assert.deepEqual(m.climb, ['code:Space']); // l'original n'est pas modifié
});

test('réglages enregistrés : valeurs invalides ignorées', () => {
  const m = mergeMap({ climb: ['code:KeyX'], dive: 'oups', inconnu: ['code:KeyZ'], pause: [42] });
  assert.deepEqual(m.climb, ['code:KeyX']);
  assert.deepEqual(m.dive, ['code:KeyB']);
  assert.deepEqual(m.pause, ['code:Digit0', 'code:Numpad0']);
  assert.equal(m.inconnu, undefined);
  assert.deepEqual(mergeMap(null), defaultMap());
});

test('libellés', () => {
  assert.equal(labelOf('code:Space'), 'Espace');
  assert.equal(labelOf('code:KeyB'), 'B');
  assert.equal(labelOf('code:Digit2'), '2');
  assert.equal(labelOf('code:Numpad1'), 'Pavé 1');
  assert.equal(labelOf('key:-'), 'moins');
  assert.equal(labelOf('code:F3'), 'F3');
  assert.equal(describe(defaultMap(), 'pause'), '0 ou Pavé 0');
});

test('la touche J relit le dernier dialogue sans conflit avec H', () => {
  const m = defaultMap();
  assert.equal(matchAction(m, { code: 'KeyJ', key: 'j' }), 'lastDialog');
  assert.equal(matchAction(m, { code: 'KeyH', key: 'h' }), 'highlight');
  const r = rebind(m, 'lastDialog', 'code:KeyK');
  assert.equal(matchAction(r.map, { code: 'KeyK', key: 'k' }), 'lastDialog');
  assert.equal(matchAction(r.map, { code: 'KeyJ', key: 'j' }), null);
});
test('capture : le zoom se lie à la touche tapée, le reste à la position', () => {
  assert.equal(byKeyAction('zoomIn'), true);
  assert.equal(byKeyAction('climb'), false);
  assert.equal(tokenOf({ code: 'Digit6', key: '-' }, true), 'key:-');
  assert.equal(tokenOf({ code: 'KeyW', key: 'z' }, false), 'code:KeyW');
});

test('la touche H bascule les contours des PNJ et ne touche aucune autre action', () => {
  const m = defaultMap();
  assert.equal(matchAction(m, { code: 'KeyH', key: 'h' }), 'highlight');
  const a = ACTIONS.find((x) => x.id === 'highlight');
  assert.ok(a); assert.equal(a.group, 'Aide au jeu'); assert.deepEqual(a.def, ['code:KeyH']);
  const r = rebind(m, 'highlight', 'code:KeyK');
  assert.equal(matchAction(r.map, { code: 'KeyK', key: 'k' }), 'highlight');
  assert.equal(matchAction(r.map, { code: 'KeyH', key: 'h' }), null);
  assert.equal(matchAction(r.map, { code: 'KeyJ', key: 'j' }), 'lastDialog');
  assert.deepEqual(r.displaced, []);
});
