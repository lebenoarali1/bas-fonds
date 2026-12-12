/**
 * @file Tests des cartes-titres et de la caméra guidée (SCN02) : durées, ordre des points, saut, file, format de niveau.
 *
 * Rôle : vérifie les règles pures de cinema.js et le nettoyage des champs `card` et `cam` d'une scène, des champs `all` et `hero` d'une zone de message.
 * Utilisé par : npm test.
 * Comment : node --test, sans navigateur.
 * Manipule : cinema.js, level.js.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { CINEMA, sceneKind, cardText, holdOf, sceneLength, cinemaStart, cinemaStep, createQueue, busy } from '../src/cinema.js';
import { emptyLevel, normalizeLevel } from '../src/level.js';

const card = { id: 'P0', card: true, lines: [{ who: 'avis', text: 'AVIS N° 4112' }] };
const cam = { id: 'P1', cam: [[-70, 68], [-59, 68], [-83, 68]], lines: [{ who: 'calamar', text: 'Un crayon ?' }] };

test('genre d\'une scène : carte, caméra guidée ou dialogue', () => {
  assert.equal(sceneKind(card), 'card'); assert.equal(sceneKind(cam), 'cam');
  assert.equal(sceneKind({ id: 'a', lines: [] }), 'talk'); assert.equal(sceneKind({ id: 'a', lines: [], cam: [] }), 'talk');
  assert.equal(cardText({ lines: [{ who: 'avis', text: 'a' }, { who: 'avis', text: 'b' }] }), 'a\nb');
});

test('carte-titre : 4 s à 0,2 s près, passable', () => {
  const c = cinemaStart(card, { x: 0, z: 0 }); let t = 0, done = false;
  while (!done && t < 10) { done = cinemaStep(c, 0.05).done; t += 0.05; }
  assert.ok(Math.abs(t - 4) <= 0.2, 'durée ' + t);
  const s = cinemaStart(card, { x: 0, z: 0 }); assert.equal(cinemaStep(s, 0.05).done, false); assert.equal(cinemaStep(s, 0.05, true).done, true, 'la touche de saut termine la carte');
});

test('caméra guidée : passe par chaque point dans l\'ordre, puis s\'arrête sur le dernier', () => {
  const c = cinemaStart(cam, { x: 0, z: 0 }), seg = CINEMA.travel + c.hold, seen = [];
  for (let t = 0; t < c.total + 1; t += 0.05) {
    const r = cinemaStep(c, 0.05); if (r.done) break;
    cam.cam.forEach((p, i) => { if (Math.hypot(r.cam.x - p[0], r.cam.z - p[1]) < 0.05 && !seen.includes(i)) seen.push(i); });
  }
  assert.deepEqual(seen, [0, 1, 2], 'chaque point atteint, dans l\'ordre');
  assert.ok(Math.abs(c.total - 3 * seg) < 1e-9);
  const d = cinemaStart(cam, { x: 0, z: 0 }); const end = cinemaStep(d, 1000); assert.equal(end.done, true); assert.deepEqual(end.cam, { x: -83, z: 68 });
});

test('la pause s\'allonge quand les répliques durent plus longtemps que la caméra', () => {
  assert.equal(holdOf(cam), CINEMA.hold);
  const long = { id: 'L', cam: [[0, 0]], lines: Array.from({ length: 6 }, () => ({ who: 'seiche', text: 'x'.repeat(70) })) };
  assert.ok(holdOf(long) > CINEMA.hold); assert.ok(sceneLength(long) >= 6 * 2.5, 'au moins la durée des répliques');
  assert.equal(sceneLength({ id: 't', lines: [] }), 0);
});

test('file des scènes figées', () => {
  const q = createQueue(); assert.equal(busy(q), false);
  q.list.push(card); assert.equal(busy(q), true); q.list.length = 0; q.cur = cinemaStart(card, { x: 0, z: 0 }); assert.equal(busy(q), true);
});

test('format : card et cam facultatifs, omis quand vides, aller-retour stable', () => {
  const L = emptyLevel('t'); L.half = 90;
  L.scenes = [card, cam, { id: 'Z', lines: [], cam: [[500, -500]] }, { id: 'Y', lines: [], cam: [[1, 2], [3, 4], [5, 6], [7, 8], [9, 10], [11, 12], [13, 14]] }, { id: 'T', lines: [{ who: 'seiche', text: 'a' }], card: false, cam: [] }];
  const n = normalizeLevel(L), by = (id) => n.scenes.find((s) => s.id === id);
  assert.equal(by('P0').card, true); assert.ok(!('cam' in by('P0')));
  assert.deepEqual(by('P1').cam, [[-70, 68], [-59, 68], [-83, 68]]);
  assert.deepEqual(by('Z').cam, [[90, -90]], 'point ramené dans la carte');
  assert.equal(by('Y').cam.length, 6, 'six points au plus');
  assert.ok(!('card' in by('T')) && !('cam' in by('T')), 'omis quand vide');
  assert.deepEqual(normalizeLevel(JSON.parse(JSON.stringify(n))), n, 'normaliser deux fois ne change rien');
});

test('zone de message : `all` (toute l\'équipe) et `hero` (un seul héros) facultatifs', () => {
  const L = emptyLevel('t');
  L.triggers = [{ t: 'msg', x: 0, z: 0, r: 8, text: '', ev: 'a', all: true }, { t: 'msg', x: 1, z: 1, r: 8, text: '', ev: 'b', hero: 'seiche' }, { t: 'msg', x: 2, z: 2, r: 8, text: 'x', hero: 'poulpe', all: false }, { t: 'alarm', x: 3, z: 3, r: 5, all: true, hero: 'crabe' }];
  const t = normalizeLevel(L).triggers;
  assert.equal(t[0].all, true); assert.ok(!('hero' in t[0])); assert.equal(t[1].hero, 'seiche'); assert.ok(!('all' in t[1]));
  assert.ok(!('all' in t[2]) && !('hero' in t[2]), 'héros inconnu et drapeau faux omis');
  assert.ok(!('all' in t[3]) && !('hero' in t[3]), 'réservés aux zones de message, de victoire et de piège');
  assert.deepEqual(normalizeLevel(JSON.parse(JSON.stringify(normalizeLevel(L)))), normalizeLevel(L));
});
