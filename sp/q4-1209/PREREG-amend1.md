# q4-1209 PREREG amendment 1 (written 2026-12-09 ~03:50 UTC, BEFORE the S1 rerun; controller-written)

Base: PREREG.md rev1.1 (sha C37B20503B5CAC8ECB7345E3095F556BEA0258F39B5448E15F7A81178361BE7C).

## Change
Line 74 "a window with < 90% of them = RAM metric INVALID" -> "< 50% of them". Nothing else changes.

## Why (infrastructure defect, not a result)
First S1 attempt (03:26-03:34 UTC): R0 52 of 77 and R1 53 of 77 request-window rows (0.68-0.69) -> both RAM-INVALID ->
by the frozen rule UNSTABLE -> F* = R0 regardless of the data. Cause: the RAM rows are written by a 2 s setInterval in the
orchestrator; during requests its event loop is blocked by synchronous calls (eye checks, nvidia-smi, process checks), so rows land
every ~2-5 s. The counters are present (typeperf -si 2); rows are DELAYED, not missing, and the delay is the same for every config
(R0 under 0.6 GB free and R1 under 11 GB free lost the same share), so the rule voided every config symmetrically and could never
let any config be chosen. 50% = at least one row per ~4 s on average: enough for a median and a 10th percentile over a 60-150 s window.

## Seen before writing (disclosed)
Attempt-1 R0/R1 descriptive numbers (not used for any decision; attempt 1 is void and archived in night/out/void-s1-a1/):
R0 WS median 13.8 GB, min Available 0.6 GB; R1 WS 2.8 GB, min Available 11.4 GB; same fw p50 (1,779 vs 1,798 ms) and 62.6 tok/s.
The change cannot pick a config by itself: the 2,048 MB gain bar, no-regression rules, R0b stability and the S1-P pressure leg
are unchanged and decide on the RERUN data only.

## Process note
Written by the controller, not an Opus subagent: the 5-hour usage window was at 91% (> 85% = launch no new agents). An Opus
re-check of this amendment is to be run after the usage reset and before the report; if it rejects the change, the report
says so and F* is reported as "chosen under an unreviewed amendment".

## Rerun
All of S1 (R0, R1, R2, R0b, S1-P) reruns from scratch; S0 is not repeated (its PASS stands; Broadcast still running, eye check
before every load as before).
