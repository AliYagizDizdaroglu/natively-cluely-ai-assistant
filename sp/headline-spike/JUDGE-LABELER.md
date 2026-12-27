# Judge: labeler cues (headline spike)

Source: `labeler.json` (15 items). Judged from question + cues; the answer was used only to check faithfulness. Word counts exclude the `n| ` prefix; a hyphenated word counts once.

| # | id (path) | covers | useful | faithful | glance (words) | note |
|---|---|---|---|---|---|---|
| 1 | RH01 (pipeline) | YES | YES | YES | OK (10; 5+5) | both "each" parts with examples; both lines at the 5-word cap |
| 2 | RH03 (pipeline) | YES | YES | YES | OK (12) | baseline → PSI/KS → alerts/retrain; omits "log production distributions" (minor) |
| 3 | RH04 (pipeline) | YES | PARTIAL | YES | OK (7) | the "why Airflow" cue "Deterministic execution roadmap" is a vague label: no dependency ordering, retries, parallelism. Slowest item: 5298 ms |
| 4 | RH07 (pipeline) | PARTIAL | PARTIAL | YES | OK (13) | 3 parts. The CPU cue gives the fix ("Offload heavy CPU work"), not what happens (it also blocks the loop). "Halts entire event loop" doesn't say it's the blocking client |
| 5 | EF01 (pipeline) | YES | YES | YES | OK (4) | unlabeled pair; relies on order image → container |
| 6 | EF03 (pipeline) | YES | YES | YES | OK (6) | |
| 7 | RE01 (pipeline) | YES | YES | YES | OK (15; 5+5+5) | at both caps; unlabeled pair (no "lists/dicts" vs "strings/tuples"), relies on order |
| 8 | RE02 (pipeline) | YES | YES | YES | OK (7) | |
| 9 | RE02 (live) | YES | YES | YES | OK (7) | |
| 10 | RE05 (live) | YES | YES | YES | OK (11) | |
| 11 | RE08 (live) | YES | YES | YES | OK (10; 5+5) | both lines at the cap |
| 12 | RE10 (live) | YES | YES | YES | OK (2) | |
| 13 | RE13 (live) | YES | YES | YES | OK (7) | unlabeled pair; relies on order data → concept |
| 14 | RE16 (live) | YES | YES | YES | OK (10) | |
| 15 | RE20 (live) | YES | YES | YES | OK (6) | unlabeled pair; relies on order 400 → 500 |

## Summary

| column | YES / OK | PARTIAL | NO / LONG |
|---|---|---|---|
| covers | 14 | 1 (RH07) | 0 |
| useful | 13 | 2 (RH04, RH07) | 0 |
| faithful | 15 | — | 0 |
| glance | 15 OK | — | 0 LONG |

**All four (YES/YES/YES/OK): 13/15** — every item except RH04 and RH07. Headline baseline: 4/15 answered and glanceable, 9/15 answered alone.

**Verdict:** better than the headline for glance-and-get-it. Cues carry one line per part, so multi-part questions the headline failed (RH01 "each", RE08/RE20 comparisons, RE16 trade-off) now fit in ≤15 words with no unfaithful cue. What still fails: the hardest multi-part item (RH07), where a cue gives the remedy instead of the asked-for effect, and "why" parts that compress to an abstract label (RH04). Comparison cues never name their subject (EF01, RE01, RE13, RE20), so they work only if the candidate maps them to the question in order.

**Not shown:** n=15, one unblinded judge (not the grader that scored the headline, so the 13 vs 4 gap is indicative, not a measured delta). Only ~3 items are true 3-part questions. Latency spread: 547–5298 ms (RH04 is an outlier). 4 items sit exactly at the 5-word line cap, so a slightly wordier model would push them to LONG. The overlay was not rendered and nothing was timed against a real ~2 s glance.
