import test from 'node:test';
import assert from 'node:assert/strict';
import { panStep, PAN_RATE, LV_H, HOVER_T, RUN, DESCENT_SPEED, SKY_Y, FOW_R, FOW_DARK, stepAlt, guardSphere, guardY, fowLight, fowVisible, levelOfAlt, sphereRadius, groundReach, coneSeesLevel, inCone, inSphere, enemySees, climb, tickDescent, walkSpeed, timeScale, DIFFICULTY } from '../src/rules.js';

const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) < e, a + ' vs ' + b);

test('niveau d\'une altitude', () => {
  assert.equal(levelOfAlt(0), 0);
  assert.equal(levelOfAlt(LV_H * 0.45), 0);
  assert.equal(levelOfAlt(LV_H * 0.55), 1);
  assert.equal(levelOfAlt(3 * LV_H), 3);
  assert.equal(levelOfAlt(99 * LV_H), 4);
  assert.equal(levelOfAlt(-5), 0);
});

test('les niveaux sont bien écartés : 8 m ou plus, le niveau 4 à 32 m', () => {
  assert.ok(LV_H >= 8);
  assert.equal(4 * LV_H, 32);
});

test('rayon de sphère : au moins altitude plus 4', () => {
  assert.equal(sphereRadius(9, 2), 2 * LV_H + 4);
  assert.equal(sphereRadius(9, 3), 3 * LV_H + 4);
  assert.equal(sphereRadius(9, 4), 4 * LV_H + 4);
  assert.equal(sphereRadius(40, 2), 40);
  near(sphereRadius(9, 2, 0.8), (2 * LV_H + 4) * 0.8);
});

test('rayon au sol d\'une sphère', () => {
  near(groundReach(20, 2), 12);
  near(groundReach(28, 3), Math.sqrt(208));
  near(groundReach(36, 4), Math.sqrt(272));
  assert.equal(groundReach(5, 3), 0);
});

test('un cône voit le niveau du garde et ceux en dessous', () => {
  assert.equal(coneSeesLevel(0, 0), true);
  assert.equal(coneSeesLevel(0, 1), false);
  assert.equal(coneSeesLevel(1, 0), true);
  assert.equal(coneSeesLevel(1, 1), true);
  assert.equal(coneSeesLevel(1, 2), false);
});

test('cône : portée et ouverture', () => {
  // garde orienté vers +z (yaw 0), portée 9,5, ouverture 1,3 rad
  assert.equal(inCone(0, 0, 0, 9.5, 1.3, 0, 5), true);
  assert.equal(inCone(0, 0, 0, 9.5, 1.3, 0, 12), false);
  assert.equal(inCone(0, 0, 0, 9.5, 1.3, 0, -5), false);
  assert.equal(inCone(0, 0, 0, 9.5, 1.3, 3, 5), true); // 31 degrés, dans le demi-angle de 37 degrés
  assert.equal(inCone(0, 0, 0, 9.5, 1.3, 5, 5), false); // 45 degrés, hors du cône
});

test('sphère 3D', () => {
  assert.equal(inSphere(0, 6, 0, 10, 5, 0, 0), true); // distance 7,8
  assert.equal(inSphere(0, 6, 0, 10, 9, 0, 0), false); // distance 10,8
  assert.equal(inSphere(0, 6, 0, 10, 9, 6, 0), true);
});

const guard = (lv) => ({ lv, ax: 0, az: 0, yaw: 0, range: 9.5, fov: 1.3, cx: 0, cy: lv * LV_H, cz: 0, rad: sphereRadius(9, lv) });
const hero = (x, z, lvl, camo = false) => ({ camo, alt: lvl * LV_H, x, z, y: lvl * LV_H });

test('détection par niveau (règle Q1, option A)', () => {
  assert.equal(enemySees(guard(0), hero(0, 5, 0)), true);
  assert.equal(enemySees(guard(0), hero(0, 5, 1)), false);
  assert.equal(enemySees(guard(1), hero(0, 5, 0)), true);
  assert.equal(enemySees(guard(1), hero(0, 5, 1)), true);
  assert.equal(enemySees(guard(1), hero(0, 5, 2)), false);
  assert.equal(enemySees(guard(2), hero(5, 0, 0)), true);
  assert.equal(enemySees(guard(2), hero(13, 0, 0)), false);
  assert.equal(enemySees(guard(2), hero(13, 0, 2)), true);
  assert.equal(enemySees(guard(3), hero(15, 0, 0)), false);
  assert.equal(enemySees(guard(3), hero(15, 0, 3)), true);
  assert.equal(enemySees(guard(4), hero(17, 0, 0)), false);
  assert.equal(enemySees(guard(4), hero(17, 0, 4)), true);
});

test('un héros camouflé n\'est vu ni par un cône ni par une sphère', () => {
  assert.equal(enemySees(guard(0), hero(0, 5, 0, true)), false);
  assert.equal(enemySees(guard(3), hero(1, 0, 3, true)), false);
});

test('montée : limite par héros', () => {
  assert.deepEqual(climb(0, 1), { lvl: 1, atMax: false });
  assert.deepEqual(climb(1, 1), { lvl: 1, atMax: true });
  assert.deepEqual(climb(3, 4), { lvl: 4, atMax: false });
});

test('redescente automatique sauf poisson', () => {
  assert.deepEqual(tickDescent(2, HOVER_T, 1, false), { lvl: 2, timer: HOVER_T - 1 });
  assert.deepEqual(tickDescent(2, 0.5, 1, false), { lvl: 0, timer: 0 });
  assert.deepEqual(tickDescent(4, 0.5, 1, true), { lvl: 4, timer: 0.5 });
  assert.deepEqual(tickDescent(0, 0, 1, false), { lvl: 0, timer: 0 });
});

test('course et échelle de temps', () => {
  near(walkSpeed(4, false), 4);
  near(walkSpeed(4, true), 4 * RUN);
  assert.equal(timeScale('play', 0, false), 0);
  assert.equal(timeScale('play', 3, false), 3);
  assert.equal(timeScale('menu', 0, false), 1);
  assert.equal(timeScale('play', 9, false), 1);
  assert.equal(timeScale('paused', 2, false), 0);
  assert.equal(timeScale('end', 2, false), 0);
  assert.equal(timeScale('paused', 0, true), 1);
});

test('difficultés', () => {
  assert.ok(DIFFICULTY.facile.vision < DIFFICULTY.normal.vision);
  assert.ok(DIFFICULTY.difficile.vision > DIFFICULTY.normal.vision);
  assert.equal(DIFFICULTY.normal.vision, 1);
});

test("l'atelier des personnages tourne à vitesse normale, même après une pause ou une vitesse x3", () => {
  assert.equal(timeScale('atelier', 0, false), 1);
  assert.equal(timeScale('atelier', 3, true), 1);
});

test('redescente automatique : vitesse constante, plus lente que la descente manuelle', () => {
  assert.equal(stepAlt(16, 0, 1, true), 16 - DESCENT_SPEED);
  assert.equal(stepAlt(1, 0, 1, true), 0, 'ne dépasse pas la cible');
  // une seconde de descente automatique parcourt bien moins que la descente manuelle (lissée)
  const manual = 16 - stepAlt(16, 0, 1 / 60, false) , auto = 16 - stepAlt(16, 0, 1 / 60, true);
  assert.ok(manual > auto, 'la descente manuelle reste plus vive : ' + manual + ' contre ' + auto);
  // un niveau en au moins 2 secondes
  assert.ok(LV_H / DESCENT_SPEED >= 2);
  // la montée n'est jamais ralentie par le drapeau
  assert.equal(stepAlt(0, 8, 0.5, true), stepAlt(0, 8, 0.5, false));
  assert.equal(stepAlt(7.995, 8, 0.1, false), 8, 'se pose exactement sur la cible');
});

test('baleine : au dessus des falaises, sphère de son rayon, aucun contact avec le sol', () => {
  assert.ok(SKY_Y >= 46 + 8, 'plus haut que le sommet des falaises (46 m) avec une marge');
  assert.equal(guardY(true, 46, 4, 12), SKY_Y, 'altitude absolue, même au dessus d\'une falaise');
  assert.equal(guardY(true, 0, 4, 12), SKY_Y);
  assert.equal(guardY(false, 5, 2, 0), 5 + 2 * LV_H);
  assert.equal(guardY(false, 5, 0, 1.7), 5 + 1.7);
  const s = guardSphere(22, 4, true, 1), n = guardSphere(22, 4, false, 1);
  assert.equal(s.rad, 22); assert.equal(s.reach, 0);
  assert.equal(n.rad, sphereRadius(22, 4)); assert.ok(n.reach > 0);
  assert.equal(guardSphere(22, 4, true, 1.25).rad, 22 * 1.25);
  // le héros le plus haut (niveau 4, 32 m) est hors de portée de la baleine
  const hero = { camo: false, alt: 4 * LV_H, x: 0, y: 4 * LV_H, z: 0 };
  assert.equal(enemySees({ lv: 4, cx: 0, cy: SKY_Y, cz: 0, rad: guardSphere(22, 4, true, 1.25).rad }, hero), false);
});

test('brouillard de vision : clair près des héros, sombre au loin, gardes cachés hors de vue', () => {
  const seers = [{ x: 0, z: 0 }, { x: 100, z: 0 }];
  near(fowLight(seers, 0, 0), 1);
  near(fowLight(seers, 100, 5), 1);
  near(fowLight(seers, 0, FOW_R * 1.5), FOW_DARK);
  near(fowLight([], 0, 0), FOW_DARK, 1e-12);
  assert.ok(fowLight(seers, FOW_R * 0.8, 0) < 1 && fowLight(seers, FOW_R * 0.8, 0) > FOW_DARK, 'dégradé entre les deux');
  assert.ok(fowLight(seers, 20, 0) >= fowLight(seers, 30, 0), 'décroît avec la distance');
  assert.equal(fowVisible(seers, 10, 0, false), true);
  assert.equal(fowVisible(seers, 60, 0, false), false);
  assert.equal(fowVisible(seers, 60, 0, true), true, 'un garde en alerte reste visible');
  assert.equal(fowVisible([], 0, 0, false), false);
});

test('flèches de caméra : relatives à la vue, normalisées, proportionnelles à la distance', () => {
  const z = panStep({}, 0.3, 40, 0.1); assert.deepEqual(z, { dx: 0, dz: 0 });
  // vue à yaw 0 : la caméra est au sud de sa cible, haut = vers -z
  const up = panStep({ up: true }, 0, 40, 0.1); near(up.dx, 0); near(up.dz, -PAN_RATE * 40 * 0.1);
  const right = panStep({ right: true }, 0, 40, 0.1); near(right.dx, PAN_RATE * 40 * 0.1); near(right.dz, 0);
  // opposées : rien
  assert.deepEqual(panStep({ up: true, down: true }, 1, 40, 0.1), { dx: 0, dz: 0 });
  // diagonale : même vitesse qu'un axe seul
  const d = panStep({ up: true, right: true }, 0.7, 40, 0.1); near(Math.hypot(d.dx, d.dz), PAN_RATE * 40 * 0.1);
  // la vue tourne de 90 degrés : le haut devient un autre axe
  const q = panStep({ up: true }, Math.PI / 2, 40, 0.1); near(q.dx, -PAN_RATE * 40 * 0.1); near(q.dz, 0, 1e-9);
  // plus loin, plus vite
  assert.ok(Math.hypot(panStep({ up: true }, 0, 80, 0.1).dz, 0) > Math.hypot(up.dz, 0));
});
