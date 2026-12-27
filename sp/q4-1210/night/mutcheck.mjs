// q4-1210 night: mutation check. usage: node mutcheck.mjs [--only id,id] [--list]
// For each mutation: the file must contain `find` exactly once; it is replaced, the named tests run (`node --test`), and the original text is restored in a finally
// block (and verified by comparing the bytes). KILLED = a test failed (the rule is pinned). SURVIVED = every test passed (the rule is NOT pinned: fix the tests).
// A baseline run of every named test file first proves they pass unmutated. Exit 1 on any SURVIVED / BAD / baseline failure.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { MUTATIONS } from './mutations.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const run = (tests) => { const r = spawnSync(process.execPath, ['--test', ...tests.map((t) => path.join(HERE, 'test', t))], { encoding: 'utf8', timeout: 4 * 60000 }); if (r.error && r.pid) spawnSync('taskkill', ['/F', '/T', '/PID', String(r.pid)]); return r; };   // a mutation that loops forever is killed by the timeout (status null = KILLED)
const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1].split(',') : null;
if (process.argv.includes('--list')) { for (const m of MUTATIONS) console.log(`${m.id}\t${m.file}\t${m.rule}`); process.exit(0); }

const list = MUTATIONS.filter((m) => !only || only.includes(m.id)), results = [];
const allTests = [...new Set(list.flatMap((m) => m.tests))];
for (const t of allTests) { const r = run([t]); if (r.status !== 0) { console.log(`BASELINE FAIL ${t}`); process.exit(1); } }
console.log(`baseline: ${allTests.length} test files pass unmutated`);
for (const m of list) {
  const f = path.join(HERE, m.file), orig = fs.readFileSync(f, 'utf8'), n = orig.split(m.find).length - 1;
  if (n !== 1) { results.push({ id: m.id, res: 'BAD', why: `find occurs ${n} times` }); console.log(`BAD      ${m.id} (find occurs ${n} times in ${m.file})`); continue; }
  let r;
  try { fs.writeFileSync(f, orig.replace(m.find, () => m.replace)); r = run(m.tests); }
  finally { fs.writeFileSync(f, orig); }
  if (fs.readFileSync(f, 'utf8') !== orig) throw new Error(`RESTORE FAILED for ${m.file}`);
  const killed = r.status !== 0; results.push({ id: m.id, res: killed ? 'KILLED' : 'SURVIVED', rule: m.rule });
  console.log(`${killed ? 'KILLED  ' : 'SURVIVED'} ${m.id}  (${m.rule})`);
}
const bad = results.filter((x) => x.res !== 'KILLED');
console.log(`\n${results.length - bad.length}/${results.length} mutations killed${bad.length ? `; NOT killed: ${bad.map((x) => x.id).join(', ')}` : ''}`);
fs.writeFileSync(path.join(HERE, 'mutcheck-result.json'), JSON.stringify(results, null, 1));
process.exit(bad.length ? 1 : 0);
