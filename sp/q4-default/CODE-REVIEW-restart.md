# Code review: 1955abd5 (restart) and 3260a556 (no start-up Hello), 2026-12-22

**MERGEABLE: yes, both.** No finding blocks the flight. F1 is a one-line fix worth making before the merge; it predates these commits, but this feature relies on the same path.

How checked: both diffs, `llamaServer.ts` and `qwenFallback.ts` lifecycle code, every Ollama caller in `electron/`, the startup order in main.ts. Ran the two allowed test files on 1955abd5: 124 passed, 1 skipped. `git merge-tree` of the two commits: clean (no shared file). Not run: `LLMHelper.qwenRunnerOptions.test.ts`, tsc, the full suite, any mutation, the app. State conclusions below are from reading the code unless a test is named.

## Findings

### F1. correctness (predates the change, low probability): end or quit kills the pid of a server that is already dead
- Where: `electron/llm/llamaServer.ts`, the `'exit'` handler in `runStart`; used by `stopLlama` and `killLlamaSync`.
- Scenario: Qwen4 crashes at minute 5. The restart is refused by the gate. `runStart` returns before `session = s`, so `session` still holds the dead server. At minute 60 the meeting ends and `stopLlama` runs `taskkill /PID <old pid> /T /F`, and the same for the old watchdog's pid. If Windows has reused either pid, an unrelated process (for the server pid, its whole tree) is killed. The same happens after a second crash. There is no image check here, although the watchdog and `cleanStale` both have one.
- Change: in the `'exit'` handler, after `s.exited = true`, add `s.pid = undefined; s.watchdogPid = undefined;   // dead (the watchdog exits by itself within 1 s): the pids may be reused`. `stopLlama`, `killLlamaSync` and the warm-failure branch already skip an undefined pid, and `unlinkPidFileOf(undefined)` still removes the leftover pid file.
- Test: start, exit, `stopLlama` -> no `taskkill` in `runs`. Same with `killLlamaSync` and `syncs`.

### F2. missing (only with a user-chosen Ollama main model): nothing stops the main model loading beside Qwen4
- Where: `electron/main.ts:2132` (`qwenMeetingStart()` ignores the selected provider); `LLMHelper.ts` `callOllama`, `streamWithOllama`, `warmUpOllamaModel`.
- Scenario A: the saved default is `ollama-X`. The meeting start loads Qwen4, then the first question loads X beside it. `streamChat` returns from its Ollama branch before the hedge, so most answers cannot use Qwen4 anyway. 3260a556 widens this: Hello used to hold X for Ollama's default keep-alive, so a meeting started soon after launch could be refused by the VRAM gate. Now X is never resident first.
- Scenario B: the main model is cloud and the user picks an Ollama model in the selector mid-meeting. `ipcHandlers.ts:2198` loads it at once beside Qwen4.
- PLAN.md line 40 already accepts a user-chosen Ollama main model as a co-load, so this is a known limit, not a regression in the shipped setup.
- Change, if the promise is to hold for these users too: (A) at `main.ts:2132`, skip `qwenMeetingStart()` when `getLLMHelper().isUsingOllama()`; (B) in `set-model`, before `warmUpOllamaModel`, release the backup when a meeting is active. Otherwise state the promise as "never both backups loaded". This is a behaviour choice for the user.

### F3. missing (tests): two restart states have no test
- A new meeting that starts DURING the restart's load (not the 8 s wait). By reading, it joins the `starting` promise, settles it as its own and registers its own handler; the old coroutine returns on `gen`. M3 covers only the wait.
- A quit during the restart's load. By reading, `killLlamaSync` kills the new session. M2 covers a quit only in the wait; M4 covers only an end.
- Change: add M3b (`startLlama` deferred, second `qwenMeetingStart`, then resolve: one `local backup: llama` line, no `restarted after` line, handler registered twice) and an S5b in `llamaServer.test.ts` (crash, restart held in `/health`, `killLlamaSync`: the new pid is in `syncs`, state `off`, pid file gone).

### Nits (3)
- N1. After a SECOND crash, or a crash after the restart, there is no `local backup: NONE` line, only `exited code=N`. Someone reading the log sees `llama (restarted after ...)` as the last backup line. Registering a log-only handler after a successful restart would fix it.
- N2. `onCrash` is not cleared at the end or quit. Harmless: the handler holds the old `gen`, so it can only write a misleading `restarting in 8000ms` line. I found no path that reaches even that, because every ready server in a new meeting gets a new handler.
- N3. The comment in `LLMHelper.ts` gives the co-load reason but not the cost: with an Ollama main model the first answer after launch is now a cold load.

## Restart states
| State | Result | Evidence |
|---|---|---|
| Crash while ready | one restart after 8 s | S1, M1 |
| Crash while loading or warming at meeting start | no restart; Ollama fallback as before | S2 |
| Crash while the restart itself is loading or warming | `down`, `NONE` line, no further try | reading; M5 covers the refusal only |
| End or quit in the 8 s wait | no start | M2 |
| End in the gate probe | nothing spawned, state `off` | S5; quit uses the same `gen` check, by reading |
| End in the stale check or load | `s.stopping` returns, or the new pid is killed | reading, M4 for the log line |
| Quit in the stale check or load | same, synchronous kill | reading, F3 |
| End or quit right after ready | normal kill of the new session | reading |
| New meeting in the wait | one new start, old timer returns | M3 |
| New meeting in the restart's probe or load | joins the same start | reading, F3 |
| Second start with no end, server ready | re-registers; gets its own restart | reading |
| Handler surviving into another meeting | stale `gen`, starts nothing | reading, N2 |
| Ollama-chosen meeting | handler never registered | M6 |

**Can a llama-server.exe outlive the meeting or quit?** I found no path. Spawn, pid-file write and watchdog spawn are synchronous with each other, and every await before the spawn is followed by a `gen` or `s.stopping` check. A quit is also covered by `process.on('exit')`, and a hard kill by the new server's own watchdog. **Pid file:** the dead pid's file is removed by `cleanStale` before the new one is written; if the restart is refused at the gate, the dead pid's file stays until the end or quit removes it.

## Every path that can load an Ollama model
Shipped configuration: `USE_OLLAMA=true`, `OLLAMA_MODEL=llama3.2` (not installed), cloud default (`gemini-3.5-flash-lite`), both llama flags unset. `loadStoredCredentials` -> `setModel` sets `useOllama=false` at startup.

| Path (line numbers at 1955abd5) | Loads | Reachable while Qwen4 is loaded, shipped configuration? |
|---|---|---|
| `LLMHelper.ts:621` start-up Hello | Qwen3.8 | **Was yes. Closed by 3260a556** |
| `rag/providers/OllamaEmbeddingProvider.ts:31, 51` | nomic-embed-text (small) | **Yes, conditionally.** Chosen at app start if the Gemini embedding test call fails (`EmbeddingProviderResolver.ts:23-38`: 503, 429, offline) and there is no working OpenAI key. The live indexer (`LiveRAGIndexer.ts:127`) then embeds during the meeting. nomic is installed here. Tonight's log selected gemini; 0 lab logs show ollama selected, 99 show gemini |
| `llm/qwenFallback.ts:223` `warmQwen` | Qwen3.8 | No: only after `stopLlama`, never on a restart |
| `llm/qwenLocal.ts:57` Qwen leg | Qwen3.8 | No: only when the backend is `ollama` |
| `LLMHelper.ts:497` `callOllama` (from 1045, 1231, 1477, 1994, 2195, 2304) | main model | No: every caller needs `useOllama` (F2) |
| `LLMHelper.ts:4266, 4280` `streamWithOllama` | main model | No: needs `useOllama` (F2) |
| `LLMHelper.ts:441` `warmUpOllamaModel` via `ipcHandlers.ts:2198` | the picked model | Only if the user picks an Ollama model (F2) |
| `LLMHelper.ts:573` `warmUpSafetyNet` | llama3.1:8b | No: needs a `gemma-` model selected AND llama3.1:8b installed (it is not) |
| `services/OllamaDetectionClient.ts:61` | detection model | No: never constructed; `IntelligenceManager.ts:56` uses Groq |
| `llm/qwenShadow.ts:74` | Qwen3.8 | No: needs the fallback `'0'`, which turns llama off |
| `LLMHelper.ts:4926` `switchToOllama` (IPC) | via Hello | No renderer caller found; its Hello is now skipped too |
| `LLMHelper.ts:4978` `testConnection` | main model | No caller found |

These do not load a model: `OllamaManager` (`/api/tags`, `ollama serve`), `OllamaBootstrap` (`/api/pull`, disk only), `forceRestartOllama`, `unloadOllamaModel` and `releaseQwen` (`keep_alive: 0`).

In the shipped configuration, then, no large Ollama model can load beside Qwen4 from inside the app. The one remaining co-load is nomic-embed-text. Its VRAM use beside Qwen4 (about 1.9 GB free) was not measured. If "never" must include it, skip `OllamaEmbeddingProvider` in the resolver when `localLlamaEnabled()`; the bundled local provider is next in the list. Caveat: its vectors have a different size, so meetings indexed with one provider are not searchable with the other.

The reverse order (an Ollama model already loaded by a crashed run or another program, then Qwen4 starts) is limited by the VRAM gate only: 13,900 MiB must be free.

## Does skipping Hello break an Ollama main model?
No. The model is still auto-picked, the first request loads it, and nothing reads Hello's result. Costs: the first answer after launch is a cold load, and F2 scenario A. One small change: the catch branch that re-picked a model after a failed Hello no longer runs on a Hello failure. It picked by the same rule, so it matters only when an INSTALLED configured model fails to answer: the app used to switch away from it silently and now keeps it.

## Do the tests fail without the change?
- 1955abd5: the implementer's red readings match the code; not repeated here.
- 3260a556: by reading, yes. Without the early return `/api/generate` lands in `calls`, and the test expects `calls` to be empty after the pick plus 20 ms. The older Hello tests still run because `vitest.setup.ts` pins `NATIVELY_LOCAL_LLAMA='0'`.

## Not shown
- The real handler-to-restart seam: mocked on one side in each test file. Only PLAN-restart section 6 crosses it.
- A hung but live server is still not detected (stated in the plan).
- Whether VRAM is back within 8 s after a real GPU fault rather than a forced kill.
