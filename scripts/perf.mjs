/**
 * @file Mesure du coût de la boucle de jeu (TEC17) : `npm run perf` lance `__sea.profile()` sur le Grand récif, la Grande grotte et le bagne, à la qualité 3.
 *
 * Rôle : donner, pour chaque carte, le temps de CPU moyen et au 95e centile de chaque étape de la simulation, le temps de dessin et les compteurs de renderer.info.
 * Utilisé par : `npm run perf`, RAPPORT-V2-1.md. Comment : Chrome piloté par playwright (comme les tests de bout en bout) ; en rendu logiciel le CPU de simulation est
 * mesurable, pas les images par seconde. Options : `--pas N` (600 par défaut), `--json fichier`. Manipule : `window.__sea.profile`, `dist/index.html`.
 */
import { writeFileSync } from 'node:fs';
import { launch, settle } from '../e2e/helpers.mjs';

const arg = (/** @type {string} */ k, /** @type {string} */ d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const N = +arg('--pas', '600'), OUT = arg('--json', '');
process.env.E2E_SOFTWARE_GL = process.env.E2E_SOFTWARE_GL || '1';
const { browser, page } = await launch();
const ev = (/** @type {string} */ c) => page.evaluate(c);
/** @type {Record<string, any>} */ const all = {};
try {
  for (const key of ['recif', 'grotte', 'bagne']) {
    await ev(`(() => { __sea.loadLevel(__sea.BUILTIN_LEVELS.${key}()); __sea.game.fromEditor = true; __sea.setQ(3); })()`);
    await ev('__sea.startMission()'); await page.waitForFunction('__sea.state === "play"');
    for (let n = 0; n < 40 && await ev('__sea.cinemaOn() || __sea.cinema.list.length > 0'); n++) { await ev('__sea.cinemaSkip()'); await settle(page, 0.5); }
    await settle(page, 2);
    all[key] = await ev(`__sea.profile(${N})`);
  }
} finally { await browser.close(); }
const f = (/** @type {number} */ x) => x.toFixed(3).padStart(8);
for (const [key, r] of Object.entries(all)) {
  console.log('\n' + key + ' (' + r.n + ' pas, qualité 3, rendu logiciel)');
  console.log('étape'.padEnd(46) + 'moyenne ms'.padStart(12) + 'p95 ms'.padStart(10));
  for (const [k, s] of Object.entries(r.steps)) console.log(('  ' + k).padEnd(46) + f(/** @type {any} */ (s).mean).padStart(12) + f(/** @type {any} */ (s).p95).padStart(10));
  console.log('simulation entière'.padEnd(46) + f(r.sim.mean).padStart(12) + f(r.sim.p95).padStart(10));
  console.log('dessin (une image sur 30), moyenne ms'.padEnd(46) + f(r.draw.mean).padStart(12));
  console.log('appels de dessin ' + r.info.calls + ', triangles ' + r.info.triangles + ', géométries ' + r.info.geometries + ', textures ' + r.info.textures);
}
if (OUT) writeFileSync(OUT, JSON.stringify(all, null, 2));
