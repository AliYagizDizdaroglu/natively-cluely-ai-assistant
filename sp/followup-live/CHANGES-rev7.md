# CHANGES rev6 → rev7 (REV6-CHECK edits only; line refs are to rev7)

| finding | change | section / line |
|---|---|---|
| — | Title "revision 7"; header line naming REV6-CHECK and section 15 | title :1, header :3-4 |
| F1 VOID outranked a 5.10 violation | New sentence before the ladder: a 5.10 violation on any scored item (outside a down interval) of any NEW run → FAIL even if that run is VOID; the run is still reported VOID | 5 ladder :279-280 |
| F1 | 5.10 rule: "also in a VOID run"; outcome cell: "Any violation → FAIL (also in a VOID run)" | 5.10 :239 |
| m-a down-interval exclusion | "excluded and reported" → "excluded from the floor and reported; a NEW shown-Live qualifying item among them still counts as a violation" | 5.10 :239 |
| F2 deep-parent items filled the floor | "fewer than 6 qualifying callbacks" → "fewer than 6 qualifying LABELLED callbacks (deep-parent items count for violations, not for the floor)"; I3 clause adds "judged for violations and reported separately, do not count toward the floor of 6"; outcome cell and ladder say "qualifying labelled callbacks" | 5.10 :239, ladder :282 |
| F2 | I3-floor entry rewritten: "Rev7 counts only labelled callbacks toward the floor; the user may allow deep-parent items to count" | 14 :479-480 |
| m-b "immediately previous item" | Added "(its depth k−1 parent; chain items are contiguous in the frozen order)" | 5.10 :239 |
| F3 I1/I2 not calibrated | P2 known answers (6) qualifying callback shown Live WITH an append → 1 violation (I2); (7) run with < 6 qualifying labelled callbacks and ≥ 1 violation → FAIL, not INCONCLUSIVE (I1) | P2 :295 |
| F4 count | "5 known answers" → 7 in P2's kill cell and in 13's I4 line | P2 :295, 13 :462 |
| Q5b power scope | Power figure covers ~8 labelled callbacks only; deep-parent items are extra violation chances, count unknown before data | 14 :474-475 |
| "Not covered" (sim-f) | Unchecked assumption: `sim-f` must mark one callback as both shown Live and appended (P2 case 6); verify in code before P2 | 14 :481-483 |
| — | Section 14 heading "not decided by rev6 or rev7"; new section 15 change log | 14 :468, 15 :486-498 |

Not applied: REV6-CHECK's optional extra P2 case (depth-k item with a parent shown Live unappended → not qualifying);
the cosmetic historical :444 line (12); the "5" in `CHANGES-rev6.md`'s I4 row (F4 names it; left as the rev6 record,
since only rev7 and this file were to be written). Section 8 unchanged (it does not claim deep-parent items fill the
floor). No model or API call, no code read, no log read.
