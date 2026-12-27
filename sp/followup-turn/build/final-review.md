VERDICT: READY WITH FIXES

# Final whole-branch review: build/earlier-question (BASE 89c8f53 .. HEAD 7fb3d04, plus a32db47)

Reviewer: Opus, 2026-10-05 ~17:10, fresh context. This was a hunt for what is MISSING against the request: the plan's Global
Constraints, Review Focus and Tasks 1–8, spec rev 4, and what flight-eq's rules 1 and 5 (with A1/A2) read from the code.
The WT was not edited. No captured prompt, gated fixture, `verbal-prompts.log` or key was read or printed. No model call was
made and the app was not started.

**Scope note.** The branch moved to **a32db47** while this review ran (Task 7b's m1/m3 fix: two test lines, one refusal
string). I read that diff too; it is covered below.

## Verdict in one line

The code is right and complete for what the plan asked. It has no Critical finding and no code-level Important finding.

Three Important items sit on the controller/flight side. Each would cost tonight's hour if left:
- a stale expected refusal string;
- the n5 accept-path call, which no tool can run yet;
- a reader cause the registration does not have.

## What I verified (evidence, not reading alone)

**Tests and type-check** (on an export of 7fb3d04 in `SP\eq-review-copy`, MAIN's vitest from `SP\eq-tmp`; the copy is now deleted):
- The branch's files plus their neighbours: 22 files, **174 passed / 1 skipped**. The skip is the parity file, which has no env by design. The suites run were `earlierQuestion*`, `SessionTracker*`, `IntelligenceEngine*`, `WhatToAnswerLLM*`, `turnDispatch`, `earlierQuestionArm`.
- Electron `tsc` printed **exactly the six baseline errors**.
- a32db47's `earlierQuestionArm.test.ts`: 3/3 (the fixture half is absent).

**The strip removes exactly what the app inserts.** I wrote a throwaway check that composes the real
`WhatToAnswerLLM.generateStream` output (flag on and off) with `splitEarlierQuestion`.
- Inputs: 4 shapes (no context; intent + previous responses; Live texts; behavioral + both). Each was wrapped as
  LLMHelper captures it (`CONTEXT:\n…\n\nUSER QUESTION:\n…`), with a real `buildEarlierQuestion` block from a clipped,
  multi-line parent.
- Result: `strip(on).user === off`, `block === built block`, and `off` is refused.
- Calibration: a mutant (`push(block + ' ')`) makes the check FAIL. File restored, then deleted.

**Capture path.** The captured `user` is LLMHelper's `userContent`, built from `fullMessage`
(`LLMHelper.ts:2534-2538`, `capturePrompt` at `:2728`). So rule 1(e), G and G_twin read the block exactly as inserted.

**Byte identity with the flag off, across the whole branch:**
- `generateStream` gets `''`, so `contextParts` is unchanged (the characterization test pins today's literals).
- The ledger is not read or written.
- `turnId` on `DetectionInput` is never logged or serialized: `chipDeduper.admit` takes 3 named fields, and the broadcasts name their fields.
- The only flag-off change is the one startup line (Minor m2).

**The turn id reaches the call, and the hands-free flight can meet rule 1(b):**
- In auto mode every non-turn detection returns at `main.ts:2100-2111` (mark only). Every answered dispatch therefore comes through `turnDispatchInput`.
- `snapshot().id` is read while the turn is still open. `interviewerTurn.ts:240-242` and `:280-281` return dispatch/supersede without nulling `turn`.
- `handleSuggestionTrigger` (`IntelligenceEngine.ts:180`, no turn id) has no caller.
- Turn ids are per machine instance and are never reset (`interviewerTurn.ts:108`). They cannot collide across meetings.

**The ledger lifecycle:**
- The 3-deep remove-and-push is unit-pinned.
- Supersede: with `turnDedupId` set → `replaceAnswer` → `gate=supersede` + remove-and-push. On the R21 re-entry → push.
- A turn dispatch carries `resolving: true`, so it never enters the fragment hold or the live hold.
- A deduper drop never reaches the engine, so it writes nothing.
- `reset()` runs at `MeetingPersistence.stopMeeting` and on the `reset-intelligence` IPC (see m3).

**Fail-safe.**
- Every call in the step sits inside one try: `earlierQuestionEnabled`, `getAskedQuestions`, `interviewerLinesBefore`, `buildEarlierQuestion` (which also never throws itself), `recordAskedQuestion`.
- The diag line is logged after the write, so a throw logs `gate=error` only (m1 of the plan). This is unit-tested.
- The startup refusal sits in the existing `try` / `app.exit(1)`.

**Flight-read shapes:**
- The startup line is `[Main] earlier question: on|off`.
- The diag line matches both the smoke checker's `DIAG` regex and A2.4's anchored regex. Both `gate=error` shapes match.
- The four Task 9 markers exist in source. `build-electron.js` uses `bundle: false` and no minify, so the strings survive.
- `describeEarlierQuestionAtStartup` is exported from the built module, as `guard-eq.mjs` needs.

**Other paths:**
- `feedForDepthScoring(fullMessage)` sees the block, but `TechnicalDepthScorer` is still a stub (`'balanced'` / `''`).
- The knowledge lookup's `knowledgeQuestion` comes from the block-free transcript.

**What parity covers.**
- `buildEarlierQuestion` on 126 recorded inputs: 21 blocks, `why` compared against the reference.
- `interviewerLinesBefore` against the replay's derivation on 117 captured rows.
- At dist level (Task 9): the reference's 29 CASES, `recordAsked` on its `ledgerWrite` cases, and the constants.
- Task 1's 2,791-input gate differential.
- See m4 for what parity does NOT cover.

## Critical

None.

## Important (controller/flight side; fix before arming)

**I1. The refusal text expected by Task 9 Step 5b is stale after a32db47.**
- a32db47 changed `electron/test/golden/interview60.answers.mjs:324` to "`… carries no single well-formed EARLIER QUESTION block immediately before INTERVIEWER JUST SAID …`".
- Plan Task 9 Step 5b (plan l. 1887) and PLAN-REREVIEW N2 (l. 73) still require stderr to contain "`--no-block: the captured prompt for S1Q04F carries no EARLIER QUESTION block`".
- A2.8 binds that check ("requires exit 2 AND its refusal text"). The new string does not contain the old substring, so Step 5b FAILS on correct code.
- **Fix:** in Step 5b's check (and in LANDED / A3's n4 strings), require `--no-block: the captured prompt for S1Q04F carries no single well-formed EARLIER QUESTION block immediately before INTERVIEWER JUST SAID`.
- Also, before relying on that message, confirm by keys only that s50m's `interview60.prompts.json` has an `S1Q04F` key. Otherwise the run stops first on `--captured has no prompt for` (Task 7b review).

**I2. The n5 "accept path" call has no tool that can run it.**
- STATES.md (`--no-block` ACCEPT row) and A2's pre-hour step 3 rest the accept path on "one live `--no-block --limit 1` call on the smoke capture".
- `interview60.answers.mjs --captured` needs an `interview60.prompts.json` keyed by roster id.
- The smoke produces only `smoke-eq-on.natively_debug.log`, `smoke-eq-on.verbal-prompts.log` and `smoke-eq-on.played.json` (`{ played: [{ id, startedMs }] }`).
- `interview60.prompts.mjs` needs `interview60.timeline.json` with `items[].playedAt`, plus `verbal-prompts.log` and `natively_debug.log`, all in one dir (`interview60.prompts.mjs:54-61`, `idsForDispatches` :35-48).
- No task builds that adapter.
- **Fix (controller, throwaway, in `F\smoke\`):**
  1. Copy the two segment-1 logs into a temp run dir as `natively_debug.log` / `verbal-prompts.log`.
  2. Write `interview60.timeline.json` = `{ items: played.filter(p => p.id !== 'WHY').map(p => ({ id: p.id, kind: 'spoken', playedAt: p.startedMs })) }`. WHY is not a roster id: `--only` would refuse it, and its window must still bound S1Q06F's. So either keep WHY's entry in the timeline and drop it from `--only`, or end S1Q06F's window at WHY's start.
  3. Run `node electron\test\golden\interview60.prompts.mjs <tmp>` (keys/counts only).
  4. Then run `$env:NATIVELY_ROSTER='scenario50'; $env:NATIVELY_SCENARIOS='S1,S2'; node electron\test\golden\interview60.answers.mjs --captured <tmp>\interview60.prompts.json --tag nb-accept-probe --no-block --only S1Q04F --limit 1`. Expect the header `block=stripped from the captured prompt`, then one answer.
  5. Delete `interview60.answers.*nb-accept-probe*` and the temp dir after.

  Until that call is read, the accept path stays unproven, as STATES.md says.

**I3. A gated block on an UNCAPTURED route would VOID the hour on an instrument gap.**
- Uncaptured route 1, the fast/behavioral path: `WhatToAnswerLLM.ts:338-346` → `LLMHelper.streamVerbalWithGeminiFlash` (`LLMHelper.ts:3344-3367`). It inserts the block (`fullMessage`) but never calls `capturePrompt`; the only call is `:2728`, on the streamChat technical route.
- Uncaptured route 2, the knowledge short-circuits (intro / negotiation, `LLMHelper.ts:2449-2457`). They answer with no model call and no capture, after `gate=block` was logged.
- A2.4 classifies a `gate=block` window whose capture lacks the LABEL by K1's screenshot signature only; anything else is `UNEXPLAINED` = **VOID 1(e)**.
- The route is live on this roster. S1Q01 logged `intent override → behavioral` in both s50m and s50l (1 per hour; that is why "S1Q01 was captured in neither"). It reads `no-cue`, but a behavioral-routed gated follow-up, or a short-circuited one, would VOID a mechanically correct hour.
- **Fix (A3 / `eq-flight-read.mjs`, not code tonight):** add named causes.
  - `fast-route`: the window carries `runWhatShouldISay: intent override → behavioral`, or `route: FAST-OVERRIDE`/`BEHAVIORAL` in verbal-diag. The block was inserted but not captured: it is in G for 3b/4a, out of G_twin, and not VOID.
  - `knowledge-short-circuit`: the window carries `Knowledge mode (stream): returning generated intro response` or a `__negotiationCoaching` answer. Built, not inserted; out of G.
  - Calibrate both on synthetic logs.
  - Add both rows to STATES.md.
- Capturing on the fast route in code is NOT recommended tonight: it would change `interview60.prompts.json` coverage against every prior hour.

## Minor

- **m1. STATES.md is stale and missing rows** (`plan\STATES.md`).
  - Its header says HEAD 7fb3d04; the branch is at a32db47, with two more refusal cases pinned.
  - Add three rows:
    - the fast/behavioral route (block inserted, not captured; I3);
    - the knowledge intro/negotiation short-circuit (spec §3.6 row "knowledge-card short-circuit": built, ignored, uncaptured);
    - a main split across two machine turns (past the 8 s supersede). The follow-up's parent is then the main's TAIL entry. 5b's `sameAnchor` will likely still name the chain parent, so the referent can read "correct" while only half the question was shown. This is a spec-level residual, reported in 5c, not fixed.
- **m2. The flag-off path changes one log line.** `main.ts:3452` prints `[Main] earlier question: off` at every startup.
  - This is intended (plan Task 7; smoke segment 2 requires it) and is the branch's only flag-off byte change.
  - Fix: word LANDED.txt / the result note as "flag off = today's prompt, ledger and per-call logs; one new startup line", never "today's logs".
- **m3. The ledger is cleared at meeting END, not meeting start.** It is cleared in `MeetingPersistence.ts:39,56` (`session.reset()`) and by the `reset-intelligence` IPC; `startMeeting` does not reset the session.
  - This is the transcript's own lifecycle, and it matches spec §3.1's `reset()` row. With autostart, the first meeting begins empty.
  - The readiness probe's entry does persist into the run window. A2 m8 already accounts for it.
  - No fix.
- **m4. What parity does NOT cover.**
  - The fixtures hand the app and the reference the same recorded ledger, so the mapping from the LIVE call sequence to the ledger is proven only by:
    - the unit tests;
    - Task 10 Step 6's ledger rebuild on the smoke;
    - A2.9's `eq-b4-cal` on the hour.
  - The mapping in question is: which calls write, with which `turnId`, and the supersede removal.
  - The dist-level `recordAsked` check covers only the reference's `ledgerWrite` rows.
  - No fix. State it in LANDED.txt so "byte-equivalent to the replay" is read as "on the same inputs".
- **m5. The engine-catch diag line carries an exception message** (`IntelligenceEngine.ts:385`, `error=${JSON.stringify(message)}`).
  - Every throwable in that try has a message without interview text today (a junk env value, internal errors), so Review Focus 4 holds by inspection.
  - Only the `buildEarlierQuestion` path is test-pinned for "never text".
  - No fix. Note it in STATES.md's diag-line row.
- **m6. The plan's Task 9 list will need the a32db47 paths.**
  - a32db47 touches `earlierQuestionArm.test.ts` and `interview60.answers.mjs`, which are already in the landed set.
  - Fix: confirm EXPECTED in LANDED.txt is computed at a32db47, not 7fb3d04.

## Flight needs that no task of this plan builds (tracked by A2's pre-hour list; listed for completeness, not findings against the branch)

P2 (the focused-off `focusedFor` harness edit in `interview60.flight.mjs` with `NATIVELY_FLIGHT_FOCUSED`, its own vitest and
review, a separate MAIN commit), `eq-b4-cal.mjs`, `window-eq.mjs`, `night-gates.ps1`, `guard-eq.mjs` (+g1–g5),
launchers, `eq-precheck.ps1`, `register-eq.ps1`, `eq-flight-read.mjs` (with I3's causes), `eq-gsitting.ps1`,
`eq-twins.mjs`. None exists in the branch, and none needs app code.

## Not shown

- No dist was built and no live run was made. The three `main.ts` forwards, the startup refusal and the env crossing the scheduled-task seam are proven only by Task 9/10, as STATES.md says.
- The hedge legs under a real race were not exercised: the mock proves contents, not timing.
- The full suite was not re-run. I relied on Task 8's 1191/9/0; my 174/1 covers only the touched files and their neighbours.
- a32db47's fixture half was not run (gated files not read).
- Whether the model USES the block is the flight's measure.
