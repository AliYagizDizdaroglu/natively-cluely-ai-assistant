# CHANGES r1 (2026-12-15): PREREG rev0 -> rev1 after REVIEW-prereg.md
rev0 kept as PREREG.r0.md (sha256 C2A3AA00...0174D). Full finding -> change map: the "Revision r1" section at the end of PREREG.md.
Nothing run: one read-only string count in the GGUF header, offline arithmetic on q4-1214 A8's tally (numbers only).

## Blocking (3 of 3 fixed)
- **1 cap binding:** P4 needs a binding proof (>= 2 of 5 prompts where the uncapped reference would exceed N), a per-record mechanism
  proof (S/C/A), and a cap-less mutant that must fail. Unproven N = arm dropped; non-binding N = "redundant", dropped.
- **2 RH ceiling:** baseline taken from the lab: A8 Qwen4 OFF RH 38/45 = 0.84 (cue-moved, as here), pooled 0.80. New CEILING label =
  n_c - A_OFFa,c < B_c (measured OFF-a). CEILING read by paired repair - break (LEAD at >= 2, null ~0.06-0.07). P(RH CEILING) 0.27-0.45.
  Calibration fixed (the "+4 of 18" was impossible; a true +3 from 0.75 passes with P 0.59).
- **3 Z null:** per-id Z fails an OFF-equal arm with P ~0.71 at A8's 2.9% wrong rate, so Z is now a count rule (max of the OFF arms
  + 1 per class, + 2 over 44; null failure 0.01-0.05). UNSAFE from g1 only; g2 Z gates CANDIDATE. Null check in the tally; C11 cases.

## Should-fix (10 of 10 fixed)
- 4 cue files: 8 + 3 files of 23, one copy per id; 24 launches.
- 5 G2: committed - ours + max(ours + 1,024, 18,400); Phase-0 growth > 2,048 MB raises the 18,400.
- 6 OFF-b independence: P12 (texts differ on >= 4 of 5), pre-registered random-seed fallback.
- 7 deadline event: t_content (first content delta) for S-H2; fw stays for S-H1/S-E.
- 8 60 s cap: grade text released by 60 s (`cut60`), cut60-as-hole as sensitivity.
- 9 heat: hot projection on both sides; CANDIDATE-COOL-ONLY.
- 10 refusals: match the template's exception text, not the HTTP status.
- 11 leaks: deciding head-span check; the anywhere-overlap is reported only.
- 12 router label in an outage: caveat in section 8 and section 13.
- 13 switch penalty: penalty_OFF and penalty_LOW, read on t_any.

## Nits (4 of 4 addressed)
- 14 unknown markers counted (filter not added: it would change the frozen chain).
- 15 cold load (P13), Q8-at-LOW in not-shown, user-visible wait 6 s + fw.
- 16 rotation step 3; predecessors stay fixed under any cyclic shift, so heat-carryover reports are added.
- 17 EF reported, not labelled, below 6 completed ids.

## Rejected or changed from the review's text
- 2: the "K+W reversed" ceiling reading is the gain rule again (A + K + W + H = n) and cannot fire at the ceiling; replaced by repair - break.
- 3: the count rule is primary from the start, not a fallback, because the offline null already fails the per-id form.
- 6: the seed fallback is pre-registered now instead of "amend first".
- 9: the hot projection is applied to OFF-a too (hot vs hot), not to X alone.
- 11: an 8-word overlap anywhere would flag normal answers (thinking drafts them), so it is reported, not decided on.
- 16: step 3 fixes parity but not predecessors (the review implied both).
