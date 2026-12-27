**Verdict: FIXES NEEDED (3 short text edits, G1-G3; no design round).** F1-F4, m-a, m-b and the section-14 notes are
applied as REV6-CHECK wrote them, and the 11 hunks hold. Two places still let a 5.10 violation end as VOID (G1, G2).
G1 is a rule REV6-CHECK did not find; G2 is a contradiction inside REV6-CHECK's own wording. The new F1 rule also has no
known answer in P2 (G3). Once G1-G3 are in, rev7 is FREEZABLE, pending the user's section-14 answers.

# REV7-CHECK: followup-live (A+) revision 7, scoped check (fresh Opus, 2026-10-27)

Method: read-only. I read REV6-CHECK, CHANGES-rev7 and USER-RULINGS. I ran `diff` on rev6 against rev7, and grepped
rev7 for every mention of 5.10, the floor, VOID, qualifying, deep-parent, INCONCLUSIVE and the known answers. I read
rev7 sections 0, 3 (fu32-deep), 4.1-4.3, 5.7-5.11, the ladder, P2, 8, 10, 12-15. There were no model or API calls and
no code or log reads. Line refs are to rev7.

## Q1. Are F1-F4, m-a, m-b and the section-14 notes applied everywhere they are referenced?
| where | F1 | F2 | F3/F4 | m-a | m-b |
|---|---|---|---|---|---|
| 5.10 rule and outcome :239 | ✔ | ✔ | n/a | ✔ | ✔ |
| ladder :279-282 | ✔ (see G2) | ✔ | n/a | **conflicts: G2** | n/a |
| P2 :295 | n/a | not calibrated (G3, optional part) | ✔ (6), (7), "7 known answers" | not calibrated | n/a |
| 13 :462 | n/a | n/a | ✔ | n/a | n/a |
| 14 :474-483 | n/a | ✔ | ✔ (sim-f assumption) | n/a | n/a |
| 4.3 VOID rule :212-214 | **missing: G1** | n/a | n/a | n/a | n/a |
| 0 summary :32-36 | not mentioned (cosmetic) | not mentioned (cosmetic) | n/a | n/a | n/a |
| 8 :377-382 | n/a | ✔ ("the floor of 6 counts callbacks", meaning labelled callbacks) | n/a | n/a | n/a |

- The 12 :448 and 13 :457-458 lines are historical change-log entries ("< 6 qualifying → INCONCLUSIVE"). No fix is
  needed.
- **Cosmetic, optional:**
  - Summary :34-36: add "Rev7: a violation is FAIL also in a VOID run; the floor counts labelled callbacks only".
  - 14 m1 entry: change "Rev6 applies the default" to "Rev6 and rev7 apply the default".

## Q2. Can a 5.10 violation still end as anything other than FAIL? Yes, in two places.
- **G1. The study-level VOID rule (4.3 :212-214) has no F1 exception.**
  - It reads "A second VOID of the same pair → stop; the study reports VOID."
  - Suppose a NEW run in either VOID pair held a violation. Then F1 (:279) says FAIL, but 4.3 says the study reports
    VOID. The two rules contradict each other, and 4.3 is the rule that ends the study.
  - The same gap applies to the first VOID: :212-213 offers a re-fly even when the voided NEW run already shows a
    violation. That re-fly is pointless, because the FAIL is already decided.
  - The ladder (:281) is still "first match: VOID (5.7) > FAIL". Read literally, a scorer that follows it outputs VOID.
    The bold sentence before it says otherwise, but the ladder itself does not point to it.
  - **Edit, 4.3 :214.** After "the study reports VOID", add: "unless a NEW run of any pair, voided or not, holds a 5.10
    violation: then the study is FAIL (5, rev7 F1), and a pair voided with such a violation is not re-flown to decide
    5.10".
  - **Edit, ladder :281.** Change "VOID (5.7) >" to "VOID (5.7; except a 5.10 violation, sentence above) >".
- **G2. The F1 sentence excludes down intervals; m-a includes them.**
  - :279 reads "A 5.10 violation on any scored item (outside a down interval) of any NEW run → FAIL, even if VOID".
  - :239 (m-a) reads "a NEW shown-Live qualifying item among them [down-interval items] still counts as a violation".
  - A run with a lot of down time is the one most likely to be VOID (5.7: ≥ 90% of items outside a down interval). So a
    violation inside a down interval of a VOID run is not covered by the F1 sentence, and the ladder makes it VOID.
  - The parenthesis came from REV6-CHECK's own F1 text, written before its m-a edit; the writer copied both faithfully.
  - **Edit, :279.** Replace "on any scored item (outside a down interval)" with "on any item, down-interval items
    included (m-a)".
- **No other path.** I checked the quota close (:185, the run is VOID and the night stops), an aborted run, and
  INCONCLUSIVE with < 6 labelled callbacks. Each of them is FAIL under F1 plus G1 and G2.

## Q3. Do cases 1-7 now discriminate the I1, I2 and I3 scorer bugs?
| bug | caught by | why |
|---|---|---|
| I1 (< 6 → not judged) | case 7 | The labelled qualifying callbacks in the synthetic run are cases 1, 3, 4 and 6: 4, which is under 6. Violations come from cases 1, 5 and 6. A buggy scorer outputs INCONCLUSIVE, so it misses case 7. |
| I2 (an appended callback is not counted) | case 6 | A buggy scorer finds 0 violations instead of 1. Cases 1 and 7 still FAIL through other items, but the per-item answer of case 6 misses. |
| I3 (a deep parent is ignored) | case 5 | A scorer that only reads labels finds 0 violations instead of 1. |
- **Precondition.** Each case's item must be what its name says: case 5's item is a deep item with no callback label,
  and case 6's referent is not Live-shown, so case 6 qualifies independently of its own append.
- The text implies both; numbering cases 1-5 in P2, as (6) and (7) are, would make this explicit.
- **G3. The new rev7 rules are not calibrated.**
  - F1: no known answer has a VOID synthetic run with a violation. A scorer that applies the ladder literally (G1)
    passes all 7 cases.
  - F2: no known answer puts deep-parent items into the floor count. A scorer that counts them passes all 7 cases.
  - m-a: no known answer has a violation inside a down interval. P2's mock-close test "excludes overlapping items",
    which is the pre-m-a behaviour.
  - All three are the "loosen" direction that the 03:10 ruling forbids.
  - **Edit, P2 :295.** Add three known answers:
    - "(8) the synthetic run marked VOID (5.7) with ≥ 1 violation → FAIL, reported VOID (F1)";
    - "(9) a shown-Live qualifying item inside a down interval → 1 violation (m-a)";
    - "(10) 0 violations, 4 labelled + ≥ 2 deep-parent qualifying items → INCONCLUSIVE (F2)".
    - (10) needs its own violation-free synthetic run.
  - Change "7 known answers" to "10" in P2's kill cell and in 13 :462.

## Q4. Did the 11 hunks break references or arithmetic?
- **Hunks.** The diff shows exactly 11: 1c1, 2a3-4, 237c239, 276a279-280, 278c282, 291c295, 458c462, 464c468,
  469a474-475, 473-475c479-483, 477a486-498.
  - Every line ref in CHANGES-rev7 matches rev7: :1, :3-4, :239, :279-280, :282, :295, :462, :468, :474-475,
    :479-480, :481-483, :486-498.
- **Arithmetic.**
  - "7 known answers": 5 + 2.
  - The ~8 labelled callbacks are 4 CB × 2 NEW reps.
  - The power figures are unchanged and still correct: 0.95^8 → 34%, 0.9^8 → 57%, 0.75^8 → 90%.
- **Breaks.** No numbering or cross-reference is broken. Section 15 matches CHANGES-rev7.

## Q5. Is section 14 complete and accurate for the user's decisions?
- **Accurate.** These entries are correct: depth > 5, power and its scope, m1, the I3 floor with the conservative
  default, the sim-f assumption, and run length.
- **Incomplete in one place (S1, a text addition, not a blocker).**
  - F2 makes INCONCLUSIVE more likely, and the user needs that to weigh the I3-floor choice.
  - The floor needs 6 of only ~8 labelled callbacks. If 3 or more of the 8 CB referents end up shown Live in the NEW
    runs, those callbacks stop qualifying, the floor is missed, and a clean result reads INCONCLUSIVE.
  - Allowing deep-parent items to count lowers that risk, but lets a different scenario fill the floor. Adding CBs
    (the power entry) lowers it too.
  - **Edit, 14 I3-floor entry.** Add: "With labelled callbacks only, the floor needs 6 of ~8; 3 or more CB referents
    shown Live → INCONCLUSIVE even with 0 violations. More CBs or counting deep-parent items lowers that risk."
- G1, G2 and G3 do not belong in section 14. They follow from the 03:10 ruling ("FAIL, never loosen"), not from a new
  choice.

## Not covered
- I re-verified no code refs and recomputed no sha.
- I did not re-read rev7 text outside the sections named in Method.
- Whether `sim-f`/`run-f` can mark a synthetic run VOID, or put a shown-Live item inside a down interval (the
  precondition for G3's cases 8 and 9), is assumed and has not been checked in code. The same holds for case 6.
