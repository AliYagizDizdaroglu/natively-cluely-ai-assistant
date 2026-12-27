# Note: what Inkling needs to take the backup slot (for discussion; nothing built)

Status 2026-11-26: quality on the 42 captured prompts (UD-Q3_K_XL, one Opus grader each): thinking capped at 64 tokens 40/1/1, full thinking 41/0/1, vs Qwen 39/3/0, app 40/2/0, 3.5-lite HIGH on the same prompts 37/5/0. Speed decides: the slot's first-token deadline is 8333 ms; the 13.6 GB file spills (prompt read ~14.5 s); the 11.7 GB UD-IQ3_XXS result decides.

If UD-IQ3_XXS with a thinking cap meets the deadline, the slot needs (each a seam the Qwen leg already has, generalized):
1. **Request path**: raw `/api/generate` with Inkling's template tokens (Ollama's chat path stops at token 1 for this model: its stop list includes `<|message_model|>` / `<|content_text|>`). System -> `Thinking effort level: 0` -> user -> `<|message_model|><|content_thinking|>`.
2. **Two phases**: phase 1 thinks up to N tokens (stop `<|end_message|>`, `num_predict` N); phase 2 = same prompt + thought + `<|end_message|><|message_model|><|content_text|>` -> the spoken answer (stops `<|end_message|>`, `<|content_model_end_sampling|>`). Ollama reuses the prompt cache, so phase 2 reads only ~250 new tokens. The thought is never shown or spoken.
3. **Deadline semantics**: the 8333 ms first-token deadline must count from the leg's start through the thinking phase to the first ANSWER token (thinking tokens are not "first token").
4. **Runner options everywhere**: num_ctx 8192, num_batch 512 (the fit probe's best GPU share), and the 11-25 lesson: every request to this model (warm-up, legs, the app's own Ollama paths) must send the same runner options or Ollama reloads it. `qwenRunnerOptionsFor` becomes per-model.
5. **Sampling**: temperature 1.0, top_p 1.0, top_k 0, min_p 0 (vendor + Unsloth), not Qwen's.
6. **One model on the GPU**: Qwen (13.5 GB) and Inkling (~13 GB loaded) cannot both be resident; the slot picks ONE model per session (env `NATIVELY_QWEN_FALLBACK_MODEL`-style switch), warm-up/release as today.
7. **Labels**: answeredBy `inkling-local`; same filter chain; breaker unchanged.
8. **Known weaknesses to watch**: confident wrong facts (vendor card; RH18 wrong in every Inkling arm), occasional dropped rules in long system prompts, reasoning loops (cap + `num_predict` bound them).
Process if the user wants it: brainstorm (user) -> Opus spec + separate Opus review -> Sonnet test-first -> Opus review -> drill smoke with Inkling in the slot -> flight with Inkling in the slot (one change per flight).
