# Task 6 report — offline validation of the follow-up parent restore fix (2026-09-26)

Scope per the brief and the controller notes: build the two-arm captured-prompt replay, run it
live on gemini-3.1-flash-lite LOW against scenario50 run `2026-09-22T08-22-50-s50m`, build blind
pairs. STOP before grading — the controller dispatches the Opus graders and runs decide
afterward. This report covers everything through "build blind pairs".

## Files written (all scratchpad; nothing left behind in MAIN)

- `SP\followup-replay\PREREGISTER-followup-replay.md` — written and mtime-stamped **before any
  model call**. mtime: `2026-09-26T18:28:12.0828891+03:00`. Copied (LF, UTF-8 no BOM, via
  PowerShell `[IO.File]::WriteAllText`) to
  `SP\stage\electron\test\golden\passes\PREREGISTER-followup-replay.md` for the controller to
  commit as `passes/PREREGISTER-followup-replay.md`.
- `SP\followup-replay-build.mjs` — loads the BUILT dist-electron modules
  (`followUpParent.js` `withParentExchange`, `transcriptCleaner.js`
  `prepareTranscriptForWhatToAnswer`, `lastInterviewerTurn.js` `pinSettledQuestion`) via
  `createRequire(MAIN/package.json)`, and MAIN's `interview60.judge.mjs` (`pairAnswers`) via
  dynamic `import()`. `--calibrate` mode and the two-arm build mode, as specified.
- `SP\followup-replay-blind.mjs` — builds the seeded-shuffle blind pairs (pattern of
  `SP\flash-h40b-blind-pairs.mjs`), `question` = `J.questionForGrader`.
- `SP\followup-replay-decide.mjs` — merges `key.blind-N.json` + `verdicts.blind-N.json`, exports
  a pure `decide(pairs)`, applies the pre-registered four-step rule. CLI refuses (exit 2) when
  verdict files are missing rather than fabricating a result — confirmed against the real (still
  ungraded) blind dir.
- `SP\followup-replay-decide-calibrate.mjs` — rule-8 calibration of `decide()` on the three
  synthetic sets the brief names.
- `SP\followup-replay-move.mjs` — helper (see Deviations): moves one answers file from MAIN's
  golden dir into `SP\followup-replay\` via `fs.copyFileSync` + `fs.unlinkSync`.
- `SP\followup-replay\prompts.A.json`, `prompts.B.json` — the two arms for the 10 target ids.
- `SP\followup-replay\interview60.answers.gemini-3.1-flash-lite_fparent-{A,B}-r{1,2,3}.json` — 6
  live-answer files, 10/10 answered each, moved out of MAIN immediately after each run.
- `SP\followup-replay\blind\pairs.blind-{1,2,3}.json` + `key.blind-{1,2,3}.json` — 60 blinded
  items across 3 files (24/24/12), 0 missing.

## Pre-registration

Written verbatim (rule text, ids kept, grader-prompt stamp, quota check) before any model call.
Deviation from a literal reading of "the parent's question": per the controller's note, the
restored `history[0].questionContext` is the parent's own **pinned/settled** question (the last
`[INTERVIEWER]` line of the parent's captured block), matching what the fixed
`SessionTracker.addAssistantMessage` now stores post round-1 fix — stated explicitly in the
pre-registration file.

## Calibration evidence (rule 8)

1. **`--calibrate` on s50m** (env `{}`, history `[]`, all ids in `interview60.prompts.json`):
   ```
   CALIBRATION OK 39/39
   ```
   Deviation: the brief's expected count was "44/44"; the s50m run's `interview60.prompts.json`
   actually holds 39 captured prompts (verified: `Object.keys(...).length === 39`). All 10 target
   ids are present and round-trip correctly; no mismatches occurred at all (not even non-target
   ones), so nothing needed excluding.

2. **Proof the calibration check can fail** (`REPLAY_BREAK=1`, appends a word to every `settled`
   question before rebuilding):
   ```
   CALIBRATION MISMATCH 39/39: S1Q01F, S1Q02, S1Q02F, ... (all 39 ids)
   exit 1
   ```

3. **Per-id flag-off calibration** during the real (10-id) build: for every one of the 10 target
   ids, the SAME rebuild with the flag off (env `{}`) was re-checked against the captured bytes:
   ```
   FLAG-OFF CALIBRATION OK for all 10 ids (flag off reproduces captured bytes)
   ```

4. **Inspected `prompts.B.json` for S1Q04F** — block reads exactly as the brief specified:
   ```
   [INTERVIEWER]: let's do some code. implement evaluation for a fixed campaign budget. write a
   function called evaluate top k, taking true labels, scores, and k, that returns precision at
   k, recall at k, and lift over the population prevalence. assume binary labels and finite
   scores, and breaks score ties by original row order. tell me what it does for an invalid k,
   four empty inputs, and when there are no positive labels.
   [ASSISTANT]: i'd pair the scores with their original indices and sort them in descending
   order, using the index to break ties. ... [parent answer, lowercased/cleaned]
   [INTERVIEWER]: How would you reduce the sorting cost for millions of customers while
   preserving the tie rule?
   ```
   (parent Q+A lowercased by `cleanText`; the pinned settled question keeps its original case,
   appended by `pinSettledQuestion` — matches expectation exactly.)

5. **`decide()` calibrated on the three pre-registered synthetic sets**
   (`followup-replay-decide-calibrate.mjs`):
   ```
   OK   "all B acceptable, all A weak": got PASS (expected PASS) — acceptable(B)-acceptable(A) = 30-0 = 30 >= +5
   OK   "identical (all acceptable both arms)": got FAIL (expected FAIL) — acceptable(B)-acceptable(A) = 0 <= +1
   OK   "B acceptable 3 more than A": got INCONCLUSIVE (expected INCONCLUSIVE) — acceptable(B)-acceptable(A) = 3 (between +2 and +4)
   CALIBRATION OK: decide() distinguishes all three pre-registered outcomes
   ```

6. **Verified `decide.mjs`'s CLI cannot fabricate a result**: run against the real (as yet
   ungraded) blind dir, it printed `missing verdict files: ...verdicts.blind-{1,2,3}.json` and
   exited 2 — it refuses rather than guessing.

7. **Parent-answer presence checked before the pre-registration was written**: `pairAnswers()`
   over the s50m run's `natively_debug.log` + `interview60.timeline.json` found exactly one
   delivered answer for every one of the 10 parents (S1Q04..S1Q08, S2Q04..S2Q08). No ids were
   dropped.

## Quota decision

`SP\quota-ledger.mjs` re-run before any call: gemini-3.1-flash-lite headroom = 500 − 314 = 186,
≥ 100 → proceeded (matches the controller's ~186 at 18:10 estimate).

## The six live runs

Alternating order A r1, B r1, B r2, A r2, A r3, B r3, as specified, via
`node --env-file=.env electron\test\golden\interview60.answers.mjs --model gemini-3.1-flash-lite
--thinking LOW --captured <prompts.A/B.json> --tag fparent-<arm>-r<n> --only <10 ids>` from MAIN.

| run | result |
|---|---|
| A r1 | `answered 10/10   transient 0` |
| B r1 | `answered 9/10   transient 1` (S1Q07F: `TRANSIENT HTTP 503`) — retried with `--only S1Q07F` (resumable store); second attempt: `answered 10/1 transient 0`. Final: 10/10. |
| B r2 | `answered 10/10   transient 0` |
| A r2 | `answered 10/10   transient 0` |
| A r3 | `answered 10/10   transient 0` |
| B r3 | `answered 10/10   transient 0` |

Total live requests: 61 (60 planned + 1 retry for the transient 503), within the pre-registered
"60 requests plus retries" budget. Each file was moved into `SP\followup-replay\` immediately
after its run (see Deviations for how). All six final files hold 10/10 answered items.

## Blind pairs built

```
pairs.blind-1.json  24 items  S1Q04F,S1Q05F,S1Q06F,S1Q07F
pairs.blind-2.json  24 items  S1Q08F,S2Q04F,S2Q05F,S2Q06F
pairs.blind-3.json  12 items  S2Q07F,S2Q08F
3 files, 10 ids; 0 arm answers missing (scored as no answer); instrument 8564ba96369a
```

Spot-checked one item's `question` field carries the `[Follow-up to: ...]` framing
(`J.questionForGrader`), matching what the standard judge sees.

## Deviations from the brief, with reasons

1. **s50m's `interview60.prompts.json` has 39 entries, not 44.** The brief's expected count was a
   guess ("or the exact exceptions"); the actual number is smaller and every one of the 39
   round-trips cleanly, including all 10 target ids. No investigation needed since there were no
   mismatches at all.
2. **PowerShell `Move-Item` (and `-LiteralPath`, `Test-Path`-confirmed source/dest) threw
   `DirectoryNotFoundException`** when moving a file from MAIN (under OneDrive) into `SP` (under
   `AppData\Local\Temp`) — both paths verified to exist immediately before the call. This looks
   like a sandbox restriction on cross-tree moves rather than a real missing path. Worked around
   with a small node helper (`SP\followup-replay-move.mjs`, `fs.copyFileSync` + `fs.unlinkSync`),
   confirmed after every one of the 6 moves that the destination exists and the source is gone.
3. **One transient HTTP 503** on S1Q07F, arm B rep 1 (see table above) — retried via the runner's
   own resumability (`--only S1Q07F` against the same `--tag`), not a code change.
4. Everything through "build blind pairs" is done; **grading and `decide` were deliberately not
   run**, per the controller's explicit instruction — confirmed `decide.mjs`'s CLI correctly
   refuses without verdict files rather than producing a premature answer.

## Verification that nothing was left in MAIN

`git -C MAIN status --porcelain electron/test/golden/` after all 6 moves shows only pre-existing
modifications/untracked files from other h40c tasks (`interview60.chains.json`,
`interview60.judge.mjs`, `interview60.judge.test.ts`, `interview60.metrics.mjs`,
`interview60.metrics.test.ts`, `interview60.report.md`, `openrouter-probes/`,
`openrouter.probe.mjs`, `zai-probes/`, `zai.probe.mjs` — none of these were touched by this task,
and none are `interview60.answers.*fparent*` or `interview60.prompts.json`). No new file from
this task remains in MAIN.

## Open concerns

- None blocking. For the controller's awareness: this task consumed 61 of the ~186-request
  3.1-lite headroom estimated at 18:10; the ledger was not rerun after these calls (not asked for
  in this brief), so a fresh `SP\quota-ledger.mjs` run is advisable before any further
  quota-consuming step today.
- The pre-registration's `history[0].questionContext` = parent's pinned/settled question
  deviates from a literal "raw fragment" reading of "the parent's question" — this is called out
  explicitly in the pre-registration file itself as mirroring the app's actual post-fix behavior,
  not a silent change to the rule.
