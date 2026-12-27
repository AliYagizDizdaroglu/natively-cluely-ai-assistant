# q4-1210 step 2 DESIGN rev2: llama.cpp + GSQ Q2_K_XL local backup (flag, default OFF) and an answer guard for every model
rev0 drafted 2026-12-10 (Opus); rev1 = REVIEW-design.md fixes (B3, H1, H2, H4, M4-M8, L1, L2, L6) and the controller's H2 ruling;
rev2 = RECHECK-rev1.md fixes (N5, N6, N9, L-c, L-e, L-f, L-h, L-k) and controller rulings 5 and 8.
Base: MAIN `fix/coding-style-suffix-all-gemini` @ 54025643. Built on branch `feat/local-llama-answer-guard` (PLAN.md). No merge, no push.

## Scope reading for the user to confirm (M8)
BRIEF 3 says the guard covers "EVERY model". This design reads it as **every model on the spoken (verbal) answer path**:
3.5-lite, 3.1-lite, the local leg, Gemma, the stall race and the streamChat fallback all pass through it. **Typed answers (ipcHandlers),
coding answers (streamChat, unfiltered) and screenshot answers are NOT guarded.** If the user wants those too, it is a follow-up change
(each path has its own chain); say so in the morning report, first item.

## Two flags (H2 ruling)
| Flag | Default | Values | Off means |
|---|---|---|---|
| `NATIVELY_ANSWER_GUARD` | **ON** (unset/empty/'1') | '0' off; anything else throws at startup | `filtered` is exactly today's composition, no guard line is logged |
| `NATIVELY_LOCAL_LLAMA` | **OFF** (unset/empty/'0') | '1' on; anything else throws; '1' with `NATIVELY_QWEN_FALLBACK=0` throws | today's Ollama + qwen3.8 path, unchanged |
- **With both off the app is byte-identical to 54025643**: `hedgeBaseline.test.ts` (fixture f5179279) passes UNCHANGED and is never
  re-recorded (`HEDGE_BASELINE_RECORD` must not be used). `vitest.setup.ts` sets `NATIVELY_ANSWER_GUARD='0'` and deletes
  `NATIVELY_LOCAL_LLAMA` (as it already pins `NATIVELY_QWEN_FALLBACK='0'`), so every existing suite runs with both off; new tests set them.
  Both flags are read PER CALL (`xxxEnabled(env = process.env)` at use), never cached at import (L-d).
- Startup lines (main.ts beside `describeQwenFallbackAtStartup`, a bad value refuses to start as the others do):
  `[Main] answer guard: on (default)|on|off` and `[Main] local llama: off|on ...|UNAVAILABLE ...`.

## (a) Local backup: llama-server + GSQ Q2_K_XL behind `NATIVELY_LOCAL_LLAMA`
### Today (read from MAIN)
- `llm/qwenFallback.ts`: fallback flag (default ON), breaker, `qwenMeetingStart/End` (Ollama warm/release), `qwenQuitRelease`,
  `describeQwenFallbackAtStartup` (main.ts:3829). `llm/qwenLocal.ts ollamaChatStream` (8,333 ms first piece, 60 s total, abort in finally).
- `LLMHelper.ts:3614 streamGeminiWithHedge`: `qwenGate()` checked at entry for the breaker back (3644), `startQwen` (3715-3728),
  `backIsQwen ? startQwen('breaker-back')! : start(BACK)` (3799). main.ts 2126 / 2624 / 4101 call the meeting/quit hooks.

### Config (read only with the llama flag ON)
- `NATIVELY_LLAMA_EXE` (default `<home>\natively-models\llama.cpp\b13016\llama-server.exe`), `NATIVELY_LLAMA_MODEL` (default
  `<home>\natively-models\dl-1207gsq\Qwen4-35B-A3B-GSQ-RCO-Q2_K_XL-00001-of-00002.gguf`), `NATIVELY_LLAMA_PORT` (default **8092**; the lab owns
  8091). `<home>` = `os.homedir()`. Missing file -> `[Main] local llama: UNAVAILABLE missing <exe|model>`, state `unavailable`, never an
  Ollama fallback.

### Server lifecycle (new `llm/llamaServer.ts`; one server per meeting)
- Command line (q4-1209 config.mjs R0_FLAGS + flags.mjs buildArgs, port changed):
  `llama-server.exe -m <model> -ngl 99 -c 16384 -fa on -b 2048 -ub 1024 -np 1 --cache-ram 24576 --jinja [-lm none] --port 8092`.
  `-lm none` = one constant `LLAMA_LOAD_MODE_NONE`, from PREREG step 1 (PASS -> true; else false, "RAM concern open"). Default false.
- States `off -> loading -> warming -> ready`, `down`, `unavailable`; one line per transition: `local llama: spawned pid=<n>`,
  `ready <ms>`, `warm ok <ms> promptTok=<n>` / `warm failed <msg>`, `exited code=<c>`, `spawn error <code>`, `stopped`, `stale killed pid=<n>`.
- Pid file at a FIXED path `<home>\.natively\llama-server.pid` {pid, exe, port, electronPid} (not userData: a Claude-launched app reads a
  shadow AppData, memory project_claude_sandbox_appdata).
- **Stale/orphan cleanup (H4, N6), before every spawn, and at app startup ONLY when the llama flag is ON or the pid file exists** (flag off
  + no pid file = no child process at startup, so both-off stays byte-identical): find the pid LISTENING on the port (`netstat -ano`); read
  its command line with `powershell -NoProfile -Command "(Get-CimInstance Win32_Process -Filter 'ProcessId=<n>').CommandLine"` (no wmic on
  build 26200; ~0.3-1 s), async, never on the startup critical path, timeout 10 s. Command line contains our exe and `--port <port>` ->
  kill it (`stale killed`); anything else, **or a failed / timed-out lookup** -> foreign: `UNAVAILABLE port <p> in use`, never killed. A
  pid-file pid that is alive with our command line is killed too; the pid file is then deleted.
- Meeting start (`qwenMeetingStart`, llama ON): breaker reset, then `startLlama()` INSTEAD of `warmQwen` (Ollama never loads qwen3.8).
  `spawn(exe, args, {windowsHide: true, stdio: ['ignore', logFd, logFd]})` with an `'error'` handler (L2: ENOENT/EACCES -> `spawn error`,
  state `down`, never an uncaught exception); log `<home>\.natively\llama-server.log`, truncated per meeting.
- **Watchdog (H4, N5):** `spawn(process.execPath, ['-e', WATCHDOG_SRC, <electronPid>, <serverPid>], {env: {...process.env,
  ELECTRON_RUN_AS_NODE: '1'}, detached: true, windowsHide: true, stdio: 'ignore'}).unref()` (Electron's execPath is electron.exe; `node`
  may not exist on a user's PATH). It polls the Electron pid every 1 s; within 2 s of it disappearing it re-checks that `<serverPid>`'s
  image is still `llama-server.exe` (pid reuse) and runs `taskkill /PID <server> /T /F`, then exits; it also exits when the server exits.
  Its own spawn `'error'` is handled (`watchdog spawn error <code>` line; the server still runs).
- Health: GET `/health` every 1 s until 200; cap `LLAMA_LOAD_TIMEOUT_MS = 240_000` (Ollama cold load SP1 228 s; q4-1209 loads 15-23 s).
- **Warm-up with a full-length question** (the first request after a load took 17-20 s, past the 8,333 ms leg deadline): non-streamed
  POST, system = `VERBAL_WHAT_TO_ANSWER_PROMPT` (prompts.ts:2444, the legs' shared prefix, so the prompt cache holds it), user = a fixed
  ~300-char engineering question written in code, `max_tokens 16`, the leg's sampling and `chat_template_kwargs`, timeout 240 s -> `ready`.
- Meeting end: abort a running warm-up, `taskkill /PID <pid> /T /F`, delete the pid file, stop the watchdog, `stopped`. before-quit: the same
  kill synchronously (`qwenQuitRelease` returns false for the llama backend after killing). `process.on('exit')`: synchronous kill.
- A child that exits mid-meeting -> `down`; no auto-restart (the next meeting respawns). Logged.

### The leg (new `llm/llamaLocal.ts` `llamaChatStream`, the `ollamaChatStream` contract)
- POST `http://127.0.0.1:<port>/v1/chat/completions`, body = q4-1206 clients.mjs B: `stream: true`,
  `chat_template_kwargs: {enable_thinking: false, reasoning_effort: 'off'}`, temperature 0.7, top_p 0.8, top_k 20, presence_penalty 1.5,
  min_p 0, repeat_penalty 1.0 (Qwen's official non-thinking sampling), max_tokens 1024, `cache_prompt: true`, messages [system, user].
- SSE: yield non-empty `choices[0].delta.content`; `delta.reasoning_content` never yielded (its char count goes in the done line);
  `[DONE]` ends; a server `{"error": ...}` line throws; malformed line throws; final `timings` -> `onDone({promptTok: prompt_n, promptMs:
  prompt_ms, evalTok: predicted_n, evalMs: predicted_ms, doneReason: finish_reason})`. Same `QwenDeadlineError` (8,333 ms) /
  `QwenTotalTimeoutError` (60 s); request ALWAYS aborted in `finally`.
- **Gate (B3):** `qwenGate()` gains `llama-loading|llama-warming|llama-down|llama-unavailable` (llama ON, state not `ready`), so the entry
  check at 3644 declines the breaker back and the real 3.1 back runs. 3799 becomes `startQwen('breaker-back') ?? start(BACK)`; on that late
  decline `backIsQwen = false` and the line `verbal hedge: back declined late reason=<r> back=<BACK>` names the real back (L-c: parsers
  reading `back=` see the leg that ran). The leg keeps the name `qwen-local`; the
  `start` line names the gguf basename. Llama OFF -> `ollamaChatStream` exactly as today.

## (b) Answer guard (new `llm/answerGuard.ts`, PURE: no electron, no diagLog; logging via `ctl.onDecision`, M6)
### Detection (calibrated 2026-12-10: `q4-1210/cal-guard.cjs` + `cal-guard-hold.cjs`, ids/counts only; DESIGN is the single source, L1)
Head = stream text after stripping leading `[\s*#>_\`"'-]+`, first 160 chars.
```
meta_subject : /^(?:the )?(?:user|interviewer)(?:'s)?(?:\s+[\w,]+){0,3}?\s+(?:is (?:asking|looking for|requesting|testing|probing|wondering)|asks|asked|wants|wanted|needs|would like)\b/i
meta_thinking: /^(?:the current )?thinking\b\s*(?:\.\.\.|…|:|reveals|process)/i
error_object : /^(?:json\s*)?[{[]\s*"(?:error|code|status)"\s*:/i
```
- q4-1209 night/out (1,128 answers): **11 of 11 known caught** (g2 S1Q07F fu2; S1Q08 [error], S2Q01, S2Q07F [thinking], S2Q08 full1;
  S1Q08, S2Q02F, S2Q08, S2Q09 full2; g3 S1Q06F fu4 [thinking]; q38 EF06 full2), no other hit. Raw head = spoken head for all 11 (review).
- False positives: **0 of 6,218** Gemini answers in MAIN's run folders. Every caught case's later paragraphs pass the head test.
- Not detected: "Okay, so...", "Let me think...", "I need to...", meta after the first sentence, planning mid-answer.
- Accepted false trip (L-f): `The user table needs an index...` matches meta_subject (`needs`). Kept: on Gemini a false trip costs one
  retry, not damage, and narrowing the verb list would drop the calibrated S2Q01/S2Q08 shapes; pinned as a TRIP in the Task 1 table.

### Where it acts; the first word is not delayed
- Placement (flag ON): `filterCodeFences(guardAnswerHead(stripCueBlock(this.stripModelSentinel(raw), onCueBuffered), guardCtl))`.
- Hold rule: triggers `the user`, `the interviewer`, `user`, `interviewer`, `thinking`, `the current thinking`, `json`, `{`, `[` (word
  triggers need a non-letter after them). (1) Head empty or a strict prefix of a trigger (`"The"`) -> hold. (2) No trigger -> release at
  once, pass the rest straight through. (3) Trigger -> pattern match = trip; else release at the first `. ? ! : \n` after it, at 160 chars,
  or at stream end. Measured on 9,628 answers: 4 clean held (0.04%), <= 94 chars.
- **Cues (H1):** `stripCueBlock`'s report goes to a per-call buffer, forwarded to `onCuesOnce` only when the guard decides `pass` (or strip
  releases text); discarded on a trip, so the retry's chain reports its own (`cuesSent` untouched by a dead stream). The guard line is logged
  AFTER the cues line, so the smoke's `cue block: expected-empty` -> `cues:` adjacency holds. Flag OFF: onCues wired as today.
- One line per answer: `[Answer] guard: pass held=<c>c <ms>ms` or `[Answer] guard: trip kind=<k> head=<n>c held=<ms>ms model=<answering>
  action=<retry|strip|final>`; same via diagLog; never the text. L6: the flight/metrics parsers that read `[Answer]` adjacency (cue row,
  budget row) are checked against this line in PLAN Task 3.

### Action: one retry, then strip, then a named no-answer
- Per `generateStream` call: `{trips: 0, shown: false, cues: null}`; `shown` set by the existing tapFirstToken first-token callback.
- Trip with `trips === 0 && !shown` -> `trips++`, throw `AnswerGuardTrip{kind, retry: true}` before anything is yielded; `withVerbalFallback`
  redirects to the other Flash Lite (the retry). If `answering === 'qwen-local'`, `qwenTried.delete(answerSignal)` first, so the redirect
  round may start the local leg once more.
- Otherwise -> strip: `error_object` drops the stream; `meta_*` drops through the first blank line and re-tests the next paragraph head (max
  3). Nothing left -> `AnswerGuardTrip{retry: false}`; `withVerbalFallback` rethrows it; the catch gets an `AnswerGuardTrip` branch (L-e)
  that yields exactly `${NO_ANSWER_SENTINEL}answer guard: <kind> — ask again]` (turn failed, re-ask answered), not the generic
  "both models failed" text.
- After `ANSWER_RESTART` (`shown` = true): a trip in the restarted segment goes straight to strip; a final there appends that NO_ANSWER text
  after the partial answer already shown (enumerated, tested).
- **Answer cap (M5):** the 30 s cap (turnFeed DEFAULT_ANSWER_CAP_MS) is disarmed only by the first visible token, so hold and retry count
  against it. Worst path (Gemini stalling -> local at 6 s -> trip -> redirect -> local again 6 s later) is a fake-clock test: it must end in
  a delivered answer or the cap's wording, never a hang.

### Harness-only drills (M4) — `NATIVELY_DRILL_GUARD="<kind>@<answer ordinal>"`
- Refused when packaged or without `NATIVELY_AUTOSTART_MEETING=1` (as parseGeminiFailDrill). Kinds: `meta` (first stream prefixed with
  `The user is asking about this. ` -> retry -> pass), `meta2` (both streams prefixed -> strip), `error` (first stream replaced by
  `{"error": {"code": "drill"}}` -> retry). Injected at the **guard's input** (after stripModelSentinel and stripCueBlock), never in the raw
  stream (the `__model_source` sentinel and the cue block would leak into prose).

## Files
| File | Change |
|---|---|
| electron/llm/answerGuard.ts (new) | flag + startup line, patterns, triggers, `classifyHead`, `guardAnswerHead`, `AnswerGuardTrip` (pure) |
| electron/llm/llamaLocal.ts (new) | `llamaChatStream` |
| electron/llm/llamaServer.ts (new) | flag, config, startup lines, args, spawn/health/warm-up/stop, pid file, stale cleanup, watchdog, state |
| electron/llm/qwenFallback.ts | meeting start/end/quit branch to llama when ON; `qwenGate` inputs; ON-with-fallback-off throw |
| electron/LLMHelper.ts | `qwenGate` llama states; `startQwen` llama client; 3799 null-tolerant |
| electron/llm/WhatToAnswerLLM.ts | guard stage (flag ON); cue buffer; guard state; final-trip rethrow; qwenTried delete; drill injection |
| electron/services/faultDrill.ts | `NATIVELY_DRILL_GUARD` parse/arm/consume |
| electron/main.ts | two startup lines; startup stale cleanup; `process.on('exit')` kill; drill arming |
| electron/vitest.setup.ts | `NATIVELY_ANSWER_GUARD='0'`, delete `NATIVELY_LOCAL_LLAMA`; the real-fetch backstop also blocks :8091/:8092 (L-h) |
| tests (new) | answerGuard, WhatToAnswerLLM.guard, hedgeBaseline.guardOn (the 10 scenarios with the guard ON), llamaLocal, llamaServer, faultDrill.guard |
| tests (extend) | qwenFallbackMeeting, qwenFallback.hedge, main.qwenWiring. **hedgeBaseline.test.ts: not edited, not re-recorded.** |

## Tests first (PLAN.md orders them)
- Guard unit: the 11 known SHAPES as synthetic heads written for the test (no captured text: the fork is public); clean near-misses
  (`The user table...`, `The interviewer panel...`, `Thinking about scale...`, `{"name": 1}`, `They...`, `Users...`, `So, a hash map...`);
  chunk-by-chunk release index; trip throws with nothing yielded; strip; error -> final; stream end while holding.
- Integration: one redirect then clean retry; second trip -> strip; strip-empty -> NO_ANSWER text; local-written trip deletes qwenTried;
  clean Gemini -> no redirect, first token no later than guard-off; cues (H1: retry's 2 cues reported once; a dead stream's cues never);
  cap path (M5); flag '0' -> identical output and log lines to today.
- Hedge: breaker OPEN + llama loading -> back = 3.1-lite with `skipped reason=llama-loading want=breaker-back`; state flips to down between
  entry and start -> 3.1 back, no throw (B3).
- llama leg + server: body pins, SSE, errors, deadlines, abort; flags; exact args; health; warm-up body; transitions; spawn 'error'; stale
  listener ours vs foreign; pid file path; watchdog command; kills on end/quit/exit.

## Smoke (live; crosses the real boundaries)
Environment (M7, N9, ruling 8): runs after step 1 (night order, PREREG). Broadcast eye contact ON; **WoW running = no smoke** (the app
answers game audio; the game holds VRAM). **VRAM gate**, derived: q4-1209 gate-g2 baseline 1,072 MiB (Broadcast eye contact + desktop) and
Q2 run peak 14,482 MiB -> model delta 13,410 MiB; fit limit 15,360 MiB (q4-1209) -> used VRAM before the meeting (Broadcast running)
<= 15,360 - 13,410 = **1,950 MiB** (comment carries this derivation). **Deadline: the smoke must START by 12:00 UTC 2026-12-10**; at the
deadline with WoW still present or the gate unmet = "smoke not run: <cause>", INCONCLUSIVE, recorded with the numbers; the build is still
reported and the morning report says the app path is unproven live. Step 3 does not depend on the smoke. Dev build from the branch worktree
via the flight launcher with the key wrapper (real AppData, never the shadow: L-k; smoke 8 hard-kills the app on the user's real
natively.db, WAL is crash-safe), `NATIVELY_AUTOSTART_MEETING=1`, question audio from the existing drill smoke.
1. Env reaches the process: `answer guard: on (default)` and `local llama: on ... port=8092 args=...`; a second launch with
   `NATIVELY_ANSWER_GUARD=0` shows `answer guard: off` and no guard line for its answers (control).
2. The app spawns the real server: `spawned` -> `ready` -> `warm ok`; llama-server.exe's command line carries `--port 8092`; per-process
   VRAM recorded; Ollama `/api/ps` empty.
3. Local answer through the guard: `NATIVELY_DRILL_GEMINI_FAIL=both@2` -> answer 2 by `qwen-local` (llama done line, bubble, answeredBy)
   with `guard: pass`; its leg first-token ms <= 8,333 (the only live proof of the warm-up claim).
4. Real Gemini through the guard: other answers by 3.5-lite/3.1-lite with `guard: pass held=...`; held p50 = 0 c.
5. Live trip: `NATIVELY_DRILL_GUARD=meta@3` -> `guard: trip kind=meta_subject action=retry` -> redirect -> `guard: pass`; no meta text shown.
6. Meeting end -> `stopped`, no llama-server process, VRAM back to baseline.
7. Flag OFF run: `qwen warm: ok` (Ollama path), no llama-server ever spawned.
8. Orphan (H4): during a meeting `taskkill /F /PID <electron main>` (no /T) -> no llama-server.exe within 5 s; next app start logs nothing
   stale (or `stale killed` if the watchdog missed it).
Pass = all eight observed and quoted. `meta2` and `error` drills may be flown as extras; strip, final and error_object are otherwise unit-only.

## NOT covered
- Typed, coding and screenshot answers; the Live router (see Scope reading). Meta phrasings outside the patterns; strip quality (ungraded).
- The local leg during the first ~40 s of a meeting (gated, logged); a server crash mid-meeting (no restart).
- VRAM fit beside a real video call (PREREG step 1 reports headroom, not a fit test); `-lm none` beyond step 1.
- The app's retry goes to the other Flash Lite; Gemini trips expected ~0. win32 kill path only.
- L6: `feat/qwen-early-read` (not in MAIN) edits `startQwen`/`qwenFallback`: expect a merge conflict later.

## Review response (REVIEW-design.md)
Adopted: B3, H1, H2 (controller ruling: guard flag default ON, both-off byte-identical, baseline never re-recorded), H4, M4 (all three drill
kinds, injected at the guard input), M5, M6, M7, M8 (raised as the first morning-report item, scope unchanged), L1 (cal-guard.cjs aligned,
re-run 11/11 and 0/6,218), L2, L6. Rejected: none.

rev2 (RECHECK-rev1.md): N5 fixed (ELECTRON_RUN_AS_NODE watchdog, its spawn error, pid-reuse re-check). N6 fixed (Get-CimInstance lookup,
async; startup cleanup only with the flag ON or a pid file; failed lookup = foreign). N9 fixed per ruling 8 (derived 1,950 MiB gate,
12:00 UTC deadline, INCONCLUSIVE + build still reported). L-c, L-e, L-h, L-k fixed. L-f: kept as an accepted false trip (reason in
Detection), not narrowed. N1-N4, N7, N10 are PREREG items; N8, L-d, L-g, L-i are PLAN items. None rejected.
