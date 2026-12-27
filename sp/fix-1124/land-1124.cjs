// Land fix/rescue-r1r2 (3 commits: 8cfb1f9a 1d7e6e2b 3bd13f4c) on MAIN's branch by fast-forward from 31d76f3d. Refuses on: MAIN moved, not ff, dirty clash, a touched file
// modified in MAIN in the last 30 min. Also lists ANY electron/ or src/ file modified in MAIN in the last 60 min (a peer editing = a build
// would capture it). node land-1121.cjs [--go]
const { spawnSync } = require('child_process'), fs = require('fs'), path = require('path');
const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
const BASE = '31d76f3d', TARGET = 'fix/rescue-r1r2';
const g = (a) => { const r = spawnSync('git', a, { cwd: MAIN, encoding: 'utf8' }); return { ok: r.status === 0, out: (r.stdout || '').replace(/\s+$/, ''), err: (r.stderr || '').trim() }; };
const br = g(['rev-parse', '--abbrev-ref', 'HEAD']).out, head = g(['rev-parse', 'HEAD']).out, tgt = g(['rev-parse', TARGET]).out;
console.log('MAIN', br, head.slice(0, 8), '-> target', tgt.slice(0, 8));
if (br !== 'fix/coding-style-suffix-all-gemini' || !head.startsWith(BASE)) { console.log('REFUSED: MAIN moved'); process.exit(2); }
if (!g(['merge-base', '--is-ancestor', BASE, tgt]).ok) { console.log('REFUSED: not a fast-forward'); process.exit(2); }
const touched = g(['diff', '--name-only', BASE, tgt]).out.split('\n').filter(Boolean);
const dirty = g(['status', '--porcelain']).out.split('\n').filter(Boolean).map((l) => l.slice(3));
const clash = touched.filter((f) => dirty.includes(f));
console.log('touched', touched.join(', '), '| dirty in MAIN', dirty.length, '| clashes', clash.length);
const recent = touched.filter((f) => { const p = path.join(MAIN, f); return fs.existsSync(p) && fs.statSync(p).mtimeMs > Date.now() - 30 * 60_000; });
const peer = []; const cut = Date.now() - 60 * 60_000;
const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (e.name === 'node_modules' || e.name.startsWith('.')) continue; const p = path.join(d, e.name);
  if (e.isDirectory()) walk(p); else if (/\.(ts|tsx|js|mjs|cjs|json)$/.test(e.name) && fs.statSync(p).mtimeMs > cut && !/interview60\.runs|passes[\\/]|interview60\.(answers\.[^\\/]*|timeline)\.json$/.test(p)) peer.push(path.relative(MAIN, p)); } };
for (const d of ['electron', 'src']) walk(path.join(MAIN, d));
console.log('source files modified in MAIN in the last 60 min:', peer.length ? peer.join(', ') : 'none');
if (clash.length || recent.length || peer.length) { console.log('REFUSED: clash, recent touched edit, or peer source edits'); process.exit(2); }
if (!process.argv.includes('--go')) { console.log('DRY OK'); process.exit(0); }
const m = g(['merge', '--ff-only', tgt]);
console.log(m.ok ? 'MERGED' : 'MERGE FAILED', m.out.split('\n').slice(0, 3).join(' | '), m.err);
console.log('HEAD now', g(['rev-parse', 'HEAD']).out);
