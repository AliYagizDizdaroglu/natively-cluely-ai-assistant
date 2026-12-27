// Gates on MAIN @HEAD: tsc root, tsc electron, build:electron (+ dist markers for G), then vitest (whole repo) from a temp cwd with --root MAIN.
// Prints summaries only. node gates.cjs
const { spawnSync } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
const run = (label, cmd, cwd = MAIN) => {
    const t = Date.now();
    const r = spawnSync('cmd', ['/c', cmd], { cwd, encoding: 'utf8', maxBuffer: 1 << 28, env: { ...process.env, CI: '1' } });
    const out = (r.stdout || '') + (r.stderr || '');
    fs.writeFileSync(path.join(__dirname, `gate-${label}.log`), out);
    console.log(`== ${label}: exit ${r.status} in ${Math.round((Date.now() - t) / 1000)} s`);
    return out;
};
console.log('HEAD', spawnSync('git', ['rev-parse', 'HEAD'], { cwd: MAIN, encoding: 'utf8' }).stdout.trim());
const t1 = run('tsc-root', 'npx tsc --noEmit');
console.log('   errors:', (t1.match(/error TS\d+/g) || []).length);
const t2 = run('tsc-electron', 'npx tsc --noEmit -p electron/tsconfig.json');
console.log('   errors:', (t2.match(/error TS\d+/g) || []).length, [...new Set((t2.match(/^[^\s(]+\(\d+/gm) || []))].join(' '));
run('build', 'npm run build:electron');
const dist = path.join(MAIN, 'dist-electron');
const find = (needle) => { let n = 0; const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (p.endsWith('.js') && fs.readFileSync(p, 'utf8').includes(needle)) n++; } }; walk(dist); return n; };
for (const m of ['fragment exempt source=live reason=turn-finals', 'isTurnFinalsExempt', 'dropsAsLiveFragment', 'textFromLive']) console.log(`   dist marker "${m}": ${find(m)} file(s)`);
const mainJs = path.join(dist, 'electron', 'main.js');
if (fs.existsSync(mainJs)) console.log('   dist main.js mtime', fs.statSync(mainJs).mtime.toISOString());
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vt-'));
const v = run('vitest', `npx --prefix "${MAIN}" vitest run --root "${MAIN}"`, tmp);
console.log('   ', (v.match(/^\s*Test Files .*$/m) || ['?'])[0].trim(), '|', (v.match(/^\s*Tests .*$/m) || ['?'])[0].trim());
for (const l of v.split('\n').filter((l) => /FAIL /.test(l)).slice(0, 15)) console.log('   ', l.trim().slice(0, 160));
