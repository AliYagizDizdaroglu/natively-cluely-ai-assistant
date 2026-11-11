# A8 re-check (fresh Opus, read-only, 2026-10-26)

**Verdict: READY WITH FIXES.** The replay design is sound in shape (three arms from one builder, per-cell R1, F-B and
F-N both gated, INCONCLUSIVE parks). Every hash and count A8 names reproduces. Three fixes are blocking: F1 (ladder
order), F2 (INCOMPLETE/VOID remedies) and F3 (the re-fly's tree). They are pre-data text edits. Nothing here needs a
new replay design.

Inputs: AMENDMENT-A8.md, PREREGISTER-flight-eq.md §1-§5, AMENDMENT-A2.md A2.1, RESULT-flight-eq.md,
S2Q05F-DIAGNOSIS-2026-10-26.md, followup-turn\R\RESULT-front-back.txt and MANIFEST.txt, MAIN earlierQuestion.ts and
earlierQuestionArm.mjs, MAIN git log 56bda9eb..HEAD. The captured prompts were read by two scratchpad scripts that print
only hashes, counts and line shapes. No prompt or answer text was printed. No model calls.

## Verified as stated

- FRAMING: 133 chars, printable ASCII, sha256 `0b54e097…b1e1a8`. LABEL is 125 chars.
- Every sha in A8's "Hashes as read" matches on disk: registration, A7, RESULT, diagnosis, eq prompts.json, s50m, s50l
  and earlierQuestion.ts. `formatBlock` is at earlierQuestion.ts:50-52, and 355ad0a0 is an ancestor of HEAD.
- The eq prompts.json has 40 entries keyed by id. Exactly 4 carry the LABEL (S1Q04F, S1Q06F, S2Q05F, S2Q08F). Each has
  the LABEL once, line 2 is `- …`, line 3 is blank and the marker follows. So "insert after the parent line" equals
  `formatBlock + '\n' + FRAMING` joined by `\n\n`, as A8.1 says.
- s50m and s50l each have 7 entries: 4 roster + D1-D3. Each has the LABEL once in userB and 0 in userA. D-chains are
  S1Q06, S2Q05 and S2Q08, so D2's follow-up is S2Q05F and the T assignment is correct.
- Arithmetic is correct: 270 + 108 calls, 90 / 65 / 45 / 25 / 27 / 9 pairs, R4 lines +9 / +3, block range 334-711. The
  B-N baseline on S is +24 of 45: s50m +8, s50l +9, eq +7. The R1/R2 base rates match RESULT-front-back.txt and RESULT.
- The R1 price (≈14 / 24 / 41 % at 0.1 / 0.2 / 0.5 %) and the R2 price (2.6-25.9 %) are plausible: a Poisson
  re-derivation over the 4 R1 cells gives about 12 / 21 / 41 %. The R3 price (12.6 % non-PASS) is plausible for 65
  pairs with per-entry rates.
- Quota: the 10-27 07:00-08:15 smoke falls in the 10-26 quota day (10:00 → 10:00). A8 starts no earlier than 10-27
  10:15, so there is no collision. 310 of 500 (3.5-lite) and 130 of 500 (3.1-lite) are feasible on one quota day.
  270 + 375 > 500 correctly keeps the re-fly off the replay's day.
- holdout40 is untouched: A8 reads, uses and calibrates nothing from it.
- The tools A8 names exist. launch-grader-eq is 9b64492fe6fa. Parity fixtures: 3 × 42 = 126, with 21 blocked.
  EQ_DIST_BREAK exists at parity-dist.mjs:13. `splitEarlierQuestion` refuses anything but a two-line block today
  (earlierQuestionArm.mjs:18-29), which the A8.1 change list correctly expects to rework.

## Findings

**F1 — BLOCKING. The ladder puts VOID before FAIL, so a real wrong can be washed out by a re-run.**
- Evidence: A8.md:145-149, where VOID comes first and includes "a grader LOADED after its one re-grade" and "a leg
  straddling a reset". The registration says the opposite: PREREGISTER:293-296 ranks feature-attributable FAIL first,
  read in ANY hour, VOID included: "a wrong answer under the block stops the flag … Sampling until it passes is not
  allowed".
- Effect: under A8, R1 breached plus an unrelated VOID condition gives VOID, then a fresh sitting. That is a second
  draw on exactly the outcome the registration forbids resampling.
- Fix: R1 or R2 breached on graded cells whose records are as registered (model, thinking, builder, filter sha) =
  FAIL, ahead of VOID. Keep VOID first only for conditions that make the arms themselves invalid: builder, model or
  thinking, filter sha, F/B/N from different builder runs. A grader-memory or grader-model problem is a re-grade (see
  F2), never a VOID re-run.

**F2 — BLOCKING. The INCOMPLETE and VOID remedies can turn into a second sample after verdicts are seen.**
- Evidence: A8.md:140-143. "else the whole sitting is re-run on the next quota day" is unbounded.
- Evidence: A8.md:150 lists "a verdicts file missing" and "a grader not claude-opus-5-5" as INCOMPLETE but names no
  remedy. A8.md:98-99 has "the replay is INCOMPLETE, never graded by a substitute" and then stops.
- Evidence: A8.md:184 says "Replay VOID → one re-run".
- Fix:
  - (a) Grading-stage INCOMPLETE: re-grade the same answers with fresh graders, as many sessions as the usage window
    needs. Never re-call the models.
  - (b) A whole-sitting re-run is allowed only before any verdict file of that sitting is opened. At most one re-run
    of any kind (VOID or INCOMPLETE) per A8.
  - (c) A second VOID or INCOMPLETE = PARKED, with the same consequences as FAIL.

**F3 — BLOCKING (for the re-fly; must be fixed in A8 now, before replay data). The re-fly's tree is not stated, and
MAIN has moved a long way.**
- Evidence: the registration's tree is the registered HEAD and nothing else (PREREGISTER:33-36, 65: "the shipped
  default plus the ONE variable").
- Evidence: MAIN is now 66 commits past the flown HEAD 56bda9eb, touching 177 files. Commits that change the answer
  path:
  - eb720081: Live router ON by default
  - 9d5571eb: model defaults changed
  - 56d113b7 and 0e712b79: hedge redirect and thinking-level changes
  - 69a6a25d, 341d440f, 999b5152 and cabda156: turn / not-a-question fixes, which can change G
  - bb8a5740, 197f9f5f, 8d665ef9 and ea9cfa60: dedup changes
  - a73c1356 and 1e9535dd: the cue sentinel
- Gap: A8.4 (A8.md:167-176) says "Same registration, same bars, unchanged" and defers only day, T and window to a
  re-flight note.
- Effect: a re-fly on today's MAIN changes far more than the framing. The guard and launcher env (for example
  `NATIVELY_LIVE_ROUTER`) are not pinned for it. A post-replay choice of tree would be a post-data choice.
- Fix: A8 states the re-fly tree now. Either (a) the flown tree 56bda9eb + the FRAMING commit only, on a branch, or
  (b) a named MAIN HEAD with every answer-path delta listed. For (b), the guard and launcher must pin each new default
  (router flag, model defaults), and the user rules it in writing, because (b) is a changed configuration under the
  same bars.

**F4 — IMPORTANT. The re-fly's 3a includes the tuned item, so the re-fly can PASS on the tuning item alone.**
- Evidence: the re-fly's G = {S1Q04F, S1Q06F, S2Q05F, S2Q08F} (PREREGISTER:131-132). The last hour read +7 on the
  three untuned items and −4 on S2Q05F (RESULT:76-81).
- Effect: if the framing only moves S2Q05F from −4 to 0, 3a reads about +7 ≥ +4 = PASS, with no evidence from the
  untuned items.
- Gap: A8 separates tuning from scoring in the replay (A8.md:103-110) but not in the re-fly.
- Fix (report-only, not a bar change): the re-fly's result note must print 3a on G minus S2Q05F beside the gated 3a,
  and must say that a PASS carried by S2Q05F is tuned evidence. The holdout40 registration must state that the framing
  was tuned on scenario50 S2Q05F.

**F5 — IMPORTANT. The scored set is less independent than "13 entries from 3 sources" says.**
- Evidence: hashes from my scripts.
  - D1 and D3 have byte-identical userA and userB in s50m and s50l. They are also identical to s50k's D1 and D3, the
    set A8 rejects at A8.md:68-69 for repeating texts. So "D1, D3 × 2" are 2 prompts with 10 reps each.
  - eq S2Q08F's block (`6e6f2f50ae27`) and its INTERVIEWER JUST SAID tail (`6e558e88b00d`) equal s50l S2Q08F's. Only
    the system prompt and the earlier context differ.
  - s50m and s50l share the block and the tail on S1Q04F and on S1Q06F.
  - D1 and D3 reuse S1Q06F's and S2Q08F's follow-up text.
  - S1Q04F has 2 distinct blocks (eq; s50m = s50l), S1Q06F has 2 (eq; s50m = s50l) and S2Q08F has 2 (s50m;
    eq = s50l).
- Effect: S′ is 11 distinct prompts across 3 follow-up questions. R3 and R4 effectively rest on 3 items, and a
  pair-level independence model understates item-level variance.
- Fix: say so in A8.2 and A8.6. If falsefail-a8 simulates per entry, treat D1 and D3 as one entry each with 10 reps,
  and add one line on the item-level (3-item) spread.

**F6 — IMPORTANT. A harmless framing has a high chance of being PARKED, and A8 states each bar's price but not the
total.**
- Evidence: R1 ≈14-24 %, R2 ≈3-12 %, R3 non-PASS 12.6 %, and INCONCLUSIVE = park (A8.md:151).
- Effect: for a framing with no effect on F vs B, P(park) ≈ 1-(0.76…0.86)(0.88…0.97)(0.874) ≈ 27-42 %.
- Fix: print the combined figure in A8.3 and A8.6 (the falsefail-a8 output), so the user's choice is informed. No bar
  change.

**F7 — IMPORTANT. Record the user's ruling verbatim.**
- Evidence: for INCONCLUSIVE, §5 grants "ONE re-fly under this registration" (PREREGISTER:304-305). Its FAIL branch
  says any change to label or placement is "a new spec and a new registration" (PREREGISTER:316-317). A8 re-flies a
  changed block on the strength of a paraphrased ruling (A8.md:8-10). Precedent records rulings verbatim
  (USER-RULING-4c.txt; PREREGISTER:499).
- Fix: save `USER-RULING-A8.txt` with the user's words and time, quote its sha in A8, and say explicitly that it is
  what licenses a changed treatment under the original re-fly.

**F8 — IMPORTANT. The diagnosis overstates S2Q05F as "systematic". A8 inherits the framing of the problem.**
- Evidence: S2Q05F-DIAGNOSIS:14-15 says the 10-04 replay had "S2Q05F at 0/0 front both arms". RESULT-front-back.txt:20
  and :27 show that is true for s50m only. s50l read B 3/5 vs A 1/5, with the same block sha (`14f0bdf3…`) in s50m,
  s50l and s50k.
- Effect: the same parent block gave 0/5, 3/5 and 0/5 (eq), so the item is unstable under the block, not
  deterministically broken. The framing's T result will be noisy, and A8 already keeps it report-only.
- Fix: correct the note in a dated addendum, and cite the 0/5, 3/5, 0/5 spread in A8's "Why".

**F9 — MINOR to IMPORTANT. The wording presupposes constraints.**
- Evidence: A8.md:20. "Constraints the earlier question set (limits, caps, rules) still hold …; keep them in your
  answer."
- Effect: on S1Q06F, S2Q08F and D1-D3 (all pronoun cues) the parent may state no constraint. A presupposing
  imperative invites the model to invent or restate "constraints", which costs words and re-answers part of the parent
  (the off-topic risk). With a wrong parent it imports foreign constraints (A8.6 names this). R2 catches only +3 of 90,
  and R3 pools D with S.
- Optional fix, pre-data only: make it conditional, for example "If the earlier question set constraints (limits,
  caps, rules), they still hold unless the new question changes them; keep them in your answer." That needs a new
  length, sha and range. Whether or not the wording changes, report D's F-B (D1 + D3, 20 pairs) as its own row
  beside R3.

**F10 — MINOR. The re-fly cost forecast is not acted on.**
- Evidence: A8.md:136-138. The replay reports F-N TTFT, words and thoughts against 2b-2d, but the re-fly gates 2b-2d
  with a second INCONCLUSIVE = FAIL.
- Effect: a replay that already shows F-N beyond 2d's +10 or 2b's +150 would still lead to spending the one re-fly.
- Fix (keeps the user's "reported" choice): if any replay F-N median is beyond a re-fly FAIL line, the controller
  puts it to the user before the build. That is not a bar.

**F11 — MINOR. R3's calibration figure.**
- Evidence: A8.md:129 says "a framing that erased the block reads ≈ −22". From the same sources, B-N on S′ = S +24 plus
  D +6 (s50m D1 +3, D3 +2; s50l D1 +2, D3 −1) = about +30.
- Fix: recompute it in falsefail-a8. The conclusion (FAIL) holds either way.

**F12 — MINOR. Parity fixture regeneration would overwrite frozen material.**
- Evidence: A8.md:46-47. The fixtures `turn-parity-s5x.json` sit in `followup-turn\R`, are hashed in its MANIFEST and
  carry `expectedBlock`/`expectedSha`.
- Fix: write the regenerated fixtures to a new folder (for example `E\A8\parity\`) and point the parity test's DIR
  there. Leave R and its MANIFEST untouched.

**F13 — MINOR. The quota-ledger read can overstate headroom.**
- Evidence: RESULT:24 shows runner headroom 106 against the controller's own count, including harness calls, of at
  least 155.
- Fix: the 10:15 read counts every caller (app, harness, other sessions), or keeps a stated margin. The user's
  confirmation already covers other runs.

**F14 — MINOR. Missing steps.**
- (a) Where the replay result is written and committed: a pass record and INDEX.md (the pass-records rule), committed
  before the build.
- (b) What happens if the replay PASSES but the A8.1 build fails its seam test or review: no re-fly until it passes.
  Any FRAMING change = a new amendment, as A8.1 already says.
- (c) The eq blind adapter must take questionForGrader from the eq run's timeline, with the chain check of
  followup-turn-blind.mjs:43-44, and D entries must keep the TRUE parent (`rosterId`) as they do today.
- (d) A8 itself is committed to MAIN `passes/` before any replay call, as the registration's amendments are.

## Answers to the six questions

1. Can it pass while worse? Partly. R3 lets −5 of 65 pass, and back-leg acceptable, T acceptable and length/latency
   are not gated (the re-fly gates 2b-2d). R1, R2 and R3 are calibrated (each would answer differently with an effect
   present). The stated prices are plausible. The combined park rate is missing (F6), and item dependence is
   understated (F5).
2. Tuning vs scoring: honest about T. Overstated on independence (F5). The re-fly's 3a still contains the tuned item
   (F4). holdout40 is untouched.
3. Renegotiation: the re-fly bars are kept verbatim. The ladder order (F1) and the unbounded remedies (F2) are the
   routes to a resample. Replay INCONCLUSIVE parks correctly. The changed treatment needs the verbatim ruling (F7), and
   the tree is unstated (F3).
4. Quota: feasible, and no collision with the 07:00-08:15 smoke. Ledger caveat F13.
5. Framing line: minimal (one constant, one line). It presupposes constraints and can import them from a wrong parent
   (F9).
6. Missing: F3, F12, F14.
