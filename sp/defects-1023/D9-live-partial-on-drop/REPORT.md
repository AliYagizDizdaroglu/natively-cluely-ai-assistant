# D9 — "router drop mid-answer commits a truncated Live answer" (2026-10-26)

**Verdict: NOT an app defect. Both smoke FAILs were reader artifacts; both readers fixed + calibrated.**

## Item 9 (S-CUE FAIL) — root cause
Smoke run 2026-10-26T05-22-19-b1-smoke, turn 22, natively_debug.log:
- 2271 dispatch turn=22 (router up) -> Live decided (row 5) and started streaming
- 2286 [Drill] router-drop; 2287 session close (+90 ms)
- 2288-2291 the Live text so far (7 words) closed: `[Answer] full` + `[RouterAnswer] kind=live`
- 2322-2323 the pipeline's 86-word answer appended: `[Answer] full` + `[RouterAnswer] kind=appended`
- 2324 `[Router] turn=22 route=invalid reason=incomplete-after-show shown=live`

This is spec case C (routerArbiter.ts `pumpLive` -> `checkCompleted(..., shown=true)` fails -> `append()`): the cut Live
text stays, and the full pipeline answer is appended with the "(full answer)" label. The user got the full answer.
The checker (check-smoke-cues.mjs) expected one cue line per `[Answer] full`, but an appended turn logs two full lines
(Live partial + pipeline) for one pipeline cue line -> 50 vs 49.

Fix (lab): expected cue lines = real - router-appended + superseded. Calibration calib-cue-smoke-v5.mjs: 24 old cases
+ 3 router cases; `router-appended` FAILED before the fix, all 27 pass after. Real run: CUE SMOKE CLEAN (49/49).

## Reader check (S-H FAIL "turn 21 unanswered") — root cause
- 2111 `[Router] turn=21 route=invalid reason=no-router-turn shown=pipeline` (answered by the pipeline)
- 2116 `[Router] turn=21 route=hard reason=dup shown=-` (a late duplicate router turn's own line)
read-smoke-b1.mjs keyed turn lines by id; the later dup line overwrote the decision line. Fix: decision lines exclude
` reason=(dup|unpaired) `. Self-test case 'late dup line after the answer' FAILED before, passes after. Real run: S-H
PASS (49 turn lines, unanswered 0).

## Observations (not fixed)
- UX: the 7-word cut Live fragment stays on screen above the "(full answer)". By design (spec case C); a user decision
  whether a cut fragment should be replaced instead.
- Turn 22 was detector difficulty=hard yet Live answered it -> evidence for queue item 5 (HARD answered by Live).
- The re-read's OBS FAIL = invocation artifact (observe log not passed); the launcher's own read had OBS PASS.

## Opus review: APPROVED WITH FIXES (applied)
- The S-H fix cannot hide a real unanswered turn, because a dup line always reads `shown=-`.
- Applied: an appended turn whose Live text was EMPTY logs no Live full line. The checker now subtracts only appended
  turns whose live capture has words > 0. Two new calibration cases: the missing-cue one was a false CLEAN before
  the fix. Calibration is now 29/29; the real run is still CLEAN (49/49).
- Note: "turn lines" and the S-R1/S-R2 tally no longer count dup lines, which used to read `hard/-`. So the 49 is not
  comparable with earlier smoke readings, and both are reported-only rows.
- Same bug 1 also exists in smalltalk/read-st25.mjs:34-35. It is unused now, so fix it only if it is reused. The
  pre-v5 sp/check-smoke-cues.mjs lacks the append rule; do not use it on router runs. score-b1.mjs,
  score-rd.mjs and router-hour-read.mjs are immune to both bugs.
- The S-H turn (21, dup) and the appended turn (22) are separate turns.

Backups: bundle-1\smoke\read-smoke-b1.bak-1026.mjs, bundle-1\check-smoke-cues.bak-1026.mjs. Diffs: this folder.
