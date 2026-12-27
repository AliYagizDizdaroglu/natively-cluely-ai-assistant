# REVIEW lv-1205 PREREG (Opus, 2026-12-05, lean)

**Verdict: FIX FIRST.** Fairness and the grading plan are sound. Fix items 1-4 (they can change the verdict mechanically); 5-8 are wording.

Checked: b1 in-app answers are 22/47 `gemini-3.8-live` (judge.answeredBy.json), so the captured-high deviation is right. Captured-high
files exist for all three runs (43/44/39); h40d has 1 empty `spoken`. 630 answers / 13 packets is ~48 per grader, inside the
<= ~25 grader-file budget (14), on the frozen s50k rubric. The extractor covers 1011, silence, holding lines and apologies.

1. Section 7, checks 2-3: "> 0.104 -> INCONCLUSIVE" / "cap". d1 (7/43) is ONE observed Qwen control-vs-control gap
   (35 vs 42, overnight 12-04), most likely the same r1/r3 samples this check re-reads. If d1 is the typical gap, a 1x threshold
   fires ~30% of the time per check (~50% for both together), so the run is likely INCONCLUSIVE whatever the result.
   Fix: say that d1 is treated as 1 SD of a one-vs-one difference, and set each check at 2 x 0.104 = 0.21 (fires ~5% by chance).
   Keep the margins in section 6 as they are.
2. Section 7, order: "the first that fires is the verdict" while check 3 is only a cap. As written, an unstable Live run that also
   fails reliability (check 4) is reported INCONCLUSIVE. Fix: run check 4 before check 3. Then make check 3 a cap applied
   after the table: ACCEPTABLE -> INCONCLUSIVE; NOT ACCEPTABLE stays.
3. Holes are only defined for LIVE ("a hole counts as NOT acceptable"; "holes are not sent"). GEM has 1 empty `spoken` (h40d);
   Qwen holes in b1/b10 are not stated. Fix: "A hole in ANY arm (empty/missing `spoken`, Qwen `errors`, Live no-answer)
   = not acceptable for that arm. 'No audio' (harness failure, not Live's fault) = the item is excluded from ALL arms (paired)
   and does not count toward checks 4 or 'Early stop'." List the counts of excluded items per arm in the report.
4. Section 3, "one transport retry per chain". It does not say which answers count when a chain is retried after a 1011
   mid-chain. Fix: "A retry replays the whole chain from the parent in a new session. Only the retry's answers count. A chain
   that fails twice = every scored item in it is a LIVE hole. Each 1011 is still counted in reliability."
5. Section 3, "first post-question turn of >= 25 words". Premature output is not defined against this. Fix: "A turn that starts
   before the clip ends is never the answer (it is logged as premature). The answer is the first >= 25-word turn that starts after
   the clip ends. If the only substantive turn was premature, the item is a hole."
6. Section 3, "or a system-error message". Say it explicitly: an extracted system-error apology = hole (not sent to the grader),
   the same as section 5's `answered` test. Today only section 5 implies it.
7. Section 2, "the app's Gemini answerer". The app's default is the 3.5-lite front + 3.1-lite back hedge; b1 in-app = 10 3.5-lite
   / 15 3.1-lite. GEM is the front model only. Add a line in section 8: "GEM = the hedge front model (3.5-lite HIGH) alone, not
   the hedge mix."
8. Section 8: add "Transcript vs speech: the grader reads outputAudioTranscription, and the user hears the audio. ASR errors in the
   transcription can lower LIVE's score (bias against Live), and ignoring them makes the comparison text-only."

Not covered by this review: the harness code, the actual packet sizes after chain packing (long s50m chains x 5 arms could
push one packet well above 48), and whether b1/b10 carry the same captured prompt as captured-high for every item.
