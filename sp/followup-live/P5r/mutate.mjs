// Mutation check for P5r: break one rule of counter.mjs at a time (every occurrence), run test.mjs against the mutant, require >= 1 failing case.
// P5's 9 one-rule mutants except "drop prev-missing" (retired, rev10), plus the P5r mutants of rev10 section 6.
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
const dir = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/followup-live/P5r';
const src = fs.readFileSync(dir + '/counter.mjs', 'utf8');
const ERR = "if (!opts.noA && !D[0].mf) throw";
const muts = [
  // ---- P5's mutants (prev-missing retired)
  ['P5: drop the appended rule', [["if (PE.appended) push('prev-appended');", '']]],
  ['P5: drop the late test (dup before q / negative first ms)', [["if (lateCond) push('prev-undispatched-late');", '']]],
  ['P5: spoke counts "hard" lines', [["const spokenRt = (r) => r.words > 0 && r.route !== 'hard';", 'const spokenRt = (r) => r.words > 0;']]],
  ['P5: drop router-change', [["if (chg.length) push('router-change', { drill: chg.every((c) => c.drill) });", '']]],
  ['P5: drill closes not flagged', [['c.drill = o.drills.some', 'c.drill = false && o.drills.some']]],
  ['P5: drop prev-unshown cascade', [["if (unshownRow && (PE.spoke || dupP)) push('prev-unshown');", '']]],
  ['P5: gap windows include non-gapped turns (gap requirement dropped)', [['filter((k) => gapped[k]);', 'filter((k) => k > 0);']]],
  ['P5: stale=yes closes count', [["if (m[2] === 'no') o.changes", 'if (true) o.changes']]],
  // ---- P5r (a)
  ['(a) dropped (first dispatch blocks again)', [['const mf = t.mf && !opts.noA;', 'const mf = false;'], [ERR, 'if (false) throw']]],
  ['(a) meeting-first = first dispatch of the LOG, not of each meeting', [['pendingMeet = Date.parse(m[1]); continue;', 'if (!o.disp.length) pendingMeet = Date.parse(m[1]); continue;']]],
  ['(a) meeting-first also skips prev-undispatched', [["push('prev-undispatched'); // MF", "{} // MF"]]],
  ['(a) meeting-first also skips prev-undispatched-late', [["if (lateCond) push('prev-undispatched-late'); // MF", '// MF']]],
  ['(a) meeting-first also skips stray-output', [["push('stray-output'); // MF", "{} // MF"]]],
  ['(a) exemption also applied to the meeting\'s second dispatch', [['const mf = t.mf && !opts.noA;', 'const mf = (t.mf && !opts.noA) || (k > 0 && D[k - 1].mf);'], ['const ms = t.meetStart;', 'const ms = t.meetStart ?? D[k - 1].meetStart;']]],
  ['(a) meeting-first window ignores the meeting start (lower bound dropped)', [['r.ts > ms && r.ts <= t.at', 'r.ts <= t.at']]],
  ['(a) no error without a Starting Meeting line', [[ERR, 'if (false) throw']]],
  // ---- P5r (b)
  ['(b) threshold 7', [['const MIN_WORDS = 8;', 'const MIN_WORDS = 7;']]],
  ['(b) threshold 9', [['const MIN_WORDS = 8;', 'const MIN_WORDS = 9;']]],
  ['(b) applied to P*\'s dup lines (rev10)', [['const dupP = dupsOf(Pk.id).some(spokenRt);', 'const dupP = dupsOf(Pk.id).some((r) => spokenRt(r) && r.words >= MIN_WORDS);']]],
  ['(b) applied to prev-undispatched and stray-output (spoke needs >= MIN_WORDS)', [["const spokenRt = (r) => r.words > 0 && r.route !== 'hard';", "const spokenRt = (r) => r.words >= MIN_WORDS && r.route !== 'hard';"]]],
  ['(b) P5\'s >= 2 lower rule kept (no (b))', [['return up ? w >= 1 : w >= MIN_WORDS;', 'return w >= (up ? 1 : 2);']]],
  ['(b) upper also requires >= MIN_WORDS', [['return up ? w >= 1 : w >= MIN_WORDS;', 'return w >= MIN_WORDS;']]],
  ['(b) simulated row-5 parent always answered (P5 rule)', [['if (row === 5) return w >= MIN_WORDS;', 'if (row === 5) return true;']]],
  ['(b) row-3 / hard parent can be answered', [["if (row === 3 || d.route === 'hard') return false;\n  if (row === 5)", 'if (row === 5)']]],
];
let bad = 0;
const lines = [];
for (const [name, reps] of muts) {
  let s = src, missing = false;
  for (const [a, b] of reps) { if (!s.includes(a)) { missing = true; break; } s = s.split(a).join(b); }
  if (missing) { lines.push('MUTATION TARGET NOT FOUND: ' + name); bad++; continue; }
  const out = dir + '/mutant.tmp.mjs';
  fs.writeFileSync(out, s);
  const r = spawnSync('node', [dir + '/test.mjs', out], { encoding: 'utf8' });
  const m = /(\d+) passed, (\d+) failed/.exec(r.stdout);
  const failed = [...r.stdout.matchAll(/^  FAIL (.*?)  ->/gm)].map((x) => x[1]);
  lines.push(`${failed.length ? 'KILLED  ' : 'SURVIVED'} | ${name} | ${m ? m[0] : 'no summary'}${failed.length ? ' | e.g. ' + failed[0].slice(0, 70) : ''}`);
  if (!failed.length) bad++;
}
fs.rmSync(dir + '/mutant.tmp.mjs', { force: true });
lines.push(bad ? `${bad} mutation(s) not killed` : `all ${muts.length} mutations killed`);
console.log(lines.join('\n'));
process.exit(bad ? 1 : 0);
