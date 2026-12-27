// Real-command check of fix E: copy the 11-19 run's inputs to a temp dir, run MAIN's interview60.judge.mjs <dir> --export,
// then compare the exported pairs with the hand-corrected pairs by sha8 per id. Prints ids/hashes/counts only.
const { spawnSync } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
const RUN = path.join(MAIN, 'electron/test/golden/interview60.runs/2026-11-19T13-08-08-b1-final');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'exp-'));
for (const f of fs.readdirSync(RUN)) if (fs.statSync(path.join(RUN, f)).isFile() && !/^interview60\.judge\./.test(f)) fs.copyFileSync(path.join(RUN, f), path.join(tmp, f));
const r = spawnSync(process.execPath, [path.join(MAIN, 'electron/test/golden/interview60.judge.mjs'), tmp, '--export'], { cwd: tmp, encoding: 'utf8' });
console.log('export exit', r.status, '| stderr lines', (r.stderr || '').split('\n').filter(Boolean).length);
for (const l of (r.stderr || '').split('\n').filter((l) => /JUDGE/.test(l))) console.log('  ', l.slice(0, 120));
const out = fs.readdirSync(tmp).filter((f) => /^interview60\.judge\.pairs.*\.json$/.test(f));
console.log('written:', out.join(', '));
const sha = (t) => (t == null ? 'null' : crypto.createHash('sha256').update(t).digest('hex').slice(0, 8));
const load = (p) => { const j = JSON.parse(fs.readFileSync(p, 'utf8')); return j.items ?? j; };
const exp = load(path.join(tmp, 'interview60.judge.pairs.json'));
const cor = Object.fromEntries(load(path.join(RUN, 'interview60.judge.pairs.inapp-corrected.json')).map((p) => [p.id, p.answer]));
const old = Object.fromEntries(load(path.join(RUN, 'interview60.judge.pairs.json')).map((p) => [p.id, p.answer]));
let eq = 0; const bad = [];
for (const p of exp) { if (sha(p.answer) === sha(cor[p.id])) eq++; else bad.push(`${p.id} exp ${sha(p.answer)} cor ${sha(cor[p.id])}`); }
console.log(`exported ${exp.length} items; equal to corrected ${eq}; different ${bad.length}`, bad.join(' ; '));
for (const id of ['RH20', 'RE19']) console.log(`${id}: old export ${sha(old[id])} -> new export ${sha(exp.find((p) => p.id === id)?.answer)} (corrected ${sha(cor[id])})`);
fs.rmSync(tmp, { recursive: true, force: true });
