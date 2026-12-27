# Re-check 2: SPEC-bundle-2 Revision 2 (independent Opus, 2026-11-11)

Scope as asked: recheck findings resolved or deferred; the queue model (loss, duplication, deadlock, supersede, typed, Live, screenshots); leftovers; test-first coverage. Rulings not reopened. Read-only. Code read in MAIN's working tree (`IntelligenceEngine.ts`, `main.ts`, `interviewerTurn.ts`, `routerArbiter.ts`, `IntelligenceManager.ts`, `LLMHelper.ts`); I could not `git show 26b3f24e` from this isolated worktree, so line numbers are the working tree's (they match every line the spec cites that I checked). No app, no db, no keys, prompts or answers printed.

## Verdict: APPROVE_WITH_FIXES

The queue is the right shape and the body is clean of the deferred and parallel parts. The engine already guarantees exactly one `suggested_answer_end` per call that carries a turnId (`IntelligenceEngine.ts:278-283, :560-564`), which is what makes a queue keyed on ends possible. Three holes in the queue's release rules must be closed before Sonnet starts (QB1-QB3); all three are amendment-sized.

---

## Recheck findings: status

| # | Status | Note |
|---|---|---|
| RB1 | Resolved | Queue: one stream at a time, every commit side effect at start (R23), no renderer change. |
| RB2 | Resolved | First-token cap, disarmed at the first token; H3c. It also opens QB1 (below). |
| RI1 | Resolved | R16b + AB1/AB2; R24 states typed takeover; no "no cross-turn aborts" claim remains. |
| RI2 | Obsolete | Hedges no longer overlap except a superseded generation (stopped at once by R16b) and a typed answer. Acceptable. |
| RI3 | Deferred correctly | §8, with the fix recorded. |
| RI4 | Resolved | R13 + `TAIL_MS` only; k stays 5, no switch. |
| RI5 | Mostly resolved | `turnFeed.staleDrop` seam and B0 K1-K6. The queue's main wiring has no named seam (QI4). |
| RI6 | Resolved | Replay is the deciding gate; S-FLAG/S-SEAL/S-RESCUE/S-HEDGE/S-QUEUE rows prove activity. |
| RI7 | Deferred correctly | No leftovers in §0-§7 (searched: per-turn, parallel, words(, interimsSeen, delayed, 12 s). |
| Rm1-Rm4, Rm6 | Resolved | Rm1 by the queue; Rm2 specified with RS4; Rm3 restated from one run; CQ1 and S6b added. |
| Rm5 | Moot | |

---

## Blocking

### QB1. An answer that stalls after its first token holds the queue forever.
- The cap is now first-token only (RB2). After the first token nothing bounds a stream: the Gemini paths have first-token timers only (`LLMHelper.ts:3164, :3500-3510, :3619`), no inter-token idle guard.
- Today a hung stream heals itself: the next dispatch aborts it (`IntelligenceEngine.ts:487-494`). Under R22 nothing ever aborts it in hands-free mode; every later sealed question waits with no bound, silently, until a typed question, `reset()` or a mode change. That is the "answer never ends" case the queue must survive.
- The measured tail says it is not hypothetical in kind: §1.5 records 2 answers still running 20 s after dispatch and a 36.6 s maximum.

**Fix.** A queue-level hold bound, in `answerQueue.ts` (pure, fake clock):
- main feeds `token(turnId, at)` from `suggested_answer_token` (it carries the turnId, `main.ts:2719`);
- once the in-flight turn has shown a token, if no token arrives for `ANSWER_IDLE_MS` (derive it from the longest inter-token gap in the five runs, with provenance in a comment; 10 s is a placeholder), the queue starts the next entry anyway and logs `answer queue: overtake turn=<id> idleMs=<n>`. The engine's "latest wins" aborts the stalled stream (today's behaviour, now as a bound rather than the default).
- With no entry waiting, the overtake is not needed (nothing is blocked).
- Tests: **Q7** first token, then silence for `ANSWER_IDLE_MS + 1` with turn 2 queued → turn 2 starts, overtake logged; at `ANSWER_IDLE_MS - 1` it still waits. **Q7b** a stream with steady tokens for 60 s is never overtaken. S-QUEUE reports overtakes.

### QB2. The in-flight supersede release rule depends on end ORDER and KIND; it can release while the replacement runs.
- R22 keeps a superseded turn in flight only for an `aborted` end while `supersedesPending > 0`. But the old generation does not always end `aborted`:
  - it can finish its last tokens before the replacement reaches `++currentGenerationId` (`IntelligenceEngine.ts:457`; there are awaits before it: `answerDetection`'s screenshot capture `main.ts:2317-2324`, the manager hop, `classifyIntent` on non-override paths) and end `completed`;
  - it can end `failed` (an error, or the cap on a front with no token).
- Either releases the queue while the replacement streams; the next queued turn starts and, latest wins, aborts the merged answer. Merged answer lost.

**Fix.** Release on a count, not a kind: the in-flight entry holds `outstanding` = number of starts run for that turn (1 at start, +1 per in-flight supersede). Every `ended(turnId, *)` for it decrements; release at 0. This is exact because every call with a turnId emits exactly one end (`IntelligenceEngine.ts:278`, `:560-564`). `supersedesPending` and its kind test go.
- Tests: **Q2b** supersede, then the OLD generation ends `completed`, then turn 2 is submitted → turn 2 waits until the replacement's end. **Q2c** the same with the old end `failed`.

### QB3. A QUEUED turn's supersede must start as a fresh commit; the spec leaves it open, and the obvious reuse corrupts the previous turn's bubble.
- R22 says only "replace that entry's `start` (merged input; answered once)". Main's supersede branch (`main.ts:1106-1110`) broadcasts `live-question` with `replace: true` and runs `answerDetection(input, { replace: true })`. Reused for a queued turn, that would:
  - rewrite the LAST 🎙 bubble, which is the previous turn's question (`applyLiveQuestion` replace path, cited by the first recheck at `answerMessages.ts:262-278`);
  - call `answerOutcome.dispatched` at supersede time, before the turn starts (R23 moves it to start).
- **Fix.** State that a queued supersede replaces the entry with the ordinary R23 start built from the merged input: `live-question` with `replace: false`, all six R23 effects, `answerDetection` without `replace`, and `chipDeduper.extend` at supersede time (it is dedup state, like `markAnswered`). The supersede branch does nothing else for a queued turn.
- Test: main seam, a supersede of a queued turn → at its start exactly one `live-question` with `replace:false` carrying the merged text, no `replaceAnswer`, and no `answerOutcome.dispatched` before the start.

---

## Important

### QI1. Untagged answer-branch dispatches must bypass the queue, or they deadlock it.
- The answer branch (`main.ts:2289-2298`) also serves non-auto Live modes, where `d.turnId` is null. `runWhatShouldISay` emits `suggested_answer_end` only when `options.turnId != null` (`IntelligenceEngine.ts:561`). Such an entry would never be released.
- **Fix.** R22: only `d.turnId != null` enters the queue; others take today's direct path. Also clear the queue when the mode leaves `auto` (not only on Live off, `main.ts:2162`). Test **Q8** (seam): a null-turnId answer never calls `submit`.

### QI2. A sealed head waiting in the queue cannot absorb its own late tail.
- R23 moves `turn.answered` to start. The D2/M3 absorb rule requires `lc.answeredAt !== null` (`interviewerTurn.ts:278`). A sealed head that waits behind the previous answer has `answeredAt === null` when its tail final arrives (finals trail by up to 1041 ms, §7), so the tail is not absorbed and opens a fresh turn of a fragment: the very case S5 pins.
- Also `answered()` matches only the current turn or `lastClosed` (`:290-292`), so a turn that starts two turns later never gets `answeredAt`.
- **Fix.** Either keep `turn.answered(turnId)` at submit (it is machine state; the screen commit is the `live-question` broadcast, which still moves), or make the sealed absorb key on `sealedAt`. Add **S5b**: S5 with the head queued (no `answered` call yet) gives the same absorb.

### QI3. A typed question with a turn waiting is killed at once, which is not "take over".
- R24: typed aborts the in-flight turn → `aborted` end → release → the waiting turn starts immediately → latest wins aborts the typed answer, typically before it shows. Today the typed answer is lost only if a dispatch happens to land during it; under the queue it is lost deterministically whenever an entry waits.
- The ruling says typed/manual "abort the current answer and take over"; this consequence contradicts "take over".
- **Fix (preferred).** On an end that releases a turn with no supersede behind it while an untagged generation is running, keep the queue held until that generation ends: have `ipcHandlers` await its `runWhatShouldISay` promise and call `answerQueue.untaggedEnded()`, or emit an end event for untagged calls. Test **Q5b**: typed takeover with turn 2 queued → turn 2 starts only after the typed answer ends; Q5's no-waiter case unchanged. **Alternative:** if the controller accepts the loss, say it in R24 and §7 in these words and add Q5b asserting it.

### QI4. Queue wiring and flags lack failing tests; the main seam is not named.
- "Main wiring, through `turnFeed`/main seam tests (in the style of `turnDispatch.test.ts`)": `dispatchDetection` is a method on main, not a pure seam. Name the extracted function (e.g. `turnFeed.commitAnswer(deps, d)` returning the start closure) so the tests are executable in B2.
- No test covers:
  - `clear()` at its three call sites (`resetTurn`, meeting end, Live off / leaving auto);
  - a dropped queued entry leaving its question `markAnswered` with nothing delivered: un-mark on drop (one line in `clear()`'s caller) and test it;
  - parse and junk-throw for `NATIVELY_TURN_SEAL`, `_RESCUE`, `_ANSWER_QUEUE`, `_ANSWER_CAP_MS` (only `_EAR_SILENCE_TAIL_MS` has D2-3), and their startup lines;
  - `NATIVELY_ANSWER_QUEUE=0` reproducing today's direct path.
- Add these to B2/B4/B7's test columns.

---

## Minor

- **Qm1 Screenshot timing.** `answerDetection` (inside `start`) captures the screen (`main.ts:2317-2324`), so a waiting screen-reference question is captured when it starts, not when it was asked. Capture at submit and pass the path into `start`, or state it in §7.
- **Qm2 Live-shown turns.** A turn shown by Live still holds the queue until its hidden pipeline answer ends (the arbiter keeps the pipeline as shadow). A queued turn's arbiter deadline is `q + DECIDE_MS` (`routerArbiter.ts:217-219`), already past at a late start, so it is decided at once from whatever Live text paired. §7 says "unmeasured"; add both facts so the smoke reader knows what a Live-shown wait looks like.
- **Qm3** The changelog says the queue cost is in §1.6; it is §1.5. The S-QUEUE row's "without ... a typed question behind them" needs the log line the reader keys typed questions on.

## Checked and fine
- Every turnId'd `runWhatShouldISay` emits exactly one end, including the cooldown, no-LLM and throw exits (`IntelligenceEngine.ts:281-297, :307-323, :555-564`); the manager forwards directly (`IntelligenceManager.ts:356`).
- Supersedes only ever target the current turn, which is the in-flight one (empty queue) or the last queued entry; `turnDedupId` set at submit keeps the supersede branch's `extend` correct.
- The R21 path (`main.ts:1094-1096`) submits an unknown turn: fine.
- Cap failure (sentinel first) is a `placeholderFailure` → `failed` → release (`:527-533`).
- `reset()` and other engine modes abort the in-flight turn → `aborted` end → release (with QB2's count, still exact).
- Task order B0-B10 is executable test-first once QB1-QB3 and QI4's seam are added.

## Not checked
- I did not run any script or test. I did not measure the inter-token gap QB1 needs; its constant must be derived before B2.
- I did not read the renderer or preload; QB3 relies on the first recheck's citation of `applyLiveQuestion`.
