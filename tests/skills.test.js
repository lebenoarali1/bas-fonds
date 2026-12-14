// Compétences des héros (v2, lot 7) : chiffres de la spécification, refus, visée, élan, nuage, recharge, touche.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SKILLS, SKILL_RULES, SKILL_ACTION, skillOf, canCast, cdStep, cdFrac, aimPoint, dashAdvance, inkOn, pruneTimed, CAMO_HELD, camoHoldStep } from '../src/skills.js';
import { ACTIONS, defaultMap } from '../src/keymap.js';
import { NOISE } from '../src/rules.js';

test('chaque héros a sa compétence, avec les recharges chiffrées par la spécification', () => {
  assert.deepEqual(['murene', 'crabe', 'calamar', 'seiche'].map((k) => SKILLS[k].name), ['Éclair', 'Fracas', 'Encre', 'Mirage']);
  assert.deepEqual(['murene', 'crabe', 'calamar', 'seiche'].map((k) => SKILLS[k].cd), [15, 20, 25, 20]);
  assert.equal(skillOf('murene').id, 'eclair'); assert.equal(skillOf('inconnu'), null);
  assert.equal(SKILL_RULES.noiseDist, 6); assert.equal(SKILL_RULES.noiseR, 25); assert.equal(SKILL_RULES.noiseR, NOISE.loud);
  assert.equal(SKILL_RULES.inkR, 6); assert.equal(SKILL_RULES.inkT, 8);
  assert.equal(SKILL_RULES.decoyMax, 10); assert.equal(SKILL_RULES.decoyT, 6);
});

test('la touche E est l\'action « skill » par défaut, sur la position physique', () => {
  assert.equal(SKILL_ACTION, 'skill');
  assert.ok(ACTIONS.some((a) => a.id === 'skill'));
  assert.deepEqual(defaultMap().skill, ['code:KeyE']);
});

test('un héros capturé, blessé, mort ou enfermé ne peut pas, la recharge non plus', () => {
  const ok = { id: 'crabe', state: 'free', dead: false, locked: false };
  assert.equal(canCast(ok, 0).ok, true);
  assert.match(canCast({ ...ok, state: 'captured' }, 0).msg, /Capturé/);
  assert.match(canCast({ ...ok, state: 'wounded' }, 0).msg, /Blessé/);
  assert.match(canCast({ ...ok, locked: true }, 0).msg, /Verrouillée/);
  assert.match(canCast({ ...ok, dead: true }, 0).msg, /Mort/);
  const r = canCast(ok, 12.3); assert.equal(r.ok, false); assert.match(r.msg, /Recharge : 13 s/);
  assert.equal(canCast({ id: 'x', state: 'free' }, 0).ok, false);
});

test('la recharge court avec le temps de jeu : un pas nul ne la change pas, un grand pas va plus vite', () => {
  assert.equal(cdStep(15, 0), 15);
  assert.equal(cdStep(15, 0.5), 14.5);
  assert.equal(cdStep(15, 0.15 * 100), 0);
  let cd = 15, t = 0; while (cd > 0) { cd = cdStep(cd, 0.05); t += 0.05; }
  assert.ok(Math.abs(t - 15) < 0.06, String(t));
  assert.equal(cdFrac(15, SKILLS.murene), 0); assert.equal(cdFrac(0, SKILLS.murene), 1);
  assert.ok(Math.abs(cdFrac(7.5, SKILLS.murene) - 0.5) < 1e-9);
});

test('visée : direction à distance fixe (élan 10 m, claquement 6 m), point ramené à 10 m (mirage)', () => {
  const o = { x: 100, z: -40 };
  let p = aimPoint('dir', o, { x: 140, z: -40 }, SKILL_RULES.dashDist); assert.ok(Math.abs(p.x - 110) < 1e-9 && Math.abs(p.z + 40) < 1e-9);
  p = aimPoint('dir', o, { x: 102, z: -40 }, SKILL_RULES.noiseDist); assert.ok(Math.abs(p.x - 106) < 1e-9, 'un clic proche donne la direction, pas la distance');
  p = aimPoint('dir', o, { x: 100, z: 0 }, 6); assert.ok(Math.abs(p.z + 34) < 1e-9);
  assert.equal(aimPoint('dir', o, { x: 100.1, z: -40 }, 6), null, 'trop près : pas de direction');
  p = aimPoint('point', o, { x: 104, z: -43 }, SKILL_RULES.decoyMax); assert.deepEqual(p, { x: 104, z: -43 });
  p = aimPoint('point', o, { x: 130, z: -40 }, SKILL_RULES.decoyMax); assert.ok(Math.abs(p.x - 110) < 1e-9);
});

test('élan : 10 m en 0,8 s, vitesse constante, jamais plus que la distance restante', () => {
  let left = SKILL_RULES.dashDist, t = 0, run = 0;
  while (left > 1e-9) { const s = dashAdvance(left, 0.05); left -= s; run += s; t += 0.05; }
  assert.ok(Math.abs(run - 10) < 0.2, String(run));
  assert.ok(Math.abs(t - 0.8) < 0.1, String(t));
  assert.equal(dashAdvance(0.3, 1), 0.3);
  assert.equal(dashAdvance(10, 0), 0);
  // un grand pas (image lente, vitesse x3) ne dépasse pas non plus
  assert.equal(dashAdvance(10, 5), 10);
});

test('nuage d\'encre : 6 m de rayon, 8 s, test horizontal', () => {
  const c = [{ x: 10, z: 10, r: SKILL_RULES.inkR, until: 108 }];
  assert.equal(inkOn(c, 100, 10, 10), true);
  assert.equal(inkOn(c, 100, 15.9, 10), true);
  assert.equal(inkOn(c, 100, 16.2, 10), false, 'hors du nuage');
  assert.equal(inkOn(c, 108, 10, 10), false, 'après 8 s');
  assert.equal(inkOn([], 0, 0, 0), false);
});

test('camouflage passif : trois secondes immobile, remise à zéro dès le mouvement', () => {
  assert.equal(CAMO_HELD, 3);
  assert.equal(camoHoldStep(0, true, 1), 1);
  assert.equal(camoHoldStep(1, true, 1.5), 2.5);
  assert.equal(camoHoldStep(2.5, true, 1), 3);
  assert.equal(camoHoldStep(3, true, 1), 3, 'plafonné après validation');
  assert.equal(camoHoldStep(2.5, false, 0.1), 0, 'le mouvement réinitialise le temps');
  assert.equal(camoHoldStep(2, true, -1), 2, 'un pas négatif ne retire pas du temps');
});

test('les effets terminés sont retirés', () => {
  const l = [{ until: 5, n: 'a' }, { until: 9, n: 'b' }, { until: 5, n: 'c' }];
  const gone = pruneTimed(l, 6);
  assert.deepEqual(l.map((e) => e.n), ['b']); assert.equal(gone.length, 2);
  assert.deepEqual(pruneTimed(l, 6), []);
});
