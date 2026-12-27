# REV9-CHECK: scoped re-check of PREREGISTER-followup-live.rev9.md

**Verdict: FIXES NEEDED.** One blocking finding (1): rev9 contradicts itself on how a parent's `dup` RTs are judged, and P5r's calibration case B3 writes that contradiction into the counter, so the counter can't be built without making a choice first. After fix 1, plus the one-sentence prose fix in 3, rev9 is ready for P5r. Findings 2, 4 and 6 must land before freeze and code, but they don't change a P5r count.

Method: I read rev8, rev9, USER-RULINGS.md, P5/RESULT.md, P1/RESULT.md and P5/counter.mjs. I read code at 347fcd42 read-only (`git show` to the scratchpad: routeReader.ts, routerArbiter.ts, routerWiring.ts, LiveRouterSession.ts, main.ts, ipcHandlers.ts). From the 12 run logs I read only structure: marker-line counts, the decision lines' reason and word-count fields, and the connect lines' context sha12/chars. No answer or prompt text, no model or API call, no .env.

## Scope answers
- **(1) (a) and (b) as ruled, nothing looser.** (a) is faithful and stricter than the ruling: it keeps `prev-undispatched`, `prev-undispatched-late` and `stray-output` for a meeting-first turn. Its wiring is correct for the normal start/end path, but it has a hole on a second `startMeeting` (finding 2). (b)'s predicate is the app's `MIN_WORDS` = 8 rule (`routeReader.ts:3`, `:38`) and was fixed before any count. But its treatment of a parent's `dup` RTs is inconsistent (finding 1), and its prose overstates "exactly too-short" (finding 3).
- **(2) P5r rule.** It can't be renegotiated: the same 12 runs (P5's `run.mjs` selector), the same M, the same 2/h lower-reading limit, one round, "no other reading or variant substituted", and calibration steps (1)-(5) before any count. PASS.
- **(3) P1 context pin.** It can be checked and it blocks. I verified that all 21 `session connect` lines in the 12 runs read `context_sha12=b2a43a2159a2 context_chars=266`. Checks (1)-(4) are refusals, and 5.7 makes a mismatch VOID. PASS.
- **(4) Nothing else changed from rev8.** The full diff matches change-log section 16 hunk for hunk. Bars of section 5 are unchanged except the context entry in 5.7's sha list. PASS.

## Findings

### 1. BLOCKING: a parent's `dup` RTs are judged three different ways; P5r's B3 has no consistent counter
- **Code table (1.3, line 152).** `stray-output` = "an `unpaired` or `dup` RT, **not P\*'s decider** and not in `t.rts`, `firstTextAt` in W, `spoke(r)`". A dup of P\* is not P\*'s decider, so with `spoke` it blocks t through `stray-output` whatever P\*'s row is. That makes (b) irrelevant to P\*'s dups in the code.
- **Section 7 unit, line 507.** "a hard P\* with a 7-token ended dup → not blocked, 8 → blocked". By the table, the 7-token case is blocked (`stray-output`). A row-3 P\* can't be `prev-unshown` at all (that rule needs rows 2/4/6), so "8 → blocked" can only come from `stray-output`, which fires for 7 tokens too.
- **P5r B3, line 463.** "a `dup` line of P\* (P\* row 3, so only the dup can make it unshown) … 7 words → not blocked; 8 words → blocked both". Its premise contradicts the table (row 3 is never unshown). It also contradicts rev9's own scoping at lines 445 and 579 ("`spoke` for … `stray-output` is P5's") and P5 interpretation 7, where a dup of a non-unshown-row P\* is `stray-output`. A counter that passes B3 has to apply (b) to P\*'s dups on the `stray-output` path. That makes the offline reading looser than the code table. It is also an unstated change to `stray-output`, the rule (b) claims not to touch.
- **Rows 2/4.** P5r maps a P\* dup with fewer than 8 words to "neither reading". The code table still blocks it through `stray-output`.
- **Fix (choose one, write it into 1.3, section 7, P5r and change log section 16 before P5r runs):**
  - **(i), recommended as the minimum that is nothing looser.** (b) applies to P\*'s decider only. P\*'s dups stay under `spoke` (table unchanged). B3 becomes: 7 words → blocked (`stray-output`), 8 → blocked. The line-507 unit flips the same way. P5r: a P\* dup line with `route ≠ hard` and `live_words > 0` → both readings, as P5 did. Data impact is at most the 8 dup lines.
  - **(ii)** If (b) is meant to cover P\*'s dups (arguably inside the ruling's "pipeline-shown parent's Live words"):
    - edit the `stray-output` row to exclude every RT with `turn === P*`;
    - judge P\*'s dups with `answered` at every P\* row, including row 3 (state the row-3 extension explicitly, since `prev-unshown` is limited to rows 2/4/6);
    - add a residual and a mutant for it.

### 2. IMPORTANT: a second `startMeeting` without `endMeeting` resets the slot but keeps Live's session
- **Evidence.**
  - `startMeeting` (`main.ts:1977`) has no `isMeetingActive` guard.
  - It is reachable from IPC `start-meeting` (`ipcHandlers.ts:2307`), the calendar's `start-meeting-requested` (`main.ts:3899`) and autostart (`:3795`).
  - `startRouterSession` returns early when `this.routerSession` exists (`:2414`). So in a meeting that is already running, `meetingStarted(at)` after `resetTurn()` (`:2025`) re-arms meeting-first while the same Live session, with its memory of the earlier turns, keeps running.
  - The next dispatched turn then skips `prev-unshown`, `prev-appended`, `prev-open` and `prev-superseded` against a parent that Live still holds. Rev9's justification ("the router session is new", residual iii) assumes `endMeeting → stop()`.
- **Effect on P5r.** None: each of the 12 runs has exactly 1 `Starting Meeting` line.
- **Fix.** Call `meetingStarted(at)` only when no meeting was active before `:2019` (capture `wasActive`), or only when `this.routerSession === null`. Add a unit ("second `startMeeting` while active → no meeting-first reset; the next turn keeps rev8 rules") and a mutant.

### 3. IMPORTANT (text only, fix with 1): the (b) prose overstates "exactly the app's `too-short` condition"
- `checkCompleted` returns the first failing reason (marker `:35` > too-long `:36` > incomplete `:37` > too-short `:38`). The rev9 predicate `ended && tokens < 8`, taken alone, is therefore a superset of the reason the app logs as `too-short`. It also exempts ended texts of fewer than 8 tokens that the app logs as `marker` or `incomplete`/`incomplete-after-show`.
- The rationale then says marker and incomplete answers are not exempted. That is true only at 8 or more tokens.
- This matters in the data: the one real appended turn (10-26 05:22) is `incomplete-after-show`, `live_words=7`. As a simulated row-6 parent, the formula (and P5r's "else neither") calls it not answered; a reading of "reason = too-short" would call it answered.
- The formula, the P5r mapping and the units agree with each other. Only the prose is wrong.
- **Fix.** Say "the app's `MIN_WORDS` threshold (the `:38` predicate) on any ended RT, a superset of the logged `too-short` reason: it also exempts ended texts under 8 tokens that the app reports as `marker` or `incomplete`". Add that to (b)'s residual. No rule change; still fixed before P5r.

### 4. MINOR: "a Live-mode off→on restart is not a meeting start" is only true once a turn has been dispatched
- If a meeting starts with Live `off` (or with no dispatch yet) and is switched to `auto`, `meetingFirstTaken` is still false. By the definition, the first dispatched turn is then meeting-first and skips `router-change`.
- That is safe, because nothing earlier was dispatched and the session is new. But it contradicts the sentence in 1.3, and the section 7 unit ("off→on restart → its first turn blocked `router-change`") only holds if the test dispatches a turn before the restart.
- **Fix.** Qualify the sentence and set up the unit to dispatch a turn before the restart.

### 5. MINOR: P5r doesn't state how a logged row-1 line feeds the cascade as a simulated row-6 parent
- It covers rows 2/4/3/5 only. In the 12 runs there are 0 `reason=router-down` lines, so this changes no count.
- **Fix.** Add "logged row 1 → as rows 2/4".

### 6. IMPORTANT (non-blocking for P5r): the (b) residual is honest, but no bar sees it
- **Judgement.** The hole is real and narrow. It needs a pipeline-shown parent for which Live spoke an ended, non-"hard" reply of 1-7 tokens, followed by a follow-up that Live answers.
  - Live's session holds that fragment as its own reply, so layer a ("you answered that previous question yourself") may not hold Live at "hard".
  - 5.10 doesn't qualify these items. 5.1a catches one only if the answer is graded wrong. fu32 has no deliberate case.
  - It is acceptable under the ruling because the user chose (b), but it should be visible.
- **Fix (reporting only, never deciding).**
  - In the replay (`sim-f`) and the watched flight, report every t shown Live whose P\* would have blocked under `spoke` but not under `answered`, with its grade, and also every meeting-first t shown Live.
  - Any such item graded wrong or contradicting the on-screen parent is reported to the user by name.

## Checked and holding
- **`routeReader.ts`.**
  - `MIN_WORDS = 8` at `:3`; `tokensOf` at `:6`; `checkCompleted` order at `:34-39`; `decisionRoute` at `:42-47`.
  - `routerWiring.ts:20`: ids never reset.
- **`routerArbiter.ts`.**
  - `:78` inert when disabled; `:105` idempotence.
  - `:146`/`:192`/`:197`: dup/unpaired lines are written only once the RT has ended, so a dup's `live_words` is final.
  - `:224-225` row-4 `too-short`.
  - `:446`: the decision line can be written before the decider ends (closed turn), so a row-2/4 word count may be partial and 1-7 is correctly upper-only.
  - `:447`/`:458`/`:462`: row-5 lines come after the display ends. Non-appended row-5 lines always have 8 or more words (`finishLive` needs `checkCompleted` ok).
- **`main.ts`.** `resetTurn` at `:1120-1128` (`turnIdentity(…, null)` at `:1125`); `startMeeting` at `:1977`/`:1978`/`:2019`/`:2025`; router session in the deferred audio init at `:2079`; `setLiveMode` at `:2111-2134`; `endMeeting` at `:2491`/`:2510`/`:2515`; arbiter and wiring built once at `:2645-2651`.
- **`LiveRouterSession.ts`.** `stop()` bumps the generation and ends the open turn (`:106-114`); `onmessage` checks the generation (`:188`); the context is read once per start (`:92-101`) and logged at `:174`.
- **Logs (12 runs).** For each of the 12 runs:
  - exactly 1 `Starting Meeting` line, before `dispatch turn=1`;
  - `session connect` − `reconnect attempt` = 1;
  - 21 connect lines in total, all with `b2a43a2159a2`/266.
- **P5r rule.**
  - Calibration A1-A6 and B1-B5 match (a) and (b), except B3 (finding 1).
  - Mutants cover (a)-dropped, first-of-log, scope, second-dispatch, threshold 7 and 9, (b) on every rule, upper ≥ 8.
  - The verdict rule fixes the drop, with no further round.
  - The disclosure of the P5 sensitivity numbers (first dispatch exempt: live40 2.38/h) is present.

## Not checked
- I did not build or run anything: no counter, no units, no `sim-f`.
- Whether the app's stored resume/JD can still be read to reproduce the 266-char context; `natively.db` has known WAL corruption. A mismatch refuses by design (check 1), so a failure there blocks the replay loudly.
- The old session's events after `stop()` being dropped (residual iii) was read, not tested.
