# Task 3 report: Haiku shadow key fallback

Status: DONE. Commit c4bab4d3 on feat/haiku-shadow-key (from c8cf7c1b). Worktree: C:\Users\sotka\OneDrive\Masaüstü\natively-cluely-ai-assistant\.claude\worktrees\agent-a332e2012bf90a645

## Change
- electron/llm/haikuShadow.ts: new exported `shadowKey(stored, env = process.env)` = stored || env.CLAUDE_API_KEY?.trim() || null.
- electron/LLMHelper.ts: import it; call site passes `shadowKey(this.claudeApiKey)`. Ollama branch and other providers untouched.
- electron/LLMHelper.haikuShadow.test.ts: 4 new tests (fake key 'test-key-not-real' only; CLAUDE_API_KEY saved/restored).

## Evidence
- Before the fix: 2 failed / 16 passed (env-key test; key-never-logged test, no record written because no key).
- After: haikuShadow 18/18; with verbalHedge (x2 files) and stallFallback: 4 files, 62 tests pass.
- tsc -p electron/tsconfig.json: exactly the 6 known errors (GeminiLiveRouter 127, ipcHandlers 3460x2/3463, KnowledgeOrchestrator 349/351); none new.
- Break-the-code: the pre-fix run is the check (tests 1 and 4 fail without the fallback).

## Not covered
- No live run: the real app, dotenv loading CLAUDE_API_KEY into process.env, and a real Anthropic call were not exercised (no network, no app).
- Test 4 covers the success and stream-error paths; the SDK's own error text for a real 401 could in principle echo a key fragment, not exercised.
- Stored-key semantic unchanged: an empty-string stored key falls through to env.

## Fix round 1 (review: task3-review.md)
Second commit on top of c4bab4d3 (not amended); see `git log` on feat/haiku-shadow-key.

- **M1 fixed.** CLAUDE_API_KEY save/clear/restore moved to the outer beforeEach/afterEach of LLMHelper.haikuShadow.test.ts; the nested copy is dropped.
  - Calibration: file run with `CLAUDE_API_KEY=test-key-not-real` exported: 18/18; without it: 18/18.
  - Mutant (temp config without the setup file + outer delete removed, key exported): the "no Claude key" test fails (17/18). Restored after.
- **L1 fixed centrally.** New `electron/vitest.setup.ts` deletes NATIVELY_HAIKU_SHADOW and CLAUDE_API_KEY; `setupFiles` added to vitest.config.ts (the config had none). The haikuShadow tests set what they need.
  - Calibration: verbalHedge + stallFallback with `NATIVELY_HAIKU_SHADOW=1 CLAUDE_API_KEY=test-key-not-real` exported: with the fix, 0 "haiku shadow:" lines, 27/27; without it (temp config, no setup file), 9 "haiku shadow:" lines (the real Anthropic SDK was constructed and invoked), 27/27.
  - The nonet.mjs preload was applied via NODE_OPTIONS and loaded (fetch-attempts lines logged, 0), but the SDK stops earlier under jsdom ("browser-like environment"), so fetch is never reached even without the fix. The shadow-line count is therefore the observable; nonet guaranteed no real network either way.
- **L3: comment only.** Test 4's title now says the error half is not a redaction proof (the mock error never contains the key).
- **L2 accepted, not applied.** Redacting the key in `msg` changes production code and needs a new mock mode; not trivial. Risk stays: an internal CR/LF/NUL in a key makes undici quote the value in the error text (new for env keys). Follow-up: `split(a.apiKey).join('[redacted]')` in haikuShadow.ts plus a key-echoing mock.
- Re-run: haikuShadow + verbalHedge (2 files) + stallFallback = 62/62 in 4 files; tsc -p electron/tsconfig.json: the same 6 errors.
- Not covered: other test files (not run) now also get the setup file's env clearing; any test relying on a shell CLAUDE_API_KEY would change (none known; the full suite was not run).
