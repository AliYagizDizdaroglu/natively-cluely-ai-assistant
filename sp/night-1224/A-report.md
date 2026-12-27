# Task A report: energyVad in steady noise

Status: DONE, with one concern (1) to decide before relying on it.
Commit: a9d57858 on fix/vad-noise-floor (2 files, not pushed). Not reviewed yet; not run live.

## Change
- New option `recentSec` (5). Once a ring of all frames of the last 5 s is full, floor = max(quiet-history p15, ring p2).
- Margin, -45 floor, hangover and timestamps unchanged. No off switch.
- Parity with `run(L,{w:5,p:.02,m:10})` from kinds.mjs: 0 of 200 random sequences differ (2230 reference transitions).

## Tests
- Before the fix: tests 1 and 2 failed (voice-off never came); guard 3 and the 7 existing tests passed.
- After: energyVad 10/10. interviewerTurn, turnDispatch, turnFeed, ChipDeduper files: 426 passed, 67 skipped.
- Full suite: 3099 passed, 81 skipped, 0 failed, exit 0.
- tsc --noEmit: clean. tsc -p electron: the 6 known errors.
- Mutant "no max() term": caught by tests 1 and 2.
- Mutant "no full condition": caught only by the existing "a gap shorter than the hangover" test.
- The full run and type checks used the code before a last comment-only edit; energyVad tests re-run after the commit.

## Concerns
1. Guard 3 depends on piece length. Pause-free -20/-28/-35 cycle, 30 s; early voice-offs, new code (old code: 0 on every shape):

| Piece length | Early voice-offs | First at |
|---|---|---|
| 40, 100, 120 ms | 0 | - |
| 140 ms | 59 | 6180 ms |
| 200 ms | 41 | 6000 ms |
| 240 ms | 35 | 6280 ms |
| -20/-28 only, 240 ms | 1 (never recovers) | 5900 ms |
| -20/-28/-20/-35, 240 ms | 0 | - |

   - The committed test uses 100 ms pieces.
   - With -35 as the ring's p2, the threshold sits above -28, so -28 and -35 together make a quiet stretch of 280 ms or more (hangover 250).
   - With -20/-28 only, the 8 dB spread is under the 10 dB margin, so it all reads as noise.
   - Constants were not tuned. Real speech was not measured here.
2. As expected: a constant-level sine longer than 5 s now reads as noise (stated in the code and test comments).
3. Steady noise takes up to about 5 s to be learned, so voice-off arrives that late.
4. Test count differs from the brief's baseline (3207+ pass / 10 fails; here 3099 pass / 0 fail). Test names were not compared with base.

## Follow-up after A-review.md (M2): tests only
Commit: efe581be (new, not pushed). energyVad.ts changes one comment only; esbuild output is identical to a9d57858.
3 tests added (13 total); guard 3's name now states its 100 ms limit. M1, L1 and L3 are not addressed; a live run with steady noise is still needed before merge.

| Mutant (run in a scratch copy) | Killed by |
|---|---|
| no max() term | noise t=0; mid-stream; A; B |
| no full condition | B; hangover gap |
| 15th percentile | A; S1Q02 clip |
| 50th percentile | A; guard 3; S1Q02 clip |
| 11.9 s window | noise t=0; A; B |
| ring of loud frames only | A; guard 3; S1Q02 clip |
| 5th percentile | A |
| 0th percentile | A |
| 2 s window | A; B |
| 10 s window | A; B |
| judged frame added first | A; B |
| quiet floor dropped once full | C |

A = "pins the 5 s window and the 2nd percentile" (voice-off at onset + 4.9 s). B = "pins that the ring must be full..." (stamp 5000). C = "pins that the quiet-history floor still applies".
None is equivalent. The S1Q02 test is skipped where the clip is absent; every mutant it catches is also caught by A.

Full suite with NATIVELY_RUNS_DIR: 3214 passed, 10 skipped, 0 failed (3211 + 3). tsc --noEmit clean; tsc -p electron: 6 known errors.
Correction to the first report: there are no known failing tests; its lower count came from the missing recorded runs.
