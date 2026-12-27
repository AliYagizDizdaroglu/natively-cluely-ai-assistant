# E2 report: STT gate one-word partials (branch fix/stt-gate-one-word, not merged)

Status: done. Worktree: C:\Users\sotka\OneDrive\Masaüstü\natively-cluely-ai-assistant\.claude\worktrees\agent-afba832a7e78b6d14. Commit 3210e692 (base fba180aa).

## Change
- interview60.metrics.mjs: unresolved empty finals are split by `MIN_LOST_WORDS = 2` (normWords count, with provenance comment). Below 2 -> `droppedOneWordPartials` (new field on stt and on computeRun output); resolved count unchanged.
- Gate `show`: `0 / 0 (10 resolved within 5 s; 1 one-word partial dropped) / 0` (the clause appears only when dropped > 0; plural handled). No other gate touched.
- Tests: new interview60.metrics.lost.test.ts (4 tests, synthetic text): 1-word partial -> dropped not lost; 2-word -> lost; resolved stays resolved (resolved=1); "uh" (0 content words) -> dropped, not lost; also words of <=2 chars around one content word -> dropped; gate text shows "3 one-word partials dropped". Watched red (3 of 4 failed) before green.
- Non-word partials ("uh", 0 content words) are dropped too (rule is "< 2 content words").

## Calibration (e2-cal.mjs, run over all 154 folders; 27 have any old case)
- The 7 known cases (11-21T16-30-02, 11-22T07-52-57, 11-25T07-51-55 x3, 11-25T08-36-41, 11-25T09-24-10): old 1/1/3/1/1, new 0, dropped equal, word counts all 1.
- 20 runs changed in total (older runs too: e.g. 10-08 b1-smoke 6 -> 0, after6 12 -> 9).
- Multi-word losses kept: 24 across the other runs (word counts listed per run in the script output). The "before" column's 2 real losses: 2026-09-02-before still counts 2 (8 and 7 words); the existing pinned test (m.lostUtterances === 2) passes there.
- Raw re-parse vs module count: 0 mismatches.

## Break check
Threshold set to 1: 7 known cases back to lost (1/1/3/1/1), runs changed 0, kept total 59; new lost test failed 3 of 4. Restored to 2 (verified by grep).

## Gates
- Touched tests: 4/4 pass.
- Full vitest: 196 files passed, 1 failed (interview60.prompts.test.ts: needs dist-electron/electron/llm/promptCapture.js, absent in a worktree; unrelated), 2528 tests passed, 80 skipped.
- root tsc: 0 errors. electron tsc: 6 (pre-existing).

## Concerns
- Real one-word losses (a short real question like "Kubernetes?") would now be hidden from the gate; they stay visible only in the `show` text and droppedOneWordPartials. Evidence: 47/47 dispatched in every measured flight.
- Older runs (e.g. after6, s50l) lose some gate failures retroactively when re-evaluated; stored pass records are unaffected.
- pass-record.mjs does not carry droppedOneWordPartials (not asked).
