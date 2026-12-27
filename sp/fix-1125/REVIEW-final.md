# REVIEW-final: branch fix/qwen-fallback, f6ebf1c4..daa0c9c7 (8 commits), plus the lab Task 7 files

Reviewer: Opus, read-only. No app start, no Gemini/Ollama/network call, no captured prompt or answer printed. Judged against the REQUEST: local Qwen is to become the DEFAULT backup, so it must be safe and measurable.

## Verdict: FIX_FIRST

- Flag off is safe to land. MAIN HEAD is still f6ebf1c4, so landing is a fast-forward.
- Fix finding 1 on the branch BEFORE landing. It is the one flag-ON path that loses an answer f6ebf1c4 would deliver, and the drill smoke should fly the final hedge, not a hedge that changes after it.
- Fix finding 2 (reader) before the drill smoke. Without it QF-CHAIN fails for a reason that is not a defect.
- Findings 3 and 4 are lab and procedure work, also before the smoke.
- Every app change needs its Opus review, as usual.

## Gates (run here, from the worktree at daa0c9c7; no app was running)

| Gate | Result |
|---|---|
| `npx vitest run` | Files: 193 passed, 1 failed, 4 skipped (198). Tests: 2497 passed, 80 skipped (2577), 0 failed. |
| The 1 failed file | `electron/test/golden/interview60.prompts.test.ts`, which fails to LOAD: it imports `dist-electron/.../promptCapture.js`, and this worktree has no build. This failure predates the branch. |
| `npx tsc --noEmit` (root) | 0 errors |
| `npx tsc --noEmit -p electron/tsconfig.json` | the 6 pre-existing errors only (GeminiLiveRouter 127; ipcHandlers 3491 x2, 3494; KnowledgeOrchestrator 349, 351) |

## The request, item by item

**Flag OFF byte-identical to f6ebf1c4: holds.**
- Baseline:
  - T1 (`hedgeBaseline.test.ts`) passes against the fixture.
  - The fixture was recorded in abff10bc, which touched only test files.
  - f5179279..f6ebf1c4 has no app diff in these files.
- Code reasoning, LLMHelper:
  - `qwenOn` is false, so `drill` is null.
  - `backIsQwen` stays false, and no breaker count is attached.
  - `abortLeg` on a Gemini leg is exactly `stop.abort()`.
  - `alive++` in `watch` runs before any `.then` callback, so the count equals the old `legs.length`.
  - `allDead` resolves null, and no S timer is armed.
  - The new no-winner lines need `back === qwenLeg`, and `qwenLeg` is null.
- Code reasoning, main.ts:
  - `qwenMeetingStart` / `qwenMeetingEnd` (start, end, before-quit) return before any fetch or line.
  - The drill arms only when `NATIVELY_DRILL_GEMINI_FAIL` is set, and even then it is refused with `qwen-off`.
  - A bad flag value is refused inside the startup try, so the sync throw in startMeeting cannot be reached.
- Allowed differences, both in the spec:
  - the `[Main] qwen fallback: off` startup line;
  - assist rows now write `{"answeredBy":...}` to `metadata_json`. The only readers are DatabaseManager and interviewFormat; both handle it.

**Flag ON, no answer lost that f6ebf1c4 would deliver: one real path (finding 1); two rare ones accepted (finding 6).**
- Paths checked and fine:
  - round-1 errors still redirect;
  - an empty front with a dead breaker back redirects (fix 1 of round 1);
  - while OPEN, the redirect round gets a real 3.1 back (`skipped reason=tried`);
  - E (both legs empty) is a pure gain;
  - the Qwen error text is never thrown.

**No Qwen request left running: holds by construction.**
- `ollamaChatStream` aborts in `finally`.
- The stop signal is wired to the fetch.
- Losers are aborted, the third leg included.
- `endOnAbort` includes `qwenLeg`.
- The deadline is 8333 ms and the total bound 60 s.
- An in-flight warm-up is aborted at end and at before-quit.
- One gap: a quit that never reaches before-quit (Ctrl+C, a killed task) leaves `keep_alive -1` holding the model. That is a must-verify item for the smoke.

**Meeting-scope warm-up / reset / unload: flag-gated and fire-and-forget (T20, wiring test).**

**Shadow disabled with the flag ON: holds.**
- `qwenShadowEnabled` returns false when the fallback flag is '1'.
- The `qwen shadow: disabled` line is logged even when the shadow flag is empty.

**answeredBy blind to graders: holds.**
- `exportParts` strips both fields.
- The sidecar is a separate file.
- `run-graders.cjs` (fix-1121 shape) allows Read only on the grader prompt and the pairs file, so the sidecar cannot be read.

**Drill inert unless set; no real Gemini call for drilled legs: holds.**
- Arming:
  - armed only when the variable is set;
  - refused unless the harness is on and the flag is on;
  - `geminiFailDrillEnter` is gated by `qwenOn && answerSignal` and returns null when nothing is armed.
- No SDK call:
  - drilled legs never reach `streamWithGeminiModel`;
  - for `b31`, the 3.5 legs stay real (as the spec says).
- Accepted exception (LOW 2): a b31 answer whose 3.5 winner dies mid-answer is re-asked on the real 3.1.

## Findings

### 1. HIGH (app, fix before landing): breaker OPEN, the Qwen back dies before its first token while the 3.5 front is still pending: no Gemini back runs, so the answer waits for the 30 s cap

- **Where:** `electron/LLMHelper.ts:3789` (`const back = backIsQwen ? startQwen('breaker-back')! : start(BACK)`) and `:3797` (`watch`). Spec 10-R10 accepted this case. The request does not.
- **What f6ebf1c4 does:** it races the real 3.1 back.
- **What the flag-ON build does:** when Ollama is down, refused, cold or past the 8333 ms deadline, `alive` drops to 1. The front alone then runs to the cap. No S timer exists, because `qwenLeg` is already set.
- **When this matters:** whenever 3.1 recovered inside the OPEN window, or with the flag as default on a machine where Ollama is not up.
- **Exact change:**
  - Add `let realBack = null as Leg | null;`.
  - In `watch`, before `--alive`, when `leg === qwenLeg && backIsQwen && r.kind !== 'token' && front.settled === null && !realBack`:
    - log `[LLMHelper] verbal hedge: back started at ${since()}ms reason=qwen-back-dead`;
    - `realBack = start(BACK); watch(realBack);`
  - Thread `realBack` through:
    - `endOnAbort(front, back, qwenLeg, realBack)` (`:3827`);
    - the no-winner branch (`:3829`): use `(realBack ?? back).settled` as `b`, and throw `b.err` when it is a Gemini error;
    - the loser/abort loop (`:3848`): add `realBack`;
    - `other=`: names the real back's state when the front wins.
  - The breaker needs no change: while OPEN, failures are not counted and a token does nothing.
- **Test (qwenBreaker.test.ts, WhatToAnswerLLM level):**
  - Setup: breaker OPEN, sdk `['stall', ['Rescued by 3.1.']]`, ollama `['refused']`.
  - Expected: the spoken text is `Rescued by 3.1.`, `won by gemini-3.1-flash-lite`, 2 SDK calls, delivered before the cap.
  - It must be red on daa0c9c7.
- **Also:** update spec 10-R10 and the report.

### 2. MEDIUM (lab reader, fix before the drill smoke): QF-CHAIN fails falsely whenever the Live router shows the drilled answer (implementer concern 3)

- **Where:** `fix-1125\smoke\read-smoke-qf.mjs:367-385`.
- **Why the full line is missing:** a Live-shown turn writes `[Answer] full:` from the Live text (SessionTracker.ts:257, through routerArbiter `addHistory`). The pipeline (Qwen) text goes only to `[RouterAnswer] {"kind":"shadow",...}` (routerArbiter.ts:454).
- **How often:** probe, counts only, the 4 latest b1-final runs. Of 47 answers, Live showed 20, 24, 21 and 20.
- **Effect:** P(all 4 E/S drilled answers are pipeline-shown) is about 0.55^4, about 9 %. So QF-CHAIN almost surely FAILs with "no full line".
- **Exact change:**
  - When an exercised answer has no full line, read that turn's `[RouterAnswer]` capture with `kind` `shadow` or `appended`.
  - Apply the same 0 `__CUES__` / 0 `__MORE__` / 0 fence counts to it.
  - Report `chain read from router capture (Live shown)`.
  - The `[Answer] cues:` line is still written by the engine (IntelligenceEngine.ts:503).
  - Add one self-test fixture for the capture path, and one where it carries `__MORE__`, which must flip QF-CHAIN.
- **Ruling on concern 3:** it blocks a meaningful smoke read until this is fixed.

### 3. MEDIUM (lab guard): guard-b1.mjs neither refuses nor validates any new variable

- **Answer to "will the existing guards refuse a launch that sets them?": NO.**
  - No guard-b1 check names `NATIVELY_QWEN_FALLBACK`, `NATIVELY_QWEN_FALLBACK_MODEL`, `NATIVELY_QWEN_STALL_MS`, `NATIVELY_QWEN_BREAKER_N`, `NATIVELY_QWEN_BREAKER_MIN` or `NATIVELY_DRILL_GEMINI_FAIL`.
  - The d1 check (`:178`) pins only `NATIVELY_FAULT_DRILL`, which the QF launcher keeps exact.
  - So these variables pass through unchecked, both in the smoke and in a b1 flight.
- **What will refuse:**
  - 10b, the HEAD pin (finding 4);
  - the dist-mtime row (`:202`), until a rebuild.
  - b1-proofs still passes: its markers are present, and its faultDrill / WhatToAnswerLLM shas are compared before and after a run, not pinned.
- **The risk:** 10a (`:340`, `ENV_NAMES_GUARDED`) lacks these names. A `.env` line would therefore reach the app silently, because the launcher's `set X=` unsets the variable and .env then supplies it. That could arm the fallback in a flight meant to fly it OFF, or change the stall or breaker settings.
- **Exact change:**
  - (a) Add the 6 names above, plus `NATIVELY_QWEN_SHADOW` and `NATIVELY_QWEN_SHADOW_MODEL`, to `ENV_NAMES_GUARDED`.
  - (b) Add a row `q1`. The QF launcher sets a marker such as `NATIVELY_B1_QF=1`.
    - **QF smoke:** require `NATIVELY_QWEN_FALLBACK` exactly `1`, `NATIVELY_QWEN_BREAKER_MIN` exactly `3`, and the other QWEN overrides unset. Then check two built functions:
      - the BUILT `describeQwenFallbackAtStartup(process.env)[0]` is exactly `[Main] qwen fallback: on model=qwen3.8-27b:ud-q3_k_xl stall=10000 first-token=8333 breaker=3/3min`;
      - the BUILT `parseGeminiFailDrill(spec, {packaged:false, harness:true, qwenOn:true, breakerN:3})` is ok with 5 tokens.
    - **Every other b1 kind:** require `NATIVELY_QWEN_FALLBACK` and `NATIVELY_DRILL_GEMINI_FAIL` unset.
  - (c) Add `llm/qwenFallback` and `llm/qwenLocal` to the dist-mtime list (`:202`).
  - (d) Calibrate each new row by breaking it once.
  - (e) Optional: add a localhost-only precheck that Ollama answers and lists the model.
- **Before the smoke:** strongly recommended. The startup line in the smoke log shows the values after the fact.
- **Before any later b1-guarded flight:** required.

### 4. MEDIUM (procedure; implementer concern 5): the QF launcher is pinned to f6ebf1c4

- **Where:** `fix-1125\smoke\launch-qf-smoke.cmd`, `NATIVELY_FLIGHT_COMMIT=f6ebf1c48afc...`.
- **Effect:** after landing, guard 10b refuses. That is a safe failure, but the smoke cannot run.
- **Exact change:** after landing and `npm run build:electron` in MAIN, regenerate with `make-launcher-qf.mjs` and the landed sha. Run the dry twin before arming.
- **Also:** the launcher reuses the task name `Natively-smoke-b1`, the run label `b1-smoke` and `b1-smoke.launcher.log`. A QF run is not distinguishable by name, so the pass record must name it explicitly. The label is pinned by guard d1, so leave it.

### 5. MEDIUM (measurement, before the flight tally is read; implementer concern 1): the judge's answeredBy for Live-router answers

- **Where:** `electron/test/golden/interview60.judge.mjs`, `answeredByIn` / `pairAnswers`.
- **Two faults:**
  - (a) null lumps "Live router wrote it" together with "nobody wrote it".
  - (b) Worse, a Live-shown answer is attributed to a hedge model whenever the hedge's `(hedge)` source line lands before the Live full line.
- **Probe, counts only (Live-text answers attributed to a hedge model):**

  | Run | Attributed | Model |
  |---|---|---|
  | 2026-11-25T03-37-44-b1-final | 1 of 24 | gemini-3.5-flash-lite |
  | 11-23 | 0 of 20 | |
  | 11-22 | 0 of 21 | |
  | 11-21 | 0 of 20 | |

- **Why the calibration misses it:** it compares against `won by` lines, which agree with the mistake.
- **Risk:** a Live text graded as `qwen-local` would contaminate the Qwen quality row.
- **Exact change:**
  - In `pairAnswers`, collect the `[RouterAnswer]` captures with `kind:'live'`.
  - When the claimed full text equals a Live capture's text in the window, set `answeredBy = 'gemini-3.8-live'` (routerArbiter `LIVE_LABEL`).
  - Add one test: a `(hedge)` line before the Live full line gives `gemini-3.8-live`.
- **Blocks:** neither landing nor the smoke.

### 6. LOW (accepted; document in spec 10)

- **(a) S: a Qwen winner that dies before filtered text.** The original Gemini legs are already aborted. The redirect starts fresh at about 13 s or later, so it may hit the 30 s cap where f6ebf1c4's legs could still have answered.
- **(b) A Qwen winner that dies mid-answer** has no re-ask; the partial answer is kept. f6ebf1c4 would have re-asked on a Gemini death.
- **Why LOW:** Qwen had 0 failures in 235 in-app calls.

### 7. LOW (spec claim false; smoke precondition): a cold model is not covered by the first-token deadline

- **The claim:** spec 5 says "its 6 s deadline covers a cold model".
- **The measurements:**
  - a cached cold load takes 21-53 s (B1);
  - an uncached one 228 s (SP1);
  - the deadline is 8333 ms.
- **Effect:** answer 4 (`both@4`) arrives about 2 min in. If the weights are not in the OS file cache, QF-E and QF-WARM fail.
- **Smoke precondition:** Ollama is up, the model is pulled, and the weights are cached, for example by a load + unload within the hour before.
- **As default:** the first answers of each meeting may get no Qwen rescue. That fails safe: Gemini is unaffected.

### 8. INFO (implementer concern 2, R10 turn naming): does not block

- The implementer used the more recent of `answer queue: start` and `dispatch: answer`. That is right; the spec's literal rule would name a stale turn. Amend spec 7.
- For a dispatch-named drill, "answer failed within 30 s" can only over-report. That produces a false FAIL, never a false PASS.

### 9. INFO (implementer concern 4, QF-ONLY vacuous FAIL on an un-drilled run): by design. Does not block.

### 10. LOW (unverified here): the original b1 rows kept in read-smoke-qf

- They will also see the drilled answers. For example, the S answers at about 13 s raise TTFT p90, and drilled answers change the per-model counts.
- Before the smoke is read, list which b1 rows the drill can move, and read those rows over the non-drilled answers.

## What the drill smoke must verify live

1. **Startup lines.**
   - `[Main] qwen fallback: on model=qwen3.8-27b:ud-q3_k_xl stall=10000 first-token=8333 breaker=3/3min`.
   - `[Main] qwen shadow: disabled (NATIVELY_QWEN_FALLBACK=1)`.
   - `[Drill] armed gemini-fail both@4,both@8,stall@6,stall@10,b31@32-34`.
   - The router-drop / ear-mute drill armed as in b1.
2. **Warm-up.**
   - `qwen breaker: reset (meeting start)`.
   - `qwen warm: ok <ms> vram=<MB>`, with vram a number, not `unknown`: the real `/api/ps` shape.
   - It must appear before answer 4.
   - Record the VRAM figure beside the running app.
3. **E (answers 4 and 8).**
   - 4 drilled legs and NO Gemini SDK request for them.
   - `qwen leg: start reason=both-failed round=redirect`, then `first token` in less than 8333 ms.
   - `won by qwen-local`, then `[Main] answer source: qwen-local (hedge)`.
   - No `[No answer`, and no redirect warn line naming an Ollama error.
4. **S (answers 6 and 10).**
   - `start reason=stall round=first at ~10000ms`.
   - No `3.1-lite failure` line from drilled legs.
   - The Gemini legs are aborted after Qwen wins.
5. **The real Ollama seam.**
   - `qwen leg: done promptTok=... promptMs=... evalTok=... doneReason=...` carries real numbers.
   - The first-token leg ms p50 / max are reported.
6. **Abort reaches Ollama.** After a `lost`, `consumer-closed` (200-word cut) or `answer-aborted` leg, the next Qwen leg's TTFT is not inflated (SP2 overlap: about 9.7 s).
7. **The breaker.**
   - `3.1-lite failure 1/3 (drill)`, 2/3, 3/3, then `OPEN 3min` at answer 34's entry, whose hedge line reads `back=qwen-local`.
   - No `(overload)` counts from drilled legs.
   - `HALF-OPEN` at or after OPEN + 3 min.
   - The window line with its `qwen-local=` count.
   - After HALF-OPEN: `back=gemini-3.1-flash-lite`, and `CLOSED` on a 3.1 token.
   - If finding 1 is fixed: no OPEN-window answer reaches the cap.
8. **QF-ONLY.** 0 `qwen leg: start` outside the drilled answers and the OPEN window.
9. **The chain on Qwen answers.**
   - Cues: at most 3 strings, each at most 5 words.
   - 0 `__CUES__`, 0 `__MORE__` and 0 fences in the full line OR in the router capture (finding 2).
   - The `#` count is recorded.
10. **Live interplay.** Record which drilled turns the Live router showed.
11. **Release.**
    - `qwen warm: released` at meeting end.
    - After the run, Ollama holds no model. A harness stop that skips before-quit leaves it held: check it, and unload it by hand if needed.
12. **No regression on non-drilled answers.** TTFT p50 / p90 and the acceptable count are within the 11-25 b1 smoke's range: the GPU is shared with a 13 GiB model.
13. **Not exercised by this smoke (residual):**
    - the flag-OFF path live: the next baseline flight must show `qwen fallback: off` and 0 `qwen` lines;
    - real 503-counted breaker failures;
    - finding 1's path;
    - a hung Ollama stream (the 60 s bound);
    - a soak beyond about 26 min.

## Not shown

- Nothing ran live: no Ollama, Gemini, app or build. Every Qwen path is proven only on stubbed fetch / SDK.
- I did not re-run the implementer's mutations.
- The Live-router probe reads 4 runs, counts only.
- The ~9 % figure in finding 2 assumes independence across turns.
- I did not run the Task 7 reader's self-test.

## Re-review 6a061ddd

Scope: finding 1 only. Opus, read-only (this append is the only write). `git show 6a061ddd`; the worktree's `electron/LLMHelper.ts` is byte-identical to the commit, and `fix/qwen-fallback` is at 6a061ddd.

### Verdict: READY (finding 1 fixed; one doc follow-up)

| Gate | Result |
|---|---|
| `npx vitest run electron/llm` (from the qwen-fallback worktree) | Files 56 passed, 1 skipped (57). Tests 763 passed, 1 skipped (764), 0 failed. |

- **Fixed:** breaker OPEN, trigger round, the Qwen back settles without a token (refused, error, deadline, empty) while `front.settled === null`: `realBack = start(BACK)` at once, logged `back started at …ms reason=qwen-back-dead`, watched before `--alive`, so `alive` never reaches 0 with the front pending (FR1, FR1b).
- **No double start:** guarded by `leg === qwenLeg && backIsQwen && !realBack`; `realBack`'s own callback fails `leg === qwenLeg`; `allDead` cannot start a second Qwen (`qwenLeg` set); no S timer exists (`qwenLeg` set at entry).
- **No start after the end:** a winner settles the front first (`settled` is set before watchers run), so a Qwen leg aborted as `lost` sees `front.settled !== null`; the cap / supersede path sees `answerSignal.aborted` (the gate guarantees a signal whenever `backIsQwen`).
- **No orphan request:** `realBack` is in `endOnAbort` (FR1d: both SDK signals aborted), is the loser when the front wins (FR1c), and is in the third-leg abort loop; as the winner it goes through `deliverWithMidAnswerReask` like a normal 3.1 back.
- **Which error is thrown (no winner):** front error first (unchanged); front empty + real back error: the real back's Gemini error (FR1e); front empty + real back empty: quiet return, as f6ebf1c4's both-empty. The neutral "breaker back gave no answer" error is now reached only when there is no real back (reason `front-error` / `front-empty`, where the front was already settled): unchanged from daa0c9c7.
- **other=:** names the real back's state when the front wins (`aborted` / `failed` / `empty`); the dead Qwen leg is skipped by the loop (settled error/empty). When the real back wins, `other=` names the front.
- **Breaker counting of the real leg:** it is a non-drilled 3.1 leg, so `start()` attaches `qwenBreakerNote31Result` like every 3.1 leg. State changes only at round-1 entry, so during this answer the state is OPEN: a 503 logs `(not counted: OPEN)`, a token does nothing, a win tallies `gemini=` in the window line (via `qwenBreakerNoteWin`). HALF-OPEN (time at entry) and CLOSED (a 3.1 token while HALF-OPEN) are untouched, exactly as for the redirect round's real 3.1 legs while OPEN. Cosmetic: an OPEN 503 still sets `leg.counted = true` (return value of NoteResult); harmless, since no S timer reads it on this path.
- **Drill:** with `b31` armed the real back is a drilled leg (no SDK call, not counted), as for a normal back.
- **Flag off:** `qwenLeg` stays null, so the new branch is unreachable; `realBack` stays null, `gBack === back`, `loser` unchanged, `endOnAbort`/the loop skip null. Semantically identical to daa0c9c7 / f6ebf1c4.
- **Accepted latency residual (by design, FR1b):** a Qwen back that is merely slow holds the real 3.1 back until the 8333 ms deadline, so the worst case is trigger + 8.3 s instead of f6ebf1c4's trigger; no cap loss.
- **LOW doc follow-up (not blocking):** the review asked to update spec 10-R10 and the report. `SPEC-qwen-fallback.md:405` still says the answer "waits for the 30 s cap"; the commit touched only LLMHelper.ts and qwenBreaker.test.ts. Amend R10 (and the smoke's residual list item "finding 1's path") before the smoke is read.

**Not shown:** I did not re-run the mutations named in the test comments, nor confirm FR1 is red on daa0c9c7 (read-only); no app, Ollama or Gemini call; the full suite and both tsc gates were not re-run (targeted `electron/llm` only).
