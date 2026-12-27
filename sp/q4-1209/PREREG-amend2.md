# q4-1209 PREREG amendment 2 (2026-12-09 ~06:20 UTC, before the affected units rerun; controller-written)

## Defect
From 05:35 UTC every S3 unit was refused before its load with "eye-contact effect state unknown". Eye contact was ON throughout:
Broadcast's core log writes an EffectCombinationUpdate line only on a state change; the last one was 06:37 local (count=1 EC:1, on).
env-q4 effectState read only the last 400 KB of that log; by 08:33 local the log was ~1 MB, the line fell out of the window -> 'unknown'.
Calibration on the real log cut at 08:33 local: 400 KB tail -> 'unknown'; whole log -> 'on'. Camera reader frames were flowing (28 fps).

## Change
1. effectState reads the whole core log (cap 64 MB) instead of a 400 KB tail. Nothing else in the eye rule changes.
2. The 11 units refused by this defect (g2/g3 full1-2, q38-full2, q38/g2/g3 fu3-4) never loaded a model and produced no answers; they
   are VOID (archived night/out/void-eye-a1/), not INCONCLUSIVE, and run fresh. No result was seen for them.
3. The partial export + grading started on 7 complete runs (no verdict was produced: usage limit) is archived (night/void-grade-a1/);
   S4 restarts once S3 is complete.

## Process note
Controller-written after the usage reset; an Opus re-check of amend1 + amend2 is to run before the report.
