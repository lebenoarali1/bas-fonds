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
  assert.equal(n.triggers[0].r, 40); assert.equal(n.triggers[0].text.length, 100);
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

test('falaise de bord : rien à l\'intérieur, un mur de plus de 40 m juste après le bord', () => {
  const d = L.defaultLevel(), big = L.cloneLevel(d); big.half = 110; const H = L.makeHeight(d);
  const wide = L.cloneLevel(d); wide.terrain.faults = []; const Hn = L.makeHeight(wide);
  // même relief dedans avec ou sans failles : la falaise n'ajoute rien à l'intérieur du carré
  for (let x = -108; x <= 108; x += 12) for (let z = -108; z <= 108; z += 12) assert.ok(Math.abs(H(x, z) - Hn(x, z)) < 1e-9, 'relief intérieur inchangé en ' + x + ',' + z);
  // les côtés sans faille : mur haut, plus haut que le niveau 4 (32 m) et que tout le relief du fond
  const base = H(0, 0);
  for (const [x, z] of [[125, -30], [-125, 30], [30, 125 - 0.0], [-30, -125]]) assert.ok(H(x, z) - base > 36, 'mur de plus de 36 m en ' + x + ',' + z + ' : ' + (H(x, z) - base).toFixed(1));
  assert.ok(L.CLIFF_H > 32, 'la falaise dépasse le niveau 4');
  // la paroi est raide : quelques mètres suffisent pour monter de 30 m
  let steep = 0; for (let x = 108; x < 125; x += 0.5) steep = Math.max(steep, Math.abs(H(x + 0.5, -60) - H(x, -60)) / 0.5); assert.ok(steep > 3, 'pente max ' + steep.toFixed(1));
});

test('canyon : la profondeur est réglable, enregistrée, bornée, et les parois sont raides', () => {
  const d = L.defaultLevel(); assert.equal(d.terrain.canyonDepth, L.DEF_CANYON_DEPTH);
  const depth = (dd) => { const H = L.makeHeight(dd); return H(40, -10) - H(40, -22); }; // bord éloigné moins centre
  const dd = L.cloneLevel(d); dd.terrain.canyonDepth = 4; const shallow = depth(dd); dd.terrain.canyonDepth = 12; const deep = depth(dd);
  assert.ok(deep > shallow + 5, 'plus profond : ' + shallow.toFixed(1) + ' puis ' + deep.toFixed(1));
  const H = L.makeHeight(d); assert.ok(H(40, -10) - H(40, -22) > 5, 'le canyon par défaut fait plus de 5 m de profondeur');
  const n = L.normalizeLevel({ ...d, terrain: { ...d.terrain, canyonDepth: 99 } }); assert.equal(n.terrain.canyonDepth, L.CANYON_DEPTH_RANGE[1]);
  const o = L.normalizeLevel({ ...d, terrain: { ...d.terrain, canyonDepth: undefined } }); assert.equal(o.terrain.canyonDepth, L.DEF_CANYON_DEPTH);
});

test('failles : zone marchable, trajet par la bouche, relief bas dans le couloir', () => {
  const d = L.emptyLevel(); d.half = 90; d.terrain.faults = [[90, 20, Math.PI / 2, 24, 6]]; const n = L.normalizeLevel(d), W = L.makeWalk(n), H = L.makeHeight(n);
  assert.ok(W.walk(0, 0) && W.walk(88, 20, 0.9), 'le carré est marchable');
  assert.ok(!W.walk(95, 50) && !W.walk(95, 0), 'la falaise ne l\'est pas');
  assert.ok(W.walk(100, 20, 0.9) && W.walk(110, 20, 0.9), 'le couloir est marchable');
  assert.ok(!W.walk(100, 25), 'les parois du couloir ne le sont pas');
  assert.ok(W.walk(114, 20, 0.9) && W.walk(114, 25, 0.9), 'la salle du fond est plus large que le couloir');
  assert.ok(!W.walk(125, 20), 'au delà du fond, c\'est la roche');
  const [cx, cz] = W.clampTo(140, 80, 0.9); assert.ok(W.walk(cx, cz, 0.9 - 1e-6), 'un point hors zone est ramené dans la zone : ' + cx + ',' + cz);
  assert.deepEqual(W.clampTo(10, 10, 0.9), [10, 10]);
  assert.equal(W.regionOf(0, 0), -1); assert.equal(W.regionOf(105, 20), 0);
  assert.equal(W.route(0, 0, 40, 40).length, 1, 'même région : tout droit');
  /** Vrai si tous les segments d'un trajet, du départ au dernier point, restent dans la zone marchable. */
  const legsOk = (from, pts) => { let p = from; return pts.every((q) => { const ok = W.clear(p[0], p[1], q[0], q[1], 0.85); p = q; return ok; }); };
  const r = W.route(0, 0, 112, 20); assert.deepEqual(r[r.length - 1], [112, 20]); assert.ok(legsOk([0, 0], r), 'chaque tronçon reste dans la zone'); assert.ok(r.length > 1 && r[0][0] > 90, 'on passe par la bouche : ' + JSON.stringify(r));
  const back = W.route(112, 20, 0, 0); assert.deepEqual(back[back.length - 1], [0, 0]); assert.ok(legsOk([112, 20], back));
  const mid = H(100, 20), wall = H(100, 30), top = H(0, 0);
  assert.ok(wall - mid > 30 && mid - top < 6, 'couloir bas entre deux parois hautes : ' + [mid, wall, top].map((v) => v.toFixed(1)));
  assert.ok(L.faultReach(n) > 20, 'portée de la faille');
  assert.equal(L.faultReach(L.emptyLevel()), 0);
});

test('failles : fichier réparé, bornes, anciennes cartes sans faille, aller retour', () => {
  const old = L.normalizeLevel({ format: L.FORMAT, v: 1, name: 'ancienne', half: 80, terrain: { canyon: [[0, 0], [10, 10]] } });
  assert.deepEqual(old.terrain.faults, []); assert.equal(old.terrain.canyonDepth, L.DEF_CANYON_DEPTH);
  const bad = L.normalizeLevel({ half: 80, terrain: { faults: [[500, -500, 'x', 1, 99], 'z', [1, 2], ...Array.from({ length: 20 }, () => [80, 0, 0, 20, 5])] } });
  assert.equal(bad.terrain.faults.length, 6, 'les entrées invalides sont écartées avant la limite'); assert.ok(bad.terrain.faults.length <= L.LIMITS.faults); assert.deepEqual(bad.terrain.faults[0], [80, -80, 0, L.FAULT_RANGES.len[0], L.FAULT_RANGES.wid[1]]);
  const g = L.generateLevel(11, { size: 'M' }), back = L.parseLevel(L.serializeLevel(g)).level; assert.ok(L.sameLevel(g, back)); assert.deepEqual(back.terrain.faults, g.terrain.faults);
});

test('failles générées : 2, 3 ou 4 selon la taille, au bord, loin du départ, cartes toujours valides', () => {
  const want = { S: 2, M: 3, L: 4 };
  for (let seed = 1; seed <= 60; seed++) for (const size of ['S', 'M', 'L']) {
    const g = L.generateLevel(seed, { size }), half = g.half;
    assert.ok(g.terrain.faults.length >= 1 && g.terrain.faults.length <= want[size], 'nombre de failles ' + g.terrain.faults.length + ' (graine ' + seed + ', ' + size + ')');
    g.terrain.faults.forEach((f) => {
      const x = Math.abs(f[0]), z = Math.abs(f[1]); assert.ok(Math.abs(Math.max(x, z) - half) < 0.01, 'bouche sur le bord');
      assert.ok(Math.hypot(f[0] - g.start.x, f[1] - g.start.z) >= 30 && Math.hypot(f[0] - g.objective.x, f[1] - g.objective.z) >= 24, 'loin du départ et de l\'objectif');
      const e = L.faultGeom(f); assert.ok(Math.max(Math.abs(e.ex), Math.abs(e.ez)) > half + 8, 'le fond est dans la falaise');
    });
    const v = L.validateLevel(g); assert.equal(v.errors, 0, 'graine ' + seed + ' ' + size + ' : ' + JSON.stringify(v.issues.filter((i) => i.sev === 'error')));
    assert.ok(g.terrain.canyonDepth >= 6.5 && g.terrain.canyonDepth <= 11, 'profondeur de canyon générée');
  }
  assert.equal(L.generateLevel(5, { faults: false }).terrain.faults.length, 0);
  assert.deepEqual(L.generateLevel(5).terrain.faults, L.generateLevel(5).terrain.faults, 'même graine, mêmes failles');
  assert.equal(L.genParams({}).faults, true); assert.equal(L.genParams({ faults: 0 }).faults, false);
});

test('validation des failles : bouche loin du bord, faille trop courte, message dans une salle', () => {
  const d = L.defaultLevel(); assert.equal(d.terrain.faults.length, 4); assert.equal(L.validateLevel(d).warns, 0, 'le grand récif reste sans avertissement');
  const a = L.cloneLevel(d); a.terrain.faults.push([40, 40, 0, 20, 5]);
  assert.ok(L.validateLevel(a).issues.some((i) => i.code === 'fault-detached'), 'bouche loin du bord');
  const b = L.cloneLevel(d); b.terrain.faults.push([110, 0, -Math.PI / 2, 12, 5]);
  assert.ok(L.validateLevel(b).issues.some((i) => i.code === 'fault-short'), 'faille dirigée vers l\'intérieur');
  const c = L.cloneLevel(d); c.triggers.push({ t: 'msg', x: 136, z: 38, r: 6, text: 'ok' }); const rc = L.validateLevel(c); assert.ok(!rc.issues.some((i) => i.code === 'trigger-out'), 'un message dans une salle est valide');
  const e = L.cloneLevel(d); e.triggers.push({ t: 'msg', x: 150, z: -90, r: 6, text: 'hors' }); assert.ok(L.validateLevel(e).issues.some((i) => i.code === 'trigger-out'));
  d.terrain.faults.forEach((f) => { const g = L.faultGeom(f); assert.ok(d.triggers.some((t) => Math.hypot(t.x - g.ex, t.z - g.ez) < 1 && t.text.length <= 80), 'chaque salle a son message'); });
});

/* ---------- grottes : falaise en salles et passages */

test('la Grande grotte est valide, sans erreur ni avertissement', () => {
  const d = L.grandeGrotte(), v = L.validateLevel(d);
  assert.equal(v.errors, 0, JSON.stringify(v.issues));
  assert.equal(v.warns, 0, JSON.stringify(v.issues));
  assert.ok(L.caveOn(d));
  assert.ok(d.terrain.cave.rooms.length >= 6);
  assert.equal(JSON.stringify(L.grandeGrotte()), JSON.stringify(L.grandeGrotte()));
  assert.equal(L.BUILTIN_LEVELS.grotte().name, d.name);
  assert.equal(L.BUILTIN_LEVELS.recif().name, L.defaultLevel().name);
});

test('une carte carrée n\'a pas de grotte', () => {
  assert.equal(L.caveOn(L.defaultLevel()), false);
  assert.equal(L.caveOn(L.generateLevel(3, { size: 'M' })), false);
});

test('normalizeLevel nettoie les salles et passages et borne leurs valeurs', () => {
  const d = L.emptyLevel('x');
  d.terrain.cave = { rooms: [[0, 0, 500, 2, 9], [1e6, -1e6, 20, 20, 0], 'x', [1, 2, 3]], passages: [[0, 0, 30, 30, 99], [1, 2], [0, 0, 5, 5, 1]] };
  const n = L.normalizeLevel(d);
  assert.equal(n.terrain.cave.rooms.length, 2);
  n.terrain.cave.rooms.forEach((r) => { assert.ok(r[2] >= L.ROOM_RANGES.r[0] && r[2] <= L.ROOM_RANGES.r[1]); assert.ok(r[3] >= L.ROOM_RANGES.r[0] && r[3] <= L.ROOM_RANGES.r[1]); assert.ok(Math.abs(r[0]) <= n.half && Math.abs(r[1]) <= n.half); });
  assert.equal(n.terrain.cave.passages.length, 2);
  n.terrain.cave.passages.forEach((p) => assert.ok(p[4] >= L.ROOM_RANGES.w[0] && p[4] <= L.ROOM_RANGES.w[1]));
  // sans salle, les passages disparaissent
  const e = L.emptyLevel('y'); e.terrain.cave = { rooms: [], passages: [[0, 0, 10, 10, 8]] };
  assert.equal(L.normalizeLevel(e).terrain.cave.passages.length, 0);
});

test('la grotte survit à un aller retour JSON', () => {
  const d = L.grandeGrotte(), r = L.parseLevel(L.serializeLevel(d));
  assert.ok(!r.error, r.error);
  assert.equal(L.sameLevel(d, r.level), true);
});

test('la distance au bord est négative dans les salles, positive dans la roche', () => {
  const d = L.grandeGrotte(), SD = L.edgeSD(d);
  d.terrain.cave.rooms.forEach((r) => assert.ok(SD(r[0], r[1]) < -3, 'centre de salle ' + r));
  assert.ok(SD(-105, 105) > 0, 'coin hors grotte');
  // un passage est ouvert en son milieu
  const p = d.terrain.cave.passages[0];
  assert.ok(SD((p[0] + p[2]) / 2, (p[1] + p[3]) / 2) < 0);
});

test('en grotte, on ne marche que dans la grotte', () => {
  const d = L.grandeGrotte(), W = L.makeWalk(d);
  assert.equal(W.walk(d.start.x, d.start.z, 1), true);
  assert.equal(W.walk(d.objective.x, d.objective.z, 1), true);
  assert.equal(W.walk(100, 105, 1), false);
  const c = W.clampTo(-105, 105, 1);
  assert.ok(W.walk(c[0], c[1], 0.9), 'clampTo ramène dans la grotte');
});

test('un itinéraire entre deux salles passe par un passage, pas par la roche', () => {
  const d = L.grandeGrotte(), W = L.makeWalk(d), a = d.terrain.cave.rooms[0], b = d.terrain.cave.rooms[2];
  assert.equal(W.clear(a[0], a[1], b[0], b[1], 0.9), false, 'la ligne droite traverse la roche');
  const r = W.route(a[0], a[1], b[0], b[1]);
  assert.ok(r.length > 1);
  for (let i = 1; i < r.length; i++) assert.equal(W.clear(r[i - 1][0], r[i - 1][1], r[i][0], r[i][1], 0.5), true, 'segment ' + i + ' libre');
  assert.ok(Math.hypot(r[r.length - 1][0] - b[0], r[r.length - 1][1] - b[1]) < 2);
});

test('la vue est coupée par la roche', () => {
  const d = L.grandeGrotte(), W = L.makeWalk(d), a = d.terrain.cave.rooms[0], b = d.terrain.cave.rooms[5];
  assert.equal(W.clear(a[0], a[1], b[0], b[1], 0), false);
  assert.equal(W.clear(a[0], a[1], a[0] + 3, a[1] + 1, 0), true);
});

test('le relief monte en falaise hors de la grotte et reste bas dedans', () => {
  const d = L.grandeGrotte(), H = L.makeHeight(d), r = d.terrain.cave.rooms[4];
  assert.ok(H(r[0], r[1]) < 8, 'sol de la salle ' + H(r[0], r[1]));
  assert.ok(H(105, -105) > 20, 'falaise ' + H(105, -105));
});

test('toutes les salles de la grotte sont atteignables depuis le départ', () => {
  const d = L.grandeGrotte(), W = L.makeWalk(d), s = d.start;
  d.terrain.cave.rooms.forEach((r, i) => {
    const route = W.route(s.x, s.z, r[0], r[1]);
    assert.ok(route.length >= 1);
    const end = route[route.length - 1];
    assert.ok(Math.hypot(end[0] - r[0], end[1] - r[1]) < 3, 'salle ' + i);
  });
});

test('génération en grotte : valide, déterministe, dans toutes les tailles', () => {
  for (const size of ['S', 'M', 'L']) {
    for (let seed = 1; seed <= 12; seed++) {
      const g = L.generateLevel(seed, { size, shape: 'cave', rooms: 3 + (seed % 5), enemies: 8 }), v = L.validateLevel(g);
      assert.ok(L.caveOn(g), 'cave ' + size + seed);
      assert.equal(v.errors, 0, size + ' ' + seed + ' ' + JSON.stringify(v.issues.filter((i) => i.sev === 'error')));
      assert.equal(JSON.stringify(g), JSON.stringify(L.generateLevel(seed, { size, shape: 'cave', rooms: 3 + (seed % 5), enemies: 8 })));
    }
  }
});

test('le nombre de salles demandé est respecté (avec alcôves en plus)', () => {
  for (const n of [3, 5, 7]) {
    const g = L.generateLevel(9, { size: 'L', shape: 'cave', rooms: n });
    assert.ok(g.terrain.cave.rooms.length >= n && g.terrain.cave.rooms.length <= L.LIMITS.rooms, n + ' -> ' + g.terrain.cave.rooms.length);
    assert.ok(g.terrain.cave.passages.length >= n - 1);
  }
});

test('genParams accepte forme et salles, et retombe sur les valeurs par défaut', () => {
  assert.equal(L.genParams({}).shape, 'square');
  assert.equal(L.genParams({ shape: 'cave' }).shape, 'cave');
  assert.equal(L.genParams({ shape: 'n\'importe quoi' }).shape, 'square');
  assert.equal(L.genParams({ rooms: 99 }).rooms, 7);
  assert.equal(L.genParams({ rooms: 0 }).rooms, 3);
});

test('une faille dans une carte carrée reste inchangée par le mode grotte', () => {
  const a = JSON.stringify(L.generateLevel(21, { size: 'M', faults: true })), b = JSON.stringify(L.generateLevel(21, { size: 'M', faults: true, shape: 'square' }));
  assert.equal(a, b);
});

test('validation : une salle isolée et une salle hors carte sont signalées', () => {
  const d = L.grandeGrotte();
  d.terrain.cave.passages = d.terrain.cave.passages.filter((p) => !(Math.abs(p[2] - 98) < 1 && Math.abs(p[3] - 94) < 1));
  const v = L.validateLevel(d);
  assert.ok(v.issues.some((i) => /salle|inaccessible|atteign/i.test(i.msg)), JSON.stringify(v.issues));
  const e = L.grandeGrotte(); e.enemies[0].pts[0] = [-105, 105];
  assert.ok(L.validateLevel(e).errors > 0, 'un garde dans la roche est une erreur');
});

test('bouches : normalizeLevel les nettoie, les borne et les écarte sans salle', () => {
  const d = L.grandeGrotte();
  d.terrain.cave.mouths = [[-300, 72, 'x', 99], [0, 110, 0], [1, 2, 3, 4], 'n', null];
  const m = L.normalizeLevel(JSON.parse(JSON.stringify(d))).terrain.cave.mouths;
  assert.deepEqual(m, [[-110, 72, 0, L.MOUTH_RANGES.w[1]], [1, 2, 3, L.MOUTH_RANGES.w[0]]]);
  d.terrain.cave.mouths = Array.from({ length: 9 }, (_, i) => [i, 0, 0, 15]);
  assert.equal(L.normalizeLevel(JSON.parse(JSON.stringify(d))).terrain.cave.mouths.length, L.LIMITS.mouths);
  const e = L.emptyLevel('sans salle'); e.terrain.cave.mouths = [[1, 2, 3, 15]];
  assert.deepEqual(L.normalizeLevel(e).terrain.cave, { rooms: [], passages: [], mouths: [] });
  const old = L.grandeGrotte(); delete old.terrain.cave.mouths;
  assert.deepEqual(L.normalizeLevel(JSON.parse(JSON.stringify(old))).terrain.cave.mouths, []);
});

test('bouches : le couloir part vers l\'extérieur dans la direction du lacet', () => {
  const up = L.mouthGeom([10, 110, 0, 14]), right = L.mouthGeom([110, -4, Math.PI / 2, 20]);
  assert.ok(Math.abs(up.dx) < 1e-9 && Math.abs(up.dz - 1) < 1e-9);
  assert.ok(Math.abs(right.dx - 1) < 1e-9 && Math.abs(right.dz) < 1e-9);
  assert.equal(up.segs.length, 3);
  assert.ok(up.segs[0][4] < up.segs[1][4] && up.segs[1][4] < up.segs[2][4], 'la bouche s\'évase');
  assert.ok(up.segs[2][3] > 110 + 100, 'elle se perd en mer');
});

test('bouches : la falaise s\'ouvre sur la mer, mais on ne sort pas de la carte', () => {
  const d = L.grandeGrotte(), SD = L.edgeSD(d), W = L.makeWalk(d), H = L.makeHeight(d);
  assert.ok(SD(-130, 72) < 0, 'le couloir est ouvert au delà du bord');
  assert.ok(SD(-130, 100) > 0, 'la roche reste fermée à côté');
  assert.ok(H(-130, 72) < 8, 'sol bas dans la bouche ' + H(-130, 72));
  assert.ok(H(-130, 100) > 20, 'falaise à côté ' + H(-130, 100));
  assert.equal(W.walk(-108.5, 72, 0.8), true, 'on marche jusqu\'au bord');
  assert.equal(W.walk(-111, 72, 0), false, 'pas au delà du bord');
  assert.equal(W.walk(-140, 72, 0), false);
  const c = W.clampTo(-140, 72, 0.8);
  assert.ok(Math.abs(c[0]) <= 110 && W.walk(c[0], c[1], 0.7), 'clampTo ramène à la limite : ' + c);
  assert.equal(W.clear(-100, 72, -140, 72, 0.5), false);
});

test('la Grande grotte a une entrée et une sortie : départ à l\'une, épave à l\'autre', () => {
  const d = L.grandeGrotte(), M = d.terrain.cave.mouths, roles = L.mouthRoles(d);
  assert.equal(M.length, 2);
  assert.deepEqual(roles, ['Entrée', 'Sortie']);
  const dist = (p, m) => Math.hypot(p.x - m[0], p.z - m[1]);
  assert.ok(dist(d.start, M[0]) < 25, 'départ près de l\'entrée ' + dist(d.start, M[0]));
  assert.ok(dist(d.objective, M[1]) < 25, 'épave près de la sortie ' + dist(d.objective, M[1]));
  assert.ok(dist(d.start, M[1]) > 100 && dist(d.objective, M[0]) > 100, 'bouches aux deux bouts');
  const W = L.makeWalk(d), r = W.route(d.start.x, d.start.z, d.objective.x, d.objective.z);
  assert.ok(r.length >= 2, 'il faut traverser la grotte');
  L.HERO_OFFSETS.forEach((_, i) => { const p = L.heroStart(d, i); assert.equal(W.walk(p.x, p.z, 0.8), true, 'héros ' + (i + 1) + ' dans la grotte'); });
});

test('validation des bouches : coupée de la grotte, loin du bord, tournée vers l\'intérieur', () => {
  const a = L.grandeGrotte(); a.terrain.cave.passages = a.terrain.cave.passages.filter((p) => !(p[2] === -110 && p[3] === 72));
  assert.ok(L.validateLevel(a).issues.some((i) => i.code === 'mouth-closed'), 'passage retiré');
  const b = L.grandeGrotte(); b.terrain.cave.mouths[1] = [0, 0, 0, 15];
  assert.ok(L.validateLevel(b).issues.some((i) => i.code === 'mouth-detached'), 'bouche au centre');
  const c = L.grandeGrotte(); c.terrain.cave.mouths[0][2] = Math.PI / 2;
  assert.ok(L.validateLevel(c).issues.some((i) => i.code === 'mouth-inward'), 'bouche vers l\'intérieur');
  const d = L.grandeGrotte(); d.terrain.cave.mouths = [];
  const v = L.validateLevel(d);
  assert.equal(v.errors, 0); assert.ok(v.issues.some((i) => i.code === 'no-mouth'), 'grotte fermée signalée en info');
  assert.deepEqual(L.mouthRoles(d), []);
});

test('grottes générées : une entrée près du départ, une sortie près de l\'épave, toujours valides', () => {
  let n = 0;
  for (const size of ['S', 'M', 'L']) for (let s = 1; s <= 12; s++) {
    const g = L.generateLevel(s * 6151 + 5, { shape: 'cave', size }), M = g.terrain.cave.mouths, v = L.validateLevel(g), tag = size + s;
    assert.equal(v.errors, 0, tag + ' ' + JSON.stringify(v.issues));
    assert.equal(v.warns, 0, tag + ' ' + JSON.stringify(v.issues));
    assert.equal(M.length, 2, tag);
    assert.deepEqual(L.mouthRoles(g), ['Entrée', 'Sortie'], tag);
    M.forEach((m) => assert.ok(Math.max(Math.abs(m[0]), Math.abs(m[1])) === g.half, tag + ' sur le bord'));
    assert.ok(Math.hypot(g.start.x - M[0][0], g.start.z - M[0][1]) < 40, tag + ' départ près de l\'entrée');
    assert.ok(Math.hypot(g.objective.x - M[1][0], g.objective.z - M[1][1]) < 14, tag + ' épave près de la sortie');
    assert.ok(g.terrain.cave.passages.length <= L.LIMITS.passages, tag);
    assert.equal(JSON.stringify(g), JSON.stringify(L.generateLevel(s * 6151 + 5, { shape: 'cave', size })), tag + ' déterministe');
    n++;
  }
  assert.equal(n, 36);
});

test('une carte carrée n\'a jamais de bouche', () => {
  const g = L.generateLevel(31, { size: 'M' });
  assert.deepEqual(g.terrain.cave, { rooms: [], passages: [], mouths: [] });
  assert.deepEqual(L.mouthRoles(g), []);
});

/* ------------------------------------------------------------ coraux dangereux */
/** Niveau de base pour les tests de zones dangereuses : carré vide, départ et objectif éloignés. */
const hazLevel = (objects) => { const l = L.emptyLevel('essai'); l.start = { x: -60, z: 0 }; l.objective = { x: 60, z: 0 }; l.objects = objects; return l; };

test('corail dangereux : le rayon est borné, un corail ordinaire garde exactement son ancien format', () => {
  const n = L.normalizeLevel(hazLevel([
    { t: 'bommie', x: 0, z: 0, s: 2, sy: 1, yaw: 0 },
    { t: 'bommie', x: 10, z: 0, s: 2, sy: 1, yaw: 0, hz: 8 },
    { t: 'bommie', x: 20, z: 0, s: 2, sy: 1, yaw: 0, hz: 0.5 },
    { t: 'bommie', x: 30, z: 0, s: 2, sy: 1, yaw: 0, hz: 999 },
    { t: 'bommie', x: 40, z: 0, s: 2, sy: 1, yaw: 0, hz: -4 },
    { t: 'pillar', x: 50, z: 0, r: 2, h: 7, yaw: 0, hz: 9 },
  ]));
  assert.ok(!('hz' in n.objects[0]), 'pas de champ pour un corail ordinaire');
  assert.equal(n.objects[1].hz, 8);
  assert.equal(n.objects[2].hz, L.HAZARD_MIN, 'trop petit : ramené au minimum');
  assert.equal(n.objects[3].hz, L.HAZARD_MAX, 'trop grand : ramené au maximum');
  assert.ok(!('hz' in n.objects[4]), 'négatif : corail ordinaire');
  assert.ok(!('hz' in n.objects[5]), 'seule une tête de corail peut être dangereuse');
  assert.deepEqual(L.hazardsOf(n).map((h) => [h.x, h.r, h.o]), [[10, 8, 1], [20, L.HAZARD_MIN, 2], [30, L.HAZARD_MAX, 3]]);
  assert.deepEqual(L.hazardsOf(L.defaultLevel()), [], 'aucune zone dangereuse dans les cartes livrées');
  assert.deepEqual(JSON.parse(JSON.stringify(L.normalizeLevel(n))), JSON.parse(JSON.stringify(n)), 'normaliser deux fois ne change rien');
});

test('zones dangereuses : repousser un point sur le bord, point dedans, marge', () => {
  const hz = [{ x: 0, z: 0, r: 10 }];
  assert.ok(L.inHazard(hz, 3, 4));
  assert.ok(!L.inHazard(hz, 10, 0), 'le bord est dehors');
  assert.ok(L.inHazard(hz, 10.5, 0, 1), 'avec une marge');
  const [x, z] = L.outOfHazards(hz, 3, 4, 0.3);
  assert.ok(Math.abs(Math.hypot(x, z) - 10.3) < 1e-6, 'sur le bord plus la marge');
  assert.ok(Math.abs(z / x - 4 / 3) < 1e-6, 'dans la même direction');
  assert.deepEqual(L.outOfHazards(hz, 30, 0), [30, 0], 'un point libre ne bouge pas');
  const [cx, cz] = L.outOfHazards(hz, 0, 0); assert.ok(Math.hypot(cx, cz) > 10, 'même au centre exact');
  // deux zones qui se chevauchent : le point finit hors des deux
  const two = [{ x: 0, z: 0, r: 8 }, { x: 6, z: 0, r: 8 }], [ax, az] = L.outOfHazards(two, 3, 0.5);
  assert.ok(!L.inHazard(two, ax, az, -0.01), 'hors des deux zones : ' + ax + ', ' + az);
});

test('détour : un chemin qui traverse une zone la longe, sans jamais y entrer, et garde ses extrémités', () => {
  const hz = [{ x: 0, z: 0, r: 8 }], path = [[-30, 0], [30, 0]];
  const out = L.detour(path, hz, 0.5);
  assert.deepEqual(out[0], [-30, 0]); assert.deepEqual(out[out.length - 1], [30, 0]);
  assert.ok(out.length > 2, 'des points de passage ont été ajoutés');
  const dist = (a, b, c) => { const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz, t = Math.max(0, Math.min(1, ((c.x - a[0]) * dx + (c.z - a[1]) * dz) / l2)); return Math.hypot(c.x - a[0] - dx * t, c.z - a[1] - dz * t); };
  for (let i = 1; i < out.length; i++) assert.ok(dist(out[i - 1], out[i], hz[0]) >= hz[0].r - 1e-6, 'le segment ' + i + ' reste hors de la zone');
  // un chemin qui ne touche rien est rendu tel quel
  assert.deepEqual(L.detour([[-30, 20], [30, 20]], hz), [[-30, 20], [30, 20]]);
  // plusieurs zones sur le trajet, et un trajet en plusieurs segments
  const many = [{ x: -18, z: 1, r: 6 }, { x: 14, z: 2, r: 6 }, { x: 27, z: -3, r: 5 }, { x: 8, z: -6, r: 4 }], o2 = L.detour([[-40, 0], [0, 0], [40, 0]], many, 0.5);
  assert.ok(o2.length > 3);
  for (let i = 1; i < o2.length; i++) for (const c of many) assert.ok(dist(o2[i - 1], o2[i], c) >= c.r - 1e-6, 'segment ' + i + ' hors de la zone ' + c.x);
  // départ ou arrivée dans la zone : on ne fabrique pas de détour absurde
  assert.deepEqual(L.detour([[0, 0], [30, 0]], hz), [[0, 0], [30, 0]]);
});

test('zones dangereuses : elles comptent pour l\'accessibilité et la validation', () => {
  const ok = hazLevel([{ t: 'bommie', x: 0, z: 0, s: 2, sy: 1, yaw: 0, hz: 10 }]);
  assert.equal(L.validateLevel(L.normalizeLevel(ok)).errors, 0, 'une zone au milieu se contourne');
  // un mur de zones qui enferme l'objectif : inaccessible
  const wall = []; for (let z = -110; z <= 110; z += 12) wall.push({ t: 'bommie', x: 0, z, s: 2, sy: 1, yaw: 0, hz: 10 });
  const closed = L.validateLevel(L.normalizeLevel(hazLevel(wall)));
  assert.ok(closed.issues.some((i) => i.code === 'unreachable'), JSON.stringify(closed.issues.map((i) => i.code)));
  // départ dans une zone, objectif dans une zone
  const s = L.validateLevel(L.normalizeLevel(hazLevel([{ t: 'bommie', x: -60, z: 0, s: 2, sy: 1, yaw: 0, hz: 6 }])));
  assert.ok(s.issues.some((i) => i.code === 'hazard-start' && i.sev === 'error'));
  const g = L.validateLevel(L.normalizeLevel(hazLevel([{ t: 'bommie', x: 60, z: 0, s: 2, sy: 1, yaw: 0, hz: 6 }])));
  assert.ok(g.issues.some((i) => i.code === 'hazard-goal' && i.sev === 'error'));
  // les gardes ne sont pas gênés : une patrouille dans une zone n'est pas une erreur
  const e = hazLevel([{ t: 'bommie', x: 0, z: 40, s: 2, sy: 1, yaw: 0, hz: 10 }]); e.enemies = [{ k: 'baudroie', lv: 0, heading: 0, pts: [[-8, 40], [8, 40]] }];
  assert.equal(L.validateLevel(L.normalizeLevel(e)).issues.filter((i) => i.sev === 'error').length, 0);
  assert.equal(L.validateLevel(L.normalizeLevel(ok)).stats.hazards, 1);
});

test('baleine : ses points peuvent survoler une falaise, mais pas sortir de la carte', () => {
  const l = hazLevel([]); l.enemies = [{ k: 'baleine', lv: 4, heading: 0, pts: [[0, 0], [30, 0], [30, 30]] }];
  const base = L.normalizeLevel(l), half = base.half;
  // un point sur la falaise de bord (hors de la zone marchable) reste permis pour la baleine
  base.enemies[0].pts[1] = [half - 0.5, 0];
  const v = L.validateLevel(base);
  assert.ok(!v.issues.some((i) => i.code === 'enemy-out'), JSON.stringify(v.issues));
  base.enemies[0].pts[1] = [half + 5, 0];
  assert.ok(L.validateLevel(base).issues.some((i) => i.code === 'enemy-out'), 'hors de la carte');
  // un baudroie au même endroit serait une erreur
  base.enemies = [{ k: 'baudroie', lv: 0, heading: 0, pts: [[half - 0.5, 0], [0, 0]] }];
  assert.ok(L.validateLevel(base).issues.some((i) => i.code === 'enemy-out'));
});

/* ------------------------------------------------------------ reliefs infranchissables */
test('relief infranchissable : la 5e valeur d\'une bosse n\'est gardée que pour un relief en bosse, un relief ordinaire garde son format', () => {
  const n = L.normalizeLevel((() => { const l = hazLevel([]); l.terrain.bumps = [[0, 0, 8, 1.2], [20, 0, 8, 1.2, 1], [40, 0, 8, -1, 1], [60, 0, 8, 1.2, 0], [80, 0, 999, 1.2, 1]]; return l; })());
  assert.deepEqual(n.terrain.bumps[0], [0, 0, 8, 1.2], 'une bosse ordinaire n\'a pas de 5e valeur');
  assert.deepEqual(n.terrain.bumps[1], [20, 0, 8, 1.2, 1]);
  assert.deepEqual(n.terrain.bumps[2], [40, 0, 8, -1], 'un creux ne peut pas être infranchissable');
  assert.deepEqual(n.terrain.bumps[3], [60, 0, 8, 1.2]);
  assert.equal(n.terrain.bumps[4][2], 40, 'rayon borné à 40 m'); assert.equal(n.terrain.bumps[4][4], 1);
  assert.deepEqual(L.normalizeLevel(JSON.parse(JSON.stringify(n))).terrain.bumps, n.terrain.bumps, 'normaliser deux fois ne change rien');
  assert.ok(!L.hazardsOf(L.defaultLevel()).length, 'aucune zone dans les cartes livrées');
});

test('relief infranchissable : sa bosse devient une zone dangereuse entière, comme un corail dangereux', () => {
  const l = hazLevel([{ t: 'bommie', x: 0, z: 40, s: 2, sy: 1, yaw: 0, hz: 6 }]); l.terrain.bumps = [[10, 0, 12, 1.4, 1], [-20, 0, 8, 1.2]];
  const n = L.normalizeLevel(l), hz = L.hazardsOf(n);
  assert.deepEqual(hz.map((h) => [h.x, h.z, h.r, h.o, h.b]), [[0, 40, 6, 0, undefined], [10, 0, 12, -1, 0]]);
  assert.ok(L.inHazard(hz, 15, 3) && !L.inHazard(hz, -20, 0), 'la bosse ordinaire reste franchissable');
  assert.equal(L.validateLevel(n).stats.hazards, 2);
  // un départ sur la bosse, un objectif sur la bosse : erreurs
  const s = hazLevel([]); s.terrain.bumps = [[-60, 0, 10, 1.2, 1]];
  assert.ok(L.validateLevel(L.normalizeLevel(s)).issues.some((i) => i.code === 'hazard-start'));
  const g = hazLevel([]); g.terrain.bumps = [[60, 0, 10, 1.2, 1]];
  assert.ok(L.validateLevel(L.normalizeLevel(g)).issues.some((i) => i.code === 'hazard-goal'));
  // un mur de reliefs infranchissables enferme l'objectif, une seule bosse se contourne
  const wall = hazLevel([]); for (let z = -110; z <= 110; z += 14) wall.terrain.bumps.push([0, z, 12, 1.2, 1]);
  assert.ok(L.validateLevel(L.normalizeLevel(wall)).issues.some((i) => i.code === 'unreachable'));
  const one = hazLevel([]); one.terrain.bumps = [[0, 0, 14, 1.2, 1]];
  assert.equal(L.validateLevel(L.normalizeLevel(one)).errors, 0);
  const out = L.detour([[-40, 0], [40, 0]], L.hazardsOf(L.normalizeLevel(one)), 0.5);
  assert.ok(out.length > 2, 'le trajet contourne la bosse');
});

test('coraux de décor d\'un relief infranchissable : rouges, dans le disque, toujours aux mêmes endroits, en nombre borné', () => {
  const l = hazLevel([]); l.terrain.bumps = [[10, 5, 12, 1.4, 1], [-30, 0, 8, 1.2]];
  const n = L.normalizeLevel(l), a = L.reliefCorals(n), b = L.reliefCorals(L.normalizeLevel(JSON.parse(JSON.stringify(n))));
  assert.ok(a.length >= 2 && a.length <= 12, 'quelques coraux : ' + a.length);
  assert.deepEqual(a, b, 'déterministe');
  for (const c of a) { assert.equal(c.t, 'bommie'); assert.equal(c.hz, 1); assert.ok(Math.hypot(c.x - 10, c.z - 5) <= 12 * 0.85 + 0.02, 'dans le disque'); assert.ok(c.s > 0.8 && c.sy > 0.7); }
  assert.deepEqual(L.reliefCorals(L.normalizeLevel(hazLevel([]))), [], 'rien sans relief infranchissable');
  const big = hazLevel([]); for (let i = 0; i < 200; i++) big.terrain.bumps.push([(i % 20) * 8 - 80, Math.floor(i / 20) * 8 - 40, 30, 1.2, 1]);
  assert.ok(L.reliefCorals(L.normalizeLevel(big)).length <= L.RELIEF_CORALS_MAX);
  assert.equal(L.RELIEF_CORALS_MAX, 600);
});

test('formes de corail : k facultatif, rayon, encombrement', async () => {
  const { CORAL, CORAL_KINDS, coralRadius, normalizeLevel, emptyLevel, obstaclesOf } = await import('../src/level.js');
  assert.deepEqual([...CORAL_KINDS].sort(), Object.keys(CORAL).sort());
  assert.equal(CORAL_KINDS.length, 6);
  assert.equal(coralRadius({ s: 2 }), 2 * CORAL.head.r, 'sans forme : une tête');
  assert.equal(coralRadius({ s: 2, k: 'fan' }), 2 * CORAL.fan.r);
  const L = emptyLevel('k');
  L.objects = [{ t: 'bommie', x: 0, z: 0, s: 2, sy: 1, yaw: 0, k: 'table' }, { t: 'bommie', x: 9, z: 0, s: 2, sy: 1, yaw: 0, k: 'inconnue' }, { t: 'bommie', x: 18, z: 0, s: 2, sy: 1, yaw: 0, k: 'head' }];
  const N = normalizeLevel(L);
  assert.equal(N.objects[0].k, 'table'); assert.equal('k' in N.objects[1], false, 'forme inconnue ignorée'); assert.equal('k' in N.objects[2], false, 'tête : champ omis');
  assert.equal(obstaclesOf(N)[0].r, coralRadius(N.objects[0]));
});

test('équipe de départ : champ facultatif, au moins un héros, omis quand tous sont là', async () => {
  const { teamOf, normalizeLevel, emptyLevel } = await import('../src/level.js');
  assert.deepEqual(teamOf(null), [true, true, true, true]);
  assert.deepEqual(teamOf({ team: [false, false, false, false] }), [true, true, true, true], 'équipe vide refusée');
  const L = emptyLevel('t'); L.team = [true, false, true, false];
  assert.deepEqual(normalizeLevel(L).team, [true, false, true, false]);
  L.team = [true, true, true, true]; assert.equal('team' in normalizeLevel(L), false);
  L.team = [false, false, false, false]; assert.equal('team' in normalizeLevel(L), false);
  L.team = [true, 'x', true, true]; assert.equal('team' in normalizeLevel(L), false);
});
