# T1 report: Qwen4 backup memory-safe

Status: DONE_WITH_CONCERNS. Commit b2469ed0 on feat/local-llama-answer-guard (one commit; only llamaServer.ts and llamaServer.test.ts staged).

## What changed (electron/llm/llamaServer.ts)
- LLAMA_LOAD_MODE_NONE = true, comment rewritten with the q4-1210 provenance (510 MB vs 9,870 MB min Available; 16.4 GB commit; GPU peak 14,311/16,384 MiB).
- New constants: LLAMA_COMMIT_MB 16_400, LLAMA_COMMIT_CEILING 0.90, LLAMA_VRAM_MB 13_900 (each with provenance comment).
- New LlamaDeps.resources(): Promise<{commitUsedMB, commitLimitMB, vramFreeMB}>; real one = probeResources() (async execFile, windowsHide, 5,000 ms timeout; powershell Get-CimInstance command and nvidia-smi query exactly as in the brief, run in parallel). Exports parseCommit / parseVram (strict; reject empty, non-JSON, non-number, negative, limit <= 0, naming the field) and probeResources.
- runStart: after exe/model checks, before cleanStale/spawn. Probe throw -> `UNAVAILABLE resource probe failed <msg>`; commit rule -> `UNAVAILABLE commit 38,100+16,400 > 90% of 60,000 MB`; vram rule -> `UNAVAILABLE vram free 9,800 < 13,900 MiB`. Never throws; goes through unavailable().
- The old `run` dep's execFile body was hoisted into a shared `realRun`; behaviour unchanged.

## Tests (electron/llm/llamaServer.test.ts)
The earlier run's uncommitted tests matched the brief; kept unchanged (no edits needed). They covered: flip test, constants, pass, commit at/over/under boundary, VRAM 13,899/13,900, probe reject, log text, probe not called when exe missing, parsers, probeResources command shape, and the live test.
- Watched fail first: 12 failed / 65 passed / 1 skipped (file, before implementation).
- After: llamaServer.test.ts 77 passed, 1 skipped (live test, env-gated).
- Full suite BEFORE: not re-measured as a full run (the file alone had 12 failures at start; brief baseline 2,741 passing). AFTER: 2,754 passed, 80 skipped, 1 failed (205 of 209 files... 1 failed file).
- The 1 failure: electron/services/ChipDeduper.paraphraseReplay.test.ts (`since` = 0, expected 615; reads recorded run data absent in this worktree). Unrelated to llama; I did not verify it fails on HEAD without my change (could not stash), only that it touches no llama code.

## tsc (npx tsc -p electron/tsconfig.json --noEmit)
- BEFORE: 12 errors (6 pre-existing + 6 from the tests importing not-yet-existing exports).
- AFTER: 6 errors, the pre-existing ones (GeminiLiveRouter 127, ipcHandlers 3491 x3, KnowledgeOrchestrator 349/351). None new.

## Live probe (NATIVELY_LIVE_PROBE=1, read-only)
`{"commitUsedMB":31400,"commitLimitMB":61141,"vramFreeMB":15701}` -> test passed. Commit rule here: 31,400+16,400 = 47,800 vs 0.9*61,141 = 55,027: fits. VRAM 15,701 >= 13,900: fits. (Margin on VRAM is only 1.8 GiB; with Broadcast etc. loaded the check may refuse by design.)

## Mutation results (each reverted; file restored)
- commit `>` -> `>=`: caught by "commit: one MB over the ceiling refuses, exactly at it ... pass".
- vram `<` -> `<=`: caught by "vram: one MiB under refuses, exactly 13,900 passes".
- commit check skipped (`if (false)`): caught by the commit boundary test and "refusal log text".
- probe failure swallowed (treated as fit): caught by "a probe that rejects is unavailable".
- LLAMA_LOAD_MODE_NONE back to false: caught by the config test.

## Concerns
- ChipDeduper failure above (unrelated, unverified on clean HEAD).
- Float comparison `used + 16400 > 0.9 * limit`: exact-at-ceiling pass depends on IEEE rounding (test uses the same expression, passes at limit 60,000; other limits could differ by one MB at the boundary, harmless).
- Commit figure is the system-wide committed bytes at start time, not a prediction of what other apps will add later; a probe is a point-in-time check.
- Not exercised: the real probe on a machine without nvidia-smi (covered only by an injected rejecting runner), a real start through the app (app not started per brief).
- faultDrill.ts and natively_debug.log.1 left untouched and unstaged.

## Fix round 1 (review B1)
- Tests first, run on b2469ed0 code: 3 new tests failed (stop during probe: 2 spawns instead of 0; stop then probe reject/refuse: state `unavailable` instead of `off`; killLlamaSync during probe: 2 spawns).
- Fix: `runStart(env, d, myGen)`; right after the probe settles (the rejection is captured into a value so one check covers success, rejection and refusal) `if (gen !== myGen) return;` before anything is logged or decided. Same `gen` mechanism as 96d32b42/f9491121; no new one.
- Results: llamaServer.test.ts 80 passed, 1 skipped (live). Full suite 2,757 passed, 80 skipped, 1 failed. tsc: 6 errors (the pre-existing ones).
- ChipDeduper.paraphraseReplay.test.ts still fails (same assertion, since 0 vs 615); it is the only failure.
- Units: the refusal text already says MB for commit and MiB for VRAM; no change made.
- Note: after killLlamaSync with no session yet, state stays `loading` (existing behaviour, process is exiting); the test asserts only not ready/warming and 0 spawns.
