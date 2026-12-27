# CHANGES rev5 -> rev6 (followup-live A+)

Source: `REV5-CHECK.md` (FREEZABLE WITH FIXES). Line refs are to `PREREGISTER-followup-live.rev6.md`. Nothing outside
these rows changed (`diff` rev5 rev6: 17 hunks, all listed). No code claim, model call, API call or log read.

| finding | what changed | section / line |
|---|---|---|
| I1 violation with < 6 qualifying read as INCONCLUSIVE | 5.10 rule's last sentence replaced: "Any NEW shown-Live qualifying callback → FAIL, whatever the count. With none, fewer than 6 … → INCONCLUSIVE"; outcome cell "Any violation → FAIL; 0 violations and < 6 qualifying → INCONCLUSIVE"; ladder "5.10 with 0 violations and < 6 qualifying"; summary note | 5.10 :237; ladder :278; 0 :32-34 |
| I2 appended answers ambiguous | "NEW shown Live on qualifying callbacks, appended included, on the shown reading" | 5.10 :237; 0 :32-34 |
| I3 deep follow-up with a pipeline parent unbarred | Qualifying set adds every fu32-deep item at depth ≥ 2 whose immediately previous item was NOT shown Live, unappended, in that run; 5.11 adds "parent shown Live yes/no" per depth; residual sentence in 8; qualifying count reported split (labelled callbacks vs deep-parent items) | 5.10 :237; 5.11 :238; 8 :377-378; 0 :32-34 |
| I4 5.10 scorer uncalibrated | P2 gains the 5 synthetic known-answer cases exactly as listed; kill column adds "the 5.10 scorer misses any of its 5 known answers" (so the calibration has a consequence) | P2 :291 |
| m1 floor met by non-scenario callbacks | 5.10 report: per qualifying callback, whether its P\* was shown Live, unappended, not row 6; 8: the floor counts callbacks whether or not their P\* was a clean Live step. Alternative (clean-P\* only) NOT applied: section 14 | 5.10 :237; 8 :376-377; 14 :470-472 |
| m2 P8 "root not held" self-contradictory | Now "control answer contains A's keyword AND late answer lacks B's keyword or is hard/empty" | P8 :295 |
| m3 P8 keyword uncalibrated | Keyword rule added (not substring/derivable/common association; unrelated A/B keywords; A's keyword in late answer = not held) | P8 :295 |
| m4 "either labeller" with one labeller | "the labeller or the author". (:162's "P6 labellers" plural left as is: not named by the finding) | 3 :173 |
| m5 P6 order of operations | Order author → seeded interleaving (author's CB/referent classes) → blind labelling → SAPI render → sha freeze; reseed on unsatisfiable constraints (seed + attempts recorded); item-set rewrite redoes interleaving and labels | P6 :292 |
| m6 stale run lengths | P8 kill "over ~111 min"; 8 "~222 min per night"; 4.3 and 10 add "runs are ~111 min, 23% longer than R3's ~90 min (~222 min per night)" | P8 :295; 8 :361; 4.3 :208-209; 10 :405 |
| m7 down intervals / earlier session | 5.10: items overlapping a down interval excluded and reported; a referent in an earlier session counts and is reported as such | 5.10 :237 |
| m8 cosmetic line width | Rewrapped former :7, :105, :255 (no content change) | header :10-11; 1.3 :111-112; 5.9 (ii)/(iii) :264-265 |
| m9 count, phrasing, depth > 5 | 8: "about 8 (4 CB × 2 NEW reps); continuity callbacks qualify only when their EASY referent was not shown Live", plus the power figures (34% / 57% / 90% at p = 0.05 / 0.10 / 0.25); 3: 4 CBs use 4 different back-reference forms; 10: depth > 5 not exercised, a D6 adds 6 items (24 turns) | 3 :166-167; 8 :373-376; 10 :405-407 |
| Task: header, change log, open points | Revision 6 header (notes REV5-CHECK's advised scoped re-check of I1-I4); section 13 change log; section 14 "Open for the user": depth > 5, 5.10 power (~8 trials), m1 alternative, I3 deep-parent items counting toward the floor of 6, run length vs R3 | :1-6; 13 :452-462; 14 :464-477 |
