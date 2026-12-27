# REV10-CHECK: scoped re-check of PREREGISTER-followup-live.rev10.md

**Verdict: READY FOR P5r.** All six REV9-CHECK findings are fixed as specified, and the controller ruling of 10-28 ~01:30 ((b) applies to P\*'s decider only; P\*'s dups stay under `spoke` and block) is applied the same way in every place it touches. Nothing else changed from rev9. P5r is still one round, on the same 12 runs, with the same 2/h lower-reading limit, and calibration (1)-(5) still comes before any count. There is one IMPORTANT finding (1), but it does not affect P5r: the startMeeting guard's "no meeting active ⇒ no router session" claim fails in two pre-existing races. Findings 1-3 should land before freeze and code. None of them changes a P5r count.

Method: I diffed rev9 against rev10 in full (every hunk maps to section 17). I read USER-RULINGS.md and REV9-CHECK.md. I read code at 347fcd42 read-only, via `git show` to the scratchpad: main.ts, ipcHandlers.ts, routerArbiter.ts, and router-default/router-hour-read.mjs. No log read, no model or API call, no .env, no count computed.

## Scope answers
- **REV9 finding 1 (ruling).** Applied consistently everywhere:
  - 1.3: the `answered` bullet is decider-only. The `prev-unshown` row reads "decider by `answered` OR a dup by `spoke`". The `stray-output` row is unchanged. The "Not unclean" line and the cascade both carry the dup clause.
  - Section 0 bullet and 4.2 `sim-f`: decider-only.
  - P5r (b): a dup line with `route ≠ hard` and `live_words > 0` counts under both readings, as in P5 interpretation 7. "(b) is never applied to a dup line" is stated.
  - B3 (i): a row-3 dup with 7 or 8 words is blocked under both readings via `stray-output`. That matches the table.
  - B3 (ii): a row-4 P\* (decider 5 words, upper only) plus a 7-word dup is blocked under both readings via `prev-unshown`. That is correct by table order.
  - P5r mutants:
    - "threshold 7/9 → B1/B2": correct, now that dups carry no threshold.
    - "(b) on P\*'s dups → B3": B3 (ii) kills it, whichever path the mutant patches.
    - "(b) on stray-output → B5 and B3 (i)": correct.
  - Section 7: the row-3 dup unit flipped to blocked, a row-4 short-decider + 3-token-dup unit was added, and so was a "(b) on dups" mutant.
  - Section 8 and section 17: consistent.
- **REV9 finding 2 (guard).** Written as specified: `wasActive` is read just before `:2019`, and there is a unit and a mutant. The call-site and line claims hold at 347fcd42:
  - `:1977` has no guard; the `await` is at `:1989`; `:2019` sets the flag; `:2025` is `resetTurn`.
  - `:2057` is the check inside `setTimeout(…, 0)`; `:2079` starts the session.
  - `:2129-2133` starts the session only when `isMeetingActive`.
  - `:2414` returns early on an existing session; `:2428-2434` nulls it.
  - `endMeeting` runs `:2510` stop → `:2518` 250 ms wait → `:2522` flag off.
  - Callers: `ipcHandlers.ts:2307`, and in main.ts `:3795` and `:3899`.
  - The derived claim "no meeting active ⇒ no router session" is not true in every case (finding 1 below).
- **REV9 findings 3, 4, 5.** Fixed as worded:
  - 3: superset prose in 1.3 and section 8, with the 10-26 05:22 example.
  - 4: the off→on sentence is qualified; one unit now dispatches before the restart, and a Live-off-start unit was added.
  - 5: "logged row 1 → as rows 2/4".
- **REV9 finding 6 / 5.12.** It is report-only. It is not in the verdict ladder ("adds no bar"; bars 5.1-5.11 are unchanged). It is carried into `sim-f` and into the flight.
- **`exempt=a|b|-` (added beyond the brief).** Sound overall:
  - The field goes on row-5 lines. Appended turns write row-5 lines too (`routerArbiter.ts:455`), so 5.12's "appended included" is covered.
  - Flag off writes no field, with a unit, so flag-off lines are byte-identical.
  - The flag-on readers parse key=value pairs (`router-hour-read.mjs:119-121`, `kv(msg)`), so an extra trailing field does not break them.
  - Two small gaps remain (findings 2 and 3).
- **Nothing else changed.** Every diff hunk is named in section 17.
- **P5r rule.** Unchanged: the 12 runs, the same M, 2/h on the lower reading, one round, "no other reading or variant substituted", and calibration (1)-(5) before any count. A1-A6, B1, B2, B4 and B5 are verbatim.

## Findings

### 1. IMPORTANT (non-blocking for P5r): "`wasActive === false` ⇒ no router session" fails in two pre-existing races
- **Evidence.** A router session can outlive its meeting in two ways:
  - **(i) Start during the end-wait.** A `startMeeting()` inside `endMeeting()`'s 250 ms wait (`:2518`) does this:
    - It sees `wasActive = true`, so it makes no reset. Rev10 covers this much.
    - Its `setTimeout(0)` init passes `:2057` (the flag is still true) and starts a new session at `:2079`.
    - Then `endMeeting` sets `isMeetingActive = false` at `:2522`.
    - That session now runs with no meeting active. It keeps hearing audio, because the captures were restarted at `:2071`.
  - **(ii) End during the audio-config await.** `endMeeting()` completes during `await this.reconfigureAudio(…)` (`:2064`, taken when `metadata.audio` is set). The `:2057` check has already passed, so `:2079` starts a session after the meeting has ended.
  - In both cases the next `startMeeting()` sees `wasActive === false` and calls `meetingStarted`. `startRouterSession()` then returns early at `:2414` and keeps the old session, with whatever Live heard and said in it. So the first turn of the new meeting skips the parent events against a session that is not new. That is exactly the case REV9-CHECK 2 closed.
- **Effect on P5r.** None: each of the 12 runs has one `Starting Meeting` line. The races are narrow, and they are app bugs of the BUG-02 class.
- **Fix.** Call `meetingStarted(at)` only when `wasActive === false && this.routerSession === null`, both read just before `:2019`. In the normal flow the session is always null there: endMeeting nulls it at `:2433`, and outside a meeting `:2129` never starts one. The guard is therefore stricter only in the race cases.
  - Change 1.3's "implies" sentence and residual 8 (iii) to name the two races.
  - Add a unit: "router session still set while no meeting is active → no reset".
  - Extend the mutant to "routerSession condition dropped".
  - Optionally, report the leak itself as a separate app defect.

### 2. MINOR: `exempt=` is single-valued with no precedence
- A meeting-first t can also meet the `b` definition, judged against rev8's P\* from the previous meeting. Rev10 doesn't say which value is written.
- **Fix.** State "`a` takes precedence (b is not evaluated for a meeting-first t)", and add that case to the unit.

### 3. MINOR: the flight can't produce 5.12 (a)'s "rev8 events that would have blocked it" from `exempt=a` alone
- Section 5 says the flight's listing is read from the `exempt=` field. That field carries only the class, not the event.
- **Fix (either):**
  - write the rev8 first-match event into the field (e.g. `exempt=a:router-change`); or
  - say the flight reports (a) items without events. In the app, that event is always at least `prev-missing` or `router-change`.

## Checked and holding
- Table order still gives `prev-unshown` before `stray-output` for a P\* dup at rows 2/4/6. At rows 3 and 5, a P\* dup blocks only with `firstTextAt` in W, which is stated in the "Not unclean" parenthetical.
- `routerArbiter.ts:441-463`:
  - the row-5 branch covers appended turns (`route=invalid`, `reason=appendReason`);
  - `live_words` is the decider's token count;
  - the line is written once (`lineWritten`).

## Not checked
- Nothing was built or run: no counter, no units, no `sim-f`. The races in finding 1 were read, not reproduced.
- P5's `counter.mjs` dup-line handling (interpretation 7) was taken from rev10's and REV9-CHECK's description, not re-read.
