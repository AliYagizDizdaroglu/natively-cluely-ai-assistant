# Report 2026-11-30 (night): Qwen backup ON by default, llama.cpp for Inkling + Qwen, Gemini 3.8 Live thinking re-check

**Qwen backup is now ON by default in MAIN (15e10619): reviewed, tested, smoke 7/0 and flight with every measured gate passing, launched with the variable unset. llama.cpp roughly halves Inkling's answer time (16.6 s → 8.9 s), but it still misses the backup slot's 8.3 s p90; Qwen stays on Ollama (llama.cpp is 2× slower for it). 3.8 Live: still no thinking levels for bare Live; Extended Thinking stopped apologising but now answers in fragments.** All quality grading waits for the weekly-usage reset at 15:59 (usage hit 96% overnight). Nothing new is pushed.

## 1. Qwen backup ON by default
| Step | Result |
|---|---|
| Change | `NATIVELY_QWEN_FALLBACK`: unset / empty / `1` = on, `0` = off, anything else refuses to start. Shadow runs only with `0`. Startup line says `on (default)` when unset. Harness releases Qwen unless `0`. |
| Review | Opus: spec PASS, changes requested (a test that never reached Qwen; tests that could hit your real Ollama). Fix round → Opus re-review APPROVED. Every test file now starts with the flag at `0`; a test can't reach port 11434. |
| Tests in MAIN | 2,651 pass / 5 skipped (baseline 2,646 + 5 new); type-check 0 / 6 (pre-existing) |
| Built code | checked directly: unset → on (default), `1` → on, `0` → off, `yes` → refused |
| Smoke 05:45 (plain launcher, variable unset) | **7 PASS / 0 FAIL**; log: `qwen fallback: on (default)`, warm ok 12.7 s, release ok, Ollama empty after |
| Flight 06:45 (run 2026-11-30T04-07-48-b1-final) | **13/13 measured gates PASS** (judge not run yet): 47/47 answered, 0 doubles, 0 lost utterances, first word p90 **3.9 s**, words p50 54; Qwen on (default), warm 13.2 s, 0 Qwen answers needed (Gemini healthy) |
| Lab | flight guard now treats unset as "shipped default (on)" and `0` as an explicit backup-off baseline; QF runs still require `1` (calibrated on 7 known cases) |

## 2. Making Qwen faster (measured on the 42 captured prompts)
| Lever | Result |
|---|---|
| Ollama prompt reuse | **Impossible**: Qwen 3.8 is a hybrid model (recurrent layers). Exact repeat 0.2 s; change the last 200 characters → full re-read 3.3 s |
| Pre-reading the prompt start | no gain (2.3–2.4 s vs 2.4–2.9 s cold) |
| llama.cpp b12854 | **slower**: 610 tok/s vs Ollama ~1,400; first token p50 8.6 s (Ollama quiet re-run: **3.9 s / p90 4.4 s**). With a bigger micro-batch it reused ~3,000 tokens on 8/10 prompts but only tied Ollama |
| **Start Qwen earlier** (today: after a 10 s Gemini stall) | **the real lever.** Simulated on 539 answers from Gemini-overload days: joining at 6 s → p95 14.3 → 10.6 s, p99 15.0 → 11.2 s; cost on healthy days: Qwen starts on 12.4% of answers (local GPU only; Gemini still wins when first) |

**Recommendation:** lower the stall trigger from 10 s to 6 s (a behaviour change: test, smoke, flight). Needs your OK.

## 3. Inkling: llama.cpp b12854 (downloaded at 1.5 MB/s, both sha256 match GitHub)
| Same 42 questions | First answer word p50 / p90 | Within 8.3 s |
|---|---|---|
| Ollama, thinking cap 64 (11-26) | 16.6 / 17.0 s | 0 |
| **llama.cpp, cap 64** | **8.9 / 9.3 s** | 10/42 |
| **llama.cpp, cap 32** | **8.2 / 8.6 s** | 30/42 |
| Qwen (Ollama, quiet) | 3.9 / 4.4 s | 42/42 |

- Prompt reading 924–992 tok/s (Ollama 403–490): the CUDA attention fix in b12854 doubled it. 0 errors, 0 empty answers, no "?" corruption (the open Windows bug didn't appear).
- Didn't help: denser cache checkpoints (0 reuse, slower), micro-batch 2,048 (856 tok/s).
- **Verdict:** much better but still just over the slot (p90 8.6 s at best), and ~2× slower than Qwen at equal quality (11-26: 40/2/0 vs 39/3/0). Qwen stays the backup. Inkling's answers from tonight are saved for grading (quality on llama.cpp should match, unverified).

## 4. Gemini 3.8 Live thinking modes (same 8 items as 10-02, one rep)
- No new Live models (newest still `gemini-3.8-live` and `gemini-3.8-live-extended-thinking`).
- Bare 3.8 Live still **rejects any thinking level** (minimal/low/medium/high → error 1007).

| Arm | Answered | Apologies | First word p50 | Words p50 |
|---|---|---|---|---|
| ET low, today (10-02) | 6/8 (6/8) | 2 (2) | 0.7 s (2.2 s) | 47 (69) |
| ET medium, today (10-02) | 7/8 (2/8) | 1 (6) | 0.5 s (39.5 s) | **6** (91) |
| Bare Live, today (10-02) | 7/8 (24/24) | 0 (0) | 0.6 s (1.8 s) | 44 (59) |

- ET medium no longer apologises or stalls, but 6 of its 8 answers are fragments under 10 words. ET low unchanged on failures. Bare Live answered shorter and had one empty output.
- **Read before grading:** no sign it got better enough for our app. Blind packets (44 answers incl. the app's 10-02 answers as anchor) are ready for 2 Opus graders after the reset.

## 5. Other things done
- **Pushed** (your request, after a key scan): `fix/coding-style-suffix-all-gemini` ea9cfa60 → b22bb66d (106 commits). The default-on commits (15e10619) are NOT pushed.
- **11 unused worktrees removed**, branches kept. Removing 4 of them emptied MAIN's `node_modules\.bin` through a folder link inside them; rebuilt the same minute (288 links, 1,660/1,660 packages intact). This also explains the 11-26 empty `.bin`. Memory rule written.

## 6. Grades (added 16:20, after the weekly reset; Opus 5.5 graders one at a time, frozen prompt, memory absent)
| Arm | Today | 11-27 flight |
|---|---|---|
| **In-app, grader 1** | **46/1/0** | 40/7/0 |
| **In-app, grader 2** | **45/2/0** | 44/3/0 |
| Bare 3.5-lite HIGH | 28/2/0 of 30 | 29/2/0 |
| Bare 3.1-lite LOW | 27/4/0 of 31 | 28/3/0 |
| 3.5-lite on captured prompts | 41/2/0 of 43 | 43/2/0 |

- Best in-app score so far, 0 wrong. Pass record + INDEX row committed to MAIN (25a455d0, not pushed).
- **Inkling on llama.cpp (one grader each):** cap 64 **37/3/2** (2 wrong: RH02, EF06), cap 32 **35/7/0**. On Ollama 11-26 the same settings scored 40/2/0 and 39/2/1; Qwen 39/3/0. One grader per arm at temperature 1.0, so the drop may be noise, but nothing says llama.cpp Inkling is better than Qwen.
- 3.8 Live packets: not graded (waiting for your answer to decision 4).

## Decisions for you
1. **Stall trigger 10 s → 6 s?** (recommended; biggest speed win for the backup).
2. **Inkling:** keep llama.cpp as its offline/prep runtime, or drop it? (It can't take the backup slot on this GPU.) Delete the 12.7 GB Q3_K_XL file?
3. **Push** the default-on commits (15e10619)?
4. **3.8 Live:** grade the packets after the reset, or close it as "no change"?

## Not shown
- Any quality grade from tonight (flight in-app answers, Inkling llama.cpp answers, Live packets): weekly usage was at 96%; grading runs after 15:59.
- Qwen's own answers under a real Gemini outage (Gemini stayed healthy in the flight).
- The 6 s stall trigger is a simulation from logged first-token times plus tonight's Qwen times, not a live run.
- Speed numbers on this laptop vary up to ~1.7× between runs (GPU clocks); Qwen's 3.9 s is the quiet re-run.
