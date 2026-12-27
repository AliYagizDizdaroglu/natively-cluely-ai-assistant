# M1 brief: a microphone that goes quiet without an error is brought back
Worktree C:\Users\sotka\natively-wt\live4-router, branch fix/mic-stall (from 171a57c6 = MAIN). Work only there.

## Evidence
- The mic feeds ONLY the interview recording (main.ts archiveAudio('me')), not STT or answers. A healthy mic sends ~9 chunks/s even in a silent room (measured 2026-12-24).
- An error from the native mic already triggers setupMicRecoveryHandler (destroy, 1.5 s, reopen saved device, else default). Works by code; never seen in a kept log.
- cpal 0.15.3 stream.rs:238 waits INFINITE on the device event. A device that dies without signalling it raises no error, so that recovery never runs. The recording dot turns red after 15 s (InterviewArchive MIC_STALL_MS), but nothing restarts the mic.
- If both reopen attempts fail (no mic for a moment), microphoneCapture is left null/dead for the rest of the meeting; after 3 attempts recovery stops for good.
- NOT a defect: a change of the default mic. The old mic keeps working. Do not follow default changes.

## Build (test first, minimum code, two commits)
Commit 1: a fault drill in the existing NATIVELY_FAULT_DRILL mechanism, `mic-stall@<ms>`: that long after the meeting's mic starts, the CURRENT mic instance goes silent for good (chunks dropped, no error); a new instance is unaffected. Off unless the env asks for it. No behaviour change otherwise.
Commit 2: while a meeting runs and the mic is meant to be on, no mic chunk for 15 s (30 s before the first chunk; reuse the archive's constants, one source of truth) -> run the EXISTING recovery path (one shared function, not a copy). Works whether or not the interview archive is on. A recovery that fails is retried at a steady slow pace for as long as the meeting lasts (stall or error, no permanent give-up, no tight loop, at most one in progress). Never after Stop/meeting end, never during reconfigureAudio, an audio test, or a wait in progress. A PC sleep must not cause a double restart. macOS permission denied must not cause endless prompts.
- Sample rate of a new device can differ: the archive track takes the rate per chunk; prove by test that no old-rate chunk is written as new-rate and the gap is padded (markGap('me') if needed).
- Look at how long native mic stop/destroy can block the main process on a dead device (lib.rs, microphone.rs, cpal Stream Drop) and say so in the report. Answers are streaming at that moment: a block over ~0.5 s needs a remedy.
- Log lines: `[MicRecovery] no microphone audio for <n> s -> restarting`, plus the existing ones. No device names.

## Rules
Never read .env/credentials. Never git add -A or stash. No app runs, no sound, no device changes (the coordinator tests live). Affected tests while working; at the end the full suite once with root tsc and electron tsc in parallel (NATIVELY_RUNS_DIR=C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.runs; root 0 errors, electron 6 known). No subagents.
Local commits, trailer "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>". No push. Report to M1-report.md beside this brief: files, states covered / not covered, numbers.
