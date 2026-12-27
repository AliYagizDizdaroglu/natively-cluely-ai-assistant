# Amendment r4 to PREREGISTER-b1-final.md — 2026-10-30 (Fri), rev 2, written before any b1-final-r4 data

- **Rev 2 changes** (fresh Opus check `AMENDMENT-r4-CHECK.md` of rev 1 `c0e0938f…c50261`, READY WITH FIXES; `date` = `Fri Oct 30 04:50:33 TST 2026`, still before any b1-final-r4 data):
  - K1 (blocking): §2 "How r4 is read", the r3 F2 dropdown paragraph. The evidence is the 2026-10-29 smoke (the dry twin starts no app), and an in-hour answering model other than 3.5-lite/3.1-lite is now **VOID**.
  - G1: §1 names the reader-tool versions that score r4: the current `check-smoke-cues.mjs` and `read-smoke-b1.mjs`, by sha256.
  - MINOR 7: §4 pins the 12 h window's anchor (the end of playback per the run timeline) and sets a practical cutoff of 19:00 TST.
  - G2–G5: §1 lists them as obligations before the first r4 grader.
  - Nothing else changed.

- **Written:** `date` = `Fri Oct 30 04:40:47 TST 2026`, by the Opus amendment author (no dialogue). No b1-final-r4 run folder, launcher-log block, grade or score exists at writing; the flight task is registered for 2026-10-30 07:00 TST and has not started.
- **Amends:** `PREREGISTER-b1-final.md`, sealed rev 3a, sha256 `4fa5db4b…f653d` (re-hashed 2026-10-30 04:40: unchanged). The sealed file is not edited; this is its dated pre-data amendment ("a change before data is a dated amendment").
- **Supersedes** `AMENDMENT-r3-2026-10-20.md` rev 4 (`187b5182…4009b`) **on the build only** (its §2 table and the F-items that name ea9cfa60). Every r3 rule not about the build stays in force for r4, including its §3 reader rules (F8 unpaired double extras → UNREADABLE → INCONCLUSIVE) and its reported-only counts.
- **Review:** a fresh Opus re-check reads this file before the flight; this author does not review itself.
- **No model/API calls, no `.env` or credentials read, no prompt/question/answer text read or printed** while writing this file.

## 1. What stays the same
- **Audio and roster:** live40 (47 items in 31 chains, 20 EASY / 27 HARD), `live40.wav`, the same wav r1, r2, r3 flew.
- **Router ON:** the launcher sets `NATIVELY_LIVE_ROUTER=1` explicitly (default ON since `eb720081`); router context `b2a43a2159a2`; router instruction and BLOCK_B as pinned by `b1-proofs.mjs` (the dry twin of 2026-10-30 03:4x printed `B1 PROOFS: ALL PASSED` on 8e82d225, ledger 04:25).
- **§1 verdict rules, §2 bars and thresholds, unchanged.** Bar 3's reference stays **r1** (p50 ≤ 4100 ms, p90 ≤ 5400 ms). No bar is changed by this amendment.
- **§3 grading:** 2 in-app gating graders (`inapp.g1`, `inapp.g2`) pinned `--model claude-opus-5-5`, `--setting-sources project,local`, memory ABSENT on every transcript, the model read from every slot's transcript (any other model is refused); r1's dispatch template byte-identical; 2 attempts per gating slot; §3.2 cost measurement and stop rule; reported arms `high`, `low` (and `captured-high` per item 9 lean extras) graded after gating, reported only. The only grading change is the timing in §5 below.
- **§4 questions and outcome table** unchanged (how they apply unwatched: §4 below).
- **§7 reported-only rows** unchanged, plus r3 §3's reported-only counts (re-ask un-marks, late-echo drops as a count only, judge-vs-play-window disagreements) and the two revive counts in §2 below.
- **§8:** a FAIL is reported to the user with ids and counts and the same-day bare arms; nothing is reverted without the user's yes in chat.

### Label: b1-final-r4, and what the launcher actually writes
- **The registered label of this flight is `b1-final-r4`.**
- **The launcher does not write that label.** `launch-b1-flight.cmd` (sha256 `a30d3e994b9574c8236c03347f0f9032b2ec6175eb89ba492d9ebbac317e4f8c`, not edited) runs `interview60.flight.mjs b1-final`. So:
  - the run folder is named **`<stamp>-b1-final`** under `MAIN\electron\test\golden\interview60.runs\`;
  - the launcher log is the shared `interview60.runs\b1-flight.launcher.log`; r4's block starts with the line `=== LAUNCHER b1-flight start … commit 8e82d2251646b2e3dd2fbf22bb1831b8bfac9232 T 2026-10-30 07:00 ===`, followed by `=== TURN REVIVE 1 ===` and the launcher's own certutil sha256 (it must equal the sha above).
- **How the reader maps it.** The b1-final-r4 run folder is the one `<stamp>-b1-final` folder whose stamp falls on 2026-10-30 and which was created between r4's launcher start line and its `=== RUN EXIT … ===` line. The sealed §5 rule "the first non-VOID `<stamp>-b1-final`, in stamp order" names b1-final's own 2026-10-11 folder and does **not** apply to r4. Zero or two candidate folders = no b1-final-r4 data (the hour was not spent → VOID per §1, retry).
- **Grading tools must be extended before any r4 grader launches** (sealed §3.5: derived copies where the label forces it, calibrated by breaking each bar once, Opus-reviewed, sha256 in the record):
  - `grade\launch-grader-b1.mjs` (`54897d08…98b919e1`) and `grade\score-b1.mjs` (`25b5ce43…84eb873c7`) accept only `--label b1-final | b1-final-r2 | b1-final-r3`, and their folder check requires `<stamp>-<label>`.
  - **Forbidden:** grading or scoring r4 with `--label b1-final`. It would accept the folder name but write grades, verdicts and logs into `flight\grade\`, which holds b1-final's own grades.
  - **Required:** a `b1-final-r4` label in both tools that (a) accepts exactly the folder named by the mapping above (`<stamp>-b1-final`, stamp 2026-10-30), (b) writes under `flight\grade-r4\`, (c) applies the §5 deadline; then `cal-score-b1.mjs` re-run on the ASCII fixture (`C:\Users\sotka\natively-fixtures\b1score-cal`) to `CAL PASSED … 0 bad`, and an Opus review. If the tool and this file ever disagree, this file governs and the reader applies it over the scorer's printed verdict (as r3 rev 4 did for F8).
- **Reader-tool versions that score r4 (rev 2, G1).** The current files score r4:
  - `SP\bundle-1\check-smoke-cues.mjs`, sha256 `4e741581e8a1481f74cabd0af7ea6b51cf560620e0095faaa7525637260212c5` (2026-10-26; adds a router-appended cue-line expectation);
  - `SP\bundle-1\smoke\read-smoke-b1.mjs`, sha256 `569df7a85cd5874e1255089c19c167bc1efe7b08043037e2cb08fa23591c0f0d` (2026-10-28; adds S-FLAG and a lost-question check inside S-H).

  Their live run is the 2026-10-29 smoke. They replace the sealed pins `c4b6a970…` (bar 4b's v5; kept as `check-smoke-cues.bak-1026.mjs`) and `a2cb436e…` (kept as `read-smoke-b1.bak-1026.mjs`). The r4 scorer's `TOOLS.cues` and `TOOLS.smoke` are re-pinned to these two sha256.
- **Obligations before the first r4 grader (rev 2, from the check):**
  - **G1:** re-pin `TOOLS.cues` and `TOOLS.smoke` as above.
  - **G2:** replace the deadline constant with the §5 deadline. `cal-score-b1` gains a case: a wrong answer graded before the deadline → FAIL; the same answer graded after it → INCONCLUSIVE.
  - **G3:** slice r4's launcher-log block.
    - Start from the start line carrying `commit 8e82d2251646b2e3dd2fbf22bb1831b8bfac9232 T 2026-10-30 07:00`.
    - Stop at the next `=== LAUNCHER b1-flight start` line or the end of the file.
    - Refuse if there are zero or two such start lines.
  - **G4:** call `check-smoke-cues` with `b1-final`, and assert that the folder it reads equals the folder from the mapping above.
  - **G5:** add a scorer row for the revive flag (§2), calibrated three ways (app logs `off`, no app line, block without the launcher line). Until that row exists, the reader applies the rule by hand to r4's launcher block and `<run folder>\natively_debug.log` only, never by running `read-smoke-b1.mjs` on the flight.

## 2. The build (departs from §8 "same HEAD, no change to code"), by the user's direction
MAIN `ea9cfa60` (`ea9cfa605d58c8c7222cafa56bfa4bbdaadad628`) → **`8e82d225`** (`8e82d2251646b2e3dd2fbf22bb1831b8bfac9232`). `ea9cfa60` is an ancestor of `8e82d225`; `git rev-parse fix/coding-style-suffix-all-gemini` = `8e82d2251646b2e3dd2fbf22bb1831b8bfac9232` (MAIN's branch, read 2026-10-30 04:38). The launcher pins `NATIVELY_FLIGHT_COMMIT=8e82d225…` and the guard refuses any other HEAD.

`git diff --stat ea9cfa60 8e82d225`: 22 files, +1340 / −30. `git log ea9cfa60..8e82d225`: 12 commits, **0 merges, 0 docs-only commits** (every commit touches code or tests; there is nothing to group). Every commit:

| Change | Commit | What it does | live40 exercises it? |
|---|---|---|---|
| D1 cue sentinel | `a73c1356` | A trimmed `__CUES__` line inside the cue block is consumed, not shown; a partial sentinel is held while streaming. Fixes r3's only FAIL (RH15). Replay: 8 of 5,766 recorded replies change, sentinel-only. | **Yes**, on every sent cue reply; changes an outcome only when the model writes a closing sentinel (9 of 1,339 cue replies). Read by bar 4c. |
| D1 tests | `1e9535dd` | Test + doc comments: a stream ending on a bare closing sentinel shows nothing. Code: `verbalStreamFilter.ts` +3/−1 (the stream-end drop). | Same path as `a73c1356`. |
| typed `__MORE__` | `784e9733` | The typed (`gemini-chat-stream`) Flash verbal branch strips the `__MORE__` offers block. Typed-prompt pin test moved to the new call line. | **No**: typed path only; the flight is hands-free. The typed prompt sha `4495445db0c2` is unchanged (proofs passed). |
| redirect front | `56d113b7` | Under the hedge, the pre-token redirect's round asks the model it names first (`primaryFirst`); the default route keeps 3.5-lite first. | **Only if** a pre-token redirect fires (a stall). Not expected; unverified for live40. |
| redirect levels | `0e712b79` | Hedge leg thinking level keyed on the model (3.5-lite HIGH, 3.1-lite LOW) instead of race position. Normal order unchanged. | **Only with** `56d113b7`'s redirect. On the normal route a no-op (same levels as r3). |
| cut-off marker | `fd02dc04` | Overlay: a Live bubble whose turn has a "(full answer)" append is dimmed and marked "(cut off)" in the render only; stored text unchanged. | **Only on an append** (sealed: any append → that turn UNREADABLE → INCONCLUSIVE). The graded in-app text is unchanged. |
| cut-off layout | `203a73d8` | The marker on its own line; the dim covers only the answer body. Render only. | As `fd02dc04`. |
| cut-off test | `20e43a8c` | Test only (no-turnId append). | No code path. |
| router evict | `cb8a3194` | `routerArbiter.evict()` also runs on turn creation and evicts the oldest finished turn (line written or never dispatched); in-flight turns stay. Keeps the turn map bounded. | **Runs on every turn creation.** Changes an outcome only when finished turns exceed `KEEP_TURNS`; whether live40 reaches that is not verified. Smoke 2026-10-28 (347fcd42) and 2026-10-29 (8e82d225) both carried it. |
| evict tests | `347fcd42` | Tests pin the in-flight and just-created guards. | No code path. |
| **turn revive** | `a162fb17` | Behind `NATIVELY_TURN_REVIVE` (unset/0 off, 1 on, anything else refuses to start). On: a "not a question" verdict parks the turn instead of closing it; a final rejoins it; a later positive that quotes its finals (overlap ≥ 0.5, ≥ 2 shared content words) revives and dispatches it; any other positive closes it and opens a fresh turn; otherwise it expires at the continuation window. New lines `[Main] turn: declined …`, `[Main] turn: revived …`. Flag off is byte-identical. Recorded losses RH19 and RE14 replay answered once with it on. | **Yes, with the flag on** (the launcher sets it): fires on every not-a-question verdict. The 10-29 smoke logged revived 2, declined 3. |
| revive review fixes | `8e82d225` | A step-aside while the voice is on opens the fresh turn already speaking; a stepped-aside outcome logs `turn: close reason=not-a-question`; tests pin the fit threshold. | Yes, as `a162fb17`. |

**Not in this build** (agenda queue of 2026-10-23, not landed): spoken-notation chunking, the coaching-card cut, the follow-up parent past 120 s, EF02, the long-question items.

### NATIVELY_TURN_REVIVE=1 — the flag row (stated rule)
- The launcher sets `NATIVELY_TURN_REVIVE=1` and writes `=== TURN REVIVE 1 ===` into its log; the guard refuses any value other than unset, 0 or 1 and names the value in its OK line.
- **The app must log `[Main] turn revive: on`** at startup in the run's app log (printed by `services/interviewerTurn.ts`).
- `score-b1.mjs` does not run this check (it runs read-smoke-b1's S-H and OBS row forms only; S-FLAG is a smoke row). So the **reader applies it**, using read-smoke-b1's S-FLAG logic: launcher log `TURN REVIVE 1` **and** app line `turn revive: on` → met. **Any other combination** (app logs `off`, or no `turn revive:` line, or the launcher block lacks `TURN REVIVE 1`) → **VOID**: the run did not test the build under its conditions (§1's VOID class, the same reason as "dist proofs after ≠ before"). A VOID is a retry under the same label, not a re-fly.
- Reported only (§7): the counts of `turn: declined`, `turn: revived`, and `turn: close reason=not-a-question` lines in the hour (counts only; these lines print no question text, but whoever counts them prints counts, never lines).

### How r4 is read
- The verdict measures **8e82d225 with revive ON** as a whole, never one commit.
- **Revive and bar 5.** A parked turn that is revived dispatches once; a positive that does not fit closes it and opens a fresh turn. A wrong fit can make a split (a double, bar 5 → INCONCLUSIVE) or a merge (an append → UNREADABLE → INCONCLUSIVE). Neither can FAIL by the sealed bar-5 rule. The replay harness found no run since 10-12 that gains a second answer; live40 under revive ON was flown once, as the 10-29 smoke.
- **r3 F1 (content protection, `2cb67958`) still flies:** the overlay is hidden from screen capture; bar 6's automated half reads session ids and the `[WindowHelper] Switching to OVERLAY` line, not pixels. Unchanged.
- **r3 F2 (dropdown pin, 3.1 Flash Lite) carries over but is not re-confirmed by the user for r4.**
  - **Evidence on this build:** the 2026-10-29 smoke (`2026-10-29T04-22-06-b1-smoke`), where the hedge was won by 3.5-lite 49/49.
  - The dry twin starts no app, so it cannot show this. r3 F2's dry-twin requirement is replaced by this smoke line, quoted in the arming record.
  - **In-hour effect, fixed now:** any in-hour answer-source or `won by` line naming a model other than `gemini-3.5-flash-lite` or `gemini-3.1-flash-lite` → **VOID**. That is not the measured condition, and a VOID is a retry. This matches r3's arming refusal and the revive-flag reasoning above.
- **r3 F3 (hedge levels):** `0e712b79` makes the levels explicit per model; the normal route is unchanged from r3.
- **r3 F4:** `[Router] session failed` before the 10th dispatch = VOID (sealed).

### The last smoke on this build
- Run **`2026-10-29T04-22-06-b1-smoke`** (MAIN 8e82d225, revive ON), read 2026-10-29 07:35: **SMOKE READ 7 PASS, 0 FAIL** (ledger). S-H 49/49 dispatches, unanswered 0, doubles 0; **S-FLAG PASS** (app logged "turn revive: on"; revived 2, declined 3); D1 PASS; D2 PASS at exactly the bar (5 utterances); S-CUE clean 49/49; hedge won by 3.5-lite 49/49.

## 3. Why
- **r3 result:** FAIL on bar 4c only (one leaked `__CUES__`, RH15), otherwise 47/47, 0 doubles, 0 wrong, acceptable 41/47, p50 3503 / p90 4427 ms (`grade-r3\R3-RESULT-pre-q.md`, `score-b1-r3.final.out.txt`). Per §8 the user decides after a FAIL; nothing was reverted.
- **The user's ruling, 2026-10-23** (`AGENDA.md` line 736, "User rulings", item 3), verbatim: **"the checkpoint flight is unwatched (best verdict INCONCLUSIVE; defects still measured)"**. Queue item 8 of the same ruling is this checkpoint flight.
- **Today's direction, verbatim: "Go as recommended"** (2026-10-30; the ledger records it at 04:38 TST, the controller's brief gives ~03:50), answering the controller's recommendation: fly 07:00 under r4, grading deferred past the weekly Claude reset. This becomes the r4 authority, quoted in the arming record.
- The user's earlier go for the build path (ledger 2026-10-28 10:00, "Yes" to the turn-revive design; 09:30 "Do as recommended, we can postpone the flight") brought revive into MAIN behind the flag; the r4 build is that MAIN.

## 4. Unwatched
- **Bar 6's human half cannot be met.** Nobody watches the overlay, so Q1 cannot be "yes". By §4's table (Q1 "not sure" → bar 6's human half not met → INCONCLUSIVE; PASS needs a "yes"), **the best verdict of r4 is INCONCLUSIVE.** FAIL and VOID remain fully possible; every other bar is still measured and reported ("defects still measured").
- **The §4 questions, per r2's precedent** (`USER-CONFIRMATIONS-b1-final-r2.md`: the user did not watch → Q1 = not sure; Q2, Q3 = not sure, reported only; not VOID because an answer was given within 12 h):
  - The controller still asks Q1–Q3 **verbatim, in one message, after playback, before any reader, scorer, grade, log or run-folder file is opened** (sealed §4; before the answers the controller may read only the Task Scheduler last-result and whether `interview60.flight.done.json` exists).
  - The answers are recorded verbatim in `USER-CONFIRMATIONS-b1-final-r4.md` and applied by §4's table. An answer of "I didn't watch" (or equivalent) maps Q1 → not sure; Q2 and Q3 → not sure (reported only) unless the user states "no" or "yes … when" for them, which then applies by the table (a sound or an app touch **during playback** = VOID).
  - **The 12 h rule stands:** any of Q1–Q3 unanswered within 12 h after playback ends = **VOID**.
    - **The anchor (rev 2)** is the end of playback as the run's timeline records it. It is read only after the answers are in.
    - "~07:30 → ~19:30 TST" is an estimate, not the anchor.
    - The controller asks early and treats **19:00 TST 2026-10-30** as the practical cutoff, so that an answer near 19:2x cannot be argued either way.
  - Grading is deferred anyway (§5), so the questions do not wait on grading and grading does not wait on them beyond this.

## 5. Grading deadline (§3.4, restated for r4)
- **Why it moves:** Claude weekly usage is **93%** (ledger 2026-10-30 04:25); the weekly reset is **Mon 2026-11-02 16:00 TST** (the controller's brief says "Sun"; 2026-11-02 is a Monday — the date and time govern).
- **Start:** the gating graders (`cwdprobe-1..3`, then `inapp.g1`, `inapp.g2`) start **no earlier than 2026-11-02 16:05 TST** (13:05Z). This replaces §3.4's "within 2 h after the last §4 answer" for r4 only; it is the user's deferral, not a usage block.
- **Deadline:** both gating graders complete, pinned, memory ABSENT by **2026-11-03 23:59 TST** (**2026-11-03T20:59:00Z**). This replaces §3.4's "later of run end + 24 h and the reset + 6 h" (and r3 F9's "run end + 24 h") for r4. Missed → **INCONCLUSIVE**; no later grade changes that (sealed).
- **Usage block after the start:** §3.4's rule stands (a usage refusal, or remaining weekly % < 1.6% → gating waits, the verdict waits) **but the deadline above does not move**.
- **Unchanged:** 2 attempts per gating slot; §3.2 (a) measured `c`, (b) stop rule for reported arms, (c) reported arms after gating; the pin, memory and transcript-model checks; the scorer is run with the user's recorded q flags.
- **Before 2026-11-02 16:05:** no `claude -p` grader runs for r4. The tool extension of §1 (label `b1-final-r4`, deadline constant) and its calibration may be prepared earlier only within the user's usage rules; its Opus review counts against the same weekly budget.

## 6. Gemini quota note
- **Quota day.** The flight (07:00–~07:35 TST) and the arms that follow it before 10:00 TST spend **quota day 2026-10-29** (Gemini resets at 10:00 TST = 07:00Z).
- **Unseen calls on that day.** On 2026-10-29 ~23:00–23:41 TST the A8 harness's `a8-mutate` ran twice with a mutant that made **real gemini-3.5-flash-lite calls** from MAIN's key (REREVIEW-tools-r1 N1, ledger 02:53 / 03:13). The count is unknown ("tens per run"; likely ≤ ~120 on 3.5-lite). These calls are **invisible to the quota ledger** the guard reads, so the guard's headroom (r3 reference: 350 on 3.5-lite vs a need of 224, with `NATIVELY_B1_EXTRA_REQUESTS=150` already reserved for script calls) **overstates** the real headroom by up to that count. If 150 reserved does not cover them and the true use was ~120, the 3.5-lite headroom is ~230 against ~224: thin, not shown.
- **If a 429 hits — what the registration already says (no new rule):**
  - The registration has **no 429-specific rule.** §9 lists "quota closes" as untested unless they happen.
  - Before T: the guard's headroom check (≥ 1.5 × need) refuses → exit 4 → no data; a retry in a new window.
  - During playback, by the bars that already exist: a 429 that fails an answer or leaves a dispatched turn with nothing shown → **bar 5 shortfall → INCONCLUSIVE, never FAIL**; a quota wall that takes the router down **> 2.0 min → VOID** (§2 bar 5, "a quota wall is minutes"); `[Router] session failed` before the 10th dispatch → VOID. A hedge leg failing while the other answers is not a failed answer.
  - The bare/captured arms after playback: a 429 there leaves an arm short; arms are reported only and gate nothing.
  - **Residual risk, named:** a quota close inside the hour is unmeasured on this build and could turn r4 INCONCLUSIVE or VOID for reasons unrelated to the code.

## 7. Residual risks / not covered
- **Best verdict INCONCLUSIVE** (unwatched). r4 can show a FAIL or that the defects are gone; it cannot PASS.
- **One run, n = 47** (sealed §9): grader noise ±2 only; sampling noise unmeasured.
- **Revive ON live:** one smoke (49 dispatches, revived 2). A misfit revive or a step-aside split is possible and lands on bar 5 (INCONCLUSIVE), never FAIL.
- **Not exercised by live40:** the typed path (`784e9733`), the redirect round and its levels (`56d113b7`, `0e712b79`) unless a stall fires, the cut-off marker unless an append happens; evict's bound unless finished turns pass `KEEP_TURNS` (unverified).
- **The D1 fix's effect on bar 4c** is only tested when the model writes a closing sentinel (~0.7% of cue replies): a clean 4c on 47 items is weak evidence.
- **Label mismatch:** the run folder is `<stamp>-b1-final`; the grading tools do not yet accept a `b1-final-r4` label nor the r4 deadline (§1, §5). Until they are extended, calibrated and reviewed, r4 cannot be graded. A mis-run with `--label b1-final` would write into b1-final's grade folder.
- **Shared launcher log** across b1 flights: the reader reads r4's block from its start line.
- **Quota:** unseen 10-29 calls (§6).
- **Windows Update night gate:** the dry twin of 03:4x exited 4 on the update gate only (ledger 04:25); unless fixed before 06:54, the guard refuses at T and no data exists (not a verdict).
- **Dropdown pin (r3 F2)** not re-confirmed by the user for r4.
- **"Go as recommended" time:** two records disagree (brief ~03:50, ledger 04:38); the words are the same; the arming record should quote the ledger.
- **Not shown here:** whether the r4 dry twin re-run passes; whether score-b1's other refusals (launcher sha binding, check-smoke-cues "newest folder") accept the r4 folder; the reported arms' grading budget after the reset.

## 8. Change log
- 2026-10-30 04:50 TST, rev 2: K1, G1, MINOR 7 applied, and G2–G5 named as obligations before the first grader (see "Rev 2 changes" at the top).
- 2026-10-30 04:40 TST, rev 1: written (this file). Supersedes r3 rev 4 on the build only; sets the r4 label mapping, the revive flag rule, the deferred grading start and deadline, the unwatched handling and the quota note. No bar changed.

## 9. Inputs read (sha256 at reading, 2026-10-30 ~04:40 TST)
| file | sha256 |
|---|---|
| `flight\PREREGISTER-b1-final.md` | `4fa5db4b8e6905c4cc09cab465b3a44ead666fdf047f3e46aee2bef6f04f653d` |
| `flight\AMENDMENT-r2-2026-10-13.md` | `8817efe3a8cfc16e47729c51d64e036f5b0212fdbab9ce0a207c7ee291d33465` |
| `flight\AMENDMENT-r3-2026-10-20.md` | `187b51823a6b868084e3ea378d57dd64ff87971fa400cef878c074af4ec4009b` |
| `flight\R3-PREP.md` | `5d5aae076730d72d8c5807221117d999ec2f0f9e20c2d60d7b4bceda12e8b5fd` |
| `flight\USER-CONFIRMATIONS-b1-final-r3.md` | `3fdf5e52ea78b89787e5bd9808a633ad18162db4851babdb9c4ba65ca4084341` |
| `flight\USER-CONFIRMATIONS-b1-final-r2.md` | `b3e370070ef7b2b2ce8403094c8cbc3845034add40a7258647055f84662fdedc` |
| `flight\launch-b1-flight.cmd` (read only) | `a30d3e994b9574c8236c03347f0f9032b2ec6175eb89ba492d9ebbac317e4f8c` |
| `flight\grade-r3\R3-RESULT-pre-q.md` | `3dbc755def7e19c2d44a253e0b3668107a4f3dce443fd110ae6ed59f913e5507` |
| `flight\grade\launch-grader-b1.mjs` (label lines) | `54897d08913e2d7a24c1816b2f395980ecd929beeb1b9eaa93dd5de698b919e1` |
| `flight\grade\score-b1.mjs` (label, deadline lines) | `25b5ce43c4067f00105531ae9426aa479a96499be67f6cce0a3262184eb873c7` |
| `smoke\read-smoke-b1.mjs` (S-FLAG lines) | `569df7a85cd5874e1255089c19c167bc1efe7b08043037e2cb08fa23591c0f0d` |
| `smoke\guard-b1.mjs` (revive lines) | `59f538735f3d95e4da090d351121bae5809c441c3bb72075ef33a5d5c2e360b8` |
| `SP\overnight-1020\LEDGER.md` (live file) | `8d336e8dc361d4b0b72ea1960a322e49c23703cabe05c3f464326c37b878a140` |
| `SP\AGENDA.md` | `615d73ef6fa6b0f206fd533d9a31f450bb98ce4260cf3b4763d235e52a0bf593` |
| git (read-only, worktree whole-turn) | `git log --oneline ea9cfa60..8e82d225`, `git diff --stat ea9cfa60 8e82d225`, `git rev-parse fix/coding-style-suffix-all-gemini` = `8e82d225…bfac9232`; `git show 8e82d225:electron/main.ts`, `…/services/interviewerTurn.ts` (log-line greps) |

## 10. Arming
- The arming record names this file's sha256 beside the sealed file's, r2's and r3's; quotes "Go as recommended" and the agenda ruling; quotes the dry twin's `B1 PROOFS: ALL PASSED`, `GUARD OK` (with `TURN REVIVE 1`) and night-gates lines from a re-run after the Windows Update fix; and records the weekly usage % at arming.
