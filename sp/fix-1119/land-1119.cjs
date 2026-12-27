// fix-1119 landing: fast-forward MAIN's branch fix/coding-style-suffix-all-gemini from 063c7712 to fix/b1-1119 @53134341.
// Refuses unless MAIN is on that branch at 063c7712, the target descends from it, and no dirty MAIN file is touched by the range.
// Prints the status before/after. node land-1119.cjs [--dry]
const { spawnSync } = require('child_process');
const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
const FROM = '063c7712', TO = '53134341', BR = 'fix/coding-style-suffix-all-gemini';
const g = (...a) => { const r = spawnSync('git', a, { cwd: MAIN, encoding: 'utf8' }); if (r.status !== 0) { console.log('git ' + a.join(' ') + ' FAILED: ' + r.stderr); process.exit(1); } return r.stdout.trim(); };
const dry = process.argv.includes('--dry');
if (g('rev-parse', '--abbrev-ref', 'HEAD') !== BR) { console.log('REFUSED: MAIN not on ' + BR); process.exit(2); }
if (!g('rev-parse', 'HEAD').startsWith(FROM)) { console.log('REFUSED: MAIN HEAD is not ' + FROM); process.exit(2); }
if (spawnSync('git', ['merge-base', '--is-ancestor', FROM, TO], { cwd: MAIN }).status !== 0) { console.log('REFUSED: not a fast-forward'); process.exit(2); }
const touched = new Set(g('diff', '--name-only', FROM, TO).split('\n').filter(Boolean));
const dirty = g('status', '--porcelain').split('\n').filter(Boolean).map((l) => l.slice(3));
const clash = dirty.filter((f) => touched.has(f));
console.log('range touches', touched.size, 'files; MAIN dirty', dirty.length, '; clash', clash.length ? clash.join(' ') : 'none');
if (clash.length) { console.log('REFUSED: dirty file in the range'); process.exit(2); }
if (dry) { console.log('DRY OK'); process.exit(0); }
console.log(g('merge', '--ff-only', TO));
console.log('MAIN HEAD now', g('rev-parse', 'HEAD'));
console.log(g('status', '--short'));
