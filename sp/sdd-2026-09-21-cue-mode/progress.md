# SDD ledger — plan: docs/superpowers/plans/2026-09-21-cue-mode.md

Spec: docs/superpowers/specs/2026-09-20-cue-mode-design.md (approved 2026-09-21 evening).
Worktree: C:\Users\sotka\OneDrive\Masaüstü\natively-cluely-ai-assistant\.claude\worktrees\whole-turn, branch feat/whole-turn-answers.
Branch base for the final review: a4a26af (HEAD when execution started).
Scope: Tasks 1–7 by subagents; Tasks 8–9 are operator tasks that wait for s50m (2026-09-22).

Ruling: every subagent seat (implementers, task reviewers, re-reviewers, the final whole-branch review) runs on model `sonnet` — the user chose "subagent driven on sonnet 5", and a user instruction outranks the skill's "most capable model" for the final seat — costs a weaker final review, mitigated by the controller adjudicating its findings against the spec.

## Pre-flight conflict scan (2026-09-21)

| pair / task | produces → consumes | finding |
|---|---|---|
| T1 → T6 | `CUE_RULE`, `CUES_SENTINEL`, `CUE_MAX_LINES`, `CUE_MAX_WORDS`, `SPOKEN_LENGTH_AND_DEPTH` in prompts.ts → `P.*` from the built dist and the TS import in cueArm.test.ts | names match; T6 Step 8 rebuilds dist so the built copy carries T1–T2 |
| T1 → T7 | `CUE_RULE` starts `\n\n[CUES FIRST]` → `CUE_RULE_MARK = '[CUES FIRST]'` pinned by the flight test | match |
| T2 → T3 | `stripCueBlock(source, onCues?)` → composed innermost after `stripModelSentinel` | match |
| T2 → T6 | `stripCueBlock` from dist `verbalStreamFilter.js` → both answers.mjs chains | match |
| T3 → T4 | `onCues` is the 8th `generateStream` param (after `liveTexts`) → engine passes it 8th; engine test stubs 8 params | match |
| T4 → T5 | emit 5th arg `cues?` → main.ts payload `cues?` → preload passes data through → electron.d.ts type → renderer reads `data.cues` | match; T5's renderer type check depends on T4's d.ts change (T5 runs after T4) |
| T5 internal | `applyAnswerToken(prev, token, replace, newId, cues?)` in test and in NativelyInterface; CueBlock number span is the first span in each li, as the test queries | agrees |
| T6 internal | check contexts `{ spoken, cues, cuesSentinel, cueMaxLines, cueMaxWords }` in checks and tests; `CUES_CALIBRATION` shapes match the test's iteration; cueArm round-trip relies on `VERBAL_WHAT_TO_ANSWER_PROMPT` ending `${SPOKEN_LENGTH_AND_DEPTH}${CUE_RULE}` (T1) | agrees |
| T6 internal | metrics fixture: two cues lines → `{ n: 2, present: 1, wellformed: 1 }`, `delivered` is 2 in that fixture, row fails on present ≠ n; `GATE.slice(-4)` order pinned, budget, length, cueBlocks | agrees |
| T6 → T7 | `--no-cues` needs `--captured` + `--tag` → the flight always passes `--tag` and `--captured` for captured arms | match |
| T6 (d) | adds `stripCueBlock` to two already-duplicated chain lines in answers.mjs | pre-existing duplication (both chains existed); a reviewer flag is expected — ruled below |
| T6 gap | `electron/test/golden/run.mjs` (the older golden runner) also applies `VERBAL_CHECKS` and runs the shipped chain — not in the plan | ruled below |
| T4 internal | engine test drives `runWhatShouldISay` on an empty `SessionTracker` with a question | the pinned-question test's second case does the same with `contextOverride`; if the engine refuses an empty session, the dispatch tells the implementer to pass `contextOverride: '[INTERVIEWER]: ' + QUESTION` |

Ruling: T6 (d) keeps the two chain lines as two lines — the duplication predates this plan and de-duplicating the two request functions is outside the request (surgical-change rule) — costs one more line to keep in sync, already the case for the four existing filters.
Ruling: run.mjs joins Task 6 — the older golden runner applies every `VERBAL_CHECKS` entry and runs the shipped chain; after T1 the shipped prompt asks for a cue block, so without `stripCueBlock` in its chain the block would leak into its `spoken` text and `cues_present` would run on an undefined field. The dispatch adds the same one-line chain change and `cues` in its check context. Costs nothing if run.mjs is dead; leaves a leaking runner if skipped.

## Tasks

- Task 1: cue rule constants + prompt tail — pending
- Task 2: extractCues + stripCueBlock — pending
- Task 3: WhatToAnswerLLM composition + onCues — pending
- Task 4: engine log + first-token cues + IPC + types — pending
- Task 5: renderer (answerMessages, CueBlock, NativelyInterface) — pending
- Task 6: harness checks, cueArm, answers.mjs flags, metrics row (+ run.mjs) — pending
- Task 7: flight captured-no-cues twins — pending
- Tasks 8–9: operator, after s50m — not part of this execution

## Log
- Task 1: dispatched (implementer sonnet), BASE a4a26af, brief .superpowers/sdd/2026-09-21-cue-mode/task-1-brief.md
- Task 1: implementer DONE, commit 8682b32 (a4a26af..8682b32); review dispatched (sonnet)
- Task 2: dispatched (implementer sonnet), BASE 8682b32, brief .superpowers/sdd/2026-09-21-cue-mode/task-2-brief.md (runs concurrently with the Task 1 review; any Task 1 fix round waits for it)
- Task 2: implementer DONE, commit 577d13a (8682b32..577d13a); review dispatched (sonnet)
- Task 3: dispatched (implementer sonnet), BASE 577d13a, brief .superpowers/sdd/2026-09-21-cue-mode/task-3-brief.md (Task 1/2 fix rounds, if any, wait for it)
- Task 1: review clean (spec ✅, quality Approved); ⚠️ trailer resolved by controller: git log -1 8682b32 shows the Co-Authored-By line
- Task 1: minor (deferred): report narration cites the whole-folder run as brief-mandated (it was extra diligence)
- Task 1: minor (deferred): pre-existing stderr noise in verbalFallback.test.ts and LLMHelper.groqSystemMessage.test.ts under a whole-folder run — not from this task's files
- Task 1: complete (commits a4a26af..8682b32, review clean)
- Task 3: implementer DONE, commit 6b7817f (577d13a..6b7817f); review dispatched (sonnet)
- Task 4: dispatched (implementer sonnet), BASE 6b7817f, brief .superpowers/sdd/2026-09-21-cue-mode/task-4-brief.md (Task 2/3 fix rounds, if any, wait for it)
- Task 2: review clean (spec ✅, quality Approved); ⚠️ trailer resolved by controller: the commit body carries the Co-Authored-By line
- Task 2: minor (deferred): stripCueBlock docstring bound 'at most a partial sentinel' is loose for a whitespace-only stream (the whole run is held; correct behaviour, imprecise comment) — verbalStreamFilter.ts:371-373
- Task 2: minor (deferred): no test for a whitespace-only stream nor for a bare 'N|' line (both traced correct by the reviewer)
- Task 2: minor (deferred): a cue line that empties after quote-stripping ('1| ""') is dropped rather than closing the block; no realistic trigger
- Task 2: minor (deferred): cuePhrase/CUE_LINE parallel extractSuggestions' label parsing (plan-mandated scope; consolidation candidate)
- Task 2: minor (deferred): pre-existing console.warn noise from filterCodeFences tests in the file-level run
- Task 2: complete (commits 8682b32..577d13a, review clean)
- Task 3: review clean (spec ✅, quality Approved); ⚠️ trailer resolved by controller: the commit body carries the Co-Authored-By line
- Task 3: minor (deferred): the one-line pipeline summary comment in WhatToAnswerLLM.ts (~293, 'Compose: sentinel strip → fence filter → ...') does not mention the cue strip; the paragraph below it does
- Task 3: minor (deferred): report bookkeeping typo (+23/-2 vs +21/-2)
- Task 3: minor (deferred): onSuggestionsOnce and onCuesOnce are twin once-guards; a shared helper is an option if a third arrives
- Task 3: complete (commits 577d13a..6b7817f, review clean)
- Task 4: implementer DONE, commit d648ff3 (6b7817f..d648ff3); review dispatched (sonnet)
- Task 5: dispatched (implementer sonnet), BASE d648ff3, brief .superpowers/sdd/2026-09-21-cue-mode/task-5-brief.md (Task 4 fix round, if any, waits for it)
- Task 5: implementer DONE, commit 51424e4 (d648ff3..51424e4); review dispatched (sonnet)
- Task 4: review clean (spec ✅, quality Approved); ⚠️ none; trailer confirmed by controller (grep count 1); reviewer traced onCues-before-first-yield through stripCueBlock and the sentinel-only-token skip
- Task 4: minor (deferred): IntelligenceEngine.cues.test.ts never drives the model-source-sentinel first-token branch (~429-440) with cues; the branch was traced by reading, not by a test
- Task 4: minor (deferred): pre-existing stderr noise in cooldown/codingAdvisory tests (stub LLMHelper lacks getCurrentModelId) — not from this task's files
- Task 4: complete (commits 6b7817f..d648ff3, review clean)
- Task 6: dispatched (implementer sonnet), BASE 51424e4, brief .superpowers/sdd/2026-09-21-cue-mode/task-6-brief.md, carrying the run.mjs ruling and the T6(d) ruling (Task 5 fix round, if any, waits for it)
- Task 5: review clean (spec ✅, quality Approved); trailer confirmed by controller (grep count 1)
- Task 5: ⚠️ resolved by controller — cues cannot ride on a negotiation-coaching answer: that answer is a knowledge-intercept short-circuit (LLMHelper.ts:1140/2449 yield one {__negotiationCoaching} JSON object without calling the model), so no cue block exists, stripCueBlock reports [] and the engine stashes nothing (pendingCues only set when non-empty); cost if wrong: a cosmetic Cues heading above a coaching card
- Task 5: minor (deferred): CueBlock.test.tsx never asserts aria-label=Cues (static literal; brief-mandated test code)
- Task 5: minor (deferred): NativelyInterface.tsx:2618 length guard duplicates CueBlock's own empty guard (mirrors the sibling msg.metrics pattern)
- Task 5: complete (commits d648ff3..51424e4, review clean)
- Task 6: implementer DONE_WITH_CONCERNS, commit f299fae (51424e4..f299fae); review dispatched (sonnet)
- Ruling: the implementer's git stash + stash pop (a standing-constraint violation) is recorded and verified harmless by the controller — stash list empty, working tree clean, the commit holds exactly the eight expected files; no rework — costs nothing now; the constraint stays in every later dispatch
- Ruling: the three interview60.metrics.test.ts edits beyond the brief's Step 1 (two exact-array GATE row lists gain the new row's label; the flawless() fixture gains a cueBlocks field so evaluateGate does not throw) are accepted as a plan omission — the plan added a GATE row and re-pinned slice(-4) but never updated the tests that enumerate every row or the fixture that must pass every row; the Task 6 reviewer judges them on the diff — if wrong, a row label or fixture value would mask a real gate change
- Task 7: dispatched (implementer sonnet), BASE f299fae, brief .superpowers/sdd/2026-09-21-cue-mode/task-7-brief.md (Task 6 fix round, if any, waits for it)
- Task 7: controller correction sent mid-task — the brief's Step 4 dry run through the scratchpad dry-runs.mjs helper IS allowed (it lends an empty .env and removes it in finally); the dispatch had said to skip dry runs
- Task 7: implementer DONE, commit feaf897 (f299fae..feaf897); dry run through dry-runs.mjs: dryskip + dryfocus exit 0, three captured-no-cues arms planned with --no-cues; review dispatched (sonnet)
- Branch gates at feaf897 (controller): full vitest run 88 files / 778 passed / 5 skipped (pre-existing gitignored fixtures), electron tsc 6 (baseline), renderer tsc 0 (baseline); whole-branch review package written: review-a4a26af..feaf897.diff (7 commits, 128 KB)
- Task 6: review spec ✅, quality Approved with 2 Important: (1) plan-mandated — metrics.mjs:122 wellformedCues hardcodes the limits 5/8 with no test to catch drift from CUE_MAX_LINES/CUE_MAX_WORDS; (2) the disclosed git stash use (already ruled harmless above); ⚠️ the live round trip (real model → stripCueBlock → r.cues → checks) is not exercised by the task's evidence
- Ruling: Task 6 fix round 1 = a drift test in interview60.metrics.test.ts that derives its cue lines from CUE_MAX_LINES/CUE_MAX_WORDS imported from ../../llm/prompts (TS, as cueArm.test.ts does) so the literals must agree with the constants or the test fails; NO dist import in metrics.mjs because the module reads logs on machines where the dist may not be built (its own comment at ~115) — costs one test; if wrong, the literals still drift but the test is the tripwire
- Ruling: the ⚠️ live round trip is exercised now by the controller with a 2-id --cues smoke on s50l's captured prompts (2 requests on the answer model, today's quota, before the 07:00 UTC reset); the full bench stays Task 8 after s50m
- Task 6: minor (deferred): esbuild warning import.meta not available in cjs output at interview60.metrics.test.ts:11 is pre-existing (the diff touches the file but no hunk is near line 11; a pre-existing @ts-ignore comment documents the ESM/CJS tension)
- Task 6: minor (deferred): the vite CJS-deprecation warning in the vitest run is a global CLI artifact, less rigorously evidenced in the report
- Task 6: minor (deferred): cues_grounded's digit-run heuristic extracts 8 from int8 and would false-flag a figure written in words; inherent to the specced mechanical check
- Task 6: fix round 1 dispatched (resume implementer, sonnet)
- Live exercise (controller, rule 7): --cues on two s50l captured prompts (S1Q02, S2Q05) via node --env-file=<MAIN>/.env from the worktree, model gemini-3.1-flash-lite thinking LOW: env-first key read worked, withCueRule inserted the rule mid-prompt (the captured tail is the user_context block), the real model emitted a cue block on both, the built stripCueBlock removed it, records carry cues; checks cues_present/wellformed/grounded/clean 2/2 each, sentinel_clean 2/2, budget 1/2 (S2Q05 98 words — the known length lever, unrelated to cues); TTFT 6.2 s / 5.2 s; cues S1Q02 = [Total churners and target group size | True positives and precision calculation | Consistency explanation], S2Q05 = [Sorting by relevance | Tracking state for constraints | Iterative budget-constrained selection]; record moved to scratchpad interview60.answers.gemini-3.1-flash-lite_cues-smoke.json; NOT exercised: --no-cues on a cue hour (no cue hour exists yet), the app's own IPC/renderer leg (needs a scheduled-task smoke, Task 9)
- Task 7: review spec ✅, quality Needs fixes — Important (plan-mandated): hasCueRule uses .some() over ALL captured entries, so a mixed set (some prompts with the rule, some without) gates the arms open and answers.mjs --no-cues then refuses per id mid-flight instead of a clean skip; the brief's tests never cover a mixed set; also hasCueRule scans entries capturedOnly would never replay; minors: per-arm skip lines (three) vs the spec's 'one log line'; the test does not pin the new arms' position after the existing ones
- Fact (controller): capturePrompt has exactly one call site, LLMHelper.ts:2727 on the verbal path (verbalModel/verbalSystem), so verbal-prompts.log never holds a coding-route prompt; on s50l all 39 captured system prompts share one tail. A mixed set (rule on some captured prompts, not others) is impossible by routing; it could only come from a corrupted or hand-edited capture file
- Ruling: Task 7 fix round 1 = hasCueRule fails closed and agrees with what the arm replays: the replayable ids (capturedOnly(captured)) must be non-empty and EVERY one must carry CUE_RULE_MARK; the skip line names the count lacking the rule so a mixed file is visible; one skip line per arm stays (it matches the existing paired-arm WARN convention; the spec's 'one log line' contrasts a clean skip with a failed arm, not per-arm lines); tests: all-with-rule → true, none → false, mixed → false, empty → false, a non-spoken (screenshot-kind) entry with the rule does not count; the two brief tests are adapted to roster ids with a user field — because rule 11 prefers a boundary check that refuses loudly over silent reliance on by-construction uniformity, at the cost of one line and four test cases; if wrong (a legitimate mixed hour ever exists) the control arms are skipped with a line naming why, never refused mid-flight
- Task 7: fix round 1 waits for the running Task 6 fix round (one implementer at a time)
- Task 6: fix round 1 DONE, commit 3fd5ba4 (feaf897..3fd5ba4, one test file; calibration by mutation 5→4 recorded in the report; items: [] as any[] keeps tsc at 6); scoped re-review dispatched (sonnet)
- Task 7: fix round 1 dispatched (resume implementer, sonnet), on top of 3fd5ba4
- Task 6: re-review fix round 1 — finding ADDRESSED (the drift test derives all three fixtures from CUE_MAX_LINES/CUE_MAX_WORDS and is sensitive to drift in either literal in both directions; metrics.mjs untouched; restore verified by MD5); no new breakage; nit: items: [] as any[] could be as unknown[] (file convention is as any)
- Task 6: complete (commits 51424e4..f299fae + fix 3fd5ba4, review clean after one fix round)
- Task 7: fix round 1 DONE, commit 49183fc (3fd5ba4..49183fc, two files; the MIXED case failed first, then green); scoped re-review dispatched (sonnet)
- Branch gates at 49183fc (controller): full vitest run 88 files / 779 passed / 5 skipped, electron tsc 6 (baseline), renderer tsc 0 (baseline); whole-branch review package rewritten: review-a4a26af..49183fc.diff (9 commits, 135 KB)
- Task 7: re-review fix round 1 — finding ADDRESSED (capturedOnly scoping, .every(), non-empty guard, numeric skip line computed once, dry short-circuit intact; five cases folded into the existing it block with real roster ids W01/W02/C01; MIXED failed first under .some()); no new breakage
- Task 7: minor (deferred): hasCueRule no longer tolerates null/undefined (capturedOnly dereferences captured[id]); unreachable today because wanted() runs only after replayable() proved capturedJson non-null; matches the controller's prescribed code
- Task 7: complete (commits f299fae..feaf897 + fix 49183fc, review clean after one fix round)
- Final whole-branch review dispatched (sonnet per the seat ruling), base a4a26af, head 49183fc, package review-a4a26af..49183fc.diff, pointed at the ledger's deferred minors and the live-smoke evidence
- Final whole-branch review (sonnet) at 49183fc: spec coverage table complete, every requirement mapped to file:line; 0 Critical; 1 Important — NativelyInterface.tsx's two negotiation-coaching bubble-reuse spreads (token handler ~843, finalize ~893) keep a dangling streaming bubble's cues, so a superseded cued answer's cue block can render above a coaching card; 2 Minor — answers.mjs --cues/--no-cues guard clauses have no automated test and no ledgered run; stripCueBlock never caps the number of N| lines collected (deliberate: bench finding, not runtime repair); readiness for Tasks 8–9 = With fixes (the one Important)
- Ruling: the one fix wave = cues: undefined in both coaching-reuse spreads, mirroring the neighbouring R23 discipline; NO component-level test (nothing renders NativelyInterface today; a harness for a two-line fix is disproportionate) — verified by renderer tsc 0, the renderer tests, and the quoted diff; the append branch of applyAnswerToken cannot clear stale cues on a dangling bubble because a later token is indistinguishable from a new generation's first token without a generation id — recorded as a residual risk of the pre-existing abort-without-final path, not fixed
- Ruling: the final review's Minor on the flag guards is closed by the controller running the four refusal paths now (scratchpad flag-guards.mjs), not by a new test — the guards are plain argv checks that exit before any request
- Final fix wave dispatched (fresh implementer, sonnet), on top of 49183fc
- Flag guards exercised (controller, scratchpad flag-guards.mjs, from the worktree with --env-file): --cues without --captured → exit 2 (--cues needs --captured); --cues with --no-cues → exit 2 (exclusive); --no-cues on s50l's pre-cue capture --only S1Q02 → exit 2 naming the id (carries no cue rule, the plain captured arm already is the control); --cues without --tag → exit 2 (needs --tag); nothing written, no request sent — closes the final review's Minor 2
- Final fix wave DONE, commit 1ddb738 (49183fc..1ddb738, NativelyInterface.tsx only; renderer tsc 0, renderer tests 25/25); scoped re-review dispatched (sonnet)
- Branch gates at 1ddb738 (controller): full vitest run 88 files / 779 passed / 5 skipped, renderer tsc 0, electron tsc 6 (both baselines)
- Final fix wave re-review: ADDRESSED (both coaching-reuse spreads clear cues after the spread; render guard treats undefined as no block; the non-coaching finalize keeps cues; the JSON.parse gate cannot fire on a partial chunk — the coaching JSON is one terminal yield passed through every filter untouched); no new breakage
- Ruling: out-of-scope observation parked — the sibling manual-chat handlers onGeminiStreamToken/onGeminiStreamDone (NativelyInterface.tsx ~1401, ~1460) reuse the trailing bubble without clearing cues; reachability needs a dangling cued verbal bubble to be the trailing message when a MANUAL chat streams a coaching answer — same bug family, unconfirmed, outside the single fix wave; the Task 9 smoke and the user's own review decide; cost if wrong: a stale cue block above a manual-chat coaching card
- Ruling: NativelyInterface.tsx.orig (2239 lines) is pre-existing tracked debris (git ls-files, noted by the Task 4 implementer), unrelated to cue mode — mention, do not delete (surgical-change rule)
- EXECUTION COMPLETE 2026-09-21 ~23:55 local: branch feat/whole-turn-answers at 1ddb738 (a4a26af..1ddb738, 10 commits: 7 tasks + 2 task fix rounds + 1 final fix wave); final review clean after one fix wave; gates at the head: full vitest 88 files / 779 passed / 5 skipped, electron tsc 6, renderer tsc 0; NOT merged to MAIN — Tasks 8–9 gate it (bench on s50m twins on a flight-free day, scheduled-task smoke, s50m graded, holdout baseline flown); workspace backed up to the scratchpad and deleted per the skill
