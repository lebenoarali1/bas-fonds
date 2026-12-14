/**
 * @file Tests du coût de l'alerte, des renforts et des effets de vision (IA04, IA05, ACT14, NIV17), règles pures.
 *
 * Rôle : verrouiller `alertcost.js` (épisode de renforts, point d'apparition utilisable, plafond, retrait au calme, arrêt à `acte3`, multiplicateurs de vision)
 * et les champs de niveau `grp`, `spawns`, `alertCost` (aller-retour, omission, validation).
 * Utilisé par : npm test.
 * Comment : node:test, alertcost.js et level.js seuls (purs).
 * Manipule : des épisodes, des points d'apparition, des héros, des effets de vision, des niveaux normalisés.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as A from '../src/alertcost.js';
import * as L from '../src/level.js';

const open = () => true;
const SP = [{ x: -36, z: 46 }, { x: 60, z: 38 }];
const ctx = (o = {}) => ({ calmT: 0, alive: 0, spawns: SP, heroes: [{ x: -80, z: -80 }], clear: open, ...o });
const base = (extra = {}) => L.normalizeLevel({ half: 90, start: { x: -70, z: 0 }, objective: { x: 70, z: 0 }, objects: [], enemies: [], sonars: [], ...extra });
const codes = (v) => v.issues.map((i) => i.code);

test('un délai propre de caserne peut être passé sans modifier les dix secondes génériques', () => {
  assert.equal(A.CASERNE_DELAY, 3);
  const st = A.createReinf();
  assert.equal(A.reinfAlert(st, true, 1, { x: 0, z: 0 }), true);
  let r = A.reinfStep(st, 2.9, ctx({ delay: A.CASERNE_DELAY }));
  assert.equal(r.spawn, null);
  r = A.reinfStep(st, 0.1, ctx({ delay: A.CASERNE_DELAY }));
  assert.deepEqual(r.spawn, SP[0]); assert.equal(r.n, 2);
  const generic = A.createReinf();
  A.reinfAlert(generic, true, 1, { x: 0, z: 0 });
  assert.equal(A.reinfStep(generic, 3, ctx()).spawn, null, 'les autres niveaux restent sur dix secondes');
});

test('spawnSlots place les renforts à l’extérieur du bâtiment de caserne', () => {
  const slots = A.spawnSlots({ x: 10, z: 10, r: 3 }, 2, 0);
  assert.equal(slots.length, 2);
  assert.ok(slots.every((p) => Math.hypot(p.x - 10, p.z - 10) > 4.4));
  assert.deepEqual(A.spawnSlots({ x: 10, z: 10 }, 1, 1), [{ x: 10, z: 10 }], 'les points génériques conservent leur position');
});

test('une alerte à t = 0 : deux renforts entre 9,5 et 10,5 s, au point d\'apparition le plus proche du garde', () => {
  const st = A.createReinf();
  assert.equal(A.reinfAlert(st, true, 2, { x: 50, z: 30 }), true);
  let t = 0, got = null, tAt = 0;
  while (t < 12 && !got) { t += 0.05; const r = A.reinfStep(st, 0.05, ctx()); if (r.spawn) { got = r; tAt = t; } }
  assert.ok(got, 'des renforts sont arrivés');
  assert.ok(tAt >= 9.5 && tAt <= 10.5, 'arrivée à ' + tAt);
  assert.deepEqual(got.spawn, SP[1], 'le point de la herse est le plus proche d\'un garde en (50, 30)');
  assert.equal(got.n, 2);
});

test('rien sans coût actif, sans point d\'apparition, ni pendant un épisode en cours', () => {
  assert.equal(A.reinfAlert(A.createReinf(), false, 2, { x: 0, z: 0 }), false, 'coût inactif');
  assert.equal(A.reinfAlert(A.createReinf(), true, 0, { x: 0, z: 0 }), false, 'aucun point d\'apparition');
  const st = A.createReinf();
  assert.equal(A.reinfAlert(st, true, 2, { x: 0, z: 0 }), true);
  assert.equal(A.reinfAlert(st, true, 2, { x: 0, z: 0 }), false, 'un épisode attend déjà');
  for (let i = 0; i < 220; i++) A.reinfStep(st, 0.05, ctx());
  assert.equal(st.phase, 'live');
  assert.equal(A.reinfAlert(st, true, 2, { x: 0, z: 0 }), false, 'un épisode en cours ne reprogramme rien');
  assert.equal(st.episodes, 1);
});

test('un point à moins de 14 m ou dans la vue d\'un héros n\'est pas utilisable ; on prend le suivant, sinon on réessaie', () => {
  const heroes = [{ x: -36, z: 56 }]; // à 10 m du poste de garde
  assert.equal(A.spawnUsable(SP[0], heroes, open), false);
  assert.equal(A.spawnUsable(SP[1], heroes, open), true);
  assert.deepEqual(A.pickSpawn(SP, { x: -36, z: 46 }, heroes, open), SP[1], 'le plus proche est refusé, on prend l\'autre');
  const seen = [{ x: -36, z: 80 }]; // à 34 m : hors des 14 m, mais dans la vue (36 m) et la ligne est dégagée
  assert.equal(A.spawnUsable(SP[0], seen, open), false);
  assert.equal(A.spawnUsable(SP[0], seen, () => false), true, 'derrière la roche : hors de vue');
  assert.equal(A.pickSpawn(SP, { x: 0, z: 0 }, [{ x: -36, z: 80 }, { x: 60, z: 70 }], open), null);
  const st = A.createReinf(); A.reinfAlert(st, true, 2, { x: 0, z: 0 });
  let first = null, t = 0;
  while (t < 30 && !first) { t += 0.05; const r = A.reinfStep(st, 0.05, ctx({ heroes: t < 14 ? [{ x: -36, z: 80 }, { x: 60, z: 70 }] : [{ x: -90, z: -90 }] })); if (r.spawn) first = t; }
  assert.ok(first > 13.9 && first < 15.1, 'les renforts attendent un point libre puis arrivent au premier essai valable : ' + first);
});

test('au plus 4 renforts en vie, trois épisodes enchaînés', () => {
  const st = A.createReinf(); let alive = 0, spawned = 0;
  for (let ep = 0; ep < 3; ep++) {
    assert.equal(A.reinfAlert(st, true, 2, { x: 0, z: 0 }), true, 'épisode ' + (ep + 1));
    for (let i = 0; i < 220; i++) { const r = A.reinfStep(st, 0.05, ctx({ alive })); if (r.spawn) { alive += r.n; spawned += r.n; } }
    assert.ok(alive <= 4, 'vivants : ' + alive);
    const r = A.reinfStep(st, 0.05, ctx({ alive, calmT: 20 }));
    assert.equal(r.retreat, true, 'retrait après 20 s de calme'); assert.equal(st.phase, 'idle');
  }
  assert.equal(spawned, 4, '2 + 2 + 0 : le plafond de 4 est tenu quand les premiers ne sont pas encore rentrés');
});

test('retour au calme : les renforts rentrent à 20 s, pas avant', () => {
  const st = A.createReinf(); A.reinfAlert(st, true, 2, { x: 0, z: 0 });
  for (let i = 0; i < 220; i++) A.reinfStep(st, 0.05, ctx());
  assert.equal(A.reinfStep(st, 0.05, ctx({ calmT: 19.9, alive: 2 })).retreat, false);
  assert.equal(A.reinfStep(st, 0.05, ctx({ calmT: 20, alive: 2 })).retreat, true);
});

test('l\'événement acte3 arrête tout : plus d\'épisode, les renforts en vie rentrent', () => {
  const L0 = { spawns: [{ x: 1, z: 1 }] };
  assert.equal(A.alertCostNow(L0, new Set()), true);
  assert.equal(A.alertCostNow(L0, new Set(['acte3'])), false);
  assert.equal(A.herseCostNow({}, new Set()), true);
  assert.equal(A.herseCostNow({}, new Set(['acte3'])), false);
  assert.equal(A.herseCostNow({ alertCost: false }, new Set()), false);
  const st = A.createReinf(); A.reinfAlert(st, true, 2, { x: 0, z: 0 });
  A.reinfStop(st);
  assert.equal(st.phase, 'idle', 'l\'épisode qui attendait est annulé');
  assert.equal(A.reinfAlert(st, true, 2, { x: 0, z: 0 }), false, 'plus rien après acte3');
  assert.equal(A.reinfStep(st, 0.05, ctx({ alive: 2 })).retreat, true);
  assert.equal(A.reinfStep(st, 0.05, ctx({ alive: 0 })).retreat, false);
});

test('deux renforts au même point sont écartés', () => {
  const s = A.spawnSlots({ x: 10, z: 10 }, 2, 0);
  assert.equal(s.length, 2);
  assert.ok(Math.abs(Math.hypot(s[0].x - s[1].x, s[0].z - s[1].z) - A.ALERT_COST.sep) < 1e-9);
  assert.deepEqual(A.spawnSlots({ x: 10, z: 10 }, 1, 1), [{ x: 10, z: 10 }]);
});

test('vision : le facteur vise le groupe, les baudroies seulement, et les effets se multiplient', () => {
  const fx = [{ grp: 'cour', f: 0.5, until: 30 }, { grp: '', f: 0.75, until: 20 }];
  assert.equal(A.visionMul(fx, 'cour', 'baudroie', 5), 0.375, 'les deux se multiplient');
  assert.equal(A.visionMul(fx, 'herse', 'baudroie', 5), 0.75, 'l\'autre groupe ne subit que l\'effet sans groupe');
  assert.equal(A.visionMul(fx, 'cour', 'globe', 5), 1, 'les poissons-globes ne sont pas affectés');
  assert.equal(A.visionMul(fx, 'cour', 'baudroie', 25), 0.5, 'la lampe est finie');
  assert.equal(A.visionMul(fx, 'cour', 'baudroie', 30), 1, 'le treuil est fini à 30 s');
  A.pruneFx(fx, 25); assert.equal(fx.length, 1);
});

test('niveau : grp, spawns et alertCost font l\'aller-retour, s\'omettent quand ils sont vides ou par défaut', () => {
  const plain = base();
  assert.equal(plain.spawns, undefined); assert.equal(plain.alertCost, undefined);
  const b = base({ enemies: [{ k: 'baudroie', lv: 0, pts: [[0, 0], [10, 0]], grp: 'cour' }, { k: 'baudroie', lv: 0, pts: [[0, 10], [10, 10]] }], spawns: [{ x: 30, z: 30 }, { x: -30, z: 30 }, { x: 1e9, z: 0 }] });
  assert.equal(b.enemies[0].grp, 'cour'); assert.equal(b.enemies[1].grp, undefined, 'omis quand il est vide');
  assert.equal(b.spawns.length, 3); assert.ok(b.spawns[2].x <= b.half, 'borné à la carte');
  assert.equal(b.alertCost, undefined, 'par défaut : omis');
  assert.equal(A.alertCostOf(b), true, 'vrai par défaut avec des points d\'apparition');
  const c = L.normalizeLevel(JSON.parse(JSON.stringify(b)));
  assert.deepEqual(c.spawns, b.spawns); assert.equal(c.enemies[0].grp, 'cour');
  const off = base({ spawns: [{ x: 30, z: 30 }], alertCost: false });
  assert.equal(off.alertCost, false); assert.equal(A.alertCostOf(off), false);
  const on = base({ alertCost: true });
  assert.equal(on.alertCost, true, 'vrai sans point d\'apparition : différent du défaut, donc gardé');
  assert.equal(base({ spawns: [{ x: 30, z: 30 }], alertCost: true }).alertCost, undefined, 'égal au défaut : omis');
  const many = base({ spawns: Array.from({ length: 12 }, (_, i) => ({ x: i * 5, z: 0 })) });
  assert.equal(many.spawns.length, A.SPAWN_LIMIT);
  assert.equal(base({ enemies: [{ k: 'baudroie', lv: 0, pts: [[0, 0], [10, 0]], grp: 'abcdefghijkl' }] }).enemies[0].grp, 'abcdefgh', '8 caractères');
});

test('validation : spawn-bad (mur, zone dangereuse, moins de 14 m du départ) et coût actif sans point', () => {
  const wall = { t: 'wall', ax: 20, az: -20, bx: 20, bz: 20, w: 8, h: 12, x: 20, z: 0 };
  const v = L.validateLevel(base({ objects: [wall], spawns: [{ x: 20, z: 0 }, { x: -60, z: 0 }, { x: 40, z: 40 }] }));
  const bad = v.issues.filter((i) => i.code === 'spawn-bad');
  assert.equal(bad.length, 2, 'le point dans le mur et celui près du départ : ' + JSON.stringify(bad));
  assert.ok(bad.every((i) => i.sev === 'warn'));
  assert.ok(!codes(L.validateLevel(base({ spawns: [{ x: 40, z: 40 }] }))).includes('spawn-bad'));
  assert.ok(codes(L.validateLevel(base({ alertCost: true }))).includes('alertcost-no-spawn'));
  assert.ok(!codes(L.validateLevel(base())).includes('alertcost-no-spawn'));
});
