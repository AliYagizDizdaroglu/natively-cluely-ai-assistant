# RECHECK2: er-1205 SPEC r3 + PLAN r3 (final scoped re-check before implementation)

Reviewer: Opus, 2026-12-05. Read: RECHECK.md, the controller ruling on item 6, SPEC.md / PLAN.md (r3), SPEC.r2.md / PLAN.r2.md.
Line diff r2 -> r3 by an LCS script (node). Code read-only in MAIN @ 54025643 (`fix/coding-style-suffix-all-gemini`): LLMHelper.ts 3600-3890,
qwenFallback.ts 186-273, hedgeTestKit.ts (whole), faultDrill.ts:112, vitest.setup.ts, qwenFallback.hedge.test.ts head, qwenBreaker.test.ts
head + 225-260, and every test/reader grep below. No code run.

## Verdict: FIX FIRST (3 text-only edits to the plan/spec tests; no design change)

## (1) Items 1-7 and the ruling are fixed in the body: YES
- 1: SPEC 3.1 edge 1, 7 (V1 `both@` bullet + "Reported"), 8; PLAN Task 8.3. The code confirms the expectation: `both@` fails both
  round-1 legs at once (round-failed at 1000), and the redirect's both-failed leg starts at ~0 (allDead, LLMHelper 3826-3829) and is
  still cold at 1000 -> `tried`.
- 2: SPEC 2.1 (fire in a try); PLAN Task 4 mutation names 4(b), and 4(b) asserts "no `not started:` line".
- 3: SPEC 4 Files (3 kit additions + new kit test), 5 tests 3 and 8; PLAN Task 1b, 3(c), 4(h). Fits the kit: `rawLines` before the done
  line (kit 93-100), `sdkCallTimes` at the top of `generateContentStream` (kit 22).
- 4: SPEC 5 tests 7 and 11(b); PLAN 4(g), 4(k). Checked against 3796-3799 and the kit's per-leg delays: round-failed at ~600, k2 round
  1 at 3000, redirect read at 4000 (`at 1000ms` relative to the redirect t0), leg at 6000. All correct.
- 5: SPEC 2.5 + 7 (matching by sig, population, nearest-rank, outcomes); PLAN Task 4 (leg line), Task 8.2 (reader + 7 calibration cases).
  Log shapes verified: `[Drill] gemini-fail answer=n kind=stall round=first` (faultDrill.ts:112) comes before `verbal hedge: front=`
  (LLMHelper 3638 vs 3649); `first token at Xms (leg Yms)` (3704); `done promptTok=.. promptMs=..` (3723).
- 6 (ruling): SPEC 2.1 table row `warm-failed`, 2.7 `qwenWarmOk` + order ended -> warming -> warm-failed -> busy, edges 6/7, test 7,
  P3 (d), 8 NOT covered (evicted model); PLAN Task 2(f), 4 harness + fire step 7, 4(g), 8.1 (d gates nothing, goes to controller).
- 7a: SPEC test 6; PLAN 4(c). The `qwenBreaker.test.ts` way is `qwenBreakerFailure()` x N then entry (no extra hedges, so the read stays
  chat call 0). It must come after the beforeEach `qwenMeetingStart`, which resets the breaker (qwenFallback.ts:242). The order is implied, not a gap.
- 7b: SPEC edge 10; PLAN Task 0 (every kit importer baselined) + Task 6.1.

## (2) Nothing changed outside the tables: YES
- SPEC: every hunk maps to a table row. The only others are the status/header lines.
- PLAN: the untabled hunks all trace to a row:
  - Task 0 "every other file importing hedgeTestKit" (3/7b);
  - the harness `qwenWarmOk()` assert (6);
  - the 4(g) `tried` time ~1600 (4);
  - Task 7's 11 skip reasons and its two production-difference lines (5/6);
  - one dropped word ("now") in the F9 row (cosmetic).
- Decisions 1-7, the F-rulings, the gates, the constants and the default-OFF flag are unchanged.

## (3) The author's addition (`leg early=off sig=` whenever the fallback is on) is safe: YES
- MAIN: no file outside node_modules/dist contains `early-read`, `early=` or `sig=`.
- The 6 test files that set the fallback on (vitest.setup.ts forces '0' elsewhere) are qwenFallback, qwenFallback.hedge, qwenDrill.hedge,
  qwenBreaker, qwenFallbackMeeting and qwenQuitRelease. They assert lines only via `has()`, via filters on `qwen breaker:` / `qwen leg: ...$`,
  or (the meeting/quit files) with no hedge at all.
  - `/qwen leg:/` does not match `qwen early-read: leg`.
  - The `qwen leg: start ...$` line itself is unchanged, and no index-based (`lines()[n]`, `.at(-1)`) assertion is taken over hedge lines.
- haikuShadow filters `verbal hedge:`, and hedgeBaseline runs with the fallback '0'. judge.mjs reads `answer source:`. None match.
- Lab: `fix-1125/smoke/read-smoke-qf.mjs` matches `\[LLMHelper\] qwen leg: `, `qwen leg: start /`, `qwen leg: done .*promptMs=`, and
  `\[Main\] qwen fallback: on `. None match the new line or the third startup line. The build-main.cjs markers match `qwen leg: start` only.
  The router40 `early=` is the reader's own output, not a log match.
- Cost: one sha256 of the body per real Qwen leg start. That is rare and synchronous, so the line directly follows the start line, as
  matching rule 2 needs.

## (4) Executable task by task with no judgment calls: NOT YET (3 gaps; each makes a planned test fail as written)
1. **`tried` (SPEC test 7, PLAN 4(g)): the redirect's Qwen leg has no plan.**
   - Without a plan it is chat call 0 = the kit default `{ pieces: ['unplanned qwen'] }` (kit 81), which answers at once. The leg then
     WINS at ~600, `roundOutcome = 'won'`, and the redirect timer at ~1600 logs `won`, not `tried`.
   - The danger: an implementer "fixes" this by reordering the fire checks, which breaks SPEC 2.1.
   - Fix: plan it pending past the timer, e.g. `ollama: [{ delay: 3000, pieces: ['late'] }]`. Then assert `tried` at ~1600, and
     `round-failed` from round 1's own timer at 1000.
2. **The harness leaves meeting-start lines in the capture.**
   - The copied head clears `cons.lines` (qwenFallback.hedge.test.ts:40) BEFORE the new `await qwenMeetingStart()`. So
     `qwen breaker: reset (meeting start)` and `qwen warm: ok ...` remain.
   - 4(a)'s "fallback '0' + early '1' -> no `/qwen/` line" then fails.
   - Fix: the beforeEach order is: meeting start, advance(0), assert `qwenWarmOk()`, THEN `cons.lines.length = 0`.
3. **Unnamed mechanisms and plans (small).**
   - (a) `warm-failed` and `warming`: say "via `qwenMeetingStart(process.env, customFetch)`" (the existing `fetchImpl` parameter,
     qwenFallback.ts:240). The kit answers every non-chat URL 200 `{}` (kit 80), so it cannot give a 500. The hedge's reads still go
     through the global kit stub, so `chatCalls()` stays valid.
   - (b) 4(e): answer 2's SDK plan must be `['stall','stall']` (a fast answer-2 win logs `won`, not `busy`).
   - (c) 3(c) `rawLines` steps need `pieces: []` (the step type requires `pieces`).
   - (d) Task 1b mutation: name the delayed step as `{ delay, failWith }`. That is the only SDK path with a top-level await (kit 35);
     a chunks step's delay sits inside the generator (kit 40).

Recommended, not blocking: add to read-er.mjs's calibration a log where `qwen early-read: done ... promptMs=` falls between a leg's start
and its `qwen leg: done` (the `pending` case). This proves the reader anchors on `qwen leg: done` and never takes the read's `promptMs`.

## Not shown
- No test, build or reader was run. The traces above are from code reading.
- I did not grep all of natively-lab: the search timed out on the whole tree. I checked the reader-named scripts (read*/reader*/flight*/judge*)
  under sp/ plus the earlier partial grep. An ad-hoc lab script with a broad `/qwen/` line count would see +1 line per leg start (with the
  fallback on) and +1 per hedge round (`skipped reason=off`, already in r2).
