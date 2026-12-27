# q4-1210 night report: `-lm none`, the local Q2 backup with an answer guard, Q2 vs 3.5-lite

**Verdict.**
- The local backup works in the real app. The guard catches the planted meta-answer without slowing clean answers.
- With the guard, Q2_K_XL is wrong **3 per 126** against 3.5-lite's **1**, and acceptable **94.5** against **104**. Both gaps are inside tonight's noise band.
- Q2 starts answering 2.5 times faster.
- `-lm none` fixes the RAM problem in normal use. It is still unproven when another app already holds most of the memory.
- The registered step 1 verdict is **INCONCLUSIVE**, so the app's load setting was **not** switched.
- No flight was flown.

## What ran (all WoW-free, Broadcast eye contact on, camera page live at 26-27 fps)

| Step | Result |
|---|---|
| Step 1 RAM test (app + camera page) | INCONCLUSIVE (rule: "no latency reference usable") |
| Smoke in the real app | 7/8 PASS; observation 6 (graceful quit) NOT RUN, no unattended trigger exists |
| Step 3: Q2 + guard ×2 vs 3.5-lite HIGH ×1, 126 questions each | complete: 378/378 answers, 0 holes |
| Blind Opus grading (pinned, one grader at a time) + tally | done |
| Flight | not flown (reason below) |

## Step 1: memory (the user's question from 12-09)

| Arm | Free RAM min | Commit max | Result |
|---|---|---|---|
| Default load (today's app setting), app + camera | **510 MB** | 78% | safety stop after 1 of 60 answers |
| `-lm none`, app + camera idle | **9,870 MB** (p10 10,148) | 81% | **60/60**, headroom 11.4 GB, no pagefile growth, VRAM peak 14.3 GB |
| `-lm none`, another app holding memory (commit at 93.5% before the load) | 12.3 GB | **99.3%** | safety stop during the load; Windows grew the pagefile by **10.8 GB** (stays until reboot) |

- **Why INCONCLUSIVE:**
  - The latency rule compares `-lm none` against the default arm, which stopped after 1 answer.
  - The fallback reference (12-09) is registered only for "default arm skipped because of WoW".
  - I did not amend it after seeing the data. So `LLAMA_LOAD_MODE_NONE` stays off, as registered.
- **For context only, not the verdict:** `-lm none` answered slower than the 12-09 reference. First word p50 was 2,090 ms against 1,723, and p90 3,854 against 2,881. It would likely have missed the latency band.
- **What it means:** with the default setting, a 35B backup can push the machine to ~0.5 GB free. With `-lm none`, normal use is safe. If a big app already holds ~90% of commit, the load itself fails at 99%.

## Smoke in the real app (branch `feat/local-llama-answer-guard` @ f9491121)

| # | Observation | Result |
|---|---|---|
| 1 | Flags reach the process; guard-off control answers | PASS (12 control answers, 0 guard lines) |
| 2 | The app spawns the real server: spawned, ready, warm | PASS (ready 61 s, warm 20 s, VRAM 919 to 14,316 MiB; smoke 2: 42 s / 18.5 s) |
| 3 | Local Q2 answer through the guard (Gemini failure drilled) | PASS: won by qwen-local, first token **4.5 s** (limit 8.3 s; smoke 2: 6.6 s), guard pass |
| 4 | Real Gemini answers through the guard | PASS: 5 answers, held **0 chars** each |
| 5 | Planted "The interviewer is asking…" answer | PASS: trip `meta_subject`, then retry, then pass |
| 6 | Meeting end/quit removes the server | **NOT RUN**: the app has no non-UI quit; a window close only hides (WindowHelper.ts:356/419) |
| 7 | Flag OFF: no server ever | PASS (0 sightings) |
| 8 | Hard kill of the app: watchdog removes the server | PASS: gone in **328 ms** (limit 5 s); nothing left after a stop |

## Step 3: Q2 + guard vs 3.5-lite HIGH (same 126 questions, same grader batch)

| Arm | Wrong | Acceptable | Weak | First word p50 / p90 / max |
|---|---|---|---|---|
| Q2_K_XL + guard, run 1 | 4 | 95 | 27 | 1,346 / 3,173 / 4,108 ms |
| Q2_K_XL + guard, run 2 | 2 | 94 | 30 | 1,423 / 3,332 / 4,142 ms |
| **Q2 mean** | **3** | **94.5** | 28.5 | ~1.4 s / 3.3 s / 4.1 s |
| 3.5-lite HIGH | 1 | 104 | 21 | 3,405 / 4,493 / **48,853** ms |

- **Guard:**
  - **7 trips in 252 Q2 answers**, all "the user/interviewer is asking…"; 2 were retried and 5 stripped. 0 trips on Gemini.
  - The wait it adds to clean answers: p50 0, p90 46, max 165 ms.
  - 0 answers lost to the guard.
- No question was wrong in both Q2 runs; 3.5-lite's one wrong answer was R02F.
- **Noise (registered):** a wrong-answer difference under about 5, or an acceptable difference under about 12–20, can't be told apart tonight. Both gaps are inside that band: wrong 3 vs 1, acceptable 94.5 vs 104.
- **Against 12-09** (different grader batch, so a rough read only): Q2 was then ~5 wrong per run against 3.5-lite's 0. Tonight it is 3 against 1 with the guard. This is consistent with the guard removing the planning-text leaks, but it doesn't prove it.

## Hardships and the path I chose

1. **The lab tool couldn't find the app.**
   - The branch app's main process runs the main project's Electron; only its child windows name the branch.
   - Fixed the matching test-first. The live check found the app, Broadcast, Chrome and Claude.
2. **The machine was too busy to measure** right after launch. The overlap check refused, I waited 3 quiet minutes, and the rerun passed.
3. **Two harness bugs voided the first full step 1 run.** Both were reproduced live, fixed test-first, and approved by an Opus review before I reran step 1 from scratch:
   - The camera check took its timestamp before ~5 s of probes, so a newer heartbeat had a negative age and read as stale.
   - Synchronous process probes froze the tool for 10.2 s, so its own memory reader looked dead and the safety rule stopped the unit. After making them asynchronous, the freeze was under 2 s.
4. **The built-in browser blocks camera access**, so the video-call stand-in ran in a separate Chrome window with a throwaway profile.
5. **Smoke 1 failed 1/8.**
   - The branch folder had no built native audio module (an ignored build artifact), so the app heard nothing. I copied it from the whole-turn worktree; the source is identical, 15 files hashed.
   - A check-script bug counted the "backup off" line as a spawn.
6. **Smoke 2 failed 5/8.**
   - I recorded the process tree around every stop. That showed the app's stop did remove our server.
   - The extra "llama-server" was **Ollama's own runner**, which has the same file name.
   - The kill timing included an extra 1.5 s process query.
   - I fixed only the instruments; the thresholds stayed. The arming check was updated and still catches breakage.
7. **Smoke 3: 7/8.** Observation 6 needs a human click.
8. **Ollama's runner and the app's rotated log** (`natively_debug.log.1` is a tracked file in the repo) both tripped launch guards. I saved a copy of the log and restored it each time.
9. **No flight.** Step 1 left the app on its default load setting, the one that drove free RAM to 510 MB tonight. An hour in-app with the backup on would run in that state, and the app has no memory stop of its own. That isn't "everything works fine".
10. **My slip.** I chained the step 3 launch behind the machine check without waiting for its result. It had failed on a leftover app pid file whose process was gone. Step 3 uses its own port and pid file, so the run is unaffected. Logged.

## Your decisions (morning)

1. **Switch the app to `-lm none`?**
   - The rule says INCONCLUSIVE, but the memory evidence is clear (9.9 GB free vs 0.5 GB).
   - The price is a slightly slower first word, and the load fails if another app already holds ~90% of commit.
   - My recommendation: switch, plus a check before loading that skips the backup when commit is already above ~80%. That check is new code and needs your OK.
2. **Merge `feat/local-llama-answer-guard`?**
   - The guard worked live, with 0 lost answers and at most 165 ms of waiting.
   - The backup worked live in the app.
   - The watchdog removes the server after a hard kill.
3. **Observation 6:** start a meeting with the backup on, then use the tray's Quit. Afterwards, Task Manager should show no `llama-server.exe`. One click.
4. **Guard scope:** typed and screenshot answers are still uncovered.
5. **Q2 vs 3.5-lite:** inside the noise tonight. Q2 is the faster first word, and 3.5-lite is somewhat more often acceptable.

## Not shown

- **The graceful quit / meeting-end release** (observation 6). It's covered only by unit tests.
- **`-lm none` under real memory pressure:** the hog-driven pressure test was "untested: safety stop".
- **Long sessions:** step 3 is a lab replay of 126 questions, not an hour in the app. No flight was flown.
- **Answer content:** guard strips were judged by the grader only. No answer text was read or printed, by rule.
- **Noise:** one 3.5-lite run and two Q2 runs; the differences are inside the noise band.
- **The pagefile** grew 10.8 GB during the pressure test and stays that size until reboot.
- **Records:** files are in `natively-lab/sp/q4-1210/`: LEDGER.md, night/TALLY.txt, night/out/, launch/out/smoke-*. The voided step 1 run is in night/out/void-0624.
