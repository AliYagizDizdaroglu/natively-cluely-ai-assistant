SPEC: PASS
QUALITY: APPROVE

# Task 2 review — the pure core (d32cc75 on build/earlier-question, parent 5c6394b)

Reviewer: Opus, 2026-10-05. WT read only; all scratch work under `B\review2\` (bundles, differential, mirror).

## Verdict basis (what was run)

- **Plan conformance:** `electron/llm/earlierQuestion.ts` and `earlierQuestion.test.ts` are byte-identical to the plan's Task 2 code blocks (LF, no BOM; 7352 / 19878 chars; `review2\extract.mjs`). The commit touches only these 2 files (+287 lines). The message matches the plan and carries the attribution trailer. Nothing beyond Task 2 is in it. The WT's later untracked/modified files (`earlierQuestion.parity.test.ts`, `SessionTracker.ts`, `SessionTracker.askedQuestions.test.ts`) belong to Tasks 3–4 in flight and are not in d32cc75.
- **Tests:** 52/52 green, rerun by me from `eq-tmp` with the prescribed command.
- **Reference suite run against the app:** `earlierQuestion.ref.test.mjs` run with `EQ_REF` pointed at the esbuild bundle of the WT's TS (`app-as-ref.mjs`: the app's exports plus the app's gate and sameAnchor; only `insertBlock` comes from the design-2 reference, because it is not Task 2's) gives **47/47 passed**. The reference alone also gives 47/47.
- **Differential vs `earlierQuestion.ref.mjs`** (`review2\diff.mjs`, 20,000 generated inputs drawn from scenario50, invented sentences, blank/null/non-string values, turn ids including 0 and null, ledgers 0–4 deep with bad entries, prompt lines made of the parent, its fragments, null or other text, and long texts with emoji and line breaks):
  - **0 diffs** on `buildEarlierQuestion`, `recordAsked` (value and same-reference), `clip`, `formatBlock`, `sameAnchor`, the clip boundaries 440–470 (ASCII, spaces, surrogate pairs) and the five constants.
  - Every `why` was reached: '' 1560, no-question 3404, no-cue 5120, no-turn 4224, supersede 1742, parent-in-prompt 1662, no-parent 1280, off 860, error 117, parent-in-pinned 31.
- **interviewerLinesBefore vs the replay's derivation** (`gate-report-turn.mjs:128–132`): 50,000 generated transcripts (roles, blank, `\r`, U+2028, lowercase prefix, empty captures, "0"), **0 diffs**.
- **Calibration (rule 8)** of the differentials (`calib.mjs`):
  - `!turnId` → 1886 diffs.
  - `CLIP_TAIL` 300 → 737 clip diffs.
  - Pinned-containment check removed → 31 diffs.
  - `if (m)` → 3448 line diffs.
- **Spec constants verbatim:** `LEDGER_DEPTH` 3, `PARENT_MAX_CHARS` 450, clip 150 + U+2026 + 299, `LABEL` = the spec §3.4 string (125 chars, equal to the reference), `turnId == null` (so 0 is a turn), `supersede` → '' before the cue check.
- **Flag:** unset, '' and '0' are off; '1' is on; anything else throws naming `NATIVELY_EARLIER_QUESTION`. `describeEarlierQuestionAtStartup` refuses '1' together with `NATIVELY_FOLLOWUP_PARENT=1`. The parsing mirrors `followUpParent.ts:8–13` exactly.
- **Type-check:** the implementer's evidence shows root tsc at 0 lines and the electron list equal to the six-error baseline. I did not rerun tsc.

## Coverage: §3.6 rows and Review Focus

The pure §3.6 rows each have a test that fails when the behaviour breaks: flag off, ledger empty, settled null/blank, parent in prompt, parent contained in the pinned line, re-ask, quick follow-up and its 90 s control (plus no-dedup), supersede continuation, two-in-one-turn and its control, R21 ×2, answer-now remove-and-push, double dispatch, chip/answer-now/manual with turnId null, suggest/off, never-dispatched, late echo at 61 s and 76 s, aborted parent recorded, >450 clip, sparsify fragment, exception → error, junk flag / both flags. The non-pure rows (coding framing, ledger-write exception, hedge, reset) are owned by Tasks 4–6.

I ran a mutation pass on the committed test, unchanged, in a mirror (`mut-vitest.mjs`; control 52/52). These mutants are **caught**:
- parent = oldest entry (4 failed)
- supersede check removed (3)
- prompt check by exact equality instead of sameAnchor (2)
- junk flag = off (2)
- `recordAsked` with a truthy turnId (1, Review Focus 1)
- no-turn drops its cue (1)
- ellipsis → `...` (2)
- blank-parent check weakened (1)

The implementer's 4 mutants were also caught (evidence files).

- **Review Focus 1** (turnId 0): covered on both the build side and the remove-and-push side.
- **Review Focus 5** (interviewerLinesBefore): covered.
- **Review Focus 2:** only partly covered (see m2).

## Findings

None Critical, none Important. All Minors are test-strength gaps in the plan-authored test. The code is equal to the reference on every input tried. None blocks; they are cheap to add when the file is next touched.

1. **Minor — `electron/llm/earlierQuestion.test.ts:125` (label test).** The always-run suite pins `LABEL` only by length 125 and three substrings. A same-length wording change survives: the mutant "INTERVIEWER JUST SAID" → "INTERVIEWER JUST HEAR" passes 52/52. Every `block(...)` expectation is built from the exported `LABEL` itself. The literal is pinned only by Task 3's parity test and Task 9's dist script, and both are local-only (Task 3's test SKIPS when the fixtures are absent). The label is one of the two variables the replay measured. **Fix:** add `expect(LABEL).toBe('EARLIER QUESTION (asked earlier; context only, do not answer it again; answer only the question under INTERVIEWER JUST SAID):')`.
2. **Minor — `earlierQuestion.test.ts:68` (Review Focus 2, "the ledger stores it as dispatched").** No test writes a line-break text through `recordAsked`. The mutant "recordAsked stores whitespace-collapsed text" passes 52/52. The block output does not change, because `clip` collapses anyway, so the cost is audit/diag fidelity only. **Fix:** give the "parent with a line break" row a `ledgerWrite` whose `text` holds `\n` and whose `after` keeps it byte for byte.
3. **Minor — `electron/llm/earlierQuestion.ts:54` and `:113` (pinned-containment details).** Three mutants survive 52/52:
   - `norm` without `toLowerCase`
   - `norm` without whitespace collapse
   - `np.length >= 3` → `>= 0`

   No row has a pinned line that holds its parent in different case or spacing, or a 1–2 char parent. Today's code equals the reference (differential, 0 diffs), so this is regression protection only. The local parity fixtures may or may not exercise it. **Fix (optional):** one row with the parent in lowercase plus a line break inside the pinned text → `parent-in-pinned`, and one 2-char parent contained in the question → a block, not `parent-in-pinned`.
4. **Note, no action — `earlierQuestion.ts:25`.** `.trim()` makes `' 1 '` on and `'  '` off rather than throwing. This is a reading of "anything else throws" that the spec does not spell out, and the test does not pin it (the trim-removed mutant survives). It is deliberate parity with `followUpParentEnabled`, so leave it.
5. **Note, no action — `earlierQuestion.ts:103`.** The app destructures inside `try`, so `buildEarlierQuestion(null | undefined)` returns `why: 'error'`. The reference destructures in its parameter list and throws a TypeError. This is outside both modules' typed input domain and matches the interface's "never throws". It is a safe divergence and does not affect parity on valid inputs.
6. **Note, no action.** `clip` slices UTF-16 code units. The plan's "not fixed by design" item applies, and the reference does the same (the differential's surrogate boundary cases are equal).

## Not shown

- Byte parity on the 126 captured fixture entries is not checked here; that is Task 3's job, which is local-only.
- tsc was not rerun by me.
- The differential's input generator is mine. It reached `parent-in-pinned` only 31 times and never fed a pinned line whose parent differs only in case or spacing, so finding 3's branches are equal by code reading, not by an exercised diff.
- Nothing integration-level is exercised here (ledger in SessionTracker, the diag line, placement, overlapping calls: Tasks 4–7).
