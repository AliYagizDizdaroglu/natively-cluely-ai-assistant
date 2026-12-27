# diag38 review (Opus): post-hoc 3.8 Flash diagnostic kit

**SPEC: FAIL  QUALITY: CHANGES**

Reviewed: `diag38\DESIGN.md`, `diag38\diag38.mjs`, `diag38\launch-grader-diag38.mjs`, both calibrations and mutant outputs,
`reports\diag38-report.md`, the user's request (`build\progress.md`:86), the runner `sp\gemma-answers.mjs`, `grade\score-rd.mjs`,
MAIN `electron\test\golden\interview60.prompts.mjs` and `electron\llm\promptCapture.ts`.
No model was called. Nothing was written except this file and throwaway scripts in my scratchpad. Every probe printed ids and scores only, never prompt or answer text.

## What I ran
- `node cal-diag38.mjs`: CAL OK, 127/127. `node cal-launch-grader-diag38.mjs`: CAL OK, 75/75.
  I did NOT re-run the mutants: `mutants-diag38.mjs` writes mutant copies into `diag38\`. I relied on the recorded 42/42 and 22/22.
- I ran `diag38.mjs --select <r1 run> --out-dir <scratchpad>` on the real graded run. It calls no model. Result: 10 of 23 candidates selected, all tier 0:
  `EF02 RE08 EF03 RE05 RH04 RH09 RH10 RH11 RH19 RH15`.
  - Skipped for no captured prompt: `RE06`, `RE18`.
  - Cut by the cap: `RH16 RE16 EF06 EF07 RH18 RH20 RE19 RE04 RH07 RH08 RH12`.
  - 9 of the 10 are there only because of `bare:captured-high:wrong(c=0/4)`.
- Pairing probe, ids only: for each key of the run's `interview60.prompts.json`, I took the token overlap of the capture's last transcript line with every roster question.
- Dispatch probe: for all 49 `[Main] dispatch` lines I compared the play-window id with the id whose roster text best matches the dispatch's `question=`.
- B leak probe: `buildB` on all 42 real captures. I counted transcript 6-word shingles that survive into B outside the roster lines B adds.

## Findings

### BLOCKING B1: A is not the item's prompt for about 16 of the 42 captured ids, and 9 of the 10 selected items are among them
Rests on DESIGN "A = the exact {system, user} the app captured for that item" and on the hunt item "A not being the exact captured prompt".

- **Evidence.** For these ids, the last interviewer line of `prompts[id].user` is the next roster item's question (overlap 1.00 with the next item, 0.00 to 0.50 with its own):
  - EF02→RE08, RE08→RE04, RE04→EF03, EF03→RE05, RE05→RH04, RH04→RE06
  - RH09→RH10, RH10→RH11, RH11→RE09
  - RE16→EF06, EF06→RE17, EF07→RH18, RH18→RE18, RH20→RE19, RE19→RE20
  - RH15 and RH16 are also off (own 0.09 and 0.00).
- **The shape of the defect.** Each chain ends at an id with no prompt (`RE06, RE09, RE17, RE18, RE20`).
  - The dispatch windowing is correct: every dispatch's `question=` matches its window id, apart from my heuristic's false hits on one short roster question.
  - So the defect is in `pairCapturesToDispatches` (`promptCapture.ts:60-82`). It is greedy: "first unused capture in [-1 s, +30 s]".
  - A dispatch with no capture of its own takes the NEXT turn's capture, and the shift cascades down the chain.
  - Every one of captured-high's 16 c0 grades sits on a mis-keyed id. That arm answered the wrong question, so these are not model failures.
- **Consequence for diag38.** `--select` today spends all 20 requests on these items.
  - A answers a different question from the one the grader is given (`questionForGrader` uses the roster), so A grades wrong.
  - B answers the roster question, so it likely grades right.
  - The table then prints "pipeline defect". That label would be wrong: the cause is a harness pairing artifact, not the app.
  - B is not clean either. It keeps A's head, and the intent/shape block in that head belongs to the other turn.
- **Fix.**
  - In `loadPlan` (and as a filter in `--select`), validate A per item: the capture's last interviewer line must match the item's roster question (or the dispatch's `question=`), with a threshold calibrated on known cases (RH04 must fail, RH08 and RE01 must pass). Refuse an item that fails; never guess.
  - Exclude failures of any arm built from `prompts.json` (captured-high) on ids that fail this check.
  - Better still: re-pair the captures by dispatch order or question text for this run, in a scratch copy, before any selection.

### IMPORTANT I1: the selection order lets reported-only bare-arm wrongs outrank the flight's own failures
`diag38.mjs:76-81`: the tier is "any wrong in any source", and the source only breaks ties inside tier 0.

- DESIGN's question is "for the answers the flight got wrong or weak", and the brief asks to fall back to the weakest when there are few or no wrong answers.
- The flight has 0 wrong. Its 2 weak answers are RH08 (Live, c=2/4), which is cut by the cap, and RE06, which is skipped because B1 stole its capture.
- The fallback never fires, because bare arms fill tier 0. B1's artifact does most of that, but even after B1 is fixed, RH19 (bare low c0) and any genuine captured-high wrong would still rank above the flight's weak answers.
- **Fix.** Rank by source first (in-app/appended, then Live, then bare), wrong before weak inside a source. Or at least put the flight's weak answers ahead of bare-arm wrongs.

### IMPORTANT I2: the reading table mislabels Live-sourced items
`diag38.mjs:181-187`, and the DESIGN reading table; this is the "a reading table that could mislabel" hunt item.

- For RH08 and RE06, the weak answer is the Live text. The pipeline's own shadow answer for the same turn was acceptable: all 21 S answers were acceptable, and RH08's capture does match RH08.
- A is that pipeline capture. Two outcomes are misread:
  - A right, B right prints "lite-model ceiling", but the lite model already answered acceptably.
  - A wrong, B right prints "pipeline defect" about a prompt that never produced the shown answer.
- **Fix.** For `src=live` items, read the item's S grade and label it, e.g. "Live-answer weakness; pipeline S acceptable". That row needs no 3.8 requests. Or, if they do run, give them their own table meaning.

### MINOR M1: requests are not pair-atomic, and the cap has no headroom
`diag38.mjs:157-167`, `runLoop`.

- An item's A starts whenever `used < 20`. At `used = 19`, A runs and B never does, so one request is spent on half an item.
- 10 items plan exactly 20 requests. The runner's unconditional stream-cut re-ask (3 of 8 3.8 Flash answers were cut on 2026-09-11) will push items past the cap.
- **Fix.** Start an item only when at least 2 requests remain (3 is better), or plan 9 items.

### MINOR M2: the quota day and the ledger
- The reset hour is right: `QUOTA_RESET_UTC_HOUR = 7` is 10:00 TST.
- The ledger counts only diag38's own requests (the report says so).
- The app pings each model once at startup, so any app start or 3.8 probe since 07:00Z has spent part of today's 20. Before `--run`, the controller should confirm that no MAIN app start or 3.8 Flash call has happened since 07:00Z. The flight's app ran 00:00-01:40Z, before the reset.

## Verified sound (on the hunt list)
- **B does not leak the transcript.** All 42 real captures were built:
  - 0 refused, system unchanged 42/42;
  - 0 B carrying the PREVIOUS RESPONSES, EARLIER QUESTION or LIVE LISTENER heads;
  - 0 transcript 6-word shingles in B's kept head or tail, once the roster lines B adds are allowed;
  - 0 system prompts sharing an 8-word shingle with their transcript.

  The defect is in which capture is used (B1), not in B's construction.
- **A's bytes match the app's request shape.** The runner's `--captured` mode sends `captured.system` as `systemInstruction` and `captured.user` as the single user turn, at temperature 0.4, with no thinkingConfig. That matches the app's `streamGeminiWithStallFallback(userContent, model, ..., verbalSystem)` (LLMHelper.ts:2728-2732).
  - A and B differ only in the prompt, as designed.
  - Thinking is 3.8's default, not the app's LOW. This is a design choice and applies to both arms.
- **Quota mechanics:**
  - `REQUEST_CAP` is 20 and `MAX_ITEMS` is derived from it;
  - `GEMMA_MAX_TRIES=1` and the runner's markers are guarded;
  - `cutRetried` is counted;
  - more than 10 selected items are refused before any call;
  - resume costs 0;
  - the run never prints text.
- **Blinding, the grader pin and memory-clean settings:**
  - 2 files, and an id's A and B never share a file;
  - `question` and `heard` are identical for both arms, and the keys are `q01..`;
  - the key is in `diag38\keyhold\`, and the launcher refuses any non-pairs file in `pairs\`;
  - the grader's rules are only `Read(pairs)`, `Read(rubric)` and `Edit(verdicts)`;
  - `--model claude-opus-5-5` is exact, and the CLI model and every transcript model are checked against it;
  - `--setting-sources project,local`, `--strict-mcp-config`, the memory-ABSENT gate and the post-launch checks are all in place.
- **The DESIGN predates the grades:** it is dated 03:38, and grading started 03:4x.

## Side finding for the controller, outside diag38
score-r1's reported arm "captured-high: acceptable 23, wrong 16 of 42" comes from the same mis-keyed `interview60.prompts.json` (B1). It must not be quoted as a 3.5-lite HIGH quality result. The run's `INTEGRITY ... captures MATCH` did not catch the mis-keying.

**Root cause, unconfirmed:** a dispatch whose own capture is missing, likely Live-shown turns, takes the next turn's capture. To confirm, read `verbal-prompts.log` against the dispatches.

## Not shown
- The mutants were not re-run.
- The real runner and the real `claude` binary were not exercised.
- I did not prove which turns lack their own capture, only the shift pattern.
- The overlap heuristic is approximate. The 16 shifted ids are unambiguous (next-item overlap 1.00 against own ≤0.50), but RH12 and RH17 (own 0.86 and 0.83) I judged correctly keyed.
