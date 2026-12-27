# Re-check of the REVIEW-bench.md fixes (fresh Opus, 2026-11-23 ~13:05 TST)

## Verdict: APPROVED

The code fixes C1, I1–I4, M1–M3 and M5. I found nothing that lets `score.mjs` print PASS on incomplete or mismatched data, and nothing that VOIDs the current valid data.

How I checked (no model, no grader, no writes outside this file):
- Registration sha12 recomputed: `3af6c320e1bd`.
- `node cal.mjs` printed `CAL OK: 266 checks` (1 deliberate fetch, 0 sockets).
- I read `common.mjs`, `score.mjs`, `void-state.mjs`, `ledger-core.mjs`, `grade-lib.mjs`, `run-bench.mjs`, `refilter.mjs`, `export-pairs.mjs`, `join.mjs`, `run-graders.mjs` and `bars.mjs` (holeOf, verdictOf).
- I checked the live state read-only: the ledger, the `runs/` model fields, `keyhold/build-record.json` and the file times.

## Per finding

| # | Status | Evidence |
|---|---|---|
| C1 | Fixed | `common.mjs:46-48`: 11:00Z = 14:00 TST, 12:15Z = 15:15 TST, 12:30Z = 15:30 TST. Cal pins all three against `+03:00` (cal.mjs:351). |
| I1 | Fixed | `grade-lib.mjs:88-93`. `run-graders.mjs:39` refuses a launch after 15:15. `score.mjs:154` VOIDs when any record's `endedAt` is after 15:15. A session still running at score time has no record, so its tag VOIDs as "no launch record" or "last attempt not clean". The check is skipped only with `--ignore-deadline`. |
| I2 | Fixed | `grade-lib.mjs:95-103` and `score.mjs:147`: the verdicts file's sha12 must equal the last record's `verdictsSha12`, and the record's `pairsSha12` must equal the exported pairs file's sha12. The pairs on disk are also checked against the build record (`score.mjs:141`). Unique keys across files were optional and were not done. That is fine, because the binding closes the gap. |
| I3 | Fixed | `void-state.mjs`: `VOID.<mk>.json` per model, `resume.json` `{at, models}`, the cap taken from the model's own VOID reason, and `otherStops` checked before every pass. `activeVoids` skips `*.prev.json`. Export, graders and score all refuse on any active VOID. |
| I4 | Fixed | `common.mjs:107` uses the §4 definition exactly. `run-bench.mjs:126,130` re-asks only holes (`--only left`). `refilter.mjs:249-251` keeps an empty heard text as `hole:false`. Cal covers all three. Live data: 0 empty STOP answers in `runs/`. |
| M1 | Fixed | `capFor`: above 260 only on a resume after this model's own cap VOID; never above 330. |
| M2 | Fixed | `ledgerProblems` plus `score.mjs:128`: daily 429, over cap, registration line missing, wrong or late. Live ledger: 108 attempts per model (106 × 200, plus one 503 on 3.5 and one PerMinute 429 on 3.1). The registration line comes first. The live ledger raises no problem. |
| M3 | Fixed | `parseLedger` skips only a bad last line. |
| M5 | Fixed | `refilterStore` throws and `score.mjs:129` VOIDs on a model mismatch. Live `runs/`: all 40 files have exactly one model, `<id>_<tag>`. This check does not VOID the valid data. |

## Findings (none blocking)

1. **Minor, moot today.** `run-bench.mjs:191` with `void-state.mjs:259`.
   - When the other model has a cap or daily VOID, this model stops with `refuse()` and writes no `VOID.<mk>.json` of its own.
   - A plain rerun (without `--resume`) then skips the once-only and 14:00 resume gate.
   - The other model's VOID is also seen only between passes, so the runner that is in flight keeps running. §4 says "all calls stop at once".
   - This is moot: every run is complete, no VOID file exists, and the score still VOIDs while the other model's VOID file stays active.
   - Fix if the code is reused: in that branch write `VOID.<mk>.json` `{reason:'stopped-by-other', resumable:true}` in place of `refuse`.
2. **Note, not code.** Grading is on the clock.
   - The first session (m35-g1.g1) started at 13:02 TST, and `running.lock` is present.
   - The four sessions run one after another, each with a 45-minute timeout.
   - Any session that ends after 15:15 TST correctly VOIDs the bench under cut 2.
   - The controller should not start a session it does not expect to finish by 15:15.
3. **Note.** `run-bench.mjs:139` `effectiveCap` is now unused (the code calls `capFor` directly). It is harmless.

Not covered: I did not run `score.mjs` end to end, because the verdicts do not exist yet. The PASS/VOID paths were checked by reading the code and by the cal cases only.
