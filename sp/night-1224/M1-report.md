# M1 report: a silent microphone is brought back

Worktree C:\Users\sotka\natively-wt\live4-router, branch fix/mic-stall, from 171a57c6. Two local commits, not pushed.
- 98d574bd: fault drill `mic-stall@<sec>`
- c700d88e: the recovery

## Files
- electron/audio/micRecovery.ts (new): stall clock, error path, 1.5 s wait, retry, sleep handling.
- electron/main.ts: `reopenMicrophone()` is the one recovery path; arm before the mic starts; disarm first thing on Stop and on a new start; the old 3-attempt counter is gone.
- electron/audio/MicrophoneCapture.ts: `drillStall()`; a callback after destroy() is ignored; destroy() releases the native object after an error too.
- electron/archive/InterviewArchive.ts: exports MIC_STALL_MS and MIC_START_MS (one source).
- electron/services/faultDrill.ts: `mic-stall`.
- Tests: micRecovery.test.ts, MicrophoneCapture.test.ts, main.micRecoveryWiring.test.ts (new); faultDrill, bundle1Wiring, archiveWiring, outputFollowWiring updated.

## Numbers
- Full suite: 234 files passed, 1 skipped; 3454 tests passed, 10 skipped. tsc root 0 errors, electron 6 (known).
- 9 deliberate breaks of the new code or harness, all caught by the tests.
- Restart: 15 s silence (30 s before the first chunk) + up to 1 s tick + 1.5 s wait.
- Retry while nothing comes back: about every 32 s. Errors: at most one attempt per 15 s, plus the 1.5 s wait.

## Main-process blocking (read from code, NOT measured)
destroy() -> native stop(), synchronous:
1. Joins the DSP thread. It checks the stop flag every 5 ms and only makes non-blocking calls.
2. pause(): a channel send plus SetEvent. Does not block.
3. Drops the cpal stream: sends Terminate, SetEvent, joins the cpal thread. That thread's INFINITE wait includes the command event (cpal 0.15.3 stream.rs), so a device that stopped signalling does not hold it. It then calls IAudioClient::Stop.
- After a cpal error the thread has already exited, so there is no join.
- Expected: milliseconds. No timed wait on the path. Unbounded only if a WASAPI/driver call itself hangs; reading code cannot rule that out. No remedy added. If a live run shows over 0.5 s, the remedy is the SystemAudioCapture one (keep the old object, release it after Stop).
- Opening the new device (`new MicrophoneCapture`) is also synchronous on the main process: device enumeration plus stream build, two opens if the saved device is gone. Not measured. It recurs on each retry.
- The success line prints `(<n> ms)` = destroy + open + start, so a live drill gives the number. It is a healthy device, so it says nothing about a dead one.

## States covered (unit tests)
Healthy mic; stall after and before the first chunk; reopen throws repeatedly; start() reports an error; error, double error, error right after a reopen; disarm before and during the wait; re-arm during the wait; blocked (audio test) before and during the wait; PC sleep with a healthy and a dead mic; destroy of a running and an errored capture; late native callback; rate change on the archive track (48k -> 16k, old instance silent, gap padded).

## Not covered
- Nothing ran live: no app, no device, no real native module.
- main.ts wiring is pinned on source text only (no harness): the permission check, saved-then-default fallback, captureError on failure.
- The rate test copies main's swap steps (destroy, new instance, markGap) in the test; it does not execute main.ts.
- macOS: untested. The retry only reads the permission status and never prompts.
- The drill is armed only with Live mode on, the router flag on and the harness start (existing gates).
- Audio test: held off by the flag. A test left open (settings closed without stop) would hold recovery off.

## Concerns
- Log lines with device names remain elsewhere: the MicrophoneCapture wrapper (`Device ID: ...`, create failure) and Rust (`[Microphone] Device: ...`). Pre-existing. I removed the native error from the recovery's fallback warning; a failed default open can still print a native message.
- A mic that never delivers (e.g. no device all meeting) logs two or more lines every ~32 s until Stop.
- A sleep is recognised by the 1 s check running over 5 s late, so a main-process block over 5 s also restarts the silence clock.
- A missing saved device is retried first on every attempt, then default. Nothing switches back once it returns while the default mic is working.

## Round 1 (after M1-review.md)
Commits: 810c4a3e (the four MUST-FIX), then the no-mic fix (top of fix/mic-stall). Not pushed.

All four findings held; items 1-3 failed in a test before the fix.
1. A chunk during the 1.5 s wait cancels a stall restart. An error restart still runs.
2. After 3 attempts with no chunk: one per 120 s (about 31/h, was over 110/h). This replaces "about every 32 s" above; a returned mic can take up to 2 min.
3. startMeeting calls stopAudioTest() (source-text test).
4. The reopened mic's audio is pinned by a test that RUNS reopenMicrophone and setupMicRecoveryHandler.

Blocking, correcting "not measured" above: the reviewer measured getInputDevices() at 347-561 ms (plain node, healthy, 12 calls), so an attempt with a missing saved device costs about 0.4-0.6 s. The backoff limits how often; one attempt still blocks that long.

No-mic defect: the mic block in setupSystemAudioPipeline has its own try/catch (log + captureError('me')). Tests RUN the method bodies taken from main.ts (compiled with typescript, fakes injected): meeting start still creates the STT; reconfigureSttProvider still starts STT and system audio; the real MicRecovery then opens a mic once one exists. Reproduced failing before the fix.
- reconfigureSttProvider: had the hazard through the same method, fixed by it.
- startMeeting: same, including after reconfigureAudio failed both opens. Its other mic call, start(), reports by 'error' and does not throw.
- Not run: startMeeting as a whole (its arm() is pinned on source text).

Checks: 10 affected test files, 84 passed (--maxWorkers=2); electron tsc 6 errors (known). 3 deliberate breaks, all caught (archiveAudio removed, chunk cancelling an error restart, no backoff). NOT run: full suite, root tsc, anything live.

Concerns: a mic that delivers one chunk and then errors resets the backoff, so it is reopened about every 17 s for as long as it does that. A saved device that opens but never delivers is still retried forever without trying the default.
