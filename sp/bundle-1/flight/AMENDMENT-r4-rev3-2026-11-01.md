# Amendment r4, rev 3 — 2026-11-01 (Sun), written before any b1-final-r4 data

Precedence: this file > AMENDMENT-r4-2026-10-30.md rev 2 (sha256 50560bd6…a580, not edited) > r3 > the sealed registration. Every r4 rev 2 clause not changed here stands. **No bar, verdict rule or grading rule changes.**

**Written in session by the controller (Opus), not by a separate author with a fresh re-check.** Reason: weekly Claude usage 97 % until 2026-11-02 16:00. The user may override. The content is dates and one named waiver only.

## Why
The 2026-10-30 07:00 flight never started: its 06:54 precheck failed on the Windows Update gate and a stale error log left by the controller's own dry runs, and disabled the task. No b1-final-r4 data exists. User direction, chat, 2026-11-01 ~02:29 TST, verbatim: **"do it regardless of windows update"**.

## Changes
1. **T = 2026-11-01 07:00 TST** (precheck 06:54), replacing 2026-10-30 07:00 everywhere in r4: the launcher start line is the one with `T 2026-11-01 07:00`; the run folder is the one `<stamp>-b1-final` folder stamped 2026-11-01 inside that launcher block.
2. **Build unchanged:** MAIN 8e82d2251646b2e3dd2fbf22bb1831b8bfac9232, revive ON, live40, router ON, unwatched. Branch read unchanged 2026-11-01 02:29.
3. **Launchers regenerated, one line each:** the guard runs the night gates through `smoke\night-gates-waive-updates.ps1` (sha256 e1fa82e5…f372). `launch-b1-flight.cmd` is now sha256 abc3643b…2d8a (was a30d3e99…4f8c). Smoke launchers byte-unchanged.
4. **The waiver:** only a sole FAIL of gate `updates`, only with no policy override values, only for -At on 2026-11-01. Any other night-gate FAIL still refuses. Known answers: `night-gates-waive-updates.cal.ps1` CAL OK 7/7.
5. **Consequence fixed now:** a Windows restart or update install that interrupts the hour = VOID, the same class as "the hour was NOT spent" (retry under the same label). Read at the time of writing: policy NoAutoUpdate=1 AUOptions=2, no reboot pending; active hours 15->06 do not cover the window and no pause is active.
6. **Quota day 10-31** (reset 10:00 TST), for anything stamped before 10:00; r4's 10-29 harness-call note no longer applies to this day.
7. **§4 answers:** the 12 h window runs from the end of playback as in rev 2; practical cutoff = end of playback + 11 h, expected about 19:00 TST 2026-11-01.
8. **Grading unchanged:** starts no earlier than 2026-11-02 16:05, deadline 2026-11-03 23:59 TST; the r4 scorer label, deadline and reader obligations stand. r4's mapping text "stamp 2026-10-30" reads 2026-11-01 for those tools.

## Not covered
The wrapper has had no Opus review. A Windows restart is not prevented, only classified. This revision had no fresh re-check.
