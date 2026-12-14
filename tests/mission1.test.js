/**
 * @file Tests de la mission 1 : le Bagne de la Vase (NIV19) : effectifs, validation, tracé de référence, liaisons, textes, aller-retour de fichier.
 *
 * Rôle : vérifie que la carte intégrée `bagne` respecte l'annexe A (nombres d'objets, de gardes, de props, de zones, de scènes), passe la validation sans erreur,
 * que chaque liaison d'événement vise une scène ou un héros qui existe, que les textes tiennent dans les limites et ne contiennent ni tiret cadratin ni points de suspension.
 * Utilisé par : npm test.
 * Comment : node --test, sans navigateur.
 * Manipule : mission1.js, level.js, dialog.js.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { bagne, validateLevel, normalizeLevel, BUILTIN_LEVELS, LIMITS, teamOf, heroLock } from '../src/level.js';
import { BAGNE_ROUTE, BAGNE_ROUTE_SPEC, BAGNE_LENGTH, pathLength, pillarLine, PILLAR_R, PILLAR_H, WALL_NORTH_H, WALL_SOUTH_H, WALL_BIG_H, LIGHTHOUSE_PILLAR_H, PRISON_ROOF_Y, WINDOWS, LIGHT_FX, BAGNE_TRIALS, BAGNE_SCROLLS } from '../src/mission1.js';
import { obstaclesOf, obsDist, HERO_R } from '../src/level.js';
import { DIALOG, SPEAKER_IDS } from '../src/dialog.js';
import { propStart } from '../src/props.js';
import { blocksAt } from '../src/level.js';

const L = bagne();

test('carte intégrée : identifiant bagne, nom, demi-côté 90, graine 1, départ et objectif', () => {
  assert.equal(BUILTIN_LEVELS.bagne, bagne);
  assert.equal(L.name, 'Bagne de la Vase'); assert.equal(L.half, 90); assert.equal(L.seed, 1);
  assert.deepEqual(L.start, { x: -83, z: 68 }); assert.deepEqual(L.objective, { x: 66, z: -62 });
});

test('épreuves d’entrée : quatre héros, quatre pouvoirs, quatre zones avec fenêtres et événements distincts', () => {
  assert.deepEqual(BAGNE_TRIALS.map((t) => t.hero), ['seiche', 'murene', 'crabe', 'calamar']);
  assert.deepEqual(BAGNE_TRIALS.map((t) => t.event), ['trial_seiche', 'trial_murene', 'trial_crabe', 'trial_calamar']);
  assert.deepEqual(BAGNE_TRIALS.map((t) => t.skills), [['mirage', 'camo'], ['eclair'], ['fracas'], ['encre']]);
  assert.ok(BAGNE_TRIALS.every((t) => t.r >= 3 && t.lv >= 0 && t.lv <= 4));
});

test('effectifs de l\'annexe A : 6 murs, environ 90 objets, 9 baudroies, 4 globes, 1 sonar, 5 PNJ dont Lampion, 13 à 18 zones, props sur 30', () => {
  assert.equal(L.objects.filter((o) => o.t === 'wall').length, 6);
  assert.ok(L.objects.length >= 85 && L.objects.length <= 100, 'objets : ' + L.objects.length); assert.ok(L.objects.length <= LIMITS.objects);
  assert.equal(L.enemies.filter((e) => e.k === 'baudroie').length, 9); assert.equal(L.enemies.filter((e) => e.k === 'globe').length, 4);
  assert.equal(L.sonars.length, 1);
  assert.equal(L.npcs.filter((n) => n.k !== 'lampion').length, 4); assert.equal(L.npcs.filter((n) => n.k === 'lampion').length, 1);
  assert.ok(L.triggers.length >= 13 && L.triggers.length <= 18, 'zones : ' + L.triggers.length);
  assert.ok(L.props.length <= LIMITS.props); assert.equal(L.scenes.length, 24); assert.ok(L.events.length <= LIMITS.events);
});

test('murs : hauteurs 9, 12 et 28 m, épaisseur 8 m, portes de 14 m entre extrémités', () => {
  const w = L.objects.filter((o) => o.t === 'wall');
  assert.deepEqual(w.map((o) => o.h), [WALL_NORTH_H, WALL_SOUTH_H, WALL_BIG_H, WALL_BIG_H, WALL_BIG_H, WALL_BIG_H]);
  assert.deepEqual(w.map((o) => o.h), [9, 12, 28, 28, 28, 28]); assert.ok(w.every((o) => o.w === 8));
  const door = (a, b) => Math.abs(b.az - a.bz);
  assert.equal(door(w[0], w[1]) + 0, 14); assert.equal(Math.abs(w[3].az - w[2].bz), 14); assert.equal(Math.abs(w[5].az - w[4].bz), 14);
});

test('topologie verticale du Bagne : seuls les murs de 28 m bloquent le niveau 4', () => {
  const w = L.objects.filter((o) => o.t === 'wall');
  const blocked = (top) => [0, 1, 2, 3, 4].filter((n) => blocksAt({ top }, n));
  assert.deepEqual(w.map((o) => blocked(o.h)), [[0, 1], [0, 1], [0, 1, 2, 3, 4], [0, 1, 2, 3, 4], [0, 1, 2, 3, 4], [0, 1, 2, 3, 4]]);
  assert.ok(4 * 6 < WALL_BIG_H - 0.5, 'Murène au niveau 4 reste sous les murs de 28 m');
});

test('piliers : rayon 2 m, hauteur de 9 m, phare à 12 m, jamais deux à moins de 0,9 m, portes libres', () => {
  const p = L.objects.filter((o) => o.t === 'pillar' && o.r === PILLAR_R);
  assert.ok(p.length > 60); assert.ok(p.every((o) => o.h === PILLAR_H && o.h === 9));
  for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) assert.ok(Math.hypot(p[i].x - p[j].x, p[i].z - p[j].z) >= 0.9);
  const line = pillarLine([-90, 44], [-54, 44]); assert.equal(line[0].x, -90); assert.equal(line[line.length - 1].x, -54);
  const door = pillarLine([2, -34], [18, -34], [{ c: 10, d: 8 }]).map((o) => o.x);
  assert.ok(door.includes(4) && door.includes(16), 'piliers de porte à 6 m du centre'); assert.ok(!door.some((x) => x > 4.5 && x < 15.5), 'ouverture libre entre les piliers');
  assert.equal(L.objects.filter((o) => o.t === 'pillar' && o.r === 6).length, 1, 'le pilier du phare');
  assert.equal(L.objects.find((o) => o.t === 'pillar' && o.r === 6).h, LIGHTHOUSE_PILLAR_H);
  assert.equal(L.objects.find((o) => o.t === 'toit').y, PRISON_ROOF_Y);
  assert.equal(L.objects.filter((o) => o.t === 'bommie').length, 8);
});

/** Marge minimale entre un tracé et les obstacles, en mètres (négative si le tracé entre dans un obstacle, rayon du héros compris). */
function clearance(route) {
  const obs = obstaclesOf(L); let m = Infinity;
  for (let s = 1; s < route.length; s++) {
    const [ax, az] = route[s - 1], [bx, bz] = route[s], n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.25);
    for (let i = 0; i <= n; i++) { const x = ax + (bx - ax) * i / n, z = az + (bz - az) * i / n; for (const o of obs) m = Math.min(m, obsDist(o, x, z) - o.r - HERO_R); }
  }
  return m;
}

test('UI13 : huit parchemins du Bagne, chacun à 4–8 m du tracé praticable et avec un texte limité', () => {
  assert.equal(BAGNE_SCROLLS.length, 8);
  const pointDistance = (p) => {
    let best = Infinity;
    for (let i = 1; i < BAGNE_ROUTE.length; i++) {
      const [ax, az] = BAGNE_ROUTE[i - 1], [bx, bz] = BAGNE_ROUTE[i];
      const dx = bx - ax, dz = bz - az, wx = p.x - ax, wz = p.z - az;
      const t = Math.max(0, Math.min(1, (wx * dx + wz * dz) / (dx * dx + dz * dz)));
      best = Math.min(best, Math.hypot(p.x - (ax + t * dx), p.z - (az + t * dz)));
    }
    return best;
  };
  assert.deepEqual(BAGNE_SCROLLS.map((p) => p.id), ['ordres', 'file', 'camera', 'alt', 'zones', 'objets', 'skill', 'combat']);
  assert.ok(BAGNE_SCROLLS.every((p) => p.id.length <= 6 && p.title.length <= 30 && p.text.length <= 280 && p.text.length > 0));
  BAGNE_SCROLLS.forEach((p) => {
    const d = pointDistance(p);
    assert.ok(d >= 4 && d <= 8, p.id + ' : ' + d.toFixed(2) + ' m du tracé');
  });
  assert.equal(L.props.filter((p) => p.k === 'parchemin').length, 8);
  assert.equal(L.props.length, 26, '18 objets existants et 8 parchemins');
});

test('tracé de l\'annexe : 318 m, mais il coupe des bouts de murs ; tracé praticable : même départ et même sortie, 1 m de marge', () => {
  assert.ok(Math.abs(pathLength(BAGNE_ROUTE_SPEC) - BAGNE_LENGTH) < 1, String(pathLength(BAGNE_ROUTE_SPEC)));
  assert.ok(clearance(BAGNE_ROUTE_SPEC) < 0, 'le tracé de l\'annexe n\'est pas praticable');
  assert.deepEqual(BAGNE_ROUTE[0], [-82.5, 67.5]); assert.deepEqual(BAGNE_ROUTE[BAGNE_ROUTE.length - 1], [66, -61.5]);
  assert.ok(clearance(BAGNE_ROUTE) >= 0.9, 'marge ' + clearance(BAGNE_ROUTE));
  const len = pathLength(BAGNE_ROUTE); assert.ok(len > 350 && len < 380, 'longueur ' + len);
  assert.deepEqual(WINDOWS, { crabe: 14, seiche: 11 });
  assert.deepEqual(LIGHT_FX, { treuil: { grp: 'cour', f: 0.5, t: 20 }, lampe: { grp: '', f: 0.75, t: 20 } });
});

test('validation : aucune erreur, un seul avertissement connu (filet_leve sans liaison)', () => {
  const v = validateLevel(L);
  assert.equal(v.errors, 0, JSON.stringify(v.issues.filter((i) => i.sev === 'error')));
  assert.deepEqual(v.issues.filter((i) => i.sev !== 'info').map((i) => i.code + ':' + i.msg.match(/« (\w+) »/)?.[1]), ['event-orphan:filet_leve']);
  assert.equal(v.reach.ok, true);
});

test('héros : Seiche libre, Murène, Crabe et Calamar verrouillés, l\'équipe est de quatre', () => {
  assert.equal(teamOf(L).length, 4);
  const lock = (i) => heroLock(L, i); const ids = ['murene', 'crabe', 'calamar', 'seiche'];
  const byId = Object.fromEntries(ids.map((k) => [k, L.heroStarts.find((e) => e.k === k)]));
  assert.ok(!byId.seiche.locked); assert.ok(byId.murene.locked && byId.crabe.locked && byId.calamar.locked); assert.equal(byId.calamar.lv, 3);
  assert.ok(typeof lock === 'function');
});

test('liaisons : chaque scène et chaque héros visé existent, chaque scène est jouée par une liaison', () => {
  const ids = new Set(L.scenes.map((s) => s.id));
  L.events.filter((b) => b.do === 'scene').forEach((b) => assert.ok(ids.has(b.id), 'scène inconnue ' + b.id));
  L.scenes.forEach((s) => assert.ok(L.events.some((b) => b.do === 'scene' && b.id === s.id), 'scène jamais jouée : ' + s.id));
  ['murene', 'crabe', 'calamar'].forEach((k) => assert.ok(L.events.some((b) => b.do === 'unlock' && b.id === k)));
  const emitted = new Set([...L.props.map((p) => p.ev), ...L.triggers.map((t) => t.ev), 'debut', 'acte3', 'blesse', 'secours', 'sortie_quatre', 'm_apres_crabe', 'c_apres_murene']);
  L.events.forEach((b) => assert.ok(emitted.has(b.ev), 'événement jamais émis : ' + b.ev));
});

test('scènes : cartes P0 et E2, P1 parlée, caméra guidée E1, textes dans les limites, sans tiret cadratin ni points de suspension', () => {
  const by = Object.fromEntries(L.scenes.map((s) => [s.id, s]));
  assert.equal(by.P0.card, true); assert.equal(by.E2.card, true); assert.ok(!by.P1.cam && !by.P1.card && by.P1.lines.length >= 4); assert.ok(by.E1a.cam && by.E1b.cam);
  assert.match(by.P0.lines[0].text, /N° 4112/); assert.match(by.E2.lines[0].text, /N° 4113/);
  const texts = [...L.scenes.flatMap((s) => s.lines.map((l) => l.text)), ...L.triggers.map((t) => t.text || '')];
  texts.forEach((t) => { assert.ok(t.length <= 79, t); assert.ok(!/[—…]/.test(t), t); });
  L.scenes.forEach((s) => { assert.ok(s.lines.length >= 1 && s.lines.length <= LIMITS.lines); s.lines.forEach((l) => { assert.ok(SPEAKER_IDS.includes(l.who)); assert.ok(l.who.length + l.text.length + 2 <= DIALOG.maxChars + 100); }); });
});

test('props : herse du bloc B fermée de 28 m, grande herse ouverte, plafond, marquée alerte ; réservations par héros', () => {
  const p = Object.fromEntries(L.props.map((q) => [q.id, q]));
  assert.equal(propStart(p.herseB), 'closed'); assert.equal(propStart(p.grandeHerse), 'open'); assert.equal(p.herseB.h, 28); assert.deepEqual(p.levierB.opens, ['herseB']); assert.equal(p.levierB.lv, 2);
  assert.equal(p.grandeHerse.full, true); assert.equal(p.grandeHerse.alert, true); assert.equal(p.grandeHerse.h, 28);
  assert.deepEqual(p.ratelier.who, ['seiche']); assert.equal(p.ratelier.need, 'trial_seiche'); assert.deepEqual(p.cageCalamar.who, ['murene']); assert.equal(p.cageCalamar.lv, 3); assert.equal(p.cageCalamar.need, 'trial_murene');
  assert.deepEqual(p.registre.who, ['calamar']); assert.equal(p.registre.need, 'trial_calamar'); assert.deepEqual(p.cageGrande.who, ['crabe']); assert.equal(p.cageGrande.need, 'trial_crabe'); assert.equal(p.celMurene.need, 'cle_prise');
  assert.equal(p.treuil.lv, 4); assert.equal(p.lampe.lv, 4); assert.equal(L.props.filter((q) => q.k === 'lanterne').length, 3);
  assert.equal(L.spawns.length, 2);
  assert.deepEqual(L.props.filter((q) => q.k === 'caserne').map((q) => q.id).sort(), ['caserneNord', 'caserneSud']);
  assert.ok(L.props.filter((q) => q.k === 'caserne').every((q) => propStart(q) === 'open'));
  const barracksLever = L.props.find((q) => q.id === 'levierCaser');
  assert.deepEqual(barracksLever.closes, ['caserneNord', 'caserneSud']);
  assert.deepEqual(barracksLever.who, ['crabe']); assert.equal(barracksLever.lv, 1);
  const leverDist = Math.hypot(barracksLever.x - L.props.find((q) => q.id === 'caserneSud').x, barracksLever.z - L.props.find((q) => q.id === 'caserneSud').z);
  assert.ok(leverDist >= 10 && leverDist <= 20, 'levier à ' + leverDist.toFixed(1) + ' m de la caserne sud');

});

test('aller-retour de fichier : normaliser le JSON de la carte ne change rien', () => {
  assert.deepEqual(normalizeLevel(JSON.parse(JSON.stringify(L))), L);
});
