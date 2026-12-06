// Lance les tests de bout en bout : construit dist/index.html, puis pilote Chrome un fichier de test après l'autre.
// Fonctionne pareil sous Windows, macOS et Linux : les réglages passent par des options, sans variable d'environnement à écrire à la main.
//   npm run e2e                       tous les fichiers e2e/*.e2e.mjs
//   npm run e2e -- caves audio        seulement e2e/caves.e2e.mjs et e2e/audio.e2e.mjs (nom court accepté)
//   npm run e2e -- --headed           affiche la fenêtre de Chrome
//   npm run e2e -- --software-gl      rendu logiciel, pour une machine sans carte graphique (images par seconde sans valeur)
//   npm run e2e -- --chrome "C:\Program Files\Google\Chrome\Application\chrome.exe"
// Les variables E2E_HEADED, E2E_SOFTWARE_GL et CHROME_PATH déjà définies (par exemple dans la CI) restent prises en compte.
import { spawnSync } from 'node:child_process';
import { readdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2), env = { ...process.env }, wanted = [];
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === '--headed') env.E2E_HEADED = '1';
  else if (a === '--software-gl') env.E2E_SOFTWARE_GL = '1';
  else if (a === '--chrome') env.CHROME_PATH = args[++i];
  else if (a.startsWith('--')) { console.error('Option inconnue : ' + a + '. Options : --headed, --software-gl, --chrome <chemin>.'); process.exit(2); }
  else wanted.push(a);
}

const dir = path.join(root, 'e2e');
const all = readdirSync(dir).filter((f) => f.endsWith('.e2e.mjs')).sort();
/** Fichier de test demandé : nom court (caves), nom de fichier ou chemin. */
const resolveTest = (w) => {
  const base = path.basename(w).replace(/\.e2e\.mjs$/, '').replace(/\.mjs$/, '');
  const f = base + '.e2e.mjs';
  if (all.includes(f)) return path.join('e2e', f);
  console.error('Test introuvable : ' + w + '. Disponibles : ' + all.map((x) => x.replace('.e2e.mjs', '')).join(', ') + '.');
  process.exit(2);
};
const files = wanted.length ? wanted.map(resolveTest) : all.map((f) => path.join('e2e', f));

const build = spawnSync(process.execPath, [path.join('scripts', 'build.mjs')], { cwd: root, stdio: 'inherit', env });
if (build.status !== 0) process.exit(build.status || 1);
if (!existsSync(path.join(root, 'dist', 'index.html'))) { console.error('dist/index.html manque après la construction.'); process.exit(1); }

// un fichier à la fois : chaque test ouvre son propre Chrome, et le rendu 3D n'aime pas qu'on en lance huit ensemble
const r = spawnSync(process.execPath, ['--test', '--test-concurrency=1', '--test-timeout=900000', ...files], { cwd: root, stdio: 'inherit', env });
process.exit(r.status == null ? 1 : r.status);
