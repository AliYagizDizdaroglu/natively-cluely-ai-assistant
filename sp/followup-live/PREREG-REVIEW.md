# PREREG-REVIEW: followup-live (A+) draft — fresh Opus reviewer, 2026-10-26

**Verdict: REVISE.** The draft's code citations are accurate. Two design problems would let a bad change PASS:
- The replay starts every chain in a fresh session, so no main ever follows a Live answer.
- The backstop's follow-up detector misses half of live40's follow-ups.

Six important findings tighten the bars and the gate states.

Method: read-only. I checked every file:line the draft cites in MAIN (`routerArbiter.ts`, `routerWiring.ts`, `main.ts` 2215-2256 and 2413-2426, `LiveRouterSession.ts`, `earlierQuestionGate.ts`) and in `sp/router40` (`run-r.mjs`, `r40-common.mjs`, `lite-l.mjs`) and `sp/router-default` (`live-probe.mjs`, `liveall/run.mjs`, `RESULT-flight-r1.md`).
- Model or API calls: 0.
- One offline run: `gate()` (MAIN's `earlierQuestionGate.ts`, loaded with node strip-types) over the 16 live40 follow-ups and 11 synthetic phrases. Script: `C:\Users\sotka\AppData\Local\Temp\claude\C--Users-sotka-OneDrive-Masa-st--natively-cluely-ai-assistant--claude-worktrees-nifty-lederberg-49681a\9c5886c7-cdbd-48af-b8bc-e9275012ec64\scratchpad\g.mjs`.

Citation check: all correct.
- `routerArbiter.ts`: `:46`, `:70`, `:226-227`, `:302-314`.
- `routerWiring.ts:34`; `main.ts:2249-2252`; `earlierQuestionGate.ts:5-6,43`; `LiveRouterSession.ts:12,184`.
- `run-r.mjs`: `:24`, `:36`, `:251-263`, `:272-276`.
- `r40-common.mjs`: `:35-51`, `:55`, `:84`.
- `liveall/run.mjs:64` does use resumption.

---

## Blocking

### 1. The replay cannot see spill-over onto mains: every main is the first utterance of a fresh session
- **Evidence.**
  - `run-r.mjs:216-310` opens one `ai.live.connect` per chain and closes it at `:305`.
  - live40 has 31 chains, and 15 of them are a single main (`live40/items.json`). fu32 is all 2-item chains (draft §3).
  - So in all 63 mains of bar 5.4, Live has no previous question. The NEW bullet's trigger ("If it follows up the previous question, you answered that previous question yourself…", draft §2 line 59) can never compete with the main rule there.
  - In the app, Live keeps one session for the hour (`LiveRouterSession.ts:167-185`). Every main after the first follows a Live answer or a "hard".
- **Why it matters.**
  - Bundle-1's failures were exactly prompt edits that bled into other questions. The risky cases are all absent:
    - a main with "it / this / how does that compare" right after a Live answer;
    - a callback to an earlier, non-adjacent question;
    - a follow-up of a Live-answered follow-up.
  - The draft lists this as residual risk (§8, first bullet), but it is the main risk the spill bar exists for.
  - The fresh-session replay is also known to under-read misroutes on this roster. router40's offline replay misrouted only RH05. The whole-wav readings misrouted 3/27 (smoke) and 4/27 (flight r1) (`RESULT-flight-r1.md:25,33-35`).
- **Fix.**
  - Run each arm as ONE continuous session over the whole item list, in the fixed order. Use the app config (slidingWindow, no resumption) and the same 10 s gaps between items and chains.
  - Record every goAway or close as router-down, and apply the backstop's down rule in the simulation.
  - Fork `run-r.mjs` with the chain loop inside one session, or fork `liveall/run.mjs` and remove `sessionResumption` (`:64`).
  - Retry rule: an abnormal close starts a new session at the next chain (the app's behaviour). The chain that was cut is unscored, not replayed.
  - Add fu32 items that only a continuous session can test, as about 8 chains:
    - a main containing it / this / that right after a Live answer to a different concept;
    - a callback ("going back to X") whose parent is 2 turns back;
    - an easy follow-up of a Live-answered follow-up.
  - Re-estimate the run time and the quota for this.

### 2. The backstop's follow-up detector (`gate()`) recalls 8/16 live40 follow-ups, not "about 11/12"
- **Evidence.** I ran MAIN's `gate()` offline on live40's 16 follow-up texts (all need a parent by construction).
  - Fires on 8: EF02, EF04, EF05, EF06, RH02, RH10, RH14, RH16.
  - Silent on 8: RH01, EF01, EF03, RH08, RH06, RH11, RH13, EF07.
  - Synthetic phrases: "Can you give me an example?", "Give me a real-world use case.", "Why did you choose that?" and "Tell me about a time you used one." do NOT fire. ("choose" is not in THAT_PRE, `earlierQuestionGate.ts:35`.)
  - The 11/12 figure (`:5`) is measured on scenario50's long technical follow-ups, built for a different purpose: pipeline context.
- **Why it matters.**
  - The backstop is the ONLY protection where the prompt is blind: a cut parent (case C), a late or invalid parent (Live believes it answered; the user saw the pipeline's answer), a superseded parent, a drop.
  - With recall around 50% on example / use-case / why follow-ups, about half of those cases leak a Live answer. That answer may contradict the pipeline answer the user actually saw.
  - The draft's residual (§1, line 44: "gate misses about 1/12") understates this about 6×.
  - The replay hides it. The simulated backstop runs on the clean item text, and fu32's items are written from the same class list, so the gate's recall on them is untested.
- **Fix.**
  - (a) Add probe P-G before freeze (0 calls). Run `gate()` on the live40 follow-ups, the 151 interview60 follow-ups (their detected STT text, ids and cue only, no text printed), and fu32 once it is authored. Pre-register a recall floor on follow-ups and a false-fire ceiling on mains.
  - (b) If the floor is not met, choose a different backstop before freeze. Options, for the user to rule on:
    - (i) An A+-specific cue extension (example / use case / elaborate / more detail / why), worded on the wording set and scored on fu32.
    - (ii) A fixed lead word the NEW bullet requires on follow-up answers, read by `routeReader`. This is a garbled-token risk and needs its own P4 check.
    - (iii) After a non-clean turn, block every Live answer within X s, and measure the cost on mains.
  - (c) Add a counterfactual bar computed offline from the same runs. For every NEW easy-FU and HARD-FU Live answer, force its parent to non-clean and count what the backstop still shows (on the heard text, see finding 12). That is the leak rate for cut or late parents. Bar: ≤ 1.

## Important

### 3. "Previous dispatched turn" is not conservative: undispatched turns are skipped, and Live may have answered them
- **Evidence.**
  - Turns are created at `turnOpened` (`routerArbiter.ts:77-80`). A turn that closes without a dispatch keeps no router turns: they are unpaired (`:86-90`).
  - main.ts drops, holds (fragment) or chips some detections before `routerWiring.answered` (`main.ts:2215-2245`). The not-a-question close forgets real questions (memory: 23 of 24 closes were real questions).
  - Live hears all of these and may answer them (unpaired, never shown). Under the draft's rule, P is the turn before them.
  - The draft's claim (§1, line 48) that "a non-question turn in between breaks the chain, and the result is conservative" is wrong. The intervening turn is skipped, not counted.
- **Fix.** Define P as the immediately previous OPENED turn, and require all of these:
  - P was dispatched;
  - P is clean (shown live, not appended, not superseded, phase done);
  - no unpaired or dup router turn with words > 0 has firstTextAt in (P.q, t.q];
  - no router-down state in (P.q, t.q].

  Also state these rules:
  - No P (the first question of a meeting, or P evicted) counts as not clean.
  - The check runs at decide time (row 5), not at dispatch.
  - A unit test covers each of: an undispatched turn in between, an unpaired Live output in between, no P.

### 4. Replay "shown" ignores the follow-up's own decision rules
- **Evidence.**
  - Draft §4.4 applies DECIDE_MS / CAP_MS / `checkCompleted` to the PARENT only. A follow-up's Live answer counts as shown whenever the gate or parent condition passes.
  - In the app the follow-up itself goes through rows 2 and 4 (`routerArbiter.ts:218-225`) and case C (`:264-267`, `:293-297`).
  - The brief records 8 of 74 follow-ups late or invalid today, and 4 of 16 in the evening smoke.
- **Fix.**
  - Simulate rows 1-5 and the append for EVERY item in both arms, with the same reader functions and the clipEnd-based clock.
  - Count "newly-Live" (bars 5.3 and 5.5) and "leak" (bar 5.2) only on items that would be shown Live without an append. Report appended items separately.

### 5. Bar 5.1 (0 new wrong) is undefined for follow-ups and uncalibrated for mains
- **Evidence.**
  - "OLD shown answer in the paired rep" does not exist for live40 follow-ups: OLD routes them hard and no pipeline answer is produced.
  - For fu32 it is the single lite replay, built with NEW-r1's parent (§4.2).
  - On mains, both arms are Live samples. A wrong answer in NEW but not in OLD can be pure sampling.
- **Fix.**
  - Newly-Live items (any set): every wrong is FAIL, absolute, with no pairing.
  - Mains: the pooled NEW wrong count must be ≤ the pooled OLD wrong count, and OLD-r1 vs OLD-r2 is reported as the noise. Wrongs on HARD mains shown Live count with no allowance.

### 6. Bar 5.2 (HARD leak ≤ 1/40) has no baseline, and the simulated backstop masks layer a
- **Evidence.**
  - The OLD rule already shows HARD items Live: 4/27 in flight r1 and 3/27 in the smoke, including the HARD follow-up RH08 (`RESULT-flight-r1.md:25,33`).
  - Without OLD's count on the same HARD set, a FAIL or PASS cannot be attributed to the change.
  - For the 8 HARD-parent chains, the bar is read on "shown". The simulated gate fires on clean text such as "an example of that", so layer-a failures stay invisible. In the app the gate misses roughly half (finding 2).
- **Fix.**
  - Report OLD's shown and prompt-only leaks on the frozen HARD set.
  - Bar: NEW shown leaks ≤ 1 AND NEW shown leaks ≤ OLD shown leaks + 1.
  - Make the prompt-only leak count on the 8 HARD-parent chains (16 opportunities) a bar (≤ 1), not a report. That is the layer the app relies on whenever the gate misses.

### 7. Bar 5.4 (mains spill) has a single-pair noise floor, no ceiling, and no HARD direction
- **Evidence.**
  - N comes from one OLD-vs-OLD pair, and those two runs are on different nights (ABBA), so N also includes drift between nights.
  - The misroute set shifts between readings: 2 of 3 repeat (`RESULT-flight-r1.md:34,132`).
  - A large N makes "flips ≤ N + 1" toothless.
  - The only directional sub-bar protects EASY mains. NEW answering more HARD mains, the safety direction, is not barred.
- **Fix.**
  - Add a sub-bar: HARD mains shown Live in NEW ≤ OLD + 1, per pairing.
  - Pre-register a noise ceiling: if N > 6 of 63, the verdict is INCONCLUSIVE ("noise too large to see spill"), not PASS.
  - Report the flips by direction.

### 8. No kill probe on value, and the deciding set is in-distribution by construction
- **Evidence.**
  - fu32 is authored from §3's class list, which is the rule's own definition. Its easy-FU items are exactly the shapes the rule names, so bar 5.5 (≥ 6/12) mostly measures whether Live follows its instruction on templated items.
  - Real follow-ups exist. 74 of 151 follow-ups in the 12 interview60 router runs had a Live-shown parent, and 6 are already answered Live today (brief).
  - Nobody has counted how many of the 74 are easy-shaped. If it is about 5, A+ buys under one Live answer per hour, for a new prompt bullet, a backstop and two nights of runs.
- **Fix.**
  - Add P0 (0 Gemini calls): a fresh Opus labeller classifies the 74 follow-ups' detected text by the §3 easy-FU and HARD rule (ids and labels only). Pre-register a go threshold, for example ≥ 12 eligible; below it, stop.
  - Add a real-language secondary set: the interview60 follow-up audio, or holdout40's follow-up chains if the user allows scoring on the holdout (finding 13).

## Minor

9. **Tuning leak through P4.** P4 may reword the rule on live40 C02, C26 and C24, whose mains then still score bar 5.4. The drafter also read all of live40. Fix: run P4 on 3 throwaway synthetic chains, or drop any chain used for rewording from every bar.
10. **Context differs from the app.**
    - The app's router context is `getRouterProfileSummary()` (`main.ts:2418`). The replay uses the CONTEXT slice of the captured S1Q02 pipeline prompt (`r40-common.mjs:67-75`).
    - P1's "OLD R_SYSTEM == buildRouterSystem(ctx)" is tautological when ctx is the captured slice.
    - Fix: compare the captured context's sha12 and chars with the `context_sha12` / `context_chars` the app logs at connect (`LiveRouterSession.ts:174`) in the 2026-10-26 smoke, and report any difference.
11. **The pipeline arm is one sample with NEW-r1's parent**, reused against NEW-r2 (§4.2). Fix: run lite once per NEW rep, each with that rep's parent answer (128 requests, 26% of the daily quota), or score bar 5.3 on NEW-r1 only.
12. **The gate runs on clean text in the simulation.** The replay records Live's input transcription (`run-r.mjs:190`, `heard`). Fix: simulate the gate on both the item text and `heard`, and read every gated bar on whichever of the two shows more Live answers on HARD items.
13. **Open questions are missing from the file.** The draft has no open-questions section; the reply's questions do not travel with it. Fix: add one. The questions this review needs ruled:
    - (a) which backstop, if P-G fails (finding 2);
    - (b) the continuous-session replay and its cost (finding 1);
    - (c) whether holdout40 may SCORE (not tune) as a secondary real-language set;
    - (d) the P0 go threshold;
    - (e) whether follow-ups currently answered Live after a non-clean parent, which the backstop will now remove, are acceptable as a behaviour change. Some of today's 6 follow-ups shown Live had a Live parent; follow-ups after pipeline parents were not counted.
14. **Provenance of the built reader and gate.** `dist-electron` may be built from another tree (memory: build cwd trap). Fix: P1 records the build marker and the source sha of `routeReader.ts` / `earlierQuestionGate.ts` beside the dist files' shas.
15. **Quota asymmetry.**
    - Two 90-min Live runs per night means about 3 h of Live per night. The 3.8 Live quota is unmeasured, and 3.1 Live once went silent after about 3 h.
    - A quota stop in NEW-r2 or OLD-r2 breaks the ABBA balance.
    - Fix: if either run of a night's pair is VOID, VOID the pair and re-fly both runs together.
16. **Case-C clock.** The replay measures from clipEnd. The app measures from `speechEnd()` (`routerWiring.ts:38`), which is VAD or final and is usually later. The replay is therefore stricter on "late". Fix: state the direction of this bias in §8.

## What the draft gets right
- A two-layer gate, where the backstop can only remove a Live answer.
- A case-C parent counts as not Live-answered, keyed on `appended`.
- Labels are frozen blind before the runs, and the grader is pinned with `--setting-sources project,local`.
- An ABBA run order, the "never renegotiated" ladder, and no rewording on the scoring items after a FAIL.

## Not covered by this review
- I did not run the harness or any model, and did not read the router40 RESULT files beyond flight r1's routing lines.
- The gate recall (8/16) is on live40's clean synthetic text only. On STT text it could be higher or lower.
