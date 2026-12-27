// fix-1119: commit ONLY the 2026-11-19 reflight pass record (+ a hand-written correction addendum) and INDEX.md (HEAD's INDEX plus one
// hand-written 11-19 row) on MAIN's branch, via a temp GIT_INDEX_FILE + commit-tree + update-ref CAS (tooling_commit_shared_index).
// The judge merge regenerates INDEX.md and drops hand-written rows, so HEAD's version is the base. node commit-passes-1119.cjs [--dry]
const { spawnSync } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
const BR = 'refs/heads/fix/coding-style-suffix-all-gemini', EXPECT = 'b2808b668af5f7e0471b0bef683dc1c01beb7110';
const RUN = '2026-11-19T13-08-08-b1-final';
const IDX = 'electron/test/golden/passes/INDEX.md', REC = `electron/test/golden/passes/${RUN}.md`;
const tmpIndex = path.join(os.tmpdir(), `natively-idx-${process.pid}`);
const g = (args, env, input) => { const r = spawnSync('git', args, { cwd: MAIN, encoding: 'utf8', env: { ...process.env, ...(env || {}) }, input }); if (r.status !== 0) { console.log(`git ${args.join(' ')} FAILED: ${r.stderr}`); process.exit(1); } return r.stdout.trim(); };
const head = g(['rev-parse', BR]);
if (head !== EXPECT) { console.log('REFUSED: branch head', head, '!=', EXPECT); process.exit(2); }
const MARK = '## Correction (hand-written, 2026-11-19)';
const ADD = `
${MARK}

The judge merge above pairs answers by log window (dispatch .. next dispatch). RH20's answer was late: both hedge legs failed with 503 "high demand", the fallback won at 7.0 s, and its \`[Answer] full\` line (13:07:25.861Z) landed after RE19's dispatch (13:07:24.180Z; \`answer queue: wait turn=48 behind=47\`). So the export paired RE19 with RH20's answer and left RH20 with no answer ("wrong, no answer was delivered").

Corrected pairs (natively-lab fix-1119/grade-1119/correct-inapp-pairs.cjs -> interview60.judge.pairs.inapp-corrected.json: RE19 gets its own full line 13:07:25.868Z, RH20 gets 13:07:25.861Z), graded by two independent Opus 5.5 graders (memory ABSENT, frozen prompt): **in-app 46 acceptable / 1 weak (RH09) / 0 wrong of 47** — mains 30/31, follow-ups 16/16 — both graders identical. 11-17 baseline: 43/3/1.

Arms (same graders, one at a time): bare 3.5-lite HIGH 27/3/1 of 31 (wrong RE18); bare 3.1-lite LOW 27/4/0 of 31; captured-high 40/3/0 of 43. Qwen live shadow (46 of 47, RE01 busy): raw 13/31/2, after the app's filter chain 42/3/1 (wrong EF06).

Speed: TTFT p90 14.9 s (11-17: 7.0 s). The bare 3.5-lite HIGH arm (none of the fix code) slowed alike: TTFT p50 7.3 s vs 3.9 s on 11-17; Gemini 503 overload. Fix A (mid-answer re-ask) did not fire (no stream died mid-answer); fix B logged the front-leg reason 2 of 2 (503).
`;
let rec = fs.readFileSync(path.join(MAIN, REC), 'utf8');
if (!rec.includes(MARK)) rec = rec.replace(/\s*$/, '\n') + ADD;
const regenerated = fs.readFileSync(path.join(MAIN, IDX), 'utf8');
const row = regenerated.split('\n').find((l) => l.startsWith(`| ${RUN} |`));
if (!row) { console.log('REFUSED: no 11-19 row in the regenerated INDEX'); process.exit(2); }
const cells = row.split(' | ');
const inapp = cells.findIndex((c) => c.startsWith('29/31'));
const arms = cells.findIndex((c) => c.startsWith('gemini-3.1-flash-lite_low not graded'));
if (inapp < 0 || arms < 0) { console.log('REFUSED: in-app or arms cell not found'); process.exit(2); }
cells[inapp] = '46/47 (1 weak RH09, 0 wrong) after correcting the RH20/RE19 pairing (merge reads 45/1/1: RH20 "no answer") — mains 30/31, follow-ups 16/16; descriptive; Qwen live shadow 13/31/2 raw, 42/3/1 after the app filters';
cells[arms] = 'gemini-3.1-flash-lite_low 27/31 · gemini-3.5-flash-lite_captured-high 40/43 · gemini-3.5-flash-lite_high 27/31 (1 wrong)';
const newRow = cells.join(' | ');
let base = g(['show', `${head}:${IDX}`]);
if (!base.endsWith('\n')) base += '\n';
if (base.includes(`| ${RUN} |`)) { console.log('REFUSED: HEAD INDEX already has the 11-19 row'); process.exit(2); }
const content = base + newRow + '\n';
if (process.argv.includes('--dry')) { console.log('row:', newRow); console.log('addendum present after write:', rec.includes(MARK)); process.exit(0); }
fs.writeFileSync(path.join(MAIN, REC), rec);
fs.writeFileSync(path.join(MAIN, IDX), content);
try {
    g(['read-tree', head], { GIT_INDEX_FILE: tmpIndex });
    g(['update-index', '--add', IDX, REC], { GIT_INDEX_FILE: tmpIndex });
    const tree = g(['write-tree'], { GIT_INDEX_FILE: tmpIndex });
    const msg = 'docs(passes): the 2026-11-19 reflight record (fixes A+B+F @b2808b66; in-app 46/47 after the RH20 pairing correction) + its INDEX row\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n';
    const commit = g(['commit-tree', tree, '-p', head], {}, msg);
    g(['update-ref', BR, commit, head]);
    console.log('committed', commit);
    g(['update-index', '--add', IDX, REC]);
    console.log(g(['status', '--short']));
} finally { try { fs.unlinkSync(tmpIndex); } catch {} }
