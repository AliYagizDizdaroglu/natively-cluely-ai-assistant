# q4-1210 night brief: from model pick to shipping the local backup (written 2026-12-10 ~04:15 UTC)

Source: q4-1209/REPORT.md (verdict REPLACE: GSQ Q2_K_XL replaces Qwen3.8 as the offline backup) and the user's answers on 12-10.

## User decisions (binding, 2026-12-10)
1. Step 1, the `-lm none` commit/RAM test, runs with the Natively app AND a video-call load open. I (the controller) launch the
   Natively dev build myself with the usual flight launcher (key wrapper, see memory tooling_flight_launchers + project_claude_sandbox_appdata)
   and open a camera test page in the built-in browser for the video-call load. Broadcast stays on with eye contact (q4-1209 rule).
2. Step 2: llama.cpp with Q2_K_XL as the app's local backup (replacing Ollama + Qwen3.8), behind a flag. The user delegated design
   approval: an Opus subagent drafts the design + plan, a SEPARATE fresh Opus subagent reviews it, then a Sonnet subagent builds
   test-first, Opus reviews the code, then a smoke test. On a branch, flag OFF by default, NO merge to main, NO push. The user approves in the morning.
3. The answer guard covers EVERY model (Gemini too), not only the local backup. It detects (a) an answer opening with planning/meta
   text ("The user is asking...", "The interviewer is asking...", "thinking...", "The current thinking reveals...") and (b) an answer
   that is an error object (`{"error": ...}`), then retries once or strips. It touches the main answer path -> needs its own smoke.
4. Step 3: a same-day blind comparison of Q2_K_XL WITH the guard (and `-lm none` if step 1 passes) vs Gemini 3.5-flash-lite HIGH on the
   same 126 questions, graded blind in one batch by Opus (`--model claude-opus-5-5`, one grader at a time, `--setting-sources project,local`).
   About 126 free-tier 3.5-lite calls. No paid keys, no Haiku.

## Wrong-answer investigation (q4-1209, 376 answers per arm)
Q2_K_XL's 13 wrong answers:
- 4 mechanical: S1Q08 is a hallucinated `{"error": {"code": "rate_limit_exceeded"...}}` (model output, 26 tokens, finish stop,
  0 request errors); S2Q07F, S2Q08 x2 are leaked planning text (S2Q08 full1 hit the 1,024-token cap). These are what the guard targets.
- 9 knowledge errors: R01 (dict internals), R04F (duplicates in a sorted array; all three models fail it), R09F, R25, RE12
  (precision/recall), RE18 (git reset), RH13 (Redis zset O(log n); IQ3 also), S1Q04F, S1Q05F (IQ3 also).
- Across all 1,128 answers, 10 open with a planning phrase (5 graded wrong; one each in IQ3 and Qwen3.8). The runtime `leak` flag missed
  all of them; `runaway` caught 3.
- Not fixable by a guard: the knowledge errors (model capability at a 2-bit quant). Gemini stays primary; the backup only answers when Gemini fails.

## RAM facts (q4-1209)
Default flags: Available fell to 208 MB (g2-full1), 472 MB (g2-full2), with only Chrome + Broadcast open (no app) -> must not ship.
`-lm none`: Available 11.1-11.7 GB, same speed, but ~16 GB private commit (commit 86%); the hog stopped at 85% commit, pressure untested.
Page reads ~2-4k/s even at 11 GB free = the model reading its files, not thrashing.

## Constraints (carry over from q4-1209)
Never print .env/credentials/tokens or captured prompts/answers (ids and counts only). Never stage the user's files, no git stash,
no git add -A, no push (the fork is PUBLIC). No Haiku, no paid keys. Graders Opus, one at a time. Sonnet implements, Opus reviews,
no Fable. Launch no new agents above 85% of the 5-hour window. Pre-registered rules change only by a hashed amendment before the
step runs. Broadcast eye contact ON for every GPU step, never stop Broadcast. Durable files live here (natively-lab/sp/q4-1210).
This session is isolated to a worktree and cannot run git in MAIN directly: the build gets its own worktree/branch per memory
project_branch_placement + tooling_commit_shared_index + tooling_worktree_remove_junction.
