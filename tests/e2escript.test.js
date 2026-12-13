import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { QUICK, parseTap, table } from '../scripts/e2e.mjs';

test('la liste courte des tests de fumée : six fichiers au plus, tous présents', () => {
  assert.ok(QUICK.length >= 1 && QUICK.length <= 6, 'au plus six fichiers : ' + QUICK.length);
  for (const n of QUICK) assert.ok(existsSync(new URL('../e2e/' + n + '.e2e.mjs', import.meta.url)), n);
  assert.equal(new Set(QUICK).size, QUICK.length, 'sans doublon');
});

test('parseTap lit les nombres de tests réussis et en échec', () => {
  assert.deepEqual(parseTap('1..5\n# tests 5\n# suites 0\n# pass 4\n# fail 1\n# cancelled 0\n'), { pass: 4, fail: 1 });
  assert.deepEqual(parseTap(''), { pass: 0, fail: 0 });
});

test('le tableau des durées donne une ligne par fichier et un total', () => {
  const t = table([{ file: 'a.e2e.mjs', s: 10.4, pass: 3, fail: 0, rc: 0 }, { file: 'bb.e2e.mjs', s: 5, pass: 1, fail: 2, rc: 1 }]);
  const lines = t.split('\n');
  assert.equal(lines.length, 4);
  assert.match(lines[0], /a\.e2e\.mjs\s+10 s\s+3 ok\s+0 ko\s+réussi/);
  assert.match(lines[1], /ÉCHEC/);
  assert.match(lines[3], /total\s+15 s\s+4 ok\s+2 ko\s+ÉCHEC/);
});
