// fix-1126: MAIN's node_modules\.bin was found EMPTY (mtime 2026-11-26 14:54, not by this session) -> the smoke precheck refused (app-deps).
// Recreate the bin links only: `npm rebuild --ignore-scripts` (no install scripts, no network, packages untouched). Prints counts.
const { spawnSync } = require('child_process'), fs = require('fs'), path = require('path');
const M = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant', BIN = path.join(M, 'node_modules', '.bin');
console.log('before', fs.readdirSync(BIN).length);
const r = spawnSync('npm rebuild --ignore-scripts', { cwd: M, shell: true, encoding: 'utf8', timeout: 600000 });
console.log('npm exit', r.status, ((r.stdout || '') + (r.stderr || '')).trim().split(/\r?\n/).slice(-3).join(' | '));
const after = fs.readdirSync(BIN); console.log('after', after.length, ['concurrently.cmd', 'wait-on.cmd', 'vite.cmd', 'electron.cmd', 'vitest.cmd'].map((f) => f + ':' + after.includes(f)).join(' '));
