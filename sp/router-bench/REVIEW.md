# REVIEW of router-bench PREREG r1 (2026-12-22, fresh Opus)

## Verdict: FREEZABLE AFTER FIXES

Do not write clips or build the full harness yet. Existing data already predict that both new models fail today's app on the 10 s cut (finding 1), so the user's answer to D1 and a small pace check come first.
The arms, the item design and most provenance hold up. The deciding rule, the timing metrics and the run order need changes.
No model calls or builds were made for this review. "Computed" means a small script over existing logs and run files, or a simulation.

## What I verified

| Claim | Result |
|---|---|
| Live answer cut at Q + 10 s | True. `CAP_MS`, `routerArbiter.ts`; but the trigger is the end of the turn, not the last text (finding 1) |
| Pace of the last text piece | True. p50 / p90 after clip end: Live 1 20.84 / 29.25 s, 4 Live 17.99 / 28.31 s, 3.8 2.94 / 4.40 s (n 128 / 128 / 127) |
| Words sent by Q + 10 s | True: Live 1 26, 4 Live 29 (p50) |
| 752 of 831 answers over 25 words, p50 32 | Confirmed in substance. The logs are cumulative; de-duplicated by turn and q_at I get 796 of 875 (91%), p50 32. The filter behind 831 is not stated |
| Flight baseline (HS false-easy 2.36, SD 1.33, range 0-5) | Confirmed in substance: 2.27, SD 1.36, range 0-5, on the 34 runs with 49 dispatches (my alignment by position); easy caught 79% against 82.3% |
| Item counts | True: H 27 + 45 + 9 = 81; HS 24 + 35 + 9 = 68; T 14; clips 47 / 45 / 79 / 25 / 100; H01 duplicates RH17; total 183 |
| Hand-off by spoken "hard"; no tool | True (`routeReader.ts`, `LiveRouterSession.ts` 177-185) |
| Model lock, fresh session on reconnect, router on by default | True (`LiveRouterSession.ts` 89, 209-216; `main.ts` 989) |
| No history seeding or mid-session instruction update | True for the router; grep of `electron/` finds only the ear's resumption |
| MINIMAL and about 800 ms are the documented defaults | True (`google_official.md`, Recommended settings) |
| Dispatch median 1,211 ms | Value true; the label is wrong (finding 16) |

## Correctness findings

**1. T2 measures the wrong event, and it is too lenient.**
- Evidence: `onCap` cuts unless the turn has ENDED (`if (... d.ended) return`), and `ended` comes from `generationComplete`. Computed from the recorded runs, `generationComplete` p50 is 23.06 s for Live 1 (last text 20.84) and 20.42 s for 4 Live (17.99): over 2 s after the last text. For 3.8 the gap is 0.3 s. An answer whose text finished at Q + 9 s would pass T2 and still be cut in the app.
- Consequence, computed: at 2.83 words/s, with a first word at about Q + 1.1 s and about 2.2 s of end lag, only answers of about 19 words or fewer escape the cut. Of 875 past router answers, 7 (0.8%) were that short; 21 (2.4%) were 22 words or fewer. T2 needs 90%.
- Change: define T2 as "`generationComplete` (or `turnComplete`) arrives by Q + 10,000 ms", read from the arbiter's own cap. Put the 0.8% estimate in C2, D1 and stage 0. Limit of the estimate: the recorded pace comes from the answerer prompt, not the router prompt.

**2. The compiled arbiter named in the plan does not contain the 20-word guard.**
- Evidence: `MAIN/dist-electron/electron/services/routerArbiter.js` is dated Dec 15 and has 0 hits for `long-question` and `ROUTER_LONG_QUESTION_WORDS`. The source `routerArbiter.ts` is dated Dec 17 and has both. Section 3 says the compiled arbiter decides each item, and C7 and HS rest on the guard.
- Change: compile the arbiter, reader and router session from a named commit into `router-bench/lib/`, record their sha256 in the frozen file, and refuse to start on a mismatch. Never read `dist-electron` live: another session can rebuild it mid-bench.

**3. The speed benefit is counted where the user cannot see it.**
- Evidence: the arbiter shows Live no earlier than the dispatch (`V = max(firstWordAt, dispatchedAt)`), and the bench dispatches at Q + 1,211 ms. Computed over 880 log lines of shown Live answers, 3.8's on-screen first word is p10 1,214, p50 1,340, p90 3,703 ms. The most any faster model can gain at p50 is therefore about 130 ms, below the 150 ms benefit bar. The raw 219 ms gap would pass as a benefit and license REPLACE for a gain that is mostly invisible.
- Change: compute T1 and the speed benefit on V - Q from the arbiter. Keep the raw first word as a reported number. State that a p50 speed benefit of 150 ms is out of reach with this dispatch delay, so REPLACE must come from quality, easy caught or false-easy; or set a different, justified bar (for example, fewer "late" hand-offs).

**4. The whole rule is much harsher than the text and D3 tell the user.**
- Evidence: "an equal model passes about 2 times in 3" is right for S1 alone (I get 0.69), but REPLACE needs all 12 bars. My simulation of seven of them (S1, S2, S3, Q1, R1, R2, R3), independent draws, weak-easy 10%, harmful 25%:

| True false-easy vs 3.8 | S1 passes | all seven pass | any FAIL (KEEP) | neither |
|---|---|---|---|---|
| equal | 0.69 | 0.30 | 0.14 | 0.56 |
| 1.3 x | 0.38 | 0.15 | 0.30 | 0.55 |
| 1.5 x | 0.22 | 0.09 | 0.46 | 0.45 |
| 2 x | 0.03 | 0.01 | 0.84 | 0.15 |

  An equally good candidate reads REPLACE at most about 3 times in 10, before Q2, T1, T2, R4 and R5 and before a benefit is required. INCONCLUSIVE is the most likely result. S1 alone passes a 1.5 x worse model about 1 time in 5. With false-easy concentrated on a few items, S1 is less noisy (SD 3.5, equal model passes 0.77); with session-level drift it is noisier (SD 6.9, 0.65, and 10% false FAIL).
- Change: keep S1, S2, S3, T2 and R4 as deciding bars. Give the others only a FAIL line, so a miss short of FAIL is reported and does not block REPLACE. Recompute the joint table for the new rule and print it in section 4, section 8 and D3.

**5. An unreliable candidate can never read KEEP.**
- Evidence: row 1 (void) comes before row 3 (KEEP). A candidate that keeps dropping is paused after 3 abnormal closes (stop rule b), its block is lost, and "fewer than 2 complete repetitions" gives INCONCLUSIVE. The R5 FAIL (5 or more) is then mostly unreachable for exactly the model it should reject. The quota FAIL in section 5 has no row either.
- Change: put a new first row: KEEP if the candidate fails on R4, R5 or quota through its own closes while 3.8-A ran cleanly in the same rounds. Keep void for failures shared by all arms or caused by the harness.

**6. A noisy baseline can hide a decisive failure.**
- Evidence: row 2 (A1 and A2 differ by more than 6 on S1) comes before KEEP, and fires about 4-6% of the time by chance, up to 17% with session drift. T2 does not depend on the 3.8 baseline, yet a T2 failure would then read INCONCLUSIVE.
- Change: check the bars with fixed limits (T2, R4, R5) before row 2. Let row 2 void only the bars that are compared with B.

**7. Stage 0 cannot measure what it decides.**
- Evidence: it plays 12 interview60 "easy or medium" clips and reads the share of SHOWN answers. The plan itself says the rosters hold at most 11 unlabelled easy candidates outside live40, and medium questions should get "hard", so only a handful of answers may be shown. At n = 5 the 75% line is one or two items.
- Change: play live40's 20 EASY clips. Pace is not graded and the sessions are separate, so reuse costs nothing. Require at least 12 shown answers. 3.8 is not needed: 10 of 875 past answers were cut. Read `generationComplete` (finding 1).

**8. Q1 and S2 take their baseline from a source that conflicts with newer data.**
- Evidence: Q1 assumes about 10% weak easy answers (r1, 2 of 21). `FINAL-LIVE-COMPARISON.md` has 3.8 at 55-70% acceptable on easy, graded by the `claude-opus-5-5` grader this bench pins; hard answers were 15-20% acceptable. The prompts differ (answerer there, router here), so the truth is unknown. At 40% weak the Q1 SD is about 6.9, not 4.6, and FAIL at +10 is about 1.5 SD. At 70% harmful, S2's SD is about 4.3, not 2.5. In my simulation an equal model then hits some FAIL 29% of the time, up from 14%.
- Change: grade a sample of existing router answers (the captures in `interview60.answers.router-live.json`) with the pinned grader before the freeze, and set Q1 and S2 from that. Otherwise define both FAIL lines as 2 SD computed from the observed 3.8-A rate, with the formula frozen.

## Missing

**9. The order spends the expensive work before the cheap kill.** Section 7 puts 40 new clips, labelling, the full harness, its review and calibration before stage 0. Change the order to: (a) report finding 1's estimate and ask D1; (b) stage 0 with a minimal script, one 4L-A and one L1-A connection, 20 easy clips, about 9 min each, one Live 1 connection; (c) only if a candidate can still win, or the user says yes to no-cut, write the clips and build the rest. If D1 is "no" and stage 0 fails T2, stop with KEEP.

**10. Configuration B barely differs from A, so the "setting effect" is close to a repeat-noise reading.** Google's documented defaults already are MINIMAL, about 800 ms and en-US. Resumption and the watchdog act only on a drop, and 14-min sessions had none in past runs. `audioStreamEnd` fires at 1,200 ms, after the 800 ms VAD has already ended the turn. Change: say this in section 1; report B minus A beside the rep 1 to rep 2 difference; add one forced reconnect per B repetition, outside scored items, so resumption is exercised. Keep both arms: the user ruled on that.

**11. "Config is really sent" proves one field.** An invalid thinking level being refused says nothing about VAD, language or resumption. Change: for each B field, one 4 Live call with an invalid value (must be refused) or an extreme value (silence 2,000 ms must delay the end of turn), plus receipt of a resumption handle.

**12. The mid-pause set may not discriminate.** With an 800 ms VAD, any model may speak inside a 2.5 s gap, and Live 1 (about 1.1 s after speech) inside a 1.5 s gap. If every arm speaks in nearly every gap, R2 passes with a difference near 0 whatever the model does. An early "hard" also counts although it is harmless. Change: use gaps of 1.0 and 1.5 s, and count separately early answers (not "hard") that the arbiter would still show after the second half.

**13. The arbiter's other inputs are not specified.** Pairing depends on `turnOpened` and `turnClosed` times (`routerArbiter.ts`, `pair`), which decide which early or late text counts. Change: state when the bench sends them, and the `question` text used for the guard.

**14. The cost of a swap is understated.** C3 names only the model lock. A swap also touches `LIVE_LABEL` (`routerArbiter.ts` 29) and `LIVE_SOURCE_LABEL` (`src/lib/answerMessages.ts` 38). If a B arm wins, resumption, `audioStreamEnd` and the watchdog must be built into `LiveRouterSession`, which has none of them. The user also asked for the settings audit to cover the app. Change: add a table "app today / recommended / needed for this verdict".

**15. The session length does not follow the user's ruling, and its reason is weak.** The ruling asks for groups sized from the measured per-connection limit (about 3-4 sessions per arm). The plan uses 14 min because of the 65,000 tokens-per-minute limit. Computed: 4 Live, which has that published limit, reported 91,562 total tokens in one minute with no abnormal close (`lv4-min.json`). Change: take the length from the quota probe. If it holds, 2 sessions of about 42 min per repetition cut Live 1 from 24 connections to 8. Otherwise say plainly that this departs from the ruling, and ask.

## Nits

16. The 1,211 ms median covers about 2,100 dispatches since October. Since 11-15 there are about 1,180, with the same median (1,210). Fix the label, and state the filter behind 831.
17. "About 1,600 tokens/min" does not match the two points quoted beside it (5.4k at 0.9 min, 13.1k at 6.7 min), which give about 1,330.
18. The item window ends at `generationComplete`, but 3.8's `turnComplete` comes at a p50 of 19 s and p90 of 27 s, and the app closes a turn only on `turnComplete`. Extend to `turnComplete` so one item's turn cannot run into the next.
19. Tail silence is about 770 ms, not 800; Q must be read per clip, as the text implies.
20. 3.8-A always runs alone and the candidates always in pairs. Rotate which arm runs alone, or note the bias.

## The user decisions

- **D1** is the user's, and it should be asked first. Add: about 1 answer in 100 is expected to fit under the cut today; "yes" means an app change plus its own flight; the user would read words arriving at speaking pace while a complete pipeline answer (first word 4.1 s p50) stays hidden. Offer the third option: keep 3.8 and stop here.
- **D2** is the user's, but only needed if the bench continues after stage 0.
- **D3** is the user's, but it describes S1 alone. Give the joint odds from finding 4 for each option.
- **Add D4:** session length, if finding 15 is not adopted.

## Not checked

Google's live pages (only the saved notes), the 241k tokens-per-minute figure (I get 213k with fixed clock-minute bins), the database context sha, and the Live 1 quota probe result, which was still running.
