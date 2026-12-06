// Serveur local avec reconstruction automatique : http://localhost:5173
// Chaque enregistrement d'un fichier de src/ reconstruit la page et la recharge dans le navigateur.
import http from 'node:http';
import { watch } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { buildOnce } from './build.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT || 5173);
let html = '';
let version = 0;
let timer = null;

async function rebuild() {
  try {
    html = await buildOnce({ minify: false });
    version++;
    console.log(new Date().toLocaleTimeString('fr-FR'), 'reconstruit (version ' + version + ')');
  } catch (e) {
    console.error('Erreur de construction :', e.message);
  }
}

await rebuild();
watch(path.join(root, 'src'), { recursive: true }, () => {
  clearTimeout(timer);
  timer = setTimeout(rebuild, 120);
});

const reloader = '<script>(function(){var v=null;setInterval(function(){fetch("/__v").then(function(r){return r.text()}).then(function(t){if(v===null)v=t;else if(t!==v)location.reload()}).catch(function(){})},1000)})()</script>';

http.createServer((req, res) => {
  if (req.url === '/__v') { res.writeHead(200, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' }); res.end(String(version)); return; }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(html.replace('</body>', reloader + '</body>'));
}).listen(PORT, () => console.log('Jeu disponible sur http://localhost:' + PORT + ' (Ctrl+C pour arrêter)'));
