// Lance les tests de bout en bout : construit dist/index.html, puis pilote Chrome un fichier de test après l'autre.
// Fonctionne pareil sous Windows, macOS et Linux : les réglages passent par des options, sans variable d'environnement à écrire à la main.
//   npm run e2e                       tous les fichiers e2e/*.e2e.mjs
//   npm run e2e -- caves audio        seulement e2e/caves.e2e.mjs et e2e/audio.e2e.mjs (nom court accepté)
//   npm run e2e -- --quick            la liste courte de fichiers de fumée (QUICK ci-dessous), à lancer après chaque commit
//   npm run e2e -- --headed           affiche la fenêtre de Chrome
//   npm run e2e -- --software-gl      rendu logiciel, pour une machine sans carte graphique (images par seconde sans valeur)
//   npm run e2e -- --chrome "C:\Program Files\Google\Chrome\Application\chrome.exe"
// Les variables E2E_HEADED, E2E_SOFTWARE_GL et CHROME_PATH déjà définies (par exemple dans la CI) restent prises en compte.
// En fin de course un tableau donne, pour chaque fichier, la durée, le nombre de tests réussis et en échec ; il est aussi écrit dans e2e-durees.json (ignoré par git).
// Les fichiers ne sont jamais lancés en parallèle : le rendu 3D logiciel d'une machine à deux cœurs sans carte graphique s'écroule quand deux Chrome tournent ensemble.
import { spawn, spawnSync } from 'node:child_process';
import { readdirSync, existsSync, readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Liste courte de fichiers de fumée (au plus six), choisis pour couvrir le menu, l'éditeur, la détection, l'attaque, la mission 1 et les scènes.
 * À lancer après chaque commit de gros travail ; la suite complète reste pour la fin d'un lot.
 */
export const QUICK = ['ui', 'editor', 'detection', 'attackers', 'mission1', 'dialog'];

/**
 * Analyse la sortie TAP d'un fichier de test.
 * @param {string} tap texte TAP
 * @returns {{pass:number, fail:number}} nombres de tests réussis et en échec
 */
export function parseTap(tap) {
  const n = (k) => { const m = new RegExp('^# ' + k + ' (\\d+)', 'm').exec(tap); return m ? +m[1] : 0; };
  return { pass: n('pass'), fail: n('fail') };
}

/**
 * Tableau texte des durées par fichier, avec le total.
 * @param {{file:string, s:number, pass:number, fail:number, rc:number}[]} rows une ligne par fichier
 * @returns {string}
 */
export function table(rows) {
  const w = Math.max(...rows.map((r) => r.file.length), 7);
  const line = (r) => r.file.padEnd(w) + '  ' + (r.s.toFixed(0) + ' s').padStart(7) + '  ' + String(r.pass).padStart(4) + ' ok  ' + String(r.fail).padStart(3) + ' ko  ' + (r.rc === 0 ? 'réussi' : 'ÉCHEC');
  const tot = rows.reduce((a, r) => ({ s: a.s + r.s, pass: a.pass + r.pass, fail: a.fail + r.fail }), { s: 0, pass: 0, fail: 0 });
  return rows.map(line).join('\n') + '\n' + '-'.repeat(w + 36) + '\n' + line({ file: 'total', ...tot, rc: rows.every((r) => r.rc === 0) ? 0 : 1 });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();

/** Point d'entrée : lit les options, construit, lance les fichiers un par un, imprime et écrit le tableau. */
async function main() {
  const args = process.argv.slice(2), env = { ...process.env }, wanted = [];
  let quick = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--headed') env.E2E_HEADED = '1';
    else if (a === '--software-gl') env.E2E_SOFTWARE_GL = '1';
    else if (a === '--quick') quick = true;
    else if (a === '--chrome') env.CHROME_PATH = args[++i];
    else if (a.startsWith('--')) { console.error('Option inconnue : ' + a + '. Options : --quick, --headed, --software-gl, --chrome <chemin>.'); process.exit(2); }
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
  const names = wanted.length ? wanted : quick ? QUICK : [];
  const files = names.length ? names.map(resolveTest) : all.map((f) => path.join('e2e', f));

  const build = spawnSync(process.execPath, [path.join('scripts', 'build.mjs')], { cwd: root, stdio: 'inherit', env });
  if (build.status !== 0) process.exit(build.status || 1);
  if (!existsSync(path.join(root, 'dist', 'index.html'))) { console.error('dist/index.html manque après la construction.'); process.exit(1); }

  const tmp = mkdtempSync(path.join(tmpdir(), 'bf-e2e-'));
  /** @type {{file:string, s:number, pass:number, fail:number, rc:number}[]} */
  const rows = [];
  for (const f of files) {
    const tapFile = path.join(tmp, path.basename(f) + '.tap'), t0 = Date.now();
    // un fichier à la fois : chaque test ouvre son propre Chrome. Le délai de 600 s par test est un plafond de sécurité, pas une attente normale.
    const rc = await new Promise((res) => {
      const p = spawn(process.execPath, ['--test', '--test-concurrency=1', '--test-timeout=600000', '--test-reporter=spec', '--test-reporter-destination=stdout', '--test-reporter=tap', '--test-reporter-destination=' + tapFile, f], { cwd: root, stdio: 'inherit', env });
      p.on('close', (code) => res(code == null ? 1 : code));
    });
    const tap = existsSync(tapFile) ? readFileSync(tapFile, 'utf8') : '', r = parseTap(tap);
    rows.push({ file: f.replace(/^e2e[\\/]/, ''), s: (Date.now() - t0) / 1000, pass: r.pass, fail: r.fail, rc });
  }
  rmSync(tmp, { recursive: true, force: true });
  console.log('\n' + table(rows));
  try { writeFileSync(path.join(root, 'e2e-durees.json'), JSON.stringify({ quick, rows, total: rows.reduce((a, r) => a + r.s, 0) }, null, 2) + '\n'); } catch (e) { /* dossier en lecture seule : le tableau est déjà imprimé */ }
  process.exit(rows.every((r) => r.rc === 0) ? 0 : 1);
}
