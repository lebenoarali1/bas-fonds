// Aides pour les tests de bout en bout : Chrome piloté par playwright-core, sans télécharger de navigateur.
import { chromium } from 'playwright-core';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const URL_GAME = pathToFileURL(resolve('dist/index.html')).href;

/** @param {{width?:number,height?:number,initialOptions?:Record<string,unknown>}} [config] */
export async function launch({ width = 1100, height = 620, initialOptions = { quality: 0, fow: false, attack: false, cones: 'standard' } } = {}) {
  const args = ['--no-sandbox'];
  // Sans carte graphique (serveur, conteneur) : rendu logiciel. Les images par seconde n'ont alors aucun sens.
  if (process.env.E2E_SOFTWARE_GL) args.push('--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist');
  const opts = { headless: !process.env.E2E_HEADED, args };
  if (process.env.CHROME_PATH) opts.executablePath = process.env.CHROME_PATH; else opts.channel = 'chrome';
  const browser = await chromium.launch(opts);
  const page = await browser.newPage({ viewport: { width, height } });
  const errors = [];
  page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e + (process.env.E2E_STACK ? ' ' + String(e.stack).split('\n').slice(1, 4).join(' | ') : '')));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  // réglages propres à chaque test, qualité minimale pour aller vite
  await page.addInitScript((settings) => { try { if (!sessionStorage.getItem('init')) { localStorage.clear(); localStorage.setItem('sls.opts', JSON.stringify(settings)); sessionStorage.setItem('init', '1'); } } catch (e) { /* rien */ } }, initialOptions);
  await page.goto(URL_GAME);
  await page.waitForFunction('window.__sea && window.__sea.T > 0.3', null, { timeout: 120000 });
  return { browser, page, errors };
}

/**
 * Laisse passer sec secondes de temps de jeu. Le monde avance par pas fixes sans attendre le temps réel (`__sea.advance`, TEC16) ; seul l'atelier, qui n'a pas de monde à simuler, attend en temps réel.
 * @param {import('playwright-core').Page} page page du jeu
 * @param {number} [sec] secondes de temps de jeu
 */
export async function settle(page, sec = 0.5) {
  if (await page.evaluate('__sea.state !== "atelier" && typeof __sea.advance === "function"')) { await page.evaluate(`__sea.advance(${sec})`); return; }
  const t0 = await page.evaluate('__sea.T');
  await page.waitForFunction(`__sea.T > ${t0 + sec}`, null, { timeout: 120000 });
}

/**
 * Fait avancer le monde (`__sea.advance`) jusqu'à ce que la condition soit vraie, sans attendre le temps réel (TEC16).
 * @param {import('playwright-core').Page} page page du jeu
 * @param {string} cond expression JavaScript évaluée dans la page
 * @param {number} [maxSec] durée maximale de temps de jeu avant d'échouer
 * @param {number} [step] pas de temps de jeu entre deux vérifications
 */
export async function until(page, cond, maxSec = 120, step = 1) {
  const ok = await page.evaluate(`(() => { const c = () => (${cond}); for (let t = 0; t <= ${maxSec}; t += ${step}) { if (c()) return true; if (__sea.state === 'atelier') return 'atelier'; __sea.advance(${step}); } return c(); })()`);
  if (ok === 'atelier') { await page.waitForFunction(cond, null, { timeout: Math.max(5, maxSec) * 1000 }); return; }
  if (!ok) throw new Error('condition non atteinte après ' + maxSec + ' s de jeu : ' + cond);
}
