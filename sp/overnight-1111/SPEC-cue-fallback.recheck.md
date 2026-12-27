# Re-check: SPEC-cue-fallback.md (Revision 1)

Re-checker: fresh Opus subagent, 2026-11-11 (wrote neither the spec nor the first review). Base: MAIN
`fix/coding-style-suffix-all-gemini` @ 2ebbba56, read via `git show 2ebbba56:<path>` only. No code was run.

**Verdict: READY WITH FIXES.** All 9 findings are closed. The revision adds 3 new defects, all of them spec edits
(N1-N3 below). Both new open risks are acceptable as named.

## Findings from the first review

| # | Status | Evidence |
|---|---|---|
| B1 | CLOSED | §2 holds `{turnId, ac}`; the abort fires only on a same-turn `runWhatShouldISay` (next to `startGeneration`, `IntelligenceEngine.ts:476`) or on `reset()`. The stale check is now `ac.signal.aborted`, with no generation-id check. Verified: `startGeneration` (`:102-106`) aborts only `generationAbort`; `abortCurrentAnswer` (`:108-110`) only calls it. So a separate `ac` survives the next turn. The same-turn supersede reuses the turnId (`main.ts:2379`, `replaceAnswer` + `turnId`). Tests c / c' / c'' and the calibration rows "abort on any new generation → c'" and "drop same-turn abort → c" are present. |
| I1 | CLOSED in substance; see N2 for a defect in the predicate | `pipelineDecided` is at `routerArbiter.ts:99-102` (`!t \|\| decision.shown === 'pipeline'`). Mode `'appended'` exists (`:36`, set at `:305`), so the 3-line `isAppended` works. `routerEnabled` is `main.ts:984`; `routerArbiter` is `:991`, built at `:2757`. The gate is read synchronously after `emit('suggested_answer')`, which `routerWiring.onFinal` has already handled. |
| I2 | CLOSED | `trimCues` maps and never filters (`verbalStreamFilter.ts:727-735`). A dangling-word pop can also yield `""`; the blank drop covers that too. The engine sets `if (t.cues.length) pendingCues = t.cues` (`:503`), so `['']` is shown. The miss is defined as every cue blank. Fallback blanks are dropped → `empty`. The impossible row is removed. |
| I3 | CLOSED | (b) asserts that the returned promise resolves. Calibration rows: await → b, flag → g, head → test 3; plus gate, M1 and abort scope. The seam test uses a `vi.mock` of `@google/genai` with `generateContent` and a `fetch` counter = 0. |
| I4 | CLOSED | The counter is `sent`; `started >= sent + failed` is accepted; "shown" means the overlay only; §4 lists all 10 matchers. |
| M1 | CLOSED | The sentinel is yielded after prose (`WhatToAnswerLLM.ts:504-506`), and `:562` tests only `startsWith`. §1.5 uses `includes`. f has an M1 row with a calibration. |
| M2 | CLOSED | The startup try is at `main.ts:3809-3822` (`describe*AtStartup` lines, `app.exit(1)` in the catch). `switchOn` throws on a bad value (`turnFeed.ts:11-17`). |
| M3 | CLOSED | g = zero calls, no event, no `/cue fallback\|\(fallback\)/` line, and identical `cues: []` + marker lines. |
| M4 | CLOSED | The screenshot turn sets `intent = 'coding'` (`main.ts:2370-2373`), and typed chat does not use `runWhatShouldISay`. Both reasons are now in §1. |

## New defects introduced by the revision

**N1 (important). The `onCues` signature change breaks 14 existing pins, whether the flag is on or off.**
- §1 Plumbing makes WhatToAnswerLLM call `onCues?.(c, cueRuleSent)` unconditionally (`:424`).
- vitest's `toHaveBeenCalledWith(x)` fails when the call has an extra argument. The affected assertions:
  - `WhatToAnswerLLM.cues.test.ts:39,48,68`
  - `WhatToAnswerLLM.hedgeCues.test.ts:81,92,105,117,132,149,175,193,206`
  - `verbalFallback.test.ts:147`
- §5's line "flag off … onCues' second argument is ignored" is true at runtime, but the suite is not untouched.
- Fix (either one):
  - (a) Keep `onCues(c)` as it is. Add a separate optional `onCueRule?: (sent: boolean) => void`, called once beside the `cue rule:` log (`:333-337`). This breaks zero pins and is the smaller diff.
  - (b) Name the 14 edits in §6 as pin changes, in their own reviewed commit.

**N2 (important). The gate denies a hint to a visible pipeline bubble after a Live turn is superseded.**
- `onSupersede` (`routerArbiter.ts:391-399`) turns mode `live`/`appended` into `'pipeline'` and sends the replacing stream. But `decision.shown` stays `'live'`.
- So `pipelineDecided` is false and `isAppended` is false. The gate says `live-shown` for a pipeline bubble that is on screen.
- That case is a whole-turn supersede of a Live-routed turn, which is not rare. The `skipped` count also overstates "Live shown".
- Fix: replace the pair with ONE mode-based accessor, `pipelineVisible(id) = !t || t.mode === 'pipeline' || t.mode === 'appended'`.
  - Mode `'pipeline'` is set only by `release` (pipeline decided, `:240`) or by a supersede (`:399`). This also keeps `!t` = flag-off/evicted, as today.
  - Gate = `!routerEnabled || arbiter.pipelineVisible(id)`.
  - Add a test-5 row for a Live → superseded turn (true), and a calibration break "pipelineDecided-only → that row fails".

**N3 (minor). Seam wiring is missing in two places.**
- main wires the engine through `intelligenceManager` (`main.ts:2766` uses `intelligenceManager.setTurnHistorySink`, which delegates at `IntelligenceManager.ts:282-284`). §3 says "the engine gets `setCueFallbackGate`" but names no IntelligenceManager pass-through. Add it, plus a test-5 pin.
- §2 says `reset()` is "meeting end". It also runs on key swap (`resetEngine`, `ipcHandlers.ts:988-1051`), on `initializeLLMs` / `reinitializeLLMs` (`IntelligenceManager.ts:246,251`) and on Ctrl+R (`:455-462`). Aborting the hint there is correct, because the client is swapped or the session is wiped. Fix the wording only.

## Probes the brief asked for

- **Hint lifetime vs the bundle-2 queue: OK.**
  - The queue releases on `suggested_answer_end` (`main.ts:2787-2789`), which is emitted in the finally (`:597-602`) after the fire-and-forget launch.
  - The next turn's `startGeneration` and the queue's `abortCurrentAnswer` no longer reach the hint's `ac`.
  - The hint emits no token or end event, so QB1/QB2/I1 and `answerOutcome` (`:2791`) are untouched.
- **Single-slot residue (minor, accepted).** `this.cueFallback` holds one entry. If turn B's hint replaces turn A's and A is then superseded, A's hint cannot be aborted. `answerHead` plus `isStreaming !== true` drops its event. Keying a `Map<turnId, ac>` would remove this; it is optional.
- **Gate timing vs the route decision: OK.**
  - The gate is read after `suggested_answer`, which the arbiter has already seen.
  - The decision deadline is `q + DECIDE_MS` (2000 ms, `routerArbiter.ts:32`). At dispatch, `tryDecide` runs immediately and a timer covers the rest (`:111-113`).
- **Double hint: none found.**
  - At most one trigger per generation (the once-guard `:416-419`).
  - A same-turn supersede aborts the pending hint before the new answer can trigger.
  - A hint that has already landed is dropped by the restart (`answerMessages.ts:193` today; keyed `replaceFirstOfTurn` builds a fresh object).
  - `applyFallbackCues` targets one bubble (the LAST match). The append bubble's "(full answer)" is a separate `label` field (`routerArbiter.ts:372`), not text, so `startsWith(answerHead)` still matches it.
- **Flag off is byte-identical at runtime** (no call, event or line). It is not identical in the test suite: see N1.
- **The renderer address exists on the flag-off router path.** `storedTag` keeps `turnId` on unkeyed bubbles (`answerMessages.ts:104-107`).

## The two new open risks

- **Route undecided at the gate: ACCEPTABLE AS NAMED.**
  - The window closes by `q + 2000 ms`, which is at or before dispatch + 2 s.
  - A non-failure pipeline answer that has fully finished streaming inside it is close to impossible. Placeholder failures are already excluded.
  - Suggest §8 state that bound instead of "rate unknown".
- **Late append, the "(full answer)" bubble without a hint: ACCEPTABLE AS NAMED.**
  - It needs Live still streaming at pipeline end, then a stop, incomplete or cap append (`:290-298`). That is plausible but a minority.
  - Suggest one diag line when `append()` runs on a turn whose hint was skipped (or a `skipped reason=live-streaming` variant read at gate time from `live.phase`), so the smoke can tell it apart from a true Live-shown skip. Optional.

## Not checked

- No code was run.
- The `isNegotiationCoaching` field name used by the §3 target was not verified in `NativelyInterface.tsx`.
- How often a Live-routed turn is superseded (the N2 rate) and how often a turn is appended were not measured. The `[Router] superseded` and `appended` diag lines would give them.
- MAIN's working tree may differ from 2ebbba56. Only the commit was read.
