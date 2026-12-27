FREEZABLE

# REV8-CHECK: followup-live (A+) revision 8, final scoped blocking-only gate (fresh Opus, 2026-10-27)

Method: read-only. I read REV7-CHECK, CHANGES-rev8 and USER-RULINGS, and all of rev8 (:1-522). I ran `diff` on rev7
against rev8: 14 hunks (1c1, 2a3-5, 27c30-31, 184-185c188-191, 214c220-222, 236c244, 279c287, 281c289, 295c303,
364c372, 407c415, 462c470, 480c488-490, 498a509-522), exactly the hunks in CHANGES-rev8's table. I grepped rev8 for
VOID, INCONCLUSIVE, re-fl, abort, exclud, stop, kill and deviation. There were no model, API or code calls. Line refs
are to rev8.

## 1. REV7-CHECK findings
| finding | resolved | rev8 text |
|---|---|---|
| G1 study-level VOID beat a violation | yes | 4.3 :220-222 "A second VOID of the same pair → stop; the study reports VOID, unless a NEW run of any pair, voided or not, holds a 5.10 violation: then the study is FAIL (5, rev7 F1), and a pair voided with such a violation is not re-flown to decide 5.10"; ladder :289 "VOID (5.7; except a 5.10 violation, sentence above) >" |
| G2 F1 sentence excluded down intervals | yes | :287 "A 5.10 violation on any item, down-interval items included (m-a), of any NEW run → FAIL, even if that run is VOID (5.7)" |
| G3 F1, m-a and F2 had no known answers | yes | P2 :303 "(8) the synthetic run marked VOID (5.7) with ≥ 1 violation → FAIL, reported VOID (F1); (9) a shown-Live qualifying item inside a down interval → 1 violation (m-a); (10) on its own violation-free synthetic run: 0 violations, 4 labelled + ≥ 2 deep-parent qualifying items → INCONCLUSIVE (F2)"; kill cell "misses any of its 10 known answers"; 13 :470 "10 synthetic known answers since rev8" |
| S1 I3-floor risk not stated for the user | yes | 14 :488-490 "With labelled callbacks only, the floor needs 6 of ~8; 3 or more CB referents shown Live → INCONCLUSIVE even with 0 violations. More CBs or counting deep-parent items lowers that risk." |

## 2. Independent sweep: every outcome, ladder, VOID, INCONCLUSIVE, re-fly or stop path
In every place, a 5.10 violation ends as FAIL, and no FAIL is loosened.
| # | place | reading |
|---|---|---|
| 1 | 0 summary :30-31 (re-fly), :35-40 (5.10 bullet) | re-fly "never to decide a 5.10 violation already seen (FAIL)"; "FAIL, never loosened"; "any violation is FAIL whatever the count" |
| 2 | 0 summary :41, R3 stops | these fire before any run (P3, P4, P8), so there is no 5.10 data yet |
| 3 | 3 :162-163, fu32-deep "does not enter 5.2-5.5" | 5.10 still scores it |
| 4 | 4.1 :187-189, down-interval items | "still judged by 5.10" |
| 5 | 4.1 :190-191, quota close | "still FAIL" (see note a) |
| 6 | 4.2 :205, three readings | 5.10 uses the shown reading, as the 5.10 cell says |
| 7 | 4.3 :218-222, first VOID, re-fly, second VOID | G1 text; "voided or not" covers a non-VOID NEW run inside a VOID pair, and a voided original NEW run after a re-fly |
| 8 | 5.1a-5.5, 5.8 outcomes (INCONCLUSIVE cells) | the ladder ranks FAIL above INCONCLUSIVE |
| 9 | 5.7 outcome :244 | "VOID (4.3); a 5.10 violation in the run is still FAIL"; this covers every 5.7 cause (played < 95%, quota, abnormal closes, < 90% outside down intervals, sha, labels, grader, leaks, P5) |
| 10 | 5.9 :246, :259-265, "VOID or aborted run" | this is the later smoke's cost bar; 5.10 is not involved |
| 11 | 5.10 cell and outcome :247 | "Absolute; never loosened"; "also in a VOID run"; down intervals excluded "from the floor" only; INCONCLUSIVE only "With none" |
| 12 | F1 sentence :287-288 | any item, down-interval items included, any NEW run, VOID included |
| 13 | ladder :289-291 | VOID carves out 5.10; FAIL lists 5.10; INCONCLUSIVE needs "0 violations"; "5.10 is never loosened" |
| 14 | after-ladder :292-293 | only PASS goes on to build; FAIL means a new item set |
| 15 | 6 P1 deviation, P5 STOP, P0 NO-GO, P2/P6 kills, P3/P4/P8 STOP or report | all of these come before any scored run, so there is no 5.10 data |
| 16 | P2 :303 mock close | excluded "from 5.1-5.5 (5.10 still judges them, case 9)" |
| 17 | 8 :372, goAway burst | "a 5.10 violation in it is still FAIL" |
| 18 | 8 :382-392, deep-chain residual | describes residual risk only; it adds no outcome rule |
| 19 | 10 :414-415, stops list | "a 5.10 violation in it is FAIL, not re-flown" |
| 20 | 12 :456, 13 :465-466 | historical change-log text; it is superseded by 5.10 and the ladder |
| 21 | an unlisted path: the user declines a re-fly after a first VOID | 4.3 names no study outcome for this, but the F1 sentence (:287, "any NEW run") still gives FAIL |

## 3. New contradictions
- None found.
  - Hunk count and line refs match CHANGES-rev8.
  - P2's 10 known answers are 5 unnumbered + (6)-(10).
- The known answers still match their rules:
  - Case 8 still catches a scorer that reads the ladder literally: it outputs VOID.
  - Case 7 still catches I1 even if its run is the one marked VOID for case 8: a buggy scorer outputs INCONCLUSIVE or VOID, never FAIL.
  - Case 9 agrees with 4.1 and the mock-close text.
  - Case 10 separates the scorers: a correct one counts 4 < 6 and outputs INCONCLUSIVE; one that counts deep-parent items reaches ≥ 6 and outputs PASS.

## BLOCKING findings
None.

## Minor notes (optional text edits; none blocks freeze)
- a. 4.1 :190-191: "before the close" could be read as excluding items after a quota reconnect. Replace it with "at any point in the run". The F1 sentence :287 already governs.
- b. 10 :415 says "not re-flown"; 4.3 :222 says "not re-flown to decide 5.10". Either way the outcome is FAIL. Align to 4.3's wording.
- c. 14 :489, "3 or more CB referents": make it "3 or more of the ~8 CB instances (4 CB × 2 NEW reps)". Down-interval exclusions also shrink the floor.
- d. 14 "Unchecked assumption" :491-493 names only case 6. Cases 8 and 9 rest on the same unchecked `sim-f`/scorer ability (REV7-CHECK, CHANGES-rev8 "Not covered"); add them. The heading "not decided by rev6 or rev7" is stale.
- e. Not a 5.10 issue, pre-existing, not a user ruling: 4.1 excludes down-interval items from 5.1a as well, so a wrong newly-Live answer there is not FAIL.

Not checked: code refs, shas and arithmetic beyond P2's case count; whether `sim-f`/the scorer can mark a run VOID or place a shown-Live item in a down interval (cases 8 and 9) or mark one item shown Live and appended (case 6); the section-14 decisions themselves (left to the user).
