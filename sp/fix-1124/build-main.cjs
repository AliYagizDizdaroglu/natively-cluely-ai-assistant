// Build MAIN's electron bundle and confirm the fix-1124 rescue markers are in dist-electron (counts, mtime).
const { spawnSync } = require('child_process'), fs = require('fs'), path = require('path');
const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
const t = Date.now();
const r = spawnSync('cmd', ['/c', 'npm run build:electron'], { cwd: MAIN, encoding: 'utf8', maxBuffer: 1 << 26 });
fs.writeFileSync(path.join(__dirname, 'gate-build-main.log'), (r.stdout || '') + (r.stderr || ''));
console.log('build exit', r.status, 'in', Math.round((Date.now() - t) / 1000), 's; HEAD', spawnSync('git', ['rev-parse', 'HEAD'], { cwd: MAIN, encoding: 'utf8' }).stdout.trim());
const dist = path.join(MAIN, 'dist-electron');
const find = (re) => { let n = 0; const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (p.endsWith('.js') && re.test(fs.readFileSync(p, 'utf8'))) n++; } }; walk(dist); return n; };
console.log('marker live-backtick (raw.replace(/`/g):', find(/raw\.replace\(\/`\/g/));
console.log('marker header (CUE_HEADER_PREFIX):', find(/can never become a header|CUE_HEADER_PREFIX/));
console.log('marker G (fragment exempt):', find(/fragment exempt source=live reason=turn-finals/));
console.log('marker rescue-early (revived source=whisper-stale-early ... ageMs):', find(/revived source=whisper-stale-early/));
console.log('marker ownQuestionCue (stalePositive):', find(/stalePositive/));
console.log('marker stored log (stale positive stored):', find(/stale positive stored turn=/));
const mainJs = path.join(dist, 'electron', 'main.js'); if (fs.existsSync(mainJs)) console.log('main.js mtime', fs.statSync(mainJs).mtime.toISOString(), 'now', new Date().toISOString());
