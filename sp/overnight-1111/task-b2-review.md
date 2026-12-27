# Code review: bundle-2 (feat/bundle-2, 154650ba..62034201, base 26b3f24e)

Reviewer: Opus, 2026-11-11. Read-only. Reviewed against the user's request (03:25), SPEC-bundle-2 Rev 2 + Amendment A, recheck2, and the implementer report.

## Verdict: APPROVE_WITH_FIXES

No Critical finding. One live-path liveness hole (I1) must be closed before the resmoke; I2-I3 are test/process gaps that make the gate say less than it claims. The seal, rescue, D2, hedge, cap, V16 and flag/startup work match the spec.

What I ran (worktree, literal paths):
- vitest, 34 bundle-2-related files (answerQueue, turnFeed, interviewerTurn*, IntelligenceEngine*, LLMHelper.verbalHedge, llm/verbalHedge, main wiring pins, earSilence, archive), `NATIVELY_RUNS_DIR` = MAIN's runs: **515 passed, 0 failed**.
- `tsc -p electron/tsconfig.json --noEmit`: **6 errors, the 6 pre-existing** (GeminiLiveRouter:127, ipcHandlers:3470/3473, KnowledgeOrchestrator:349/351).
- A throwaway replay probe (scratchpad, esbuild bundle of the worktree's `bundle2Replay`) on the failing cell and on N stuck; output is ids, times and text shapes only.

Not done: no app start, no db, no smoke, no git through `-C` (the session refused it; the diff was taken from this checkout's object store with `git diff 26b3f24e feat/bundle-2`).

---

## Critical
None.

## Important

### I1. The queue has no bound for an answer that never emits its first token on any path the cap does not cover
- Where:
  - `electron/services/answerQueue.ts:892-903`: the stall timer is armed only in `token()`.
  - `answerQueue.test.ts:255` ("no token yet: no stall clock, the engine's 30 s cap owns that case") pins the hole.
- The cap does NOT cover these paths:
  - the hands-free **coding** path: `WhatToAnswerLLM.ts:303-311` calls `streamChat` with no signal. On the default Gemini selection that is `LLMHelper.ts:2752`, `streamWithGeminiModel` with no stop signal and no first-token timer.
  - the Gemma / deep-model path (`LLMHelper.ts:2717`, signal not passed);
  - Ollama, Groq, OpenAI, Claude and custom.
- Scenario. A screen-reference or coding question goes to Gemini. Google stalls the first token (s50h saw 44 s and 60 s), or a local Qwen/Ollama hangs.
  - **Today:** the next dispatch aborts the stalled answer (latest wins) and the new question is answered.
  - **Under the queue:** every later sealed question logs `wait` and shows nothing until the SDK gives up, a typed question arrives, or the meeting resets. Nothing appears on screen and there is no failure text.
- This is the "answer never ends" case that QB1 was written for, reached through the first-token side.
- Fix (minimal, pure, path-independent):
  - In `begin()`, arm a no-token timer: `noTokenMs = capMs > 0 ? capMs + 5_000 : 45_000`. Main passes `answerCapMs()`.
  - On fire: log `[Main] answer queue: release reason=no-token turn=<id> idleMs=<n>` and `release()`. `token()` keeps re-arming with `stallMs`, as now.
  - On the capped Gemini verbal paths the cap ends the turn `failed` at 30 s first, so this never fires there.
  - Tests:
    - **Q7c:** start, no token: at `noTokenMs - 1` turn 2 waits; at `noTokenMs` it starts.
    - **Calibration:** a token at 1 s, then steady tokens, is never released early.
    - Replace the `:255` test.

### I2. The deciding gate does not enforce the rule the spec states
- `interviewerTurn.bundle2Replay.test.ts` asserts the PASS rules **only under `logged`**. `flap` and `stuck` are only printed in the verdict block.
- Spec §6.1 says "PASS (AFTER, both revive arms, every stand-in)".
- So the suite is green with 2 of 18 clean cells failing. A future regression under `flap`/`stuck` would also stay green.
- Fix: assert every stand-in, with the residual written in explicitly:
  - an allowlist `{ 'Q2|stuck': ['RH16'] }`, carrying the ruling in B and its reason;
  - `expect(newDoubles).toEqual(allow[key] ?? [])`, so any other split fails.
  - Same for the multi-part ">= 0.8 coverage, exactly one answer" rule.

### I3. B10 / R19 are not done, and nothing has run in the app; the resmoke is blocked until they are
- The lab guard still pins `verbal hedge: on trigger=5000ms` (`bundle-1\smoke\guard-b1.mjs:126,130-133`, plus its cal file). The first launch with this build would FAIL the guard, or fly unguarded if bypassed.
- Still missing:
  - the CLEAR list, guard and cal cases for `NATIVELY_TURN_SEAL`, `_TURN_RESCUE`, `_ANSWER_QUEUE`, `_ANSWER_CAP_MS`, `_ANSWER_STALL_MS` and `_EAR_SILENCE_TAIL_MS`;
  - the S-FLAG / S-SEAL / S-RESCUE / S-HEDGE / S-QUEUE / S-GLUE / S-TTFT reader rows.
- None of the seams has been crossed live:
  - the env reaching the process;
  - `suggested_answer_token`/`_end` feeding the queue;
  - the typed hold through real IPC;
  - the built artifact.
  Wiring is proven by source pins only (`main.answerQueueWiring.test.ts`).
- Fix: do B10 before the build. Note that the S-FLAG row must also expect `answer stall: 10000`, which the spec's list lacks.

## Minor

### m1. A supersede after a stall release (or of a finished turn during a typed hold) breaks the release count
- Where: `answerQueue.ts:876-890, 897-911`.
- Stall-release case:
  - Turn A is released by the stall, but its generation keeps running.
  - A supersede of A then goes the `submitted` path (outstanding = 1). Its new generation aborts A's old one.
  - The old one's late `aborted` end matches `inFlight.turnId === A`, which releases the queue while the merged answer streams. The next turn then aborts that merged answer. This is QB2's loss, by another door.
- Typed-hold case: the `submitted` in-place start waits behind the typed answer, then broadcasts `replace: true`, which rewrites the typed answer's bubble.
- Both cases are rare (a 10 s mid-stream gap plus a supersede of an incomplete head).
- Fix:
  - On a stall release, remember `orphanEnds[turnId] += f.outstanding`; `ended()` consumes orphans first.
  - In `supersede`, use `fresh` (not `inPlace`) when the start will not run at once.

### m2. A queued turn cannot be shown by Live, and recheck2's Qm2 note is wrong
- Where: `routerWiring.ts:37-40`, `routerArbiter.ts:82-91, 104-113`.
- The order of events:
  - Seal-close plus `syncTurnIdentity` call `turnClosed(A)` while A is still queued (`dispatchedAt === null`), so A's router turns are unpaired.
  - At start, `answered(A)` takes `q = now` (A is no longer the current turn), so the deadline is start + 2000, not "already past".
- Cost:
  - the pipeline is held up to 2 s after start, about zero in practice (front first token min 2009 ms);
  - Live text never shows for a queued turn.
- Fix: none needed; correct the §7 / Qm2 text.

### m3. A queued turn's prompt can carry a LATER question
- Where: `IntelligenceEngine.ts:340-384`, `lastInterviewerTurn.ts:43-55`.
- The prompt is built at start, from the transcript at start. `pinSettledQuestion` moves A to the end, but leaves a later different utterance B in place, above A as an "earlier unanswered question". That is the garble shape the user complained about, though rare: it needs three questions within one answer's duration.
- Fix: for a queued start, cut `contextItems` at the turn's dispatch time (pass `transcriptUntil` with the turnId).

### m4. Other manual modes do not hold the queue
- Where: `ipcHandlers.ts:2517-2632` (clarify, code hint, brainstorm, follow-up, recap, follow-up questions, manual).
- With R16b they abort the hands-free answer at once. The next queued turn then aborts them.
- This is today's "latest wins", but now deterministic whenever an entry waits.
- Fix: hold the queue in those handlers too, or document it in R24 / §7.

### m5. Implementer concern 2 (Live claim opens a fresh turn after a seal) is shielded from the golden test
- Where: `interviewerTurn.replay.test.ts` flags-on arm.
- The arm skips recorded drops, which is exactly the Live re-announcement class that would open a fresh turn and double an answer.
- Evidence that it is rare: the B9 replay feeds every recorded Live mark through its own ChipDeduper, and shows 0 new doubles on Q1/Q2/R6 under `logged`.
- Acceptable. Watch S-H doubles in the smoke.

### m6. Rescue (revive off) silently discards a newer turn that holds only Live claims
- Where: `interviewerTurn.ts` `rescue()`, the check `turn && turn.finals.length > 0`.
- A Live-only newer turn is treated as empty.
- Fix: also block when `turn.live.length > 0`, and add an RS4 variant.

### m7. A stall-fallback listener is never removed
- Where: `LLMHelper.ts` `streamGeminiWithStallFallback`, the `answerSignal?.addEventListener('abort', () => stall.abort(), { once: true })` after the first token.
- Bounded by the per-generation signal. No AbortSignal.any or AbortSignal.timeout was introduced, so the Electron 33 leak is not touched.
- Fix: remove the listener in a `finally`, for hygiene.

---

## A. Live-path safety: checked and fine
- **Exactly one end per turn-keyed call.** The engine's outer `try/finally` covers cooldown, no-LLM and throw. `answerDetection` always reaches the engine (screenshot capture is in try/catch). The QB2 outstanding count is therefore exact (Q2b/Q2c).
- **Queue off, and calls with no turn id**, take the direct path (`turnFeed.commitAnswer`/`commitSupersede`).
- **Typed hold:**
  - covers `generate-what-to-say`, `answer-detected-question` and `answer-now-fast`;
  - released in `finally`, idempotent;
  - expires after 60 s (timer `unref`).
- **`clear()`:**
  - runs from `resetTurn` (meeting end at `main.ts:2625`, Live off, and leaving auto at `:2207`);
  - un-marks each dropped entry;
  - an orphaned in-flight end is ignored afterwards (different id).
- **R16b:**
  - `startGeneration()` aborts the previous controller in every mode and in `reset()`;
  - a superseded verbal stream ends `aborted` with no error and no "Could you repeat that?" (catch at `IntelligenceEngine.ts:583-588`);
  - the hedge stops its legs only after the race returns `'abort'`, so the cap cannot lose to a leg rejection (H3, H3b).
- **Timers:**
  - the cap is cleared in `finally` and at the first visible token;
  - the hedge trigger is cleared in `finally`;
  - queue timers are unref'd.
- **Unhandled rejections:** the race arms never reject; pending leg `next()` calls are subscribed through `Promise.race`.

## C. Spec conformance
| Item | Status |
|---|---|
| R5 `completeQuestion`, R6 seal + `turn: sealed`, R7 sealClose / sameAnchor / M3-QI2 | OK (S1-S7, S5b, S6b, CQ1) |
| R10-R12 rescue: window 20 s, shared >= 2 topic words, `.`/`!` terminator, Rm2, whisper-only seam | OK (RS1-RS5 incl. the RS5 negative; RP3 hits only RH19 on 7 runs, revive on and off). m6 above. |
| R13 D2 `max(s-lead, u-tail)`, tail 10000, k 5, `0` rollback, junk throws | OK (D2-1..D2-4) |
| R15 hedge 2500, startup `on trigger=2500ms` | OK. The lab pins are I3. |
| R16 30 s first-token cap, disarmed at the first visible token, failure text `[No answer — no answer in time (30 s) — ask again]`, end `failed`, no redirect | OK on the Gemini verbal paths (H3/H3b/H3c run through the real WhatToAnswerLLM and LLMHelper with the SDK mocked). Not on coding, Gemma or other providers (I1). |
| R20 V16 `[Archive] note meeting=<id> step=close reason=...`, manifest unchanged | OK (V1, V2) |
| R-1 flags default ON, `0` rollback, junk throws; factory defaults off | OK |
| Startup lines `turn seal: on`, `turn rescue: on`, `answer queue: on`, `answer cap: 30000`, `answer stall: 10000`, `[Router] ear silence k=5 tail=10000` | OK, inside the refuse-to-start try |
| QB1 / QB2 / QB3 / QI1 / QI2 / QI3 / QI4 | OK, apart from I1 (first-token side of QB1) and m1 |

## D. Tests
- The tests prove behaviour: the break-checks the implementer lists are plausible, and AB1/H3c/Q2b/Q3/Q5b each fail without their fix as written.
- Gaps:
  - I2: the gate assertions;
  - I1: the first-token side is pinned wrong at `answerQueue.test.ts:255`;
  - main wiring is source-pin only (I3).

## E. Implementer concerns
1. **Stall 10 s placeholder.** Acceptable as the after-first-token bound: Gemini chunks after the first arrive far apart less than 1 s, so a 10 s gap is pathological. Have S-QUEUE count `release reason=stall`; any in a healthy smoke means investigate. The real gap is the no-token side (I1).
2. **Live claim opening a fresh turn after a sealed dispatch.** Acceptable with a watch (m5).
3. **Sealed head dropped as a duplicate absorbing its tail.** Acceptable: they are the words of a repeated question, and the case is rare.
4. **Gemma path ignoring the cap.** Not acceptable as an unbounded wait under the queue. Fix it with the queue-level no-token bound (I1), not by threading the signal through every provider.

---

## B. Ruling recommendation: the Q2 `stuck` RH16 double

**Recommendation: ACCEPT as a residual of a stuck / unseen VAD (spec §8.1, bundle-3). It is not a seal defect. Do not fix in bundle-2. Encode it as a known residual in the gate test (I2).**

Root cause (probe output, Q2 RH16, times from playedAt):
1. The clip is 3.26 s and the script is one 7-word question. STT split it into a 5-word final ending `?` at +2.10 (it reads as a complete question) and a 2-word final ending `?` at +3.30.
2. Under `stuck`, the turn opens with `speaking=false` and `vadSeen=false`: `open()` ignores a VAD already on (§8.1). The gate is therefore clocked from the transcript and fires 1.20 s after the first final, at +3.30. That is the same millisecond the tail final lands: a gate-edge tie.
3. With the seal (ruling I2: a complete head never merges, shown or not), the head seals.
   - The tail final seal-closes it and opens turn 41. There is no VAD to inherit.
   - Turn 41 is classified by the **oracle** (oracle uses 2 -> 3), since the recorded run never classified it.
   - It dispatches at +7.00 through the unfinished hold.
   - Result: two answers. The 5-word head starts at +3.30; the 2-word fragment starts at +7.00 (no wait).

Today on the same cell:
- One answer: the head dispatches at +3.30 and is superseded in place at +4.50 by the full 7 words.
- That is 1.2 s after the head, before any token (front first token min 2009 ms), so it is invisible to the user.
- The gate counts this as "complete-merges 1". In this cell **today's behaviour is better**: BEFORE gives 1 complete-merge and 0 doubles; AFTER gives 0 and 1.

The same mechanism under N stuck (N is VOID, so this is illustrative only):
- RH04 (4 + 7 words), RH07 (multi-part) and RH08 (6 + 9 words) split.
- Today these are invisible same-item supersedes, 1.2-4.5 s after the head.
- After bundle-2 they are two sequential answers; the second waits 3.7-7.9 s.

Why not fix it now:
- Any fix inside bundle-2 means one of two things:
  - (a) reverse ruling I2 and the direction already told to the user ("merge only when the first part is NOT a complete question"), i.e. merge a complete head while its answer is unshown;
  - (b) build the bundle-3 words gate. RH16's tail interim was already showing, so a words gate would have held the dispatch.
- Neither is minimal.
- In production, Deepgram provenance probably lets M3/QI2 absorb RH16's tail (onset before the seal): one answer with 2 words lost. That is unproven, because the logs carry no interim provenance.
- Longer tails (RH04/RH08 shape) stay doubles on a noisy machine.

Actions:
- (1) The gate test allowlists exactly `Q2|stuck: RH16` (I2).
- (2) Add to §7 and the pass record: "on a noisy machine (stuck VAD), a question whose first STT final ends in `?` is answered in two parts. Today it was merged invisibly."
- (3) Tell the user. This is the trade they get on a noisy machine: no cross-question glue, but some single questions answered twice in sequence.
- (4) Resmoke on a quiet machine (S-QUIET); this cannot occur there.

## Not shown
- The noisy-machine symptom the user saw (run N) cannot be verified. The replay is VOID on N (best stand-in reproduces 3/16 supersedes), and a quiet smoke does not exercise it.
  - Bundle-2's effect on N rests on construction: 0 complete-question merges is guaranteed by the seal.
  - It also rests on stand-in rows that are not calibrated.
- No seam was exercised live (I3).
- The cap was never tested against a real overload.
- The M3 tail absorb is never exercised by any replay.
