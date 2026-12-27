# q4-1209 PREREG amendment 3 (2026-12-09 ~06:45 UTC, before the S5 tally; controller-written, from REVIEW-amend.md)

## Defect
A G run's VRAM peak is max(gpu samples since the run's startedAtMs). The previous arm's model (llama-server or Ollama) is still
unloading at that moment, so a run that follows a bigger arm inherits that arm's peak: g2-fu2 reports 15,326 MiB (g3's level); its own
peak after the handoff is 14,482. This can only inflate a peak, it can flip "fit held"/"fit marginal", and it hits whichever arm runs
after a bigger one (g2 after g3 in the interleave).

## Change
For every G run (all passes, both arms), the tally RECOMPUTES the peak from out/gpu.jsonl:
- window = [startedAtMs, endedAtMs] of the run's complete attempt;
- own peak = max memMB over samples in the window AFTER the first sample with memMB <= S0 baselineMiB + 1,024 (previous model gone);
- if no such sample exists in the window, the run's peak is the old full-window peak and the run is flagged "handoff not seen" (reported).
The runtime header.gpuPeakMiB / header.peakOver are printed beside it for audit, not used. Gate peaks are unchanged (gates load from idle).
Rules using the peak (ineligible > 15,360 MiB; "fit marginal" < 512 MiB headroom) are unchanged.

## Seen before writing
Only g2-fu2's two numbers above (from the review). No grading verdicts exist yet.
