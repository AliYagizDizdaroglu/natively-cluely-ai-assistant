**Verdict: READY.** It is ready for the user's go. Every A8-REV1-RECHECK finding (N1–N8) is fixed as specified. Both 10-28 rulings are applied exactly. The re-pin to `347fcd42` is confined and inert with the router OFF. The N1 formulas give the right answers at k11–k14. Under the quota rules, neither a split-day sitting nor an over-quota sitting can count. Four MINOR text edits follow. None of them changes a bar or opens anything to argument after the data, so they can be made without another re-check.

# A8.rev2 scoped re-check (fresh Opus, read-only, 2026-10-28)

**Inputs:**
- `USER-RULING-A8.txt` (sha256 `09bea14e…3aba3`, 4 lines)
- `A8-REV1-RECHECK.md` (`b2931bad…8afa`)
- `AMENDMENT-A8.rev1.md` (`36873da7…4f5e`; unchanged since 10-27 03:39)
- `AMENDMENT-A8.rev2.md` (`32ac9e7c…e6ef`)

**How it was checked:** read-only `git` on the shared object store (run from the whole-turn worktree), one Grep of the flown hour's log for Live-mode lines, and one Grep of `sp\quota-ledger-today.mjs`. No model or API calls. No captured prompt or answer text was read. No .env was read.

## Verified

- **Hashes.** The ruling, rev1, the recheck and the registration (`9ca3149b…`) match rev2's list exactly.
- **MAIN.**
  - `fix/coding-style-suffix-all-gemini` HEAD = `347fcd422e0b…`.
  - `20e43a8c` is an ancestor of it. The only commits between them are `cb8a3194` (10-27 08:17) and `347fcd42` (08:23).
  - `git diff --stat 20e43a8c 347fcd42` lists only `electron/services/routerArbiter.ts` (+7 −3) and `routerArbiter.test.ts` (+60).
  - `main.ts` blob `653d961a` and `earlierQuestion.ts` blob `290cdb9e` are equal at both commits.
  - `git diff` 56bda9eb..347fcd42 is empty for `earlierQuestion.ts`, `earlierQuestionGate.ts`, `earlierQuestionArm.mjs` and `interview60.answers.mjs`. All four paths exist.
- **The eviction path cannot be reached with `NATIVELY_LIVE_ROUTER=0`.**
  - `main.ts:949` sets `routerEnabled = process.env.NATIVELY_LIVE_ROUTER !== '0'`. `main.ts:2645-2646` builds the arbiter with `enabled: this.routerEnabled`. `main.ts:2652` logs the flag.
  - In `routerArbiter.ts@347fcd42`, `this.turn()` (the new `evict(t)` call) is reached only from `turnOpened` (l. 78), `turnClosed` (83) and `turnDispatched` (105). Each one returns first when `!this.deps.enabled`.
  - `evict()`'s other caller, `maybeWriteLine`, is reached from `routerTurn` (guarded at 132) and from private turn handlers that `forward()` enters only after its `!enabled` early return (319-322, unchanged).
  - `pipelineDecided()` only reads `turns`, which stays empty, so it returns true for every id, as before.
  - The diff touches only `turn()` and `evict()`. Rev2's line numbers are correct.
- **Live mode (N3).**
  - The flown log carries `NATIVELY_LIVE_MODE=auto`, `Live Mode set to: auto` and `[Main] Live Mode → auto` once each. The other `[Main] Live Mode` lines are `status:` lines.
  - `interview60.run.mjs` seeds `NATIVELY_LIVE_MODE: 'auto'` at 56bda9eb l. 280 and at 347fcd42 l. 292.
- **Rulings.** Router `=0` is pinned by the user's ruling (A8r2.0, A8r2.3). R1 is per cell, F ≤ B, on all 8 front reps; the reps-1–5 option is declined, so R1's prices and the F6 table stand. Both are exactly as line 4 of the ruling says.
- **N1 formulas, recomputed:**
  - R3 at n = 104: 520/65 = 8 and 1040/65 = 16, giving −8 / −16 (= rev1, and rev1's k: −9 → INCONCLUSIVE).
  - **k11**, n = 98: ceil(7.538) = 8 and ceil(15.077) = 16. −8 → PASS, −16 → FAIL. ✓
  - **k12**, n = 91: 455/65 = 7 and 910/65 = 14, exactly. −7 → PASS, −8 → INCONCLUSIVE. ✓
  - **k13**, R2 at n = 130: +4 → FAIL, +3 → PASS. ✓
  - **k14**, R4 at n = 64: ceil(12.8) = 13. max(floor 3.2 = 3, ceil 3.048 = 4) = 4, so the lines are +13 / +4. ✓
  - R4 at n = 72 gives +15 / +4 (= rev1). ✓
- **N2–N8.** Each is closed where rev2's table says.
  - N4's three required texts are all present: no other caller during the sitting with the user told, 429 = hole, and two re-reads printed. A8.5's "no other lite run" is restated.
  - N5: k7 is limited to a VOID found after grading, and a precheck VOID re-runs the whole sitting.
- **Quota coherence.**
  - `quota-ledger-today.mjs` really prints `LEDGER-SUMMARY … used35= used31= extra=unset|n … complete=yes|no` and takes `--extra-requests`, `--main` and `--now`, so every field the start guard reads exists.
  - **A split-day sitting cannot count:** a leg straddling a reset is VOID (rev1 ladder 2, unchanged).
  - **An over-quota sitting cannot count:**
    - `used35=0` and an explicit `extra=0` are required at the start.
    - A 429 is a hole, and calls to that model stop for the day.
    - Holes beyond the rule lead to INCOMPLETE, then at most one whole re-run before any verdict is opened; a second one parks.
    - The back leg needs ≥ 130 left on 3.1-lite, or the sitting is INCOMPLETE.
  - **The day arithmetic is right.** The 10-29 07:00 local flight falls in quota day 10-28 (reset 07:00 UTC = 10:00 TST), so 10-29 10:15 is the earliest start.
- **Nothing can be renegotiated after the data.**
  - Every n-dependent line is a formula, and `a8-decide` prints each n and its line.
  - N7's override window closes before the first replay call.
  - The rise-during-sitting consequence (report, not void) is fixed now.
  - No clause is left to "the user rules" after the data.
- **Scope.** Beyond the N-fixes and the re-pin, rev2 changes only:
  - the tree-delta guard's base, plus one calibration case;
  - a Live-mode harness guard (N3's scope);
  - the quota section (N4's scope).
  All of these are pre-data.

## Findings

1. **MINOR: R2's rationale has the wrong direction.**
   - Evidence: A8r2.2 says "fewer pairs only make +4 stricter (a smaller sample reaches +4 less often under no effect)". A fixed +4 on fewer pairs is reached less often both with no effect and with a real rise. So it is *looser* as a safety bar (less power), not stricter. The recheck's own suggested parenthetical ("only makes it stricter") was loose the same way.
   - The rule itself (+4 FAIL at any n ≤ 144) is unambiguous, so nothing can be argued after the data. In practice n stays near 144, because holes beyond the rule are INCOMPLETE.
   - Fix: "the line is fixed and does not scale; fewer pairs make +4 slightly harder to reach, with no effect and under a real rise alike (a small loss of power), and n stays near 144 because holes beyond the rule are INCOMPLETE."
2. **MINOR: rev1's "≥ 120 s before the next reset" clause is dropped.**
   - Evidence: A8r2.5 "replaces … 'When'". Rev1's "When" contained "the sitting's last call still starts ≥ 120 s before the next reset". Rev2 restates the start time, the user's go and "re-fly never on the replay's quota day", but not this clause.
   - A straddle is still VOID (ladder 2), so no split-day sitting can count. But the runner loses its stop, and a straddle would spend the one re-run.
   - Fix: restate the clause in "The day": the runner makes no call later than 120 s before the next 10:00 local, and a call it cannot start in time is a hole.
3. **MINOR: "used31 + extra ≤ 370" counts extra twice.**
   - Evidence: `quota-ledger-today.mjs` l. 141 computes `used31 = sent[M31] + extra`, so the summary's `used31` already includes extra. It is harmless at the required `extra=0`.
   - The same section also says the re-reads "must still show `used35=0`", while a rise only "is printed and named … does not void". "Must" has no consequence attached.
   - Fix: write "`used31 ≤ 370` (extra already included)", and change "must still show" to "are expected to show".
4. **MINOR: N7 credits the 10-28 ruling with something it does not say.**
   - Evidence: A8r2.2 N7 says the user's "proceed on what you recommended" "left it standing". Ruling line 4 names only the router and R1.
   - Rev2 already says the user may override before the first replay call, so nothing post-data hinges on this.
   - Fix: drop the clause, or put "back leg 3 reps" to the user in one line at the go and quote the answer in the runner's log.

## Not shown

- None of the guard calibrations named in rev2 has been run: tree-delta with a `routerArbiter.ts` stub, the Live-mode `'off'` stub, and the ledger stubs `used35=1`, `extra=unset`, `complete=no` and a clean day.
- The router-OFF inertness is proven by reading the code paths, not by running the app.
- MAIN's working-tree cleanliness was not checked.
- Whether the 10-29 flight ends before 10:00 local is not known.
- R3's and R4's prices were not re-derived (`falsefail-a8` does that before the sitting).
- The R3 and R4 lines overlap only at n ≤ 6. The hole rules make that unreachable.
