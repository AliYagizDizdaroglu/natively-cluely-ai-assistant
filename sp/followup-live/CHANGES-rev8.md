# CHANGES rev7 -> rev8 (followup-live), 2026-10-27

Inputs: `REV7-CHECK.md` (G1-G3, S1), `USER-RULINGS.md` (03:10: 5.10 FAIL, never loosened). No model or API call, no app,
no code or log read. Line refs: rev7 -> rev8. `diff` shows exactly 14 hunks, listed below.

| # | rev7 -> rev8 | source | change |
|---|---|---|---|
| 1 | :1 -> :1 | header | "revision 7" -> "revision 8" |
| 2 | +:3-5 | header | revision 8 line |
| 3 | :27 -> :30-31 | F1 sweep | 0 summary: a VOID pair's re-fly never decides a 5.10 violation already seen (FAIL) |
| 4 | :184-185 -> :188-191 | F1 sweep | 4.1: down-interval items "still judged by 5.10 (m-a)"; quota close: a 5.10 violation before the close is still FAIL |
| 5 | :214 -> :220-222 | G1 | 4.3: second VOID -> study VOID "unless a NEW run of any pair, voided or not, holds a 5.10 violation: then the study is FAIL (5, rev7 F1), and a pair voided with such a violation is not re-flown to decide 5.10" |
| 6 | :236 -> :244 | F1 sweep | 5.7 outcome cell: "VOID (4.3); a 5.10 violation in the run is still FAIL" |
| 7 | :279 -> :287 | G2 | "on any scored item (outside a down interval)" -> "on any item, down-interval items included (m-a)" |
| 8 | :281 -> :289 | G1 | ladder: "VOID (5.7) >" -> "VOID (5.7; except a 5.10 violation, sentence above) >" |
| 9 | :295 -> :303 | G3 + F1 sweep | P2: known answers (8) VOID run with >= 1 violation -> FAIL, reported VOID (F1); (9) shown-Live qualifying item in a down interval -> 1 violation (m-a); (10) own violation-free run, 4 labelled + >= 2 deep-parent -> INCONCLUSIVE (F2); kill cell "7" -> "10"; mock close "excludes overlapping items from 5.1-5.5 (5.10 still judges them, case 9)" |
| 10 | :364 -> :372 | F1 sweep | 8: goAway burst VOIDs a run; a 5.10 violation in it is still FAIL |
| 11 | :407 -> :415 | F1 sweep | 10 stops list: a VOID pair with a 5.10 violation is FAIL, not re-flown |
| 12 | :462 -> :470 | G3 | 13: "7 synthetic known answers since rev7" -> "10 ... since rev8: 7 from rev7 + 3 from rev8" |
| 13 | :480 -> :488-490 | S1 | 14 I3-floor entry: floor needs 6 of ~8; 3+ CB referents shown Live -> INCONCLUSIVE with 0 violations; more CBs or counting deep-parent items lowers the risk |
| 14 | +:509-522 | changelog | 15: revision 8 entry |

## F1 sweep: every place a run with a 5.10 violation could end other than FAIL
- Edited (now point to F1): 0 summary re-fly (:30-31); 4.1 down-interval items (:188-189); 4.1 quota close (:190-191);
  4.3 first/second VOID and re-fly (:220-222, G1); 5.7 VOID outcome (:244); F1 sentence (:287, G2); ladder (:289, G1);
  P2 mock-close exclusion (:303); 8 goAway-burst VOID (:372); 10 VOID-pair stop (:415).
- Checked, unchanged: 5.3/5.4/5.5/5.8 INCONCLUSIVE (ladder ranks FAIL above INCONCLUSIVE); 5.10 cell (already "also in
  a VOID run", m-a, labelled-only floor); 5.9 "VOID or aborted run" (later smoke's cost bar, no 5.10); P8 abnormal
  close (before any run, no 5.10 data); 3 "does not enter 5.2-5.5" (5.10 still scores it); 12 :448, 13 :457-458
  (historical change-log text).

## Not applied
- REV7-CHECK's cosmetic optionals (0 summary rev7 line; 14 m1 "Rev6 and rev7 apply the default"); 14 heading still
  reads "not decided by rev6 or rev7".

## Not covered
- REV7-CHECK's unchecked assumption stands: whether `sim-f`/`run-f` can mark a synthetic run VOID and place a shown-Live
  item in a down interval (cases 8, 9), and case 6, is not checked in code.
- An aborted run is not defined in 4.x; it is covered only through 5.7's VOID cell and F1.
