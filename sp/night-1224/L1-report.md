# L1 report: system-sound capture follows the output device

Status: built and committed locally, not pushed, NOT verified live.
Commit: 1f20926b on fix/output-follow (from 467cf94e).

## Files
- src/hooks/useOutputDeviceWatch.ts (new): overlay window compares outputs on 'devicechange', 1 s debounce, reports 'default' or 'outputs'. Default = groupId + label (two outputs of one container share a groupId).
- src/App.tsx: runs the watch in the overlay window only.
- electron/preload.ts, src/types/electron.d.ts, electron/ipcHandlers.ts: IPC `audio:output-devices-changed`.
- electron/audio/outputFollow.ts (new): armed/disarmed, chosen-device presence, deferral to a pending recovery, the log line.
- electron/main.ts: arm after capture start; disarm at Stop and at a new start; `restartSystemCapture()` shared with the error recovery.
- electron/audio/SystemAudioCapture.ts: `restart()`; rate change announced before the first chunk; stale callbacks dropped.
- Tests: useOutputDeviceWatch.test.ts, outputFollow.test.ts, SystemAudioCapture.restart.test.ts, main.outputFollowWiring.test.ts.

## Rule decisions (please check)
- Following the default, an outputs-only change (e.g. a monitor is plugged in, default unchanged) does NOT restart.
- Saved id 'default' or 'sck' counts as no explicit choice.
- A change during a pending error recovery is left to that recovery's restart. Its log line ends "-> left to the pending recovery restart".
- The device path never touches the recovery attempt counter. It also revives a capture whose 3 attempts are used up.

## Found and fixed on the way
- Sample rate: the 1 s poll did re-arm, but any getSampleRate() call (every chunk's tees) updated the remembered rate first, so 'sample_rate_changed' could never fire after a restart and STT would keep the old rate. Proven by mutant: without the announce-before-chunk line the test fails.
- The error recovery restarted the capture even if the meeting ended during its 1.5 s delay.
- After a stream error, stop() was a no-op, so start() would hit "Capture already running".

## Tests
- Full suite: 231 files passed, 1 skipped; 3413 tests passed, 10 skipped.
- New tests failed first (4 files, code missing).
- Mutants: removing the announce line or the generation gate each fails exactly 1 test.
- tsc root 0 errors; electron 6 known errors.

## Covered by behaviour tests
Debounce; default change (also same groupId); outputs-only; webcam/mic/communications-only = no report; cleanup; not armed / disarmed; chosen present, gone, back, absent from the start; pending recovery; rate change before first chunk and from the poll; stale data and error callbacks; restart after a stream error.

## Not covered
- No app run, no device switch, no sound. Coordinator's live test needed: switch the default in a meeting, then check the log line, the new rate line and a transcript; unplug/replug a chosen device; press Stop right after a switch.
- main.ts wiring (arm/disarm, restartSystemCapture, voice-segment close, recovery) is pinned on source text only.
- The overlay's real enumerateDevices inside the built app; only the l1 spike saw the event.
- macOS.

## Concerns
- Main-thread stall: native stop() joins the WASAPI thread, which can sit in a 3000 ms event wait when loopback is silent. A restart may freeze main for up to ~3 s (existing behaviour for Stop and recovery; needs a native change to fix).
- Archive: a restart gap under 2 s is padded only at the next silent chunk (existing rule), so interviewer.wav can be early by that gap until the next pause.
- A chosen device unplugged and replugged within the 1 s debounce reports nothing and the capture stays dead.
- A RestSTT-type provider: the restart flushes its buffer first (old rate). Not exercised live.
- Settings changes of the output device mid-meeting still apply only at the next meeting (unchanged).
- Mic has the same gap: a microphone stream stays on the device it was opened on, and nothing restarts it on a default input change (only on a stream error). Not fixed. Not tested on a real device.
- Commit trailer is "Claude Sonnet 5.6", not the brief's "Claude Opus 5.6": Sonnet wrote it.
- Opus review of the diff is still owed.

## Round 1 (after L1-review.md)
Commit: 50ff652d on fix/output-follow, on top of 1f20926b. Not pushed, not run live. All findings held; none rejected.

- M1: restart() starts a new native object at once. Old ones stay referenced in a module-wide list, are generation-gated, and are not stopped during a meeting.
- M2: the watch snapshots on every devicechange. A default or output that left and returned reports `replug`, which restarts even with a present chosen device.
- M3: `markGap()` (writer, InterviewArchive) is called from restartSystemCapture.
- M4: OutputFollow resets the recovery budget before a restart, also when it defers to a pending recovery.
- S1: fixed (9 lines): RestSTT converts buffered audio to the new rate in setSampleRate (nearest sample).
- S2: speech-ended callback is generation-gated.
- S3: both surviving mutants are now pinned.

### How long Stop can block with N old captures held
- Stop itself: unchanged. Only the current capture is stopped, up to about 3 s (about 8 s if it is still opening: 5 s init timeout + 3 s). N does not count.
- Afterwards: old captures are stopped one per 2 s, the first 2 s after Stop. Each can freeze main up to about 3 s. Total up to N x 3 s, never in one piece (the event loop runs 2 s between them).
- Any capture that starts (new meeting) puts the release off until its own Stop, so none happens during a meeting. A STT-provider change mid-meeting (stop + start) does not release either.
- Not bounded in total: N = number of restarts since the last release. Signalling them all at once needs a native change.

### Tests
- New tests failed first (12).
- Full suite: 231 files passed, 1 skipped; 3425 tests passed, 10 skipped. tsc root 0, electron 6 known.
- Mutants, each fails 1 test: no markGap flag, one handler without setSampleRate, no notifyVoice(false), ungated speech-ended.

### Concerns
- Old captures keep their threads until release (CPU, and unknown effect on a Bluetooth headset).
- Quit before the release has finished: the native Drop may join them at exit and delay the quit. Not tested.
- A new object reports 48000 until its stream opens. If opening takes over 1 s, the rate poll may announce 48000 first and the real rate with the first chunk: one needless STT socket restart, no wrong-rate audio.
- The replug-kills-the-stream premise is inferred from windows.rs, not observed.
- Still untested live: everything in "Not covered" above, plus Stop time with held captures.
- M1, M3 wiring and M4 wiring in main.ts are pinned on source text only.
