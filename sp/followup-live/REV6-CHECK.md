**Verdict: FIXES NEEDED (4 short text edits, F1-F4; no design round).** I1, I3 and I4 are applied as REV5-CHECK wrote them. I2 is applied in the bar, but nothing in the calibration checks it. Two places can still turn a 5.10 violation into something other than FAIL (F1, and m-a below). One of the writer's additions loosens the floor relative to rev5 (F2). Once F1-F4 are in, rev6 is FREEZABLE, pending the user's section-14 answers.

# REV6-CHECK: followup-live (A+) revision 6, scoped check (fresh Opus, 2026-10-27)

Method: read-only. I read REV5-CHECK, CHANGES-rev6, USER-RULINGS and rev6 sections 0, 1.3 rows, 3, 4.1-4.2, 5, P2/P6/P8, 8, 10, 13 and 14. I ran `diff` on rev5 against rev6. There were no model or API calls, no code reads and no log reads. Line refs are to rev6.

## Q1. Are I1-I4 applied, and applied the same way everywhere 5.10 appears?
| where | I1 | I2 | I3 | I4 |
|---|---|---|---|---|
| 0 summary :32-34 | ✔ | ✔ | ✔ | n/a |
| 5.10 rule and outcome :237 | ✔ | ✔ | ✔ | n/a |
| 5.11 :238 | n/a | n/a | ✔ (parent yes/no) | n/a |
| ladder :277-279 | ✔ | n/a | n/a | n/a |
| P2 :291 | partly: see F3 | **missing: see F3** | ✔ (case 5) | ✔ (a miss kills) |
| 8 :373-378 | n/a | n/a | ✔ | n/a |
| 12 :444 (rev5 log) | still says "< 6 → INCONCLUSIVE" | | | |

The :444 line is historical, and it sits under the rev5 heading, so it does not need a fix (cosmetic).

Places where a violation can still read something other than FAIL:
- **F1. VOID outranks FAIL.**
  - The ladder (:277) is "VOID (5.7) > FAIL (… 5.10)", and 5.7 is judged per run.
  - So a NEW run with one shown-Live qualifying callback and 3 abnormal closes (or one quota close) reads VOID.
  - Under USER-RULINGS 10-27 ~02:45, a VOID run may re-fly once. A clean re-fly would then hide an observed violation.
  - That loosens the 03:10 ruling ("FAIL, never loosen"). The gap was already in rev5, and REV5-CHECK missed it.
  - **Edit, ladder :277.** Prepend: "A 5.10 violation on any scored item (outside a down interval) of any NEW run → FAIL, even if that run is VOID (5.7); the run is still reported VOID."
  - **Edit, 5.10 outcome cell.** Add: "(also in a VOID run)".
- **m-a (minor). Down-interval exclusion (m7, :237).**
  - The exclusion removes items from 5.10 entirely.
  - A shown-Live item there is almost impossible, because a `router-change` in W blocks it.
  - Even so, "excluded" should not cover a violation. **Edit:** change "excluded and reported" to "excluded from the floor and reported; a NEW shown-Live qualifying item among them still counts as a violation".

## Q2. Are the writer's additions sound?
- **P2 "a miss kills" (:291): sound and stricter.** Without it, the calibration has no consequence.
- **F2. Splitting deep-parent items from callbacks: the reporting is sound, but the floor default loosens rev5.**
  - In rev5, the floor of 6 counted labelled callbacks only (the user's scenario: an older pipeline-answered referent past a clean Live step).
  - Rev6 lets deep-parent items, a different scenario, fill the floor. Example: 2 labelled callbacks plus 4 deep-parent items, 0 violations, gives PASS instead of rev5's INCONCLUSIVE.
  - I3 was meant to make the bar "only stricter". The default should therefore be the conservative one.
  - **Edit, 5.10 :237.** Change "With none, fewer than 6 qualifying callbacks" to "With none, fewer than 6 qualifying LABELLED callbacks (deep-parent items count for violations, not for the floor)".
  - **Edit, 14 :473-475.** Rewrite: "Rev6 counts only labelled callbacks toward the floor; the user may allow deep-parent items to count."
- **m-b (minor). "Immediately previous item" in the I3 clause is read in run order.**
  - It is correct only because chain items are contiguous in the interleaving. CB placement implies they are, but no text states it.
  - **Edit:** add "(its depth k−1 parent; chain items are contiguous in the frozen order)".

## Q3. Do the 5 synthetic cases discriminate?
| bug | caught? |
|---|---|
| I3 (deep parent ignored) | yes: case 5 |
| "never qualifying" scorer | yes: cases 1, 3, 4 and 5 |
| I1 (< 6 → not judged) | only implicitly. Cases 1, 3, 4 and 5 give 4 qualifying items, under 6, so "FAIL" in case 1 does catch it. But the run-level verdict is not stated as a known answer. |
| I2 (appended callback not counted) | **no.** Case 3 appends the REFERENT, and no case has an appended shown-Live CALLBACK. A scorer with the I2 bug passes all 5 cases. |

- **F3. Edit, P2 :291.** Add two known answers:
  - "(6) a qualifying callback shown Live WITH an append → 1 violation (I2)";
  - "(7) run level: the synthetic run holds < 6 qualifying labelled callbacks and ≥ 1 violation → verdict FAIL, not INCONCLUSIVE (I1)".
  - Change "5 known answers" to "7" in the P2 text, the kill cell, CHANGES and 13.
  - Optional: add "a depth-k item whose parent was shown Live unappended → not qualifying". It guards the floor against over-counting.

## Q4. Do the 17 hunks hold? Cross-references and arithmetic
- **Hunks.** The diff shows exactly 17, and all of them are in CHANGES. Every line ref in CHANGES checks out against rev6.
- **Arithmetic.** I recomputed every figure.
  - Power: 0.95^8 = 0.663 → 34%; 0.9^8 = 0.430 → 57% (missed 43%); 0.75^8 = 0.100 → 90%.
  - Run length: 111 / 90 = +23%; 2 × 111 = 222 against 180.
  - D6: 6 items, 24 turns, 6 × 0.855 ≈ 5 min.
  - An extra CB: 1 item, 4 turns.
  - P8's "over ~111 min".
- **Breaks.** No numbering or cross-reference is broken.
- **F4 (consequential, cosmetic).** Once F3 lands, update the "5" in CHANGES (I4 row) and in 13 :458.

## Q5. Section 14
- **Accurate.** The depth > 5, power, m1, I3-floor and run-length entries are correct, and their numbers match.
- **Incomplete in two places:**
  - (a) After F2, the I3-floor entry must state the conservative default (see F2).
  - (b) Add a line: "power covers ~8 labelled callbacks; deep-parent items are extra violation chances, their count depends on routing and is unknown before data". Without it, the user cannot weigh the power entry.
- Section 14 does not need the VOID precedence (F1). That is a direct consequence of the 03:10 ruling, not a new choice.

## Not covered
- I re-verified no code refs and recomputed no sha.
- I did not re-read rev6 text outside the sections named in Method.
- Whether `sim-f` can mark a callback as both "shown Live" and "appended" (the precondition for F3 case 6) is assumed from 4.2's outputs and has not been checked in code.
