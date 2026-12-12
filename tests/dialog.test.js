/**
 * @file Tests des dialogues (SCN01) : nettoyage des répliques, durée, file d'attente, ordre d'affichage.
 *
 * Rôle : verrouiller les règles pures de dialog.js avec les valeurs de la spécification (100 caractères, 6 en file, 2,5 s plus 0,06 s par caractère).
 * Utilisé par : npm test.
 * Comment : node:test, sans DOM.
 * Manipule : des répliques `{who, text}`.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { DIALOG, SPEAKERS, SPEAKER_IDS, cleanLine, lineChars, lineDuration, createDialog } from '../src/dialog.js';

test('locuteurs : les quatre héros, Lampion, Garde et Avis, chacun sa couleur et son initiale', () => {
  assert.deepEqual(SPEAKER_IDS, ['murene', 'crabe', 'calamar', 'seiche', 'lampion', 'garde', 'avis']);
  const colors = SPEAKER_IDS.map((k) => SPEAKERS[k].css);
  assert.equal(new Set(colors).size, colors.length, 'une couleur par locuteur');
  for (const k of SPEAKER_IDS) assert.ok(SPEAKERS[k].ini.length === 1 && SPEAKERS[k].name.length > 2);
});

test('nettoyage : réplique de 101 caractères tronquée à 100 (nom compris), locuteur inconnu ignoré', () => {
  assert.equal(cleanLine({ who: null, text: 'x'.repeat(101) }).text.length, 100, 'sans locuteur : 100');
  const c = cleanLine({ who: 'seiche', text: 'x'.repeat(101) });
  assert.equal(lineChars(c.who, c.text), 100, 'nom compris : 100 en tout');
  assert.equal(c.text.length, 100 - 'Seiche'.length - 2);
  assert.deepEqual(cleanLine({ who: 'inconnu', text: 'Bonjour' }), { who: null, text: 'Bonjour' });
  assert.equal(cleanLine({ who: 'crabe', text: '   ' }), null, 'sans texte : rien');
  assert.equal(cleanLine(null), null);
  assert.equal(cleanLine({ who: 'crabe', text: 'a\n  b\tc' }).text, 'a b c', 'une seule ligne');
});

test('durée : 2,5 s plus 0,06 s par caractère affiché', () => {
  assert.equal(lineDuration({ who: null, text: '' }), DIALOG.base);
  assert.ok(Math.abs(lineDuration({ who: null, text: 'x'.repeat(50) }) - (2.5 + 0.06 * 50)) < 1e-9);
  assert.ok(Math.abs(lineDuration({ who: 'murene', text: 'x'.repeat(10) }) - (2.5 + 0.06 * (6 + 2 + 10))) < 1e-9, 'le nom compte');
});

test('file : trois répliques s\'affichent dans l\'ordre, chacune le temps prévu', () => {
  const d = createDialog();
  const lines = [{ who: 'seiche', text: 'Un' }, { who: 'crabe', text: 'Deux' }, { who: null, text: 'Trois' }];
  assert.equal(d.push(lines), 3);
  assert.equal(d.step(0).text, 'Un');
  const t1 = lineDuration(lines[0]);
  assert.equal(d.step(t1 - 0.01).text, 'Un', 'toujours la première juste avant la fin');
  assert.equal(d.step(0.02).text, 'Deux');
  assert.equal(d.step(lineDuration(lines[1]) + 0.01).text, 'Trois');
  assert.equal(d.step(lineDuration(lines[2]) + 0.01), null, 'plus rien à dire');
  assert.deepEqual(d.shown.map((l) => l.text), ['Un', 'Deux', 'Trois']);
});

test('file : 6 au plus, le surplus attend dans le débordement et rien n\'est perdu dans l\'ordre', () => {
  const d = createDialog();
  const lines = Array.from({ length: 8 }, (_, i) => ({ who: null, text: 'ligne ' + i }));
  assert.equal(d.push(lines), 8, 'huit répliques, toutes gardées');
  assert.equal(d.pending, 8);
  let guard = 0; while ((d.step(100) || d.pending) && guard++ < 50);
  assert.deepEqual(d.shown.map((l) => l.text), lines.map((l) => l.text));
  const e = createDialog(); const many = Array.from({ length: 40 }, (_, i) => ({ who: null, text: '' + i }));
  assert.equal(e.push(many), DIALOG.queue + DIALOG.overflow, 'au delà du débordement, les répliques sont perdues');
});

test('file : une scène poussée pendant qu\'une autre joue passe après elle', () => {
  const d = createDialog();
  d.push([{ who: null, text: 'a' }]); d.step(0);
  d.push([{ who: null, text: 'b' }]);
  assert.equal(d.current.text, 'a');
  d.step(100); assert.equal(d.current.text, 'b');
  d.clear(); assert.equal(d.step(1), null);
});
