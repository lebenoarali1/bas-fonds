import test from 'node:test';
import assert from 'node:assert/strict';
import { DET, NOISE, heroPace, fillTime, gaugeStep, guardState, camoHides, hearsNoise, investigateStep, nearestPoint } from '../src/rules.js';

/** Simule un garde qui voit un héros (T fixe) et renvoie le temps où l'alerte se déclenche, ou -1. */
function timeToAlert(T, dt = 0.01) {
  let s = { g: 0, alert: 0 };
  for (let i = 1; i <= 10 / dt; i++) { const r = gaugeStep(s, T, dt); s = r; if (r.fired) return i * dt; }
  return -1;
}

test('temps de remplissage : 0,6 s contre le garde, 2,4 s à la limite, linéaire', () => {
  assert.equal(fillTime(0, 'walk'), 0.6);
  assert.ok(Math.abs(fillTime(1, 'walk') - 2.4) < 1e-9);
  assert.ok(Math.abs(fillTime(0.5, 'walk') - 1.5) < 1e-9);
  assert.equal(fillTime(-3, 'walk'), 0.6);
  assert.ok(Math.abs(fillTime(7, 'walk') - 2.4) < 1e-9);
});

test('coefficients : course 0,5, immobile 1,5', () => {
  assert.ok(Math.abs(fillTime(0.5, 'run') - 0.75) < 1e-9);
  assert.ok(Math.abs(fillTime(0.5, 'still') - 2.25) < 1e-9);
});

test('allure : immobile sous 0,1 m/s, course seulement si le héros bouge', () => {
  assert.equal(heroPace(0.05, true), 'still');
  assert.equal(heroPace(2, true), 'run');
  assert.equal(heroPace(2, false), 'walk');
  assert.equal(DET.stillSpeed, 0.1);
});

test('marche à mi portée : l\'alerte se déclenche entre 1,4 et 1,6 s', () => {
  const t = timeToAlert(fillTime(0.5, 'walk'));
  assert.ok(t >= 1.4 && t <= 1.6, String(t));
});

test('en courant à mi portée : 0,75 s ; immobile : 2,25 s', () => {
  assert.ok(Math.abs(timeToAlert(fillTime(0.5, 'run')) - 0.75) < 0.02);
  assert.ok(Math.abs(timeToAlert(fillTime(0.5, 'still')) - 2.25) < 0.02);
});

test('héros qui quitte le champ à g = 0,5 : jauge vide après 1,5 s plus ou moins 0,1 s', () => {
  let s = { g: 0.5, alert: 0 }, t = 0;
  while (s.g > 0 && t < 10) { s = gaugeStep(s, null, 0.01); t += 0.01; }
  assert.ok(Math.abs(t - 1.5) < 0.1, String(t));
  assert.equal(s.alert, 0);
});

test('jauge pleine : se vide en 3 s', () => {
  let s = { g: 1, alert: 0 }, t = 0;
  while (s.g > 0 && t < 10) { s = gaugeStep(s, null, 0.01); t += 0.01; }
  assert.ok(Math.abs(t - DET.decay) < 0.05);
});

test('alerte tenue tant qu\'un héros est vu, plus 1,4 s, puis la jauge repart de 0', () => {
  let s = { g: 0.99, alert: 0 };
  s = gaugeStep(s, 1, 0.1); assert.ok(s.fired); assert.equal(s.g, 1); assert.equal(s.alert, DET.hold);
  for (let i = 0; i < 50; i++) { s = gaugeStep(s, 1, 0.1); assert.equal(s.alert, DET.hold); assert.ok(!s.fired); }
  let t = 0; while (s.alert > 0 && t < 5) { s = gaugeStep(s, null, 0.01); t += 0.01; }
  assert.ok(Math.abs(t - DET.hold) < 0.03, String(t));
  assert.equal(s.g, 0);
});

test('états : calme, suspicion (jauge ou enquête), alerte', () => {
  assert.equal(guardState(0, 0), 'calme');
  assert.equal(guardState(0.2, 0), 'suspicion');
  assert.equal(guardState(0, 0, true), 'suspicion');
  assert.equal(guardState(1, 1), 'alerte');
  assert.equal(guardState(0, 0.5), 'alerte');
});

test('camouflage : protège au delà de 2 m, plus en deçà', () => {
  assert.ok(camoHides(true, 3));
  assert.ok(!camoHides(true, 1.5));
  assert.ok(!camoHides(false, 10));
  // seiche immobile 10 s à 3 m : la jauge reste à 0 ; à 1,5 m elle monte
  let a = { g: 0, alert: 0 }, b = { g: 0, alert: 0 };
  for (let i = 0; i < 1000; i++) {
    a = gaugeStep(a, camoHides(true, 3) ? null : fillTime(0.3, 'still'), 0.01);
    b = gaugeStep(b, camoHides(true, 1.5) ? null : fillTime(0.3, 'still'), 0.01);
  }
  assert.equal(a.g, 0);
  assert.ok(b.g > 0 || b.alert > 0);
});

test('bruit : course à 10 m entendue, à 14 m non ; distraction à 25 m', () => {
  assert.ok(hearsNoise({ x: 0, z: 0, radius: NOISE.run }, 10, 0));
  assert.ok(!hearsNoise({ x: 0, z: 0, radius: NOISE.run }, 14, 0));
  assert.ok(hearsNoise({ x: 0, z: 0, radius: NOISE.loud }, 20, 10));
  assert.ok(!hearsNoise({ x: 0, z: 0, radius: NOISE.loud }, 26, 0));
});

test('enquête : va au point, reste 4 s, puis finit', () => {
  /** @type {any} */
  let inv = { x: 10, z: 0, phase: 'go', t: 0 };
  let r = investigateStep(inv, 0, 0, 0.1); assert.equal(r.phase, 'go');
  r = investigateStep(inv, 9.8, 0, 0.1); assert.equal(r.phase, 'look');
  inv = { x: 10, z: 0, phase: 'look', t: 0 };
  let t = 0; while (inv.phase !== 'done' && t < 10) { const n = investigateStep(inv, 10, 0, 0.1); inv = { ...inv, ...n }; t += 0.1; }
  assert.ok(Math.abs(t - NOISE.stay) < 0.15, String(t));
});

test('enquête : la durée d\'attente propre à l\'enquête (renforts, 8 s) remplace celle du bruit', () => {
  /** @type {any} */
  let inv = { x: 10, z: 0, phase: 'look', t: 0, stay: 8 };
  let t = 0; while (inv.phase !== 'done' && t < 20) { const n = investigateStep(inv, 10, 0, 0.1); inv = { ...inv, ...n }; t += 0.1; }
  assert.ok(Math.abs(t - 8) < 0.15, String(t));
});

test('point de passage le plus proche', () => {
  assert.equal(nearestPoint([[0, 0], [10, 0], [20, 0]], 12, 3), 1);
  assert.equal(nearestPoint([[0, 0]], 5, 5), 0);
});
