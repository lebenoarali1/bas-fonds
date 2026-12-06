// Aides pour les tests de bout en bout : Chrome piloté par playwright-core, sans télécharger de navigateur.
import { chromium } from 'playwright-core';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const URL_GAME = pathToFileURL(resolve('dist/index.html')).href;

export async function launch({ width = 1100, height = 620 } = {}) {
  const args = ['--no-sandbox'];
  // Sans carte graphique (serveur, conteneur) : rendu logiciel. Les images par seconde n'ont alors aucun sens.
  if (process.env.E2E_SOFTWARE_GL) args.push('--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist');
  const opts = { headless: !process.env.E2E_HEADED, args };
  if (process.env.CHROME_PATH) opts.executablePath = process.env.CHROME_PATH; else opts.channel = 'chrome';
  const browser = await chromium.launch(opts);
  const page = await browser.newPage({ viewport: { width, height } });
  const errors = [];
  page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  // réglages propres à chaque test, qualité minimale pour aller vite
  await page.addInitScript(() => { try { if (!sessionStorage.getItem('init')) { localStorage.clear(); localStorage.setItem('sls.opts', JSON.stringify({ quality: 0, fow: false, attack: false })); sessionStorage.setItem('init', '1'); } } catch (e) { /* rien */ } });
  await page.goto(URL_GAME);
  await page.waitForFunction('window.__sea && window.__sea.T > 0.3', null, { timeout: 120000 });
  return { browser, page, errors };
}

/** Attend que le temps de jeu avance de sec secondes (le jeu doit tourner). */
export async function settle(page, sec = 0.5) {
  const t0 = await page.evaluate('__sea.T');
  await page.waitForFunction(`__sea.T > ${t0 + sec}`, null, { timeout: 120000 });
}
