# Qwen4 restart after a mid-meeting crash: implementation report (2026-12-22)

Status: DONE_WITH_CONCERNS. Sections 1-5 of PLAN-restart.md. Section 6 (live check) not run.
Branch `feat/q4-restart` from 34f6ae6f, commit 1955abd5. Worktree `C:/Users/sotka/natively-wt/q4-default`. Not pushed or merged.

## Files (215 insertions, 12 deletions)
- `electron/llm/llamaServer.ts`: `renameSync` in the fs Pick; `setLlamaCrashHandler`; reset in the test hook; exit handler (ready only, log to `.crash`, one-shot).
- `electron/llm/qwenFallback.ts`: `LLAMA_RESTART_DELAY_MS`, `restartLlama`, registration in the `ready` branch, comment.
- `electron/llm/llamaServer.test.ts`: S1-S5, fake `renameSync`, retitled "(no handler set: no restart)".
- `electron/llm/qwenFallbackMeeting.llama.test.ts`: M1-M6, `setLlamaCrashHandler` in the hoisted mock.

## Tests
Before the change: 14 new tests red, M6 (guard) green. S tests: no handler existed (`setLlamaCrashHandler` missing); S4 rename: only two `open` calls, no rename; M1-M5: the handler was registered 0 times.
After: affected files (incl. qwenFallbackMeeting.test.ts) 136 passed / 1 skipped.

Each row below: code broken, red seen, source restored.

| Test | Break | Red reading |
|---|---|---|
| S1 handler once, state down | (red before the change) | no handler |
| S2 loading, warming (guard) | drop `wasReady` | handler got `['down']` |
| S2 after stop/kill (guard) | drop `s.stopping` in the exit handler | late exit of the old child called the handler |
| S3 one-shot | drop `onCrash = null` | 2 calls |
| S4 rename (+ failing rename still calls the handler) | drop the rename | no rename recorded |
| S5 (guard) | drop the `gen` check after the probe | state `ready` after stop (3 B1 tests red too) |
| M1 timing, lines, breaker | (red before the change) | no handler |
| M2 end/quit in the wait, M3 new meeting | drop first `meetingGen` check | 2 and 3 starts |
| M4 end during the load | drop second `meetingGen` check | a stale line written |
| M5 refused restart | (red before the change) | no handler |
| M6 (guard) | register outside the `ready` branch | handler registered in an Ollama meeting |

## Gates
| | before | after |
|---|---|---|
| vitest tests | 3111 passed / 10 skipped / 0 failed (given) | 3126 / 10 / 0 (+15 = the new tests) |
| vitest suites | not given | 209 passed, 1 skipped, 1 failed to load |
| tsc root | 0 | 0 |
| tsc electron | 6 known | 6, none in the touched files |

Full suite run once, 03:26:05-03:27:30, with NATIVELY_RUNS_DIR set. Exit code 1.
The failed suite is `electron/test/golden/interview60.prompts.test.ts`: it imports `dist-electron/.../promptCapture.js`, and this worktree has no `dist-electron`. It loads no tests, and the passed count is exactly baseline + 15, so the baseline did not include its tests either (inferred; I did not run the suite on 34f6ae6f).

## Deviations
- S2 also covers a late exit of the old child after a newer server is ready. Without it, dropping `s.stopping` would not turn anything red through the handler.
- S4 has a second case: a throwing rename still calls the handler.
- No contradiction between the plan and the code.

## Concerns
- The handler-to-restart seam between the two modules is mocked on one side in each file; only section 6 crosses it.
- A hung but live server is still not detected (plan section 1).
- The meeting tests run the real resources probe (PowerShell, nvidia-smi) through `backupSettled`, as the existing tests in that file already do.
- No Opus review yet.
