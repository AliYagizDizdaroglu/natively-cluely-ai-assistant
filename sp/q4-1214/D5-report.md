# D5 - lost-utterance gate: a corrected one-word onset is not a loss (2026-12-14)

Branch fix/stt-gate-onset, commit 16c45ad0 (not pushed, not merged).

## Rule chosen
In `resolvedBy` (electron/test/golden/interview60.metrics.mjs): if the interim has exactly ONE whitespace-separated word and any non-empty final exists within 5 s after the empty final, the event is resolved, with zero word overlap needed. Everything else falls through to the old overlap logic unchanged.
Why the single-word rule: it expresses all three requirements without play-window data (the metric function sees only the debug log there). A word count on the raw interim text is used, not normWords, because normWords drops words of 2 chars or fewer.

## Test that failed first
New describe block "lostUtterances: a one-word onset interim followed by an empty final" in interview60.metrics.test.ts (3 cases: onset resolved; 4-word interim with a non-matching final stays lost; 1-word interim with no final within 5 s stays lost).
On the old code: `x 1 word interim, empty final, a different non-empty final 0.8 s later: resolved -> expected 1 to be +0`. The other 2 cases passed on the old code (they pin the unchanged behaviour).
After the fix: 49 passed, 4 skipped, 0 failed in the whole file.

## OLD vs NEW (computeRun over every run folder; wt-guard, wt-llama, main)
| run | OLD | NEW |
|---|---|---|
| wt-guard 12-13 11-54-23 f2 | 1 | 0 |
| wt-guard 12-13 16-56-38 f2 | 1 | 0 |
| wt-llama 12-13 09-54-50 q4-1210 | 0 | 0 |
| wt-llama 12-13 13-59-30 f3-drill | 1 | 0 |
| main 11-11 00-07-51 b1-smoke (RE16) | 1 | 1 |
| main 10-06 01-12-56 eq | 3 | 2 |
| main 10-12 06-19-43 st25-smoke | 1 | 1 |
| main 11-25 07-51-55 / 08-36-41 / 09-24-10 | 3 / 1 / 1 | 0 / 0 / 0 |
| main 10-08 b1-smoke | 6 | 0 |
| main 10-06 router-smoke x2 | 2 / 1 | 0 / 0 |
| main 10-29, 11-21 smoke, 11-22 final | 1 each | 0 each |
Full per-run output: scratchpad out.txt (lost-compare.mjs). 60 run folders, 0 errors.

Totals:
- Scope of the D1 history (wt-* plus main runs from 2026-10-06 on): OLD 25 -> NEW 4.
- All 60 folders including 09-02..10-02 runs: OLD 62 -> NEW 31 (after6 flap 12 -> 11, h40d 3 -> 3, etc.).

## Surprising / not exactly the expectation (NEW is 4, not 1)
The 3 non-RE16 survivors are not the onset shape the fix targets, so I left them alone rather than tune:
- 10-06 eq (2 left) and 10-12 st25 (1 left): from a numbers-only look (diag.mjs, which does not apply the timeline window, so it is indicative) these include 1-word interims with NO non-empty final within 5 s (rule 3 control case: still lost by design) and a 4-word interim with a non-overlapping final.
- Whether those are real losses or a different artefact was not investigated.
- 11-11 RE16 stays lost (1 -> 1), consistent with its 4-word interim.
- D1's 21-event list says router-smoke 10-06, not eq 10-06; the eq run's 3 OLD events were not in D1's table, so D1's "21 of 22" is a slightly different population than this scan.
- The pre-10-06 runs keep many real/other counts (after6 flap 11, etc.); the fix does not claim anything about those.

## Not shown
- No live flight; metrics-only change. No transcript text printed or recorded here.
- The one-word rule also resolves a 1-word interim followed by any unrelated non-empty final within 5 s (e.g. a genuine loss followed by the next utterance). Accepted ceiling per D1; the multi-word RE16 class is still caught.

## Round 2 (after the Opus review, APPROVED)
- Edge tests added: final at +5000 ms resolved, +5001 ms lost, 2-word no-overlap interim lost. All 3 passed on the existing code (they only pin it).
- Flap guard: the 1-word rule skips a resolving final if a `Closed` or `Reconnecting in` line lies between the interim and that final; the old overlap logic then decides. `emptyAfterPartial` now carries `interimAt`. Test "a close between the interim and the resolving final voids the one-word rule" FAILED first (`expected +0 to be 1`), passes now.
- Code comment reworded: dropped the "21/22" count and the "socket flap" claim about RE16 (the review found 0 closes in that run).
- Suite: 53 passed, 4 skipped.
- Scan, old = 16c45ad0~1 vs new = this commit: SCOPE (wt-* + main since 10-06) 25 -> 4; ALL 60 folders 62 -> 31. Per-run rows identical to round 1. Guard changed 0 historic results, as the reviewer predicted.
- Review findings 1 (RE16 probably an artifact) and 2 (long-clip first finals past 5 s) are left for the user; not touched.
