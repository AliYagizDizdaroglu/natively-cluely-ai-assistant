# Task 3: the Haiku shadow must get the Claude key in Ollama mode (test first)

## The defect (root cause found 2026-11-03 22:1x)
In the 2026-11-03 19:30 smoke, the app logged `[LLMHelper] haiku shadow: no key; skipped` twice.

`<MAIN>\.env` has `USE_OLLAMA=true`. This is the user's config; do not change it. Because of it, `electron/ProcessingHelper.ts` (lines ~27–34) builds the helper as `new LLMHelper(undefined, true, ollamaModel, ollamaUrl)`, so the env keys are never passed to it. `loadStoredCredentials()` then sets only the keys that CredentialsManager holds, and it holds no Claude key. So `this.claudeApiKey` stays null.

`electron/main.ts` does load `.env` into `process.env` (dotenv, in dev), so `process.env.CLAUDE_API_KEY` is present in the app.

The call site is `electron/LLMHelper.ts` ~3585:
`void runHaikuShadow({ apiKey: this.claudeApiKey, systemInstruction, userMessage, t0, hedgeFront: FRONT });`

## The fix (user-approved 2026-11-03: "do as recommended but make sure api key is safe, not uploaded to github")
- The shadow uses `this.claudeApiKey`, falling back to `process.env.CLAUDE_API_KEY` (trimmed; an empty value counts as no key).
- Put the fallback where the key is resolved for the shadow: either `electron/llm/haikuShadow.ts` (a small `shadowKey(stored, env)` helper) or the call site. It is the minimum code. Touch nothing else, and do not change the Ollama branch or any other provider's key handling.
- **Key safety:**
  - the value is never logged, printed, written to haiku-shadow.jsonl, put in an error message, or committed;
  - tests use fake placeholder strings only (e.g. `'test-key-not-real'`);
  - no real key in any file.

## Tests (vitest; write first, watch them fail, then fix)
In `electron/LLMHelper.haikuShadow.test.ts`, following its existing style:
1. With `claudeApiKey` null and `process.env.CLAUDE_API_KEY='test-key-not-real'`, the shadow is called with that key: the client constructor receives it, and the "no key" line is NOT printed.
2. A stored key wins over the env key.
3. Both missing or empty/whitespace → the "no key; skipped" line, and no client.
4. No record or console line contains the key string: the test asserts the fake key never appears in any written record or logged line.

Restore `process.env` after each test. Break-the-code check: remove the fallback, watch test 1 fail, then restore.

## Constraints
- New branch `feat/haiku-shadow-key` from `c8cf7c1baeb9e4490621014cee60f249b35ddc16` in your isolated worktree. One commit, ending `Co-Authored-By: Claude Sonnet <noreply@anthropic.com>`. No push, merge or stash; no other branch.
- The main checkout `C:\Users\sotka\OneDrive\Masaüstü\natively-cluely-ai-assistant` is read-only reference. Never read `.env` or print keys. No app runs. No network. No subagents.
- Run the haikuShadow, verbalHedge and stallFallback test files, plus `npx tsc -p electron/tsconfig.json --noEmit` (only the 6 known errors).

## Report
Write `C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\haiku-shadow\task3-report.md` and reply with: status, commit SHA, worktree path, a one-line test summary, concerns.
