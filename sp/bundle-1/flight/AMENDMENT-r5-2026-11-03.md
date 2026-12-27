# AMENDMENT r5 — 2026-11-03 (re-fly note, written before any r5 data)

Written 2026-11-03 ~04:05 TST by the session controller (in session, no separate author/re-check; the user asked for an immediate re-arm).

- **Why:** r4 (T 2026-11-02 20:15) scored INCONCLUSIVE (grade-r4\R4-RESULT.md): bars 3/4b/5 missed under a Gemini overload (3.5-lite 503 x9, hedge winners 22–62 s). Per §1/§8 a second INCONCLUSIVE has no automatic outcome and the user rules.
- **User ruling, verbatim (chat 2026-11-03 ~04:00):** "I believe this design aint needed for now, reschedule the flight at 7 am if we still have the quota ready and everything else is set". The hedge time-cap design is NOT built; this sitting re-measures the same build in a morning window.
- **Unchanged from r4 (rev2 50560bd6 + rev3 + rev4):** build 8e82d225, revive ON, unwatched (best verdict INCONCLUSIVE), every bar and reader pin, the revive-flag and wrong-model VOID rules, the 12 h §4 window anchored at end of playback, rule 1 retries (user 2026-11-01). Rule 2 still not built.
- **New for r5:**
  - **Label `b1-final-r5`.** The launcher still writes `<stamp>-b1-final`; r5's folder is the one stamped 2026-11-03 created inside the launcher block whose start line carries `T 2026-11-03 07:00`. Grading tools need a `b1-final-r5` label (writes under `flight\grade-r5\`) with the same G1–G5 rules before any r5 grader; until then r5 cannot be graded.
  - **T 2026-11-03 10:00 TST** (precheck 09:54; moved from 07:00 by the user ~05:45: "we can postpone the flight to 10 am"; mapping line therefore carries `T 2026-11-03 10:00`; dry twin 05:4x result 0). Gemini's quota day resets at 10:00 TST, so the hour may straddle the reset; the guard read headroom on the old day. Windows Update: waived for 2026-11-03 (night-gates-waive-updates.ps1 re-dated, CAL OK 7/7); a restart during the run = VOID.
  - **Quota day 2026-11-02 10:00 → 2026-11-03 10:00**, shared with r4; guard headroom at arming 298 / 298 (needs 224 / 90).
  - **Grading deadline:** gating graders complete by 2026-11-04 23:59 TST.
  - **§4 order (r4 lesson):** Q1–Q3 are asked before ANY log, reader or run-folder file is opened; before the answers the controller reads only the Task Scheduler result and whether `interview60.flight.done.json` exists.
- **Tree:** r4's flight left passes\INDEX.md modified and its untracked pass record; both saved to grade-r4\ (`INDEX.after-r4.md`, `2026-11-02T17-46-22-b1-final.pass-record.md`), INDEX restored byte-identical to 8e82d225 (r3 precedent), so the guard's clean-tree row passes.
- **Not covered:** the hedge has no upper bound; another overload would again give INCONCLUSIVE. Battle.net/Spotify running on the PC (bandwidth, possible sound) are the user's to close.
