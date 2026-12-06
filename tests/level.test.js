import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../src/level.js';

test('le grand récif est valide, sans erreur ni avertissement', () => {
  const d = L.defaultLevel(), v = L.validateLevel(d);
  assert.equal(v.errors, 0, JSON.stringify(v.issues));
  assert.equal(v.warns, 0, JSON.stringify(v.issues));
  assert.equal(d.half, 110);
  assert.equal(d.enemies.filter((e) => e.test).length, 5);
});

test('le grand récif est identique à chaque appel', () => {
  assert.equal(JSON.stringify(L.defaultLevel()), JSON.stringify(L.defaultLevel()));
});

test('même graine et mêmes paramètres : même carte', () => {
  const a = JSON.stringify(L.generateLevel(42, { size: 'M', enemies: 9 })), b = JSON.stringify(L.generateLevel(42, { size: 'M', enemies: 9 }));
  assert.equal(a, b);
  assert.notEqual(a, JSON.stringify(L.generateLevel(43, { size: 'M', enemies: 9 })));
});

test('les paramètres sont pris en compte (taille, ennemis, canyon)', () => {
  const s = L.generateLevel(5, { size: 'S', enemies: 4, canyon: false }), g = L.generateLevel(5, { size: 'L', enemies: 16, canyon: true });
  assert.equal(s.half, 70); assert.equal(g.half, 110);
  assert.equal(s.terrain.canyon.length, 0); assert.ok(g.terrain.canyon.length >= 4);
  assert.equal(s.enemies.length, 4); assert.ok(g.enemies.length >= 12);
  assert.ok(g.objects.length > s.objects.length);
});

test('150 cartes générées : départ et objectif toujours atteignables, rien dans un rocher', () => {
  for (const size of ['S', 'M', 'L']) for (let i = 1; i <= 50; i++) {
    const g = L.generateLevel(i * 7919, { size, enemies: 14, density: 1.6 }), v = L.validateLevel(g);
    assert.equal(v.errors, 0, size + ' graine ' + i * 7919 + ' : ' + JSON.stringify(v.issues.filter((x) => x.sev === 'error')));
    assert.ok(L.reachability(g).ok);
  }
});

test('la validation détecte un objectif muré et un ennemi dans un rocher', () => {
  const d = L.emptyLevel();
  d.start = { x: -60, z: 0 }; d.objective = { x: 60, z: 0 };
  assert.ok(L.validateLevel(d).ok);
  for (let a = 0; a < 12; a++) { const t = a / 12 * Math.PI * 2; d.objects.push({ t: 'pillar', x: 60 + Math.cos(t) * 14, z: Math.sin(t) * 14, r: 3.2, h: 8, yaw: 0 }); }
  const v = L.validateLevel(d);
  assert.ok(!v.ok); assert.ok(v.issues.some((i) => i.code === 'unreachable'));
  const e = L.emptyLevel(); e.objects.push({ t: 'pillar', x: 0, z: 0, r: 2, h: 8, yaw: 0 }); e.enemies.push({ k: 'homard', lv: 0, heading: 0, pts: [[0.5, 0.2], [20, 20]] });
  assert.ok(L.validateLevel(e).issues.some((i) => i.code === 'enemy-in-rock'));
  e.enemies[0].lv = 4; assert.ok(!L.validateLevel(e).issues.some((i) => i.code === 'enemy-in-rock'));
});

test('départ dans un obstacle et ennemi près du départ sont signalés', () => {
  const d = L.emptyLevel(); d.objects.push({ t: 'bommie', x: -84, z: 66, s: 3, sy: 1, yaw: 0 });
  assert.ok(L.validateLevel(d).issues.some((i) => i.code === 'hero-in-rock'));
  const e = L.emptyLevel(); e.enemies.push({ k: 'baudroie', lv: 0, heading: 0, pts: [[-80, 60], [-70, 60]] });
  assert.ok(L.validateLevel(e).issues.some((i) => i.code === 'enemy-near-start'));
});

test('enregistrer puis recharger redonne le même niveau', () => {
  const g = L.generateLevel(99, { size: 'M' }), back = L.parseLevel(L.serializeLevel(g));
  assert.equal(back.error, null); assert.equal(JSON.stringify(back.level), JSON.stringify(g));
  const d = L.defaultLevel(); assert.equal(JSON.stringify(L.parseLevel(L.serializeLevel(d)).level), JSON.stringify(d));
});

test('un fichier invalide est refusé avec un message clair', () => {
  assert.match(L.parseLevel('pas du json').error, /JSON/);
  assert.match(L.parseLevel('{"format":"autre"}').error, /pas un niveau/);
  assert.match(L.parseLevel('{"format":"sls-level","v":99}').error, /Version/);
  assert.match(L.parseLevel('null').error, /vide/);
});

test('un fichier abîmé est réparé : valeurs bornées, types forcés, listes plafonnées', () => {
  const n = L.normalizeLevel({ format: 'sls-level', v: 1, half: 9999, seed: 'x', start: { x: 'a' }, objects: [{ t: 'pillar', x: 1, z: 1, r: 99, h: -4 }, { t: 'inconnu' }, null], enemies: [{ k: 'requin', lv: 9, pts: [[1, 2], 'oups'] }, { k: 'dragon', pts: [[0, 0]] }], triggers: [{ t: 'msg', x: 1, z: 2, r: 999, text: 'a'.repeat(300) }], terrain: { bumps: Array.from({ length: 999 }, (_, i) => [i, i, 5, 1]) } });
  assert.equal(n.half, 110); assert.equal(n.objects.length, 1); assert.equal(n.objects[0].r, 6); assert.equal(n.objects[0].h, 2);
  assert.equal(n.enemies.length, 1); assert.equal(n.enemies[0].lv, 4); assert.equal(n.enemies[0].pts.length, 1);
  assert.equal(n.triggers[0].r, 40); assert.equal(n.triggers[0].text.length, 80);
  assert.equal(n.terrain.bumps.length, L.LIMITS.bumps); assert.equal(n.start.x, -84);
});

test('le relief : mur sur les bords, creux du canyon, bosses du pinceau', () => {
  const d = L.defaultLevel(), H = L.makeHeight(d);
  assert.ok(H(0, 125) > H(0, 90) + 10, 'mur de bord');
  assert.ok(H(40, -22) < H(40, -22 + 12) - 1.5, 'creux du canyon');
  const base = H(-50, -50); d.terrain.bumps.push([-50, -50, 10, 2]); const H2 = L.makeHeight(d);
  assert.ok(Math.abs(H2(-50, -50) - base - 2) < 0.05); assert.ok(Math.abs(H2(-50 + 12, -50) - H(-50 + 12, -50)) < 1e-9);
  d.terrain.bumps[0][3] = -3; assert.ok(L.makeHeight(d)(-50, -50) < base - 2.9);
  const s = L.generateLevel(3, { size: 'S' }), Hs = L.makeHeight(s); assert.ok(Hs(0, 90) > Hs(0, 0) + 4, 'le mur suit la taille');
});

test('les obstacles : un pilier, une tête de corail, deux pieds d\'arche', () => {
  const d = L.emptyLevel(); d.objects = [{ t: 'pillar', x: 0, z: 0, r: 2, h: 8, yaw: 0 }, { t: 'bommie', x: 10, z: 0, s: 2, sy: 1, yaw: 0 }, { t: 'arch', x: 30, z: 0, s: 1, yaw: 0 }];
  const o = L.obstaclesOf(d); assert.equal(o.length, 4);
  assert.ok(Math.abs(o[0].r - 1.9) < 1e-9); assert.ok(Math.abs(o[1].r - 2.2) < 1e-9);
  assert.ok(Math.abs(o[2].x - 26.4) < 1e-9 && Math.abs(o[3].x - 33.6) < 1e-9);
});

test('les zones de décor : poids maximal au centre, nul hors rayon', () => {
  const z = [[0, 0, 20, 0.8]];
  assert.ok(Math.abs(L.zoneWeight(z, 0, 0) - 0.8) < 1e-9); assert.equal(L.zoneWeight(z, 25, 0), 0); assert.ok(L.zoneWeight(z, 15, 0) < 0.8);
});

test('la baleine reste au niveau 4 : par défaut, après nettoyage et dans les cartes générées', () => {
  const d = L.defaultLevel(), w = d.enemies.filter((e) => e.k === 'baleine');
  assert.equal(w.length, 1); assert.equal(w[0].lv, 4); assert.equal(d.enemies.length, 18);
  const n = L.normalizeLevel({ format: 'sls-level', v: 1, enemies: [{ k: 'baleine', lv: 0, pts: [[0, 0], [20, 0], [20, 20]] }] });
  assert.equal(n.enemies[0].k, 'baleine'); assert.equal(n.enemies[0].lv, 4);
  for (const seed of [1, 2, 3, 4, 5]) {
    const g = L.generateLevel(seed, { size: 'M', enemies: 9 }), ws = g.enemies.filter((e) => e.k === 'baleine');
    assert.equal(ws.length, 1, 'graine ' + seed); assert.equal(ws[0].lv, 4);
    assert.equal(L.validateLevel(g).errors, 0, 'graine ' + seed);
  }
  const petit = L.generateLevel(5, { size: 'S', enemies: 4 });
  assert.equal(petit.enemies.filter((e) => e.k === 'baleine').length, 0);
});

test('export de plusieurs cartes : un lot se relit et conserve chaque niveau', () => {
  const a = L.generateLevel(11, { size: 'S' }), b = L.generateLevel(12, { size: 'M' });
  const r = L.parseLevels(L.serializeBundle([a, b]));
  assert.equal(r.error, null); assert.equal(r.levels.length, 2); assert.equal(r.skipped, 0);
  assert.equal(JSON.stringify(r.levels[0]), JSON.stringify(L.normalizeLevel(a)));
  assert.equal(JSON.stringify(r.levels[1]), JSON.stringify(L.normalizeLevel(b)));
});

test('parseLevels accepte aussi un niveau seul', () => {
  const d = L.defaultLevel(), r = L.parseLevels(L.serializeLevel(d));
  assert.equal(r.error, null); assert.equal(r.levels.length, 1); assert.equal(r.levels[0].name, d.name);
});

test('parseLevels ignore les entrées invalides d\'un lot et le dit', () => {
  const ok = L.defaultLevel(), txt = JSON.stringify({ format: L.BUNDLE_FORMAT, v: 1, levels: [ok, { format: 'autre' }, null, 42] });
  const r = L.parseLevels(txt);
  assert.equal(r.levels.length, 1); assert.equal(r.skipped, 3); assert.equal(r.error, null);
});

test('parseLevels refuse un fichier étranger, un lot vide et un texte illisible', () => {
  assert.match(L.parseLevels('{{').error, /JSON/);
  assert.match(L.parseLevels('{"format":"autre"}').error, /format/);
  assert.match(L.parseLevels(JSON.stringify({ format: L.BUNDLE_FORMAT, v: 1, levels: [] })).error, /aucun niveau/);
  assert.match(L.parseLevels(JSON.stringify({ format: L.BUNDLE_FORMAT, v: 99, levels: [] })).error, /Version/);
});

test('sameLevel reconnaît une carte identique et distingue une carte modifiée', () => {
  const a = L.generateLevel(5, { size: 'S' }), b = JSON.parse(JSON.stringify(a));
  assert.equal(L.sameLevel(a, b), true);
  b.start.x += 1; assert.equal(L.sameLevel(a, b), false);
  assert.equal(L.sameLevel(a, L.generateLevel(6, { size: 'S' })), false);
});
