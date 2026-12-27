# Review: r4 extension of score-b1.mjs / launch-grader-b1.mjs / cal-score-b1.mjs (label b1-final-r4)

Reviewer: fresh Opus, 2026-11-03. Read against BRIEF-r4-tools.md and AMENDMENT-r4 rev 2 (§1, §2, §5), rev3, rev4. No model/API call, no `claude -p`, no grader launched, no `.env`/credentials read, tools not edited.

**VERDICT: READY** (0 blocking findings; 5 minor findings below, none changes the result on the real r4 data).

## What I re-ran / verified myself
| Check | Result |
|---|---|
| sha256 on disk: `check-smoke-cues.mjs` | `4e741581e8a1481f74cabd0af7ea6b51cf560620e0095faaa7525637260212c5` = G1 pin = `R4.pins.cues` (score-b1.mjs:18) |
| sha256 on disk: `smoke\read-smoke-b1.mjs` | `569df7a85cd5874e1255089c19c167bc1efe7b08043037e2cb08fa23591c0f0d` = G1 pin = `R4.pins.smoke` |
| Tool shas | score-b1 `b2e1d45b…14b5`, launcher `cc52869f…206e`, cal `34c56ad7…b7e9`; `.pre-r4.bak` = `25b5ce43…`, `54897d08…`, `cdbb7a99…` (match the report and the amendment's "before" pins) |
| Cal, under `nonet.mjs` via NODE_OPTIONS (every child), my own scratch work dir | `CAL PASSED: 141 checks, 0 bad`; 356 processes, **0 fetch attempts** |
| Launcher `--plan --label b1-final-r4` on the real r4 folder | exit 0, all 5 verdict paths `..\grade-r4\verdicts\…`; `flight\grade-r4` did not exist before or after |
| Same on the 10-11 b1-final folder | REFUSED "not the one r4's launcher block maps to" |
| Same on the r3 folder | REFUSED (name form) |
| `--probe cwdprobe-1 --dry-run --label b1-final-r4` | cwd and permission rules under `grade-r4\grading\`; nothing written |
| `--dry-run inapp.g1 --label b1-final-r4` | cwd `grade-r4\grading\inapp.g1-a1` |
| Real launcher log | r4 start line 454 (`Mon 11/02/2026 20:15:01.34 … T 2026-11-02 20:15`), `TURN REVIVE 1` line 455, certutil `abc3643b…2d8a` (= rev3), `RUN EXIT 0` at 21:00:16; the VOIDed 11-01 block (lines 358–453, same commit) is excluded by the `T 2026-11-02 20:15` key |
| Real r4 folder | only `2026-11-02T17-46-22-b1-final`; CreationTime 20:46:22 TST, inside [start 20:15:01, RUN EXIT 21:00:16] — the brief's and the amendment's window definitions agree on it |
| Real log, K1 window (counts only) | model lines before the hour 6 (probes), in 127, **after `endedMs` 0**; all 133 name 3.5-lite or 3.1-lite; 49/49 `won by` lines have the parsed shape |

## Answers to the nine questions
1. **Writes only under grade-r4: yes.** Launcher `OUT_ROOT` (launch-grader-b1.mjs:60) → `grade-r4` for r4; GRADING/VERDICTS/LOGS/FQ_OUT_DIR/TURN_GRADING_DIR all derive from it; seams only under `RD_CAL_FAKE=1`. Scorer writes nothing but `--out`; default grade dir (score-b1.mjs:685) → `grade-r4`. Probes write under the same LOGS. Mutants S25/L01 kill a `grade\` regression.
2. **Keyed on T, refuses on 0/2: yes** (score-b1.mjs:573–579, launcher:31–38). Key = `commit 8e82d225… T 2026-11-02 20:15 ===`; S06/L05 kill commit-only keying. Candidate count ≠ 1 refuses naming the count (score-b1.mjs:603, launcher:104).
3. **Deadline: yes.** `Date.parse('2026-11-03T20:59:00Z')` (score-b1.mjs:17), used only for r4 (:659). `late` = an in-app slot's last `endedAt > deadline`, or not complete and `now > deadline` (:555–556); late suppresses FAIL lines (:363–364) → INCONCLUSIVE. Cal: 1 s before → FAIL, 1 s after → INCONCLUSIVE, exactly at → PASS, partial before → PENDING.
4. **G1 pins = on-disk sha256: yes** (computed above, full 64 hex, compared with `startsWith` of the full sha).
5. **G4: yes.** check-smoke-cues called with `b1-final` (:625); `summaryDir !== folder` refuses (:628), and `folder` was already proven = the mapped folder (:604). Cal case + S11/S12 kill.
6. **Revive row and K1 match §2.** Met = block has `=== TURN REVIVE 1 ===` AND ≥1 `[Main] turn revive:` line in the hour's session AND every one says `on` (:72); all three VOID cases plus "on then off" are calibrated and each has a mutant. K1 (:74–75): exact names only, `(hedge)`/`(fallback)` suffix ignored, both line kinds read, VOID checked before FAIL. Counts are counts only (real: declined 2, revived 2, close-not-a-question 0).
7. **Regex change is correct and safe.** check-smoke-cues.mjs:81 now prints `superseded N, router-appended M, cue lines …`; the old regex failed to match, so `parsed=false` and failed/malformed/block-only silently read 0 for r4. The optional group `(?:router-appended \d+, )?` is non-capturing (capture indices unchanged), matches the old format too, and is the only output-format change between `check-smoke-cues.bak-1026.mjs` and the pinned file (I diffed their console.log lines). It is required, not optional, for G1.
8. **Old labels refusing does not matter for r4.** They refuse only because the c4b6a970 / a2cb436e files were replaced on disk on 10-26/10-28, before this change; r4 uses its own pins. It only matters if an r1–r3 result ever has to be re-scored (then: pass the `.bak-1026` files or re-pin under a dated note).
9. **Not implemented / differs:** see minor findings 1–3; the §5 "no earlier than 2026-11-02 16:05" start and the rev3/rev4 "Windows restart in the hour = VOID" are not tool-enforced (the brief did not ask for them; the start is already past, so the reader applies the restart rule by hand — an app restart inside the hour already refuses in `sessionSlice`).

## Findings (none blocking)
1. **MINOR — mapping upper bound is the next start line, the amendment says the `RUN EXIT` line.** score-b1.mjs:585 / launch-grader-b1.mjs:28 use `block.endLine` (next `=== LAUNCHER b1-flight start`), as the brief worded it; AMENDMENT-r4 rev 2 §1 "How the reader maps it" says "between r4's launcher start line and its `=== RUN EXIT … ===` line", and the amendment governs. Scenario: r4's run had left no folder, and someone ran `interview60.flight.mjs b1-final` by hand at 23:00 TST 11-02 → the tool maps that folder (1 candidate), the amendment says 0 candidates → VOID. On the real data both bounds give the same single folder (created 20:46:22 < RUN EXIT 21:00:16), so no effect on r4; the reader should note the deviation in the result record rather than re-open the tool.
2. **MINOR — K1 and the revive counts use `timeline.endedMs` as the upper bound** (score-b1.mjs:664), while the scorer's own in-hour test elsewhere has no upper bound (`inHour(q)` = q ≥ first item, :147). Scenario: a wrong-model answer to the last roster item logged after `endedMs` would not VOID. Real data: 0 model lines after `endedMs` (the last item plays ~25 s before `endedMs`), so no effect on r4.
3. **MINOR — the G1 re-pin's lost-question check is inert under the scorer.** The pinned read-smoke-b1 detects a lost question per roster id only when `ctx.rosterWindows` is passed (read-smoke-b1.mjs:76); score-b1.mjs:641 passes none (pre-existing call, unchanged), so S-H keeps only the count test. Scenario: one lost item plus one double dispatch → count = expected, S-H PASS. Covered elsewhere for r4: bar 5 reads "items answered 47/47" from the scorer's own per-item join. Re-pinning was all the brief/amendment required.
4. **NIT — unrelated whitespace edit** score-b1.mjs:30 `const MAIN_DEFAULT ='…'` (space removed): violates "diff touches only these rules"; no behaviour change.
5. **NIT — stale comment** launch-grader-b1.mjs:21 still lists only b1-final / r2 / r3.

## Not shown
- The real grading path, real probes, the post-launch re-read checks, and a real graded r4 score (none exist yet; grading must finish by 2026-11-03T20:59:00Z).
- TZ dependence: the mapping reads the start line in the machine's local clock; verified only on this machine (Turkey Standard Time). A process run with a different `TZ` would shift the window by the offset (r4's folder sits 31 min inside the start, so a ≥ 1 h shift would refuse, not mis-map).
- I did not re-run the 36 mutants or the old-label differential; I read their outputs (36 KILLED, 0 survived; 33 SAME / 3 DIFF, all the regex fix).
- Disclosure: while checking log line shapes I displayed short `anchor="…"` prefixes of dispatch lines in my own tool output (not in this file or anywhere else on disk).
