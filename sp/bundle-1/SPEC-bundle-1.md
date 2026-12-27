# SPEC bundle-1 (rev 2): stricter routing, short answers, cues by question shape, silent-ear failover, cue-trim follow-ups, fault drill

- **Authors.** Written 2026-10-07 by Opus as the spec author. Rev 2 fixes REVIEW-1 (B1–B4, R1–R7) and folds in USER-RULINGS.md. Rev 1 is kept as `SPEC-bundle-1.rev1.md`.
- **Roles.** A separate fresh Opus reviews. Sonnet builds, test first. Opus reviews the code.
- **Base.** MAIN `fix/coding-style-suffix-all-gemini` @ **dcefca0**, which carries the capture-pairing fix: "pair prompt captures by question text". `fix/cue-cutline` @ 6e3a310 lands with this bundle. Citations are spot-checked against the dcefca0 tree, unless a line says 6e3a310.
- **Hand-off rule.** No question or answer text appears in this spec or its evidence files, only ids and counts.

## 0. Verdict: what this bundle does

| # | Change | Where | Size |
|---|---|---|---|
| 1 | Router BLOCK_B becomes hard-first. A ≤12-word length guard ships ONLY IF the offline replay (with the app's 2000 ms deadline) shows the instruction alone fails (§1.4; user ruling 2). | routerInstruction.ts (generated), LiveRouterSession.ts shas; conditional guard in routerArbiter.ts + routerWiring.ts | prompt + ~15 lines |
| 2 | Short-answer rule: when 1–2 words answer the question, open with them, then one supporting sentence, ~15–25 words total. Applies to the pipeline and the Live instruction (user ruling 3). | prompts.ts SPOKEN_LENGTH_AND_DEPTH; Live INSTRUCTION | prompt only |
| 3 | No cue rule is sent for a short single-part question. The gate reads the **heard question's shape, not the route** (§3.1; user ruling 3). | prompts.ts (`cueRuleApplies`, `verbalPromptFor`), WhatToAnswerLLM.ts | ~20 lines |
| 4 | Cue coverage: **no wording change**. It is measured on the bench (C1, C2). | — | 0 |
| 5 | Silent-listener failover: **K = 5** consecutive interviewer utterances with no ear caption → the existing one-time 3.1→2.5 failover. Counting is armed at the ear's `connected` status (§5). | new earSilence.ts, main.ts | ~60 lines |
| 6 | trimCues follow-ups on 6e3a310: move the doc comment, remove `a`/`in`/`on`, handle `&` and `w/`. | verbalStreamFilter.ts | ~5 lines |
| 7 | Fault drill `NATIVELY_FAULT_DRILL`. It needs **`NATIVELY_AUTOSTART_MEETING=1`** (harness-only), an unpackaged build and the router flag; anything else is refused (§7). | main.ts, LiveRouterSession.ts | ~40 lines |
| 8 | Harness: `hasCueRule` becomes per-id, so the no-cue twins still run and are graded on a mixed hour (§3.2, R6). | interview60.flight.mjs | ~10 lines |

**Order of work:**
1. Baselines at dcefca0 (§9).
2. Build.
3. Offline Live routing replay (§1.3).
4. Guard decision (§1.4).
5. Replay bench (§8).
6. Gates (§9).
7. Smoke + drill (§7.4).
8. Final flight. It runs in a window the user names, while the user watches, logged on, on a quiet machine (user ruling 4). It has its own registration (§10).

## 0.1 Deviations from the approved plan — the user must sign these off

| # | Plan said | This spec does | Why |
|---|---|---|---|
| D1 | Cues: "none on 1–2-word and easy-short, on for hard/many-part"; the signal was left open | The gate is the **shape of the heard question**: ≤12 words, no `,`/`;`, no `and`, ≤1 `?`. The router's route is not used, flag on or off | The route was known before the pipeline prompt was built on only **16 of 49** r1 turns: dispatch Q+1306 ms p50 vs the router's first word Q+1542 ms p50. On easy-routed turns the pipeline answer is a hidden shadow. With the flag OFF (the default) no route exists |
| D2 | "Bold the first words" | **Dropped** | Without a model marker the renderer has no reliable boundary for "the answer words", tokens stream, and the overlay leg has never had an attended look. The cue's first line already shows the answer on cued questions |
| D3 | Silent ear: "no ear text for N s" | Counts **utterances, not seconds** (approved, ruling 1), with **K = 5, not the 4 the user approved** | 22 healthy runs reach 3 in a row in 4 of them (18%), so K = 4 sits one above the maximum. K = 5 still fires on both real episodes (7, 10) |
| D4 | "Offline routing replay on smoke + r1 recordings" | Per-item TTS clips from live40-tts-local and scenario50-tts-local, the liveall runner pattern | The r1 and smoke audio is the same live40 TTS (sample-identical clips, proven by liveall dry.mjs). Per-item clips allow the scenario50 validation and the 2000 ms deadline per item |
| D5 | Short-answer rule "pipeline prompt + Live instruction" | It also reaches **typed chat**: VERBAL_TYPED_PROMPT carries SPOKEN_LENGTH_AND_DEPTH | One shared constant. Typed chat is **not benched** (residual) |
| D6 | #8 "one cue line per asked part (max 3, grouped)" | **No wording change**; measured only | CUE_SHAPE_RULE (prompts.ts:219) already says it |
| D7 | Silent-listener failover (scope unstated) | Router flag ON only, like the existing failover (`earFailover.ts:18`) | Reuses the one-time failover path. With the flag OFF, a silent ear stays as today (the STT detector answers) |
| D8 | Sat drill: "force the ear to failed (2.5 failover live)" | The drill **mutes** the ear (zero PCM). The 2.5 failover is reached through the new silent-listener path, not through the ear's status `failed` | The failover is one-time per meeting, so a separate `ear-fail` fault could not run in the same smoke as `ear-mute`; it would need a second app run, or a public state setter on GeminiLiveRouter (a new backdoor surface). The status-`failed` trigger stays covered by `earFailover.test.ts` only, and has never fired live (r1: ear failovers 0) — a residual |

---

## 1. Routing (#5 revised)

### 1.1 Facts
- BLOCK_B (`electron/audio/routerInstruction.ts:4`) puts the EASY condition first.
- r1 misrouted HARD 4/27 (RH04, RH05, RH07, RH08). The smoke misrouted 3/27.
- Live's answers on those four cover every part (r1 `interview60.answers.router-live.json`). So this is a bias, not a premature end of turn.
- The two-key classifier rule was killed by the probe: regex 0/4; keyword 2/4 with 6–7/20 EASY blocked.

### 1.2 New BLOCK_B (hard-first)
```
[LIVE MODE]
You are listening to a live job interview through the interviewer's microphone. The speaker is the INTERVIEWER; the candidate is described in the context below.
When the interviewer finishes a question, decide:
- Say the single word hard if ANY of these is true: the question asks two or more things (two questions, a second sentence that asks something, or "X, and why/how Y"); it names three or more options, components, types or steps to cover; it asks you to explain what happens, distinguish, compare several things, design, walk through, debug, or says "how would you" about a named system; it refers to earlier questions, the candidate or a situation (that / this / it / your / earlier / why that / tell me about).
- Only if none of these is true, and the interviewer names ONE concept and asks what it is, what it does, or how it differs from ONE other concept ("the difference between X and Y" is one part), answer it in at most 80 words.
Wait until the interviewer has finished the whole question before replying. If what you heard is not a question for the candidate, output nothing.
[END LIVE MODE]
```
It is tuned on live40 only.

### 1.3 Offline Live routing replay (before the bench; no app)
- **Runner:** `natively-lab/sp/bundle-1/routing/run.mjs`, following the `router-default/liveall/run.mjs` pattern.
  - One `gemini-3.8-live` session per roster pass. Follow-ups hear their parents.
  - It uses the same resume rule and the same one-recovery rule.
  - Clips come from `live40-tts-local`, and from `scenario50-tts-local` for S1+S2 (40 items). **holdout40 is never used.**
- **System = the app's bytes.** The runner uses `buildRouterSystem(ctx)` from the BUILT dist (`LiveRouterSession.ts:12`).
  - ctx is the r1 router context, verified by `context_sha12=b2a43a2159a2` (266 chars; r1 log "session connect"). The runner refuses on a mismatch.
  - If that context cannot be regenerated, the run stops and the user is asked. A different context is not substituted silently.
- **Classification = the app's rules.**
  - Q = clip end. The first word is classified with the dist's `completeFirstWord`/`isHardWord` (`routeReader`).
  - **EASY** only if the first word is a non-hard word **and arrives ≤ 2000 ms after Q**. This is the arbiter's `DECIDE_MS` (`routerArbiter.ts:32`) and row 2 (`:207-209`).
  - **HARD** = the first word is `hard`, including garbled repeats such as `hard.hard`.
  - **LATE** = the first word arrives after Q + 2000 ms → pipeline in the app. **NONE** = no text.
  - Clip end is earlier than the app's VAD speech end (the app's Q), so this deadline is the stricter side.
- **Arms** (3.8 Live only; no lite quota):

| arm | instruction | roster | reps | role |
|---|---|---|---|---|
| B0 | current (`e29bf3810128` / `e11c240063ea`) | live40 | 1 | calibration |
| B1 | new BLOCK_B + the §2 Live clause | live40 | 2 | tuning |
| V | same as B1 | scenario50 S1+S2 (40) | 1 | validation, never tuned on |

- **Calibration gate (rule 8), read first.** B0 must route at least 2 of {RH04, RH05, RH07, RH08} to EASY.
  - If it does not, the offline replay cannot show an improvement.
  - The routing claim then moves to the app smoke (§7.4, S-R1/S-R2). That smoke runs on live40, the **tuning set, so it is not validation**.
  - **No length guard ships** in that case.
- **Bars (pre-registered):**
  - **R1:** B1 live40 HARD routed EASY ≤ 1 of 27, **in each rep**.
  - **R2:** B1 live40 EASY (within the deadline) ≥ 15 of 20 in each rep, **and** ≥ B0's EASY − 3.
  - **R2t:** B1's first-word p50 ≤ B0's + 300 ms. Report p50 and p90 for both.
  - **R3:** V scenario50 routed EASY ≤ 2 of 40. All scenario50 items are HARD by the router key: the shortest is 12 words, and every item is multi-part or refers to context.
  - **R4:** 0 garbled routing tokens shown. Text whose first word normalises to `hard` but is not exactly `hard` counts as a failure.
  - Reported only: the short-answer opening on Live (RE10, RE14 × 2 reps), and LATE counts per arm.

### 1.4 Length guard: decided by the replay
- **What it does:** a dispatched question of more than 12 words → pipeline at dispatch (row 3, reason `length`).
- **How it was fitted:** the cutoff was fitted on live40 roster text (3/4 misroutes caught, 1/20 EASY blocked). RH04 has 11 words and is not caught.
- **Offline evaluation** is free. Apply the guard to the r1 **heard** dispatch text per id (§3.1's source), on top of B1's deadline-aware routes.
- **Rule.** Ship the guard ONLY IF all of these hold:
  - the calibration gate passed;
  - B1 alone fails R1;
  - B1 + guard passes R1 in both reps;
  - the guard blocks ≤ 2 of B1's EASY in each rep.

  Otherwise there is no guard.
- **Residual.** If the guard ships, scenario50 cannot validate its EASY cost, because scenario50 has no EASY items.
- **Code if it ships:**
  - `routerWiring.answered(turnId, question)` (`routerWiring.ts:34`) passes the word count to `turnDispatched(id, at, q, qSrc, words)` (`routerArbiter.ts:94`).
  - In `tryDecide` (`routerArbiter.ts:203`), right after the router-down row, add `if (words > LENGTH_GUARD_WORDS) return this.decide(t, 3, 'pipeline', 'length')`. Comment: "12, fitted on live40 by the 2026-10-07 probe".
  - At `main.ts:2190`, pass `d.question`.
  - `router-hour-read.mjs` must learn the reason `length`.
  - Tests first (`routerArbiter.test.ts`): 13 words → row 3 `length`, with the Live text ignored; 12 words → today's path; router down still takes row 1.

### 1.5 How the instruction changes
- The generator is `natively-lab/sp/bundle-1/gen-router-instruction.mjs`, a copy of `router-default/gen-router-instruction.mjs`.
  - It reads `bundle-1/instruction.txt` (l20d's text + the §2 Live clause) and `bundle-1/block-b.txt`.
  - It pins and prints their NEW sha256 values. The build writes those into `LiveRouterSession.ts:7-8`.
- **Pins to update in the same commit:**
  - `LiveRouterSession.test.ts` (the sha pins);
  - `electron/test/golden/routerCapture.mjs:9-10` (`EXPECTED_BLOCK_SHA12`, `EXPECTED_INSTRUCTION_SHA12`);
  - `electron/test/golden/routerHarness.test.ts:215` (connect-line fixture).

  `passes/router-default/guard-rd.mjs` is r1's registered guard and is **not edited**; the final flight's own guard takes the new values.
- **New test:** BLOCK_B contains `Say the single word hard if ANY`.

## 2. Short-answer rule (#6)

- **Pipeline.** Insert into `SPOKEN_LENGTH_AND_DEPTH` (`prompts.ts:280-300`), right after the line at :282:
  > `If the question can be answered in one or two words — yes or no, a choice between options it names, a name or a number — say exactly that first, then one supporting sentence: about 15 to 25 words in all. A question with several parts follows the structure rule below instead.`

  The structure rule (:295-300) still OVERRIDES length.
- **Live.** Append to the INSTRUCTION's length paragraph (routerInstruction.ts:3), via §1.5:
  > `If the question can be answered in one or two words — yes or no, a choice, a name or a number — say that first, then one supporting sentence, about 15 to 25 words in all.`
- **B1 fix: the prompt bytes change, and this is stated, not hidden.**
  - `SPOKEN_LENGTH_AND_DEPTH` sits inside `VERBAL_TYPED_PROMPT` (:2392). So **both** verbal prompts change, and so does typed chat (D5).
  - The pre-cue identity sha **4495445db0c2** (cue-flag/SPEC-BRIEF.md; computed by `cue-flag/precue-identity.mjs`) **no longer holds and is retired**.
  - The invariant that replaces it: `VERBAL_WHAT_TO_ANSWER_PROMPT === VERBAL_TYPED_PROMPT + CUE_RULE` (already pinned at `prompts.test.ts:282`).
  - The build records the new `VERBAL_TYPED_PROMPT` sha256/12 in its report.
  - `CUE_RULE` is unchanged (sha **8e15e4e7dd41**). So `natively-lab/sp/dist-proof.mjs:50` and h40d-twins still pass.
  - No MAIN test or tracked harness pins 4495445db0c2: a grep finds only historical probe `results.json` files.
  - `carriesSpokenBudget` (`knowledgePromptBudget.ts:23`) tests `includes(SPOKEN_LENGTH_AND_DEPTH)`, so it still matches.
- **Tests first** (`prompts.test.ts`):
  - the paragraph is present exactly once;
  - it comes before `[ANSWER THE QUESTION'S STRUCTURE`;
  - the tail pins (:238, :271, :281-282) still hold.

## 3. Cues by question type (#7)

### 3.1 The signal and its measured effect on HEARD text (B2 fix)
- **The gate.** `cueRuleApplies(q)` is false (no cue rule sent) iff all of these hold:
  - words ≤ 12;
  - no `,` or `;`;
  - no standalone `and`;
  - at most one `?`.

  `or` is not a marker, because a choice is a one-word answer.
- **Its input** is `lastInterviewerTurn(cleanedTranscript)` (`WhatToAnswerLLM.ts:252`). dcefca0's pairing work showed that this equals the dispatch line's `question=` (exact after normalisation, 18 runs).
- **Measured on heard text** (`bundle-1/gate-heard.mjs` → `gate-heard.out.txt`):
  - source: the last `dispatch: answer|supersede … question=` per id;
  - ids come from the harness's own play-window pairing (`readDispatches`/`idsForDispatches`, copied from `interview60.prompts.mjs` @dcefca0, because its dist import is stale before a rebuild);
  - output is counts and ids only.

| run | roster | dispatched | no cue rule: EASY | HARD QF | HARD H | HARD AF | total |
|---|---|---|---|---|---|---|---|
| r1 (10-07) | live40 | 47/47 | 13/20 | 5/9 | 1/11 | 4/7 | **23/47** |
| router-smoke 23:01 | live40 | 47/47 | 13/20 | 5/9 | 1/11 | 4/7 | 23/47 |
| router-smoke 22:25 | live40 | 47/47 | 13/20 | 5/9 | 1/11 | 4/7 | 23/47 |
| s50m | scenario50 | 40 | — | — | — | — | **1/40** (S1Q08F) |
| eq (10-06) | scenario50 | 40 | — | — | — | — | 1/40 |

- **Heard vs roster.**
  - On live40, roster no-cue → heard cue: **0**.
  - Roster cue → heard no-cue: **1** (RH16; the heard text has no comma).
  - The measure therefore does discriminate: that one known flip shows it. The feared lead-in commas and fillers did not appear, because this audio is synthetic TTS (residual).
- **Real cue loss on HARD items: 10 of 27 live40 HARD**, on all three runs: RH01, EF03, EF04, EF05, EF06, RH18, EF02, RH13, RH02, RH16. Rev 1 said 8. The user accepted the loss (ruling 3); each item loses about one cue line.
- **On scenario50 cue mode is unchanged**: 1 of 40 dispatched.
- **Frozen for the bench** (captured ids, §8): **22** no-cue ids = the 23 above minus EF02, which has no capture. 20 cue ids.

### 3.2 Code
- **prompts.ts.** Add `export function cueRuleApplies(q: string): boolean` and `export const verbalPromptFor = (q: string) => cueRuleApplies(q) ? VERBAL_WHAT_TO_ANSWER_PROMPT : VERBAL_TYPED_PROMPT;`.
- **WhatToAnswerLLM.ts.**
  - Compute `const verbalPrompt = verbalPromptFor(knowledgeQuestion)` once.
  - Use it at :334, :345, :356 and :431, so the fallback sends the same prompt as the primary.
  - Log one line per verbal answer: `[Answer] cue rule: sent|skipped words=<n>`.
  - The coding path is untouched.
- **Engine.** With no sentinel, `stripCueBlock` reports `[]` once and the engine logs `[Answer] cues: []` (`IntelligenceEngine.ts:473-474`). This is unchanged.
- **check-smoke-cues (LAB).** A `cues: []` that follows `cue rule: skipped` counts as expected. Any other `[]` is a failure, as today.
- **R6 fix: `hasCueRule` becomes per-id** (`interview60.flight.mjs:184-187`).
  - New `cueRuleIds(captured)` = the capturedOnly ids whose system carries `[CUES FIRST]`.
  - The three captured-no-cues twins run `--only <those ids>`. They skip, with their log line, only when the set is empty.
  - This keeps the user's rule that every flight grades the bare 3.5-lite HIGH and bare 3.1-lite LOW arms beside the in-app arm and the twins. The bare arms are untouched.
  - `answers.mjs --no-cues` keeps refusing ids without the rule; `--only` keeps them out.
  - Tests first (`interview60.flight` test): a mixed capture → only the ids carrying the rule; none → skip; all → every id.
- **Tests first** (`prompts.test.ts`). A gate truth table:

| input | `cueRuleApplies` |
|---|---|
| RE02-like short definition | false |
| a choice joined by "or" | false |
| a "difference between X and Y" | true |
| "X, and why Y" | true |
| a comma list | true |
| a 13-word single clause | true |
| two `?` | true |
| empty | false |

  **WhatToAnswerLLM test** with a stub helper:
  - short question → the sent system equals `VERBAL_TYPED_PROMPT`;
  - long question → `VERBAL_WHAT_TO_ANSWER_PROMPT`;
  - the fallback gets the same prompt;
  - one `cue rule:` line per answer.

### 3.3 Router flag OFF
Same behaviour. The gate never reads the router.

## 4. Cue coverage (#8): no wording change
CUE_SHAPE_RULE (`prompts.ts:219`) already asks for one line per part the QUESTION names, and for grouping into themes beyond 3. It is measured by C1/C2 (§8).

## 5. Silent-listener failover

### 5.1 Evidence (`bundle-1/ear-gap3.cjs` → `ear-gap3.out.txt`)
- **Unit.** Interviewer Deepgram utterances, `speech-started` → `utterance-end` (main.ts:1264-1265).
  - An utterance is captioned if a `[LiveCaption]` falls in [S − 2 s, U + 10 s].
  - Counting starts after the run's first caption.
- **Usable runs (R1 fix).** 33 logs have ≥ 10 captions. **Only 24 have utterance events**: the runs before s50b log no `speech-started`.
  - Of the 24, **22 are healthy** and 2 hold the silent episodes. Rev 1 said 31.
- **Healthy runs.** The maximum of consecutive uncaptioned utterances is **3**. That maximum occurs in **4 of 22** runs (s50f, s50j, cuesmoke 10-01, h40d). So misses cluster, and K = 4 has a margin of one.
- **Episodes.**
  - `2026-09-30T13-46-52-cuesmoke`: from 13:19 (goAway), **10** in a row over ~18 min.
  - `2026-09-30T11-45-30-br1`: 11:32–11:43, **7** in a row.
  - In both, the ear stayed `connected` through 1011 "Internal error" reconnect churn, so `shouldFailOver` never saw `failed`.
- **Wall-clock gaps are the wrong unit.** The healthy maximum from the last caption to an uncaptioned utterance end is 237 s.
- **2026-09-04 after5 is healthy, not an episode.** Its 7-final run on the old metric is the finals inside long interview60 questions (7–10 finals each), and each question is captioned at its end. It has no utterance events, so it is not in the 22.
- **2.5 emits `[LiveCaption]` (R2 check), proven in a log.** h40d (`interview60.runs/2026-10-02T11-39-41-h40d`) flew on `gemini-2.5-flash-native-audio-latest` (its `interview60.flight.done.json:7`), and it is one of the 22 healthy caption runs. The 2026-09-03 Live-only runs (898 and 820 fragments) agree.

### 5.2 Rule
- **K = 5** (D3). Margin 2 above the healthy maximum. It fires on the 5th utterance in both episodes, about 1.5–4 min in.
- **Arming:** the watch starts counting at the ear instance's first `connected` status, and is reset per ear instance and on every caption. Startup before the first caption was not measured (residual).
- **Module.** `electron/services/earSilence.ts`, a pure module (no clock, no I/O):
  - `createEarSilenceWatch({ k: 5, graceMs: 10_000, leadMs: 2_000 })`;
  - methods `arm()`, `caption(at)`, `utteranceStart(at)`, `utteranceEnd(at)`, `tick(now) → 'silent' | null` (once) and `reset()`;
  - constants carry their provenance (this section).
- **main.ts wiring.**
  - Create the watch in `startLiveRouter` (:2223). `arm()` on that router's first `status: connected`.
  - `caption` comes from `router.on('caption')` (:2265).
  - Utterances come from the interviewer STT events (:1264-1265). `tick` is scheduled at U + graceMs.
  - On `'silent'`, if `shouldFailOver({ …, state: 'failed', reason: 'silent-listener' })` (`earFailover.ts:9-24`, guards unchanged), call `failOverEar(router, 'silent-listener')`.
  - `failOverEar` is extracted from :2240-2254, so the status path and the silence path share it.
  - **On 2.5, or when already failed over:** log once per ear instance `[Router] ear silent model=<2.5|3.1> no-failover-left`, and take no other action (R2).
- **Tests first** (`earSilence.test.ts`):
  - nothing counts before `arm()`;
  - 4 misses → null; the 5th → `'silent'`, and only once;
  - a caption in the window resets the count;
  - a caption at S − 1.9 s counts, at S − 2.1 s does not;
  - a caption at U + 10 s counts;
  - a pending utterance (now < U + 10 s) is not judged;
  - **two starts before one end → the FIRST start is used**;
  - **a start with no end** expires at the next start + 60 s and is not counted;
  - an end with no start is ignored;
  - `reset()` clears pending utterances.

  `earFailover.test.ts`: reason `silent-listener` → true under the same guards; false with the flag off, on 2.5, when already failed over, or when overridden.

## 6. trimCues follow-ups (6e3a310)
In `verbalStreamFilter.ts` @6e3a310:
- Move the `DANGLING_CUE_WORDS` comment and const (:700-710) above trimCues' original doc comment, so that comment sits on `export function trimCues` again (:712).
- Remove `a`, `in` and `on`. They end real phrases: "Plan A", "log in", "opt in", "turn on".
- Add `&` and `w/`. Match the lowercased raw token **before** stripping trailing non-letters: today `&` strips to `""` and `w/` to `w`, so neither ever matches.
- Tests first (`verbalStreamFilter.test.ts`):
  - a cut line ending `… Store &` → `… Store`;
  - a cut line ending `… cache w/` → `… cache`;
  - `… Plan A` and `… log in` are kept;
  - an uncut line ending in `and` is unchanged;
  - the 6e3a310 tests still pass.

## 7. Fault drill and smoke

### 7.1 Gate (B3 fix): harness-only
- **Trigger.** `NATIVELY_FAULT_DRILL="router-drop@<sec>,ear-mute@<sec>"`, in seconds after meeting start.
- **Honoured only when ALL hold:**
  - `!app.isPackaged`;
  - `NATIVELY_AUTOSTART_MEETING === '1'` (the harness-only start, main.ts:3633);
  - `NATIVELY_LIVE_ROUTER === '1'`.
- **Refusals.** Otherwise log `[Drill] refused reason=<packaged|not-harness|router-off>` and arm nothing. Check the conditions in that order and log the first one that fails.
- **Malformed input.** A malformed spec or an unknown token → `[Drill] refused reason=parse <token>`, nothing armed. The parse refusal logs the token only.
- **Armed** → `[Drill] armed <spec>`.
- **Why `NATIVELY_AUTOSTART_MEETING`.** Dev builds load `.env` (main.ts:5-6). A drill variable left in `.env` therefore cannot fire in a meeting the user started by hand.
- **Final flight.** Its guard additionally requires `NATIVELY_FAULT_DRILL` to be absent.

### 7.2 Faults
- **`router-drop`.** `LiveRouterSession.drillDrop()` calls `this.session?.close()`, so the real `onclose → handleClose → scheduleReconnect` path runs (`LiveRouterSession.ts:227-261`). It logs `[Drill] router-drop`.
- **`ear-mute` (R2 fix).** For the ear instance that is current at that moment, the three write sites (main.ts:1394, :1512, :1555) send **zero PCM of the same length** instead of the chunk.
  - The session stays fed, like the real episodes. A starved session's own close would void the drill.
  - A failover's new ear is not muted.
  - Implementation: `this.drillMutedEar === this.liveRouter ? Buffer.alloc(chunk.length) : chunk`.

### 7.3 Tests first
- A pure `parseDrill(spec, { packaged, harness, routerOn })` with a refusal for each reason, in order, and the parse errors.
- `drillDrop()` on a fake session → `handleClose` with the current gen → exactly one reconnect scheduled.
- The mute substitution: same length, all zero, only for the muted instance.

### 7.4 Smoke bars (R3): one scheduled smoke on live40.wav, flag ON, drill armed
- **Drill timing.** router-drop at ~600 s; ear-mute at ~1500 s.
- **Drill windows.** [T, T + 120 s] for router-drop. For ear-mute, from T to the 2.5 ear's first caption + 60 s.
- **The clean bars are read outside the drill windows.**

| Bar | Rule |
|---|---|
| S-H health | every dispatched question answered; doubles ≤ 1; 0 hard failures; the dist proof shows the new shas and `[Answer] cue rule:` |
| S-R1 | HARD shown Live ≤ 1 of the HARD items outside the windows |
| S-R2 | EASY shown Live ≥ floor(13 × n_EASY_outside / 20), where n_EASY_outside is the number of EASY items outside the windows (r1 registration's 13/20, PREREGISTER-router-default.md:205) |
| S-SL | 0 `reason=silent-listener` outside the ear-mute window |
| S-CUE | check-smoke-cues CLEAN with `skipped` accounting: every `cues: []` is preceded by `cue rule: skipped`; well-formed ≥ 90%; 0 over 3×5 |
| D1 router-drop | `session close` ≤ 1 s after T; `session up` ≤ 5 s after T; every dispatch while down → row 1, shown=pipeline, answered; the first dispatch after `up` has router=up; 0 `session failed` |
| D2 ear-mute | 0 `reason=silent-listener` before T, and `ear failover … reason=silent-listener` at or before the 5th interviewer utterance after T (the watch is not reset at T, so up to 3 healthy misses before T may carry over); `[Router] ear model=gemini-2.5-flash-native-audio-latest`; a `[LiveCaption]` within the next 2 utterances; every dispatch in the window answered |

- **If the calibration gate failed (§1.3),** S-R1/S-R2 carry the routing claim on the tuning set. This is stated as not validation, and no guard ships.

## 8. Replay bench (r1 captured prompts): pre-registered

- **Captures (R5 fix).**
  - **Primary: re-pair r1 with dcefca0's tool on a COPY.** Copy r1's `verbal-prompts.log`, `natively_debug.log` and `interview60.timeline.json` into `bundle-1/bench/r1-repaired/`. Then run `node electron/test/golden/interview60.prompts.mjs <copy>` and `--check <copy>`; it must exit 0.
    - This runs from MAIN after the dist is rebuilt at dcefca0+. The tool imports `promptCapture.js` from the dist, which is stale today.
    - r1's committed `prompts.json` is never overwritten.
  - **Cross-check: content match.** Take the capture's last `[INTERVIEWER]` line, compare it to the dispatch `question=`, then map to the id by play window.
    - The same normalised-equality rule dcefca0 uses.
    - Ties are broken by capture time order.
  - Both methods must give the same id → capture map.
  - **Expected id set (frozen): 42** = live40's 47 minus EF02, RH09, RH15, EF07 and RH20 (behavioral, never captured). Any other set stops the bench.
- **Model.** gemini-3.5-flash-lite, thinking HIGH: r1's hedge front.
- **Arms.**
  - **C** = the captured bytes, ×3.
  - **T** = ×3. Take the captured system, replace the old `SPOKEN_LENGTH_AND_DEPTH` bytes (from the r1 dist, sha recorded) with the new ones, and strip `CUE_RULE` (`withoutCueRule`) on the **22 frozen no-cue ids** (§3.1).
    - The transform refuses unless each old constant occurs exactly once.
    - The new dist's gate must agree with the frozen 22 on the captures' own last lines. If not, the bench stops.
  - **Total:** 252 calls.
- **Grading (6 `claude -p` sessions).**
  - 2 Opus graders (`claude-opus-5-5`, pinned, `--setting-sources project,local`) × 3 blind files of 84. Each file holds one C rep and one T rep, shuffled, with ids hidden.
  - **Acceptable** = both graders give correctness 2 and on-topic 2. **Weak** = neither acceptable nor wrong. **Wrong** = correctness 0 from either grader.
- **Noise used:**
  - acceptable rep spread 4 of 39 (cue bench control [27.5, 31.5]); h40d control 36–38;
  - thinking-token cue effect +161 (h40d) and +55 (scenario50);
  - TTFT p50 3414 vs 3973 ms (h40d);
  - where noise is unknown on r1 bytes, the tolerance formulas below use C's own reps.
- **Item sets (frozen):**
  - **MP** (multi-part): RH03, RH04, RH05, RH07, RH08, RH11, RH12, RH17, RH19.
  - **NS** (non-short) = the 20 captured cue ids.
  - **SH** (short-answer): RH06, RE10, RE14, RH16, RH19, RH13.
  - **SH1** (single-part short): RE10, RE14, RH16, RH13.

| Bar | Rule |
|---|---|
| **Q1** quality, aggregate | T's acceptable band [min, max of 3] overlaps or exceeds C's, AND mean(T) ≥ mean(C) − 2 (of 42) |
| **Q2** wrong | 0 new wrong: no id wrong in any T rep that is wrong in no C rep; total wrong T ≤ C |
| **Q3** per-item weak-drop (R4) | at most **1** id that is acceptable in all 3 C reps and acceptable in 0 T reps; every SH and MP id that does so is named in the result |
| **L1a** words, per question | per NS id: T median words ≤ 1.25 × C median, with ≤ 2 ids over; pooled NS median T ≤ 1.05 × C |
| **L1b** multi-part not shortened | pooled MP median T ≥ 0.9 × C, AND **per MP id** T median ≥ 0.75 × C median (no exception) |
| **L2** thinking | pooled median `thoughtsTokenCount`: T ≤ C + max(50, C's spread of rep medians); no-cue and cue subsets reported separately |
| **L3** TTFT | pooled p50: T ≤ C + max(200 ms, C's spread of rep p50s); p90 reported |
| **S1** short-answer opening | SH × 3 = 18: the first 5 spoken words contain the frozen key (RH06/RH16: yes/no; RE10: "Azure Functions"; RE14: "Parquet"; RH19: real-time/serverless/batch; RH13: "O of one"/"constant"/"O(1)"); T ≥ 15/18 and T ≥ C (T at ceiling passes) |
| **S2** short-answer length, per question | SH1 × 3 = 12: spoken words 10–35 on ≥ 9/12 in T, and no SH1 id over 35 in all 3 T reps |
| **C1** cue coverage | Frozen required lines, min(named parts, 3), counts only: RH03 1, RH04 2, RH05 3, RH07 3, RH08 3, RH11 1, RH12 3, RH17 1, RH19 1. An MP id meets it when its displayed cue lines ≥ that count. Count the MP ids meeting it per rep (of 9). Bar: mean over reps T ≥ mean C − 1 |
| **C2** gate honoured | the 22 no-cue ids in T: 0 cue blocks (22 of 22 per rep); the 20 cue ids: cue blocks present ≥ 90% per rep |

- **Any failed bar stops the chain** (the plan's stop rule): root cause, fix, re-check. No second bench fits this week's budget.

## 9. Baselines and gates (R: rebase on dcefca0)
- **Step 0, before any code: re-take the baselines at dcefca0.** The router-default numbers are from 17d199d and are void for this bundle.
  1. Build first. The dist predates dcefca0, and `interview60.prompts.test.ts` needs the rebuilt `promptCapture.js`.
  2. Then run the full vitest suite, serial, from a temp cwd with `--root`.
  3. Run root `tsc`, and `tsc -p electron/tsconfig.json` by file:line.
  4. Save to `bundle-1/baseline-{suite,tsc-root,tsc-electron}.txt`.
- **Gates (after the build, before the bench and the smoke):**
  - full vitest: 0 fail, with only the new tests added;
  - root `tsc`: 0;
  - electron `tsc`: exactly the dcefca0 baseline set, by file. At 17d199d it was 6 (GeminiLiveRouter.ts:125; ipcHandlers.ts:3436 ×2, :3439; KnowledgeOrchestrator.ts:349, :351). Line drift is allowed only in files this bundle edits.
  - a build marker and timestamp;
  - a dist proof showing the new router shas, `cueRuleApplies`, `[Answer] cue rule:`, CUE_RULE 8e15e4e7dd41 and the new typed-prompt sha.

## 10. Build order and owners
1. **Step 0** baselines (controller).
2. **T6** trimCues on fix/cue-cutline → filter tests.
3. **T2 + T3** prompts, gate, WhatToAnswerLLM, per-id `hasCueRule` → their tests.
4. **§1.5** generator + shas + pin updates → LiveRouterSession/routerCapture/routerHarness tests.
5. Build → offline replay (§1.3) → guard decision (§1.4) → **T1b** only if the rule says so.
6. **T5** earSilence + main wiring → **T7** drill → gates (§9).
7. Bench (§8) → smoke and drill (§7.4).
8. **Final-flight registration.** Owner: the controller, authored by Opus and reviewed by a separate Opus. **Deadline: Sat 2026-10-10.**
   - It carries the new shas and the per-id twins.
   - It runs the bare 3.5-lite HIGH and 3.1-lite LOW arms, graded.
   - It grades the in-app cue blocks.
   - It requires `NATIVELY_FAULT_DRILL` to be absent.
   - It reads `cue rule: skipped` correctly.
   - The flight flies in a window the user names, attended (user ruling 4), not at 03:00 unattended.

## 11. Not shown / residual risks
- **Routing generalisation.** B1 is tuned on live40. scenario50 validates only the HARD side, since it has no EASY items. The guard cutoff (12) and the cue gate cutoff (12) are both fitted on live40.
- **Offline vs app.** The offline replay may be more lenient than the app (router40: 1 offline vs 3–4 live misroutes). The calibration gate and the deadline narrow the gap; only the app smoke closes it, and it is on the tuning set.
- **Router context fidelity** depends on regenerating sha12 b2a43a2159a2. If it does not regenerate, the run stops and the user is asked.
- **Heard text is synthetic TTS. ASR punctuation cuts both ways.** Added fillers and lead-in commas flip items toward cues (the safe side). Dropped commas flip items toward no cues: RH16 did exactly that on this audio (§3.1). In real speech both directions are unmeasured.
- **Silent ear.**
  - K = 5 rests on 22 healthy synthetic runs plus 2 episodes.
  - Real-interview behaviour and startup before the first caption are unmeasured.
  - Quota-silence (captions flow, no tool call, 2026-09-03) is invisible to a caption detector.
  - A silent 2.5 ear has no failover (now logged).
  - With the flag OFF, nothing changes.
- **Bench.**
  - n = 42 (behavioral items have no capture). SH n = 6, MP n = 9.
  - 3.5-lite HIGH only: the 3.1-lite back leg, typed chat and Live answer quality under the new instruction are not graded.
  - Cue content is not graded (budget); only mechanical coverage is.
- **Short HARD follow-ups lose cues:** 10 of 27 live40 HARD (accepted, ruling 3). The effect on the candidate is unmeasured.
- **Drill.** It covers two faults. The ear's status-`failed` failover trigger (D8), quota closes, router VOID, append and supersede stay test-only.
- **K choice.** The user approved "4 in a row". K = 5 needs their sign-off (D3).
