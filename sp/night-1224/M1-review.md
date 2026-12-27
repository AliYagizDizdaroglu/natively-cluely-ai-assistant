# M1 review (fresh Opus): 98d574bd + c700d88e vs 171a57c6
Verdict: MUST-FIX (4 small items). The structure is right: one recovery path, armed and disarmed in the right places, no double mic found.

## Must-fix
1. micRecovery.ts:46 chunk(). A chunk that arrives during the 1.5 s wait does not cancel a stall restart, so a mic that is back is torn down. Probe: 16 s silence, then chunks again -> 1 restart, expected 0.
   Fix, end of chunk(): `if (this.wait && this.error === null) { clearTimeout(this.wait); this.wait = null; }` + a test. The error path keeps its restart.
2. micRecovery.ts:58 check(). Repeated synchronous reopen on the main process, no backoff: 112 attempts/h when open throws, 210/h when start() reports an error (fake timers).
   Measured cost: getInputDevices() on this PC, healthy, plain node, 12 calls: 347-561 ms, median about 400 ms. A named saved device that is missing runs the same full enumeration in resolve_input_device, then the default is tried (a default open is about 55-65 ms in tonight's logs). So about 0.4-0.6 s per attempt, at the brief's 0.5 s bar. The report's "not measured" hides this.
   Fix, before the silence test: `if (this.attempts >= 3 && now - this.lastAttemptAt < 120_000) return;` -> 31/h in both cases. Tried in a copy with fix 1: only the two tests that pin the old pace fail (micRecovery.test.ts, "keeps throwing" and "start that reports an error"); update their numbers. Price: after 3 failures a returned mic can take up to 2 min.
3. main.ts:2108 startMeeting. An audio test left running holds recovery off for the whole meeting, the error path included (base recovered there: a regression). Reachable by code: Settings > Audio is open in the launcher and a calendar notification starts the meeting; SettingsOverlay stops the test only on close or tab change.
   Fix: `this.stopAudioTest();` beside the disarm. Residual: a test opened during the meeting and left open still blocks (the brief asks for that).
4. main.micRecoveryWiring.test.ts:34. Deleting `this.archiveAudio('me', chunk)` from reopenMicrophone SURVIVES the 5 related test files: the mic would "come back" and record nothing. Fix: assert that line in the reopen test.

## Pre-existing, outside this diff, but serious (decide separately)
- main.ts:1560-1584 setupSystemAudioPipeline: with no openable mic, `new MicrophoneCapture()` throws before the STT is created and the catch swallows it, so googleSTT stays null: no transcript. Applies to a meeting start with no mic, and to an STT provider change after a failed reopen (microphoneCapture is null). Read from code, not run. Fix: own try/catch around the mic block.

## Note, no fix asked
- Reopen always tries the saved device first. If it still opens but never delivers, it is reopened forever and the default is never tried. The brief asked for the existing path; the mic does not come back in that case.
- Destroy on a dead device: the cpal wait includes the command event, so Terminate wakes it; agreed with the report. IAudioClient::Stop, Initialize or enumeration hanging in a driver is still unbounded on the main process.

## Checked, OK
- Silence gate: keepalive every 100 ms, so a muted mic that delivers zeros is not a stall. A mic that delivers nothing (or is refused by Windows privacy) is retried: item 2.
- Sleep and a main-process block over 5 s reset the clock; a slow start has 30 s; a tight error loop is spaced 15 s.
- Stop: disarm before the captures stop, inside the 250 ms grace window too. New start disarms. reconfigureAudio runs only before arm(). reconfigureSttProvider stops and starts in one synchronous run.
- Old instance: listeners removed, late callback ignored, native object stopped after an error. No duplicate listeners.
- Rate read per chunk from the new instance; markGap pads.
- Drill: returns at once without the env; refused when packaged. It takes seconds, not the brief's ms, like the existing drills.
- No excess code worth removing.

## Ran
- 24 affected test files, 482 passed. 15 mutants in a scratch copy: 14 killed, 1 survived (item 4). Worktree untouched, git status clean at c700d88e.

## Untested
- Everything live: a real reopen, its duration in Electron, a really dead device, sleep/wake, Bluetooth, Windows mic privacy, macOS.
- main.ts wiring is pinned on source text only. Full suite and tsc not rerun.

# Round 2: 810c4a3e + bed5d2e9
Verdict: MERGE OK (code). No new bugs found.
1. Chunk during the wait cancels a stall restart, not an error restart: fixed.
2. Backoff: 3 quick attempts, then one per 120 s; a chunk or a new meeting resets it: fixed.
3. startMeeting stops a leftover audio test; no-op otherwise: fixed.
4. The reopened mic's chunks reach the archive: now pinned by a test that runs the method.
5. No openable mic: the mic block has its own catch, so the interviewer STT is created and started at meeting start and at an STT provider change. microphoneCapture stays null, every later use is null-safe, and the real MicRecovery opens a mic once one exists.
Healthy meeting: the mic block's success path is the same code inside a try; recovery adds only a null check per chunk.

Ran in a scratch copy (deleted): 7 files, 73 passed; unmutated control 29/29; 7 mutants, all killed by failing assertions. A first run with --maxWorkers=2 alone ran NO tests (vitest rejects it on this PC: minThreads conflict) and was discarded; use --minWorkers=1 --maxWorkers=2. Worktree clean at bed5d2e9.

Accepted residuals: one attempt can still block about 0.4-0.6 s; a mic that sends a chunk then errors is reopened about every 17 s; a saved device that opens but never delivers never falls back to the default; an audio test opened mid-meeting and left open holds recovery off.

Untested: anything live (no-mic meeting with a real transcript, real reopen and its duration, dead device, sleep, Bluetooth, macOS); startMeeting as a whole (source text only); full suite and root tsc after these commits.
