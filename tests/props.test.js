/**
 * @file Tests des objets interactifs, des herses, des héros enfermés et de la sortie à quatre (ACT11, ACT12, ACT13, NIV16, OBJ07, OBJ08), règles pures et format de niveau.
 *
 * Rôle : verrouiller `props.js` (qui peut se servir d'un objet, durées, herse à états, fermeture à l'alerte), le nettoyage de `props`, `heroStarts` et des champs `all` et `hero` des déclencheurs,
 * l'aller-retour de fichier et les erreurs et avertissements de validation.
 * Utilisé par : npm test.
 * Comment : node:test, props.js et level.js seuls (purs).
 * Manipule : des objets interactifs, des niveaux normalisés.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../src/props.js';
import { LV_H } from '../src/rules.js';
import * as L from '../src/level.js';

const base = (extra = {}) => L.normalizeLevel({ half: 90, start: { x: -70, z: 0 }, objective: { x: 70, z: 0 }, objects: [], enemies: [], sonars: [], ...extra });
const codes = (v) => v.issues.map((i) => i.code);
const none = { has: () => false };

test('ACT19 : zones de ciblage des héros et objets, choix automatique actif par défaut', () => {
  assert.deepEqual(P.ACT, { hoverPx: 28, heroPx: 24, autoHero: true });
});


test('qui peut se servir d\'un objet : autorisation, événement préalable, altitude réelle, refus de 60 caractères au plus', () => {
  const rat = { k: 'ratelier', who: ['seiche'] };
  assert.equal(P.canUse(rat, 'seiche', 0, none, 'closed').ok, true);
  const r = P.canUse(rat, 'crabe', 0, none, 'closed');
  assert.equal(r.ok, false); assert.match(r.msg, /Seiche/); assert.ok(r.msg.length <= 60);
  const cage = { k: 'cage', who: ['seiche'], need: 'cle_prise' };
  assert.equal(P.canUse(cage, 'seiche', 0, none, 'closed').ok, false, 'sans la clé');
  assert.equal(P.canUse(cage, 'seiche', 0, new Set(['cle_prise']), 'closed').ok, true, 'avec la clé');
  const lev = { k: 'levier', lv: 2 };
  assert.equal(P.canUse(lev, 'crabe', 8, none, 'closed').ok, false, 'Crabe à 8 m');
  assert.equal(P.canUse(lev, 'seiche', 2 * LV_H - 0.6, none, 'closed').ok, false, 'sous 11,5 m');
  assert.equal(P.canUse(lev, 'seiche', 2 * LV_H, none, 'closed').ok, true, 'Seiche au niveau 2 : accepté');
  assert.equal(P.altNeeded(2), 11.5); assert.equal(P.altNeeded(0), -0.5);
  assert.equal(P.canUse(lev, 'seiche', 2 * LV_H, none, 'open').ok, false, 'déjà fait');
  assert.equal(P.canUse({ k: 'lanterne' }, 'seiche', 0, none, 'open').ok, false, 'une lanterne est inerte');
  assert.equal(P.canUse({ k: 'caserne' }, 'crabe', 6, none, 'open').ok, false, 'une caserne n\'est pas actionnable');
  assert.equal(P.propStart({ k: 'parchemin' }), 'open');
  assert.equal(P.canUse({ k: 'parchemin' }, 'seiche', 0, none, 'open').ok, false, 'un parchemin se ramasse au contact, pas par action');
});

test('verbes d\'action et durées par défaut', () => {
  assert.equal(P.actionLabel({ k: 'ratelier', who: ['seiche'] }), 'Dérober');
  assert.equal(P.actionLabel({ k: 'cage', who: ['murene'] }), 'Trancher');
  assert.equal(P.actionLabel({ k: 'cage', who: ['crabe'] }), 'Forcer');
  assert.equal(P.actionLabel({ k: 'cage', who: ['seiche'] }), 'Ouvrir');
  assert.equal(P.actionLabel({ k: 'registre', who: ['calamar'] }), 'Lire');
  assert.equal(P.actionLabel({ k: 'levier' }), 'Actionner');
  assert.equal(P.propDuration({ k: 'registre' }), 4); assert.equal(P.propDuration({ k: 'cage', t: 4.5 }), 4.5);
  assert.equal(P.propStart({ k: 'herse' }), 'closed'); assert.equal(P.propStart({ k: 'lanterne' }), 'open'); assert.equal(P.propStart({ k: 'caserne' }), 'open'); assert.equal(P.propStart({ k: 'herse', st: 'open' }), 'open');
});

test('progression d\'une action : 4 s pour une grande cage', () => {
  let t = 0, done = false, n = 0;
  while (!done && n < 1000) { const r = P.useStep(t, 4, 0.1); t = r.t; done = r.done; n++; }
  assert.ok(Math.abs(n * 0.1 - 4) <= 0.1 + 1e-9, 'fini en 4 s à 0,1 s près : ' + n * 0.1);
});

test('herse : 3 s pour s\'ouvrir ou se fermer, bloque jusqu\'à sa hauteur, plafond bloque tout', () => {
  let a = 1, t = 0; while (a > 0) { a = P.herseStep(a, false, 0.05); t += 0.05; }
  assert.ok(Math.abs(t - 3) <= 0.1, 'ouverture en 3 s : ' + t);
  a = 0; t = 0; while (a < 1) { a = P.herseStep(a, true, 0.05); t += 0.05; }
  assert.ok(Math.abs(t - 3) <= 0.1, 'fermeture en 3 s : ' + t);
  assert.equal(P.herseState(0), 'open'); assert.equal(P.herseState(1), 'closed'); assert.equal(P.herseState(0.4), 'moving');
  const B = { h: 28 }, G = { h: 28, full: true };
  assert.equal(P.herseTop(B, 0), 0, 'ouverte : rien ne bloque');
  assert.equal(P.herseTop(B, 1), 28); assert.equal(P.herseTop(G, 1), P.PROP_RULES.ceiling);
  const top = (p, lv) => L.blocksAt({ top: P.herseTop(p, 1) }, lv);
  assert.equal(top(B, 0), true); assert.equal(top(B, 3), true, 'niveau 3 (18 m) bloqué par 28 m');
  assert.equal(top(B, 4), true, 'Murène au niveau 4 (24 m) reste bloquée par 28 m');
  assert.equal(top(G, 4), true, 'la grande herse (plafond) bloque Murène au niveau 4');
});

test('herse marquée alerte : la plus proche du garde se ferme ; un héros à moins de 2 m retarde de 1 s', () => {
  const props = [
    { k: 'herse', alert: true, x: 26, z: -37, x2: 26, z2: -23 }, { k: 'herse', alert: true, x: -30, z: 39, x2: -30, z2: 53 },
    { k: 'herse', x: 58, z: 33, x2: 58, z2: 47 }, { k: 'levier', alert: true, x: 0, z: 0 },
  ];
  assert.equal(P.herseToClose(props, [0, 0, 0, 0], 20, -30), 0, 'garde dans la cour');
  assert.equal(P.herseToClose(props, [0, 0, 0, 0], -36, 46), 1, 'garde au poste');
  assert.equal(P.herseToClose(props, [1, 0, 0, 0], 20, -30), -1, 'la plus proche est déjà fermée');
  assert.notEqual(P.herseToClose(props, [0, 0, 0, 0], 58, 40), 2, 'la herse sans drapeau alerte est ignorée');
  let d = P.closeDecision(0, false, 0.1); assert.deepEqual(d, { close: true, retry: 0 });
  d = P.closeDecision(0, true, 0.1); assert.deepEqual(d, { close: false, retry: P.PROP_RULES.retryT });
  d = P.closeDecision(d.retry, false, 0.5); assert.equal(d.close, false); assert.ok(Math.abs(d.retry - 0.5) < 1e-9);
  d = P.closeDecision(d.retry, false, 0.6); assert.equal(d.close, true, 'le héros est parti : elle se ferme au bout de la seconde');
  assert.equal(P.segDist(0, 1.5, -5, 0, 5, 0), 1.5);
});

test('retour au calme : réouverture 8 s après', () => {
  let c = 0; for (let i = 0; i < 70; i++) c = P.calmStep(c, false, 0.1);
  assert.equal(P.reopenDue(c), false, 'à 7 s'); for (let i = 0; i < 12; i++) c = P.calmStep(c, false, 0.1);
  assert.equal(P.reopenDue(c), true, 'après 8 s');
  assert.equal(P.calmStep(c, true, 0.1), 0, 'une alerte remet le compte à zéro');
});

test('format : un niveau sans objet ni départ séparé reste identique, rien n\'est ajouté', () => {
  const a = base({ triggers: [{ t: 'win', x: 60, z: 0, r: 7 }] });
  assert.ok(!('props' in a) && !('heroStarts' in a), 'pas de champs vides');
  assert.ok(!('all' in a.triggers[0]));
  assert.deepEqual(L.normalizeLevel(JSON.parse(JSON.stringify(a))), a);
});

test('props : types, identifiants, bornes, valeurs par défaut omises, herse, 30 au plus', () => {
  const v = base({ props: [
    { id: 'rat1', k: 'ratelier', x: -40, z: 46, who: ['seiche'], t: 3, ev: 'cle_prise' },
    { id: 'lev B', k: 'levier', x: 1, z: 1 }, { id: '', k: 'levier', x: 1, z: 1 }, { id: 'x', k: 'inconnu', x: 1, z: 1 }, null,
    { id: 'levB', k: 'levier', x: -30, z: 70, lv: 9, t: 2.5, ev: 'levier_B', opens: ['herseB', 'herseB', 'a b', 'x'], closes: ['caserneA', 'caserneA'] },
    { id: 'herseB', k: 'herse', x: -59, z: 52, x2: -59, z2: 68, w: 99, h: 99, alert: true, full: true, need: 'abcdefghijklmnopqrstu', st: 'open' },
    { id: 'lan', k: 'lanterne', x: 5, z: 5, st: 'open', alert: true, full: true, w: 3 },
    { id: 'lan2', k: 'lanterne', x: 5, z: 6, st: 'closed' },
    { id: 'caserneA', k: 'caserne', x: 20, z: 20 },
    { id: 'court', k: 'herse', x: 5, z: 5, x2: 5.1, z2: 5 },
    { id: 'all', k: 'cage', x: 0, z: 0, who: ['murene', 'crabe', 'calamar', 'seiche'], lv: 0, t: 3 },
  ] });
  const by = (id) => v.props.find((p) => p.id === id);
  assert.deepEqual(v.props.map((p) => p.id), ['rat1', 'levB', 'herseB', 'lan', 'lan2', 'caserneA', 'all']);
  assert.deepEqual(by('rat1'), { id: 'rat1', k: 'ratelier', x: -40, z: 46, who: ['seiche'], ev: 'cle_prise' }, 'durée par défaut omise');
  assert.equal(by('levB').lv, 4); assert.equal(by('levB').t, 2.5); assert.deepEqual(by('levB').opens, ['herseB', 'x']); assert.deepEqual(by('levB').closes, ['caserneA']);
  const h = by('herseB'); assert.equal(h.w, 12); assert.equal(h.h, 32); assert.equal(h.alert, true); assert.equal(h.full, true); assert.equal(h.need, 'abcdefghijklmnop'); assert.equal(h.st, 'open');
  assert.ok(!('alert' in by('lan')) && !('full' in by('lan')) && !('w' in by('lan')), 'alerte, plafond et épaisseur réservés à la herse');
  assert.ok(!('st' in by('lan')), 'lanterne allumée par défaut');
  assert.equal(by('lan2').st, 'closed');
  assert.ok(!('who' in by('all')) && !('lv' in by('all')), 'tous les héros et niveau 0 : omis');
  const many = Array.from({ length: 50 }, (_, i) => ({ id: 'p' + i, k: 'levier', x: 0, z: 0 }));
  assert.equal(base({ props: many }).props.length, 30); assert.equal(L.LIMITS.props, 30);
});

test('caserne : rayon entre 2 et 6 m, hauteur définie, état ouvert par défaut', () => {
  const v = base({ props: [
    { id: 'cas3', k: 'caserne', x: 10, z: 10 },
    { id: 'cas5', k: 'caserne', x: 20, z: 20, r: 5.5 },
    { id: 'casMax', k: 'caserne', x: 30, z: 30, r: 99 },
  ] });
  assert.equal(v.props[0].r, 3);
  assert.equal(v.props[1].r, 5.5);
  assert.equal(v.props[2].r, 6);
  assert.ok(v.props.every((p) => P.PROP_INERT.includes(p.k) && P.propStart(p) === 'open'));
});

test('props : aller-retour de fichier à l\'identique', () => {
  const a = base({ props: [{ id: 'herseB', k: 'herse', x: -59, z: 52, x2: -59, z2: 68, w: 3, h: 28, alert: true, who: ['crabe'], opens: [], ev: 'h' }, { id: 'reg', k: 'registre', x: 10, z: -42, who: ['calamar'], t: 4, ev: 'registre_lu', need: 'cle_prise' }] });
  const b = L.parseLevel(L.serializeLevel(a)).level;
  assert.deepEqual(b, a); assert.equal(JSON.stringify(L.normalizeLevel(b)), JSON.stringify(a));
  assert.ok(L.emittedEvents(a).includes('registre_lu'), 'un objet émet son événement');
});

test('départs par héros : normalisés, un seul par héros, verrou et niveau, départ groupé sinon', () => {
  const v = base({ heroStarts: [{ k: 'seiche', x: -83, z: 68 }, { k: 'murene', x: -70, z: 68, locked: true }, { k: 'murene', x: 1, z: 1 }, { k: 'calamar', x: 0, z: 8, locked: true, lv: 3 }, { k: 'crabe', x: 5, z: 5, locked: false, lv: 3 }, { k: 'inconnu', x: 0, z: 0 }] });
  assert.deepEqual(v.heroStarts, [{ k: 'seiche', x: -83, z: 68 }, { k: 'murene', x: -70, z: 68, locked: true }, { k: 'calamar', x: 0, z: 8, locked: true, lv: 3 }, { k: 'crabe', x: 5, z: 5 }]);
  assert.deepEqual(L.heroStart(v, 3), { x: -83, z: 68 });
  assert.deepEqual(L.heroStart(v, 1), { x: 5, z: 5 });
  assert.equal(L.heroLock(v, 3), null); assert.deepEqual(L.heroLock(v, 0), { lv: 0 }); assert.deepEqual(L.heroLock(v, 2), { lv: 3 });
  const g = base(); assert.deepEqual(L.heroStart(g, 0), { x: -70, z: 0 }); assert.deepEqual(L.heroStart(g, 1), { x: -73, z: -1.5 }); assert.equal(L.heroLock(g, 0), null);
  assert.deepEqual(L.normalizeLevel(JSON.parse(JSON.stringify(v))), v);
});

test('déclencheurs : all pour la victoire et le message, hero pour le piège, champs absents sinon', () => {
  const v = base({ triggers: [{ t: 'win', x: 60, z: 0, r: 7, all: true }, { t: 'win', x: 60, z: 10, r: 7 }, { t: 'msg', x: 0, z: 0, r: 7, all: true }, { t: 'hurt', x: 0, z: 10, r: 6, hero: 'crabe' }, { t: 'hurt', x: 0, z: 20, r: 6, hero: 'inconnu' }, { t: 'hurt', x: 0, z: 30, r: 6, hero: 'seiche' }] });
  assert.equal(v.triggers[0].all, true); assert.ok(!('all' in v.triggers[1])); assert.equal(v.triggers[2].all, true, 'toute l\'équipe aussi pour une zone de message (SCN02)');
  assert.deepEqual(v.triggers.slice(3).map((t) => t.hero), ['crabe', 'crabe', 'seiche']);
  assert.ok(!('hero' in v.triggers[0]));
});

test("validation : une liaison closes existe et vise une caserne depuis un levier", () => {
  const ok = L.validateLevel(base({ props: [
    { id: 'lev', k: 'levier', x: 0, z: 0, closes: ['cas'] },
    { id: 'cas', k: 'caserne', x: 20, z: 20 },
  ] }));
  assert.ok(!codes(ok).some((c) => c.startsWith('prop-closes')), 'liaison levier-caserne valide');
  const missing = L.validateLevel(base({ props: [{ id: 'lev', k: 'levier', x: 0, z: 0, closes: ['absent'] }] }));
  assert.ok(codes(missing).includes('prop-closes-unknown'));
  const wrong = L.validateLevel(base({ props: [
    { id: 'lev', k: 'levier', x: 0, z: 0, closes: ['reg'] },
    { id: 'reg', k: 'registre', x: 20, z: 20 },
  ] }));
  assert.ok(codes(wrong).includes('prop-closes-kind'));
});

test('validation : identifiants en double, objet ouvert inconnu, herse fermée pour toujours, niveau trop haut', () => {
  const v = L.validateLevel(base({ props: [
    { id: 'a', k: 'levier', x: 0, z: 0, opens: ['zzz'] }, { id: 'a', k: 'levier', x: 5, z: 0 },
    { id: 'h1', k: 'herse', x: 0, z: 20, x2: 0, z2: 30 }, { id: 'h2', k: 'herse', x: 20, z: 20, x2: 20, z2: 30, who: ['crabe'] }, { id: 'h3', k: 'herse', x: 40, z: 20, x2: 40, z2: 30 },
    { id: 'c1', k: 'cage', x: 0, z: 0, lv: 4, who: ['crabe'] },
  ], events: [{ ev: 'go', do: 'open', id: 'h3' }] }));
  assert.ok(codes(v).includes('prop-id-dup')); assert.ok(codes(v).includes('prop-opens-unknown'));
  const closed = v.issues.filter((i) => i.code === 'prop-closed-forever').map((i) => i.msg);
  assert.equal(closed.length, 1); assert.match(closed[0], /h1/, 'h2 se force, h3 s\'ouvre par un événement');
  assert.ok(codes(v).includes('prop-lv-high'));
  const ok = L.validateLevel(base({ props: [{ id: 'lev', k: 'levier', x: 0, z: 0, opens: ['h1'] }, { id: 'h1', k: 'herse', x: 0, z: 20, x2: 0, z2: 30 }] }));
  assert.ok(!codes(ok).some((c) => c.startsWith('prop-')), 'un levier qui ouvre la herse : rien à signaler');
});

test('validation : héros enfermé sans clé, départ dans un mur, héros libre coupé de l\'objectif, zone de victoire inaccessible', () => {
  const walls = [{ t: 'wall', ax: -20, az: -90, bx: -20, bz: 90, w: 12, h: 30 }];
  const closedMap = (extra) => base({ objects: walls, ...extra });
  const free = L.validateLevel(closedMap({ heroStarts: [{ k: 'seiche', x: -80, z: 0 }] }));
  assert.ok(codes(free).includes('unreachable'), 'carte coupée en deux par un mur plein');
  assert.ok(codes(free).includes('hero-start-bad') || !free.reach.ok);
  const v1 = L.validateLevel(base({ heroStarts: [{ k: 'murene', x: -70, z: 6, locked: true }] }));
  assert.ok(codes(v1).includes('locked-hero-no-key'));
  const v2 = L.validateLevel(base({ heroStarts: [{ k: 'murene', x: -70, z: 6, locked: true }], events: [{ ev: 'libre', do: 'unlock', id: 'murene' }] }));
  assert.ok(!codes(v2).includes('locked-hero-no-key'));
  const v3 = L.validateLevel(base({ objects: [{ t: 'wall', ax: -60, az: 0, bx: -60, bz: 20, w: 8, h: 20 }], heroStarts: [{ k: 'crabe', x: -60, z: 10 }] }));
  assert.ok(codes(v3).includes('hero-start-bad'), 'départ dans un mur');
  const v4 = L.validateLevel(base({ objective: { x: -40, z: 20 }, objects: [{ t: 'wall', ax: 30, az: -90, bx: 30, bz: 90, w: 12, h: 30 }], triggers: [{ t: 'win', x: 60, z: 0, r: 7, all: true }] }));
  assert.ok(codes(v4).includes('win-unreachable'));
  const v5 = L.validateLevel(base({ triggers: [{ t: 'win', x: 60, z: 0, r: 7, all: true }] }));
  assert.ok(!codes(v5).includes('win-unreachable'));
});
