/**
 * @file Tests des événements nommés, des scènes et des déclencheurs à événement (NIV18), format de niveau et validation.
 *
 * Rôle : verrouiller le nettoyage de `events`, `scenes` et du champ `ev` des déclencheurs, l'aller-retour de fichier et les avertissements event-orphan et scene-orphan.
 * Utilisé par : npm test.
 * Comment : node:test, level.js seul (pur).
 * Manipule : des niveaux normalisés.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../src/level.js';

const base = (extra = {}) => L.normalizeLevel({ half: 90, start: { x: -70, z: 0 }, objective: { x: 70, z: 0 }, objects: [], enemies: [], sonars: [], ...extra });
const codes = (v) => v.issues.map((i) => i.code);

test('une carte sans événement ni scène reste identique : aucun champ ajouté, texte de zone limité à 100', () => {
  const a = base({ triggers: [{ t: 'msg', x: 0, z: 0, r: 8, text: 'Bonjour' }] });
  assert.ok(!('events' in a) && !('scenes' in a), 'pas de champs vides');
  assert.ok(!('ev' in a.triggers[0]));
  assert.deepEqual(L.normalizeLevel(JSON.parse(JSON.stringify(a))), a, 'normaliser deux fois ne change rien');
  assert.equal(base({ triggers: [{ t: 'msg', x: 0, z: 0, r: 8, text: 'x'.repeat(130) }] }).triggers[0].text.length, 100);
});

test('déclencheur : champ ev de 16 caractères, caractères invalides refusés', () => {
  const t = (ev) => base({ triggers: [{ t: 'msg', x: 0, z: 0, r: 8, ev }] }).triggers[0];
  assert.equal(t('levier_B').ev, 'levier_B');
  assert.equal(t('abcdefghijklmnopqrstu').ev, 'abcdefghijklmnop', 'tronqué à 16');
  assert.equal(t('cages_ouvertes').ev, 'cages_ouvertes', 'les événements nommés par la mission 1 passent');
  assert.ok(!('ev' in t('a b')), 'espace refusé');
  assert.ok(!('ev' in t('')), 'vide ignoré');
  assert.ok(!('ev' in t('é')), 'accent refusé');
});

test('table events : 40 liaisons au plus, actions connues, paramètres bornés', () => {
  const many = Array.from({ length: 60 }, (_, i) => ({ ev: 'e' + i, do: 'cutcost' }));
  assert.equal(base({ events: many }).events.length, L.LIMITS.events);
  assert.equal(L.LIMITS.events, 40);
  const v = base({ events: [
    { ev: 'a', do: 'scene', id: 'A1' }, { ev: 'b', do: 'unlock', id: 'murene' }, { ev: 'c', do: 'unlock', id: 'inconnu' },
    { ev: 'd', do: 'open', id: 'herseB' }, { ev: 'e', do: 'cutcost' }, { ev: 'f', do: 'spawn', n: 7.4 },
    { ev: 'g', do: 'vision', grp: 'cour', f: 9, t: 500 }, { ev: 'h', do: 'danser' }, { ev: '', do: 'cutcost' }, { do: 'cutcost' }, 'n\'importe quoi',
  ] }).events;
  assert.deepEqual(v.map((b) => b.ev), ['a', 'b', 'd', 'e', 'f', 'g'], 'liaisons invalides écartées');
  assert.deepEqual(v[5], { ev: 'g', do: 'vision', grp: 'cour', f: 3, t: 120 });
  assert.equal(v[4].n, 7);
});

test('table scenes : 24 scènes au plus, 8 répliques chacune, 100 caractères nom compris, identifiants uniques', () => {
  const lines = Array.from({ length: 12 }, (_, i) => ({ who: 'seiche', text: 'ligne ' + i }));
  const s = base({ scenes: [{ id: 'A1', lines }, { id: 'A1', lines: [] }, { id: 'B 2', lines: [] }, { id: 'A2', lines: [{ who: 'murene', text: 'y'.repeat(150) }, { who: 'zzz', text: 'ok' }, { text: '' }] }] }).scenes;
  assert.deepEqual(s.map((x) => x.id), ['A1', 'A2'], 'doublon et identifiant invalide écartés');
  assert.equal(s[0].lines.length, L.LIMITS.lines); assert.equal(L.LIMITS.lines, 8);
  assert.equal(s[1].lines[0].text.length, 100 - 'Murène'.length - 2);
  assert.deepEqual(s[1].lines[1], { who: null, text: 'ok' }, 'locuteur inconnu : sans locuteur');
  assert.equal(s[1].lines.length, 2, 'réplique sans texte écartée');
  const many = Array.from({ length: 40 }, (_, i) => ({ id: 'S' + i, lines: [] }));
  assert.equal(base({ scenes: many }).scenes.length, 24);
});

test('aller-retour de fichier de tous les champs nouveaux', () => {
  const src = base({
    triggers: [{ t: 'msg', x: 5, z: 5, r: 8, text: 'Salut', ev: 'zone_A' }, { t: 'alarm', x: 9, z: 9, r: 5, ev: 'acte3' }],
    events: [{ ev: 'zone_A', do: 'scene', id: 'A1' }, { ev: 'acte3', do: 'cutcost' }, { ev: 'acte3', do: 'vision', grp: 'cour', f: 0.5, t: 20 }],
    scenes: [{ id: 'A1', lines: [{ who: 'seiche', text: 'Bonjour' }, { who: null, text: 'Un message' }] }],
  });
  const back = L.parseLevel(L.serializeLevel(src));
  assert.ok(!back.error, back.error);
  assert.deepEqual(back.level, src);
  assert.equal(back.level.version, undefined);
  assert.equal(back.level.v, 1, 'le format reste de version 1');
});

test('validation : événement sans scène ni action, scène sans événement', () => {
  const t = (ev) => ({ t: 'msg', x: 0, z: 0, r: 8, text: 'x', ev });
  assert.ok(codes(L.validateLevel(base({ triggers: [t('seul')] }))).includes('event-orphan'), 'zone dont l\'événement ne fait rien');
  const ok = base({ triggers: [t('un')], events: [{ ev: 'un', do: 'scene', id: 'S1' }], scenes: [{ id: 'S1', lines: [{ who: null, text: 'a' }] }] });
  const c = codes(L.validateLevel(ok)); assert.ok(!c.includes('event-orphan') && !c.includes('scene-orphan'), c.join());
  const cut = base({ triggers: [t('fin')], events: [{ ev: 'fin', do: 'cutcost' }] });
  assert.ok(!codes(L.validateLevel(cut)).includes('event-orphan'), 'une action suffit');
  const ghost = base({ triggers: [t('x1')], events: [{ ev: 'x1', do: 'scene', id: 'NOPE' }] });
  assert.ok(codes(L.validateLevel(ghost)).includes('event-orphan'), 'scène inexistante : l\'événement ne fait rien');
  const lonely = base({ scenes: [{ id: 'S9', lines: [{ who: null, text: 'a' }] }] });
  assert.ok(codes(L.validateLevel(lonely)).includes('scene-orphan'));
  const sys = base({ triggers: [t('secours')] });
  assert.ok(!codes(L.validateLevel(sys)).includes('event-orphan'), 'événement du jeu : pas orphelin');
});
