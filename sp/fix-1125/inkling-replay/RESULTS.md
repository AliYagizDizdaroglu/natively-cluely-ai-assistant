# Inkling 2 Mini replay, flight 2026-11-25T03-37-44-b1-final (finished 10:07)

- Model hf.co/unsloth/Inkling-2-Mini-GGUF:UD-Q3_K_XL, /api/generate raw+stream, thinking OFF. Prompt order per /api/show template: system message, then `Thinking effort level: 0` (0.0 renders as 0) as its own system message (emitted before the first non-system message), user, `<|message_model|><|content_text|>`; stop `<|end_message|>`.
- Sampling = qwenShadow.ts OPTIONS (temp 0.7, top_p 0.8, top_k 20, presence 1.5, num_ctx 16384, num_batch 2048, num_predict 1024).
- captured prompts: 42 (not 47; same 42 as the Qwen pairs). Answered 42, empty 0, errors 0. Missing from the 47 roster (no captured prompt): EF02 RH15 RH16 EF07 RH20.
- TTFT ms p50 10570, p90 12153, max 93226 (first item, cold load). Total ms p50 42674, p90 75392, max 139094. done_reason stop 42/42; eval_count max 256; words p50 85.
- Leaks: no template tokens in any answer; 0 backticks; 21 answers carry a cue/offers sentinel block (cleaner parsed 21). After the cleaner: 22 changed, 1 empty after filtering, words p50 75.
- Files (run folder): interview60.judge.pairs.inkling.json, interview60.judge.pairs.inkling-cleaned.json. Scripts/logs here: replay.mjs, replay.log, inkling-raw.json, build-inkling-pairs.cjs, inkling-clean.mjs, stats.cjs.
- Qwen reloaded (keep_alive -1, /api/ps shows it).
- Not shown: quality (ungraded); speed is under no app load; first-run TTFT includes model load.
