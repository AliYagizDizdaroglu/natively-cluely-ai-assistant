# Task 4 Report: Engine log line, cues on the first token, IPC and types

## What I implemented

Exactly the five edits named in the brief, verbatim:

1. **`electron/IntelligenceEngine.ts` line 46** — `IntelligenceModeEvents['suggested_answer_token']` type widened to `(token, question, confidence, replace?, cues?)`. (This also formalized `replace?: boolean`, which callers were already emitting but the type hadn't declared — the brief's given code included that fix.)
2. **`electron/IntelligenceEngine.ts` ~line 404** — the `generateStream(...)` call now passes an `onCues` 8th argument. `onCues` logs `[Answer] cues: <JSON array>` on every call (contract: exactly once per verbal stream) and stashes the cues in `pendingCues` only when non-empty.
3. **`electron/IntelligenceEngine.ts` token loop, both emit sites** (model-source branch ~line 438, plain branch ~line 447) — each now reads `pendingCues ?? undefined` into a local `cues`, resets `pendingCues = null`, and passes `cues` as the emit's 5th argument. Net effect: the first content-bearing token after `onCues` fires carries the cues; every token after that carries `undefined`. A sentinel-only token that strips to empty (`if (!stripped) continue`) does *not* consume `pendingCues`, so the cues still land on the next real content token.
4. **`electron/main.ts` lines 2422–2427** — the `suggested_answer_token` forwarder takes a 5th `cues?: string[]` parameter and spreads `...(cues ? { cues } : {})` into the IPC payload, so `cues` is present only on the token that carries it. `IntelligenceManager.forwardEngineEvents` needed no change — it already re-emits with `(...args: any[])`, confirmed by reading it (electron/IntelligenceManager.ts:234-238).
5. **`electron/preload.ts` line 780** and **`src/types/electron.d.ts` line 197** — the `onIntelligenceSuggestedAnswerToken` callback data type gains `cues?: string[]`. Bodies unchanged (preload's subscription just passes `data` through, untyped at that point).

New test: `electron/IntelligenceEngine.cues.test.ts`, exactly as given in the brief's Step 1.

## Ambiguity resolution (as pre-flagged in the task context)

The brief anticipated the test might need `contextOverride: '[INTERVIEWER]: ' + QUESTION` if the engine refuses an empty `SessionTracker`. I traced `runWhatShouldISay` (electron/IntelligenceEngine.ts:242-404): `whatToAnswerLLM` is constructed unconditionally in the constructor (line 127), and with no `contextOverride` the code falls to the `else` branch that builds `preparedTranscript` from the (empty) context items and pins the settled question onto it — no early return on an empty session. I ran the test exactly as written in the brief (no `contextOverride`) and it failed/passed for the cues-specific reasons only, never for an empty-session refusal. **No test modification was needed.**

## TDD evidence

**RED** — `node node_modules/vitest/vitest.mjs run electron/IntelligenceEngine.cues.test.ts` (before implementation):

```
 ❯ electron/IntelligenceEngine.cues.test.ts (2 tests | 2 failed)
   × runWhatShouldISay carries the cue block > logs the cues once, attaches them to the first token only, and keeps the full-answer line prose
     → expected undefined to deeply equal [ 'thirty gigabytes in float32', …(1) ]
   × runWhatShouldISay carries the cue block > no block: an empty cues line is logged and no token carries cues
     → expected [ …(7) ] to include '[Answer] cues: []'

 Test Files  1 failed (1)
      Tests  2 failed (2)
```

Both failures are exactly what the brief predicted: no `[Answer] cues:` line was logged, and `emits[0].cues` was `undefined` (because `generateStream` wasn't yet called with an `onCues` argument, so the stub's `onCues?.(cues)` was a no-op).

**GREEN** — same command after implementation:

```
 ✓ electron/IntelligenceEngine.cues.test.ts (2 tests) 14ms

 Test Files  1 passed (1)
      Tests  2 passed (2)
```

**Step 4 — all four named test files**, `node node_modules/vitest/vitest.mjs run electron/IntelligenceEngine.cues.test.ts electron/IntelligenceEngine.pinnedQuestion.test.ts electron/IntelligenceEngine.cooldown.test.ts electron/IntelligenceEngine.codingAdvisory.test.ts`:

```
 ✓ electron/IntelligenceEngine.cues.test.ts (2 tests) 15ms
 ✓ electron/IntelligenceEngine.codingAdvisory.test.ts (2 tests) 28ms
 ✓ electron/IntelligenceEngine.cooldown.test.ts (2 tests) 40ms
 ✓ electron/IntelligenceEngine.pinnedQuestion.test.ts (3 tests) [passed]

 Test Files  4 passed (4)
      Tests  9 passed (9)
```

`cooldown.test.ts` and `codingAdvisory.test.ts` print pre-existing stderr noise (`this.llmHelper.getCurrentModelId is not a function`, `yield* ... is not async iterable`) — these tests use a stub `LLMHelper` (`{} as any`) and don't mock `generateStream`, so the real method's internal fallback/error path runs and is caught. This is unrelated to my change: it's triggered by the missing `getCurrentModelId` on the stub helper, not by the new trailing `onCues` parameter, and both tests were already green (asserting cooldown/intent-routing behavior that doesn't depend on the streamed answer succeeding).

## Type check

`node node_modules/typescript/bin/tsc -p electron/tsconfig.json --noEmit 2>&1 | grep -c "error TS"` → **6** (unchanged from baseline). Confirmed none of the 6 are in the files I touched:

```
electron/audio/GeminiLiveRouter.ts(125,44): error TS2339
electron/ipcHandlers.ts(3433,18/38): error TS2339 (×2)
electron/ipcHandlers.ts(3436,31): error TS2339
electron/knowledge/KnowledgeOrchestrator.ts(349,35 / 351,25): error TS2322 (×2)
```

## Files changed

- `electron/IntelligenceEngine.ts` (modified)
- `electron/IntelligenceEngine.cues.test.ts` (new)
- `electron/main.ts` (modified)
- `electron/preload.ts` (modified)
- `src/types/electron.d.ts` (modified)

Commit: `d648ff3` — `feat(cues): log the cues once and send them on the first prose token`, trailer `Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>` included. `git status` is clean after commit; only these five files were staged (verified via `git status --short` before `git add`, and `git show --stat` after commit).

## Self-review

- **Completeness**: all six brief sub-steps (a–f) implemented verbatim; test file matches Step 1 verbatim.
- **Quality**: names (`pendingCues`, `onCues`, `cues`) match the brief exactly and match what they do; the brief's own comments (retained verbatim) explain the *why* — block-close timing, one-log-line-per-answer rationale, the `cues` payload analogy to `replace`.
- **Discipline**: no file touched beyond the five named. Confirmed `IntelligenceManager.ts` needed no change by reading `forwardEngineEvents` (spreads `...args` generically). Confirmed `src/components/NativelyInterface.tsx` (the renderer consumer, Task 5's job) was left untouched — grepped for all consumers of `onIntelligenceSuggestedAnswerToken` and found only the renderer (out of scope) and the two files I already updated (preload, electron.d.ts). Found a `NativelyInterface.tsx.orig` backup file in `src/components/` — already tracked in git from before this task (confirmed via `git ls-files`), unrelated to cue mode, not modified.
- **Testing**: RED observed before GREEN, for the reason the brief predicted. Test output for the new file is pristine (no stderr). Verified via grep that no other test file references `suggested_answer_token`, so the additive (trailing-optional-arg) interface change carries no hidden-coupling risk beyond the four files run.

## Issues or concerns

None. The one flagged ambiguity (empty-session refusal) did not occur — documented above — so the test file is exactly as given in the brief with no modification.
