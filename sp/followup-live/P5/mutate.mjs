// Mutation check: break one rule of counter.mjs at a time, run test.mjs against the mutant, require >= 1 failing case.
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
const dir = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/followup-live/P5';
const src = fs.readFileSync(dir + '/counter.mjs', 'utf8');
const muts = [
  ['drop the appended rule', "if (PE.appended) push('prev-appended');", ''],
  ['drop prev-missing', "if (!opts.skipFirst) push('prev-missing');", ""],
  ['drop the late test (dup before q / negative first ms)', "if (lateCond) push('prev-undispatched-late');", ''],
  ['spoke counts "hard" lines', 'const spokenRt = (r) => r.words > 0 && r.route !== \'hard\';', 'const spokenRt = (r) => r.words > 0;'],
  ['drop router-change', "if (chg.length) push('router-change', { drill: chg.every((c) => c.drill) });", ''],
  ['drill closes not flagged', 'c.drill = o.drills.some', 'c.drill = false && o.drills.some'],
  ['drop prev-unshown cascade', "if (unshownRow && (PE.spoke || dupP)) push('prev-unshown');", ''],
  ['gap windows include non-gapped turns (gap requirement dropped)', 'filter((k) => gapped[k]);', 'filter((k) => k > 0);'],
  ['stale=yes closes count', "if (m[2] === 'no') o.changes", "if (true) o.changes"],
];
let bad = 0;
for (const [name, a, b] of muts) {
  if (!src.includes(a)) { console.log('MUTATION TARGET NOT FOUND: ' + name); bad++; continue; }
  const out = dir + '/mutant.tmp.mjs';
  fs.writeFileSync(out, src.replace(a, b));
  const r = spawnSync('node', [dir + '/test.mjs', out], { encoding: 'utf8' });
  const m = /(\d+) passed, (\d+) failed/.exec(r.stdout);
  const failed = [...r.stdout.matchAll(/^  FAIL (.*?)  ->/gm)].map((x) => x[1]);
  console.log(`${failed.length ? 'KILLED  ' : 'SURVIVED'} | ${name} | ${m ? m[0] : 'no summary'}${failed.length ? ' | e.g. ' + failed[0] : ''}`);
  if (!failed.length) bad++;
}
fs.rmSync(dir + '/mutant.tmp.mjs', { force: true });
console.log(bad ? `${bad} mutation(s) not killed` : 'all mutations killed');
process.exit(bad ? 1 : 0);
