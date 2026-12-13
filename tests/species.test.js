import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SPECIES, SPECIES_KEYS, SHADOW_REF, RAIE_AMBIANCE_SCALE, castsGroundShadow, canAttack, fixedLevelOf, isSky, speciesByRole, colorOf } from '../src/species.js';
import { ENEMY_KINDS, NPC_KINDS } from '../src/level.js';

test('chaque espèce a un nom, un rôle connu, une taille positive et au moins une animation', () => {
  const roles = ['hero', 'guard', 'sonar', 'neutral'];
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

test('les rôles couvrent les 4 héros, les gardes, la méduse et les PNJ, sans manta (une seule raie)', () => {
  assert.deepEqual(speciesByRole('hero').map((s) => s.key), ['murene', 'crabe', 'calamar', 'seiche']);
  assert.equal(speciesByRole('guard').length, ENEMY_KINDS.length);
  for (const k of ENEMY_KINDS) assert.equal(SPECIES[k].role, 'guard', k);
  for (const k of NPC_KINDS) assert.equal(SPECIES[k].role, 'neutral', k);
  assert.equal(SPECIES.meduse.role, 'sonar');
  assert.equal(SPECIES.manta, undefined, 'la manta a disparu : une seule raie');
  assert.equal(SPECIES.raie.role, 'neutral');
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
  assert.equal(castsGroundShadow('manta'), false, 'espèce supprimée');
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

test('canAttack : gardes et PNJ neutres, ni les héros ni la méduse sonar', () => {
  for (const k of SPECIES_KEYS) assert.equal(canAttack(k), SPECIES[k].role === 'guard' || SPECIES[k].role === 'neutral', k);
  for (const k of ['baudroie', 'requin', 'homard', 'globe', 'baleine', 'tortue', 'raie', 'hippo', 'lampion']) assert.equal(canAttack(k), true, k);
  for (const k of ['murene', 'crabe', 'calamar', 'seiche', 'meduse', 'manta', 'inconnu']) assert.equal(canAttack(k), false, k);
});

test('toute espèce qui peut attaquer déclare Repos, Alerte et Attaque dans ses animations', () => {
  for (const k of SPECIES_KEYS.filter(canAttack)) {
    const ids = SPECIES[k].anims.map((a) => a.id);
    assert.ok(ids.includes('attack'), k + ' : attaque');
    assert.ok(ids.includes('idle'), k + ' : repos');
    assert.ok(k === 'globe' || ids.includes('alert') || ids.includes('swim'), k + ' : alerte ou nage');
    assert.equal(SPECIES[k].anims.find((a) => a.id === 'attack').attack, true, k);
  }
  for (const k of ['tortue', 'raie', 'hippo', 'lampion']) assert.ok(SPECIES[k].anims.some((a) => a.id === 'alert'), k + ' : alerte');
});

/** Corps de la fabrique d'une espèce dans creatures.js, en suivant une fabrique qui en délègue une autre (le Lampion est une baudroie). */
function makerSource(src, key) {
  const table = src.slice(src.indexOf('export const MAKERS = {'));
  const fn = new RegExp('\\b' + key + ': (make\\w+)').exec(table)[1];
  const at = src.indexOf('export function ' + fn + '(');
  const rest = src.slice(at + 10), end = rest.indexOf('\nexport function ');
  const body = end < 0 ? rest : rest.slice(0, end);
  const deleg = /return (make\w+)\(/.exec(body);
  return !/mouth/.test(body) && deleg ? makerSource(src, Object.keys(SPECIES).find((k) => new RegExp('\\b' + k + ': ' + deleg[1] + '\\b').test(table)) || key) : body;
}
test('toute espèce qui peut attaquer expose un repère mouth et accepte la pose d\'attaque dans update', () => {
  const src = readFileSync(new URL('../src/creatures.js', import.meta.url), 'utf8');
  for (const k of SPECIES_KEYS.filter(canAttack)) {
    const body = makerSource(src, k);
    assert.match(body, /\bmouth\b/, k + ' : repère mouth');
    assert.match(body, /update\(t, mv, \w+, atk\)/, k + ' : update(t, mv, flag, atk)');
  }
});

test('une seule raie : la manta a disparu, les raies d\'ambiance sont la raie agrandie', () => {
  assert.equal(SPECIES.manta, undefined);
  assert.equal(RAIE_AMBIANCE_SCALE, 1.5);
  const src = readFileSync(new URL('../src/creatures.js', import.meta.url), 'utf8');
  assert.ok(!/makeManta|manta:/.test(src), 'plus de code de manta dans creatures.js');
});
