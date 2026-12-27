# REV3-RECHECK: followup-live (A+) revision 3 — fresh Opus re-checker, 2026-10-27

**Verdict: READY WITH FIXES.** No blocking finding. Every REV2-RECHECK finding (4 important, 3 minor) is fixed. The new
mechanisms (P\* by reference, W over skipped turns, `prev-undispatched-late`, row-6 fields, drill exclusion, pooled-minute
5.9, lower/upper P5, VOID cap) are correct against the code and implementable as written. Two IMPORTANT text fixes remain:
one is a pass-while-worse path (the "cannot tell" rule only applies after a gap), one is renegotiable after data (which
runs 5.9 pools). Both are one-paragraph edits with no redesign and ~0 measured cost. **Freezable once findings 1 and 2 are
applied verbatim**; the minors can go in the same edit. A diff check of those edits is enough: no further full re-check is
needed.

Method: read-only. I read USER-RULINGS (all rulings), REV2-RECHECK, rev2 and rev3. In MAIN I read `routerArbiter.ts` (all
of it), `LiveRouterSession.ts` (all of it), `routerWiring.ts`, `interviewerTurn.ts` `speechEnd()` (`:381-384`), `main.ts`
`:1083-1129`, `:2413-2435`, `:2645-2654` and `routerDiag.ts`. I made one offline count over the 12 router runs (counts only,
no answer or prompt text, 0 model calls):
`C:\Users\sotka\AppData\Local\Temp\claude\C--Users-sotka-OneDrive-Masa-st--natively-cluely-ai-assistant--claude-worktrees-nifty-lederberg-49681a\9c5886c7-cdbd-48af-b8bc-e9275012ec64\scratchpad\dupq.mjs`.
It is calibrated against REV2-RECHECK's known counts: it finds 8 dup lines and 4 negative `live_first_ms` values, the same
as REV2-RECHECK.

## Prior findings: status
| REV2-RECHECK | status in rev3 |
|---|---|
| 1 unattributable late words | FIXED for a gapped t (rev3:72, P5 rev3:248-250, unit rev3:278-279, P2 mutation rev3:227). The same harm without a gap is still open: finding 1. |
| 2 undispatched turn swallows the block | FIXED. P\* = latest dispatched turn, W = (P\*.openedAt, t.openedAt] (rev3:53-61). The R1 refinement is named (rev3:84-86). Unit test rev3:280-281, P5 calibration rev3:265. |
| 3 5.9 drills, rosters | FIXED. Drills are excluded and reported (rev3:203-206). Rosters are named by file and sha (rev3:192-199). Loose ends: minors 4 and 5. |
| 4 close threshold, re-fly | FIXED. P8 reports at ≥ 1 abnormal close (rev3:231). One re-fly, with the user's approval (rev3:164-166). The 3-goAway burst was re-read correctly as one 3-s burst (rev3:291-293). |
| m5 short-run loophole, counter calibration | FIXED (rev3:200-212). The run set is still open: finding 2. |
| m6 unpaired end time | FIXED (rev3:240-242). |
| m7 pending parent | FIXED (`prev-pending`, rev3:70; P5 bound rev3:245-246). |

## Code claims: verified
- **Line references.** All 1.1 / 1.3 refs match MAIN: `routerArbiter.ts` `:46-62`, `:67`, `:70`, `:86-89`, `:108`,
  `:113`, `:117-120`, `:137-142`, `:146`, `:155-174`, `:195-198`, `:219`, `:224-227`, `:302-314`, `:327-331`, `:383`,
  `:393`, `:458`, `:492-498`; `LiveRouterSession.ts` `:8`, `:11-12`, `:19-20`, `:83`, `:160-165`, `:174`, `:179-185`,
  `:209-215`, `:225-226`, `:233`, `:238-244`, `:258-272`; `main.ts` `:949`, `:2416-2421`, `:2434`, `:2645-2652`.
- **Eviction (N1).** Correct. `turnClosed` returns early for an undispatched turn (`:86-89`), so its `lineWritten`
  never becomes true. `evict()` only removes turns whose line is written (`:494`). Past 50 retained undispatched turns,
  every dispatched turn is therefore removed when its line is written. So an id lookup of the parent would fail, and
  holding P\* by reference is the right fix.
- **Row-6 placement.** It is implementable at `:226`. `tryDecide` runs at dispatch or later, and dispatch time ≥ `q`
  (`routerWiring.ts:37-39`, `speechEnd` = the last stop, `interviewerTurn.ts:381-384`). RT events are synchronous with
  their first text (`LiveRouterSession.ts:225-229`). So every RT with `firstTextAt < t.q`, and every event in W, is
  known when the backstop runs.
- **Cascade.** Correct. `prev-unshown` includes row 6, so a row-6 turn whose decider spoke blocks the next dispatched
  turn.
- **Flag off.** The new bookkeeping writes nothing, and `turnOpened` / `turnDispatched` return when the router is
  disabled (`:78`, `:105`). Behaviour is identical. Minor 6 covers the one new log line.
- **5.9 log basis.**
  - `[Drill] router-drop` is logged before the close (`LiveRouterSession.ts:83-84`). The drill's own close logs
    `stale=no` through `handleClose` (`:242`), and the episode ends at `session up` (`:206`).
  - The debug log has ms ISO stamps (e.g. 10-26 b1-smoke: drill 05:11:10.225, close .315, up 05:11:11.329). The
    episode window is sound.
- **Rosters (point 4).** All present, and every sha prefix/suffix in rev3:193-197 matches the full sha256:
  - `smalltalk25.wav` ec3d39cd…a1f7007f
  - `smalltalk25.questions.mjs` ad1f86e3…c1ea075f
  - `natively-lab\sp\smalltalk\items.json` 52bdab3d…bed81c2c
  - `live40.wav` f6df5d53…98f7bfdf7
  - `live40.questions.mjs` b4fddc1d…0d00fb50
  - `natively-lab\sp\live40\items.json` e531772b…81b2aaf
  - The 12 P5 runs named at rev3:234-236 exist under `interview60.runs`.

## Findings

### 1. IMPORTANT — the "cannot tell" rule applies only after a gap, so the same harm without a gap passes
- **Evidence.**
  - `prev-undispatched-late` requires `gap(t)` (rev3:72). Take a dispatched P\* whose late Live reply starts after t
    opened and before `t.q`. P\* could be at row 2 (`late`, Live's reply after the deadline) or at row 5 (a second
    reply).
  - That reply pairs to t (`routerArbiter.ts:158-159`). It becomes t's decider (`chooseDecider` takes the latest RT that
    started before dispatch, `:184-185`) or a dup in `t.rts` (`:172`, `:187`).
  - As a dup it is unseen. It is excluded from `stray-output` ("not in t.rts", rev3:77) and lies outside W (it starts
    after `t.openedAt`). `prev-unshown` only catches P\*'s RTs, and this RT's `turn` is t.
  - Under NEW, Live answers t "consistent with your previous answer", that is, with words the user never saw. This is
    R1's harm, and the rule's own reason (rev3:37-38: words that start before t's question ends cannot be an answer to
    t) holds whether or not there is a gap.
  - The residual note (rev3:95-97) reads as if words before t's question ended were all covered. They are not.
  - The replay cannot see this: P\* = the previous item and no gaps (rev3:155, :159).
- **Cost of the fix, measured** (`dupq.mjs`, 12 runs, 489 dispatches):
  - 0 of 8 dup lines were logged before their `q_at`.
  - 4 decision lines have a negative `live_first_ms` (rows 2-4). They are premature fires; blocking them is the safe
    direction (memory: mid-pause premature fire).
  - Only 18 of 489 dispatches have `q_src=final`. So a genuine Live answer that starts before `q` is rare. It is not
    visible on Live-shown rows, but 5.9 counts it.
- **Fix.**
  - Drop `gap(t) AND` from `prev-undispatched-late`. The test becomes: some RT in `t.rts` (decider or dup) with
    `spoke(r)` and `firstTextAt < t.q`. Optionally rename it `early-output`. Its R1 item becomes "cannot tell → block
    (ruling 10-26 / 10-27)".
  - Apply the same change to P5 (rev3:248-250: every t, not only gapped t), the unit test (rev3:278-279: add the
    no-gap case "dispatched P\*, a late RT starting between t.openedAt and t.q → blocked"), the P2 mutation, and the
    residual sentence (rev3:95-97: "late words that start after t's question ended").
  - The replay can now produce this event. Drop "0 by construction" (rev3:159, :188) and report the count.

### 2. IMPORTANT — the 5.9 run set is not fixed, so runs can be added after a count is read
- **Evidence.**
  - 5.9 pools "flag-on app runs of the roster … over the smoke and watched-flight registrations" (rev3:200-202). Its
    allowance grows with M (rev3:207).
  - The flight registration is written after the smoke has flown. If the smoke shows 2 blocks in 20 min (6 per hour,
    not yet judged because M < 30), the flight registration can add live40 runs until the pooled rate falls under 2 per
    hour.
  - Nothing says whether a VOID or aborted flag-on run counts.
  - Both choices are made after data.
- **Fix (one paragraph in 5.9).**
  - The smoke registration names, before any flag-on run flies, the exact runs per roster that 5.9 pools. That means
    the smoke runs plus the watched flight's runs, enough to reach M ≥ 30 per roster.
  - Every flag-on run of a named roster in those registrations counts, in order. None is dropped. A VOID or aborted run
    counts its minutes and its blocks up to its end.
  - No run is added after any 5.9 count has been read. Extra runs flown later are reported, never pooled.
  - If the named runs fall short of M ≥ 30, the roster is not judged and the flag stays OFF (as now).

### 3. MINOR — out-of-order dispatch, and t with a null `openedAt`
- The rule `t.parent = lastDispatched` (rev3:54-56) gives a late-dispatched older turn a NEWER parent. Its W is then
  empty or inverted, and the parent-state tests read the wrong turn. `routerWiring.ts:38` (m-1) shows that dispatch of a
  non-current turn is anticipated.
- A t with `openedAt === null` has no W.
- Fix: block both as `prev-missing`, that is, `lastDispatched !== null && lastDispatched.openedAt > t.openedAt`, or
  `t.openedAt === null`. Add one unit each.

### 4. MINOR — the drill exclusion is vacuously true with no lines
- Rev3:204-206 excludes when "every `session close … stale=no` and `session up` line" in the window lies in a drill
  episode. If the window holds none, every one trivially does.
- A router state change with no such line exists today: `stop()` logs only a `stale=yes` close (`LiveRouterSession.ts:106-112`,
  `:242-243`), and `main.ts:2434` adds a second down.
- Fix: "at least one such line, and all of them in drill episodes".

### 5. MINOR — exclusion (ii)'s marker is unnamed
- "`router-change` on a meeting's first dispatched question" (rev3:204) needs a log marker the counter can read.
- Fix: name it, e.g. the first `[Router] dispatch` after a `[Router] session connect` that follows a stop or a process
  start. Add it to the synthetic known-answer log (it already has a second-meeting case, rev3:211).

### 6. MINOR — "Off = byte-identical" overstates
- Rev3:15 and :92 say off is byte-identical. The new `[Router] flag NATIVELY_ROUTER_FOLLOWUP=off` line (rev3:91) adds one
  log line when off.
- Fix: "behaviour and every decision/answer line identical; one added flag line".

### 7. MINOR — counting a goAway in the harness
- A goAway is followed by the harness's own close and the socket's close event. The app logs this as one `stale=no`
  close and one `stale=yes` close.
- Rev3:187's "each counted once" can be read as 1 or 2 per goAway. The difference decides VOID at 2 goAways.
- Fix: "one session end = one count; the close issued after a goAway and the close event it causes are that same end".

### 8. MINOR — clarity only
- "At most once" for a VOID pair (rev3:164-165) is per pair. Say so, or say "at most one re-fly in the study". Either
  way the user approves each re-fly.
- P0 and the P5 STOP use the lower reading (rev3:225-226, :313). This leans toward GO. That is acceptable because 5.8
  and 5.9 gate the flag. State it as a known bias.
- `t.parent` references chain every dispatched turn for the life of the process. This is harmless at these volumes.
  Clearing `t.parent` after t decides costs nothing.

## Point 3: renegotiable after data
- Only finding 2, plus minor 7 (the VOID threshold reading).
- Checked and fixed in advance:
  - the P0 threshold and its comparison
  - every bar's direction and its missed outcome
  - the 5.9 formula, exclusions and calibration
  - the VOID cap and its approval
  - the quota and abnormal-close stops
  - the item, label, system and dist shas
  - the grader pin
  - P1's deviation-not-kill rule

## Point 2: can a worse change pass?
- Finding 1 is the only remaining path where a bar passes while the user sees something worse.
- Cascades, drills and meeting boundaries all fall on the cost side (5.8, 5.9, 5.4b), never the safety side.
- Late supersede and words that start after t's question ends are named residuals, bounded by mechanism.

## Not covered by this re-check
- I ran no harness and called no model.
- I did not read `routeReader.ts` again (REV2-RECHECK verified `:8`, `:15-22`).
- I did not check `router-hour-read.mjs`, `score-rd.mjs` or `run-r.mjs`.
- On Live-shown rows, how often Live's genuine first text precedes `q` cannot be seen in the logs (`live_first_ms` = V − q
  with V ≥ dispatch). The cost of finding 1's fix there is bounded only by `q_src=final` being 18 of 489. 5.9 measures it.
