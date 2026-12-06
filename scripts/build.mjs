// Construit dist/index.html : un seul fichier autonome (le code est inclus dans la page).
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export async function buildOnce({ minify = true } = {}) {
  const r = await build({
    entryPoints: [path.join(root, 'src/main.js')],
    bundle: true,
    minify,
    format: 'iife',
    target: 'es2020',
    write: false,
    logLevel: 'warning',
  });
  const js = r.outputFiles[0].text.replace(/<\/script>/g, '<\\/script>');
  const html = readFileSync(path.join(root, 'src/shell.html'), 'utf8').replace('/*BUNDLE*/', () => js);
  mkdirSync(path.join(root, 'dist'), { recursive: true });
  writeFileSync(path.join(root, 'dist/index.html'), html);
  return html;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const html = await buildOnce({ minify: !process.argv.includes('--dev') });
  console.log('dist/index.html', Math.round(html.length / 1024), 'Ko');
}
