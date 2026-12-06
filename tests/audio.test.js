import test from 'node:test';
import assert from 'node:assert/strict';
import { spatial, placed, bedTargets, ambientPlan, makeRng, signalStats, SOUND_NAMES, SCENES, curve } from '../src/audio.js';

test('le générateur pseudo aléatoire est déterministe et reste dans [0, 1[', () => {
  const a = makeRng(5), b = makeRng(5), c = makeRng(6);
  const sa = Array.from({ length: 50 }, a), sb = Array.from({ length: 50 }, b), sc = Array.from({ length: 50 }, c);
  assert.deepEqual(sa, sb);
  assert.notDeepEqual(sa, sc);
  assert.ok(sa.every((v) => v >= 0 && v < 1));
});

test('spatial : à droite de la caméra, la balance est positive ; à gauche, négative ; devant, centrée', () => {
  // yaw 0 : la caméra regarde vers z négatif, la droite est x positif
  const l = { x: 0, z: 0, yaw: 0 };
  assert.ok(spatial(l, { x: 15, z: 0 }).pan > 0.4);
  assert.ok(spatial(l, { x: -15, z: 0 }).pan < -0.4);
  assert.ok(Math.abs(spatial(l, { x: 0, z: -15 }).pan) < 0.01);
  // la caméra tourne d'un quart de tour : la droite devient une autre direction
  const q = { x: 0, z: 0, yaw: Math.PI / 2 };
  assert.ok(spatial(q, { x: 0, z: -15 }).pan > 0.4, 'après un quart de tour la droite est z négatif');
  assert.ok(spatial(q, { x: 15, z: 0 }).pan < 0.01 && Math.abs(spatial(q, { x: 15, z: 0 }).pan) < 0.01);
  assert.ok(Math.abs(spatial(l, { x: 500, z: 0 }).pan) <= 0.9 + 1e-9, 'balance bornée');
});

test('spatial : plus loin, plus faible, plus sourd, plus de réverbération', () => {
  const l = { x: 0, z: 0, yaw: 0 }, a = spatial(l, { x: 0, z: 3 }), b = spatial(l, { x: 0, z: 30 }), c = spatial(l, { x: 0, z: 90 });
  assert.ok(a.gain > b.gain && b.gain > c.gain);
  assert.ok(a.cutoff > b.cutoff && b.cutoff > c.cutoff);
  assert.ok(a.wet < b.wet && b.wet < c.wet);
  assert.ok(c.gain >= 0.05 && c.cutoff >= 900 && c.wet <= 0.95);
  assert.ok(a.gain <= 1);
});

test('spatial : derrière la roche, le son est étouffé et plus réverbéré', () => {
  const l = { x: 0, z: 0, yaw: 0 }, open = spatial(l, { x: 0, z: 10 }), shut = spatial(l, { x: 0, z: 10 }, { occ: true });
  assert.ok(shut.gain < open.gain * 0.5);
  assert.ok(shut.cutoff <= 700);
  assert.ok(shut.wet > open.wet);
  const p = placed(shut);
  assert.deepEqual(Object.keys(p).sort(), ['cut', 'gain', 'pan', 'wet']);
  assert.equal(p.cut, shut.cutoff);
});

test('bedTargets : la grotte est plus sourde, plus grave et plus réverbérée que le récif', () => {
  const r = bedTargets('reef'), c = bedTargets('cave');
  assert.ok(c.waterCut < r.waterCut);
  assert.ok(c.rumbleGain > r.rumbleGain && c.droneGain > r.droneGain);
  assert.ok(r.shimmerGain > 0 && c.shimmerGain === 0);
  assert.equal(c.reverbCave, 1); assert.equal(c.reverbReef, 0); assert.equal(r.reverbReef, 1);
  assert.equal(r.padReef, 1); assert.equal(r.padCave, 0); assert.equal(c.padCave, 1);
});

test('bedTargets : monter vers la surface éclaircit le son, la tension ouvre le nappé et ajoute la dissonance', () => {
  const low = bedTargets('reef', 0), high = bedTargets('reef', 4);
  assert.ok(high.waterCut > low.waterCut * 2);
  assert.ok(high.surfaceGain > low.surfaceGain);
  const calm = bedTargets('cave', 0, 0), tense = bedTargets('cave', 0, 1);
  assert.ok(tense.padCut > calm.padCut);
  assert.ok(tense.dissGain > calm.dissGain && calm.dissGain === 0);
  assert.equal(bedTargets('reef', 0, 0, 0, false).padReef, 0, 'musique coupée');
  assert.ok(bedTargets('reef', 0, 0, 1).swimGain > bedTargets('reef', 0, 0, 0).swimGain);
  // valeurs hors bornes : jamais de gain négatif ni énorme
  const odd = bedTargets('cave', 99, 7, -3);
  Object.values(odd).forEach((v) => assert.ok(v >= 0 && Number.isFinite(v)));
});

test('ambientPlan : gouttes et grondements seulement en grotte, crépitements seulement au récif', () => {
  const names = (scene) => { const st = { next: {} }, ev = ambientPlan(scene, 0, 600, st, makeRng(3)); return new Set(ev.map((e) => e.name)); };
  const reef = names('reef'), cave = names('cave');
  assert.ok(cave.has('drip') && cave.has('groan') && !cave.has('crackle'));
  assert.ok(reef.has('crackle') && !reef.has('drip') && !reef.has('groan'));
  assert.ok(reef.has('bubble') && cave.has('bubble') && reef.has('whale') && cave.has('whale'));
});

test('ambientPlan : évènements triés, dans la fenêtre, déterministes, et reprise sans doublon', () => {
  const run = (seed) => { const st = { next: {} }, a = ambientPlan('cave', 0, 30, st, makeRng(seed)), b = ambientPlan('cave', 30, 60, st, makeRng(seed + 1)); return { a, b }; };
  const x = run(9), y = run(9);
  assert.deepEqual(x, y);
  [x.a, x.b].forEach((l, k) => { for (let i = 1; i < l.length; i++) assert.ok(l[i].t >= l[i - 1].t); l.forEach((e) => assert.ok(e.t >= k * 30 && e.t < (k + 1) * 30 + 1e-9, e.name + ' ' + String(e.t))); });
  assert.ok(x.a.length > 5 && x.b.length > 5);
  // rejouer la même fenêtre ne redonne rien
  const st = { next: {} }; ambientPlan('reef', 0, 20, st, makeRng(1));
  assert.equal(ambientPlan('reef', 0, 20, st, makeRng(2)).length, 0);
});

test('ambientPlan : cadence des gouttes en grotte (1 à 6 s) et pans dans [-0,8 ; 0,8]', () => {
  const st = { next: {} }, ev = ambientPlan('cave', 0, 300, st, makeRng(11)), drips = ev.filter((e) => e.name === 'drip');
  assert.ok(drips.length > 300 / 6 && drips.length < 300 / 1.1 + 2, String(drips.length));
  ev.forEach((e) => assert.ok(Math.abs(e.pan) <= 0.8 + 1e-9));
});

test('ambientPlan : les battements apparaissent avec la tension et accélèrent', () => {
  const count = (tension) => ambientPlan('reef', 0, 20, { next: {} }, makeRng(4), { tension }).filter((e) => e.name === 'beat').length;
  assert.equal(count(0), 0); assert.equal(count(0.2), 0);
  assert.ok(count(0.5) > 10);
  assert.ok(count(1) > count(0.5));
  // calme : les notes éparses jouent ; sous tension elles se taisent
  const notes = (tension) => ambientPlan('reef', 0, 300, { next: {} }, makeRng(4), { tension }).filter((e) => e.name === 'pluck').length;
  assert.ok(notes(0) > 10); assert.equal(notes(0.8), 0);
  // musique coupée : ni notes ni battements
  const mute = ambientPlan('reef', 0, 100, { next: {} }, makeRng(4), { tension: 1, music: false });
  assert.ok(!mute.some((e) => e.name === 'pluck' || e.name === 'beat'));
});

test('ambientPlan : les notes viennent de la gamme de la carte, sans répéter deux fois la même', () => {
  const ev = ambientPlan('cave', 0, 2000, { next: {} }, makeRng(2)).filter((e) => e.name === 'pluck');
  assert.ok(ev.length > 50);
  ev.forEach((e) => assert.ok([293.7, 349.2, 440, 523.3].includes(e.f)));
  for (let i = 1; i < ev.length; i++) assert.notEqual(ev[i].f, ev[i - 1].f);
});

test('les sons annoncés par SOUND_NAMES forment trois familles sans doublon', () => {
  const all = Object.values(SOUND_NAMES).flat();
  assert.equal(new Set(all).size, all.length);
  assert.deepEqual(Object.keys(SOUND_NAMES), ['interface', 'monde', 'ambiance']);
  ['click', 'alert', 'win', 'sonar', 'devour', 'drip', 'whale'].forEach((n) => assert.ok(all.includes(n), n));
  ['baudroie', 'requin', 'homard', 'globe', 'baleine'].forEach((k) => assert.ok(all.includes('notice-' + k), k));
  assert.deepEqual(SCENES, ['reef', 'cave']);
});

test('curve : courbe perceptive croissante entre 0 et 1', () => {
  assert.equal(curve(0), 0); assert.equal(curve(1), 1); assert.ok(curve(0.5) < 0.5);
});

test('signalStats : silence, crête, saturation, niveau par fenêtre', () => {
  const sr = 1000, n = sr * 2, sil = new Float32Array(n);
  let s = signalStats([sil, sil], sr); assert.equal(s.peak, 0); assert.equal(s.rms, 0); assert.equal(s.clipped, 0);
  const sine = new Float32Array(n).map((_, i) => 0.5 * Math.sin(2 * Math.PI * 50 * i / sr));
  s = signalStats([sine], sr); assert.ok(Math.abs(s.peak - 0.5) < 0.01); assert.ok(Math.abs(s.rms - 0.5 / Math.SQRT2) < 0.01); assert.equal(s.clipped, 0); assert.ok(Math.abs(s.dc) < 0.01);
  const hot = new Float32Array(n).fill(1); s = signalStats([hot], sr); assert.equal(s.clipped, n);
  const burst = new Float32Array(n); for (let i = 0; i < 250; i++) burst[i] = 0.8; s = signalStats([burst], sr);
  assert.ok(s.maxWin > 0.7 && s.minWin === 0 && s.tail === 0);
});

test('options : volumes par famille chargés avec contrôle des bornes', async () => {
  const m = new Map();
  /** @type {any} */ (globalThis).localStorage = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); } };
  const { loadOpts, DEFAULT_OPTS } = await import(/** @type {string} */ ('../src/store.js?audio'));
  assert.equal(DEFAULT_OPTS.vAmb, 0.8); assert.equal(DEFAULT_OPTS.vFx, 0.9); assert.equal(DEFAULT_OPTS.vMusic, 0.6);
  assert.equal(loadOpts().vAmb, 0.8);
  m.set('sls.opts', JSON.stringify({ vAmb: 0.3, vFx: 7, vMusic: 'x' }));
  const p = loadOpts(); assert.equal(p.vAmb, 0.3); assert.equal(p.vFx, 0.9); assert.equal(p.vMusic, 0.6);
  delete /** @type {any} */ (globalThis).localStorage;
});
