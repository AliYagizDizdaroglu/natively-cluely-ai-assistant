# G1 brief: router length guard (long questions always go to the pipeline)

## Where you work
- Worktree: `C:\Users\sotka\OneDrive\Masaüstü\natively-cluely-ai-assistant\.claude\worktrees\whole-turn\.claude\wt-guard`
- Branch `feat/router-length-guard`, cut from 9c0c6da0. Commit only here. No push, no merge, no stash, no `git add -A` (stage files by name).
- Node resolves to MAIN's node_modules by walking up. Run vitest as `node <MAIN>/node_modules/vitest/vitest.mjs run <files>` from the worktree, where MAIN = `C:\Users\sotka\OneDrive\Masaüstü\natively-cluely-ai-assistant`.
- Do not start the app, Ollama, llama.cpp or Broadcast. Make no network or model calls. Never read .env. Spawn no subagents.

## The problem (measured)
- The Gemini Live router answers a turn itself unless its first word is "hard" (`electron/services/routeReader.ts` decisionRoute; `electron/services/routerArbiter.ts` ~line 474 sets route easy-answer, shown=live).
- Over 7 live40 flights, Live kept 34 of 189 hard items. 11 of those 34 were graded not acceptable. RH09 (77 words) and RH05 (23 words) account for 5 of the 11.
- The longest easy item (RE*) is 15 words. The pipeline answers the same hard ids ~95% acceptable.

## The change (keep it minimal)
- When the dispatched QUESTION text (the turn's question, not Live's answer) has >= 20 words, the turn must not be shown from Live. It takes the same path a "hard" first word takes today, so the pipeline answer is shown.
- Reuse the existing hard-route path; do not invent a new one. One named constant with a provenance comment: `ROUTER_LONG_QUESTION_WORDS = 20`, with the comment "longest RE item 15 words; RH05 23, RH09 77; dossier q4-1212 A".
- Count words with the same tokenizer the router already uses (`tokensOf`) if it fits the question text. Otherwise use a plain whitespace split, and say which in the report.
- Log the reason: the `[Router] ... reason=` field should read `long-question` for these turns, so flights can count them. Do not change any other log field or format.
- No flag, no config, no other behaviour change. If the question text is not available at the decision point, STOP and report NEEDS_CONTEXT with what you found. Do not guess or default.

## Test first (vitest)
1. Read `electron/services/routerArbiter.replay.test.ts` and `routerArbiter*.test.ts`, then add tests BEFORE the code, and watch them fail:
   - a 20-word question that Live would answer (non-"hard" first word) → routes to the pipeline, reason long-question;
   - a 19-word question → unchanged (Live shown);
   - a 15-word RE-like question → unchanged;
   - a long question where Live already said "hard" → still pipeline (no double route), with the reason it had before.
2. Regression: the existing router replay (`routerArbiter.replay.test.ts` with `services/fixtures/router40-replay.json`) must pass unchanged. If any of its expected decisions flip, list the turn ids and their word counts in the report, and do not edit the fixture expectations to make it pass. STOP and report.
3. Gates, before and after, in this worktree:
   - the full vitest suite;
   - `tsc --noEmit -p electron/tsconfig.json` (6 errors expected before, the same 6 after);
   - root `tsc --noEmit`.
   Report the counts before and after. `interview60.prompts.test.ts` may fail for lack of dist-electron in both runs; that is environmental, so note it.

## Report
Write `C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\q4-1212\G1-report.md` with:
- commits;
- files and lines changed;
- the tests added, and their failure output before the fix;
- gate counts before → after;
- the word-count method;
- anything not covered.
Return only: status (DONE / DONE_WITH_CONCERNS / NEEDS_CONTEXT / BLOCKED), the commit sha(s), one line of test totals, and concerns.
