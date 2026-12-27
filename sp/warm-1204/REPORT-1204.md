# Overnight 2026-12-04: early read, Bonsai, smaller Qwen, smoke + flight

**Verdict: keep the current Qwen; no candidate passed. The early read is the one real speed win (Qwen first word ~0.3 s instead of ~3 s) but needs a "never cancel" design. The baseline flight held 0 wrong.**

## 1. Qwen early prompt read (report only, nothing built)
| Bar (frozen first) | Result | |
|---|---|---|
| Reuse: first token p90 <= 0.5 s after an early read | 3 s gap 208/280 ms, 6 s gap 354/436 ms (cold 2,895/3,383) | PASS |
| Load: Broadcast eye contact on, read every 30 s | camera min 24.5 fps, tok/s 97% of cold, stall first token p50 333 ms | PASS |
| Cancel: read aborted at 1.5 s, then a new question | +1.7 s median (6/6 slower) | FAIL |
- Ollama keeps reading an abandoned prompt, so the app must never cancel an early read. A new question would then wait at most the rest of one read (~3 s), and only if it needs Qwen within ~3 s of the previous one.
- **Live evidence from this morning's flight:** the 6 s Qwen start fired for the first time (3x) and lost all 3 to Gemini, which answered 0.5-2.2 s later. With the early read Qwen would have been first by ~0.3 s.

## 2. Smoke + baseline flight (current build 7ccf72fe, no code change)
- Smoke 05:15: 7 PASS / 0 FAIL (49/49, 0 doubles, drills pass, cues 100%).
- Flight 06:00: 47/47 answered and heard, 0 doubles, STT 0/0/0; TTFT p90 6.4 s (Gemini slower than 12-02: wins up to 8.3 s, 3.1-lite won 27 of 49).
- Graded (Opus 5.5, one at a time): **in-app 42/5/0 + 41/6/0, 0 wrong** (12-02: 43/4/0 x2); high 28/2/0, low 30/1/0, captured-high 39/4/0. Pass record MAIN 54025643 (not pushed).
- Gate FAIL rows: judge not run (as always before grading), 1 answer of 192 words (over 150), cue 24/25.

## 3. Backup model candidates (43 recorded prompts from this flight, app sampling, thinking off, GPU cooled to 75 C each question)
| Arm | Good / weak / wrong | First word p50 / p90 | In budget | GPU memory | Bar |
|---|---|---|---|---|---|
| **Current Qwen Q3_K_XL (control)** | 35 / 7 / 1 | 3.2 / 3.7 s | 33/43 | 13,477 MB | - |
| Bonsai 2 27B Q2_0 (llama.cpp) | **36 / 7 / 0** | 2.5 / **7.2 s** | 23/43 | ~8.7 GB | FAIL (speed) |
| Qwen IQ3_XXS (Ollama) | 34 / 8 / 1 | 3.2 / 3.7 s | 25/43 | 11,491 MB | FAIL (1 wrong) |
| Qwen Q2_K_XL (Ollama) | 36 / 3 / **4** | 3.2 / **4.0 s** | 35/43 (one 707-word runaway) | 10,550 MB | FAIL (wrong + slower) |
| Current Qwen, 2nd control | **42 / 1 / 0** | 3.1 / 3.7 s | 26/43 | 13,477 MB | - |

- **Noise is large:** the same model, same prompts, same settings scored 35/7/1 and 42/1/0 an hour apart. A single run cannot show a difference smaller than ~7 good answers; only "wrong" counts and speed are telling.
- Bonsai: 0 wrong, thinking off works, writes 39 tok/s (Qwen ~23), but llama.cpp reads a full prompt at ~770 tok/s vs Ollama ~1,400, so whenever the system prompt changes the first word takes ~7 s. Frees ~5 GB. Worth keeping as the "if memory gets tight" option only if llama.cpp's prompt reading gets faster.
- IQ3_XXS: same speed as the control; 1 wrong (RH08), like the first control's 1 wrong; frees ~2 GB. The safest smaller fallback if the rehearsal shows memory is tight, but not proven equal.
- Q2_K_XL: 4 wrong and slower: ruled out.

## Not covered
- One grader per arm; control-vs-control noise was 3 good / 3 wrong on 11-11, so +-2 differences are noise.
- Candidates not run inside the app, under Broadcast, or for a full hour. Early read not built, so not seen in the app.
- Downloads ran during the smoke/flight (1.5 MB/s); the flight's slower TTFT matches Gemini wins, not the network, but this was not isolated.
