# Round 2 report: A (Tasks 2-7), Task 10 gates, Task 11 live probe

Worktree: C:\Users\sotka\OneDrive\Masaüstü\natively-cluely-ai-assistant\.claude\worktrees\agent-ac3017286402a35a0, branch fix/b1-1119.
Commits (063c7712..HEAD): b234fd55 B, 931e2080 F, d4267b11 G1, 80ca6d75 (G1 whitespace nit), b91c9bc9 T2, 8921da43 T3, 608d0f89 T4, c3718657 T5, 54ea05fd T6, 53134341 T7.
Amendments applied: C1 (re-ask only with an answerSignal; A9; typedPrompt test in the gate list), I1 (floor: 2), I2 (budget from the last chunk, skip when under 1000 ms), I3 (restartNext = fullAnswer !== ''; arbiter strips restart when nothing is visible; Live-shown test replaces test 1), M2, M3, M4 (IntelligenceManager untouched), M5. SPEC edits skipped.

## Task 2 (b91c9bc9): LLMHelper re-ask
- Red: 8 failed | 3 passed of 11. Quoted: A1 "Incomplete JSON segment at the end" (error propagates), A2/A10 "expected [] to have a length of 1 but got +0", A3 "expected true to be false", A4 "expected Error ... to be undefined", A6 "expected 'Incomplete JSON...' to be 'socket hang up'". A5, A8, A9 pass before (pins).
- Green: verbalHedge + stallFallback + abortOnClose = 55 passed.
- Calibration: `if (true) throw err` -> 8 fail (A1, A1b, A2, A3, A4, A6, A7, A10); deadline `- 1_999` -> only A3 fails; dropping the `!answerSignal` gate -> only A9 fails. All restored.
- Files: electron/LLMHelper.ts, electron/llm/streamTaps.ts (ANSWER_RESTART), electron/LLMHelper.verbalHedge.test.ts (MidStep with afterMs, A1-A10).

## Task 3 (8921da43): sentinel is not a token; word guard restarts
- Red: streamTaps "expected [ '__answer_restart__Hi' ] to deeply equal [ 'Hi' ]"; cutAtWordBudget "expected 'One two three. Four fi__answer_restar...' to be 'Alpha beta.'". Green: 181 passed.
- Files: streamTaps.ts(+test), verbalStreamFilter.ts(+test).

## Task 4 (608d0f89): fresh filter chain
- Red: W1 "expected [] to have a length of 1 but got +0" (sentinel swallowed by the old chain); W2 passes before. Green: 48 passed across the 7 neighbour suites.
- Calibration: onRestart no-op -> "expected [ [ 'Image is a template' ] ] to have a length of 2 but got 1". Restored.
- Files: WhatToAnswerLLM.ts, WhatToAnswerLLM.midAnswerRestart.test.ts (W1, W2 pass a signal).

## Task 5 (c3718657): engine
- Red: E1 "expected [ 'Half an ', ...(2) ] to deeply equal [ 'Half an ', 'Whole answer.' ]"; E2 (added for I3) "expected [ Array(2) ] to have a length of 1 but got 2". Green: 37 passed (restart, turnEvents, cues, answerCap).
- Files: IntelligenceEngine.ts, IntelligenceEngine.restart.test.ts.

## Task 6 (54ea05fd): arbiter, wiring, main
- Red: wiring "expected { token... } to deeply equal ...(5)"; Live-shown "expected 'Half Whole.' to be 'Whole.'"; pending "expected [ 'src:gemini@1', ...(4) ] to deeply equal [ ...(2) ]". The pipeline-shown test passes before (pin, as the review said). Green: electron/services 55 files passed.
- Files: routerArbiter.ts, routerWiring.ts, main.ts, routerArbiter.test.ts, routerWiring.test.ts.

## Task 7 (53134341): renderer
- Red: M1 and M2 "expected {...} to match object {...}" (text appended). Green: answerMessages 57 passed.
- Files: src/lib/answerMessages.ts(+test), NativelyInterface.tsx, electron/preload.ts, src/types/electron.d.ts.

## Task 10 gates
- Root tsc: 0 errors. electron tsc: the same 6 as the Task 0 baseline (GeminiLiveRouter 127; ipcHandlers 3491 x2, 3494; KnowledgeOrchestrator 349, 351), none new.
- vitest (services, llm, verbalHedge, stallFallback, abortOnClose, engine restart/turnEvents/cues/answerCap, ipcHandlers.typedPrompt, metrics, answerMessages; NATIVELY_RUNS_DIR set): Test Files 114 passed | 1 skipped; Tests 1647 passed | 3 skipped; 0 failed. G1 passes.
- Build in the worktree (cwd checked), `npm run build:electron` done 12:58:44; last commit 12:57:30. Markers (count, mtime 12:58:44 for all): `verbal re-ask:` 3; `failed before its first token` 2 (pre-fix MAIN build: `verbal re-ask:` 0); `__answer_restart__` streamTaps 1; `answer restart` WhatToAnswerLLM 1; `answer restarted turn=` IntelligenceEngine 1; `onRestart` routerArbiter 2. (The build prints esbuild import.meta warnings from a test file: pre-existing, "Done".)

## Task 11 live probe (key read in-process, never printed; 8 real Gemini calls used)
Script: natively-lab\sp\fix-1119\probe-reask.cjs (signal passed per C1; I added a `reaskLines` field with the re-ask log lines, no answer text). Pre-fix ROOT = MAIN's dist-electron (it has no `verbal re-ask:`; its exact commit not verified).
- PRE-FIX behavioral: `postFix:false, asked:[3.5], cutAt:213, restarts:0, wordsBefore:38, streamFailed:true, noAnswerText:true, valid:true, pass:false`, exit 1. Calibration as expected.
- POST-FIX behavioral: `postFix:true, asked:[3.5,3.1], cutAt:235, restarts:1, wordsBefore:22, wordsAfter:57, afterEndsSentence:true, cueCalls:[3,3], reaskLine:true, streamFailed:false, noAnswerText:false, ms:12178`, exit 0, PASS.
- POST-FIX technical, 2 runs: both FAIL. Run 1 `asked:[3.5,3.1], restarts:0, streamFailed:true, noAnswerText:true, ms:11845` (reaskLines not yet logged). Run 2 `asked:[3.5,3.1,3.1], restarts:0, ms:31775`, `reaskLines: ["verbal re-ask: gemini-3.1-flash-lite no first token in 7998ms after gemini-3.5-flash-lite died mid-answer (...); ending the answer as before"]`. So on the technical route the re-ask (3.1-lite, LOW) gave no first token in the 8 s budget twice in a row; the code then ended the answer as today (partial, then the failure text). No more calls were spent, so the cause (provider slowness at that moment vs the technical prompt on 3.1-lite) is undiagnosed.
- Not crossed: IPC, arbiter and renderer on a real run (unit tests only); the re-ask's skip branch and failure branches live; the stall race.

## Concerns
1. The Task 11 technical route did not pass (2 of 2): the re-ask hit its 8000 ms deadline. Behavior was the graceful fallback, but A's benefit on technical questions is unproven live. Needs a decision (re-run later, or treat as a residual risk; the plan's pass bar says both routes).
2. Pre-fix calibration used MAIN's existing dist-electron, not a verified 063c7712 build.
3. The Live-shown arbiter test only pins the shadow capture text; history for a Live-shown turn is not asserted.
