// Known-answer tests for the Opus code-review fixes (2026-10-21): F1 grade distribution with an ungraded EARLY row in S must not throw;
// F2 start statistics stay finite; F4 chain-r2 refuses a system file / run-app whose sha12 is not the registered one. Offline, synthetic only.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const R = [];
const ck = (n, c) => { R.push(!!c); console.log(`${c ? 'OK  ' : 'FAIL'} ${n}`); };
const S = await import('./score-live.mjs');
const g = (c, o) => ({ correctness: c, on_topic: o, delivery: 1 });
// F1: S = [A, B]; B is an EARLY row with no grades
let threw = false, out;
try { out = S.gradeDist(['A', 'B'], { A: [g(2, 2), g(2, 2)] }); } catch (e) { threw = true; }
ck('F1 gradeDist exists and does not throw on an ungraded early id', typeof S.gradeDist === 'function' && !threw);
ck('F1 counts the graded id and the early id', out && out.acceptable === 1 && out.early === 1);
// F2: finite start stats over answered rows; early ids listed
const st = typeof S.startStats === 'function' ? S.startStats(['A', 'B'], { A: { startMs: 500 }, B: { startMs: Infinity, early: true } }) : null;
ck('F2 startStats p50 is finite and early ids are listed', st && Number.isFinite(st.p50) && st.p50 === 500 && JSON.stringify(st.earlyIds) === '["B"]');
// F4: chain-r2 refuses a drifted system file
const C = await import('./chain-r2.mjs');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'chr2-'));
const runs = path.join(tmp, 'runs'), app = path.join(tmp, 'app'), outd = path.join(tmp, 'out');
for (const d of [runs, app, outd]) fs.mkdirSync(d);
fs.writeFileSync(path.join(app, 'app-system.B0.txt'), 'drifted'); fs.writeFileSync(path.join(app, 'app-system.L1.txt'), 'drifted');
let spawned = 0;
const code = await C.main({ runsDir: runs, outDir: outd, appDir: app, spawnFn: () => { spawned++; return { pid: 0, on: () => {} }; } });
ck('F4 chain-r2 refuses drifted system files before spawning', code === 2 && spawned === 0);
fs.rmSync(tmp, { recursive: true, force: true });
const ok = R.every(Boolean); console.log(`${ok ? 'REVIEW-FIXES PASS' : 'REVIEW-FIXES FAIL'}: ${R.filter(Boolean).length}/${R.length}`); process.exit(ok ? 0 : 1);
