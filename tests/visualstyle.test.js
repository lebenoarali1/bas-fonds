import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { EMPIRE_TINT, empireTintColor, applyEmpireTint } from '../src/empire.js';
import { SPECIES } from '../src/species.js';
import { HERSE_STYLE, makePropMesh } from '../src/propmesh.js';

const luminance = (color) => 0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b;
const contrast = (a, b) => {
  const x = luminance(a), y = luminance(b), hi = Math.max(x, y), lo = Math.min(x, y);
  return (hi + 0.05) / (lo + 0.05);
};

test('la teinte de l’Empire assombrit les cinq espèces hostiles et garde un contraste de 3:1', () => {
  assert.equal(EMPIRE_TINT.mix, 0.75);
  assert.equal(EMPIRE_TINT.minContrast, 3);
  const reference = new THREE.Color(EMPIRE_TINT.reference);
  for (const id of ['baudroie', 'requin', 'homard', 'globe', 'baleine']) {
    const base = new THREE.Color(SPECIES[id].base);
    const tinted = empireTintColor(SPECIES[id].base);
    assert.ok(luminance(tinted) < luminance(base), id + ' devient plus sombre');
    assert.ok(contrast(tinted, reference) >= EMPIRE_TINT.minContrast,
      id + ' contraste insuffisant : ' + contrast(tinted, reference).toFixed(2));
  }
});

test('le helper Empire assombrit les matériaux colorés et préserve les presque-blancs/noirs', () => {
  const material = new THREE.MeshStandardMaterial({ color: SPECIES.baudroie.base });
  const before = material.color.clone();
  assert.equal(applyEmpireTint(material), true);
  assert.ok(luminance(material.color) < luminance(before));
  const white = new THREE.MeshStandardMaterial({ color: 0xffffff });
  const black = new THREE.MeshStandardMaterial({ color: 0x050505 });
  const whiteBefore = white.color.getHex(), blackBefore = black.color.getHex();
  assert.equal(applyEmpireTint(white), false);
  assert.equal(applyEmpireTint(black), false);
  assert.equal(white.color.getHex(), whiteBefore);
  assert.equal(black.color.getHex(), blackBefore);
  material.dispose(); white.dispose(); black.dispose();
});

test('les herses sont en corail noir et algues, avec un unique groupe mobile', () => {
  assert.equal(HERSE_STYLE, 'corail');
  const gate = makePropMesh({ k: 'herse', x: 0, z: 0, x2: 12, z2: 0, h: 28, w: 2 });
  try {
    const bars = gate.userData.parts.bars;
    assert.equal(gate.userData.herseStyle, 'corail');
    assert.ok(gate.userData.algaeCount >= 2, 'filaments d’algues sur la herse');
    assert.ok(bars.children.length > 10, 'tronc, ramifications et algues');
    assert.ok(bars.children.some((object) => object.geometry?.type === 'TubeGeometry'), 'algues tubulaires');
  } finally {
    gate.traverse((node) => {
      const object = /** @type {any} */ (node);
      if (object.geometry) object.geometry.dispose();
      const material = object.material;
      if (Array.isArray(material)) material.forEach((item) => item.dispose());
      else if (material) material.dispose();
    });
  }
});
