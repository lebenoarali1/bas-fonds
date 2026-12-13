// NIV24 : falaise intermédiaire couronnée de corail dangereux (propriété `hz` d'un objet mur).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../src/level.js';
import { recif } from './fixtures.js';

/** Niveau sans obstacle avec un mur couronné posé entre le départ et l'objectif. */
function withWall(extra = {}) {
  const lv = recif();
  lv.objects = [{ t: 'wall', ax: lv.start.x + 20, az: lv.start.z - 12, bx: lv.start.x + 20, bz: lv.start.z + 12, w: 6, h: 12, ...extra }];
  return L.normalizeLevel(lv);
}

test('hz d\'un mur : borné, au pas de 0,5 m, absent par défaut, aller-retour sans perte', () => {
  const a = withWall(), b = withWall({ hz: 3.3 }), c = withWall({ hz: 99 }), d = withWall({ hz: -4 });
  assert.equal('hz' in a.objects[0], false, 'défaut : propriété absente');
  assert.equal(b.objects[0].hz, 3.5, 'arrondi au demi mètre');
  assert.equal(c.objects[0].hz, L.HAZARD_MAX);
  assert.equal('hz' in d.objects[0], false, 'négatif : absent');
  const back = L.parseLevel(L.serializeLevel(b)).level;
  assert.equal(JSON.stringify(back.objects), JSON.stringify(b.objects));
  assert.equal(back.objects[0].hz, 3.5);
});

test('hazardsOf : un disque tous les max(w, 4) m, de rayon max(w, 4) / 2 plus hz', () => {
  const lv = withWall({ hz: 2 }), hz = L.hazardsOf(lv).filter((h) => h.o === 0);
  assert.equal(hz.length, Math.ceil(24 / 6) + 1);
  hz.forEach((h) => assert.equal(h.r, 6 / 2 + 2));
  assert.equal(L.hazardsOf(withWall()).length, 0, 'sans hz : aucun disque');
  const fin = withWall({ w: 2, hz: 1 }); L.hazardsOf(fin).forEach((h) => assert.equal(h.r, 4 / 2 + 1));
  const pt = hz[2]; assert.ok(L.inHazard(L.hazardsOf(lv), pt.x, pt.z), 'on ne peut pas y entrer');
});

test('wallCorals : déterministe, jamais enregistrés, bornés avec ceux des reliefs', () => {
  const lv = withWall({ hz: 2 }), a = L.wallCorals(lv), b = L.wallCorals(lv);
  assert.ok(a.length >= 3);
  assert.equal(JSON.stringify(a), JSON.stringify(b), 'mêmes positions à chaque appel');
  assert.ok(a.every((o) => o.hz === 1 && o.up > 0));
  assert.equal(L.wallCorals(withWall()).length, 0);
  assert.ok(a.length + L.reliefCorals(lv).length <= L.RELIEF_CORALS_MAX);
  assert.equal(JSON.stringify(L.parseLevel(L.serializeLevel(lv)).level.objects).includes('"up"'), false, 'rien à enregistrer');
});

test('un mur couronné qui ferme le passage obligatoire est signalé (wall-hazard-block)', () => {
  const lv = recif(), half = lv.half;
  lv.objects = [{ t: 'wall', ax: lv.start.x + 12, az: -half, bx: lv.start.x + 12, bz: half - 6, w: 4, h: 12, hz: 8 }];
  const bloque = L.validateLevel(L.normalizeLevel(lv));
  assert.ok(bloque.issues.some((i) => i.code === 'wall-hazard-block'), JSON.stringify(bloque.issues.map((i) => i.code)));
  lv.objects[0].hz = 0;
  const libre = L.validateLevel(L.normalizeLevel(lv));
  assert.ok(!libre.issues.some((i) => i.code === 'wall-hazard-block'));
});
