# Report: qwen default ON (fix/qwen-default-on, base b22bb66d)
Commit: see `git log fix/qwen-default-on` (single commit, "feat(qwen): local Qwen fallback is ON by default ...").

## Source changes
- electron/llm/qwenFallback.ts: qwenFallbackEnabled (unset/''/'1' on, '0' off, else throw naming NATIVELY_QWEN_FALLBACK with "1"/unset = on, "0" = off); doc comments updated. describeQwenFallbackAtStartup unchanged in format ('0' -> `[Main] qwen fallback: off`; on -> today's two lines, also for unset/empty).
- electron/llm/qwenShadow.ts: qwenShadowEnabled = fallback value trimmed === '0' AND shadow === '1'; never throws; still no import between modules.
- electron/test/golden/interview60.run.mjs appStop: release unless flag trimmed is '0' (opts?.releaseQwen !== false kept). `process.on('exit', appStop);` untouched (line 578).
- Comments only: electron/main.ts (2 lines), electron/LLMHelper.ts (2 comments).

## Item 4: every reader
- qwenFallback.ts: qwenMeetingStart/End, describe...: via qwenFallbackEnabled, follow the rule automatically.
- LLMHelper.ts:601 preferredOllamaModel (qwenFallbackEnabled()): follows the rule; now picks Qwen by default when listed (intended consequence, test 'flag on' in LLMHelper.qwenRunnerOptions.test.ts).
- LLMHelper.ts:3629 `qwenOn = qwenFallbackEnabled()` (hedge) and :3661 qwenShadowEnabled(): follow the rule.
- main.ts:2129 drill guard `qwenOn: qwenFallbackEnabled()`: follows the rule, no edit (main.qwenWiring.test pins the exact line). Drill is still harness-only; with default ON its 'qwen-off' refusal now fires only with '0'.
- main.ts:3829 describeQwenFallbackAtStartup: throws on junk as before.
- interview60.run.mjs:244 only direct `=== '1'` reader: changed. No other readers in electron/ or electron/test/golden/*.mjs.

## Tests changed/added
- qwenFallback.test.ts: rewritten flag table (unset, '', '  ', '1', ' 1 ' on; '0', ' 0 ' off; yes/true/2/on/off/false throw with message regex); shadow rule (unset+shadow1 off; '0'+shadow1 on; bad value no throw; complement agreement for unset/''/1/0); startup lines for '0', unset, '' .
- qwenShadow.test.ts 'is off unless exactly 1...' now sets '0'.
- '0' made explicit: hedgeBaseline.test.ts (beforeEach), qwenBreaker.test.ts 'flag off', qwenFallback.hedge.test.ts 'flag off', qwenFallbackMeeting.test.ts (OFF const; second spelling ' 0 '), qwenQuitRelease.test.ts (OFF), LLMHelper.qwenRunnerOptions.test.ts (beforeEach + 'flag off').
- Default-ON, no Ollama (flag unset, fetch ECONNREFUSED), NEW: qwenFallbackMeeting 'default ON, no Ollama ... warm-up does not throw' (also meeting end); qwenFallback.hedge 'default ON ... stalled Gemini leg still answers from Gemini at 12 s'; qwenBreaker 'default ON ... three 3.1 overloads open the breaker; next answer still from Gemini'. Red before the source change (flag unset = off then), green after. All three behaviours were true in code; nothing patched beyond the flag rule.

## Gates
- vitest full (worktree, with dist-electron junction to MAIN's build so interview60.prompts.test.ts resolves): Test Files 196 passed | 4 skipped (200); Tests 2541 passed | 80 skipped (2621). Without that junction that one file fails to import (dist-electron is gitignored, absent in a fresh worktree). Brief's baseline said 2644 pass; here 2541 + 80 skipped. I did not run the baseline commit to compare the skip count.
- tsc -p . : exit 0, no errors. tsc -p electron/tsconfig.json: exactly 6 errors (GeminiLiveRouter.ts:127, ipcHandlers.ts:3491 x2, 3494, KnowledgeOrchestrator.ts:349, 351), all pre-existing, 0 added.

## Not done / notes
- dist-electron and node_modules are junctions in the worktree (dist-electron is untracked/ignored; do not recursively delete).
- Launchers/docs elsewhere that set `NATIVELY_QWEN_FALLBACK=1` are unaffected (still on). Anything that relied on unset = off (drills in lab scripts outside electron/) was not searched.

## Fix round 1 (commit 15e10619, on top of d7f99209)
- F2: electron/vitest.setup.ts (existing setupFiles entry) now sets NATIVELY_QWEN_FALLBACK='0' at the start of every test file, and wraps globalThis.fetch so a call to 127.0.0.1/localhost/[::1]:11434 with the real fetch throws "test reached Ollama ... stub fetch". vi.stubGlobal('fetch') replaces the wrapper, so stubbing tests are unaffected. Proven with a throwaway test (env is '0', real fetch to :11434 throws; file removed). Full suite stays green, so no test reaches Ollama unstubbed. Tests needing it on already set '1'; default-on tests delete the var inside the test (beforeEach restores '0'-saved value).
- F1: copied tests removed; parametrized over ['1', unset]: qwenBreaker FR1 (real stall, Qwen back refused, real 3.1 back starts: path exercised), qwenFallback.hedge T9, qwenFallbackMeeting 'a failed warm-up is one line and never throws' (start + end). Mutation: with qwenFallbackEnabled's default temporarily reverted to off, exactly the 3 unset variants failed (68 passed); restored.
- Low: startup lines. '1' unchanged. Unset/empty: `[Main] qwen fallback: on (default) model=... ` and `[Main] qwen shadow: disabled (NATIVELY_QWEN_FALLBACK (default))`. Test updated (also asserts '1' output has no "default"). Note read-smoke-qf.mjs:580 pins the exact '=1' text; unaffected for flag '1'.
- Gates: vitest Test Files 196 passed | 4 skipped (200); Tests 2541 passed | 80 skipped (2621). tsc -p . clean; electron tsconfig 6 errors (the pre-existing 6).
- The 80 skips are recorded-run replay tests that skipIf the lab run data is absent in the worktree (fs.existsSync of run dirs): interviewerTurn.bundle2Replay (49), interviewerTurn.paraphraseReplay (15), interview60.metrics (4), interview60.pass-record (4), earSilence (2 of 17), interviewerTurn.reviveReplay (2 of 8), interview60.turns-finals (2 of 5), earlierQuestion.parity (1), ChipDeduper.paraphraseReplay (1). They run in MAIN where the data exists, which explains 2646 pass / 5 skipped there. Not run here.
- F3 (lab guards outside the repo) not touched: out of this repo.
