# PREREG-notes: sources and web facts for qt-thinking PREREG rev0 (2026-12-15)
Nothing was run except read-only file scans (ids, counts, hashes, option-name strings). No model, server, GPU or API was used. No prompt
or answer text was printed.

## Local sources read
- qt-thinking/PLAN.md (approved plan; user bar of 2-3 s on HARD).
- q4-1209/PREREG.md: shape, statuses, calibration style, the S4 grading-file rule.
- q4-1207/gsq/PREREG-gsq.md; q4-1209/REVIEW-prereg.md (finding headings).
- q4-1210/night: config.mjs, harness.mjs, ask.mjs, runs3.mjs, memstop.mjs, cleanup.mjs, lib/clients.mjs, lib/app-chain.mjs,
  grade/run-graders.mjs, grade.stdout.txt (65-83 s per 40-item file).
- q4-1214/REPORT-night3.md (cache 2,135 -> 883 ms), q4-1214/A8/gen.mjs + grade.cjs; q4-1212/REPORT-night2.md and LEDGER.md (F1-F4 runs,
  RH05/07/09 long-question); n4-1215/LEDGER.md (commit numbers 101% / 84.3%; Qwen4 default; integrate f601fa29).
- local-spike/RESULT.md, last section (Qwen3.8 thinking probes 11-11); local-spike/qwen/think-budget-probe.mjs (the CLOSE line).
- wt-integrate electron/llm/llamaServer.ts (LLAMA_SAMPLING, llamaArgs, port 8092), llamaLocal.ts (content-only deadline,
  cueRuleToUser), qwenFallback.ts (QWEN_FIRST_TOKEN_MS 8,333, QWEN_TOTAL_MS 60,000), LLMHelper.ts:3726 (cueRuleToUser on the llama leg).
- electron/test/golden/live40.questions.mjs (47 ids; route field: RE EASY, RH and EF HARD).
- cue-grader/ (rubric.md sha, dispatch text, run-r6q score output); AGENDA.md cue-grading lines.

## Facts measured locally (counts and hashes only)
- Capture coverage (interview60.prompts.json ids; missing):
  - F1 12-13T09-54-50 43 (EF02 EF07 RH15 RH20)
  - F2 12-13T11-54-23 44 (EF02 RH15 RH20)
  - F3 12-13T13-59-30 44 (EF02 EF07 RH15)
  - F4 12-13T16-56-38 44, captured arm all empty (quota)
  - F5b 12-14T09-40-22 42 (EF02 EF07 RH15 RH16 RH20)
  - 12-04 b1-final 43
- Every capture has 2 distinct system strings. The `route` field in the captured-high answers is the roster's field, copied (the same
  keys as LIVE40), NOT the router's label. The router's label is in verbal-diag `[Router] ... route=`.
- F2 verbal-diag: 20 easy-answer, 18 hard, 3 hard (long-question), 8 invalid (late). natively_debug `[QD-timing] difficulty=`: medium 47,
  easy 26, hard 5.
- F2 cue split with the built CUE_RULE (972 chars): 23 once (RE 7, RH 14, EF 2), 21 none, 1 distinct system string after the move.
- The GGUF-embedded chat template (Q2_K_XL part 1 header, 11,670 chars):
  - Lines 98-100: allowed efforts `xhigh, high, low, off`; anything else raises.
  - Lines 104-113: enable_thinking true + off raises; enable_thinking false + any effort other than off raises; enable_thinking
    absent uses reasoning_effort, default 'high'.
  - Line 120: a separate first system turn `Reasoning effort is set to <effort>.`
  - Lines 221-226: the generation prompt ends with `<think>`, plus `</think>` when the effort is off.
  - Line 205: no newline between `</think>` and the content.
  - Extract sha256 prefix FA5C7FB06AB489F8.
- b13016 binary string scan (presence only):
  - llama-server-impl.dll: reasoning_budget_tokens, reasoning_budget_message, thinking_budget_tokens, reasoning_control,
    /v1/chat/completions/control, reasoning_effort, enable_thinking, chat_template_kwargs, reasoning_format.
  - llama-common.dll: --reasoning-budget, --reasoning-budget-message, --reasoning-format, --reasoning-effort, reasoning_end.
  - Calibration failure noted: `/health` (known to work) and `/tokenize` are not found as literals, so route absence proves nothing.
- Hashes (sha256): F2 prompts AE5C8F6E...4728; F3 prompts 8B705D2F...4545; F5b prompts 84E651B1...4517; grader prompt DFED74D4...BE90
  (MAIN = wt-integrate); cue rubric FCE7AC5B...839B (= rubric.sha); claude-grader.cjs 624247E9...463A; llama-server.exe E2F930D1F7A7D820...
  Dist prefixes: verbalStreamFilter C50857DB17A02049, answerGuard 571345BDC28F0071, llamaLocal 3675CF53BF3AA6E5, prompts F68C238A37E253A0,
  llamaServer B67A5A4F7DFB9E60, problems.verbal.mjs 339B4660465C0908.

## Web facts (documented vs unproven)
| Fact | Source | Status |
|---|---|---|
| `--reasoning-budget N` (-1 unrestricted, 0 immediate end), `--reasoning-budget-message`, `--reasoning-format none/deepseek/deepseek-legacy` (default auto), `--reasoning on/off/auto`, `--reasoning-effort`, `--chat-template-kwargs`, `--prefill-assistant`, `--ctx-checkpoints`, `--checkpoint-min-step` | https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md | documented on master, not pinned to b13016 |
| Per-request `chat_template_kwargs`; `reasoning_effort` ("none" disables, else passed to the template); `reasoning_format`; `reasoning_control` + `POST /v1/chat/completions/control {id, action:"reasoning_end"}`; timings `cache_n` = prompt tokens reused | https://raw.githubusercontent.com/ggml-org/llama.cpp/master/tools/server/README.md | documented on master; behaviour on b13016 unproven -> P1, P2, P4 (C), P5 |
| Per-request `reasoning_budget_tokens` and `reasoning_budget_message` are honoured from release b9982 (before that, only the alias `thinking_budget_tokens` was read) | https://newreleases.io/project/github/ggml-org/llama.cpp/release/b9982 | release note; b13016 > b9982, unproven -> P4 (S) |
| Builds after 2026-04-10 can arm the budget sampler with an INT_MAX default for Qwen 3.5 when reasoning-format is auto; hangs reported; workaround `--reasoning-budget 0` | https://github.com/antoinezambelli/forge/issues/54 | third-party report -> the hang/runaway rules, P3 |
| Qwen4 default thinking `reasoning_effort="high"`; levels xhigh / high / low / off; `enable_thinking=False` = off; thinking sampling temp 1.0, top_p 0.95, top_k 20, min_p 0, presence 0, repetition 1.0; non-thinking 0.7 / 0.8 / 20 / presence 1.5; no thinking-budget mode; max reasoning length 262,144 | https://huggingface.co/Qwen/Qwen4-35B-A3B | documented (model card); matches the GGUF template |
| The vLLM recipe says use `none` (not `off`) to disable thinking; it lists xhigh / high / low | https://recipes.vllm.ai/Qwen/Qwen4-35B-A3B | vLLM-specific; the GGUF template accepts `off` and raises on other values, so llama.cpp follows the template |
| No `medium` level for Qwen4 | card + template lines 98-100 | documented -> MED arm dropped (D1), checked by refusal V-b |
| Whether max_tokens / n_predict counts thinking tokens on llama.cpp | not found in the README | unproven -> P7 |
| Whether `/apply-template` exists on b13016 | master README (yes) vs dll scan (no literal; the scan is unreliable for routes) | unproven; not relied on (method A uses its own renderer, calibrated by prompt_n) |

## Search queries used
- "llama.cpp server thinking_budget_tokens per-request reasoning budget"
- "Qwen4-35B-A3B model card reasoning_effort thinking sampling temperature top_p"
