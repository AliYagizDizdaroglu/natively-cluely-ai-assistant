# qt-thinking: Qwen4 thinking levels, an exploratory test (PLAN, not started)

Added 2026-12-15 at the user's request. **Do not start until the user says go.** It runs after the n4-1215 smoke and flights, or before them if the user says so.

## Why
- Qwen4 (GSQ Q2_K_XL, llama.cpp b13016) has only ever run with thinking OFF (`enable_thinking: false, reasoning_effort: 'off'`, llamaServer.ts LLAMA_SAMPLING). The model card's default is "high".
- The only thinking data comes from the older Qwen3.8-27B under Ollama (11-11):
  - off: 35/5/3, and 38/5/0 on a second run (noise 3).
  - "low": 39/4/0, but first word p50 10.4 s, p90 31.4 s.
  - 64-token cap: 35/8/0, p90 6.6 s.
  - Thinking also made answers longer and the cues worse.
- Qwen4 is about 3x faster: first word about 1.0 s against 3.1 s, and only about 3B parameters are active per token. Spare thinking time inside the 8.3 s slot may now pay off.
- User priorities: **speed is important**; show **how much the quality differs**; explore **routing harder questions to higher thinking**.

## Decided by the user
- 2026-12-15: **2-3 s of extra wait is acceptable on HARD questions.** So a hard-question level passes speed when its first-word p90 is at most the OFF p90 + 3 s. Easy questions and follow-ups keep the OFF speed budget.

## Questions to answer (key points to discover)
1. **Quality per level:** for off, low, medium, high and token caps, the good/weak/wrong counts with a noise band. Broken down by class:
   - RH (20 hard),
   - RE (20 easy),
   - EF (7 follow-ups),
   - plus coding and screenshot prompts if captured.
2. **Speed per level:**
   - First spoken word p50/p90/max.
   - Thinking tokens p50/p90/max.
   - Tokens per second while thinking and while answering.
   - Total time to the end of the answer.
   - How many prompts exceed the 8.3 s slot, and the 20 s and 30 s marks.
   - Thermal state, logged with each prompt.
3. **Shape:** answer words (p50/p90), cue presence and cue quality, offers-block leaks, guard trips, thinking text leaking into the spoken answer (the q4-1210 "The user is asking..." class), empty answers, hangs and runaway thinking.
4. **Does the effort setting actually work** on llama.cpp b13016 with this template? Are thinking tokens monotonic across off < low < medium < high? Does `reasoning_effort` work on its own, or only together with `enable_thinking`? Does a token cap (`thinking_budget` / `reasoning_budget`, or our own abort plus closing line) work?
5. **Prompt cache with thinking on:** do the cached prefix tokens stay as high as with thinking off (the cue-rule cache-miss lesson, 12-14)? Is the per-prompt cost in RAM and VRAM the same?
6. **Routing value:**
   - If hard questions went to level X and the rest stayed off, what would quality and speed be? This is a simulation from the same runs, with no new calls.
   - With the router's real hard label and with the roster label, measure both: the router misroutes some of them (r1: HARD misrouted 4/27).
   - Also look at the oracle ceiling: the best level per question.
7. **Other uses than live answers** (exploratory, no extra runs unless cheap):
   - A slower "deep answer" on request.
   - Post-interview review and records.
   - The coding and screenshot path, where waiting is more acceptable.
   - Repairing a weak first answer.
8. **Sampling:** the card's thinking sampling (temp 0.6–1.0, top_p 0.95, top_k 20) against our non-thinking sampling with thinking on. Only for the best level, to keep the run count down.

## Arms (draft; the pre-registration freezes them)
| Arm | Settings | Purpose |
|---|---|---|
| OFF-a | current app settings | baseline |
| OFF-b | same, second pass | noise control (off vs off) |
| LOW | thinking on, effort low, card thinking sampling | |
| MED | effort medium | |
| HIGH | effort high (with a hard wall-clock cap, e.g. 60 s, so the night cannot stall) | quality ceiling |
| CAP-64 / CAP-192 / CAP-512 | thinking on with a token budget (server option if it works, otherwise our abort) | speed–quality curve |
| LOW-ns | effort low with our non-thinking sampling | sampling question (Q8) |

- Prompts: the 47 captured live40 prompts (7 EF + 20 RE + 20 RH), from the newest flight with a clean capture (n4-flight tonight, or F2 of 12-13). Add the screenshot and coding captures if present.
- Replay: the q4-1210 night harness. NAT mode, the app's spoken-answer chain (app-chain.mjs, already fixed for the line filter), one retry, warm-up, `--cool-to 75` between prompts (heat halves the speed). A cold-load measurement is taken once.
- Order: interleave the arms per prompt (rotating start) so heat and drift do not favour one arm.
- Cost: about 9 arms x 47 prompts = 423 local calls; HIGH dominates the time. Estimate 3–5 h with cooling; the PREREG must compute it from a small timing probe first.

## Grading
- Opus, one grader at a time, `--setting-sources project,local`, the frozen grader prompt the flights use, blind arm labels, paired by id.
- Two graders on OFF-a, LOW and the best capped arm; one grader on the others.
- Quality is read against the OFF-a vs OFF-b band. A level "differs" only beyond that band.
- Cues are graded too (rule: grade a feature's own output).

## Gates and safety (same as every llama run)
- Quiet-PC gate (WoW absent, audio quiet).
- Commit check: used + 18,400 MB < 90% of the limit, re-checked between arms.
- Broadcast up first.
- No Gemini quota is used, except optional Gemini reference arms if the PREREG wants a same-day bar.
- No downloads. Ollama empty, no llama leftovers.
- The app code is not changed. Only the harness sends the thinking options.

## Deliverable
`qt-thinking/REPORT.md`, verdict first:
- A level table: quality ± noise, speed p50/p90, slot overruns, words.
- A per-class table (RH/RE/EF).
- The routing simulation.
- Whether effort and the token cap work on llama.cpp.
- A recommendation: keep off, use a capped level, route by difficulty, or use thinking only for slow paths.
- A "not shown" line.
- A pass record if anything is proposed for the app.

## Process (global rules)
1. Open choice answered (2-3 s on hard questions is fine). Ask the user again only if a new choice changes the work.
2. An Opus subagent drafts the PREREG; a separate fresh Opus reviews it.
3. A short timing probe (5 prompts x arms) to size the night and prove the effort and cap options work.
4. The full run, then grading, then the report.
5. Any app change (difficulty routing) is a new spec, built test-first, reviewed and flown before it is merged.
