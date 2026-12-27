# Report 2026-11-26/27: Qwen backup follow-ups, Inkling retest, smoke + flight

**All the review follow-ups for the Qwen backup are fixed, in MAIN, and passed a smoke (15/0) and a flight (all gates, 0 wrong answers). Inkling with its proper settings is as good as Qwen and the app, but too slow for the backup slot: its first word takes about 15–17 s against the slot's 8.3 s limit.** Nothing is pushed.

## 1. Fixes (MAIN `fix/coding-style-suffix-all-gemini`: 9525accb → fba180aa, + b22bb66d pass record)
| Fix | What it does |
|---|---|
| (a) Runner options | Every way the app talks to Ollama (regular calls, streamed answers, warm-up) sends Qwen's runner settings when the model is Qwen, so the reload loop of 11-25 can't come back |
| (b) Start-up "Hello" | With the backup switch on, it goes to Qwen instead of the first model Ollama lists (Inkling), so Qwen is no longer pushed out of graphics memory |
| (c) Release | The harness releases Qwen after it kills the app (not at the start of a run, so a pre-warmed Qwen survives); on a normal quit the app waits up to 3 s for the release |
| (d)+(e) Lab | qwen-warm.cjs sends Qwen's settings; the flight-mode guard rows are calibrated (46/46 rows OK) |

Process: Sonnet implementer, test first. Opus review → 2 fix rounds. The re-review caught that a changed line would have stopped every flight launcher; fixed, and checked with the launchers' own check. Tests on MAIN: 2,644 pass, 0 fail; type-check 0 / 6 (pre-existing).

## 2. Smoke and flight (MAIN fba180aa, backup switch ON)
| Run | Result |
|---|---|
| Drill smoke 23:20 | **15 PASS / 0 FAIL.** Forced Gemini failures rescued by Qwen (Qwen won 4). Qwen warm-up 12.5 s (11-25: 53.9 s, when Inkling got the Hello). Release after the app stops: `ok`, and 0 models loaded afterwards |
| Flight 00:45 | **Every gate passes:** 47/47 answered, 0 doubles, 0 lost utterances, first word p90 4.8 s. In-app graded **40/7/0 and 44/3/0, 0 wrong** (11-25 with backup: 42/4/1, 43/3/1). Qwen stayed idle: Gemini was healthy at night, so this flight shows the backup is harmless when idle and releases cleanly, but adds no new Qwen answers |

Arms: 3.5-lite HIGH 29/2/0, 3.1-lite LOW 28/3/0, 3.5-lite on captured prompts 43/2/0. The two in-app graders differ by 4 on the same answers (known grading noise).

## 3. Inkling, retested with its own best practices
**What was wrong on 11-25:** Ollama's chat path cuts Inkling off at its first token (its stop list includes Inkling's turn header); our workaround forced thinking off and used Qwen's sampling.
**What we did:** vendor sampling (temperature 1.0, top_p 1.0, top_k 0), raw prompts in Inkling's template, thinking capped by our own two-step method (think up to N tokens, then answer), 8k context; the smaller 11.7 GB version (downloaded at 1.5 MB/s, checksum verified) so it fits fully on the GPU.

| Same 42 questions (one Opus grader each) | Score | First answer word p50 / p90 |
|---|---|---|
| Inkling small, thinking capped at 64 tokens | **40/2/0** | 16.6 / 17.0 s |
| Inkling small, capped at 32 | 39/2/1 | 15.6 / 16.2 s |
| Inkling small, full thinking | 39/3/0 | 26.1 / 33.0 s |
| Inkling big, full thinking | 41/0/1 | 28.0 / 37.4 s |
| Inkling, no thinking | 33/6/3 | 14.5 / 15.1 s |
| App (11-25) | 40/2/0 (both graders) | p90 4.1 s |
| **Qwen** | **39/3/0** | **p90 3.5 s** |
| 3.5-lite HIGH, same prompts | 37/5/0 | — |

- **Quality:** with some thinking Inkling equals Qwen and the app; thinking is what makes it good (33 → 40).
- **Speed:** too slow for the backup slot (8.3 s limit). My first explanation (the model spilling off the GPU) was wrong: the small version fits fully and still reads our ~6,000-token prompts at ~490 tokens/s, about 4× slower than Qwen. Ollama also does not reuse the shared start of consecutive prompts for this model (they share ~71 %), so every question is read in full.
- **Verdict:** not a backup candidate in Ollama. It's a quality-equal option where speed doesn't matter (offline/prep work). The one lever left is llama.cpp (its `--swa-full` option should let it reuse the shared prompt start), which you said to hold for now.

## 4. Other findings
- **"Lost utterances" (E2):** all 7 recent cases were one-word fragments, 5 of them question words like "Why"; every one was still answered via the Whisper path within ~2–3 s. E2 (the gate ignores one-word drops) is built on branch `fix/stt-gate-one-word` (3210e692), not merged; I recommend **not** merging it (it would hide a real "Why?" drop).
- **#6 cues from the losing answer:** closed in the agenda (impossible, and you parked the alternative on 11-12); it had been wrongly left on the open list.
- **`node_modules\.bin` emptied:** MAIN's `.bin` was emptied at 14:54 yesterday (not by this session; possibly the "Stale files cleanup" session) and blocked the first smoke at 22:34. Restored with `npm rebuild --ignore-scripts`; my note to that session expired undelivered (different permission mode).

## Decisions for you
1. **Qwen backup default ON?** Two flights with it on: 0 failed answers, quality within noise of the backup-off flight, release and warm-up now clean. My recommendation: yes. What's still unmeasured is Qwen's own answer quality across many questions in-app (7 on 11-25, 0 tonight).
2. **Inkling:** keep as an offline/prep candidate, or try llama.cpp to fix its prompt-reading speed? Delete the big 13.6 GB version (the small one is equal in quality)?
3. **E2:** keep the gate as is (recommended), or count a drop only when its question went unanswered?

## Not shown
- Ollama reload counts (the server ran without a log file tonight; inferred from warm-up time and timely first tokens).
- Qwen under a real Gemini outage in a flight (Gemini was healthy).
- Inkling speed with llama.cpp; Inkling quality on more than 42 questions (one grader per setting).
