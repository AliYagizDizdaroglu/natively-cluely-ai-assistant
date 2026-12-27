# Task B review (26acd571 against B-brief.md) - fresh Opus, 24 Dec 2026
LIVE DRILL OK: **yes**. MERGE OK: **no**, until M1 (a one-line fix) is in and the drill passes.
No critical or high finding. No route found to a second restart, a restart after a stop, or a kill of a pid that is not ours.

## Findings
**M1 (medium, proven) - a stall of the APP cuts a healthy answer.** electron/llm/llamaLocal.ts:97. After the main thread is blocked for more than 4 s, Node runs the silence timer before it reads the bytes already waiting in the socket. Real fetch, healthy local HTTP server, 4.5 s block in an I/O or setImmediate callback: 4 of 4 answers cut at 15-16 of 140 pieces (a block inside a timer callback: 140 of 140). The base has no such timer and would finish the answer. A wake from sleep or a debugger pause should act the same (inferred, not run). The server itself is NOT killed (see below).
Fix: fire in two steps (LLAMA_SILENCE_MS - 250, then a second 250 ms timer), so one socket read happens in between. Tried in a scratch copy: result in the "Checks" section. Add a test that blocks the loop with real timers.

**L1 (low) - what the user sees mid-answer.** WhatToAnswerLLM.ts:628-630, IntelligenceEngine.ts:592 and :616. The partial is kept, but `[No answer — ... llama-server silent for 4000ms mid-answer]` is appended to a text that is read aloud and stored in the history. The text does not START with the marker, so the turn ends `completed`, not `failed`: the question is not handed back for a re-ask. Existing handling of every mid-answer death; this change makes it appear at 4 s. Outside the brief (no LLMHelper change).

**L2 (low) - a second answer can be lost during the check.** llamaServer.ts:482-501. The state stays `ready` for up to 3.5 s, so LLMHelper.ts:3646 still starts a leg on the frozen server; it dies when the server is killed, and it has used the answer's one backup try.

**L3 (low) - a freeze is only seen if a leg lives 8,333 ms.** llamaLocal.ts:119. Legs stopped earlier (Gemini won, a newer question) start no check, as the brief asks. So a freeze while Gemini is healthy stays hidden, and the first answer that needs the backup is lost.

**L4 (low) - the second freeze is quiet.** llamaServer.ts:463. Only `local llama: frozen (...)` is logged; there is no `local backup: NONE` line and nothing in the UI. Later answers skip at once with `llama-down`. The same is true of a second crash today.

**L5 (low) - tests.** Removing `s.exited = true` at llamaServer.ts:501 fails no test and is not in the builder's survivor list; state `down` plus `frozen` cover it, so it looks equivalent. No committed test joins the real leg to the real check, or uses real fetch. My scratch run did; the drill will.

## Races and questions asked
| Case | Result |
|---|---|
| Stop, quit, meeting end during check / kill / 8 s delay | Safe: session identity + `stopping` after each await; meetingGen in restartLlama |
| New meeting without an end | Safe: an old handler sees a changed gen and returns; a check on the same server uses the new handler |
| Double onCrash | Safe: one-shot, `frozen` branch in the exit handler |
| PID reuse | Safe: pids forgotten on exit; Node holds the process handle until then |
| Old leg's check on a new session | Harmless: it probes the CURRENT server, which must itself fail twice |
| Kill fails | Restart is refused (VRAM or port), logged NONE; meeting end kills the same pid again |
| Port still held | After 8 s unlikely; if the holder's command line is unreadable it counts as foreign -> NONE, no loop |
| First request after the restart | Covered: `ready` only after the warm-up |
| App stall during the check | Healthy server, 5 s block: `health ok`, not killed (2 of 2, timer and I/O) |
| 4 s against GPU load / prompt cache | Cache work comes before the first piece, where the timer is not armed. Measured gap 96 ms = 40x margin; a real video call was NOT measured |

Restart delay is 8.0 s while one measured VRAM release took 9.5 s (qwenFallback.ts:275); the one restart can be refused by a slow release. Not from this change.

## Checks
- Affected files in the worktree: 8 files, 262 passed, 1 skipped. Worktree left clean.
- Mutants in a scratch copy: 9 run, 8 caught, 1 survivor (L5).
- Real fetch: stalled stream cut at 4.2 s and the connection closed; frozen /health -> down and one taskkill of our pid after 3.5 s.
- M1 fix tried: healthy answer complete in 5 of 5 blocked runs (140 of 140); stalled stream still cut at 4.2 s; the silence tests selected from llamaLocal.test.ts still pass.

## Not covered
A really suspended llama-server (taskkill on it), Electron's own fetch, machine sleep, video-call GPU load, full suite and type checks (builder's numbers not re-run). Add a second freeze to the drill: it must give `down`, no restart, and skipped legs.

# Re-check of 5aaee81e (diff from 26acd571 only)
LIVE DRILL OK: **yes**. MERGE OK: **yes**, if the drill and the full suite pass. No blocking finding.

- **M1 fixed.** llamaLocal.ts:105-112. `silence` always names the timer in force, so the `finally` clears either step on data, end, error, caller abort and total timeout. An unread `.return()` waits for the read, then the same `finally`. The new test uses real timers, real fetch and a real socket; the builder saw it fail before the fix (I did not repeat that, one run only).
- **L4 fixed.** qwenFallback.ts:285. The new handler only logs, so it cannot start a second restart. It does not fire on a stop or quit (`stopping` returns before afterCrash). After a failed restart it is not registered.
- **Next meeting.** The handler is not cleared at the meeting end, but the next meeting replaces it as soon as its server is ready, before any exit event can arrive; a load that fails never calls it. An old restart cannot overwrite the new meeting's handler (meetingGen check with no await after it).
- **L5 fixed** for the missing test: the real leg is joined to the real check. The `s.exited = true` survivor stays; equivalent, no action.

New, note only: a new meeting started WITHOUT an end, while the second freeze's kill is in flight (normally well under 1 s, 10 s at most), can log one `NONE` line although the new meeting's server is loading. Log text only; the real result line follows.

Run once, 2 workers, 05:20: 9 files, 267 passed, 1 skipped. Worktree clean. Not run: mutants, full suite, type checks, a really suspended server. L1-L3 stay as accepted limits.
