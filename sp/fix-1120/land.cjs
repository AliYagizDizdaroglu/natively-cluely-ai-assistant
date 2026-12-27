// Land fix/b1-1120-frag (E+G, 4 commits) on MAIN's checked-out branch by fast-forward. node land.cjs [--go]
// Refuses unless: MAIN on fix/coding-style-suffix-all-gemini at b164843a; target is a descendant; no dirty/untracked file in MAIN
// intersects the files the commits touch; and (dry) prints files modified in MAIN in the last 30 minutes.
const { spawnSync } = require('child_process'), fs = require('fs'), path = require('path');
const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
const BASE = 'b164843ae711591697a67d5d7bdc6c8df4db3381';
const TARGET = 'fix/b1-1120-frag';
const g = (a) => { const r = spawnSync('git', a, { cwd: MAIN, encoding: 'utf8' }); return { ok: r.status === 0, out: (r.stdout || '').trim(), err: (r.stderr || '').trim() }; };
const br = g(['rev-parse', '--abbrev-ref', 'HEAD']).out, head = g(['rev-parse', 'HEAD']).out, tgt = g(['rev-parse', TARGET]).out;
console.log('MAIN', br, head.slice(0, 8), '-> target', tgt.slice(0, 8));
if (br !== 'fix/coding-style-suffix-all-gemini' || head !== BASE) { console.log('REFUSED: MAIN moved'); process.exit(2); }
if (!g(['merge-base', '--is-ancestor', BASE, tgt]).ok) { console.log('REFUSED: not a fast-forward'); process.exit(2); }
const touched = g(['diff', '--name-only', BASE, tgt]).out.split('\n').filter(Boolean);
const dirty = g(['status', '--porcelain']).out.split('\n').filter(Boolean).map((l) => l.slice(3));
const clash = touched.filter((f) => dirty.includes(f));
console.log('touched', touched.length, touched.join(', '));
console.log('dirty in MAIN', dirty.length, '; clashes', clash.length, clash.join(', '));
const cutoff = Date.now() - 30 * 60_000, recent = [];
for (const f of touched) { const p = path.join(MAIN, f); if (fs.existsSync(p) && fs.statSync(p).mtimeMs > cutoff) recent.push(f); }
console.log('touched files modified in MAIN in the last 30 min:', recent.length ? recent.join(', ') : 'none');
if (clash.length || recent.length) { console.log('REFUSED: clash or recent edits'); process.exit(2); }
if (!process.argv.includes('--go')) { console.log('DRY OK'); process.exit(0); }
const m = g(['merge', '--ff-only', tgt]);
console.log(m.ok ? 'MERGED' : 'MERGE FAILED', m.out.split('\n').slice(0, 3).join(' | '), m.err);
console.log('HEAD now', g(['rev-parse', 'HEAD']).out);
