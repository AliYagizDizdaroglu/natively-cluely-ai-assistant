# Review: SPEC-cue-fallback.md

Reviewer: independent Opus subagent, 2026-11-11. Base checked: MAIN `fix/coding-style-suffix-all-gemini` @ 2ebbba56 (read only).

**Verdict: READY WITH FIXES.** All 4 fixes below are spec edits. None needs a new design.

## file:line claims

All 33 seam references were checked against 2ebbba56 and are accurate. That covers:
- `prompts.ts`: 199 / 206 / 209 / 219 / 230-241 / 2455 / 2463
- `WhatToAnswerLLM.ts`: 205-211 / 333-337 / 416-425
- `verbalStreamFilter.ts`: 439-457 / 476-535 / 724
- `IntelligenceEngine.ts`: 53-60 / 100-110 / 128 / 476-604 / 1079
- `LLMHelper.ts`: 41 / 3344-3376 (temperature 0.4 at 3358; abort wiring 3368-3371; call at 3372)
- `IntelligenceManager.ts`: 223-235
- `main.ts`: 2379 / 2736-2796 / 3810-3820
- `answerQueue.ts`: 138-163
- `preload.ts`: 788
- `electron.d.ts`: 199
- `NativelyInterface.tsx`: 927 / 960-982 / 2721
- `answerMessages.ts`: 16-34 / 151-207 (the restart that drops cues is at line 193)
- `turnFeed.ts`: 11-17 / 47 / 58
- `interview60.metrics.mjs`: 114-136
- `check-smoke-cues.mjs`

Instrument collision check, wider than the spec's. The spec verified 2 matchers; there are about 10. I also checked:
- `score-b1.mjs:223-224` (the pre-registered flight scorer)
- `cue-grader/extract.mjs:21,23`
- `cue-material-eq.mjs:46`
- `recount-inapp.mjs:12`
- `hold-read.mjs:41`
- `smoke-facts.mjs:33,49`
- `live-look-lines.mjs:21`
- `dist-proof.mjs:27`

Every one matches the literal `[Answer] cues:`, `[Answer] cues trimmed:` or `[Answer] cue rule:`. None of the proposed new lines (`cues (fallback):`, `cues trimmed (fallback):`, `cue fallback: …`) matches any of them. The spec's §4 claim holds; it should name all the matchers, not just two.

## Leanings

1. **Abort only on a supersede or replacement of the same turn: CONFIRMED.** The queue releases at `suggested_answer_end` (`main.ts:2789` → `answerQueue.ts:152-163`), and that is emitted in the same finally that launches the hint. So whenever a turn is queued, its `startGeneration` (`IntelligenceEngine.ts:476`) would kill the hint about 0.2-2 s later. The default A3 would therefore lose hints exactly in the busy stretches. → Finding B1.
2. **Manual paths (no turnId) out of scope: CONFIRMED.** `ipcHandlers.ts:2403 / 2430 / 2461` pass no turnId. Without one, `applyFallbackCues` has no safe address. Name it as a known gap (spec §8 already does).
3. **Skip the call when Live's answer is the one shown: CONFIRMED, but the engine cannot see that.** The arbiter lives in main (`main.ts:2757`), and the router is default ON (`main.ts:984`, `!== '0'`). Its pipeline tokens are held in modes `pending` and `live` (`routerArbiter.ts:361`). They are released only by `append` (`:302-314`); otherwise they stay hidden. So a hint sent directly is dropped silently, both on a Live-shown turn and on a turn that is later appended. → Finding I1.
4. **MINIMAL thinking: CONFIRMED.**
   - The app already sends `thinkingConfig: { thinkingLevel: "MINIMAL" }` on 3.1-lite in its warm-up calls (`LLMHelper.ts:3755`, `:3790`).
   - MINIMAL was the shipped verbal level through s50f (`geminiThinking.ts:1-18`, `:38`; first-token p90 1.6 s).
   - `GEMINI_THINKING_LEVELS` lists it (`geminiThinking.ts:20`).
   - Setting the level explicitly per call, and not reading the env var, is right.

## Findings

### Blocking

**B1. The stale check contradicts leaning 1.**
- §2's result-time check is `currentGenerationId === generationId`. It fails as soon as ANY newer generation exists, so with the abort narrowed to the same turn, a hint whose next turn started would still be dropped as `reason=stale`.
- Fix:
  - Hold `cueFallback: { turnId, ac } | null`.
  - In `runWhatShouldISay`, next to `startGeneration()` (`:476`), abort it only when `options.turnId === cueFallback.turnId`.
  - `reset()` (`:1079`, meeting end) aborts it whatever the turn. `abortCurrentAnswer()` (`:108`, the queue giving up on another turn) does not.
  - Replace the stale check with `ac.signal.aborted ? reason=aborted : emit`. The renderer's `answerHead` match is the final guard.
- Tests:
  - 2c keeps the same-turn abort case.
  - Add 2c': a different turn's `runWhatShouldISay` starts while the hint is pending → no abort, the event is emitted.
  - Add 2c'': `reset()` → `reason=aborted`.

### Important

**I1. Gate the call on what the arbiter shows (leaning 3).**
- Add one main-supplied predicate, in the same shape as `setTurnHistorySink` (`IntelligenceEngine.ts:135`): `setCueFallbackGate((turnId) => boolean)`.
- Main returns `!routerEnabled || arbiter.pipelineDecided(turnId) || arbiter.isAppended(turnId)`. `pipelineDecided` is at `routerArbiter.ts:99`; `isAppended` is a new 3-line accessor on `t.mode === 'appended'`.
- When the gate says no: log `skipped reason=live-shown` and make no call.
- Residual gap: a turn whose Live answer is still streaming when the pipeline ends and is appended later. The hint lands before the held bubble and is dropped. Name it in §8.

**I2. "Empty" is not well defined.**
- `trimCues` never shortens the list: `raw.slice(0, maxLines).map(...)` (`verbalStreamFilter.ts:727`). A notation-only line becomes `""` and is still shown. The engine shows `['']` as one empty cue line (`IntelligenceEngine.ts:503`).
- So test-1's row "raw-non-empty-trims-to-empty" cannot happen as written.
- Fix: define a miss as `cueRuleSent && t.cues.every(c => !c.trim())`.
- On the fallback's own reply, drop blank lines after `trimCues`. If none remain → `reason=empty`. Otherwise a `[""]` hint is counted as shown, and `wellformed` (`metrics.mjs:136`) fails it.

**I3. The tests do not pin everything that could break.** Add:
- (b) also asserts that the promise `runWhatShouldISay` returns resolves while the hint stub is still pending. `main.ts:2379` awaits it.
- §6.6 calibration also breaks "never blocks" (await the call) → (b) must fail.
- §6.6 also ignores the flag → (g) must fail.
- §6.6 also removes the `answerHead` check → test 3's mismatch row must fail.
- The seam test uses a real LLMHelper. Stub `@google/genai` with `vi.mock`, as `hedgeCues.test.ts:31` does but with `generateContent` added, and add a `fetch` counter asserting 0. This follows the cal-network-leak rule.

**I4. The instrument word "shown" overclaims.**
- `cues (fallback):` is logged in main at send time. The renderer's drop is silent (§8).
- Rename the counter `sent` in `check-smoke-cues` v6 and `interview60.metrics`.
- Only the overlay observation in the smoke counts as "shown".
- Accept `started >= sent + failed`: a quit mid-call leaves a `start` line with no result line.

### Minor

**M1. A failure after the first words still fires the call.**
- `WhatToAnswerLLM.ts:504-506` appends `[No answer — …]` after prose that has already streamed. `fullAnswer` does not START with the sentinel, so `placeholderFailure` stays false (`IntelligenceEngine.ts:562`) and the trigger fires.
- Fix: trigger condition 5 uses `fullAnswer.includes(NO_ANSWER_SENTINEL)`.

**M2. Read the flag where a bad value is refused cleanly.**
- Read it through `describeCueFallbackAtStartup()` inside the `main.ts:3809-3822` try block. That block already exits on a bad value. A throw inside the engine constructor bypasses it.
- The engine then reads the same `cueFallbackEnabled()`.

**M3. Simplify test 2g.**
- Its "fixture recorded from the current engine" would have to be recorded at 2ebbba56 BEFORE any edit. No git stash: the stash stack is shared.
- Simpler and equally strong: with the flag off, assert:
  - zero `generateContent` calls;
  - no `suggested_answer_cues` event;
  - no console line matching `/cue fallback|\(fallback\)/`;
  - the same `[Answer] cues: []` and marker lines as the flag-on run.

**M4. Typed chat and screenshot turns are excluded correctly; state why.**
- A screenshot turn: `main.ts:2370-2373` sets intent `coding` with images, which takes the coding route; that route never calls `onCues` (`WhatToAnswerLLM.ts:316-318`).
- Typed chat does not use `runWhatShouldISay`.
- Add both reasons to §1's "Never fires" list.

## Not checked

- No code was run.
- How often a queued turn starts within 2 s of the previous answer ending was not measured. The `waitedMs` lines would give it.
- Hint quality on MINIMAL is unmeasured. The spec already says so.
