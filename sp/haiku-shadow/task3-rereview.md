# Task 3 re-review: fix round 1 (c4bab4d3 → b3cd1b9f)

Reviewer: Opus, 2026-11-03. Scoped re-review: rulings resolved + anything new. Static only: no tests run, no network, .env not read, no edits.

## Verdict: APPROVE

Count: 0 High, 0 Medium, 0 Low (1 note, no action).

## Rulings

- **M1: RESOLVED as specified.** `CLAUDE_API_KEY` save/delete/restore now sits in the outer `beforeEach`/`afterEach` (test file lines 100, 116, 133) beside `hedge`/`shadow`; the nested copy is gone. The "no Claude key" test (172-181) is now covered. `saved.claude` is captured at collection time, after the setup file has already deleted the var, so restore always deletes. That is correct, not a leak. The implementer's calibration (mutant with the outer delete and the setup file removed fails 17/18) is the one the review asked for.
- **L1: RESOLVED.** `electron/vitest.setup.ts` deletes `NATIVELY_HAIKU_SHADOW` and `CLAUDE_API_KEY`. `vitest.config.ts` gains `setupFiles: ['electron/vitest.setup.ts']`.
  - The config still loads. The change adds one valid key to `test`, and the path resolves against the config root, so it also works under the memory's `--root MAIN` from a temp cwd. No other vitest config or `--config` use exists (`package.json`: `vitest run`). `vite.config.mts` is not used by vitest when `vitest.config.ts` exists.
  - Setup files run before each test file is imported, so the deletes happen before any test's own top-level or `beforeEach` assignments.
  - No existing test depends on those vars. A grep of `electron/`, `src/` and `scripts/` finds `CLAUDE_API_KEY` and `NATIVELY_HAIKU_SHADOW` only in `LLMHelper.haikuShadow.test.ts` (which sets what it needs), the production code (`haikuShadow.ts`, `LLMHelper.ts` comment, `ProcessingHelper.ts:39`) and `interview60.judge.mjs`. The `.mjs` judge is run by node, not vitest, so the setup file does not touch it.
  - Coverage of the guarantee: the shadow is the only env-driven Anthropic path. The other two `new Anthropic(...)` sites (`LLMHelper.ts:200`, `262`) take an explicit stored key, never the env. No production code reads `ANTHROPIC_API_KEY`, and the shadow always passes `apiKey` explicitly, so the SDK's own `ANTHROPIC_API_KEY` default cannot be reached through it.
- **L3: RESOLVED (comment option).** Test 4's title now says the error half is not a redaction proof. This is the review's "without L2" option.
- **L2: not applied (allowed under "Lows only if trivial").** It needs a production edit and a new mock mode. The residual is stated correctly in the report: an internal CR/LF/NUL in a key makes undici quote the value. The follow-up is named.

## Nothing new introduced

- The diff touches 3 files: the haikuShadow test (+5/-4), `electron/vitest.setup.ts` (new, 4 lines), and `vitest.config.ts` (+1). `git diff --stat c4bab4d3 b3cd1b9f` confirms this. Production code is byte-identical to c4bab4d3. The only "comment" change (L3) is a test title.
- The diff file in the lab is identical to `git diff c4bab4d3 b3cd1b9f` on all +/- lines. It differs only in context width.
- No real key appears: 0 `sk-ant` in the diff. `git grep sk-ant-` over the committed tree finds only the two UI placeholders `sk-ant-...` (AIProvidersSettings.tsx:596, HelpSettings.tsx:1132), both pre-existing. The test values are `test-key-not-real`, `sk-fake-claude` and `fake-gemini-key`.
- Note (no action): `scripts/build-electron.js` transpiles every `electron/**/*.ts`, so `vitest.setup.ts` will emit a `dist-electron` file. Nothing imports it, and test files are already emitted the same way, so it is harmless.

## Not shown

- No test or tsc run by me. The pass counts (18/18 with and without an exported key, 62/62 in 4 files, the same 6 tsc errors) and the 9-line vs 0-line shadow calibration are the implementer's.
- The full suite was not run by anyone. The grep shows no dependent test, but a test that reads the vars indirectly through a helper outside `electron/`, `src/` or `scripts/` would not be caught.
- A vitest run that bypasses this config (an ad-hoc `--config` pointing at another file) would bypass the setup file. None exists today.
- L2's residual risk remains open until its follow-up lands.
