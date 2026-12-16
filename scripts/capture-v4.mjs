// Après npm run build : node scripts/capture-v4.mjs
import { launch, until } from '../e2e/helpers.mjs';
import { mkdir, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const { browser, page, errors } = await launch({ width: 1366, height: 768 });
try {
  await page.click('.scr.on .mb:has-text("Missions")');
  await page.click('.scr.on .mb:has-text("Jouer la mission")');
  await until(page, '__sea.level && __sea.level.name === "Bagne de la Vase"', 60);
  for (let i = 0; i < 60; i++) {
    if (!await page.evaluate('__sea.cinemaOn() || __sea.cinema.list.length > 0')) break;
    await page.keyboard.press('Enter');
    await page.evaluate('__sea.advance(0.3, 0.05)');
  }
  assert.equal(await page.evaluate('__sea.cinemaOn() || __sea.cinema.list.length > 0'), false);
  await page.evaluate(() => {
    const s = window.__sea;
    s.setSpeed(0);
    s.setQ(2);
    s.setOpt('fow', true);
    const h = s.HEROES[3];
    s.camS.tx = h.pos.x; s.camS.tz = h.pos.y;
    s.camS.dist = 88; s.camS.pitch = 1.05;
    s.advance(1, 0.05);
  });
  assert.equal(await page.evaluate('__sea.state'), 'play');
  await mkdir('captures', { recursive: true });
  await page.screenshot({ path: 'captures/bagne-depart.png' });
  const scene = await page.evaluate(() => ({ level: window.__sea.level.name, camera: { ...window.__sea.camS }, time: window.__sea.T }));
  await writeFile('captures/metadata.json', JSON.stringify({ commit: process.env.GITHUB_SHA || null, date: new Date().toISOString(), quality: 2, scene, errors }, null, 2));
  assert.deepEqual(errors, [], 'Erreurs navigateur');
} finally { await browser.close(); }
