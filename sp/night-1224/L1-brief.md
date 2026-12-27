# L1 brief: system-sound capture must follow a change of the output device mid-meeting
Worktree C:\Users\sotka\natively-wt\live4-router, branch fix/output-follow (from 467cf94e). Work only there.

## Proven (l1/app/main.cjs, l1/detect/main.cjs, real devices)
- Capture opened on the default output, default then switched: OLD capture gets 0 bytes and 0 errors, a NEW one hears the clip (rms 7540). So the interviewer's side dies silently.
- stop() + start() on the same native object picks up the new default (rms 7504). No native change is needed or wanted.
- In an Electron renderer `navigator.mediaDevices` 'devicechange' fires ~0.15 s after the switch, with no event during 5 quiet seconds; the enumerated audiooutput with deviceId 'default' changes its groupId.

## Build (test first, minimum code)
1. ONE renderer window (one that exists for the whole meeting) reports a real change of the default output (or of the set of outputs) to main over a new IPC. Debounce bursts (~1 s). Unchanged default + unchanged outputs = no report (plugging in a webcam or mic must not restart anything).
2. Main, only while a meeting runs and capture is on: restart system capture (stop + start) once per change.
   - The user explicitly chose an output (saved id) and it is still present: a default change must NOT restart. Chosen device gone: restart (native falls back to the default). Chosen device back: restart onto it. Renderer deviceIds are hashed and differ from native ids; use native getOutputDevices() in main for presence.
   - Must not collide with setupAudioRecoveryHandler, reconfigureAudio, a Stop, or a meeting end during the delay. Reuse the existing recovery lock/path when it fits, but a device change must not eat its failure budget.
   - Sample rate can differ on the new device: STT, energyVad/router feeds, the archive writer and pre-roll must all get the new rate (see 'sample_rate_changed' and the first-chunk rate sync; check that the latter re-arms on restart, since the poll waits 1 s). Wrong-rate audio is a silent corruption: prove it by test.
   - Archive timeline: the gap is padded like any other gap; interviewer.wav stays aligned.
   - One log line `[AudioRecovery] output device changed (<reason>) -> capture restarted`, no device names in it.
3. Do not touch mic handling. If the mic has the same gap, report it, do not fix.

## Rules
Never read .env/credentials. Never git add -A or stash. No app runs, no sound, no device switching (the coordinator does live tests). Run affected tests while working; full suite once at the end with NATIVELY_RUNS_DIR=C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.runs; tsc root 0 errors, electron tsc 6 known errors. No subagents.
Commit locally with trailer "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>". No push. Report to L1-report.md beside this brief: files, states covered / not covered, test numbers.
