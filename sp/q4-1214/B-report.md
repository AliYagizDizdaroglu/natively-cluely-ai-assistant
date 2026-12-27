# B: cue rule to the user message on the llama.cpp leg

Branch feat/local-llama-answer-guard (worktree wt-llama), base 956d91a2. Commit hash: see `git log -1` on the branch (reported in the reply).

## Diff
- electron/llm/llamaLocal.ts: new exported `cueRuleToUser(system, user)`. Exactly one CUE_RULE in `system` -> removed there, `CUE_RULE.trim() + "\n\n" + user` becomes the user message. 0 or 2+ occurrences -> both unchanged. Imports CUE_RULE from ./prompts.
- electron/LLMHelper.ts (startQwen): the llama branch calls llamaChatStream with the transformed pair; the Ollama branch and every Gemini path receive exactly what they did.
- Tests: new electron/llm/cueRuleToUser.test.ts (5), extended electron/llm/qwenFallback.hedge.llama.test.ts (+3).

## Tests
- Before implementing: 6 failing (4 unit: cueRuleToUser not a function; 2 wiring: llama system still carries the rule). The Ollama wiring test passed at baseline (it pins "unchanged").
- After: llamaLocal + cueRuleToUser + hedge.llama = 38/38 pass.
- Full suite (config outside the repo: B/vitest.b.config.mjs, same approach as D7): 2820 pass / 2 fail / 76 skipped (2898).
  The 2 failures: ChipDeduper.paraphraseReplay.test.ts and interviewerTurn.reviveReplay.test.ts. They read recorded run logs under electron/test/golden/interview60.runs, which in this worktree has the directory tracked but without natively_debug.log files (wt-trial has no such directory, so they skip there; D7 baseline had 0 failures for that reason). Neither imports anything I touched. I did not run them on the bare base commit.
- tsc electron: 6 errors (baseline 6). tsc root: 0 (baseline 0). Not compared by file/message against the D7 list, count only.

## Break test
Replaced `system: parts.join('')` with `system` (skip the removal). 3 tests failed: KEY PROPERTY unit test, wiring "system message has no cue rule", wiring "cue and non-cue send the same system message". Restored; all pass again.

## Concerns / not shown
- Wiring test covers the real LLMHelper hedge over stubbed SDK/fetch; no live llama-server run, so the cache gain itself (A6) and unchanged cue output (A7) rest on the lab numbers, not on this change.
- Key-property test builds the system as header + verbalPromptFor + footer; production appends the style suffix after the prompt, and the removal is position independent, but a future change that puts text between CUE_RULE and another cue-dependent string would break the byte identity.
- Qwen shadow (runQwenShadow) and the Haiku shadow still get the original pair; only the fallback leg changed.
- Cue rule now sits in the user turn on this leg only: Qwen's behaviour with it there is measured (A7, 46/46) but not graded on a flight.
- `git add` limited to the 4 files; nothing pushed.
