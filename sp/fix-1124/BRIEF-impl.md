# Brief: finish the not-a-question early-rescue fix (2026-11-24)

Work ONLY in the existing worktree `C:\Users\sotka\OneDrive\Masaüstü\natively-cluely-ai-assistant\.claude\worktrees\rescue-before-verdict` (branch `fix/rescue-before-verdict`, head 1d7e6e2b, base 31d76f3d). Commit there with the trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Never `git add -A`, never `git stash`, never push, never touch MAIN's checkout, never start the app, never read/print `.env` or credential files, never print transcript/answer/prompt text from logs or fixtures (print counts, ids, timings, masked shapes only). Do not dispatch subagents.

Read first: `C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\fix-1124\REVIEW-rescue-early.md` (the independent review; findings are numbered) and `electron/services/interviewerTurn.ts` (+ its rescue tests and fixtures).

## Task R1 (review finding 2, 3, 5 + missing tests) — test first
1. When the early path in `detected()` does NOT revive (any gate fails) and the turn is declined, clear `t.stalePositive` so a later verdict cannot reuse a positive already rejected. Also clear it when it is consumed by a revive.
2. Fix the comments at the `stalePositive` field and in `rescue()` so they state the real condition (an open, undetected, not-declined turn with finals — which includes a turn that was declined and then continued? check and describe exactly).
3. The revived log line in `electron/main.ts` gets the positive's age: `ageMs=<verdict at - positive at>`. That needs `DetectedOutcome` for 'revived' to carry it (optional field, like `shared`).
4. Tests (each must fail against a deliberately broken version; state which mutation you used for each):
   a. decline-then-continue: early positive, verdict "no" with gates failing (declined), turn continues with an unterminated final, second "no" verdict -> NOT revived (fails before step 1).
   b. revive flag off, rescue on: early shape -> still declined/closed (documents current behaviour).
   c. exact 20 000 ms boundary (revives at 20 000, not at 20 001).
   d. a turn closed by the candidate speaking after an early positive: nothing revived, nothing leaks to the next turn.
   e. a same-topic lead-in followed by its real question (see R2): exactly one answer, after the question.

## Task R2 (review finding 1): the turn's OWN words must read as a question — test first
Today both rescue paths (early in `detected()`, backward in `rescue()`) decide only from: within 20 s, last final not ending "."/"!", >= 2 topic words shared with the positive's text. The positive's text is the PREVIOUS answered question (stale-mark), so the gate measures topic overlap, not whether this turn asks something.
Add one shared gate `ownQuestionCue(finals)` used by BOTH paths: the turn's joined finals contain a "?" OR an interrogative/request cue as a whole word/phrase: what, how, why, when, where, which, who, whose, can you, could you, would you, will you, do you, did you, does, is it, are you, have you, tell me, walk me, describe, explain, compare, give me. Search the repo first (QuestionDetector, ChipDeduper, questionReconcile, FRAME_WORDS) and REUSE an existing question-cue list if one fits; otherwise put the list next to RESCUE_* with a one-line provenance comment. Keep it a pure function, unit-tested on its own (positive and negative cases).
Tests: the reviewer's two synthetic cases (same-topic lead-in ending "," and same-topic acknowledgement ending ",") are NOT revived on either path; RH19 fixtures (`turn-rescue-RH19-early.json` and the older RH19 fixture) still give exactly 1 answer.

## Replay gate (required before you report DONE)
Write a throwaway scan in `C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\fix-1124\scan-rescue.mjs` (NOT in the repo) over every `natively_debug.log*` under the interview60 run folders (`electron/test/golden/interview60.runs/*` in MAIN `C:\Users\sotka\OneDrive\Masaüstü\natively-cluely-ai-assistant`, read-only) for: a whisper stale-mark positive followed within 20 s by a not-a-question decline on an open turn (the early shape) AND the backward shape (decline then stale-mark within 20 s). For each hit print: run folder, item id if derivable, gap ms, finals count, ownQuestionCue true/false, shared topic words count, and the decision before vs after your change. Print NO transcript text. Expected: the 4 RH19 hits (11-04, 11-09, 11-10, 11-23) revive; the 10-29 fragment declines; report every other hit. Save output to `fix-1124\scan-rescue.out.txt`.

## Gates to report
- `npx vitest run electron/services/interviewerTurn` (all turn suites) and then the full `npx vitest run` from the worktree: counts before/after.
- `npx tsc --noEmit -p electron/tsconfig.json`: must stay at the same 6 pre-existing errors; root `npx tsc --noEmit`: 0.
Write your full report to `C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\fix-1124\REPORT-impl.md` and return only: status (DONE / DONE_WITH_CONCERNS / BLOCKED), commit shas, one-line test summary, scan summary (hits / revived / declined), concerns.
