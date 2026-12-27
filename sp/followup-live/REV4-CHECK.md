# REV4-CHECK: followup-live (A+) revision 4, scoped diff check (fresh Opus, 2026-10-27)

**Verdict: FREEZABLE.** All 8 REV3-RECHECK findings are fixed as specified. The diff touches only the sections named in
rev4 section 11. The new `prev-undispatched-late` rule and the pooled-run naming agree across 0, 1.1, 1.3, 4.2, 5.8,
5.9, P2, P5, the P5 calibration, 7, 8 and 10. Every code claim the edit adds matches MAIN. The three findings below are
minor wording fixes. None can let a worse change pass, and none reopens a bar. They can go in at freeze without another
re-check.

Method: read-only. I diffed rev3 against rev4 (`diff`, 13 hunks plus the new section 11) and read rev4 in full and
REV3-RECHECK. In MAIN (HEAD file = `fix/coding-style-suffix-all-gemini`; git was refused in this session, so the commit
and a clean tree were not re-verified) I read `routerWiring.ts:18-60`, `routerArbiter.ts:77-125` and `:154-228`,
`LiveRouterSession.ts:60-120` and `:155-273`, and `main.ts:949`, `:2410-2435` and `:2646-2654`. I made no model or API
call, read no `.env`, and read no logs.

## REV3-RECHECK findings: status
| # | sev | fixed as specified? | where in rev4 |
|---|---|---|---|
| 1 | important | YES. `gap(t) AND` is dropped. The test is: an RT in `t.rts` (decider or dup), `spoke`, `firstTextAt < t.q`. The name is kept and its R1 item is "ruling 10-26 / 10-27". Residual, 4.2, 5.8, P2 (stream case + mutation), P5 (every t + measured counts), calibration and the 7 unit are all updated. | :39-41, :78, :102-105, :167-169, :198, :247, :268-272, :289, :299-303, :320-322 |
| 2 | important | YES, verbatim. The smoke names the runs before any flag-on run flies. Every run counts in order. VOID or aborted runs count up to their end. Nothing is added after a read. Extras are reported only. Short of M ≥ 30 → not judged, flag OFF. | :210-216 |
| 3 | minor | YES. `prev-missing` now also covers t with a null `openedAt` and a parent opened after t. It agrees with rev3's `lastDispatched` update rule (:57-58). There is one unit each. | :62-65, :299-300 |
| 4 | minor | YES. The rule is now "at least one such line, and every one in a drill episode". | :221-224 |
| 5 | minor | YES. The marker is named and has a synthetic case. One edge is left: finding 2 below. | :217-221, :229-232 |
| 6 | minor | YES, in 0 and 1.3 Flag. The section 7 unit ("flag off → lines byte-identical") is kept, and the reason is stated in section 11. | :16-17, :98-99, :363-364 |
| 7 | minor | YES. One session end counts once. | :197 |
| 8 | minor | YES, all three points: re-fly per pair, each approved; lower-reading bias stated; `t.parent` cleared after line write. Clearing after the line write, not after decide, is correct: the row-6 line still needs `p` and `w_from` from P\*. | :175-176, :323-324, :60-61 |

**Nothing else changed.** Every diff hunk maps to an item in section 11. The rev3 header sentence was kept and prefixed.

## Code claims added by the edit: verified
- **`routerWiring.ts:38`.** `se = currentTurnId() === turnId ? speechEnd() : null` (m-1). Dispatch of a non-current,
  older turn is expected.
- **The no-gap mechanism is real.**
  - `pair()` (`routerArbiter.ts:159`) pairs an RT to the latest turn open at its first text. So a late reply of P\* that
    starts after t opened goes to t.
  - Before dispatch it is pushed into `t.rts` (`:170`).
  - `chooseDecider` (`:184-187`) picks the latest RT that started at or before dispatch. Every other RT becomes a dup
    and stays in `t.rts`. Interrupted RTs marked dup at `:181` also stay in `t.rts`, which is conservative.
- **Meeting-start marker.**
  - Every reconnect logs `session reconnect attempt=` before it connects (`LiveRouterSession.ts:249`, `:263`, `:269`).
  - `start()` (`:88-103`) goes straight to `connect()`, which logs `session connect` (`:174`).
  - A new `LiveRouterSession` is built per meeting (`main.ts:2413-2425`).
- **Drill.** `[Drill] router-drop` is at `:83`, and the episode ends at `session up` (`:206`).
- **goAway.** It logs `stale=no` (`:210`), bumps the generation and closes (`:211-212`). The socket's onclose then logs
  `stale=yes` (`:242-243`). That is one end.
- **`stop()`** (`:105-112`) bumps the generation before it closes, so its close is `stale=yes`. `main.ts:2434` then
  reports a down. Trivial note: if the router is already down at stop, `s` is null and no close line is logged at all.
  The conclusion ("not drill-caused") is unchanged, so this is not a finding.

## Findings (all minor, wording only)

### 1. MINOR: 4.2 and 8 name only one cause of a no-gap `prev-undispatched-late`, and 8 says "only if"
- **Evidence.**
  - The 1.3 test also fires when Live starts **t's own** answer before t's question ends: a premature, mid-pause fire
    whose decider RT has `firstTextAt < t.q` (`chooseDecider` takes it, `:184-185`).
  - REV3-RECHECK measured 4 such negative `live_first_ms` lines in the 12 runs (rev4:271).
  - 4.2 (:168-169) gives only "a late or second reply to the previous item".
  - Section 8 (:321) says that without a gap "it occurs only if Live replies late to the previous item". That is false.
    In the replay a premature fire on a fu32 item also produces it, and 5.8 counts it.
  - The blocking itself is right (the safe direction). Only the stated mechanism is incomplete.
  - The section 7 unit list covers the late reply of P\* but not t's own premature decider.
- **Fix.**
  - 4.2 and 8: add "or Live starts t's own answer before t's clipEnd (a premature fire)", and drop "only".
  - Section 7: add one unit: a no-gap t whose own decider RT starts before t.q → blocked.

### 2. MINOR: the meeting-start marker (5.9 ii) misses a meeting that follows one stopped during reconnect backoff
- **Evidence.**
  - `stop()` clears `reconnectTimer` (`:108`). With the router down, `session` is already null (`:244`, `:211`), so
    stop logs no `session …` line.
  - The next meeting's `session connect` therefore follows a `session reconnect attempt=` line. The rule then reads it
    as a reconnect, so that meeting's first-question `router-change` is counted, not excluded.
  - This only makes 5.9 stricter (spurious FAIL / flag OFF), never a spurious PASS. It is rare: a meeting has to end
    inside a 0.3-0.9 s or 15 s backoff.
  - The calibration case (:230-231, "no `session reconnect` before it") is looser than the rule (:219, "previous
    `[Router] session …` line"). Read literally, any earlier reconnect in the log would disqualify the connect.
- **Fix.**
  - State the edge in 5.9 as an accepted conservative case. Report such connects (a reconnect line followed by a
    connect more than 15 s + setup later, or with a router `stop` in between) without excluding them.
  - Word the calibration case as "whose immediately preceding `[Router] session …` line is not `session reconnect
    attempt=`".

### 3. MINOR (cosmetic): formatting at :4 and :99
- Line 4 runs unwrapped, and line 99 ("flag line.") lost its bullet indentation. It still renders as a lazy
  continuation. No content issue. Fix optionally at freeze.

## Not covered by this check
- I did not re-verify any rev3 text outside the diff, or the code refs that REV3-RECHECK already verified.
- I ran no harness or counter, and I recomputed no sha.
- I did not check that the P5 counts quoted at :271-272 reproduce. They are copied from REV3-RECHECK, which calibrated
  `dupq.mjs` against REV2-RECHECK's counts.
- The MAIN commit and a clean tree were not re-verified (git refused).
