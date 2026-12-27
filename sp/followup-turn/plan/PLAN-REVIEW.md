VERDICT: APPROVE WITH FIXES

# Plan review: 2026-10-04-turn-followup-build.md (Opus, 2026-10-04)

Reviewed against the spec (rev 4, §3.1–§3.6, §5, §6, §11), PREREGISTER §1/§9, the reference
`earlierQuestion.ref.mjs` + `earlierQuestion.ref.test.mjs`, and MAIN's real code at 89c8f53 (its working-tree copies
of WhatToAnswerLLM.ts, SessionTracker.ts, IntelligenceEngine.ts, IntelligenceManager.ts, main.ts, turnDispatch.ts(+test),
questionReconcile.ts, followUpParent.ts, interviewerTurn.ts and build-electron.js are byte-equal to HEAD, LF). Read-only;
this file is the only write.

Counts: 1 Critical, 7 Important, 12 Minor.

## What was checked and holds (evidence, not opinion)

- **Port = reference, by construction.** A script compared the plan's code blocks with the references: all 10 gate
  constants (INTERJECTION … CONSTRAINT_MAX_WORDS), the `gate` body (16 lines), `firstSegment`, `wordsOf`, `LABEL` (125),
  `clip`, `formatBlock`, `norm`, `recordAsked` and the 12-line `buildEarlierQuestion` body are identical (comments aside).
  `sameAnchor` in `questionReconcile.ts:30-34` equals the design-2 reference's copy.
- **The plan's extra expectations hold on the reference** (run): turnId 0 → block; line-break parent → `parent-in-prompt`
  / one-line block; the no-dedup C1 chain; the 27-word constraint case; the interjection cases.
- **Fixtures**: 3 × 42 entries, 7 gated each (S1Q04F constraint, S1Q06F/S2Q05F/S2Q08F/D1–D3 pronoun) = 21, 0 mismatches
  with the reference, 0 questions with `\n`, 0 empty prompt lines; the reference test exports 29 `CASES` (6 with
  `ledgerWrite`) — the plan's "126 / 21 / 29" numbers are right.
- **Insertion points exist as cited**: WhatToAnswerLLM.ts:201 (`onCues`), :220-227 (PREVIOUS RESPONSES → join);
  IntelligenceEngine.ts:16, :249-259, :356, :424 (exact call text); IntelligenceManager.ts:342-349; main.ts:206-229,
  :259, :1005/:1017/:1020, :2194, :3446-3452; SessionTracker.ts:6, :48, :356-358, :479-492. No `await` between :299 and
  :424 on the `intentOverride` path, so block-then-write is atomic as the spec requires. `tick()` leaves the turn open on
  `dispatch`/`supersede`, so `this.turn.snapshot().id` at `actOnTurn` is that turn's id; `dispatchDetection` passes the
  same object to `answerDetection` (main.ts:2165), so `turnId` survives the deduper path; the R21 path (:1017) is a push.
- **Byte rule (c3)**: `fullMessage` (WhatToAnswerLLM.ts:237-239) with the block pushed last into `contextParts` equals
  `insertBlock(off, block)` for empty and non-empty `extraContext`; the coding branch is gated before the join; the
  verbal fallback (:413-414) reuses the same `fullMessage`.
- No circular import (questionReconcile → questionShape only). The smoke's four clips exist; their `.txt` and roster
  texts gate as the checker expects (S1Q04/S1Q06 `none`, S1Q04F `constraint`, S1Q06F `pronoun`; blocks 535/222… chars).

## Critical

**C1 — Every working path points at the Temp scratchpad, not the durable folder L (plan lines 18-20 and every
`<SP>`/`<F>` use: 26, 86, 92, 101, 118, 704, 1335, 1362, 1391, 1418-1461, 1478-1625).** The agenda (L\AGENDA.md:672,
:675) records that Storage Sense deletes Temp, that `natively-lab\sp` became the master at 15:28, and that 419 scripts
were re-pointed; this plan was written at 15:36 against the old copy. Executed as written, STATES.md, build\LANDED.txt,
parity-dist.mjs, smoke\* and RESULT-smoke-eq.md land in a folder the user declared non-durable and diverge from L; a
Temp purge mid-run silently SKIPS the parity test (`describe.skipIf(FILES.length === 0)`). The two copies already
differ: `commit-main-paths.ps1` (SP sha1 e73d305 vs L 82091f6 — L's `$sp` re-pointed).
Fix: (a) line 18 → `SP = C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp` (keep `TMP` anywhere, it is throwaway);
(b) **before Task 9**, re-save `L\commit-main-paths.ps1` as UTF-8 **with BOM** (or resolve `$sp` by wildcard like
`register-smoke-hedge.ps1` does): it is BOM-less with a literal `Masaüstü` on line 13 (2 non-ASCII chars, verified), and
PowerShell 5.1 reads BOM-less scripts as ANSI, so `$sp` becomes `MasaÃ¼stÃ¼…` and the private index path does not exist
(memory note "PowerShell BOM + non-ASCII"). It has never run since the re-point (89c8f53 at 15:18:55, file written
15:19). (c) The smoke launcher then lives under a non-ASCII path (`%~dp0` = …Masaüstü…): run the plan's guard chain
(line 1607) from THAT location, not a copy elsewhere.

## Important

**I1 — Task 9 Step 1's `electron/` precondition always fails, and the base is stale (lines 16, 78, 1371).** MAIN is at
89c8f53, which added 153 files under `electron/test/golden/passes/` after 800d6a5, so
`git diff --stat 800d6a5 HEAD -- electron` is non-empty today and forces a pointless rebase + Task 8 re-run (and again
after any later pass record). Fix: create the worktree from the current HEAD (record it as BASE), and replace line 1371
with the scoped check `git -C "<MAIN>" diff --stat <BASE> HEAD -- <the 15 electron paths of line 1361>` (must be empty).
Also widen line 1370's status check to all 16 landed paths — it omits `electron/services/turnDispatch.test.ts`, which
Step 2 overwrites.

**I2 — Task 9 Step 3 cannot run as written (line 1391).** A nested `powershell -File … -Paths a,b,c` binds ONE string
(verified here: `count=1 [electron/a.ts,electron/b.ts,docs/c.md]`; recorded before in boundary-repair\sdd\progress.md:
"a nested `powershell -File` flattens -Paths into one string"), so the helper stops at `PRE FAIL: missing …`. Fix:
invoke in-process from a PowerShell session not isolated to a worktree:
`& "<SP>\commit-main-paths.ps1" -Expected <EXPECTED> -Paths @('electron/llm/earlierQuestionGate.ts', …16 paths…) -MessageFile "<F>\build\commit-msg.txt" -RefMessage 'feat(earlier-question): behind the flag' -IndexName eq-land`
(needs C1(b) first).

**I3 — Task 7 breaks the electron type-check gate (lines 1244, 1252-1283).** `electron/tsconfig.json` includes
`**/*.ts`, tests included. Making `turnId` a required third parameter turns the two existing 2-argument calls in
`electron/services/turnDispatch.test.ts` (lines 56 and 76) into TS2554 errors: the electron list grows by 2 and Step 4's
"equal to the baseline" fails (vitest stays green — it does not type-check). Fix: Step 3 also changes those two calls
to `turnDispatchInput(base, decision, null)`; keep the parameter required (an optional one would let a future main.ts
call silently drop the id).

**I4 — "Flag off = today's bytes" is never compared with today (lines 926-931, 946, 1048-1056).** Task 5's control
compares new code with `''` against new code with `undefined`; Task 6 checks only `args[0]` and `args[8]`. A change
that alters the assembly for every call (e.g. a reordered `contextParts`, a changed join) passes every listed test,
since `insertBlock(off, block)` still holds and the neighbours pin fragments only. Fix: add to Task 5 Step 1 a
characterization test pinning the literal `off` message for three shapes — `{}`; `{VERBAL, TEMPORAL}`;
`{VERBAL, liveTexts}` — written out in the test (e.g. `` `<intent_and_shape>\nDETECTED INTENT: general\nANSWER SHAPE: spoken\n</intent_and_shape>\n\nPREVIOUS RESPONSES (Avoid Repetition):\n1. "I would rank per department."\n\nINTERVIEWER JUST SAID:\n${TRANSCRIPT}\n\nYOUR RESPONSE AS THE CANDIDATE (spoken aloud, first person, no clarifying questions back):` ``),
run GREEN against the unmodified file in Step 2 and again after Step 3. In Task 6's flag-unset test assert
`calls[1].slice(0, 8)` equals the same call made with the flag unset on the pre-change shape (`[transcript, temporal,
intent, undefined, undefined, undefined, undefined, <fn>]`) and `calls[1][8] === ''`.

**I5 — Parity "by test" stops at `buildEarlierQuestion` (Task 3 lines 660-690; Task 9 lines 1439-1450).** Both tests
feed the fixture's precomputed `promptLines`/`ledger` straight into the pure function; the app's own seam —
`interviewerLinesBefore(preparedTranscript)` (new code) versus the replay's `interviewerLines(user)`
(gate-report-turn.mjs:128-132, which also drops empty texts via `.filter(Boolean)` where the plan's version keeps them)
— is never compared on real captures, and the live smoke reads only gate/cue/chars. Fix: (a) in Task 3, for each hour
load `<MAIN>\electron\test\golden\interview60.runs\<run>\interview60.prompts.json` (s50m 2026-09-22T08-22-50,
s50l 2026-09-21T08-22-34, s50k 2026-09-20T11-22-43), cut the transcript block between `INTERVIEWER JUST SAID:\n` and the
first of `\n\nTHE LIVE LISTENER` / `\n\nYOUR RESPONSE`, and assert per roster key
`interviewerLinesBefore(block)` deep-equals `fx[key].promptLines` and the block's last `[INTERVIEWER]` text equals
`fx[key].question` (keys only on failure; D-cases skipped, their prompts are rebuilt); make `interviewerLinesBefore`
drop empty texts to match the replay exactly. (b) In Task 10 Step 5, privately confirm each gated call's captured
`user` in `<MAIN>\verbal-prompts.log` equals `insertBlock(userWithBlockRemoved, ref.buildEarlierQuestion(…).block)`,
with the ledger rebuilt from the segment's dispatch lines; print `OK`/sha12 only.

**I6 — The spec's quick-follow-up smoke is neither planned nor deferred (lines 1481, 1625, 1631).** Spec §6, §8 and
§11.5 and PREREGISTER §9 put a SMOKE with invented quick follow-ups ("Why?", "Why that one?" 20–40 s after a parent,
`pinned question` line required per scripted follow-up, missing = not exercised) between the dist proof and the
flight; it is the only live exercise of the C1/I2 regime. Task 10 is a plumbing smoke at 150 s gaps. The self-review's
"Not in scope" list omits it. Fix: add one line to Task 10 and the self-review: "Not this plan: the spec §6
quick-follow-up smoke — its own registration next (needs TTS clips for invented sentences; Live-sourced < 4-word turns
are dropped by `isFragment`, main.ts:2089), before the flight." Or add it as Task 11.

**I7 — `npx tsc` in a worktree with no installed node_modules (lines 34-35, 92).** `npm exec` resolves bins only in the
nearest project (WT has a package.json); with stdin not a TTY it assumes `--yes` and may install the unrelated `tsc`
package, whose stub prints no `error TS` lines — a 0-line baseline that every later "equal to baseline" gate passes
silently. (Not run here; the Step 3 "6 expected" read would catch it only if it is actually checked.) Fix: use MAIN's
compiler explicitly: `node "<MAIN>\node_modules\typescript\bin\tsc" --noEmit -p "<WT>\electron\tsconfig.json"` (and the
same for the root config), and make Step 3 FAIL unless the baseline holds exactly the 6 known errors
(GeminiLiveRouter.ts:125, ipcHandlers.ts:3430/:3433, KnowledgeOrchestrator.ts:349/:351, and the sixth recorded).

## Minor

- **m1 (line 1201-1202)** The diag line is logged before the write: a write that throws yields two lines
  (`gate=block` then `gate=error`) for one call, and the smoke checker pairs the FIRST. Build → write → log once
  (`gate=error` replaces the built reason when the write throws), matching the "one diag line per call" constraint.
- **m2 (line 1195-1200)** With the flag off the code still evaluates `interviewerLinesBefore` and `getAskedQuestions`;
  any throw there logs `gate=error` with the flag off. Return early when `!enabled` so flag-off is literally today's
  path (spec §3.1 table).
- **m3** On a coding/screenshot call the diag line reads `gate=block chars=N` although WhatToAnswerLLM drops the block.
  Say so in STATES.md and the smoke/flight notes (or add `framing=coding`), so an audit never reads `chars` as inserted.
- **m4 (line 1347-1350)** The Step 1 full suite rewrites the tracked `electron/test/golden/interview60.report.md` (this
  very worktree shows it modified), so "empty status" fails; add `git -C "<WT>" checkout -- electron/test/golden/interview60.report.md natively_debug.log.1`
  when listed. Delete only `<WT>\node_modules\.vite`, after checking `node_modules` is not a reparse point (a junction
  into MAIN's node_modules would be emptied by `Remove-Item -Recurse`).
- **m5 (line 1529)** Max block = 125 + 3 + 450 = 578, not 577.
- **m6 (lines 1396-1401, 1590, 1609)** `app:start` rebuilds from MAIN's tree: have the launcher log the dirty count
  (`git status --porcelain -- electron | find /c /v ""`) like launch-smoke-hedge.cmd's M5, and before the Task 9 Step 4
  rebuild check that no Natively app or scheduled flight is running from MAIN (a rebuild under a running app, or a
  copy in Step 2 picked up by a peer's app:start, mixes builds).
- **m7 (line 1436)** Assert the reference test's 47/47 in code (`if (process.exitCode) …` right after the import)
  instead of by eye.
- **m8** Name a mutant for Task 4 (drop the two `reset()` lines → the reset test fails) and Task 7 (drop the
  `...(turnId != null ? { turnId } : {})` spread → "carries the turn id" fails); state that the three main.ts lines are
  proven only by the smoke's `turn=<id>` (an omitted forward reads `gate=no-turn`). Line 946: the "transcript passed in
  is not changed" test also passes before the change.
- **m9 (line 826)** `this.recentInterviewerBuffer = [];` occurs twice (SessionTracker.ts:162 in clearCodingQuestion,
  :491 in reset); anchor the edit on reset()'s block.
- **m10** No test shows the hedge's two legs receive the same `contents` (Task 5 stubs LLMHelper; LLMHelper.verbalHedge
  .test.ts does not assert it). Cite one or add one; until then "same bytes to every leg" is structural.
- **m11** Task 6's `beforeEach` should also delete `NATIVELY_FOLLOWUP_PARENT` (a shell value would rewrite the
  transcript under every assertion).
- **m12** Line 11: the spec was committed in 0536581, not 800d6a5; line 16: HEAD is 89c8f53. After landing, say whether
  the `eq-build` worktree and `build/earlier-question` branch are removed or kept.

## Per question asked

1. Spec → task: covered except the quick-follow-up smoke (I6). Spec rows §3.6 all present as Task 2 pure rows or Task
   5/6 build rows; "junk flag refuses to start" is unit-only live (stated by the plan).
2. Byte identity: by construction YES (verified textually); by test only for the pure function — see I5.
3. Flag off: structurally yes, not proven against today — I4 (and m2).
4. Fail-safe: one try around build+log+write, block `''` on any throw, answer/history untouched (tested). m1 for the
   double line.
5. Auto path only: correct — `turnId` captured in `actOnTurn` for dispatch, supersede and the R21 re-entry; chip, IPC,
   answer-now paths pass none; supersede → `''` and remove-and-push. Chip bytes untouched.
6. Tests real: Tasks 1, 2, 3, 5, 6 name their mutants; Tasks 4, 7 do not (m8); I4/I5 are the two places where a real
   regression would pass.
7. Sizing/interfaces: right-sized; names and signatures line up across tasks; I3 is the one interface change that
   breaks an existing caller.
8. Controller steps: Setup 1 needs a non-isolated shell (stated); Task 9 Step 1 (I1) and Step 3 (I2, C1(b)) do not run
   as written; tsc via npx (I7); the build/marker/dist-parity/c2/smoke steps are otherwise executable. Note c2 loads
   only followUpParent/transcriptCleaner/lastInterviewerTurn, none of which this plan touches — it is a regression
   check, as PREREGISTER §9 already says; c3 at source level is the real byte gate.
9. MAIN's tree: implementation is confined to the worktree; MAIN is touched only in Task 9 (copy + helper commit +
   rebuild) and Task 10 (two app starts rotate the tracked-but-ignored `natively_debug.log.1`, write `verbal-prompts.log`
   and `interview60.runs\smoke-eq*`, all ignored; app:stop kills a running app). Risks: I1's status list, m6.

Not shown: tsc was not run on the planned test files (the `ReturnType<typeof vi.spyOn>` pattern has precedent in
IntelligenceEngine.followUpParent.test.ts:68); the vitest file-URL import of the reference from a non-ASCII path (the
plan has a fallback); MAIN's full `git status` (this session may not run git against MAIN — only the 11 named files were
compared with HEAD and are clean); whether `npx` in the worktree actually fetches the stub (I7 is from npm's documented
behaviour).
