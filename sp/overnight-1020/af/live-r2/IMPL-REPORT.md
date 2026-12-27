# IMPL-REPORT: amendment S5-live-r2 section 9 (T1-T6)

Amendment sha256 verified before anything: 1b7c26a8d98bd233fe6a45aa66274cc9529bf5be93766c02901225a882b6ae70 (equal). No model, key, grader, run-app or chain-r2 real run. Only ids, counts and shas are printed.
Originals untouched: sha12 of af\live\*.mjs, af\bench\rl.mjs and et-relcheck\run-app.mjs recorded before (`_orig-shas.before.txt`) and after (`_orig-shas.after.txt`): identical. run-app.mjs 4359bb7e8824, rl.mjs b682850c731e.

## Files and sha12 (OV\af\live-r2)
| Task | File | Made from | sha12 |
|---|---|---|---|
| T1 | score-live.mjs | byte copy of 7e350c40ecc1, then C1, C2, C4 (+ `to` per row, `--dir`/`--names` flags) | d1123612cafa |
| T2 | bars-live.mjs | byte copy of 4acfb62fc4b8, then C3 (+ LG7, LG8) | 691d645da479 |
| T3 | cal-live-r2.mjs | byte copy of 9491c73c39a0, then KA1-KA10 + 2 extra checks, `--old` flag | 399aa832f0ce |
| T4 | cal-to.mjs | new | 449bab9f5e92 |
| T5 | chain-r2.mjs | chain.mjs 1f5801361b71 + (a)-(d) | d75b77feb609 |
| T5 | test-chain-r2.mjs (its offline test) | new | a77cffa3e663 |
| T6 | grade\launch-grader-b1.mjs | byte copy | be54e05428c9 (equal to the original) |
| T6 | grade\b1-grader-dispatch.txt | byte copy | adf1458dd947 (equal to the original) |
Evidence files beside them: fail-before.cal-live-r2.old.txt, pass-after.cal-live-r2.txt, cal-to.out.txt, fail-before.test-chain-r2.txt, pass-after.test-chain-r2.txt.

## T3 / KA tests (fail-before = `node cal-live-r2.mjs --old`, which runs the whole file against the ORIGINAL af\live copies; pass-after = `node cal-live-r2.mjs`)
Old copies: 23 OK, 11 FAIL of 34 (exit 1). New copies: 34 of 34 (exit 0).
Existing checks: cal-live.mjs has 22 checks, not the 15 the amendment says. All 22 pass in the old run and in the new run. One of them was edited (the only change to an existing check): "synthetic pass ... all 6 bars" now expects 8 bars (LG7 and LG8 are new bars); in `--old` mode it still expects 6. The original cal-live.mjs still prints CAL-LIVE PASS: 22 checks.

| Test | Before (old copies) | After (new copies) |
|---|---|---|
| KA1 | FAIL: refuses, problems 1 [C18] | PASS: problems 0; normal-close incomplete [C18] |
| KA2 (R) | PASS: refuses [C18] | PASS: refuses, problems 1 [C18] |
| KA3 | FAIL: problems 0 (B0 accepted) | PASS: problems 1 (systemSha12) |
| KA4 | FAIL: early ids B0 [] L1 [] (no field) | PASS: early ids B0 [] L1 [RH14] |
| KA5 | FAIL: in S false; acceptable over S (n 19) B0 19 L1 19 | PASS: in S true; acceptable over S (n 20) B0 20 L1 19; LB1 true |
| KA6 | FAIL: LG7 present false | PASS: 0/2 -> LG7 FAIL (verdict FAIL); 0/1 -> LG7 PASS (verdict PASS) |
| KA7 | FAIL: LG8 present false | PASS: 0/2 -> LG8 FAIL; 0/1 -> LG8 PASS |
| KA8 | FAIL: row early undefined, startMs null, LB3 n undefined | PASS: early true, startMs Infinity, LB3 n 19, LB4 with 1 early true (no NaN), with 11 of 20 early false (L1 Infinity) |
| KA9 | FAIL: export ids B0 16 L1 21, RH14 in L1 export true (old run needed C18 patched complete in the temp copy to reach its export) | PASS: export ids B0 16 L1 20, RH14 in L1 export false (real VOID L1, temp dir deleted) |
| KA10 | FAIL: early undefined, cls NONE | PASS: early true, cls NONE |
| tally keys (synthetic) | FAIL: no tallyArm; RLall, RLS, spikeRestateS in the source | PASS: 17 keys, the three RL keys absent; TOS, TOall, earlyEnd, retriedChains present |
| extra: row.to | FAIL: to undefined | PASS: to true / false |
Tally: KA1, KA3-KA10 = 9 fail-before / 9 pass-after; KA2 (R) refuses before and after; tally keys 1/1; extra 1/1. Total F->P = 11 of 11.
On the VOID pair only refusals, early ids and export ids were printed (RC8): the old CLI runs are executed as child processes whose stdout is discarded except `REFUSED:` lines.

## T4 / G-TO (`node cal-to.mjs`, offline, not tuned) : VERDICT PASS (exit 0)
Inputs pinned and printed: rl.mjs b682850c731e; b1-final router-live 59485e1b45cb (entry [17] = RE18); spike-live runs B0-r1 67f8e293ad6d, T-r1 d32d6b5db643, B0-r2 266cb0fdcfdf, T-r2 d413735f4d88; b1t answers 126.
- K1 PASS, K2 PASS, K3 PASS (RE18).
- K4 PASS: flags exactly [B0-r1:RE18].
- K5 PASS: eligible 57, flagged 57, recall 100.0%. LEAD is not exported by rl.mjs, so cal-to.mjs carries a copy of its list.
- K6: 0 flags of 126 (limit 2). The hand check by a fresh Opus session has nothing to review (no flag ids); a flag count of 0 cannot be hand-rejected.
- K7 PASS: with `f[0] === 'to'` forced false in a temp copy, K1 FAIL, K3 FAIL, K4 FAIL (flags []), K5 recall 0.0%.

## T5
Fail-before: test-chain-r2.mjs against the unchanged byte copy: FAIL (no entry guard). The unchanged chain.mjs runs the real chain at import time, so the test refuses to import it (nothing was spawned). Pass-after: 10 of 10 (dummy `af-dummyr2.json` refuses with 0 spawns and no pid file; `af-B0r2.json` and `af-L1r2.answers.json` refuse; names/flags/cwd/system files/out dir; B0 non-zero exit means L1 is not started). Nothing was written to et-relcheck\runs.

## Concerns for the controller
1. Literal glob vs the registered dry run: the dry runs are named `af-dryr2` / `af-dryr2L`, and `af-dryr2.json` matches `af-*r2.*`. Taken literally, (d) would refuse the Live run after the registered dry run. chain-r2.mjs exempts `af-dryr2.*` only (documented in its header and tested); everything else matching `af-*r2.*` refuses. The amendment text needs the same exemption, or the dry run needs another name.
2. The amendment says cal-live.mjs has 15 checks; it has 22.
3. K6 has 0 flags, so no hand check is needed; the amendment's wording assumes up to 2.
4. T1 gained two flags the amendment does not name, `--dir <root>` and `--names <B0>,<L1>`, to run the real CLI on a temp copy of the VOID pair (KA9). Defaults are the registered paths and names. T1 also adds `row.to` and exports `integrityProblems`, `earlyEnd`, `tallyArm`.
5. LG8 counts TO over each arm's EASY-routed answers with an answer (early rows excluded), not only those that have a grade; an ungraded answer already FAILs LB1.
6. A normal-close incomplete session is printed by the CLI (`integrity ok; normal-close incomplete sessions: ...`) and no longer refuses. A chain with no session at all is a new problem (not in the amendment's list, same fail-early intent).
7. Not covered: `--score` and `--rows` of the new score-live were only syntax-checked and exercised through `--export` (no af-*r2 data exists); the Opus review of the C1-C4 diff, chain-r2.mjs, cal-to.mjs and cal-live-r2.mjs has not run.

## Post-review shas (2026-10-21 05:00, after fixes F1-F5; Opus re-review APPROVED)
- score-live.mjs 227794e9f439
- bars-live.mjs 691d645da479
- cal-live-r2.mjs 399aa832f0ce
- cal-to.mjs 41eebc4ef69f
- chain-r2.mjs f92e9f136506
- test-chain-r2.mjs a77cffa3e663
- test-review-fixes.mjs 22aa3bf066ac
- grade/launch-grader-b1.mjs be54e05428c9
- grade/b1-grader-dispatch.txt adf1458dd947
- cal-to.out.txt 8bdf541d2d17
