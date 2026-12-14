// Ordres en pause (TPS03) et lancement synchronisé (TPS04) : files de trois ordres au plus, une compétence, départ au même instant.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ORDERS, createOrders, cleanOrder, count, enqueue, clearHero, clearAll, takeNext, launch, startGap, markers, describe } from '../src/orders.js';

/** @returns {any} */
const mv = (x, z, run = false) => ({ k: 'move', x, z, run });

test('une file par héros, vide au départ ; réglages : trois ordres dont une compétence', () => {
  const q = createOrders();
  assert.equal(q.length, 4);
  assert.equal(count(q), 0);
  assert.deepEqual(ORDERS, { max: 3, skillMax: 1 });
});

test('cleanOrder : genres connus, nombres finis et bornés, run booléen, visée facultative', () => {
  assert.deepEqual(cleanOrder({ k: 'move', x: 3, z: -4 }), { k: 'move', x: 3, z: -4, run: false });
  assert.deepEqual(cleanOrder({ k: 'move', x: 3, z: -4, run: 1 }), { k: 'move', x: 3, z: -4, run: true });
  assert.deepEqual(cleanOrder({ k: 'skill', x: null, z: null }), { k: 'skill', x: null, z: null });
  assert.deepEqual(cleanOrder({ k: 'skill' }), { k: 'skill', x: null, z: null });
  assert.deepEqual(cleanOrder({ k: 'skill', x: 5, z: 6 }), { k: 'skill', x: 5, z: 6 });
  assert.deepEqual(cleanOrder({ k: 'use', id: 'levierB', x: 4, z: -6 }), { k: 'use', id: 'levierB', x: 4, z: -6 });
  assert.equal(cleanOrder({ k: 'use', id: '', x: 4, z: 2 }), null);
  for (const bad of [null, undefined, 4, 'move', {}, { k: 'dance' }, { k: 'move', x: NaN, z: 0 }, { k: 'move', x: 0 }, { k: 'move', x: 1e9, z: 0 }, { k: 'skill', x: 3 }, { k: 'skill', x: Infinity, z: 1 }]) {
    assert.equal(cleanOrder(bad), null, JSON.stringify(bad));
  }
});

test('enqueue : trois ordres au plus par héros, rang renvoyé, files indépendantes', () => {
  const q = createOrders();
  assert.deepEqual(enqueue(q, 0, mv(1, 1)), { ok: true, why: '', n: 1 });
  assert.deepEqual(enqueue(q, 0, mv(2, 2)), { ok: true, why: '', n: 2 });
  assert.deepEqual(enqueue(q, 0, mv(3, 3)), { ok: true, why: '', n: 3 });
  assert.deepEqual(enqueue(q, 0, mv(4, 4)), { ok: false, why: 'full', n: 3 });
  assert.equal(count(q, 0), 3);
  assert.deepEqual(enqueue(q, 1, mv(9, 9)), { ok: true, why: '', n: 1 }, 'un autre héros a sa propre file');
  assert.equal(count(q), 4);
  assert.deepEqual(enqueue(q, 7, mv(0, 0)), { ok: false, why: 'hero', n: 0 });
  assert.equal(enqueue(q, 2, { k: 'move', x: 'a', z: 0 }).why, 'bad');
});

test('enqueue : une seule compétence par héros, la recharge ne courant pas en pause', () => {
  const q = createOrders();
  assert.equal(enqueue(q, 0, { k: 'skill', x: 5, z: 5 }).ok, true);
  assert.deepEqual(enqueue(q, 0, { k: 'skill', x: null, z: null }), { ok: false, why: 'skill', n: 1 });
  assert.equal(enqueue(q, 0, mv(1, 1)).ok, true, 'un déplacement reste possible');
  assert.equal(enqueue(q, 1, { k: 'skill', x: null, z: null }).ok, true, 'une autre file accepte la sienne');
});

test('clearHero et clearAll : retirent les ordres et en donnent le nombre', () => {
  const q = createOrders();
  enqueue(q, 0, mv(1, 1)); enqueue(q, 0, mv(2, 2)); enqueue(q, 2, mv(3, 3));
  assert.equal(clearHero(q, 0), 2);
  assert.equal(count(q), 1);
  assert.equal(clearHero(q, 9), 0);
  enqueue(q, 1, mv(4, 4));
  assert.equal(clearAll(q), 2);
  assert.equal(count(q), 0);
});

test('takeNext : un à un, dans l\'ordre ; null quand la file est vide', () => {
  const q = createOrders();
  enqueue(q, 3, mv(1, 1)); enqueue(q, 3, { k: 'skill', x: null, z: null });
  assert.deepEqual(takeNext(q, 3), mv(1, 1));
  assert.deepEqual(takeNext(q, 3), { k: 'skill', x: null, z: null });
  assert.equal(takeNext(q, 3), null);
  assert.equal(takeNext(q, 12), null);
});

test('launch : le premier ordre de chaque file part au même instant, les suivants restent en file (TPS04)', () => {
  const q = createOrders();
  enqueue(q, 0, mv(10, 0)); enqueue(q, 0, mv(20, 0)); enqueue(q, 2, { k: 'skill', x: 4, z: 4 }); enqueue(q, 3, mv(0, 30, true));
  const r = launch(q, 12.5);
  assert.equal(r.t, 12.5);
  assert.deepEqual(r.starts.map((s) => s.i), [0, 2, 3], 'les héros sans ordre ne partent pas');
  assert.ok(r.starts.every((s) => s.t === 12.5), 'même instant pour tous');
  assert.equal(startGap(r.starts), 0);
  assert.deepEqual(q[0], [mv(20, 0)], 'le second ordre de Murène attend');
  assert.equal(count(q, 2), 0);
  assert.deepEqual(launch(createOrders(), 3), { t: 3, starts: [] }, 'rien en file : aucun départ');
});

test('startGap : écart entre le premier et le dernier départ, zéro pour un seul', () => {
  assert.equal(startGap([]), 0);
  assert.equal(startGap([{ i: 0, o: mv(0, 0), t: 4 }]), 0);
  assert.ok(Math.abs(startGap([{ i: 0, o: mv(0, 0), t: 4 }, { i: 1, o: mv(0, 0), t: 4.25 }, { i: 2, o: mv(0, 0), t: 4.1 }]) - 0.25) < 1e-9);
});

test('markers : numérotés à partir de 1 pour chaque héros, dans l\'ordre de la file', () => {
  const q = createOrders();
  enqueue(q, 1, mv(1, 1)); enqueue(q, 1, mv(2, 2)); enqueue(q, 3, { k: 'skill', x: 7, z: 7 });
  enqueue(q, 0, { k: 'use', id: 'levierB', x: 4, z: 5 });
  assert.deepEqual(markers(q).map((m) => [m.i, m.n, m.o.k]), [[0, 1, 'use'], [1, 1, 'move'], [1, 2, 'move'], [3, 1, 'skill']]);
  launch(q, 0);
  assert.deepEqual(markers(q).map((m) => [m.i, m.n]), [[1, 1]], 'après le lancement la numérotation repart de 1');
});

test('describe : texte court sans tiret cadratin ni points de suspension', () => {
  assert.equal(describe(mv(3.4, -7.6)), 'aller en (3, -8)');
  assert.equal(describe(mv(0, 0, true)), 'courir en (0, 0)');
  assert.equal(describe({ k: 'skill', x: null, z: null }), 'compétence');
  assert.equal(describe({ k: 'skill', x: 5, z: 6 }), 'compétence en (5, 6)');
  assert.equal(describe({ k: 'use', id: 'herseB', x: 5, z: 6 }), 'utiliser herseB');
  for (const s of [describe(mv(1, 1)), describe({ k: 'skill', x: null, z: null })]) assert.doesNotMatch(s, /[\u2014\u2026]/);
});
