# Task 3 review: Haiku shadow key fallback (c8cf7c1b → c4bab4d3)

Reviewer: Opus, 2026-11-03. Static review only: no tests run, no app, no network, .env not read.

## Verdict: CHANGES_REQUIRED

The production change is correct and minimal: `shadowKey()` plus one call-site edit. Your four checks pass for the app. One test-file gap can print a real key to the terminal, so it needs a small change before merge. Count: 0 High, 1 Medium, 3 Low.

## The four checks

1. **dotenv runs before the first hedge call in the dev build: PASS.**
   - `electron/main.ts:6-8` and `electron/ProcessingHelper.ts:9-11` both run `if (!app.isPackaged) require('dotenv').config()` at module load, before the `LLMHelper` constructor runs.
   - `shadowKey()` reads `process.env` on every call (`LLMHelper.ts:3585`), not when the module is imported.
   - Live evidence: the 19:30 smoke built the helper in Ollama mode. `USE_OLLAMA=true` exists only in `.env`, so dotenv had already filled `process.env` in that build when ProcessingHelper's constructor ran.
   - Caveats:
     - dotenv reads `.env` from `process.cwd()`, so the flight must launch from MAIN (or a cwd that has the key wrapper).
     - dotenv never overrides a variable that is already set. If the shell has `CLAUDE_API_KEY=""`, the shadow skips with the loud "no key" line, which is acceptable.
     - dotenv 17.3.1 logs only a count ("injecting env (N)"), never values.
2. **The key cannot reach a log, a record, the IPC/UI path or git: PASS for the app, with one Low.**
   - The key goes only into the `new Anthropic({ apiKey })` constructor (`haikuShadow.ts:68`). It is not stored on `this.claudeApiKey`, so no Claude getter, the UI or other providers ever see it. The shadow sends nothing over IPC.
   - On SDK 0.74 (`core/error.js:17-34`), a 401 or 403 builds `APIError.makeMessage` as `"<status> " + JSON.stringify(body)`. The API body is `{type:"error",error:{type:"authentication_error",message:"invalid x-api-key"},request_id}`. It names the header, not the value.
   - Connection failures give `"Connection error."` or `"Request timed out."` (client.js:273-276). The `cause` is never printed, because the shadow uses only `.message`.
   - The SDK's own debug logger redacts `x-api-key` and `authorization` (`internal/utils/log.js:69-70`).
   - `.gitignore` covers `.env` (lines 3, 112) and `haiku-shadow.jsonl` (line 19). No `sk-ant-` string appears in `electron/`. The tests use only `test-key-not-real`, `sk-fake-claude` and `fake-gemini-key`.
   - Residual: see L2. The SDK builds headers (`new Headers()`, client.js:224) outside its fetch catch, and Node's undici quotes the value when it rejects an invalid header value.
3. **No other provider and no Gemini path changed: PASS.** The diff touches three files:
   - one helper added to `haikuShadow.ts`
   - one import and one argument in `LLMHelper.ts`
   - tests

   It changes nothing in `ProcessingHelper`, the Ollama branch, `loadStoredCredentials` or any other key setter.
4. **The tests fail without the fix and hold no real key: PASS, with M1 and L3.**
   - The report's run before the fix showed tests 1 and 4 failing (2 failed / 16 passed).
   - Test 3 catches a missing `.trim()`, because `'   '` is truthy.
   - Test 2 catches reversed precedence (env before stored).

## Findings

### M1 (Medium): the existing "no Claude key" test now depends on the shell, and when it fails it prints the real key
- **Where:** `electron/LLMHelper.haikuShadow.test.ts:170-179`. This test sits outside the new nested `describe`, so the `delete process.env.CLAUDE_API_KEY` in `beforeEach` (line 184) does not cover it.
- **Scenario:** someone runs vitest in a shell that exports `CLAUDE_API_KEY`, for example a launcher's key wrapper or the user's own terminal. With the fallback, `new LLMHelper('fake-gemini-key')` now passes the real key to the mocked `Anthropic` constructor, and `expect(ctorCalls).toHaveLength(0)` fails. Chai's failure message inspects the received array, roughly `expected [ { apiKey: 'sk-ant-…', … } ] to have a length of 0`. That prints the real key into the terminal and into any captured test log or transcript. No network call happens, because the SDK is mocked here.
- **Fix:** move the save, delete and restore of `CLAUDE_API_KEY` into the outer `beforeEach` and `afterEach` (lines 100, 109 and 127, beside `saved.hedge` and `saved.shadow`), and drop the nested copy. Calibrate it: run the file with `CLAUDE_API_KEY=test-key-not-real` exported in the shell, which must give 18/18. Without the move, line 176 fails.

### L1 (Low): other hedge test files can now make a REAL Anthropic call with the shell's key
- **Where:** `LLMHelper.verbalHedge.test.ts`, `LLMHelper.stallFallback.test.ts`, `LLMHelper.abortOnClose.test.ts`, `LLMHelper.verbalPrimary.test.ts` and others. They set the verbal-hedge env and build `new LLMHelper('fake-gemini-key')`, but they do not mock `@anthropic-ai/sdk` (grep: only `LLMHelper.haikuShadow.test.ts` mocks it) and do not clear `NATIVELY_HAIKU_SHADOW`.
- **Scenario:** a shell with both `NATIVELY_HAIKU_SHADOW=1` and `CLAUDE_API_KEY` set, such as a flight shell that runs a guard-chain test pass, runs these suites. Before the fix, the shadow skipped because no key was stored. Now every hedge test fires a detached real `claude-haiku-5-5` request. That means spend, network inside a unit suite, and an unhandled request running past the test. This is the same pattern as the 2026-10-29 cal network leak. No record is written, because `process.type` is not `'browser'` under vitest.
- **Fix (pick one):**
  - delete `NATIVELY_HAIKU_SHADOW` in those files' `beforeEach` (or in a vitest `setupFiles` entry that clears it together with `CLAUDE_API_KEY`); or
  - at minimum, never run the unit suites from a shell that sets the shadow flag, and document that rule beside the launcher.

### L2 (Low): the shadow's error text is not redacted, and one SDK path can echo the key value
- **Where:** `electron/llm/haikuShadow.ts:92-94`. `msg` goes verbatim into the console line (`failed: ${msg}`) and into the record's `error` field.
- **Scenario:** the key contains an internal CR, LF or NUL, for example a double-quoted `.env` value with `\n`, or a stored key pasted across lines. `.trim()` removes only the ends, and the stored key is not trimmed at all. The SDK's `buildHeaders` → `new Headers()` (client.js:224, outside the fetch `.catch`) then throws undici's TypeError, which quotes the rejected value: `Headers.append: "<value>" is an invalid header value.` That puts the key into `natively_debug.log` and `haiku-shadow.jsonl`, a file in a OneDrive-synced folder. This is unlikely, and the path existed before for stored keys, but the fix extends it to the env key.
- **Fix (two lines):** `const msg = String((e as Error)?.message ?? e).split(a.apiKey).join('[redacted]');`. Or record only `e.name` and `(e as any).status`. Then make L3's mock error contain the key, so the test proves the redaction.

### L3 (Low): the error-path half of test 4 cannot fail
- **Where:** `electron/LLMHelper.haikuShadow.test.ts:232-237`. The `'reject'` mock throws `new Error('async boom')`, which never contains the key. So the assertions that the key appears in no record and no line hold whatever the shadow does with `msg`. The success-path half is calibrated, because it failed before the fix.
- **Fix:** with L2, add a mock mode that throws an Error whose message includes the key it was given (`ctorCalls.at(-1).apiKey`). Assert that the record and the lines do not contain `FAKE`. Break it by removing the redaction and watch it fail. Without L2, either drop the claim that the test covers the error path, or note that it is vacuous.

## Not checked
- No test or tsc run by the reviewer. The pass counts (18/18, 62 across 4 files, 6 known tsc errors) are the implementer's.
- I did not see a real 401 body from the API. The body shape above is the documented, stable one, and the SDK code that wraps it was read at 0.74.0.
- Whether the flight's launcher actually exports `CLAUDE_API_KEY` or `NATIVELY_HAIKU_SHADOW` into a shell that also runs vitest. This decides whether M1 and L1 are live today or latent.
- Semantics, for the record: a user who clears their stored Claude key in Settings still gets a shadow call from the env key. This is opt-in measurement only (`NATIVELY_HAIKU_SHADOW=1`), so it is not a finding.
