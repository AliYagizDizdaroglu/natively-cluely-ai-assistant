# G1 report: router length guard

Status: DONE_WITH_CONCERNS. Commit 4b488ff6 on feat/router-length-guard (worktree wt-guard).

## Change (6 files, +51/-19)
- routerArbiter.ts: `ROUTER_LONG_QUESTION_WORDS = 20` (comment: longest RE item 15 words; RH05 23, RH09 77; dossier q4-1212 A). `turnDispatched(..., question?)` stores `t.question`. In `tryDecide`, after the router-down row and after the existing hard-first-word check, a question of >= 20 words calls `decide(t, 3, 'pipeline', 'long-question')`: the same row-3 hard path, so the line reads `route=hard reason=long-question shown=pipeline`. No other log field changed.
- Plumbing so the question reaches the arbiter: turnFeed.ts `routerAnswered(turnId, question)` passes `d.question`; routerWiring.ts `answered(turnId, question?)`; main.ts passes it through.
- Tests: routerArbiter.test.ts (+4 cases in a new G1 describe), routerWiring.test.ts (3 expectations now carry the question).

## Ordering decisions
- Hard first word wins: if Live's first word is "hard" (garbled or clean) and already complete by the deadline, the reason is the one it had before (test: 77-word question + `hard".hard".hard` -> reason=garbled-hard).
- A long question decides at dispatch, without waiting for Live. If "hard" arrives from Live only after dispatch, the line reads long-question, not the hard reason.
- Router-down (row 1) is unchanged and still takes precedence.

## Word-count method
`tokensOf` (the router's own whitespace split on the trimmed text), applied to the dispatched question string (`d.question` in turnFeed answerStart).

## Tests and failure output before the fix
- 20-word question, Live answers with a non-hard first word: FAIL before. Expected `['tok:Pipe |pipeline@1','fin:Pipe|pipeline@1']`, received `['src:gemini-3.8-live@1','tok:Sure, here is a short spoken answer for you today.|live@1','fin:...|live@1']` (Live shown). Passes after.
- 19-word and 15-word: Live shown, route=easy-answer reason=-. Pass before and after (guards against over-firing).
- 77-word question with Live already "hard": pipeline, reason=garbled-hard. Passes before and after (no double route).
- Replay (`routerArbiter.replay.test.ts`, router40-replay.json): unchanged, passes. The replay dispatches without a question, so it cannot flip. No fixture was edited.

## Gates (before -> after)
- Full vitest: before 1 failed | 2798 passed | 81 skipped (the new 20-word test, expected red) + interview60.prompts.test.ts file failure; after 2799 passed | 81 skipped, 0 failed tests, 206 files passed, 1 file failed (interview60.prompts.test.ts, no dist-electron: environmental, in both runs).
- `tsc --noEmit -p electron/tsconfig.json`: before 7 (the same 6 plus 1 from my test calling turnDispatched with a 5th argument, before the signature existed); after 6, identical list (GeminiLiveRouter 127, ipcHandlers 3497x2 + 3500, KnowledgeOrchestrator 349 + 351).
- Root `tsc --noEmit`: 0 before, 0 after.

## Not covered
- No live or app run (forbidden); the real `d.question` path through turnFeed -> routerWiring -> arbiter is covered by unit tests only at each seam (wiring test checks the question reaches turnDispatched; turnFeed.test.ts passes). main.ts's one-line lambda is covered by the type check only.
- `question` is optional in the arbiter and wiring, so a caller that omits it silently skips the guard (kept so existing callers and the replay are unchanged). turnFeed's dep type makes it required on the real path.
- turnFeed's `answerStart` inPlace (supersede) branch does not call routerAnswered, so it is unaffected.
- Whether 20 words is the right cut is the dossier's measurement, not re-measured here.
