# Version 2: design and build plan

24 Dec 2026. Code read at MAIN 48dc636c. For a fresh Opus review, then a Sonnet builder on `feat/simple-pipeline`. Reuses DESIGN-4live-v1.md, DESIGN-4live.md and both review rounds. **[A]** = assumption.

| Job | Version 1 (today, default) | Version 2, 4 Live healthy | Version 2, 4 Live not healthy |
|---|---|---|---|
| Words / end of speech | Deepgram / our detector | same | same |
| Spotting | Groq (plain text rule when it fails) + 3.1 | **4 Live + plain text rule** | **exactly Version 1** |
| Easy answers | 4 Live | 4 Live, same session | Flash-Lite, as Version 1 does |
| Hard answers | Flash-Lite + 3.1 helper, then Qwen4 | same | same |

"Text rule" = the plain shape check on Deepgram's words that already runs when Groq fails (QuestionDetector.ts:321, 398-470). "Lab" = the 4 Live test with this instruction (night-1224/e4). "Flights" = the five stress runs, all with Groq off.

## 1. Decisions

| # | Decision | Reason |
|---|---|---|
| 1 | **While healthy, 4 Live's "question" or the text rule marks the turn.** Groq is not asked, 3.1 is listened to but not used | The rule missed 6-9 of 82 questions per flight. 4 Live called all of them in the lab except C16, which the lab did not contain. The rule needs no service |
| 2 | **4 Live's "no" never overrules the text rule** | The rule was wrong on 1 small-talk line (A02), which the small-talk filter already drops. A wrong "no" would lose a question |
| 3 | **3.1 stays connected (hot)** | It must already have heard the question that 4 Live missed. Same 2 sessions as today: 0 quota closes in flights 1-3 |
| 4 | **Groq is asked only when 4 Live is not healthy** | It holds no state, and answers in 0.3-0.7 s. This also ends its per-minute limit problem (reached at about 11 calls a minute) |
| 5 | **4 Live's question type is used if it arrived before the answer is sent** | The rule knows only "coding" or "verbal"; in Version 1 Groq supplies "behavioral" |
| 6 | **4 Live's wording never reaches the answer prompt** | Its tidied question gave worse hard answers (17 against 22-23 of 34) |
| 7 | **3.8 is not started automatically.** It stays a Version 1 option | Flash-Lite already covers a gap, and a new session on the same key is most likely refused just then **[A]** |

**What Version 2 can still get wrong**
- Question-shaped remarks to someone else are answered, as today.
- A complete first half of a two-part question is answered on its own, as today (8-9 of 18).
- An odd question that both the rule and 4 Live call "no" is lost. Version 1 has two more chances (Groq, 3.1). The lab run and the flights must count this.

## 2. Healthy: one definition

Kept in one small pure module. Not healthy if any of these holds; the first one is the logged reason.

| Reason | Starts | Ends |
|---|---|---|
| `starting` / `down` / `quota` | no session up (cut, refused, quota refusal) | session up |
| `aloud` | 4 Live speaks | the replacement session has taken over |
| `silent` | a turn with words, whose voice stopped 2.0 s ago, got no call of any kind. Checked at the next event, no timer | the next call |

- 2.0 s: all 90 lab calls came 0.99-1.82 s after the voice stopped.
- **After 2 silent turns in a row: reopen the session**, at most every 2 min (3.1's own numbers, GeminiLiveRouter.ts:294-296). A deaf session never refreshes itself, because refreshes follow calls.
- **Refresh:** healthy. The old session listens until the new one takes over (LiveRouterSession.ts:351-391). In Version 2 "quiet" comes from our repaired detector; today the refresh is skipped all through noise (5 of 5).
- **Noise with no voice stop seen:** health does not change. The rule for 3.1 below covers it.

**Return is automatic** when the reason ends. Nothing is locked for the rest of the meeting. A turn that began before the return does not count as heard.

## 3. A question in flight: who decides

**4 Live's "question" marks the open, unanswered turn** only if our detector saw that turn's own speech stop at least 0.8 s before the call. Its speech counts from when the voice began. No stop seen: the mark is ignored. A mark also cancels a "no" the text rule gave that turn. It enters the dispatch as `match`.

**3.1's report, while healthy, is ignored only if every turn with words in the last 30 s is covered.** A turn is *covered* when:
- it was marked as a question (by 4 Live, the rule or Groq), **or**
- 4 Live said "no" at least 0.8 s after the turn's last voice, one session heard the whole turn, and no new voice came after the "no".

Otherwise the report goes down **today's path at once**, unchanged, with today's own checks. An open turn that has voice but no words is not covered. While 4 Live is not healthy, every report takes today's path.

30 s, because 3.1's reports can come 20-25 s late (interviewerTurn.ts:254-255).

| Known way to go wrong | Closed because |
|---|---|
| 4 Live down for Q1, back for Q2; 3.1's Q1 report arrives during Q2 | Q1's turn is not covered, so the report is used |
| 4 Live's "question" was not accepted | the turn was not marked, so it is not covered |
| "No" to half a sentence, or after a cut | new voice voids it; the session did not hear the whole turn |
| Late call lands on the next line | the next line's own speech has not stopped yet |
| Late mark loses the turn (found in round 1) | new function; the old path is not used |
| Call arrives before Deepgram's words | no turn to mark: not covered, so 3.1's report is used |

Remaining: a call so late that the next line has also finished can mark that line. The delay is logged.

**No double answers:** a mark never opens a turn and never re-opens an answered one. A repeat is stopped by today's duplicate check at dispatch.

## 4. The setting

- **`NATIVELY_PIPELINE` = `1` or `2`; unset = the saved setting; none saved = 1.** Any other value refuses to start, like the other switches (main.ts, start-up checks). Saved as `pipelineVersion` in settings.json.
- Version 2 with the router off, or with 3.8 as the router, refuses to start and says why. If a *saved* 2 meets such an override, it also refuses.
- **Settings row "Version 1 / Version 2"**, usable mid-meeting. Spotting changes at once because 3.1 is hot; the 4 Live session reopens with the other instruction (setup typically 0.5 s). Hands-free mode only; "suggest" and "off" always use Version 1's path.
- **Version 1 must be exactly today:** the new instruction, tools, detector-based refresh and gate exist only when the version is 2.

**Log and recording.** Ids, times and types only; no question text from 4 Live.
```
[Main] pipeline version: 2 (env|setting|default)
[Spot] state=healthy|backup reason=<...> at=<ms> lastedMs=<n>
[Spot] call=question|no turn=<id|-> afterStopMs=<n|-> used=yes|no why=<...>
[Spot] report31 used|ignored turn=<id|-> uncovered=<id:reason|->
```
The recording's setup file gets `pipelineVersion` and the switch name (`setupInfo.ts` list). The log lines are archived with the run's log, as now.

## 5. Build tasks

Each: test first, seen failing, then code, affected tests, commit. Full suite once at the end, **not while the user is gaming**.

| # | Task | Files | Proof |
|---|---|---|---|
| 1 | Version switch and refusals | new `services/pipelineVersion.ts`; `main.ts` start-up; `SettingsManager.ts`; `archive/setupInfo.ts` | table test: unset, 1, 2, bad value, 2 + 3.8, 2 + router off |
| 2 | Version 2 session: new instruction constant with checksum and tools (`question`, `category`, `not_a_question`, copied from lab arm b); `spot` event; "no" gives no answer event but counts toward the refresh; optional `isQuiet`; `reopen('silent')` | `routerInstruction.ts`, `LiveRouterSession.ts` | Version 1 setup message and events byte-identical; "no" after a good answer does not hide it; malformed call = question, type `verbal_technical`; two calls in one message |
| **Lab run (section 6) here, before the rest.** It fails cheaply | | | |
| 3 | `markSpotted(at)` in the turn machine; no other method changes | `interviewerTurn.ts` | before and after the rule's "no"; finished text sent at 1.2 s; 3-word question; short rapid question whose turn opens at Deepgram's final; call during the next line; no stop seen; answered turn untouched |
| 4 | Health and `covered` as a pure module, no clock of its own | new `services/spotter.ts` | one test per row of sections 2 and 3 |
| 5 | Groq gate: when Version 2 is healthy the detector client returns "unavailable" at once, so the existing text rule runs | `IntelligenceManager.ts` (wrap the client) | healthy = 0 network calls; not healthy = same call as today; Version 1 = client not wrapped |
| 6 | Wiring: feed voice, words, turn ids, session events; gate in 3.1's `question` handler; 4 Live's type | `main.ts` | source-level wiring tests, as in `main.lateReportWiring.test.ts` |
| 7 | Drills `router-mute` (zeros in) and `router-refuse` (each connect fails with a quota reason) | `faultDrill.ts`, `main.ts` | parse tests; refused outside the harness |
| 8 | Settings row | `ipcHandlers.ts`, `preload.ts`, `electron.d.ts`, `SettingsPopup.tsx` | set, read back, mid-meeting switch reopens the session once |
| 9 | Replay proof (below) | new test beside `interviewerTurn.logReplay.ts` | below |

**Replay proof.** Feed the recorded words, voice marks and *raw* detections of the 5 stress flights (458 answers) through the turn code and the new gate:
- **Version 1** against 48dc636c: every decision identical.
- **Version 2 with 4 Live dead** (`starting`, `down`, `quota`): identical to Version 1.
- **Version 2 with 4 Live deaf but connected:** the first question can differ, since silence must be seen once. Identical after that. Each difference is listed.
- **Calibrate:** break the gate on purpose and see the replay fail.

The log parser does not know the `late-report` drops yet (logReplay.ts:52); add them, or 6 raw reports of flight 3 are missing. Limits: the comparison is old code against new code, not against the recorded screen, because the logs lack our detector's exact marks. The logs have Groq off; g1's log is added when it exists.

## 6. Tests and pass marks

**A. Lab run, about 50 min, through the app's own session class.** Fresh lines only: 30 questions the text rule rejects; 50 lines that are not questions; 10 lead-ins with a 1.5-3 s pause; 4 standalone openers ("tell me about yourself" type). One third in noise, 2 cuts mid-question.

| Mark | Pass | Proves (95%) |
|---|---|---|
| Rejected questions called "question" | at least 29 of 30 | misses under about 15% |
| Other lines called "question" | at most 4 of 50 | under about 17% |
| Lead-ins: second half called | 10 of 10 | misses under about 26% |
| Openers: handed off, never answered by 4 Live | 4 of 4 | - |
| Every line gets some call within 2.0 s | at least 95% | the `silent` rule is usable |
| Speaks aloud / quota closes | at most 1 / 0 | - |

A miss = one instruction fix and *other* fresh lines. A second miss = stop Version 2 and report.

**B. Smoke, 10 min:** both versions start and log their version; one switch each way mid-meeting; 0 lost, 0 doubled.

**C. Drills, Version 2, 10 questions each:** cut, deaf, refused with quota reason; each fires *in the middle of a question*. Then Gemini fully down with the existing drill. Pass: 0 lost, 0 answered twice, the right reason logged, and `healthy` again after the cut. These prove the wiring; the replay proves the decisions. Killing Deepgram is item 5 of the agenda, not Version 2.

**D. Flights, same audio, Groq on:** Version 1 = g1 plus one more; Version 2 = two. At most 3 per quota day. Two blind Opus passes, all four flights mixed, version hidden.

| Measure | Seen in flights 1-3 | Version 2 passes if | Stop |
|---|---|---|---|
| Good answers of about 76, mean of 2 | 57-61 | at most 4 below Version 1 | more than 6 below |
| Wrong, mean of 2 | 0-3 | at most 3 above | more than 4 above |
| Real questions not answered, each flight | 2 (flight 3) | at most 1 more than Version 1's worse flight; every id read | 3 more |
| Small talk and extra answers, sum of 2 | 0-4 per flight | not above Version 1 | more than 3 above |
| Two-part questions split, of 18 | 8-9 | at most 11 | above 11 |
| First word, typical: all / noise | 0.7 / 3.7-4.5 s | at most 0.9 / 5.0 s | above 1.2 / 7.3 s |
| Quota closes | 0 | 0 | any that loses a question |

- Between pass and stop: one more flight of each, else report "not shown".
- **What this can show:** a clear loss. **What it cannot:** a difference under about 4 good answers. "Level" means "no loss we could see".
- **Per flight, count:** share of time healthy, every switch and its reason, 3.1 reports ignored, and, read by hand, each ignored report that was a real unanswered question. **That last number must be 0.**
- Sessions opened: about 26 an hour in flights 1-3. More calls (the "no" ones) may add a few refreshes. Google publishes no daily limit.

## 7. What gets simpler, honestly

In normal use Groq is silent and 3.1's reports no longer start answers. The app does **not** get fewer sessions or less code while every backup is kept. The gain is fewer invented answers, about 4 odd questions an hour found sooner or at all, and no Groq limits.

**Not covered:** real voices beyond the user's practice recordings, several interviewers, other languages, Deepgram failing, "suggest" mode.

**Riskiest assumption:** 4 Live reacts to *every* line, also in noise and over a full hour. Health, "covered" and the hand-over to 3.1 all rest on it. It is why the lab run comes before most of the build.
