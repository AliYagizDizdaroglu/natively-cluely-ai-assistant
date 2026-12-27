# Check of AMENDMENT-r4-2026-10-30.md (rev 1) and USER-CONFIRMATIONS-b1-final-r4.md

- **Checked** 2026-10-30 ~04:45–05:15 TST by a fresh Opus reviewer (read-only). No model or API calls, `.env` not read, no prompt, question or answer text read.
- **Inputs (sha256 re-read now):** sealed `PREREGISTER-b1-final.md` `4fa5db4b…f653d`, r2 `8817efe3…d33465`, r3 `187b5182…4009b`, `launch-b1-flight.cmd` `a30d3e99…7e4f8c`, `grade\launch-grader-b1.mjs` `54897d08…`, `grade\score-b1.mjs` `25b5ce43…`, `smoke\read-smoke-b1.mjs` `569df7a8…`, `smoke\guard-b1.mjs` `59f53873…`, `USER-CONFIRMATIONS-b1-final-r2.md` `b3e37007…`. All match r4 §9.
- **Git (worktree whole-turn, read-only):** `git log ea9cfa60..8e82d225` = 12 commits, linear (each parent is the one before it), 0 merges; `git diff --stat` = 22 files, +1340 / −30; `fix/coding-style-suffix-all-gemini` = `8e82d225…bfac9232`. All match r4 §2.

## Verdict: READY WITH FIXES

**1 BLOCKING** (a one-paragraph text fix, before 06:54) · **5 BEFORE-GRADING** · **9 MINOR**

r4 changes no bar or threshold. The new VOID row for the revive flag is sound and can be checked from the logs. The grading-deadline move is consistent with §3.4. The handling of the unwatched §4 questions follows r2's precedent. The commit table is complete and correct apart from small wording points. The one blocking item is a rule with no stated verdict effect, which a reader could renegotiate after data.

---

## BLOCKING (fix before 06:54: the text cannot be amended once data exists)

### K1. r3 F2 (dropdown model): the stated check cannot run, and the deviation has no verdict effect
- **Evidence.** r4 line 61: "a model other than 3.5-lite/3.1-lite is reported and named a deviation (r3 made it an arming refusal; the arming dry twin is the check)."
  - **The dry twin cannot be that check.** `launch-b1-flight-dry.cmd:101-114` runs only `wav:check`, `b1-proofs.mjs` and `guard-b1.mjs --dry`. It never starts the app, so it prints no answer-source or `won by` lines. R3-PREP line 37 agrees: the dry twin runs no app. r3 F2 (`AMENDMENT-r3:48`) asked for those lines from the dry twin, and r4 inherits that requirement because it supersedes r3 only on the build. As written, the requirement cannot be met.
  - **"Named a deviation" leaves the verdict open.** Say a 3.8 Flash answer were shown and graded wrong. One reader would call that FAIL (bar 1 or 2). Another could argue VOID: the run "did not test the build under its conditions", which is the very reasoning r4 line 54 uses for the revive flag. That is a FAIL-or-VOID choice made after data.
- **Fix (one paragraph in r4 §2 "How r4 is read"):**
  - (a) Replace "the arming dry twin is the check" with: "the evidence on this build is the 2026-10-29 smoke (`2026-10-29T04-22-06-b1-smoke`): hedge won by 3.5-lite 49/49. The dry twin starts no app and cannot show it. r3 F2's dry-twin requirement is replaced by this smoke line, quoted in the arming record."
  - (b) State the in-hour effect now. Either: "any in-hour answer-source or `won by` line naming a model other than gemini-3.5-flash-lite or gemini-3.1-flash-lite → VOID (not the measured condition; a retry)". Or: "→ reported only; the verdict stands". VOID matches r3's arming refusal and r4's own revive-flag reasoning. **Recommended: VOID.**
  - Probability is low (the 10-29 smoke was 49/49 on 3.5-lite), but the rule must be fixed before data.

---

## BEFORE-GRADING (tool work r4 already requires in §1(c), §5, §7; no grader runs before 2026-11-02 16:05)

### G1. `score-b1.mjs` will refuse r4 on two changed instruments; name the versions in r4 (this sentence is better added before 06:54)
- **Evidence.** `score-b1.mjs:42-44` pins two tool prefixes, and `:489-493` refuses when a file's sha does not match:
  - `check-smoke-cues.mjs` is pinned at `c4b6a970`; the file is now `4e741581` (modified 2026-10-26). It adds a router-appended cue-line expectation. The old file is kept as `check-smoke-cues.bak-1026.mjs`, which is still `c4b6a970`.
  - `read-smoke-b1.mjs` is pinned at `a2cb436e`; the file is now `569df7a8` (modified 2026-10-28). It adds S-FLAG and a "LOST QUESTION" check inside S-H. The old file is `read-smoke-b1.bak-1026.mjs`, still `a2cb436e`.
  - The sealed bar 4b names `check-smoke-cues` v5 `c4b6a970…` as its instrument.
  - r4 does not mention either change. Its §7 lists "score-b1's other refusals" as not shown.
- **Stakes.** Both tools feed only bar 4b and bar 5 (S-H, failed answers). Those bars never FAIL; a miss there is INCONCLUSIVE, and INCONCLUSIVE is already r4's best verdict. So the verdict cannot move. Still, picking the instrument after data is the kind of renegotiation the rules forbid, so it belongs in r4's text, as r3 F8 did for the judge change.
- **Fix.** One r4 sentence choosing either:
  - the sealed files (`.bak-1026` copies, sha `c4b6a970` / `a2cb436e`); or
  - the current files (`4e741581` / `569df7a8`), with their changes named and the 10-29 smoke as their live run.

  Then re-pin `TOOLS.cues` and `TOOLS.smoke` in the r4 scorer to the chosen sha.

### G2. Deadline constant: without the fix, the scorer silently hides graded FAILs
- **Evidence.**
  - `score-b1.mjs:34-35, 599`: `deadline = max(run end + 24 h, 2026-10-12T19:00Z)`. For r4 that is about 2026-10-31 07:3x TST, before the earliest grading start of 2026-11-02 16:05. Every r4 grade would therefore be "late".
  - `score-b1.mjs:335-339`: when grades are late, the wrong-answer and ≤ 39 FAIL lines are skipped.
- **Fix.** r4 §1(c) and §5 already require the §5 deadline (`2026-11-03T20:59:00Z`). Add a calibration case to `cal-score-b1` showing a wrong answer graded before the deadline → FAIL, and the same answer graded after it → INCONCLUSIVE.

### G3. The launcher-log block is the last one in a shared log, not r4's
- **Evidence.** `score-b1.mjs:573` slices `b1-flight.launcher.log` at `lastIndexOf('=== LAUNCHER b1-flight start')`. Dist proofs, `RUN EXIT`, "hour NOT spent" and the revive check all come from that slice. If any b1 flight launch (for example a VOID retry) appends to the log before grading on 11-02, r4 is read against the wrong block.
- **Fix.** For label `b1-final-r4`, slice from the start line that carries `commit 8e82d2251646b2e3dd2fbf22bb1831b8bfac9232 T 2026-10-30 07:00` up to the next `=== LAUNCHER b1-flight start` or the end of the file. Refuse if there are zero or two such start lines.

### G4. `check-smoke-cues` is called with the registered label
- **Evidence.** `score-b1.mjs:565` passes `REGISTERED_RUN_LABEL` and refuses if the folder that tool reads differs (`:568`). With `b1-final-r4` it finds no `-b1-final-r4` folder and refuses.
- **Fix.** Pass `b1-final`, and assert that the folder it reads equals the folder from r4's mapping (line 23). The refusal at `:568` already guards the case where r4's folder is not the newest.

### G5. Automate the revive VOID row and name its files
- **Evidence.**
  - r4 line 54 tells the reader to apply "read-smoke-b1's S-FLAG logic". Running `read-smoke-b1.mjs` as it stands on the flight would be wrong:
    - it slices the launcher log at `=== LAUNCHER b1-smoke start` (`read-smoke-b1.mjs:343`), so on the flight log it reads the whole shared log and takes the first `TURN REVIVE` match;
    - its `voidReason` freshness check is written for the smoke.
  - `score-b1` passes `launcherText: null` and no `turnReviveSet` to `analyze`, so it never produces the S-FLAG row.
- **Fix.**
  - In the r4 scorer, add a row that is VOID unless both hold:
    - r4's launcher block (G3) contains `=== TURN REVIVE 1 ===`;
    - the first `[Main] turn revive:` line in `<run folder>\natively_debug.log` says `on`.
  - Calibrate the row three ways: app logs `off`, no app line, block without the launcher line.
  - Until that row exists, the reader applies it by hand to those two files only.

---

## MINOR

1. **Count mismatch.** r4 line 15 says "the two revive counts in §2", but §2 line 55 lists three (`declined`, `revived`, `close reason=not-a-question`).
2. **The `close reason=not-a-question` count is not a step-aside count.** A parked turn that expires also logs it: `interviewerTurn.ts:377-379` (8e82d225) returns `close reason=not-a-question`, and `main.ts:1085` prints it. `:373` does the same, and the step-aside line comes from `main.ts:2188`. Report it as "closes with reason not-a-question (step-asides + expiries + plain closes)", or not at all.
3. **"In the hour" vs the whole log.** r4 line 55 says counts "in the hour", but S-FLAG's revived and declined counts cover the whole log, probes and preflight included (`read-smoke-b1.mjs:33-35, 90-91`). Window them to the play window, or say "whole log".
4. **Where the startup line is printed.** r4 line 53 says it is "printed by `services/interviewerTurn.ts`". The string is built there (`interviewerTurn.ts:57-58`) but printed by `main.ts:3703` in `initializeApp`. Name the file it lands in: `<run folder>\natively_debug.log`.
5. **Evict row (`cb8a3194`, r4 line 44).**
   - "In-flight turns stay" holds only for dispatched turns. An open, undispatched turn other than the one just created can be evicted (`routerArbiter.ts:498`), though the oldest finished turn is taken first.
   - `KEEP_TURNS = 50` (`routerArbiter.ts:34`) against 49 dispatched turns plus undispatched ones: eviction is *likely* reached in the last minutes of live40. "Not verified" is honest; "likely" is more accurate.
6. **Redirect row (`56d113b7`, line 39).** The pre-token redirect fires after both hedge legs fail (`verbalHedge.ts` comment in the diff), not on a single stall. "Not expected" stands.
7. **The 12 h anchor.** "~07:30 → ~19:30" (r4 line 79; confirmations line 18) is an estimate. The sealed rule is "12 h after playback ends", which is the timeline's end, read only after the answers are in. Say so, and ask early: treat about 19:00 TST as the practical cutoff, so an answer near 19:2x cannot be argued either way.
8. **Authority and paraphrase.**
   - The go for T is the user's 04:25 line "Are we ready for a flight, if yes schedule 7 am" (ledger line 193). r4 cites only "Go as recommended"; quote both in the arming record.
   - `USER-CONFIRMATIONS-b1-final-r4.md:5` sits under "verbatim only" but adds a paraphrase after the quote. Mark it "(gloss: …)".
   - Note also that registration (04:25) came before r4 existed (04:40). It is still pre-data, so this is no defect.
9. **Residuals and stale text.**
   - **Add to r4 §7:** on an unattended machine a sound during playback cannot be observed (Q2 will be "not sure"). Such a sound could cause a wrong answer, and so a FAIL unrelated to the code; §8's "no revert without the user's yes" limits the harm.
   - **A retry has no mapping.** A VOID retry on another date has no r4 mapping: line 23 pins the 2026-10-30 stamp, and the §4/§5 dates are fixed. A retry needs a dated addendum.
   - **Stale scorer note.** `score-b1.mjs:462` still says "one re-fly (label b1-final-r2)".

---

## Answers to the six questions
1. **Bars and verdict rules.** No bar or threshold changes.
   - The changes are the build, unwatched handling (by r2's rule), grading timing, the revive VOID row, and the label mapping. All are needed.
   - Renegotiable after data: only K1 (the F2 deviation effect) and G1 (instrument versions; no verdict impact).
   - "This file governs over the tool" (line 27) is acceptable because the file is fixed before data.
2. **Commit table.** Complete (12 of 12) and correct, including `1e9535dd` at +3/−1 in `verbalStreamFilter.ts`. "Exercised by live40" is right for each row:
   - typed path: no (the `784e9733` diff touches only `gemini-chat-stream`);
   - redirect and levels: only on a redirect (`0e712b79` is a no-op on the normal route: 3.5-lite HIGH, 3.1-lite LOW either way);
   - cut-off marker: render only (`NativelyInterface.tsx` diff; the harness reads no DOM text — `git grep innerText|textContent` in `electron/test/golden` finds nothing);
   - D1, evict, revive: yes.
   - Wording nits: MINOR 5–6.
3. **Revive VOID row.** Sound: it is the same VOID class as the dist-proof mismatch, and both lines exist:
   - `launch-b1-flight.cmd:102`;
   - `interviewerTurn.ts:57-58` → `main.ts:3703`, the app refusing to start on a bad value (`:53`).

   It is checkable from `natively_debug.log` and r4's launcher block. It must not be run through `read-smoke-b1.mjs` as it stands (G5).
4. **Grading deadline.** Consistent with §3.4. The start and the deadline are fixed before data (13:05Z start, 20:59Z deadline, 11-02 is a Monday). The deferral alone cannot force INCONCLUSIVE or VOID: the §4 questions run independently, and 32 h after a fresh weekly reset leaves 2 attempts per slot. The one condition: the scorer's deadline must be replaced (G2), or every graded FAIL is silently masked.
5. **The 12 h window.** Consistent with r2 ("I didnt watch" → Q1, Q2, Q3 = not sure, not VOID within 12 h) and with r3's split answers. Tighten only the anchor (MINOR 7).
6. **Timing of fixes.**
   - Before 06:54: K1 (text), and preferably the one G1 sentence.
   - Before any r4 grader (after 2026-11-02 16:05, calibrated and Opus-reviewed): G2–G5 and the `b1-final-r4` label in both tools.
   - Outside this file's scope: the Windows Update gate (the 04:43 dry twin still exits 4) blocks data, not the amendment.

## Not shown
- I did not run the scorer, the reader, `cal-score-b1`, the dry twin or the guard. The refusals in G1–G4 are read from the code, not watched.
- I did not verify that the weekly reset is Mon 2026-11-02 16:00 TST, beyond the ledger and the agenda.
- I did not open the 10-29 smoke folder or `SMOKE-READ.txt`; its numbers are as r4 and the ledger state them.
- I did not measure whether live40 actually passes `KEEP_TURNS`, or what an evicted undispatched turn does to bar 7 or bar 5.
- I did not check whether the scorer's grade-provenance binding (the launch-grader sha, `score-b1.mjs:481`) accepts grades from the extended launcher. That depends on the extension.
- Quota (§6) is not checked; the unseen 10-29 calls stay a named residual.
