# Fix day 2026-11-19: report

**Verdict: the reflight was the best in-app result on this roster so far, 46 of 47 acceptable and 0 wrong (11-17: 43/3/1).** Two caveats:
- **Speed got worse because of Gemini, not the fixes.** Time to first answer token (TTFT) p90 was 14.9 s (11-17: 7.0 s). The bare model arm, which runs none of today's code, slowed the same way, and Gemini returned 503 "high demand" errors.
- **Fix A never fired.** No answer stream died mid-answer this hour, so fix A is still proven only by the probe on the built code.

Commits on MAIN's branch `fix/coding-style-suffix-all-gemini`. None of them are pushed.
- `53134341`: fixes A, B, F and G1. This was a fast-forward from 063c7712: 24 files, +811/−25.
- `b2808b66`: the 11-17 pass record and its INDEX row.
- `b164843a`: today's pass record, with a correction note, and its INDEX row.

## Reflight (run 2026-11-19T13-08-08-b1-final, 15:30 TST, @b2808b66)

The flight is descriptive: same settings as 11-17 (Qwen shadow ON, Haiku OFF, turn revive ON). Grading used 7 Opus 5.5 graders, one at a time, with the frozen grader prompt. The memory check read ABSENT in all 7 transcripts.

| | 11-19 | 11-17 |
|---|---|---|
| In-app (acceptable/weak/wrong of 47) | **46/1/0**: weak RH09; both graders identical | 43/3/1: EF01 wrong (stream died) |
| Mains / follow-ups | 30/31 · 16/16 | 29/31 · 14/16 |
| Heard / dispatched / delivered | 47 / 47 / 47 | 47 / 47 / 46 |
| Doubles · race losses · unclaimed | 0 · 0 · 0 | 0 · 0 · 0 (under the corrected F scorer) |
| TTFT p90 | 14.9 s | 7.0 s |
| Hedge win time p50 / p90 | 5.1 s / 12.9 s | 3.6 s / 6.4 s |
| Bare 3.5-lite HIGH TTFT p50 / p90 (no fix code) | 7.3 s / 11.9 s | 3.9 s / 9.4 s |
| Bare 3.5-lite HIGH (of 31) | 27/3/1 (wrong RE18) | 27/4/0 |
| Bare 3.1-lite LOW (of 31) | 27/4/0 | 30/1/0 |
| Captured-high (of 43) | 40/3/0 | 41/2/0 |
| Router: easy shown by Live · hard · late | 21 · 16 · 12 | 19 · 14 · 14 |

- The in-app arm beat its own bare arms on the same hour (30/31 mains vs 27/31). The bare arms can swing ±3 between two days.
- One flight cannot separate the effect of the fixes from sampling noise. The +3 is descriptive, not a measured effect.

## The fixes

- **A: re-ask when the winning stream dies mid-answer** (the EF01 failure on 11-17).
  - Built test-first. Branch review by a fresh Opus reviewer: APPROVED with 0 critical, 0 important, 3 minor findings.
  - Live probe on the built module:
    - behavioral question: PASS (the old build gave no answer; the new build replaced the half answer with a 57-word one);
    - technical question: 2 FAILs, then a PASS on re-run (re-ask first token at 5.1 s).
  - The two FAILs were Gemini being slow. A direct timing probe of the same request answered in 2.9–3.8 s. Both times the fix fell back cleanly, exactly as before.
  - **In the flight: 0 re-asks.** No stream died, so A did not fire.
  - Exercised only in unit tests, never live: the IPC to the renderer, the router arbiter and the renderer's in-place bubble replacement.
- **B: log why the hedge's front leg failed.**
  - Smoke: 8 of 8 front failures carried a reason. Flight: 2 of 2 (both 503 "high demand"). On 11-17, 8 of 10 had no reason.
- **F: scorer fix.** On 11-17, the one-word follow-up RH02 ("Why that one?") claimed RH15's answer, which produced a false double and a false race loss.
  - Re-scored, 11-17 now reads 0 doubles and 0 race losses.
  - Across the runs since 10-06: doubles 65→46, race losses 45→30. The real EF06 double and the real race losses are still counted.
- **G1:** the test count pin no longer grows with new data. Full suite 1647 passed, 0 failed; tsc root 0 errors, electron 6 (the same 6 as before).

## New findings today (not fixed)

1. **A question can be lost to a late detector result.** In the smoke, EF06 ("What's the downside?") was never answered.
   - The Live ear's copy was dropped as a fragment when the turn closed its gate.
   - The Groq detector took 3.5 s, so its copy arrived 335 ms after the gate.
   - Nothing was dispatched; the turn closed with no answer.
   - Today's code does not touch this logic. The 11-10 smoke caught the same question only because Groq was faster that day.
   - Candidate fix: a detector result that arrives after a gate that dispatched nothing should reopen dispatch.
2. **The judge export can pair a late answer with the wrong question.** RH20 failed on both hedge legs (503), and its fallback answer came 25.9 s after dispatch, after RE19 had been dispatched.
   - The export gave RH20's answer to RE19 and marked RH20 "no answer".
   - I graded a corrected pairs file instead. The script refuses unless the export is in exactly that wrong state.
   - The committed judge merge still reads 45/1/1; the pass record carries a correction note.
   - Candidate fix: the export should pair by turn id, not by "first answer line after the dispatch".
3. **RH20 also shows that a double 503 costs about 26 s**: about 19 s until both legs fail, then the fallback runs the whole hedge again. The hedge has no upper bound when Gemini is overloaded (also seen on r4).

## Router late (C, read-only)

- The router has 2 s (DECIDE_MS) to give its first word; after that, the pipeline answer is shown. Late counts per flight: 10 / 7 / 12 / 15 / 14 since 10-13, and 12 today.
- Cost: about 4 turns per flight show the pipeline answer instead of a ready Live answer. No answer is lost.
- Lever, not built: DECIDE_MS 3000 would catch 8 of 11-17's 14 late turns, but it holds the pipeline answer up to +1 s. It needs a replay of recorded router timings first.

## Qwen

| Answers graded | Raw (acceptable/weak/wrong) | After the app's own filters |
|---|---|---|
| 11-17 (46) | 15/30/1 | 39/7/0 |
| 11-19 (46) | 13/31/2 | 42/3/1 (wrong EF06) |

- Raw Qwen output loses almost entirely on delivery (markdown and cue format).
- After the app's filter chain, Qwen sits close to in-app quality: 42 vs 46 today. No model calls were needed for the cleanup.
- As an offline backup leg it looks viable on content. Its speed was not judged here: about 2–4 s TTFT warm, and the model needs about 33 s to load cold.

## Not done / residual risks

- **D** (the "say commands in words" prompt rule) is deferred. With Gemini overloaded, a captured-prompt replay today would mix 503 failures into the measurement. It is planned for the next quiet day, for a later flight.
- Three parked minor findings from the branch review:
  - M1: the re-ask stream is left open if the engine stops on the restart marker (bounded).
  - M2: a finished answer whose stream dies is rewritten 3–8 s later; a failed re-ask adds up to about 8 s.
  - M3: if the answer queue releases during a re-ask, the screen shows the partial answer and no full-answer log line is written.
- Out of scope: the behavioral redirect drops the profile prompt.
- **My process error:** the 15:00 start was missed. A trial run I made while the Qwen warm task was still running left an error log behind, the precheck refused because of it, and the flight moved to 15:30. Fixed, and the lesson is in the ledger.
- Discord and Spotify were left open during the smoke and the flight. The flight showed 0 unclaimed detections; the smoke's unclaimed count was not checked.
- The F scorer's corrected history is computed, but old pass records were not rewritten.
- Usage at 16:50: 5-hour window 34%, weekly 32%. Gemini calls today: the flight, three bare arms and about 13 probe calls.
