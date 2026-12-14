import test from 'node:test';
import assert from 'node:assert/strict';
import { diveRule, DESCENT_STEP_T, DESCENT_LEVEL_T, panStep, PAN_RATE, LV_H, SPHERE_REACH, HOVER_T, RUN, DESCENT_SPEED, SKY_Y, FOW_R, FOW_DARK, stepAlt, guardSphere, guardY, fowLight, fowVisible, levelOfAlt, sphereRadius, groundReach, coneSeesLevel, inCone, inSphere, enemySees, climb, tickDescent, walkSpeed, timeScale, DIFFICULTY, attackMode, canCapture } from '../src/rules.js';

const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) < e, a + ' vs ' + b);

test('niveau d\'une altitude', () => {
  assert.equal(levelOfAlt(0), 0);
  assert.equal(levelOfAlt(LV_H * 0.45), 0);
  assert.equal(levelOfAlt(LV_H * 0.55), 1);
  assert.equal(levelOfAlt(3 * LV_H), 3);
  assert.equal(levelOfAlt(99 * LV_H), 4);
  assert.equal(levelOfAlt(-5), 0);
});

test('mode de combat : dévoration par défaut, capture historique et désactivation', () => {
  assert.equal(attackMode(undefined), 'devore');
  assert.equal(attackMode('devore'), 'devore');
  assert.equal(attackMode('capture'), 'capture');
  assert.equal(attackMode('mort'), 'mort');
  assert.equal(attackMode('off'), 'off');
  assert.equal(attackMode(true), 'capture', 'valeur booléenne historique');
  assert.equal(attackMode(false), 'off');
  assert.equal(attackMode('inconnu'), 'devore');
});
test('la dévoration conserve les conditions de proximité de la capture', () => {
  const h = { active: true, dead: false, locked: false, state: 'free' };
  assert.equal(canCapture('devore', true, true, h, 2.9), true);
  assert.equal(canCapture('devore', true, true, h, 3.1), false);
  assert.equal(canCapture('capture', true, true, h, 2.9), true);
  assert.equal(canCapture('off', true, true, h, 1), false);
});

test('les niveaux sont espacés de 6 m : le niveau 4 est à 24 m', () => {
  assert.equal(LV_H, 6);
  assert.equal(4 * LV_H, 24);
});

test('rayon des sphères : conserve la portée au sol aux niveaux 2 à 4', () => {
  for (const n of [2, 3, 4]) {
    const r = sphereRadius(9, n);
    near(groundReach(r, n), SPHERE_REACH[n], 0.05);
    assert.ok(r >= n * LV_H + 4, 'la sphère touche le fond au niveau ' + n);
  }
  near(sphereRadius(9, 2), Math.sqrt(288));
  near(sphereRadius(9, 3), Math.sqrt(532));
  near(sphereRadius(9, 4), Math.sqrt(848));
  assert.equal(sphereRadius(40, 2), 40);
  near(sphereRadius(9, 2, 0.8), Math.sqrt(288) * 0.8);
  near(sphereRadius(9, 3, 1.25), Math.sqrt(532) * 1.25);
});

test('rayon au sol conservé des sphères', () => {
  for (const n of [2, 3, 4]) near(groundReach(sphereRadius(9, n), n), SPHERE_REACH[n], 0.05);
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
  assert.deepEqual(tickDescent(2, HOVER_T, 1), { lvl: 2, timer: HOVER_T - 1 });
  assert.deepEqual(tickDescent(2, 0.5, 1), { lvl: 1, timer: DESCENT_STEP_T }, 'un seul niveau à la fois');
  assert.deepEqual(tickDescent(1, 0.5, 1), { lvl: 0, timer: 0 });
  assert.deepEqual(tickDescent(0, 0, 1), { lvl: 0, timer: 0 });
  assert.equal(DESCENT_STEP_T, HOVER_T);
  // 3 niveaux : trois paliers de DESCENT_STEP_T, aucun saut direct au sol (VER10), valable pour tous les héros
  let s = { lvl: 3, timer: DESCENT_STEP_T }, seen = [3];
  for (let i = 0; i < 400; i++) { s = tickDescent(s.lvl, s.timer, 0.1); if (seen.at(-1) !== s.lvl) seen.push(s.lvl); }
  assert.deepEqual(seen, [3, 2, 1, 0]);
});

test('touche de redescente : un niveau à la fois, jamais sous le plancher (VER09)', () => {
  assert.deepEqual(diveRule(3), { lvl: 2, timer: DESCENT_STEP_T, changed: true });
  assert.deepEqual(diveRule(1), { lvl: 0, timer: 0, changed: true });
  assert.deepEqual(diveRule(0), { lvl: 0, timer: 0, changed: false });
  assert.deepEqual(diveRule(2, 2), { lvl: 2, timer: DESCENT_STEP_T, changed: false });
  assert.deepEqual(diveRule(3, 2), { lvl: 2, timer: DESCENT_STEP_T, changed: true });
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
  assert.equal(stepAlt(4 * LV_H, 0, 1, true), 4 * LV_H - DESCENT_SPEED);
  assert.equal(stepAlt(1, 0, 1, true), 0, 'ne dépasse pas la cible');
  // une seconde de descente automatique parcourt bien moins que la descente manuelle (lissée)
  const manual = 16 - stepAlt(4 * LV_H, 0, 1 / 60, false) , auto = 16 - stepAlt(4 * LV_H, 0, 1 / 60, true);
  assert.ok(manual > auto, 'la descente manuelle reste plus vive : ' + manual + ' contre ' + auto);
  // un niveau en au moins 2 secondes
  near(DESCENT_LEVEL_T, 2.7);
  near(LV_H / DESCENT_SPEED, DESCENT_LEVEL_T);
  // la montée n'est jamais ralentie par le drapeau
  assert.equal(stepAlt(0, LV_H, 0.5, true), stepAlt(0, LV_H, 0.5, false));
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
  // le héros le plus haut (niveau 4, 24 m) est hors de portée de la baleine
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

test('cônes de vision : réglage Standard, Étendu, Large, borné à 2,6 rad (DET15)', async () => {
  const { coneShape, CONE_SCALE, DEFAULT_CONE, FOV_MAX } = await import('../src/rules.js');
  const def = { range: 10, fov: 1.2 };
  assert.deepEqual(CONE_SCALE.standard, { label: 'Standard', range: 1, fov: 1 });
  assert.equal(DEFAULT_CONE, 'etendu');
  assert.deepEqual(coneShape(def, 1, 'standard'), { range: 10, fov: 1.2 });
  const e = coneShape(def, 1, 'etendu'); assert.ok(Math.abs(e.range - 12.5) < 1e-9 && Math.abs(e.fov - 1.44) < 1e-9);
  const l = coneShape(def, 1.25, 'large', 0.8); assert.ok(Math.abs(l.range - 10 * 1.25 * 0.8 * 1.5) < 1e-9);
  assert.equal(coneShape({ range: 5, fov: 2.4 }, 1, 'large').fov, FOV_MAX, 'ouverture bornée');
  assert.deepEqual(coneShape(def, 1, 'nimporte'), coneShape(def, 1, DEFAULT_CONE), 'clé inconnue : réglage par défaut');
});

test('palette Contrastée : chaque état tranche sur le sol et sur les autres états (DET16)', async () => {
  const { CONE_PALETTES, DEFAULT_PALETTE, GROUND_COLORS, CONTRAST_MIN, contrastScore, coneSeparation, paletteAlpha, deltaE2000, toLab } = await import('../src/rules.js');
  assert.equal(DEFAULT_PALETTE, 'contraste');
  assert.ok(Object.hasOwn(CONE_PALETTES, 'classique'), 'l\'ancienne palette reste disponible');
  assert.ok(deltaE2000(toLab([255, 255, 255]), toLab([0, 0, 0])) > 99, 'blanc contre noir');
  assert.ok(deltaE2000(toLab([120, 120, 120]), toLab([120, 120, 120])) < 1e-9, 'deux couleurs égales');
  const P = CONE_PALETTES.contraste, a = paletteAlpha('contraste'), etats = ['calme', 'soupcon', 'alerte'];
  for (const g of Object.keys(GROUND_COLORS)) for (const s of etats) {
    const de = contrastScore(P[s], a, GROUND_COLORS[g]);
    assert.ok(de >= CONTRAST_MIN[g], `${s} sur ${g} : ΔE ${de.toFixed(1)} < ${CONTRAST_MIN[g]}`);
  }
  for (const g of Object.keys(GROUND_COLORS)) for (const [x, y] of [['calme', 'soupcon'], ['calme', 'alerte'], ['soupcon', 'alerte']]) {
    const de = coneSeparation(P[x], P[y], a, GROUND_COLORS[g]);
    assert.ok(de >= 30, `${x} et ${y} sur ${g} : ΔE ${de.toFixed(1)} < 30`);
  }
  // la palette Classique perd bien l'orange et le jaune sur le sable (c'est le constat de Benoît)
  const C = CONE_PALETTES.classique, ac = paletteAlpha('classique');
  assert.ok(contrastScore(C.calme, ac, GROUND_COLORS.sable) < 30, 'orange classique sur sable');
});
