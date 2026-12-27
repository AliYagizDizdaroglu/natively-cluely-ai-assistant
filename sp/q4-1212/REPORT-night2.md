# Night 2 report: 2026-12-13 (q4-1212)

**Verdict:** Qwen4 is a safe backup, and both branches are ready for your merge decision. With Qwen4 loaded, no score got worse. When Qwen4's answer was the one shown, it graded as well as Gemini's. The long-question rule moved exactly the 3 predicted items. Nothing is merged or pushed.

## What ran

| Step | Result | Before → After |
|---|---|---|
| 1 Smoke (Qwen4 + guard) | PASS 7/8 after 3 fixes (obs 6 = the known tray-quit item) | 3/8 → 7/8 |
| 2 F1: Qwen4 loaded, Gemini healthy | 47/47 answered; Qwen4 answered 0 (Gemini never failed) | in-app 42+41 → 42+44 of 47 (12-04 → F1) |
| 3 F2: + the long-question rule | fired on exactly RH05, RH07, RH09 | in-app 42+44 → 43+45, wrong 1 → 0 (F1 → F2) |
| 6 F3: Gemini-fail drill | Qwen4 answered 22/22, 0 empty | Qwen4-shown items 12/0/0 and 11/1/0 vs Gemini 16/0/0 and 15/1/0 |
| 4 Defect #3 (replay only) | a connective before "?" is no longer held | held over 2.5 s: 18 → 15 over 3 flights (RE16 only) |
| 7 Early read on llama.cpp (lab) | works | Qwen4 start 2,525 → 190 ms median |
| F4: guard again (noise repeat) | quota-degraded, so not a clean repeat | in-app 43+45 → 39+39, 1 wrong (RE14) |

Grades are by Opus with the frozen grader prompt, two in-app graders, shown as acceptable / weak / wrong. The noise band is about ±7.

## Details that matter

- **The fixes the smoke and flights needed** (all lab or launcher fixes, except the first):
  - **Resource-probe time limit, 5 → 15 s.** A cold PowerShell CIM query took 6.0 s, so the app refused Qwen4 at meeting start. Committed 03b9b48a; an Opus review approved it.
  - **Stale pid file.** The machine check now counts it only while its process is alive.
  - **wav:check needed the key.** The flight launchers now run it through the key wrapper.
  - **Native audio module missing in the guard worktree.** It's gitignored, so a new worktree doesn't get it. arm.cjs now checks it in both worktrees against MAIN's hash.
  - **Tracked debug log dirtied by every run.** It's restored after each run, before arming.
- **F1 RE11 "wrong"** was a 4-word Live stub. The full answer was appended under it 6 s later, but the export grades only the first shown text.
- **F2's long-question rule:**

  | Item | F1 first word | F2 first word |
  |---|---|---|
  | RH05 | 1.65 s (Live) | 2.75 s (+1.1 s) |
  | RH07 | 8.39 s (Live late) | 2.97 s |
  | RH09 | 3.27 s | 4.28 s |

  All three were acceptable in both flights.
- **F3, Qwen4 under drill:**
  - First word: p50 8.5 s on stalled turns (it waits out the 6 s start timer first), ~4.6 s on instant failures.
  - All 22 answers finished normally, 0 reasoning leaks. The answer guard passed 49 times with 0 catches.
  - On 10 drilled turns Gemini Live showed its own answer, so Qwen4's stayed hidden. Those 10 are ungraded.
- **F4 caveat:** Gemini 3.5-lite ran out of its 500-per-day free quota during the hour, so 3.1-lite answered 21 of 49 questions (F2: 0). The 3.5 bare arms are empty; 3.1 LOW is identical to F2 at 30/1/0. **Lesson:** at most 3 flights per quota day.
- **Defect #3** is on branch fix/gate-connective-question (9fe60ae3 + 264ed744). An Opus review approved it, and an end-to-end test confirms the question isn't sealed.

## Your decisions

1. **Merge** feat/local-llama-answer-guard and feat/router-length-guard. The plan is in MERGE-PLAN.md. The answer guard is ON by default; `NATIVELY_LOCAL_LLAMA` stays per-PC.
2. **Merge fix/gate-connective-question?** It saves 2.5 s on one item per flight, and has never run in the live app.
3. **Port the early read to the Qwen4 path?** About −2.3 s per backup answer. It's a feature, so it needs your yes first.
4. **Parked, apply before merge:** log "timed out after N ms" when the resource probe times out (review finding).

## Not shown

- The lowest free RAM and GPU memory during the flights: there is no sampler in the flight.
- The early read inside the running app, under Broadcast load, and its cost when Gemini wins.
- Defect #3 has never run in the live app.
- F4 doesn't give a clean noise band, because of the quota.
- Qwen4 quality rests on 12 graded shown answers, so the sample is small.
- 1 lost utterance per flight in F2 and F4 (the speech-to-text gate): not examined.
