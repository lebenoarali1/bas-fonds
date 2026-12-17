// Qualification locale V4, sans CI ni service payant.
import { spawnSync } from 'node:child_process';
import { writeFileSync, mkdirSync, existsSync, readFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const root = fileURLToPath(new URL('../', import.meta.url));
const dir = path.join(root, 'qualification-v4');
mkdirSync(dir, { recursive: true });
const full = process.argv.includes('--full');
const rows = [];
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
function run(name, cmd, args, timeout = 900000) {
  console.log('>>> ' + name);
  const start = Date.now();
  const r = spawnSync(cmd, args, { cwd: root, encoding: 'utf8', timeout, maxBuffer: 64 * 1024 * 1024, shell: process.platform === 'win32' && cmd === npm });
  const output = (r.stdout || '') + '\n--- stderr ---\n' + (r.stderr || '') + (r.error ? '\n' + String(r.error) : '');
  writeFileSync(path.join(dir, name + '.log'), output);
  rows.push({ name, status: r.status === 0 && !r.error ? 'OK' : 'ECHEC', code: r.status, signal: r.signal, seconds: (Date.now()-start)/1000 });
  console.log(rows.at(-1).status);
  return rows.at(-1).status === 'OK';
}
function skip(name, reason) { rows.push({name, status:'NON EXECUTE', reason}); }
const git = args => spawnSync('git', args, {cwd:root, encoding:'utf8'}).stdout?.trim() || 'inconnu';
const report = { date: new Date().toISOString(), commit: git(['rev-parse','HEAD']), branch: git(['branch','--show-current']), dirty: git(['status','--porcelain','--untracked-files=no']), node: process.version, platform: process.platform, full, rows };
const save = () => writeFileSync(path.join(dir,'rapport.json'), JSON.stringify(report,null,2)+'\n');
save();
try {
  const ready = run('installation', npm, ['ci','--no-audit','--no-fund']);
  if (ready) {
    run('typecheck', npm, ['run','typecheck']);
    run('unitaires', npm, ['test']);
    const built = run('build', npm, ['run','build']);
    if (built) {
      rmSync(path.join(root,'e2e-durees.json'), {force:true});
      run('e2e', process.execPath, ['scripts/e2e.mjs', ...(full ? [] : ['--quick'])], 7200000);
      const e = path.join(root,'e2e-durees.json');
      if (existsSync(e)) writeFileSync(path.join(dir,'e2e-durees.json'),readFileSync(e));
      rmSync(path.join(dir,'perf.json'),{force:true});
      run('performance', process.execPath, ['scripts/perf.mjs','--pas','300','--json',path.join(dir,'perf.json')], 900000);
    } else for (const n of ['e2e','performance']) skip(n,'build en échec');
  } else for (const n of ['typecheck','unitaires','build','e2e','performance']) skip(n,'installation en échec');
} finally { save(); }
console.log(JSON.stringify(report,null,2));
process.exitCode = rows.every(r=>r.status==='OK') ? 0 : 1;
