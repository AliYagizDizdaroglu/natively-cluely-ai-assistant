# Controller rulings on the author's open questions (2026-11-19 12:30, user delegated all approvals)

1. A's size (~12 files) — ACCEPTED, but the schedule moves, not the quality bar: smoke and flight times follow the build (the quota day runs to 10:00 tomorrow). A is reviewed task by task; if A cannot pass review by ~16:30, A is left on its branch and today's flight carries B + F + G1 only (A then flies next time). — Why: A's benefit cannot be measured by the flight (1 in 47); its risk (router/renderer path) can. — Cost if wrong: a later report.
2. A's live check stops at the built WhatToAnswerLLM + LLMHelper with the real SDK — ACCEPTED; the IPC/router/renderer half is unit-tested only and is reported as a residual risk.
3. F's cause (one-content-word item claiming another item's answer, e.g. RH02 "Why that one?") — ACCEPTED pending the reviewer's check of the evidence; the fix is the >= 2 content words rule, no time tolerance.
4. F calibration — ACCEPTED as the bar (11-17 both artifacts gone; EF06 real double and st25 race losses kept).
5. r6 and older pass records — NOT rewritten; the report notes that r6's "RH02 never dispatched" was the same scorer artifact.
6. G1 — ACCEPTED: REPLAY_BEFORE = '2026-11-12'.
7. Behavioral-prompt redirect losing profile context — out of scope, noted for later.
8. Integration — branch fix/b1-1119 from 063c7712 in an agent worktree; after the final review, MAIN's branch fix/coding-style-suffix-all-gemini is fast-forwarded to it (MAIN HEAD is still 063c7712); build MAIN, regenerate launchers at the new HEAD, smoke, flight from MAIN.
