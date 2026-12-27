# REV2-RECHECK: followup-live (A+) revision 2 — fresh Opus re-checker, 2026-10-27

**Verdict: READY WITH FIXES.** No blocking finding. Every REV1-RECHECK finding (4 important, 7 minor) is fixed in
substance. The controller ruling is applied, except for one case it names itself: Live words the code cannot attribute
(finding 1). There are 4 important findings. All are text or spec fixes; none needs a redesign. Two of them are new paths
where a bar passes while the user sees something worse (findings 1 and 2). Two leave a flag-gating or budget decision open
to renegotiation after data (findings 3 and 4).

Method: read-only. I read USER-RULINGS (with the controller ruling), PREREG-REVIEW, REV1-RECHECK, rev1 and rev2. In MAIN
I checked `routerArbiter.ts`, `routerWiring.ts`, `routeReader.ts`, `LiveRouterSession.ts`, `interviewerTurn.ts` and the
`main.ts` call sites. I ran two offline counts over the 12 router runs in `electron/test/golden/interview60.runs/*/natively_debug.log`.
They made 0 model calls and printed no answer or prompt text. Scripts:
`C:\Users\sotka\AppData\Local\Temp\claude\C--Users-sotka-OneDrive-Masa-st--natively-cluely-ai-assistant--claude-worktrees-nifty-lederberg-49681a\9c5886c7-cdbd-48af-b8bc-e9275012ec64\scratchpad\blindspot.mjs`
and `...\blindspot2.mjs` (same folder). Each regex was calibrated on its positive class: 8 dup lines found across the runs,
and 4 negative `live_first_ms` values found across the runs.

## Prior findings: status
| REV1-RECHECK | status in rev2 |
|---|---|
| 1 P5 blind to undispatched turns | FIXED. P5 derives gaps from dispatch ids, attributes spoke, reports roster and st25 runs separately, and adds calibration cases (rev2:214). One wording error, minor 6. |
| 2 cost premise unmeasured | FIXED in text: §8 (rev2:238-240), 5.8 is in the ladder (rev2:198, :202), 5.9 is registered (rev2:199). Its gating is open to renegotiation, finding 3. |
| 3 R3 quota | FIXED. P3, P4 and P8 each stop and plan nothing (rev2:218-220). 4.1 stops the night (rev2:148). "Abnormal close" is defined (rev2:197). Its threshold is uncalibrated, finding 4. |
| 4 no-P reversed | FIXED. `lastOpenedId`/`prevOpenedId`, no P = `prev-missing` (rev2:53-58). The "can never" sentence is gone. Non-eviction is noted (rev2:99-100). |
| m5 fu32 timing | FIXED (rev2:120, :217, :220). |
| m6 late "hard" | FIXED. One `spoke(r)` predicate (rev2:60-62, :76-77). |
| m7 5.4 readings | FIXED. All on shown, with a stated reason for the change (rev2:194, :266-267). |
| m8 5.1a | Accepted as conservative and stated (rev2:189). |
| m9 denominators | FIXED (rev2:130-131, :195). |
| m10 probe order | FIXED (rev2:208-209). |
| m11 meeting boundary | FIXED (rev2:82-84). |
| Cascade wording | FIXED (rev2:80-81). |
| Controller ruling | Applied for silent, "hard" and garbled-hard undispatched turns, missing P and quota. NOT applied for the case the code cannot attribute, finding 1. |

## Code claims (point 2): verified, refs correct
- **A silent Live makes no RT.** `cur` is created only in `onText` (`LiveRouterSession.ts:225-226`). `endTurn` returns
  at once when `cur` is null (`:233`). So nothing is emitted without output text. Correct.
- **The RTs of an undispatched turn are kept, unpaired, with first-text time and text.**
  - `turnClosed` with `dispatchedAt === null` unpairs every RT of the turn (`routerArbiter.ts:86-89` → `unpair` `:195-198`).
  - The RT stays in `this.rts`, which is never pruned (`:67`, `:139`), and keeps `firstTextAt`, `text` and `ended`
    (`:38-45`, `:137-142`).
  - An RT that starts after the turn closed is unpaired by `:166` when it falls inside the 2 s window. It is also
    unpaired when it falls outside the window and no turn is open (`:161-167`).
  - Correct.
- **The arbiter can decide "Live spoke" at decide time.**
  - Every clock is `Date.now`: the arbiter at `main.ts:2646`, the wiring at `:2651`, and the session default at `LiveRouterSession.ts:70`.
  - RT events are emitted synchronously with `firstTextAt = now()`. So every RT whose `firstTextAt` falls in
    W = (P.openedAt, t.openedAt] has already reached the arbiter by the time t decides.
  - Text may still be streaming at that point. `spoke()` then counts an incomplete first word as spoke, which is the
    conservative choice.
  - Correct.
- **Undispatched turns close in two ways.**
  - They close through `close` → `turnIdentity(prev, null)` (`main.ts:1083-1089`; reasons are `not-a-question`,
    `candidate` and `nothing-heard`, `interviewerTurn.ts:289-325`). A gap with no open turn follows, until the next
    speech opens t.
  - The machine's stale reopen closes and opens at one instant (`routerWiring.ts:26-31`), but only for DISPATCHED turns
    (`interviewerTurn.ts:181-182`).
- `routeReader.ts:8`, `:15-22`, `LiveRouterSession.ts:52`, `main.ts:949`, `:2413-2435`, `:2645-2652`: correct.

**Blind-spot judgement.** The blind spot is Live words for an undispatched P that start after t opened.
- **Bounded:** yes, by mechanism. P closes only after its classify verdict or its fail-safe, and t opens only on new
  speech after that. So the words must start after P closed AND after the interviewer starts speaking again.
- **Measured:** only partly.
  - My count over the 12 runs found 35 decided turns right after a dispatch-id gap. 0 had a dup line, and 0 had a
    decider whose first word came before q (negative `live_first_ms`).
  - But 9 of those 35 were shown Live. For a Live-shown turn the logged `live_first_ms` is V − q with V ≥ dispatch, so a
    captured decider cannot be seen in the log.
  - The upper bound P5 promises (rev2:96, "started within 2 s of t opening") cannot be computed from the logs. Neither
    an RT's start time nor a turn's open time is logged.
- **Safe:** no, under NEW.
  - The late RT pairs to t and is then either the decider or a dup. A dup is excluded from `stray-output` ("not paired to
    t") and from W (it starts after t.openedAt).
  - So Live's memory holds an answer the user never saw, and the NEW bullet lets Live build t on it. That is R1's harm.
  - The controller ruling covers this case by name: if the code "cannot tell whether Live spoke for an undispatched
    turn, fall back to R1 as written (block)". Finding 1.

## Findings

### 1. IMPORTANT — the blind spot is the ruling's "cannot tell" case, and rev2 does not fall back
- **Evidence.**
  - Rev2 calls the blind spot pre-existing and leaves it open (rev2:41-42, :95-96).
  - USER-RULINGS:24-25 requires blocking when the code cannot tell whether Live spoke.
  - The upper bound is not computable (above). The replay has no undispatched turns (rev2:170-171), so no bar ever sees it.
- **Fix.**
  - Add event `prev-undispatched-late`: `P.dispatchedAt === null` AND an RT paired to t (decider or dup) has `spoke(r)`
    and `firstTextAt < t.q`. Live's real answer to t starts after t's question ends, so an earlier start cannot be told
    apart from P's late words; block.
  - Expected cost is about 0. In the 26 non-Live post-gap decisions, 0 deciders had their first word before q. It also
    catches a mid-pause premature fire on t, which is the safe direction.
  - Unit test: an undispatched P, then an RT that starts between t.openedAt and t.q → t is blocked.
  - Replace P5's upper bound with what can be computed: on post-gap turns, a dup line logged before t's `q_at`, or a
    negative `live_first_ms` on rows 2-4. Report both.
  - Report this event's count in 5.8 and 5.9.

### 2. IMPORTANT — an undispatched turn swallows the previous turn's block (chatter between parent and follow-up)
- **Evidence.**
  - Every parent-state event tests only P = the previous OPENED turn (rev2:53-55, :67-74): `P.appended`, `P.superseded`,
    `P.decision.row`, `P.live.phase`.
  - Take this sequence: Q1 shown Live and cut (appended) → "Okay." (a turn opens, is never dispatched, Live silent) →
    "Can you give an example?" (t).
  - P is the "Okay." turn. It is clean (rev2:76), so t shows Live, built on the answer the user saw cut. The block was
    spent on a turn that could never display anything.
  - Undispatched turns are common: 1-3 per roster run and 14-18 per st25 smoke (REV1-RECHECK:63-64).
  - The replay produces no undispatched turns, and the unit tests in §7 do not list this case. No bar sees it.
  - R1's text says "the NEXT opened turn". Its intent is that the next turn able to show Live shows the pipeline.
- **Fix.**
  - Evaluate parent-state events on P\* = the latest DISPATCHED turn before t. Keep W = (P\*.openedAt, t.openedAt], so
    the window also covers the undispatched turns in between: their unpaired spoken RTs and any router change.
  - Keep `prev-missing` when P\* is not found.
  - Unit test: appended Q1 → silent undispatched turn → t is blocked.
  - Name it as a refinement of R1 for the user (same reasoning as the controller ruling).

### 3. IMPORTANT — 5.9 can be renegotiated after data, and "real speech" is unnamed
- **Evidence.**
  - 5.9 (rev2:199) excludes only `prev-missing` and the meeting-boundary block.
  - The app's smokes run `router-drop` drills: one each in 3 of the 12 runs (b1-smoke 10-08, 10-26 ×2). A drill's
    reconnect is a `router-change` and blocks the next turn, so it counts against ≤ 2 per hour. Nothing decides now
    whether a drill block counts, and that decision can flip whether the flag turns on.
  - "Real speech" (rev2:199, :240) is the stated reason for 5.9. But the smoke and flight rosters are not named. A roster
    without chatter, like interview60 at 1-3 gaps per run, cannot test the premise REV1-RECHECK finding 2 raised.
- **Fix.**
  - Decide drills now. Recommended: drill-caused blocks are excluded and reported. A drill is identified by a
    `[Drill] router-drop` line, and the block it causes is the first turn opened after the reconnect that follows it.
  - Name the rosters now. 5.9 must hold on a small-talk roster (st25 type) AND on the watched flight's roster.

### 4. IMPORTANT — the abnormal-close threshold is uncalibrated, and a VOID re-fly goes past R3's budget
- **Evidence.**
  - 5.7 allows ≤ 2 abnormal closes per ~100-min run, and every goAway counts (rev2:197).
  - Real runs, counted by me with the same definition: b1-final-r2 had 3 goAways in about an hour. The other 11 runs had
    0-1 stale=no closes, mostly drills.
  - At b1-final-r2's rate a 100-min single session has about 5 closes, so the run is VOID.
  - P8's trigger (> 2 in 40 min, rev2:220) is about 2.5 times looser than 5.7 per minute. It only "reports"; it does not stop.
  - A VOID pair "re-flies together" (rev2:176) with no cap. That makes 6 or more runs against R3's budget of 4 runs over
    2 nights (USER-RULINGS:11).
- **Fix.**
  - P8: ≥ 1 abnormal close in 40 min → report to the user before planning, since it predicts a VOID-level rate.
  - Any VOID pair → report to the user. A re-fly needs the user's approval, because it goes past R3. At most one re-fly.
  - Keep goAway counted. It hits both arms alike, so it is an integrity matter, not a bias.

### 5. MINOR — loopholes in the 5.9 bar, and its counter is not calibrated
- "A run under 60 min judged as ≤ 2 in total" (rev2:199) lets a 25-min smoke pass at 4.8 per hour.
  - Fix: smokes are judged per hour too, or on ≤ 1 in total under 30 min.
- 5.9's counter (the `router-hour-read.mjs` extension, rev2:225) has no known-answer case.
  - Fix: register a synthetic log with 3 `blocked-*` lines (one `prev-missing`, one drill if finding 3 excludes drills) → expected count 1.

### 6. MINOR — P5 says unpaired lines "carry no time"
- They carry the log timestamp of the RT's END, written at `writeRtLine` on end (`routerArbiter.ts:146`, `:197`).
- Fix: place them by timestamp, and say that this is the end time. A start before the lower neighbour's dispatch is
  still possible; keep the conservative "nearest gap" reading.

### 7. MINOR — P with no decision yet at t's decide time is not covered
- `prev-open` requires P "shown live" (rev2:71). A dispatched P whose decision is still pending can still go Live after t
  shows Live.
- This is rare: P closes only through the continuation-expired path, 8 s after dispatch, well past q + 2000. It is not
  impossible if the dispatch comes late.
- Fix: `P.dispatchedAt !== null && P.decision === null` → block (`prev-pending`).

## New pass-while-worse or renegotiable paths (point 5)
- Pass while worse: findings 1 and 2. Neither is visible to the replay, P5, 5.8 or 5.9, and the user would see a Live
  follow-up built on an answer they never saw, or saw cut.
- Renegotiable: finding 3 (drills, rosters), finding 4 (re-fly), and finding 5 (short smoke).
- Checked and sound:
  - 5.1a/b, 5.2a/b and 5.4 on shown.
  - The first-item exclusion applies to all arms.
  - Flag off stays byte-identical: `prevOpenedId` writes nothing, and `turnOpened` already returns when disabled (`:78`).
  - 5.9 must be carried unchanged (rev2:203-204).
  - The quota stop applies at every Live-calling probe and run.

## Not covered by this re-check
- I ran no harness and called no model.
- A decider captured by P's late words on a Live-shown turn cannot be seen in the existing logs (9 such turns in 12 runs).
  Finding 1's rule makes it decidable going forward, but not in the past.
- I did not check `router-hour-read.mjs` or `score-rd.mjs`, and did not check whether 3.8 Live connections get goAways
  on a fixed schedule.
- My counts assume each dispatch-id gap is an opened turn, the same inference as rev2:248-249.
