# S2Q05F reversal (flight-eq 2026-10-06), diagnosed 2026-10-26 on the hour's own captured bytes

Front leg 3.5-lite HIGH twins: block 0/5 acceptable, no-block 4/5 (the only item against the block; it alone holds 3a at +3 < +4).

- The block is right: it carries the parent S2Q05 (a coding task: greedy select_context with budget, dedupe ids,
  **at most two chunks per document**). Referent check 5b also read RIGHT.
- Block arm, 5 of 5: the counterexample is built from "the top three chunks all from the same section/document"
  (r1-r4) — which the parent's own two-per-document cap makes impossible; r5 cites the cap but is still weak.
  Grader reason (captured-high): "Example of twenty chunks from one document ignores the two-per-document cap
  already in the policy."
- No-block arm: the model cannot see the policy, so it builds generic redundancy examples (division A/B/C, health vs
  retirement) that do not break any stated rule -> acceptable.
- Cause: MODEL behaviour (3.5-lite builds the stereotyped "same-document" counterexample and ignores a constraint it
  was given), exposed BY the block. Not a pipeline or block-selection defect. Replay 2026-10-04 had S2Q05F at 0/0
  front both arms, so the item is unstable either way.
- Side check: r5 raw carries a stray `__ANS__`; unknownMarkerFilter strips it (test exists); 0 app logs show it.

Implication for the ONE re-fly (same bars, a second INCONCLUSIVE = FAIL): S2Q05F is systematic with the block
(0/5), so the re-fly's 3a rests on the other three items gaining >= +4 net of it (they gave +7 of 15 last time).
A framing change (e.g. "keep any constraints the earlier question states") is a design change -> its own
pre-registered replay on captured prompts before any flight. User decision.

CORRECTION 2026-10-27 ~00:10 (A8-RECHECK F8): "Replay 2026-10-04 had S2Q05F at 0/0 front both arms" holds for s50m only. In s50l the same block bytes read 3/5 with the block vs 1/5 without. So S2Q05F is unstable across sources, not systematically broken by the block; the 0/5 vs 4/5 is the flight-eq hour's reading.
