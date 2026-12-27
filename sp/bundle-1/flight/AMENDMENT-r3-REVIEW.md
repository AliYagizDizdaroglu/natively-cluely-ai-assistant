# Review of AMENDMENT-r3-2026-10-20.md — 2026-10-20, fresh Opus, before any r3 data

- **Reviewed:** `AMENDMENT-r3-2026-10-20.md` sha256 `2570f4e879d4e2929848fe11db1dd6c06ff85281f46566a6a74b7eec50c7e0e2` (re-hashed: matches). Against `PREREGISTER-b1-final.md` (`4fa5db4b…f653d`, re-hashed: unchanged), `AMENDMENT-r2-2026-10-13.md` (`8817efe3…d33465`, matches), `overnight-1020\LEDGER.md`, the commits named in r3 §2, and `launch-b1-flight.cmd` (already pinned to ea9cfa60).
- No model calls, no `.env`.

## Verdict: READY WITH FIXES

The structure is right (whole-build attribution, bar 3 stays r1, user rules on a further INCONCLUSIVE, proofs gate at arming). But one commit is misdescribed in a way that matters for bar 6, the dropdown/hedge effect on the flight path is asserted, not established, and the answer-first re-pin rule is too thin. Fix lines F1–F11 before arming. F1, F2 and F10 are required. The rest are required wording changes plus checks on the dry twin.

## Fix lines

**F1 (required): 2cb67958 is misdescribed.** The diff does more than "toggles shell icons":
- On win32 it forces `isUndetectable = true` at boot (`main.ts` constructor: `process.platform === 'win32' ? true : settingsManager.get(...)`).
- `setUndetectable(true)` now also calls `backgroundVisibility.hide()`, which hides the tray and sets `setSkipTaskbar(true)` on every window.

State this in §2. r1, r2 and b1-final flew with the saved setting, so this is a new condition on bar 6.
- **Bar 6, automated half.** By definition it reads only electron's session id and the `[WindowHelper] Switching to OVERLAY` log line, so content protection and skip-taskbar should not change it. Require the dry twin on ea9cfa60 to show other-session 0 and `Switching to OVERLAY` ≥ 1 before arming, and quote the result in the arming record.
- **Bar 6, human half.** Content protection hides the overlay from screen capture, not from the eye. Q1 stays answerable. But no recording or screenshot can back Q1: say so.
- **Ledger 06:40.** The controller declined to ship this feature. The build flies it because the user committed it (07:15). Record in USER-RULINGS item 12 that the user accepts it riding along in r3.

**F2 (required): does the dropdown reach the flight path? Answer it in the file.**
- `LLMHelper.ts:2739` is `verbalPrimaryModel(activeModelId, VERBAL_PRIMARY_MODELS)`, so the dropdown's model can become the verbal primary.
- The launcher leaves `NATIVELY_VERBAL_PRIMARY_MODEL`, `NATIVELY_VERBAL_HEDGE` and `NATIVELY_GEMINI_THINKING_LEVEL` empty.
- `getDefaultModel()` now returns 3.5-lite only when **no model is saved**. The user's saved model governs.

State three things:
- (a) the user's saved `defaultModel` (read from settings, not `.env`);
- (b) what the in-app verbal primary and the hedge front/back resolve to on ea9cfa60 vs r2, taken from the dry twin's answer-source and `won by` lines;
- (c) if the primary moved 3.1-lite LOW → 3.5-lite HIGH: bar 3 risk (3.5 stalls under load: the 2026-09-23 latency rule FAILED), and re-derive the quota headroom (`NATIVELY_B1_EXTRA_REQUESTS=150`) for 3.5-lite.

Also: the saved model must not be 3.8 Flash (20 req/day). §3 "may change which model answers" is not enough: the reader needs to know whether it did.

**F3: hedge explicit levels (55eee88a).** The launcher leaves `NATIVELY_GEMINI_THINKING_LEVEL` empty. Say whether the env-default levels in r1/r2 already equalled front HIGH / back LOW. If they did, this is a no-op on the flight path: say so. If they did not, it is a quality/latency change: name it.

**F4: Live chip Auto at launch (9d5571eb).** State that the harness/launcher never toggles the Live chip. If it does, Auto plus a toggle could leave the chip off, the router never starts, and the run is VOID (`[Router] session failed` before the 10th dispatch). The dry twin must show the router session up. Cite that line.

**F5: re-ask un-mark (bb8a5740, 197f9f5f) vs bar 5.**
- After a failed answer the question is un-marked. A later re-detection of the same words then dispatches again: a Live re-announcement, or an STT re-emit, which F3/F3b no longer suppress once the mark is gone. live40 has no true re-asks, so that dispatch is counted as a **double**.
- State the rule for this case. A failed answer is already a bar-5 shortfall (INCONCLUSIVE), so the double changes nothing on its own. Say so, so nobody reads it as a second, independent shortfall.
- Also state the reviewed residual: a failure before the 2 s router decision keeps the mark, so that item can go unanswered (items answered < 47).

**F6: late Live echo (8d665ef9, ea9cfa60) vs bar 5.**
- The rule: ring of 3, no age limit, Live claims only, ≥ 4 content words and equal or Jaccard ≥ 0.7.
- A real follow-up restating an answered question (the "…for scale" residual) is dropped from Live only; STT still answers. The item still counts as answered, but later and via the pipeline. That moves bar 3 and bar 7, not bar 5's count.
- Name the roster(s) of the "0 wrong drops" scan, and say whether live40 was in it. If it was not, run the scan on live40's transcripts before arming.

**F7: stale not-a-question fix (69a6a25d, 341d440f).** This changes when turns close, so turns can merge or split. A split can produce a double (bar 5). A merge can produce an append ("(full answer)"), which makes the turn UNREADABLE and the run INCONCLUSIVE. State it. Also state that r2 §4's known issue (premature close) is now targeted, and is still reported under §7 if seen.

**F8: judge play-window attribution is a scorer change. Say so in those words.**
- `score-b1.mjs` is byte-unchanged, but its input (the pairs export) changes, so bars 1, 2 and 5 are read through a changed instrument.
- **Comparability:** the 117-run replay changed only r2 turn:30. r1's 44/47 and b1-final's reading are therefore unchanged under the new judge, and bar 1 vs r1 stays comparable. r2 would have been readable on bars 1–2 under it, and stays unscored by choice.
- **New failure mode to state:** "claimed items skipped" can leave a double's extra answer unpaired. Bar 1 counts a double's extra for wrong, so confirm such an answer still reaches the wrong-check. If it does not, it is UNREADABLE.
- Name the judge's sha before and after. Check whether score-b1 or the grader launcher hash-binds the judge or the export, because a binding refusal at grading time would be a VOID-like stall.
- Calibrate once with the known case: r2 turn:30 → EF05.

**F9: stale dates in inherited rules.** §3.4's deadline names "the reset + 6 h = Mon 2026-10-12 22:00" and §3.2 names the old weekly figures. Restate both for r3: run end + 24 h, the current reset date, and the stop rule with the current weekly %. Also say whether USER-RULINGS item 9 branch A's after-reset arms (twins, cue content, blind L/S) still apply, or are re-asked.

**F10 (required): the re-pin rule for answer-first is too thin.**
- A "one-line addendum" cannot carry what the re-pin changes. Answer-first is a prompt change, so it moves bar 1 (quality), bar 3 (TTFT), bar 4 (cue blocks and CUE_RULE) and bar 2 (if the Live router instruction changes).
- It breaks the launcher's pinned typed prompt `4495445db0c2`, `CUE_RULE` `8e15e4e7dd41` and possibly the router instruction `e29bf3810128`, BLOCK_B `e11c240063ea` and context `b2a43a2159a2`.

Require a full dated addendum with:
- (a) the A/B pass record path, its sha and verdict, per path (pipeline arm, Live-router arm). Say what happens if only one path PASSES: land that one only, or none;
- (b) the old → new value of every pinned sha;
- (c) whether the router instruction changed. If it did, bar 2's "the instruction is r1's" no longer holds: say so, and drop "no routing claim" comparability vs r1;
- (d) a fresh Opus re-check of the addendum before arming;
- (e) a cut-off: if the A/B lands after registration / the MAIN freeze, it does not fly in r3.

**F11: what the user must do. Add these to §5:**
- (a) Before T, confirm the dropdown model and do not change it (F2).
- (b) Do not press the background-toggle shortcut (`general:toggle-background`) during the run.
- (c) Quote USER-RULINGS item 12, including the F1 ride-along, before arming.
- (d) The window must keep the MAIN freeze from registration to the end of the arms. That freeze includes Codex or other sessions, because 2cb67958 shows MAIN can move overnight.

## Checked and fine
- r3 §2's commit list matches the ledger (S0–S4 merges, 2cb67958 position). The launcher pins `NATIVELY_FLIGHT_COMMIT=ea9cfa60…`, ROUTER=1, ROSTER=live40, arms `high,low,captured-high`, drill empty.
- Screenshot chain and the 15 s clock: live40 has no screenshot items, so they are not exercised. Add one line saying so.
- `365348c5` (listener cleanup) is typed-stream only; the flight is hands-free.
- Router default ON: the launcher sets it explicitly, so no change.

## Not shown (this review did not verify)
- The user's saved model and what `verbalPrimaryModel` returns for it (F2).
- Whether the harness touches the Live chip (F4).
- Whether score-b1 binds the judge's sha (F8).
- Whether the env-default thinking levels equal HIGH/LOW (F3).
- Whether undetectable mode alters the overlay show path beyond content protection and skip-taskbar (F1).

Each is an arming check, not a reason to stop. The tool budget (10) was spent.

## Re-check rev 2 — 2026-10-20, fresh Opus

- **Checked:** rev 2 sha256 `b0383756…cf3b` (re-hashed: matches). Code read at `ea9cfa60` via `git show` (main.ts, WindowHelper.ts). No model calls, no `.env`.

### Verdict: READY (arming is conditional on the checklist below)

| F | State | Why |
|---|---|---|
| F1 | CLOSED | Citations hold: `main.ts:372` forces `isUndetectable` on win32; `:388-391` set content protection; `WindowHelper.ts:64-75`; `setUndetectable` `:3301-3309`. There is **no mitigation**, and rev 2 says so honestly (a declared risk, not a fix). The automated half stays log-based: `Switching to OVERLAY` is logged at `WindowHelper.ts:588`, before any pixels. New, not stated in rev 2: on win32 with protection on, the overlay show path takes the "opacity shield" branch (`WindowHelper.ts:625-640`: show at opacity 0, then opacity 1 after 60 ms). r1/r2 took the `else` branch if their saved setting was off. So the log line can pass while the overlay is invisible to the eye. Only Q1 catches that. Boot hide: `setUndetectable(true)` returns early because the constructor already set it to true, and the only other `backgroundVisibility.hide()` is the shortcut handler (`:413`). Tray and taskbar are therefore probably untouched at boot. The dry twin decides. |
| F2 | CLOSED | The user pins 3.1 Flash Lite before T (§5). The dry twin's answer-source and `won by` lines must name only 3.5L/3.1L, or arming is refused. |
| F3 | CLOSED | The dry twin's level lines decide; both branches are pre-stated, including the headroom re-derivation. |
| F4 | CLOSED | The router session must be up on the dry twin; failure before the 10th dispatch = VOID. |
| F5 | CLOSED | The double is folded into the existing shortfall; the residual below 47 is stated. |
| F6 | CLOSED | The live40 scan is required before arming. |
| F7 | CLOSED | Split → double and merge → append → UNREADABLE are both stated. |
| F8 | CLOSED | Named as a scorer change; blobs `9c0ea5fa` → `97ee2a15`; r2 turn:30 → EF05 calibration; the unpaired-extra check is there. |
| F9 | CLOSED | Deadline = run end + 24 h; reset and usage % filled at arming; item 9 is re-asked. |
| F10 | CLOSED | Full addendum (a)–(c), a fresh Opus re-check before arming, and the cut-off are all in §4. |
| F11 | CLOSED | (a)–(d) are all in §5. |
| Screenshot line | CLOSED | Present in §2. |

### Confirm at arming (dry twin on ea9cfa60)
- [ ] HEAD = `ea9cfa60` (or the addendum's HEAD), clean tree, prompt proofs pass.
- [ ] F1: other-session 0 and `Switching to OVERLAY` ≥ 1, both quoted. Log `[AppState] Initialized with isUndetectable=true`. Record whether `[Stealth] setUndetectable` appears, and whether the tray and taskbar disappear.
- [ ] F1 (new): the user **sees** the overlay after a dry-twin show (opacity-shield branch), before T.
- [ ] F2: the user sets 3.1 Flash Lite and confirms it. Answer-source and `won by` lines show only 3.5L/3.1L, quoted beside r2's.
- [ ] F3: the hedge front/back level lines. If r2's front was LOW, re-derive the `NATIVELY_B1_EXTRA_REQUESTS=150` headroom for 3.5L.
- [ ] F4: router session-up line; no `[Router] session failed`.
- [ ] F6: the echo-drop scan on live40 transcripts, quoted.
- [ ] F8: no judge or export hash binding in score-b1 or the grader launcher; r2 re-export shows turn:30 → EF05.
- [ ] F9: current weekly reset and usage %; item 9's extras re-asked.
- [ ] F10: answer-first is NOT in MAIN, or its addendum plus Opus re-check is done.
- [ ] Item 12 quoted, with the F1 ride-along accepted. MAIN freeze declared (Codex included). T named, quiet machine from T−15.
- [ ] Arming record holds the shas of rev 2, the sealed file and r2.

**Not shown:** whether any other code path calls `backgroundVisibility.hide()` at boot (only main.ts was grepped). Whether the 60 ms opacity restore ever fails on this machine. The dry-twin outputs themselves.
