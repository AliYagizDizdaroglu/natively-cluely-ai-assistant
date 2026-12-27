# Next steps after night 2 (written 2026-12-14)

Source: REPORT-night2.md, LEDGER.md (q4-1212). Nothing is merged, pushed or armed.

## 1. Decisions waiting on the user (in this order)

1. **Probe log line** ("timed out after N ms"), from Opus review. Small, test first, on wt-llama. Do this BEFORE the merge.
2. **Merge** feat/local-llama-answer-guard + feat/router-length-guard per MERGE-PLAN.md. Then run one smoke on MAIN.
3. **Merge fix/gate-connective-question** (defect #3) as its own step, after 2. It has not run in the live app, so the first flight after the merge counts as its live check. Measure: questions held over 2.5 s (replay 18 -> 15).
4. **Early read on the Qwen4 path?** Lab result: 2,525 -> 190 ms. It's new behaviour, so it needs a yes. It would then follow the brainstorm path.

## 2. Suggested work (my proposals, not approved)

| # | What | Why (evidence) | Cost |
|---|---|---|---|
| a | Export grades the FINAL shown text, not only the first | F1 RE11 graded "wrong" from a 4-word Live stub; the full answer came 6 s later | small, harness only |
| b | Look at Live answers on drilled turns | when Gemini failed, Live's own answer showed on 10 turns and graded 6/4/0, vs Qwen4 12/0/0 | investigation first |
| c | RAM/VRAM low-point sampler in the flight | listed "not shown" in every Qwen run since 12-08 | small, lab only |
| d | Examine the 1 lost utterance per guard flight (F2, F4) | not examined | investigation |
| e | Stop the tracked natively_debug.log.1 dirtying every run | it breaks arm after each run (manual restore) | user's call: gitignore/untrack |

## 3. Rules learned on night 2

- **Quota:** at most 3 flights per quota day; reset 07:00 UTC = 10:00 TR. F4 broke this and lost 3.5-lite mid-hour.
- **New worktree:** copy the gitignored native audio module from MAIN (arm.cjs checks the hash now).
- **After any pass-record commit:** HEAD changes, so regenerate the launchers, then re-arm.
- **Stalled-turn floor:** a Qwen4 answer after a stall waits out the 6 s start timer (p50 8.5 s). The early read alone won't fix that part.

## 4. Old leftovers

- Recovery automation: touch-nothing reboot test, A6 notification choice (status file vs ntfy), delete the disabled ClaudeOpenHomeSession task (all user actions).
- Natively-q4-* scheduled tasks are still registered (past one-time triggers, won't fire). Delete when convenient.
