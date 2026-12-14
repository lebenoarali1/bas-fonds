import test from 'node:test';
import assert from 'node:assert/strict';
import { PARCHEMIN, cleanScrollTitle, cleanScrollText, scrollEvent, canCollectScroll, resolveScrollKeys } from '../src/tutorials.js';
import { defaultMap, describe } from '../src/keymap.js';

test('titres et textes de parchemin sont normalisés et plafonnés', () => {
  assert.equal(cleanScrollTitle('  Guide  \n du jeu  '), 'Guide du jeu');
  assert.equal(cleanScrollTitle('x'.repeat(60)).length, 30);
  assert.equal(cleanScrollText(' a   b\r\n\r\n c '), 'a b\n\n c');
  assert.equal(cleanScrollText('x'.repeat(320)).length, 280);
  assert.equal(PARCHEMIN.max, 8);
  assert.equal(PARCHEMIN.maxTitle, 30);
  assert.equal(PARCHEMIN.maxChars, 280);
  assert.equal(PARCHEMIN.reach, 2);
  assert.equal(scrollEvent('ordres'), 'parchemin_ordres');
  assert.equal(scrollEvent('abcdef').length, 16);
});

test('un parchemin est ramassé au contact par tout héros libre et une seule fois', () => {
  const free = { active: true, dead: false, locked: false, state: 'free' };
  assert.equal(canCollectScroll(free, 2), true);
  assert.equal(canCollectScroll(free, 2.01), false);
  assert.equal(canCollectScroll(free, 1.5, true), false);
  assert.equal(canCollectScroll({ ...free, locked: true }, 0.5), false);
  assert.equal(canCollectScroll({ ...free, dead: true }, 0.5), false);
  assert.equal(canCollectScroll({ ...free, state: 'wounded' }, 0.5), false);
  assert.equal(canCollectScroll({ ...free, active: false }, 0.5), false);
});

test('les marqueurs de touche sont remplacés par les affectations courantes', () => {
  const keymap = defaultMap();
  const text = resolveScrollKeys('Utilise {touche:skill}, puis {touche:pause}.', keymap, describe);
  assert.ok(text.includes(describe(keymap, 'skill')));
  assert.ok(text.includes(describe(keymap, 'pause')));
  assert.ok(!text.includes('{touche:'));
});
