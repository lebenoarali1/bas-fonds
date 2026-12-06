// Lance les scénarios intégrés au panneau de debug et exige zéro échec.
import test from 'node:test';
import assert from 'node:assert/strict';
import { launch } from './helpers.mjs';

test('scénarios automatiques du panneau de debug', { timeout: 600000 }, async () => {
  const { browser, page, errors } = await launch();
  try {
    await page.click('.mb.big:has-text("Jouer")');
    await page.waitForFunction('__sea.state === "play"');
    const res = await page.evaluate('__sea.runTests()');
    for (const r of res) console.log(r.status.toUpperCase().padEnd(5), r.name, r.detail ? '| ' + r.detail : '');
    const fails = res.filter((r) => r.status === 'fail');
    assert.equal(fails.length, 0, fails.map((f) => f.name + ' : ' + f.detail).join('\n'));
    assert.ok(res.filter((r) => r.status === 'pass').length >= 12, 'trop de scénarios ignorés');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
