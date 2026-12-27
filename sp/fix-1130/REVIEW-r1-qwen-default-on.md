# Re-review r1: Qwen fallback ON by default (fix round d7f99209..15e10619)

Reviewer: Opus, read-only (no tests run; files read at 15e10619 with git show).

## Verdict: APPROVED
F1 and F2 are addressed; the startup-line Low (F6) is addressed without changing the '1' text that QF readers pin. Nothing weakened. Two Lows below, neither blocks.

## (1) F2: vitest.setup.ts
- Registered: vitest.config.ts:9 `setupFiles: ['electron/vitest.setup.ts']` (the existing entry; the include covers electron/** and src/**). setupFiles run before EVERY test file, so each file starts with NATIVELY_QWEN_FALLBACK='0', also overwriting anything a previous file in the same worker left behind.
- Per file, not per test. A within-file leak needs a test that changes the var without restoring it. The only in-test changes are FR1 (qwenBreaker.test.ts:369-370) and T9 (qwenFallback.hedge.test.ts:176-177). Both files snapshot ENV at module load (now '0'), set '1' in beforeEach and restore the snapshot in afterEach (qwenBreaker.test.ts:24-41, qwenFallback.hedge.test.ts:24-44), so the unset variant cannot leak. hedgeBaseline/qwenDrill use the same pattern. LLMHelper.qwenRunnerOptions uses vi.stubEnv + vi.unstubAllEnvs, which restores the pre-stub value ('0'). qwenFallbackMeeting, qwenQuitRelease and qwenShadow pass env objects explicitly. No test replaces process.env wholesale (grep `process.env =`: none).
- Fetch wrapper and stubbing: vi.stubGlobal('fetch') replaces the wrapper and unstubAllGlobals puts it back. OllamaDetectionClient.test.ts assigns globalThis.fetch = fetchMock directly, which also bypasses it. Every Qwen call site looks up globalThis.fetch at call time (qwenFallback.ts:178, qwenLocal.ts:42), so stubs are honoured. Only ports matching `:11434` on 127.0.0.1, localhost or [::1] are blocked; everything else goes to the real fetch unchanged. No MockAgent, msw or nock in the repo, so nothing intercepts below fetch that the wrapper would pre-empt.

## (2) F1: the three tests
- FR1 `it.each([['1'],[undefined]])` (qwenBreaker.test.ts:369). For unset, the var is deleted BEFORE openIt, so the three overloads are counted with the default on. The assertion `back started at 2500ms reason=qwen-back-dead` can only hold if the Qwen back was started and refused (ollama 'refused'). That is the LLMHelper rescue path the old copy never reached. The old dead-input copy was removed.
- T9 (qwenFallback.hedge.test.ts:176) asserts `qwen leg: failed: .*ECONNREFUSED`, so the leg really starts in both variants.
- Warm-up (qwenFallbackMeeting.test.ts:113) runs for ON and `{}`. Under a default-off mutation, `.resolves.toBeUndefined()` alone would still pass (the off path returns undefined), but the ECONNREFUSED line assertion fails, so the unset case is pinned. The removed copy's breaker-reset assertion sits behind the same gate as the warm-up (qwenFallback.ts:229-232) and is pinned for '1' at :43-62. Nothing is lost.
- The implementer's mutation (default reverted to off: exactly the 3 unset variants fail) matches what these assertions predict. I did not re-run it.

## (3) Startup lines
- '1' (also ' 1 ', trimmed): unchanged, `[Main] qwen fallback: on model=...` and `[Main] qwen shadow: disabled (NATIVELY_QWEN_FALLBACK=1)` (pinned at qwenFallback.test.ts:66-71, plus a not-/default/ check at :63).
- Unset, empty or whitespace: `on (default) model=...` and `disabled (NATIVELY_QWEN_FALLBACK (default))`. '0': `[Main] qwen fallback: off` (unchanged).
- Readers: in the repo only qwenFallback.test.ts (none outside tests). Lab: read-smoke-qf.mjs:579-580 writes the exact '=1' text into its synthetic calibration log. guard-qf-rows.mjs:18 and :29 require exactly '1' for QF flights and smokes, so their real logs keep the old text, and guard-qf-rows.mjs:10-11 (the startup line) still matches. read-smoke-qf.mjs:220-221 match `/qwen fallback: on /` and `/qwen shadow: disabled/`, which also match the default text, so a default-run log would correctly read "present". Nothing breaks.

## (4) Weakened?
No. The removed copies were duplicates (F1) or are now covered by the parametrized tests. No assertion was loosened, and the '1' pins are unchanged.

## Findings
**L1 (Low): the backstop is not "loud" on the hedge and warm paths, so the report's proof overreaches.** Report "Fix round 1": "Full suite stays green, so no test reaches Ollama unstubbed." The wrapper's error (vitest.setup.ts:15) is thrown inside `await fetchImpl(...)` in async functions (qwenLocal.ts:54, qwenFallback.ts:186/207). Production catches it there as one `qwen leg: failed` or `qwen warm: failed` log line. Failure scenario: a future test sets '1' without stubbing fetch. Ollama is no longer contacted (the real risk is gone), but the test stays green and only a log line shows it. The real protection is the per-file '0'. Optional fix: also record hits in a module array and fail in a global afterEach. Not required.
**L2 (Low/nit): the wrapper throws synchronously instead of returning a rejected promise.** For a non-awaited `fetch(...).catch(...)` call to :11434, the error would escape the .catch. All current :11434 call sites are awaited (qwenFallback, qwenLocal, OllamaManager.ts:59, main.ts:3052), so nothing is affected today. `return Promise.reject(new Error(...))` would match fetch's contract.

## Not checked
I did not run vitest, the mutation, or tsc; gate numbers are the implementer's. I did not check whether code reaching :11434 through axios/http (not fetch) bypasses the backstop; the call sites found all use fetch. I did not check whether lab readers of non-QF run logs parse the startup line (F3 area, controller-owned). Worker env isolation for the threads pool was not verified, and it is moot because setup re-sets the var per file.
