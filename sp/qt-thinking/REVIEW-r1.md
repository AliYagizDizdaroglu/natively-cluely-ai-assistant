# REVIEW r1 of qt-thinking PREREG rev1 (fresh Opus, scoped re-check, 2026-12-15)
Read: PLAN.md, REVIEW-prereg.md, PREREG.md (rev1), CHANGES-r1.md, PREREG.r0.md (diffed sections 6 and 8), PREREG-notes.md, and
q4-1214/A8/tally.json (per-id counts only). Run: one offline arithmetic script (binomial/Poisson sums and 300,000-draw simulations at
A8's per-id rates; scratchpad chk.cjs). No model, GPU, app, API, .env, prompt or answer text.

## Verdict: FREEZE AFTER FIXES
All 3 blocking and 10 should-fix findings from rev0 are addressed, and both rejections hold up on their merits. The arithmetic I re-ran
matches the text, with two small exceptions (nits N1, N2). Two holes remain that can produce a label the data do not support:
- R1: the routing pass floor sits above the largest RH gain the test can see. This was already in rev0 and rev1 left it untouched.
- R2: G's hole and cue-wrong rules are zero-tolerance counts that were never calibrated. This is finding 3's defect, in a rule the fix
  did not reach.

Both fixes are text edits plus a C11 case each. No new run is needed before Phase 0.

## Arithmetic re-checked (matches unless noted)
| Claim | Text | Re-computed |
|---|---|---|
| P(A_OFFa,RH >= 16 of 18) | 0.27 (p .80) / 0.45 (p .84) | 0.271 / **0.433** (N1) |
| RE CEILING "most draws" | - | P(A >= 18 of 20, p .9) = 0.677 |
| LEAD null, unconditional | E -0.44, SD 1.32, P 0.06-0.07 | -0.44, 1.32, 0.057 (15 A8 RH ids; A8 has RH20, so 15 vs "14 of F2's 18" is consistent) |
| Z count rule null failure | RH 0.048, RE 0.038, EF 0.010, all 0.028 | 0.049, 0.038, 0.009, 0.028 |
| rev0 per-id Z null | P ~0.71 | 1 - e^-1.24 = 0.71 |
| True +3 from p .75 passes g1 | 0.59 (first clause, normal approx) | **0.535** exact with the OFF-b clause and the CEILING exclusion (N2) |
| Equal arms pass g1 | ~0.08 or less with g2 | g1 both clauses 0.102 (g2 lowers it; plausible) |
| Time 75 s x 44, cooling | 55 min, 45 min | 75.0 s; 3,300 s; 1,650 + 1,056 = 2,706 s |
| Launches | 9 + 4 + 8 + 3 = 24 | 24; 352/40 -> 9; 132/40 -> 4; 184 = 8 x 23; 69 = 3 x 23 |
| Rotation 3r mod 8 | 0, 3, 6, 1; both parities; OFF-a/OFF-b 4 apart | correct; the "predecessors stay fixed" correction to the review is right |
| C12 G2 known case | 20,000 -> 21,024 | correct |

## Rev0 findings: fixed?
| # | Status | Note |
|---|---|---|
| 1 cap binds | Fixed, one text error | (ii) binding proof and (iii) mechanism proof are sound. The mutant calibration names the wrong clause (S2) |
| 2 RH ceiling | Fixed; the rejection is right | The CEILING label stops "NO GAIN" from being forced. The K+W rejection is correct: K+W+H = n_c - A < B_c under CEILING, so "K+W fell by B_c" cannot fire. But the replacement LEAD is nearly unreachable for the same reason (S1) |
| 3 Z null | Fixed | The count form, g1-only UNSAFE and the null check are right. Its power is not stated (S6), and the same defect remains in G (R2) |
| 4 cue files | Fixed | 8 files of 23 with one copy per id works under the S4 dealing |
| 5 G2 | Fixed | |
| 6 OFF-b independence | Fixed | Byte compare is weak against near-copies (N4) |
| 7 deadline event | Fixed | t_any, t_content and fw are defined; S-H2 is on t_content |
| 8 60 s cap | Fixed | |
| 9 heat | Fixed | Projecting both sides is the better choice |
| 10 refusal text | Fixed | Residual: a server that wraps the Jinja text STOPs the night (N5) |
| 11 tagless leak | Fixed; the rejection is right, but the new check has a false-positive path | S3 |
| 12 router outage | Fixed | |
| 13 switch penalty | Fixed | Reading it on t_any is right |
| 14-17 nits | Addressed | Rounds dealing needs one word (N3) |

## Findings

### R1. BLOCKING: the routing pass cannot be met by a real RH gain (section 8 "Pass"; section 6 recommendation mapping)
- Policy (a) routes the 18 RH ids and copies OFF-a for the other 26. So the total gain over 44 is exactly the RH gain, at most 18 -
  A_OFFa,RH: 2.8-3.6 expected (section 6's own calibration).
- The pass needs a total gain >= B_all >= 4 (floor F_all 4, plus noise from all 44 ids, although 26 of them are copies with no noise).
- So an RH CANDIDATE at its own floor (+3) always fails routing, and "route hard to X" needs both.
- Simulated at A8 rates, for a truly better X:
  - p .80 -> .917: RH g1 pass 0.36, routing pass 0.21.
  - p .84 -> .95: RH g1 pass 0.33, routing pass 0.16.
- Rev1's added clause, "if all 44 is CEILING", needs A_OFFa,all >= 41 of 44. It almost never fires, so it does not repair this.
- This was in rev0 as well; rev1 left it untouched.

**Minimal edit (section 8 Pass):** replace "total gain vs OFF-a must be >= B_all" with:
> the gain over the ROUTED ids vs OFF-a must be >= B_route, where B_route = max(|A_OFFa,routed - A_OFFb,routed|, 3) under g1.
> If (#routed - A_OFFa,routed) < B_route, the policy is CEILING and is read like section 6's CEILING (LEAD only).

Keep the existing conditions: g1 Z on all 44, and the speed bars. Add a C11 case: OFF-a RH 15/18, X RH 18/18, others copied ->
routing PASS (it fails under the rev1 text).

### R2. BLOCKING: G's hole and cue-wrong rules are uncalibrated zero-tolerance counts that decide UNSAFE (section 6 G, line 213-214)
"Holes <= OFF-a's" and "0 graded-wrong cue blocks beyond OFF-a's" fail an arm that equals OFF whenever chance gives it one more. G
failing means UNSAFE, which overrides every other label. The Poisson null for "X > OFF-a" by per-class hole rate:

| Hole rate per class | 0.1 | 0.3 | 0.5 | 1.0 |
|---|---|---|---|---|
| P(equal arm fails) | 0.09 | 0.20 | 0.27 | 0.35 |

The cue-wrong rule has the same form. This is finding 3's defect: Z was fixed and G was not.

Real thinking-caused holes are already caught: by S-H3 (runaway = 0 in RH), by S-H2 (no content), and by the hole count in the
sensitivity reading.

**Minimal edit:** use Z's count form for both rules:
- holes_X,c <= max(holes_OFFa,c, holes_OFFb,c) + 1
- cue-wrong_X <= max(cue-wrong_OFFa, cue-wrong_OFFb) + 1, taking the OFF-b cue count from g1 (all arms are cue-graded in g1).

Then:
- Add both to the tally's null check (OFF-b vs OFF-a). A failed null gives INCONCLUSIVE, as for Z.
- Add C11 cases: (j) an OFF-a copy with one extra hole -> not UNSAFE; (k) X with holes = max + 2 -> UNSAFE.
- Leave "cue-good >= OFF-a's - 2" as it is, or report it: its null is not computed either. Say which in the text.

### S1. SHOULD-FIX: in a CEILING class LEAD is almost never reachable, so "no lead" says nothing (section 6 ceiling reading)
- A repair needs an id that fails in BOTH OFF arms. Under CEILING that set is smaller than B_c, so with B 3 it holds at most 2 ids.
- LEAD (>= 2) then needs every such id repaired and no break.
- Simulated at A8 per-id rates (18 ids):

| | P(LEAD given CEILING) |
|---|---|
| Null | 0.009 |
| X halves every failure | 0.038 |
| X fixes every failure | 0.13 |

- LEAD is unreachable in 87% of CEILING draws (fewer than 2 ids fail in both OFF arms).
- So a CEILING class nearly always reports "no lead", and the harder-roster test it is meant to open never opens, whatever thinking
  does. The 0.06 null is unconditional and is not the rate under which LEAD is read.

**Minimal edits:**
- (a) Report the bound: LEAD is reachable only if |fail(OFF-a) ∩ fail(OFF-b)| >= 2. Otherwise print "LEAD unreachable" and never "no
  lead".
- (b) In the recommendation mapping, an RH CEILING with Z, G and the cooled RH speed bars holding opens the harder-roster
  pre-registration whatever the LEAD state; LEAD is reported beside it. It still opens no app spec.
- (c) Replace "P(null >= 2) ~0.06" with the conditional figure, about 0.01 given CEILING.

### S2. SHOULD-FIX: the P4 mutant must fail a clause it cannot fail (section 5, P4 "Calibration")
(ii) is a property of the UNCAPPED reference, so a cap-less mutant has exactly the same (ii) as the real cap. Read literally, the
calibration can never pass when the real cap works.

**Edit:** "must FAIL (i) on the prompts where (ii) binds, and (iii)". Read the mutant's thinking tokens against N + T_msg + 4.

### S3. SHOULD-FIX: the deciding head-span leak check has a false-positive path, and it misses the known leak class (section 6 G; C13)
- Thinking heads often restate the question ("The user asks: what is the difference between ..."), and spoken answers often open by
  quoting it too. An 8-word span of the QUESTION in both heads flags a leak, and one flag means UNSAFE.
- The real q4-1210 leak ("The user is asking...") happened with thinking OFF and no reasoning_content. No overlap check can catch it;
  only the guard's reasoning-head class does.

**Edits:**
- Exclude any 8-word span that also occurs in U' (the user prompt).
- C13 (d): reasoning and spoken text both quote an 8-word span of the question -> NOT flagged.
- Section 13: the deciding check covers copies of the reasoning head only. A tagless leak of new reasoning-style text into content is
  covered only by the guard.

The rejection of the anywhere-overlap check stands: thinking drafts the answer verbatim, so that check would flag normal records.

### S4. SHOULD-FIX: Q8 in a CEILING class uses an undefined quantity (section 6 recommendation mapping, Q8)
"repair - break between the two" (LOW-ns vs LOW) has no definition, because repair and break are defined against BOTH OFF arms. A
one-reference difference between equal arms has SD ~2 at these rates, so ">= 2" would name a winner on noise in roughly 1 run in 4.

**Edit:** in a CEILING class, Q8 compares LEAD(LOW-ns) with LEAD(LOW), each against the OFF arms. Or it is reported only: "sampling
makes no shown difference" unless exactly one of the two has a LEAD.

### S5. SHOULD-FIX: the labels have no precedence order (section 6 Labels; section 7 Deadline)
Several labels can hold at once:
- CEILING with a loss (also WORSE).
- CEILING with LEAD and a failed speed bar (also TOO SLOW).
- UNSAFE with fewer than 3 rounds complete: UNSAFE "overrides every other label", but section 7 says "INCONCLUSIVE for everything".

**Edit:** add one line:
> Precedence: INCONCLUSIVE (rounds/grading) > UNSAFE (unless "Z uncalibrated" -> INCONCLUSIVE) > WORSE > TOO SLOW > CANDIDATE >
> CANDIDATE-COOL-ONLY > PROVISIONAL > CEILING > NO GAIN.

Add the CEILING-with-loss case to C11.

### S6. SHOULD-FIX: Z's power is not stated, and "Z holds" reads as "no extra wrongs"
At A8 rates the count rule catches a DOUBLED wrong rate with P 0.17 (RH), 0.13 (RE), 0.04 (EF) and 0.17 (all 44). It catches a
tripled rate with P 0.31, 0.25, 0.07 and 0.38. Most arms that are twice as wrong pass Z.

**Edit:** put these figures in section 6, and in section 13: "Z rules out only large wrong-rate increases (about 3x or more); the
per-id new-wrong list is the evidence for smaller ones." No rule change: n = 44 cannot do better, and the flight after any spec is the
real safety gate.

## Nits
- **N1:** 0.45 -> 0.43 (P(A >= 16 of 18) at p 0.84).
- **N2:** the +3-from-0.75 power is 0.535 exact with the OFF-b clause and the CEILING exclusion, against the 0.59 approximation. Give
  both.
- **N3 (section 7 Rounds):** "dealt round-robin" makes rounds of 12/12/10/10 if each class restarts at round 0. Write "classes dealt
  in the order RE, RH, EF with ONE pointer continuing across classes". That gives 11 x 4, and 1+1+2 = 4 EF in rounds 0-2. C6 checks
  11 per round.
- **N4 (P12):** a fixed seed plus GPU non-determinism can give texts that differ only late, and those pass the byte compare. Also
  require the common-prefix share to be < 50% of the shorter text on >= 4 of 5. The risk is low: llama.cpp's default seed is random.
- **N5 (P1):** if b13016 wraps the Jinja exception without its text, P1 STOPs a sound setup after one rerun. Optional: accept "500 +
  any error" on all three Vs when OFF-a and F-b both return 200 and P9 holds. Otherwise keep STOP and name this cause in the report.
- **N6 (C11 (e), (h)):** give the OFF-a/OFF-b counts. (e) needs OFF-a RH <= 15 for NO GAIN rather than CEILING. (h) needs
  |fail(OFF-a) ∩ fail(OFF-b)| >= 3, hence B >= 4 for CEILING (for example OFF-a 15, OFF-b 11). Otherwise repair 3 is inconsistent
  with CEILING.
- **N7 (section 4 Redundant cap):** p90 over 5 prompts by nearest rank is the max. Say so: "redundant" means the reference never
  exceeded N.
- **N8 (Z null check):** it is one-sided (OFF-b vs OFF-a), but the OFF roles are symmetric. Either use |W_OFFb - W_OFFa| >= 2
  (two-sided null failure 0.15 RH / 0.11 all), or state why one-sided (0.076 / 0.055).
- **N9 (P4 (iii) S):** there is no known-positive case. If the server applies QCLOSE without streaming it in reasoning_content, S
  false-fails and C is tried. That is harmless, but say so.

## Not checked
- A8's per-id rates carried to F2's 3 RH ids that A8 lacks: the simulations give them the mean (0.80).
- The hole and cue-wrong base rates for Qwen4 OFF: R2's table spans plausible values and is not measured.
- Whether b13016 streams the budget message, or keeps the Jinja exception text in its errors (Phase 0 decides).
- The section 3 hashes and the F2 router counts were not re-hashed or recounted.

## Scoped re-check of rev2 (fresh Opus, 2026-12-15)
Read: R1, R2 above; PREREG.md rev2 "Revision r2", section 6 (noise band, CEILING, Q, G) and section 8 Pass, diffed against PREREG.r1.md;
calib-r2.cjs, calib-r2.out.txt. Run: `node calib-r2.cjs ../q4-1214/A8/tally.json` (output byte-identical to calib-r2.out.txt; seeded),
sha256 of calib-r2.cjs (93180576...642B41) and PREREG.r1.md (4A8C38BF...CA8E16) both match the text; one exact-binomial scratch sum (below).
No model, GPU, app, API, .env, prompt or answer text.

### Verdict: FREEZE
- **R1 fixed.** Section 8 Pass is now judged on R_L with B_route = max(|A_OFFa,L - A_OFFb,L|, 3), CEILING when n_L - A_OFFa,L < B_route,
  read by LEAD with the reachability bound. For label (a) it is word for word section 6's RH rule (same band, same CEILING test, same two
  g1 clauses), so the two cannot disagree. F_all and the all-44 CEILING clause are removed with no dangling reference. C11 (o) and (o')
  are consistent with the rule (15 -> 18: gain 3 >= 3, beats OFF-b by 3 -> PASS; 17/17: 1 < 3 -> CEILING).
- **R2 fixed.** Holes and cue-wrong use Z's count form (max of both OFF arms + 1), cue-wrong on cue g1 only, one-sided null checks feeding
  "G uncalibrated" -> INCONCLUSIVE (and the precedence line puts that above UNSAFE). Cue-good is demoted to reported. C11 (j), (k), (k'), (l)
  match the rules.
- **The OFF-b clause is not a contradiction.** Non-CEILING plus gain >= B_route already implies X - OFF-b >= 0 (B_route >= |Aa - Ab|), so
  the clause only bites when OFF-b > OFF-a; it is satisfiable in every non-CEILING draw except one corner: **A_OFFb = n_L with
  n_L - A_OFFa >= 3** (not CEILING, but X would need n_L + 1). That draw is a forced NO GAIN. Exact binomial, equal OFF arms: P 0.013
  (RH, p .80), 0.025 (RH, p .84), 0.039 (RE n 20, p .9). It is inherited from section 6's rule (rev1 had it too), not introduced by R1,
  and is small; not blocking.
- **Figures follow from calib-r2.cjs.** Every rev2 number checked against the output: N1 0.271/0.433, RE 0.677; N2 0.536, CEILING 0.163;
  S1 0.009/0.038/0.129, unreachable 0.870; R1 pass 0.103 null, 0.364/0.327 real, rev1 0.208/0.164; S6 Z x2/x3; N8 one/two-sided; R2 table
  rows (strict, count form, x2, x3, null check) and cue-good 0.23/0.21/0.11. All match at the printed precision.

### Optional one-line edit (non-blocking; do it before hashing, or leave it and the report names the corner)
- Sections 6 CEILING and 8 Ceiling: "... is CEILING when n - A_OFFa < B, **or when A_OFFb = n** (then 'beats OFF-b by 1' cannot hold)".
  Add C11 (p): OFF-a RH 14/18, OFF-b 18/18, X 18/18 -> CEILING, not NO GAIN.
- Line 2 already says "FROZEN rev2 ... after two Opus reviews" though this re-check had not run; true now, but take the sha256 only after
  any optional edit above.

### Not checked
- Sections outside 6, 8 and the r2 map were read only through the diff; the S-findings and nits were not re-verified beyond the diff text.
- The G null checks' INCONCLUSIVE rate across all arms and classes together (family-wise) is not computed; per-rule figures only.
