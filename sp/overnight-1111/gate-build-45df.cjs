// Gates on MAIN after landing 45df4ec4: tsc (electron) error count, vitest electron/services, build:electron, dist markers.
const { spawnSync } = require('child_process');
const fs = require('fs'), path = require('path');
const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
const run = (cmd) => { const r = spawnSync(cmd, { cwd: MAIN, shell: true, encoding: 'utf8', maxBuffer: 64 << 20 }); return { code: r.status, out: (r.stdout || '') + (r.stderr || '') }; };
const t = run('npx tsc -p electron/tsconfig.json --noEmit');
console.log(`tsc electron: exit ${t.code}, ${(t.out.match(/error TS/g) || []).length} errors (6 pre-existing expected)`);
const v = run('npx vitest run electron/services');
const sum = v.out.split('\n').filter((l) => /Test Files|Tests /.test(l)).map((l) => l.replace(/\x1b\[[0-9;]*m/g, '').trim());
console.log(`vitest electron/services: exit ${v.code} | ${sum.join(' | ')}`);
const b = run('npm run build:electron');
console.log(`build:electron: exit ${b.code} | ${(b.out.match(/\[build-electron\][^\n]*/g) || []).slice(-1)[0] ?? ''}`);
const dist = path.join(MAIN, 'dist-electron', 'electron', 'services');
const check = (file, marker) => { const p = path.join(dist, file); const s = fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : ''; console.log(`marker ${file} "${marker}": ${s.includes(marker) ? 'FOUND' : 'MISSING'} (mtime ${fs.existsSync(p) ? fs.statSync(p).mtime.toISOString() : '-'})`); };
check('ChipDeduper.js', 'late-echo-paraphrase');
check('interviewerTurn.js', 'switchOn');
const m = path.join(MAIN, 'dist-electron', 'electron', 'main.js'); const ms = fs.existsSync(m) ? fs.readFileSync(m, 'utf8') : '';
console.log(`marker main.js NATIVELY_LATE_ECHO_PARAPHRASE: ${/NATIVELY_LATE_ECHO_PARAPHRASE|LATE_ECHO_PARAPHRASE/.test(ms) ? 'FOUND' : 'check ChipDeduper/turnFeed instead'}`);
