# Task 0 Live Ollama spike: RESULTS (2026-11-25 04:50-04:59 TST)

Script: spike.mjs; raw: run.log (final line `JSON ...`). Local Ollama 127.0.0.1:11434 only; model qwen3.8-27b:ud-q3_k_xl; think:false; shadow sampling options (num_ctx 16384, num_batch 2048); synthetic neutral text with a unique nonce first (no prefix cache); only counts/ms printed.

Deviation: prompt measured 3272-3275 tokens (spec says ~4.7k). Larger prompts mean longer prefill, so TTFT figures here are if anything optimistic.

Calibration: 500 ms sleep timed 512 ms. Idle TTFT (5 reps) min 4117 / med 4234 / max 4276 ms, vs in-app shadow p50 3127 / p90 3558 (shorter real prompts, warm cache): same order, spread tight, timer trusted.

| SP | Answer |
|---|---|
| SP1 | Aborting a cold load at 6 s CANCELS it: `/api/ps` empty right after the abort and still empty 30 s later. The next chat started a fresh load: first token 13657 ms (weights OS-cached; the very first cold call of the session took 228349 ms with files not cached). So R7 is hard: an aborted cold leg wastes the load and a later leg pays the whole load again; warm-up is the only path. |
| SP2 | Abort mid prompt-eval (at 0.4 x baseline = 1694 ms): next request TTFT min 6840 / med 7135 / max 7333 ms (n=5), i.e. +2.9 s over baseline 4234 (exceeds baseline+1 s). Abort mid-generation (after 3 tokens): 4777 / 4862 / 4890 (+0.6 s, under +1 s). True overlap, no abort (A still running, B started 0.5 x baseline later): 9277 / 9399 / 9680 (n=3). |
| SP3 | 0 empty (`content===''`) pieces before the first non-empty piece in 5 streams (0 in all); 0 done-only streams (num_predict=1 still gave 1 non-empty piece + done line). The final done line carries empty content, so T16 still holds: the client must skip `''`. |
| SP4 | After warm-up keep_alive:-1: size_vram = size = 14131511950 B (13.16 GiB, 100% on GPU); expires_at 2319-03-07 (held forever). GPU total 16384 MiB, 377 MiB used before load, so about 2.8 GiB headroom for the app (num_ctx 16384 KV included in that figure). Fits; not a stop-rule trigger, but headroom is thin. |

## Constants
- `QWEN_FIRST_TOKEN_MS`: spec rule fires (SP2 B TTFT 7333 > 4234+1000). Max observed after an abort = 7333 -> **8333 ms** (provenance: SP2 midPromptEval run.log 04:56:20, max 7333 + 1000). If overlap without abort is possible, max observed 9680 -> 10680; recommend abort-in-finally plus 8333, and treat overlap as unsupported. Note prompt here is 3.3k tokens; real prompts may be larger, so re-check against the in-app first-token distribution (p90 3558 ms).
- `QWEN_STALL_MS` (10000): not decided by this spike; unchanged.
- VRAM figure for the pass record: 14131511950 B (13.16 GiB).
- Cold-load budget: 13.7 s warm file cache, 228 s uncached; warm-up timeout of 120 s in the spec is too short for the uncached case (first call in this session took 228 s).

Not covered: Gemini concurrently loading the GPU/app VRAM use (app not run), real prompts > 3.3k tokens, aborts via the app's AbortSignal path (here fetch abort), ollama versions other than the installed one.

State at end: model loaded, keep_alive -1, final request TTFT 4231 ms, Ollama idle at 04:58:55.
