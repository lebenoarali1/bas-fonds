import test from 'node:test';
import assert from 'node:assert/strict';
import { TRAITS, COLOR_RE, ENEMY_ROLES, defaultEnemy, isEnemy, traitsOf, clampTrait, cleanTraits, cleanChars, loadChars, saveChars, sameTraits, accentOf } from '../src/chars.js';
import { SPECIES, SPECIES_KEYS } from '../src/species.js';

/** Lumière HSL (0 à 1) d'une couleur '#rrggbb'. */
const lightness = (hex) => { const v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255); return (Math.max(...v) + Math.min(...v)) / 2; };
/** Installe un faux localStorage le temps d'un test. */
const withStorage = (fn) => { const mem = new Map(), old = globalThis.localStorage; /** @type {any} */ (globalThis).localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => { mem.set(k, String(v)); }, removeItem: (k) => { mem.delete(k); } }; try { return fn(mem); } finally { /** @type {any} */ (globalThis).localStorage = old; } };

test('chaque espèce a une couleur d\'origine valide', () => {
  SPECIES_KEYS.forEach((k) => assert.match(SPECIES[k].base, COLOR_RE, k));
});

test('caractéristiques réglables selon le rôle', () => {
  assert.deepEqual(traitsOf('murene'), ['color', 'speed', 'size', 'lvMax']);
  assert.deepEqual(traitsOf('requin'), ['color', 'speed', 'vision', 'size', 'enemy']);
  assert.deepEqual(traitsOf('globe'), ['color', 'vision', 'size', 'enemy'], 'le poisson-globe est immobile : pas de vitesse');
  assert.deepEqual(traitsOf('meduse'), ['color', 'size', 'enemy']); assert.deepEqual(traitsOf('tortue'), ['color', 'size', 'enemy']); assert.deepEqual(traitsOf('manta'), [], 'la manta n\'existe plus : une seule raie');
  assert.deepEqual(traitsOf('inconnu'), []);
});

test('une valeur est bornée et arrondie au pas, un texte non numérique est refusé', () => {
  assert.equal(clampTrait('speed', 99), TRAITS.speed.max); assert.equal(clampTrait('speed', -3), TRAITS.speed.min);
  assert.equal(clampTrait('speed', 3.04), 3); assert.equal(clampTrait('speed', '3.26'), 3.3);
  assert.equal(clampTrait('size', 1.012), 1); assert.equal(clampTrait('lvMax', 2.6), 3); assert.equal(clampTrait('lvMax', 9), 4);
  for (const v of ['', 'abc', NaN, Infinity, null, undefined, {}]) assert.equal(clampTrait('speed', v), null, String(v));
  assert.equal(clampTrait('vitesse', 3), null);
});

test('les réglages d\'une espèce sont nettoyés : rôle, bornes, couleur', () => {
  const c = cleanTraits('murene', { color: '#FFAA00', speed: 50, size: 1.2, lvMax: 3, vision: 1.5, junk: 1 });
  assert.deepEqual(c, { color: '#ffaa00', speed: 8, size: 1.2, lvMax: 3 }, 'la vision n\'existe pas pour un héros');
  assert.deepEqual(cleanTraits('requin', { color: 'rouge', speed: '2', vision: 1.5, lvMax: 3 }), { speed: 2, vision: 1.5 });
  // la case Ennemi : seulement un booléen, et seulement si elle diffère de la valeur d'origine
  assert.deepEqual(cleanTraits('requin', { enemy: false }), { enemy: false }); assert.deepEqual(cleanTraits('requin', { enemy: true }), {});
  assert.deepEqual(cleanTraits('tortue', { enemy: true }), { enemy: true }); assert.deepEqual(cleanTraits('tortue', { enemy: false }), {});
  assert.deepEqual(cleanTraits('requin', { enemy: 'non' }), {}); assert.deepEqual(cleanTraits('murene', { enemy: true }), {}); assert.deepEqual(cleanTraits('manta', { enemy: true }), {});
  assert.deepEqual(cleanTraits('globe', { speed: 3 }), {});
  assert.deepEqual(cleanTraits('murene', null), {}); assert.deepEqual(cleanTraits('murene', 'x'), {});
});

test('tous les réglages : espèces inconnues et réglages vides retirés', () => {
  assert.deepEqual(cleanChars({ crabe: { speed: 3 }, fantome: { speed: 3 }, raie: {}, tortue: { color: '#00ff00', speed: 9 } }), { crabe: { speed: 3 }, tortue: { color: '#00ff00' } });
  assert.deepEqual(cleanChars(null), {}); assert.deepEqual(cleanChars([1, 2]), {}); assert.deepEqual(cleanChars('x'), {});
});

test('enregistrer puis relire redonne les mêmes réglages, un contenu abîmé est ignoré', () => withStorage((mem) => {
  assert.deepEqual(loadChars(), {});
  assert.equal(saveChars({ calamar: { color: '#112233', speed: 4.4, size: 1.3, lvMax: 2 }, baudroie: { vision: 0.5 } }), true);
  assert.deepEqual(loadChars(), { calamar: { color: '#112233', speed: 4.4, size: 1.3, lvMax: 2 }, baudroie: { vision: 0.5 } });
  mem.set('sls.chars', '{pas du json'); assert.deepEqual(loadChars(), {});
  mem.set('sls.chars', JSON.stringify({ crabe: { speed: 1000 }, zzz: { color: '#ffffff' } })); assert.deepEqual(loadChars(), { crabe: { speed: 8 } });
}));

test('stockage refusé : rien ne casse', () => {
  const old = globalThis.localStorage; /** @type {any} */ (globalThis).localStorage = { getItem() { throw new Error('non'); }, setItem() { throw new Error('non'); }, removeItem() {} };
  try { assert.deepEqual(loadChars(), {}); assert.equal(saveChars({ crabe: { speed: 3 } }), false); } finally { /** @type {any} */ (globalThis).localStorage = old; }
});

test('deux jeux de réglages se comparent sans tenir compte de l\'ordre', () => {
  assert.ok(sameTraits({ speed: 3, size: 1.1 }, { size: 1.1, speed: 3 })); assert.ok(sameTraits(undefined, {})); assert.ok(!sameTraits({ speed: 3 }, {}));
});

test('couleur d\'accent : éclaircie si sombre, intacte si claire, blanche si invalide', () => {
  assert.equal(accentOf('#ffd166'), '#ffd166'); assert.equal(accentOf('#FFD166'), '#ffd166');
  ['#000000', '#101010', '#2d2540', '#0a1a6a', '#6b0000'].forEach((c) => { const a = accentOf(c); assert.match(a, COLOR_RE, c); assert.ok(lightness(a) >= 0.54, c + ' devient ' + a); });
  assert.equal(accentOf('rouge'), '#ffffff');
  assert.ok(accentOf('#6b0000').slice(1, 3) > accentOf('#6b0000').slice(3, 5), 'la teinte rouge est conservée');
});

test('la case Ennemi : valeur d\'origine par rôle, réglage explicite prioritaire', () => {
  assert.deepEqual(ENEMY_ROLES, ['guard', 'sonar', 'neutral']);
  ['baudroie', 'requin', 'homard', 'globe', 'baleine', 'meduse'].forEach((k) => assert.equal(defaultEnemy(k), true, k));
  ['tortue', 'raie', 'hippo', 'manta', 'murene', 'crabe', 'inconnu'].forEach((k) => assert.equal(defaultEnemy(k), false, k));
  assert.equal(isEnemy('requin'), true); assert.equal(isEnemy('tortue'), false);
  assert.equal(isEnemy('requin', { requin: { enemy: false } }), false);
  assert.equal(isEnemy('tortue', { tortue: { enemy: true } }), true);
  assert.equal(isEnemy('tortue', { requin: { enemy: false } }), false, 'un autre réglage ne compte pas');
  assert.equal(isEnemy('manta', { manta: { enemy: true } }), false, 'une ancienne clé manta n\'est jamais ennemie');
  assert.equal(isEnemy('murene', { murene: { enemy: true } }), false, 'un héros non plus');
});

test('un fichier de réglages qui contient l\'ancienne clé manta est chargé sans erreur, la clé est ignorée', () => {
  const raw = { manta: { color: '#112233', size: 1.2, enemy: true }, raie: { color: '#445566', size: 1.1 } };
  const out = cleanChars(raw);
  assert.equal(out.manta, undefined);
  assert.deepEqual(out.raie, { color: '#445566', size: 1.1 });
  withStorage((mem) => { mem.set('sls.chars', JSON.stringify(raw)); assert.doesNotThrow(() => loadChars()); });
});
