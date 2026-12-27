# SPEC-REVIEW-1: answer-first openings

- Reviewer: Opus (fresh, not the author), 2026-10-12. Budget-tight review: 6 tool calls. No model calls, no .env, no interview text.
- Read: SPEC-answer-first.md; USER-RULINGS.md items 3, 6, 8, 9; AMENDMENT-A1 bars; score-bench.r3.FINAL.txt; SPEC-bundle-1.md §R1–R4; MAIN prompts.ts (CUE_RULE L230–241, SPOKEN_LENGTH_AND_DEPTH L280–300, VERBAL_TYPED_PROMPT rule 6 L2417, invariant L2444); routerInstruction.ts.
- Not read: common.mjs pins, score-bench.mjs/build-arms.mjs internals, the b1t*.json runs, the typed-chat routing code.

**Verdict: CHANGES.** The design is sound in shape (no length number, BLOCK_B untouched, Live gated by a replay, B0 re-run). Seven required items, the first one a direct prompt conflict.

## Required

**R1. The pipeline paragraph contradicts `[CUES FIRST]` on every cue id.** `CUE_RULE` (prompts.ts L232–233) says "Before the spoken answer, output a cue block". The new paragraph says "Your first sentence is the answer itself". On the 20 cue ids both instructions claim the opening. Likely outcomes: the cue block is dropped, or moved after the answer (the inverse of the d83fdfe shape).
- Fix the wording: "The first sentence **of your spoken answer**…", and say that any cue block required elsewhere still comes first.
- C2 counts cue blocks. It does **not** check where they sit, so the spec's claim that C2 "guards the d83fdfe offers-before-answer shape" is wrong. Add a position bar: in every T reply, the cue block (when present) comes before the spoken answer, and the spoken answer is non-empty after the BUILT filter chain (stripCueBlock / verbalStreamFilter). Count 0 failures per rep.

**R2. The pipeline wording brings back #6's question-class words, but §0 says it does not.** "the command, the choice, the number, the name, or the yes or no" is almost exactly #6's trigger list ("yes/no, a choice, a name, a number"). It also adds content to the opener ("together with the key reason").
- Either drop the list and use the same neutral wording as §1.2 Live (which also means the pipeline and Live test one wording, not two), or keep the list and correct §0, which says "Trigger: none".
- With the list kept, the risk of length bleed is the same as #6's. L1b measures it, but there is **no bar on SH (short) ids**. That set is where #6 changed behaviour, so a shortening of SH answers would show only as a reported number. Add an SH word-change bar or state why there is none.

**R3. The metric is not yet deterministic, and its calibration has no pass/fail criterion.**
- Pin the stopword list (file + sha) and the first-sentence splitter exactly. Does "followed by a space" apply to `.?!;:` too? How are "e.g.", "v1.2" and `HEAD~1.` handled? Pin the text RL runs on: the spoken answer after the built filter chain, with the cue block and `__MORE__` block stripped (see R1).
- "If calibration fails" is undefined. Set numbers before any data: mutant recall ≥ 95% (stated), the user's 2 sentences right (stated), **and a false-positive ceiling on control, e.g. hand-confirmed false flags ≤ 2 of 126**. Without that ceiling, a metric that flags technical-term echoes passes calibration and later reads as an "effect".
- Fix the mutant prepend templates (≥ 2 shapes: "To <question verb phrase>, you can…" and a paraphrase that shares exactly 4 words). A verbatim question prepended trivially trips (a) and proves only the easy case.

**R4. The effect bars cannot fail informatively at low counts, and Live has no gate.**
- The pipeline gate is "C RL < 3 of 126 → skip". 3 has no source. At C = 3, AF-P (T ≤ ½C, so T ≤ 1) is noise.
- Live has **no gate**: if B0's EASY RL is 0–2 of ~40, AF-L is meaningless. That is possible, because the INSTRUCTION already says "Open with substance".
- Define one rule for both steps, before data, for example: "effect bars apply only if baseline RL ≥ N (sourced). Otherwise → NO-DEFECT, report it, and do not ship that path's change."

**R5. The latency bar compares against a C from another day.** C is the reused 10-08 round-3 run. Round 3 itself shows a TTFT p50 swing of 3425 → 2879.5 ms between arms on one day. Latency is one of the user's two hard conditions ("no latency cost"), and L3 compares T today against C from 10-08 with a ±200 ms tolerance. Re-run C **interleaved** with T for L2/L3 only: 126 more 3.5-lite calls, 0 Claude cost, and the grading still reuses the old C texts. Step 2 already does this (B0 re-run), so step 1 should do the same.

**R6. Q-L is not paired.** B0 and B1 route different item sets to EASY, so "acceptable B1 ≥ B0 − 2" compares counts over different denominators.
- Grade the intersection (EASY in both) for the bar, and report items EASY in only one arm separately.
- New wrong on a B1-only EASY item counts as new wrong.

**R7. The bars need sources and a complete verdict table.**
- R1/R2/R3 here are **looser** than bundle-1's own bars, with no reason given:
  - R1 was B1 ≤ 1 of 27 per rep; now it is B1 ≤ B0, which allows 4.
  - R2 had a floor of ≥ 15 of 20; it is dropped.
  - R2t was +300 ms; it is now max(200, spread).
  - R3 was ≤ 2; it is now max(2, B0-V).
  - Each needs a source, or should be restored. Q-L's "−2" and AF-L's "½" also need a source.
- Add a verdict table per step that covers every case: PASS (all bars) / FAIL (any guard bar: Q*, L*, C2, R1–R4, Q-L) / NO-DEFECT (the gate in R4) / INCONCLUSIVE (guards pass, effect bar misses). For each one, say what ships: nothing, pipeline only, or both. "Any FAIL stops" does not cover an effect-only miss.

## Minor

- **M1. Typed chat is partly measured, not unmeasured.** The bench prompt is `VERBAL_TYPED_PROMPT + CUE_RULE`, and on the 22 no-cue ids T's system bytes are `VERBAL_TYPED_PROMPT` itself. So §5 overstates the gap: what stays unmeasured is typed **input** and the typed path's model or route (the gemini-chat-stream Flash routing). The user asked for "all answers", so do not exclude typed chat. Correct §5 and report the 22-id subset (RL and words) separately.
- **M2. Existing opener rules are not mentioned.** VERBAL_TYPED_PROMPT rule 6 (L2417, "Open with the substance…") and SPOKEN L300 ("still open with substance") already exist, so the pipeline has the same "general prohibition did not work" history as Live. State this. Leaving them alone is right (one variable).
- **M3. Wrong direction in the paragraph text.** "every rule about length and structure **below** still applies": the length rule (L282) is **above** the insertion point. Say "above and below".
- **M4. Placement and the structure rule.** The L270–278 comment says the structure rule's position was measured. The insertion keeps the structure rule last, which is fine; note this in the test pin.
- **M5. Add the user's own question as a probe.** It is the user's own example, so it may be quoted. Add it as a reported-only probe in step 2 (and step 1 as a 43rd, unscored item) so the symptom is observed before the smoke (rule 7).
- **M6. 3.1-lite LOW back leg.** It is unbenched, but it carries the same SPOKEN bytes. Name it in the smoke's per-leg RL report.
- **M7. Cost.**
  - The reset is **today**, Mon 2026-10-12 16:00, and usage is 95% (the spec says 94%).
  - Before the reset, only zero- or near-zero-Claude work: the metric script + calibration on the existing b1t files (deterministic), and the Gemini runs (step 1 T + interleaved C, and later the step 2 replay) if a script runs them unattended.
  - Everything Opus waits until after the reset: spec rev + re-review, the Sonnet implementation + Opus code review, and the 6 + 2 grader sessions plus the hand-check.
  - §4 omits the implementation and orchestration sessions. Add them.
- **M8. The R2 "−3" cushion and n.** With 20 EASY items, R1 "B1 ≤ B0 in each paired rep" fails at the null on any ±1 swing. Give its false-fail rate from the 10-07 B0 rep-to-rep spread, if the record has one.

## Re-check 1 (fresh Opus, 2026-10-12; read rev 2 L1–134 and this file only; no model calls)

**Verdict: CHANGES (one required, one small).** R1–R7 are fixed in the text, not just in the changelog. The verdict table is consistent. The Live routing bar is the open issue.

| Item | Where in rev 2 | Status |
|---|---|---|
| R1 | L43 "first sentence of your spoken answer", cue block first; C3 L89 | fixed |
| R2 | L43/L51 one neutral sentence, no class words, so §0 "none" (L29) is now true; L1c L85 | fixed |
| R3 | L60–68: text, splitter, tokeniser, stopwords, threshold, 2 templates, FP ≤ 2/126 | fixed. Template B (L67) is still near-trivial by construction (a 4-run is exactly rule (a)). Acceptable, because template A carries the real test. |
| R4 | L69 N = 10. The Poisson numbers check out: P(≤5 \| 10) = 0.067 and P(≤2 \| 4) = 0.24. Gates at L73 and L94. | fixed |
| R5 | L74 interleaved C′ | fixed |
| R6 | L105 intersection; a new wrong on a B1-only item counts | fixed |
| R7 | L99–103 match bundle-1's bars; table L109–117 | fixed |
| PASS/FAIL/INCONCLUSIVE/VOID | L109–117 + L92 + L107 | no contradiction. The order is VOID → FAIL → INCONCLUSIVE → PASS. Only "VOID-no-defect" lets step 2 run (L92, L117), and the other VOID causes do not. |

**Required: the Live routing bar is absolute, not relative, so step 2 is VOID before any data (L99, L102, L107, L132).**
- R1 is "≤ 1 of 27 in each rep" for B1, with no control term. R3 is also absolute.
- L107 turns a B0 overrun into VOID. The recorded B0 is 4/27 (10-07), so the expected outcome is VOID however neutral B1 is. Step 2 would spend ~268–315 Live turns (L124) to confirm a number already on record.
- The absolute bar asks "is the router safe", which is a pre-existing question that this change does not alter. The question this spec asks is "does B1 route worse than B0". Only a bar relative to the interleaved B0 answers that.
- Fix, set before any data:
  - **R1′:** pooled over the 2 interleaved reps, B1 HARD→EASY ≤ B0 + 1 of 54, and no single rep B1 > B0 + 1. Sourced as the ±1 noise of M8.
  - **R3′:** B1 ≤ B0 + 1 of 40.
  - Report the absolute values against bundle-1's 1/27 and 2/40. Exceeding them is a router defect noted for the user, not this change's FAIL or VOID.
  - Drop the B0 null-fail VOID (L107) and the residual at L132.
- Soundness: one variable, same window, so day and quota effects cancel. The power is low: at n = 27 × 2 the bar cannot see a +1 shift. Say so in §5.
- The alternative: if the user wants the absolute bar kept, do not run step 2 until the router's own HARD→EASY rate is fixed. Say this in the spec instead of paying for a predictable VOID.

**Small (fix in passing):**
- AF-L (L104) compares RL **counts** over different EASY sets, the same denominator issue as R6. A B1 that routes fewer items EASY lowers its count for free. Use RL on the both-EASY intersection, or a rate.
- AF-P (L79) halves C′, but the gate (L73) measures b1t. If C′ RL comes in under 10, AF-P is in the noise zone that L69 rules out. Add "C′ RL < 10 → VOID-no-defect".
