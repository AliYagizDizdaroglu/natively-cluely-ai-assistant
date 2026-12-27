// fix-1122: commit ONLY the 2026-11-22 flight pass record (+ hand-written addendum) and INDEX.md (HEAD's INDEX + one hand-filled row) on
// MAIN's branch via a temp GIT_INDEX_FILE + commit-tree + update-ref CAS (tooling_commit_shared_index). node commit-passes-1121.cjs [--dry]
const { spawnSync } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
const BR = 'refs/heads/fix/coding-style-suffix-all-gemini', EXPECT = '2105a1cf7e9dfb010af70f277b69471dd6b4e695';
const RUN = '2026-11-22T07-52-57-b1-final';
const IDX = 'electron/test/golden/passes/INDEX.md', REC = `electron/test/golden/passes/${RUN}.md`;
const tmpIndex = path.join(os.tmpdir(), `natively-idx-${process.pid}`);
const g = (args, env, input) => { const r = spawnSync('git', args, { cwd: MAIN, encoding: 'utf8', env: { ...process.env, ...(env || {}) }, input }); if (r.status !== 0) { console.log(`git ${args.join(' ')} FAILED: ${r.stderr}`); process.exit(1); } return r.stdout.trim(); };
const head = g(['rev-parse', BR]);
if (head !== EXPECT) { console.log('REFUSED: branch head', head, '!=', EXPECT); process.exit(2); }
const MARK = '## Arms and comparison (hand-written, 2026-11-22)';
const ADD = `
${MARK}

Flight of the Live backtick fix (2105a1cf) against the 11-21 flight (0bc03025, the "before"). Seven Opus 5.5 graders, one at a time, memory ABSENT, frozen prompt.

- In-app: g1 41/6/0, g2 41/6/0 (same six). 11-21: 43/4/0 and 42/4/1. Mains 29/31, follow-ups 12/16.
- NEW defect, 3 of 6 misses: an invented section header at the start of the spoken answer (RH06 \`__spoken answer__\`, RH08 and RH09 \`__SPOKEN ANSWER__\`), delivery 0. The model writes it after the \`__CUES__\` block; the unknown-marker stripper matches only \`__[A-Z][A-Z0-9_]*__\` (no space, no lowercase). First in-app occurrence in any b1 run; the captured-high arm has it 3 times, the bare HIGH arm once (\`__AS_SPOKEN__\`).
- Other misses: RH10, RH14 content; RE18 correct but flags read aloud (delivery 0). RE18 has 0 backticks now: the backtick part of the fix holds; the spoken-command part is a prompt question.
- Arms: bare 3.5-lite HIGH 27/4/0 of 31 (11-21 28/3/0); bare 3.1-lite LOW 25/6/0 (30/1/0); captured-high 37/7/0 of 44 (40/3/0). Qwen live shadow 47 of 47: raw 12/34/1 (14/27/3), after the app's filter chain 39/8/0 (35/4/5); head-to-head cleaned Qwen vs in-app 5 / 7.
- Speed: TTFT p90 7.0 s (6.4 s). Hedge wins 49: 3.5-lite 25 / 3.1-lite 24, p50 5326 / p90 6508 ms (11-21: 2935 / 5952). Six 3.5-lite 503s before the first token, all won by 3.1-lite (3.9-6.6 s).
- Backticks: 0 in every arm; 22 Live-shown answers, 0 Live texts with a backtick (the fix was not exercised: no backtick was produced).
- STT gate FAIL: 1 lost utterance = a 1-word partial between items (no question lost); 29 empty-after-partial finals resolved within 5 s (11-21: 1). Length gate FAIL: RH09 162 words (the header-leak answer).
`;
let rec = fs.readFileSync(path.join(MAIN, REC), 'utf8');
if (!rec.includes(MARK)) rec = rec.replace(/\s*$/, '\n') + ADD;
const regenerated = fs.readFileSync(path.join(MAIN, IDX), 'utf8');
const row = regenerated.split('\n').find((l) => l.startsWith(`| ${RUN} |`));
if (!row) { console.log('REFUSED: no 11-22 row in the regenerated INDEX'); process.exit(2); }
const cells = row.split(' | ');
const inapp = cells.findIndex((c) => c.startsWith('29/31 (2 weak'));
const arms = cells.findIndex((c) => c.startsWith('gemini-3.1-flash-lite_low not graded'));
if (inapp < 0 || arms < 0) { console.log('REFUSED: in-app or arms cell not found'); process.exit(2); }
cells[inapp] = '41/47 (6 weak: RH06 RH08 RH09 header leak, RH10 RH14 content, RE18 flags; 0 wrong; 2nd grader 41/6/0) — mains 29/31, follow-ups 12/16; descriptive; Qwen live shadow 12/34/1 raw, 39/8/0 after the app filters';
cells[arms] = 'gemini-3.1-flash-lite_low 25/31 · gemini-3.5-flash-lite_captured-high 37/44 · gemini-3.5-flash-lite_high 27/31';
const newRow = cells.join(' | ');
let base = g(['show', `${head}:${IDX}`]);
if (!base.endsWith('\n')) base += '\n';
if (base.includes(`| ${RUN} |`)) { console.log('REFUSED: HEAD INDEX already has the 11-22 row'); process.exit(2); }
const content = base + newRow + '\n';
if (process.argv.includes('--dry')) { console.log('row:', newRow); console.log('regenerated rows lost vs HEAD:', base.split('\n').filter((l) => l.startsWith('| 20') && !regenerated.includes(l)).length); process.exit(0); }
fs.writeFileSync(path.join(MAIN, REC), rec);
fs.writeFileSync(path.join(MAIN, IDX), content);
try {
    g(['read-tree', head], { GIT_INDEX_FILE: tmpIndex });
    g(['update-index', '--add', IDX, REC], { GIT_INDEX_FILE: tmpIndex });
    const tree = g(['write-tree'], { GIT_INDEX_FILE: tmpIndex });
    const msg = 'docs(passes): the 2026-11-22 flight record (Live backtick fix @2105a1cf; in-app 41/47, TTFT p90 7.0 s) + its INDEX row\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n';
    const commit = g(['commit-tree', tree, '-p', head], {}, msg);
    g(['update-ref', BR, commit, head]);
    console.log('committed', commit);
    g(['update-index', '--add', IDX, REC]);
    console.log(g(['status', '--short', '--', 'electron/test/golden/passes']));
} finally { try { fs.unlinkSync(tmpIndex); } catch {} }
