# Task B report: frozen Qwen4 server
Status: DONE with concerns. Commit 26acd571 on fix/llama-freeze (base 78267dc8). Not merged, not pushed. No app or llama-server started.

## Built
- llamaServer.ts: checkLlamaFrozen(reason); exit handler's tail shared as afterCrash/forgetPids.
- llamaLocal.ts: check on the missed first word; LLAMA_SILENCE_MS 4000 around reader.read() only, after the first piece.
- qwenFallback.ts: comment only. LLMHelper.ts untouched.
- New test file llamaServer.freeze.test.ts (meeting-scope integration).
- Two old llamaLocal tests changed: they used 6 s / endless silences after the first piece, which now end the answer.

## Checks
- Red first: 25 failing before the code.
- Affected files after the final edit: all pass.
- Full suite once: 3115 passed, 0 tests failed, 81 skipped; 1 suite failed to load (electron/test/golden/interview60.prompts.test.ts: dist-electron not built here). The brief's baseline (3207 pass / 10 fail) does not apply to this unbuilt worktree; names not compared against it.
- Run before the last header-comment edit: tsc root 0 errors; electron tsconfig 6 errors (the known count).

## Mutants
| Guard broken | Caught by |
|---|---|
| one check at a time | concurrent calls: one check, one kill, one handler |
| checking reset | a finished check does not block the next one |
| current() always true | stop / quit during try 2 (3 tests) |
| re-check before a try | the server exits during the gap |
| re-check before kill | stop / quit during try 2 |
| re-check after kill | a stop while the kill is in flight |
| request timeout | hung request cut at 1,500 ms |
| timer cleared | an answered request leaves no timer behind |
| any answer = alive | any HTTP answer (200/503) |
| frozen mark, pids forgotten on exit | the kill's own exit event |
| kill awaited | stop while the kill is in flight |
| why set | both tries fail |
| one-shot handler | second freeze after the restart |
| never throws | 4 tests |
| deadline check / silence check | the matching llamaLocal test |
| armed only after first piece | 6 s gap before the first piece |
| timer cleared per read | gaps of 3,999 ms |
| check on caller abort | abort by caller starts none |

Survivors, both equivalent: the early `state !== 'ready'` return (current() also stops before any fetch); the abort signal on the gap sleep (only saves 500 ms).

## Concerns
1. The brief is wrong on one point: a llama winner does NOT pass through deliverWithMidAnswerReask. LLMHelper sends it to deliverQwen, which keeps the partial answer and ends. So a mid-answer freeze now ends after 4 s (was up to 60 s) with no re-ask. Adding one needs an LLMHelper change.
2. Known limit (in a code comment): /health answers while generation is stuck = not killed. The 4 s silence still ends that answer.
3. Not exercised against a real server (live drill running): that a suspended llama-server is detected and killed by taskkill, and that real fetch rejects reader.read() on abort under Electron.
4. The first answer that hits a freeze is still lost or partial; the server is back after about 3.5 s of checks, an 8 s delay and the load.
5. Commit carries a Sonnet co-author line (who wrote it) as well as the Opus line the brief asked for.

## Review round 1 (B-review.md), commit 5aaee81e
- M1 fixed: the silence limit is two timers (limit - 250 ms, then 250 ms). New llamaLocal.real.test.ts (real timers, real fetch, HTTP server in a worker thread; new llamaChatStream arg silenceMs, used by tests only). The blocked-loop test failed before the fix ("silent for 500ms"), passes after, 3 repeat runs green; the stalled stream is still cut.
- L4 fixed: restartLlama registers a log-only handler after a successful restart. Line: `[LLMHelper] local backup: NONE (llama <why>; the one restart is used)`. Red first, both for a second freeze and a later crash.
- L5 added: real leg -> real check in llamaServer.freeze.test.ts (fake fetch/spawn). Written after the code; fails when the leg's check call is removed.
- Tests: affected files 267 passed, 1 skipped. No full suite (flight). electron tsc once: 6 errors (known count), none in llama/qwen files.

### Accepted limits (not built)
- L1: a mid-answer death keeps the partial answer with the "[No answer ...]" marker appended (read aloud, stored); the turn ends completed, so no re-ask. Now appears at 4 s.
- L2: the state stays ready for up to 3.5 s during the check, so another answer can start a leg on the frozen server and lose its one backup try.
- L3: a freeze is only seen if a leg lives 8,333 ms (or has started answering), so it can stay hidden while Gemini is healthy.
- Also from the review: the 8 s restart delay is below one measured 9.5 s VRAM release, so the one restart can be refused (not from this change).
