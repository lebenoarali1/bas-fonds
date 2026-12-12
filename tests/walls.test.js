import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../src/level.js';

/** Carte carrée de 90 m de demi côté sans objet ni garde, départ à gauche, objectif à droite, plus les murs donnés. */
function mapWith(walls, extra = {}) {
  const b = L.normalizeLevel({ half: 90, start: { x: -70, z: 0 }, objective: { x: 70, z: 0 }, objects: walls, enemies: [], sonars: [], ...extra });
  b.objects = L.normalizeLevel({ ...b, objects: walls }).objects; return b;
}
const wall = (ax, az, bx, bz, w = 8, h = 12) => ({ t: 'wall', ax, az, bx, bz, w, h });
const codes = (v) => v.issues.map((i) => i.code);

test('blocksAt : 7 m bloque le niveau 0, 12 et 16 m les niveaux 0 et 1, 28 et 32 m les niveaux 0 à 3', () => {
  const lv = (top) => [0, 1, 2, 3, 4].filter((n) => L.blocksAt({ top }, n));
  assert.deepEqual(lv(7), [0]);
  assert.deepEqual(lv(12), [0, 1]);
  assert.deepEqual(lv(16), [0, 1]);
  assert.deepEqual(lv(28), [0, 1, 2, 3]);
  assert.deepEqual(lv(32), [0, 1, 2, 3]);
  assert.deepEqual(lv(32.6), [0, 1, 2, 3, 4], 'seuil de 32,5 m pour le niveau 4');
});

test('objet mur : normalisation, limites, aller-retour sérialisé', () => {
  const lv = mapWith([wall(0, -40, 0, 40, 99, 99), wall(10, 10, 10, 10.2), { t: 'wall', ax: 'a' }]);
  assert.equal(lv.objects.length, 1, 'mur de longueur nulle et mur sans données écartés');
  const w = lv.objects[0];
  assert.equal(w.w, 12); assert.equal(w.h, 32); assert.equal(w.x, 0); assert.equal(w.z, 0);
  const back = L.parseLevel(L.serializeLevel(lv));
  assert.equal(back.error, null);
  assert.deepEqual(back.level.objects, lv.objects);
  const thin = mapWith([wall(0, 0, 10, 0, 0.1, 0.1)]).objects[0]; assert.equal(thin.w, 2); assert.equal(thin.h, 2);
});

test('un mur compte pour un objet sur les 160', () => {
  const many = Array.from({ length: 200 }, (_, i) => wall(-80, -80 + i * 0.5, -70, -80 + i * 0.5, 2, 3));
  assert.equal(mapWith(many).objects.length, L.LIMITS.objects);
});

test('porte de 2 m entre deux murs : avertissement wall-gap ; porte de 6 m : aucun', () => {
  const close = L.validateLevel(mapWith([wall(0, -90, 0, -1, 8), wall(0, 9, 0, 90, 8)]));
  assert.ok(codes(close).includes('wall-gap'), JSON.stringify(close.issues));
  const wide = L.validateLevel(mapWith([wall(0, -90, 0, -7, 8), wall(0, 7, 0, 90, 8)]));
  assert.ok(!codes(wide).includes('wall-gap'), JSON.stringify(wide.issues));
  assert.ok(!codes(wide).includes('unreachable'));
});

test('mur sur le départ ou hors de la carte : erreur wall-out', () => {
  assert.ok(codes(L.validateLevel(mapWith([wall(-70, -20, -70, 20)]))).includes('wall-out'));
  assert.ok(codes(L.validateLevel(mapWith([wall(0, -95, 0, 20)]))).includes('wall-out'));
  assert.ok(!codes(L.validateLevel(mapWith([wall(0, -90, 0, -7)]))).includes('wall-out'));
});

test('toutes portes fermées : la carte est refusée (unreachable)', () => {
  const v = L.validateLevel(mapWith([wall(0, -90, 0, 90, 8)]));
  assert.ok(v.errors > 0 && codes(v).includes('unreachable'), JSON.stringify(v.issues));
});

test('patrouille qui traverse un mur : avertissement patrol-through-rock', () => {
  const lv = mapWith([wall(0, -90, 0, -7, 8)], { enemies: [{ k: 'baudroie', pts: [[-20, -40], [20, -40]], lv: 0 }] });
  assert.ok(codes(L.validateLevel(lv)).includes('patrol-through-rock'));
  const lv1 = mapWith([wall(0, -90, 0, -7, 8)], { enemies: [{ k: 'baudroie', pts: [[-20, 40], [20, 40]], lv: 0 }] });
  assert.ok(!codes(L.validateLevel(lv1)).includes('patrol-through-rock'));
});

test('capsule : distance, repoussement, segment', () => {
  const o = L.obstaclesOf(mapWith([wall(0, -20, 0, 20, 8)]))[0];
  assert.equal(o.r, 4); assert.equal(o.t, 'wall');
  assert.ok(Math.abs(L.obsDist(o, 3, 0) - 3) < 1e-9);
  assert.ok(Math.abs(L.obsDist(o, 0, 30) - 10) < 1e-9, 'au delà du bout : distance au bout');
  const p = L.pushOut(o, 3, 0, 0.8); assert.ok(Math.abs(p[0] - 4.8) < 1e-9 && Math.abs(p[1]) < 1e-9);
  assert.equal(L.pushOut(o, 6, 0, 0.8), null);
  assert.ok(L.obsHitsSeg(o, -10, 0, 10, 0));
  assert.ok(!L.obsHitsSeg(o, -10, 30, 10, 30));
});

test('survol : plancher de niveau au dessus d\'un mur de 12 m, descente suspendue puis libre', () => {
  const obs = L.obstaclesOf(mapWith([wall(0, -20, 0, 20, 8, 12)]));
  assert.equal(L.levelFloor(obs, 0, 0, 16, 0.8), 2, 'au niveau 2 au dessus du mur : ne descend pas sous 2');
  assert.equal(L.levelFloor(obs, 0, 0, 8, 0.8), 0, 'au niveau 1, le mur le repousse : pas de plancher');
  assert.equal(L.levelFloor(obs, 20, 0, 16, 0.8), 0, 'hors du mur, la descente reprend');
});

test('vision : un mur de 12 m coupe la vue d\'un garde de niveau 0, pas celle d\'un garde de niveau 2 ; un héros plus haut que le mur reste visible', () => {
  const obs = L.obstaclesOf(mapWith([wall(0, -20, 0, 20, 8, 12)]));
  assert.ok(L.wallBlocksView(obs, -10, 0, 0, 10, 0, 0), 'garde niveau 0, héros niveau 0 : coupé');
  assert.ok(!L.wallBlocksView(obs, -10, 0, 2, 10, 0, 0), 'garde niveau 2 voit par dessus');
  assert.ok(!L.wallBlocksView(obs, -10, 0, 0, 10, 0, 2), 'héros au niveau 2 reste visible');
  assert.ok(L.wallBlocksView(obs, -10, 0, 1, 10, 0, 1), 'garde et héros au niveau 1 : coupé');
  assert.ok(!L.wallBlocksView(obs, -10, 30, 0, 10, 30, 0), 'segment qui ne croise pas le mur');
});

test('un mur de 32 m ne bloque jamais le niveau 4', () => {
  const obs = L.obstaclesOf(mapWith([wall(0, -20, 0, 20, 8, 32)]));
  assert.ok(!L.wallBlocksView(obs, -10, 0, 4, 10, 0, 4));
  assert.equal(L.levelFloor(obs, 0, 0, 32, 0.8), 4);
});
