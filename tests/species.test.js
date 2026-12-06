import test from 'node:test';
import assert from 'node:assert/strict';
import { SPECIES, SPECIES_KEYS, SHADOW_REF, castsGroundShadow, fixedLevelOf, isSky, speciesByRole, colorOf } from '../src/species.js';
import { ENEMY_KINDS, NPC_KINDS } from '../src/level.js';

test('chaque espèce a un nom, un rôle connu, une taille positive et au moins une animation', () => {
  const roles = ['hero', 'guard', 'sonar', 'neutral', 'ambient'];
  for (const k of SPECIES_KEYS) {
    const s = SPECIES[k];
    assert.equal(s.key, k);
    assert.ok(s.label.length > 0, k);
    assert.ok(roles.includes(s.role), k);
    assert.ok(s.size > 0, k);
    assert.ok(s.anims.length > 0, k);
    for (const a of s.anims) assert.ok(a.id && a.label, k + ' ' + a.id);
  }
});

test('les rôles couvrent les 4 héros, les gardes, la méduse, les PNJ et la manta', () => {
  assert.deepEqual(speciesByRole('hero').map((s) => s.key), ['murene', 'crabe', 'calamar', 'seiche']);
  assert.equal(speciesByRole('guard').length, ENEMY_KINDS.length);
  for (const k of ENEMY_KINDS) assert.equal(SPECIES[k].role, 'guard', k);
  for (const k of NPC_KINDS) assert.equal(SPECIES[k].role, 'neutral', k);
  assert.equal(SPECIES.meduse.role, 'sonar');
  assert.equal(SPECIES.manta.role, 'ambient');
});

test('seule la baleine reste à un niveau imposé : le 4', () => {
  assert.equal(fixedLevelOf('baleine'), 4);
  for (const k of SPECIES_KEYS) if (k !== 'baleine') assert.equal(fixedLevelOf(k), null, k);
  assert.equal(fixedLevelOf('inconnu'), null);
});

test('ombre au sol agrandie : toute espèce plus grande que la raie', () => {
  assert.equal(SHADOW_REF, 'raie');
  for (const k of SPECIES_KEYS) assert.equal(castsGroundShadow(k), SPECIES[k].size > SPECIES.raie.size, k);
  assert.equal(castsGroundShadow('raie'), false);
  assert.equal(castsGroundShadow('baleine'), true);
  assert.equal(castsGroundShadow('manta'), true);
  assert.equal(castsGroundShadow('tortue'), false);
  assert.equal(castsGroundShadow('inconnu'), false);
});

test('couleur : gardes et sonar ont la leur, les autres retombent sur le blanc', () => {
  for (const k of speciesByRole('guard')) assert.match(colorOf(k.key), /^#[0-9a-f]{6}$/i, k.key);
  assert.match(colorOf('meduse'), /^#[0-9a-f]{6}$/i);
  assert.equal(colorOf('tortue'), '#ffffff');
  assert.equal(colorOf('inconnu'), '#ffffff');
});

test('seule la baleine vole au dessus des falaises', () => {
  assert.equal(isSky('baleine'), true);
  for (const k of SPECIES_KEYS) if (k !== 'baleine') assert.equal(isSky(k), false, k);
  assert.equal(isSky('inconnue'), false);
});
