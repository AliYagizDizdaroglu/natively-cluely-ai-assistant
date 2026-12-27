# Amendment r3 to PREREGISTER-b1-final.md — 2026-10-20 (Tue), rev 4 (2026-10-21), written before any b1-final-r3 data

- **Rev 4 changes** (Opus re-check of rev 3 `f749c366…118db4`, READY WITH FIXES): §3 F8's reader rule makes bar 1's wrong half UNREADABLE (the INFO line prints a count, not a turn); §3's late-echo count is reported as a count only, since the line prints question text.

- **Rev 3 changes** (review of rev 2 `b0383756…edcf3b`):
  - R1: §3 F8's unpaired-double check is replaced by a reader rule: `double-extra answers ungraded` > 0 means UNREADABLE and INCONCLUSIVE.
  - R2: §3 adds four reported-only counts (§7): re-ask un-marks, Live late-echo drops, S1 stale-verdict drops (not observable in logs), and judge-vs-play-window disagreements.
  - R3–R5: `R3-PREP.md` only (amendment status, grader status, cal-score-b1 re-run, user duties 8–13).
  - R6: the rev 2 list's F11 now points to §5.

- **Amends:** `PREREGISTER-b1-final.md`, sealed rev 3a, sha256 `4fa5db4b…f653d` (re-hashed 2026-10-20: unchanged). It supersedes `AMENDMENT-r2-2026-10-13.md` (`8817efe3…d33465`) on the build only. The sealed file is not edited.
- **Why:** r2 was INCONCLUSIVE (MAIN `1ad5dc4b`) for two reasons: bars 1–2 were UNREADABLE on turn:30, and bar 6's human half was not met (unwatched, Q1 = not sure). §8 says a second INCONCLUSIVE goes to the user. The user directed on 2026-10-20: "prepare the app for the next flight". This becomes USER-RULINGS item 12, quoted at arming (§6).
- **Rev 2 changes** (review `AMENDMENT-r3-REVIEW.md` of rev 1 `2570f4e8…c7e0e2`): F1 2cb67958 restated with its stealth effect; F2 dropdown model pinned; F3 hedge levels; F4 Live chip; F5–F7 bar-5 effects of the turn fixes; F8 judge = changed scorer input; F9 dates re-asked; F10 the answer-first landing needs a full addendum plus an Opus re-check; F11 user duties → §5; screenshot chain not exercised.

## 1. What stays the same
- Same as r1/r2: live40 (47 items, 20 EASY / 27 HARD), router ON, attended. §1 verdict rules, §2 bars, §3 grading, §4 questions and outcome table, §6 watch sheet, §7 reported-only rows. Bar 3's reference stays r1 (p50 ≤ 4100, p90 ≤ 5400).
- Grading: 2 in-app gating graders pinned to `claude-opus-5-5`, `--setting-sources project,local` (memory-clean). The model is read from each slot's transcript; any other model is refused.
- Router: default ON since `eb720081`. The launcher still sets `NATIVELY_LIVE_ROUTER=1` explicitly.
- Label **`b1-final-r3`**; the grader launcher's label is the same. A further INCONCLUSIVE goes to the user.

## 2. The build (departs from §8 "same HEAD, no change to code"), by the user's direction
MAIN `999b5152` → **`ea9cfa60`** (`ea9cfa605d58c8c7222cafa56bfa4bbdaadad628`). Launcher `launch-b1-flight.cmd` is already pinned to it (sha256 `147eb1e9…edd12c`).

| Change | Commit(s) | What it does |
|---|---|---|
| records | `1ad5dc4b`, `cad31e77` | Docs only. |
| router default | `eb720081` | Router ON unless `NATIVELY_LIVE_ROUTER=0` (item 11). |
| screenshots | `f955542c`, `cf5feb00`, part of `9d5571eb` | Image chain 3.5L HIGH → 3.1L LOW → Gemma 31B; screenshot clock 15 s. live40 has no screenshot items: **not exercised**. |
| ipc | `365348c5` | Typed-stream listener cleanup. Typed path only, so not exercised hands-free. |
| models, Live | `9d5571eb` | Dropdown default 3.5 Flash Lite (only when nothing is saved: `CredentialsManager.ts:215-217`); 3.8 Flash added; Live chip starts Auto. |
| hedge levels | `55eee88a` | Hedge front HIGH, back LOW whatever `NATIVELY_GEMINI_THINKING_LEVEL` says (`LLMHelper.ts:3148, 3571`). |
| windows stealth | `2cb67958` | User's commit (see F1 below). |
| not-a-question | `69a6a25d`, `341d440f` | A stale "no" verdict is dropped when the turn grew, or a Live mark/text joined it. |
| re-ask | `bb8a5740`, `197f9f5f` | A failed answer un-marks its question, so a re-ask is answered. |
| late Live echo | `8d665ef9`, `ea9cfa60` | Stale if the Live text matches one of the last 3 answered questions: no age limit, Live claims only, ≥ 4 content words, equal or Jaccard ≥ 0.7. |
| judge | `889da817`, `7d2503e2` | A misheard turn is paired to the one item whose play window holds it. |

**F1 (2cb67958).** On win32, `main.ts:372` forces `isUndetectable = true` at every boot and ignores the saved setting. `main.ts:388-391` then turns on content protection: `WindowHelper.ts:64-75` calls `setContentProtection(true)` on the overlay and launcher, which hides them from screen capture and recording, but not from the eye. `setUndetectable(true)` (`main.ts:3301-3309`) also calls `backgroundVisibility.hide()`, which hides the tray and sets skip-taskbar. Whether this runs at boot or only on a toggle is not verified; the dry twin shows it.
- **No mitigation exists in the build.** There is no env override (grep finds none), and a settings toggle does not survive the launcher's fresh boot.
- **Risk declared before data:** no screenshot or recording can back Q1; Q1 rests on the user's eyes alone.
- **Bar 6's automated half is unchanged.** `observe-session.ps1` reads electron's session id and the `[WindowHelper] Switching to OVERLAY` log line, not pixels.
- **Arming requires** the dry twin on ea9cfa60 to show other-session 0 and `Switching to OVERLAY` ≥ 1, quoted in the arming record.
- **Ride-along:** the controller declined to ship this feature (ledger 06:40). It flies because the user committed it (07:15). Item 12 must record that the user accepts it in r3.

**F2 (dropdown).** `LLMHelper.ts:2739` makes the user's saved model the verbal primary, because the launcher leaves `NATIVELY_VERBAL_PRIMARY_MODEL`, `_HEDGE` and the thinking level empty (lines 60-63). With the hedge on, 3.5L answers first whichever Flash Lite is primary (`verbalPrimaryModel.ts` header). A saved non-Flash-Lite model (3.8 Flash: 20 req/day) is not covered by that guarantee.
- **Pin: the user sets the dropdown to Gemini 3.1 Flash Lite before T and does not change it.** It is the measured r1/r2 condition.
- Why the user and not the guard: the saved model lives in the encrypted credentials store, which no script reads.
- The dry twin's answer-source and `won by` lines must name only 3.5L/3.1L; any other model refuses arming. The arming record quotes them beside r2's.

**F3 (hedge levels).** Whether r2's front leg already ran HIGH under the empty env (code default LOW, `geminiThinking.ts`) is not verified here. The dry twin's level lines decide:
- **If the r2 front was LOW:** r3's front HIGH is a quality and latency change. 3.5 HIGH stalls under load (latency rule FAIL 2026-09-23), so bar 3 is at risk. Re-derive `NATIVELY_B1_EXTRA_REQUESTS=150` headroom for 3.5L.
- **Otherwise:** a no-op on the flight path.

**F4 (Live chip).** The launcher sets no Live-chip value (grep: none). The harness toggling it is not verified. The dry twin must show the router session up. A `[Router] session failed` before the 10th dispatch = VOID.

## 3. How r3 is read
- The verdict measures **ea9cfa60** as a whole, never one commit.
- **F5 (re-ask):** a failed answer un-marks its question. A later re-detection then dispatches again and counts as a double. That failure is already a bar-5 shortfall (INCONCLUSIVE), so the double is not a second, independent shortfall. Residual: a failure before the 2 s router decision keeps the mark, so the item can go unanswered (< 47).
- **F6 (echo):** a real restatement of an answered question is dropped from Live only; STT still answers. The item still counts, later via the pipeline, which moves bars 3 and 7, not bar 5. The ledger's "0 wrong drops" scan does not name its roster, so **run it on live40's transcripts before arming** and quote it.
- **F7 (not-a-question):** the fix changes when turns close. A split can make a double (bar 5); a merge can make an append, which leaves that turn UNREADABLE and the run INCONCLUSIVE. r2 §4's premature close is now targeted and is still reported under §7 if seen.
- **F8 (judge): this is a scorer change.** `score-b1.mjs` is unchanged, but its input changed (judge blob `9c0ea5fa` → `97ee2a15`), so bars 1, 2 and 5 are read through a changed instrument.
  - Comparability: the 117-run replay changed only r2's turn:30 (? → EF05), so r1's 44/47 is unchanged and bar 1 vs r1 stays comparable. r2 is not re-scored.
  - Hash binding: grep finds no judge sha binding in `score-b1.mjs` or the grader launcher. Confirm at the dry twin.
  - Calibration before arming: re-export r2 and show turn:30 → EF05.
  - **Unpaired double extras (reader rule).** If score-b1's INFO line shows `double-extra answers ungraded` > 0 means bar 1's wrong half is UNREADABLE and the run is INCONCLUSIVE; the reader reports the count. The reader applies this over the scorer's printed verdict.
    - Why: the sealed rule says a double's extra answer "counts for wrong only". The scorer (`score-b1.mjs:294-298`) counts an unclaimed extra that has a claimed sibling as bar 5 only. That extra never reaches bar 1's wrong check, and the scorer does not print UNREADABLE for it.
    - This is consistent with the sealed rule: an extra that cannot be graded leaves its wrong half unread, the same as §3's "unclaimed or ungradeable … UNREADABLE".
- **Reported only (§7), no bar:**
  - re-ask un-marks: count of `[Main] answer failed turn=… kind=…: question un-marked answered (a re-ask is answered)` (`main.ts:2680`);
  - Live late-echo drops in the hour: count of `[Main] dispatch: drop source=live … reason=late-echo age=…` (`main.ts:2181`). `ChipDeduper.ts:224-236` returns the reason but logs nothing itself. That line also prints the question text, so whoever counts it reports the count only and never prints the matching lines;
  - S1 stale-verdict drops: **not observable in logs.** `services/interviewerTurn.ts:268` drops the stale "no" without logging it. Its caller `main.ts:1044` also logs nothing about the drop;
  - score-b1's `judge item vs play-window item disagree` count (S4).
- **F9 (dates):** §3.4's deadline becomes run end + 24 h. The current weekly reset and usage % are filled at arming. Item 9's lean extras and after-reset arms are re-asked at arming, not assumed.

## 4. F10: answer-first landing
If the A/B (`overnight-1020\af`, plan `5e149d73…`) lands in MAIN before registration, r3 needs a **full dated addendum plus a fresh Opus re-check before arming**. The addendum gives:
- (a) the A/B pass record path, sha and verdict per path (pipeline, Live router); if only one path passes, only that one lands;
- (b) old → new for every pinned sha: typed prompt `4495445db0c2`, `CUE_RULE` `8e15e4e7dd41`, router instruction `e29bf3810128`, BLOCK_B `e11c240063ea`, context `b2a43a2159a2`;
- (c) if the router instruction changed, bar 2's "r1's instruction" no longer holds and the routing comparability vs r1 is dropped.

If the A/B lands after registration or during the MAIN freeze, it does not fly in r3.

## 5. What the user must do
- Name T. Quiet machine from T−15 to the end of playback.
- Before T: set the dropdown to Gemini 3.1 Flash Lite and confirm it (F2). Do not change it.
- **Watch the whole hour on the overlay.** Hands off. Mouse-wheel scrolling is allowed. Do not press the background toggle (`general:toggle-background`).
- After playback, before any output is opened, answer Q1–Q3 verbatim as in `USER-CONFIRMATIONS-b1-final.md`. Q1 "yes" is needed for a PASS; no answer within 12 h = VOID.
- Approve item 12, including the F1 ride-along. Keep the MAIN freeze, Codex and all other sessions included, from registration to the end of the arms.

## 6. Arming
- The guard pins ea9cfa60 (or the addendum's HEAD) and a clean tree. Prompt proofs must pass; a refusal means no arming.
- The arming record holds: this file's sha beside the sealed file's and r2's; item 12 quoted; the F1, F2, F3, F4 and F8 dry-twin lines; the F6 live40 scan.
- No model calls and no `.env` access were made writing this amendment.
