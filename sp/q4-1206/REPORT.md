# Qwen4-35B-A3B (IQ2_XS) vs today's Qwen3.8: speed and memory (q4-1206, 2026-12-06)

**Numbers only, no verdict (your rule). Qwen4 is about 2-3x faster on every warm measure and uses ~1 GB less GPU memory.
Its weak spots: the first question after a model load (17-20 s) and a slow load (41-112 s vs 12-13 s).**
Answer quality is NOT measured yet (needs the Opus graders after the weekly reset, Mon 7 Dec 13:00 UTC).

Same harness, questions, blocks and order as the Bonsai test (bq-1204); 12 of 12 blocks complete, 0 errors, 0 voids, run 08:39-12:37 UTC.
Settings: model card's recommended non-thinking values (temp 0.7, top_p 0.8, top_k 20, presence 1.5), thinking off -> 0 thinking characters.

## First word (ms; p90 nearest-rank; "> 8,333" = past the app's Qwen slot)
| Measure | Qwen3.8 p50 / p90 | Qwen4 p50 / p90 | Qwen4 > 8,333 |
|---|---|---|---|
| Natural use, 126 questions x 3 runs | 2,761 / 3,378 | **1,033 / 2,572** | 4 of 378 |
| Cold (nothing cached), 43 | 3,409 / 4,276 | **2,593 / 2,809** | 1 of 43 |
| Early read (prompt already read), 126 | 370 / 410 | **211 / 221** | 1 of 126 |
| With Broadcast eye contact on, 15 | 319 / 1,534 | **155 / 244** | 1 of 15 |
| Whole answer, natural, p50 | 7,603 | **3,179** | |
| Writing speed (tokens/s, p50) | 24.2 | **62.9** | |

Qwen3.8 had 0 slow first words. Qwen4's 7 slow ones:
- **5 are the first question right after a model load** (17.4-20.4 s natural, 9.8 s early read, 15.2 s with Broadcast). The harness warm-up
  ("Say OK") does not prevent it; on the early-read and Broadcast ones the prompt was already cached (87 ms of reading), so the time goes
  somewhere else - likely the first touch of the 11 GB table in RAM. Not diagnosed.
- **2 mid-run** (9.8 s and 10.9 s): prompt reading took ~10 s instead of ~2.4 s for a 5.4-5.6k-token prompt. Not diagnosed.

## Memory and loading
| | Qwen3.8 | Qwen4 |
|---|---|---|
| GPU memory used (max, above idle) | 13,709 MB | **12,675 MB** |
| ... with Broadcast running | 14,058 MB | **13,024 MB** |
| Fully on the GPU, every block | yes | yes (the 11 GB lookup table stayed in RAM, as planned) |
| Broadcast camera fps (idle baseline 28.6) | 28.7 | 28.8 |
| Load time | 12-13 s | **41-112 s** |
| Answer length (words, p50) | 72 | 81 |
| Garbage / wrong language / runaway / leak / empty (504 answers) | 0/0/1/0/0 | 0/0/0/0/0 |

## Not shown
- **Quality.** All Qwen4 answers are saved for grading against Qwen3.8 and 3.5-lite; nothing here says they are as good.
- **RAM use.** The harness doesn't measure host RAM; the table needs ~11 GB of the 31.7 GB.
- **Inside the app.** Qwen4 ran on a separate llama.cpp build. The app would need Ollama 0.40.21 (upgrade waits for your OK) and
  the two-part file imported; the after-load slowness may differ there.
- 3.5-lite speed was not measured here (different clock); quality comparison on Monday.
- The cause of the 7 slow first words; one run day; 8 k+ token prompts.
