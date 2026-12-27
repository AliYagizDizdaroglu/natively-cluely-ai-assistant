# diag38 re-review (Opus): fixes to B1, I1, I2, M1, M2

**Verdict: CHANGES.** All five prior findings are fixed as stated. Two new Important findings both come from the same gap. Of the 5 selected items, only RH19 can return a pipeline-or-ceiling verdict. The bare-sourced items are read with the plain table, so their rows can mislabel. The flight's other in-app weak answer, RH09, is refused.

No model or network call was made. `--select` and `--plan` were run into the scratchpad, and no `selection.json` was written in `diag38\`. Every probe printed ids, counts and scores only.

## Re-run
- `node cal-diag38.mjs`: CAL OK, 193/193. `node cal-launch-grader-diag38.mjs`: CAL OK, 75/75.
- `node mutants-diag38.mjs`: 60 of 60 killed. It ran in `diag38\` and left no files behind.
- `--select` on r1 matches the claim:
  - 5 of 8 candidates selected: `RH19(inapp) RE06(live, B-only, S:acceptable) RH08(live, S:acceptable) RH07(bare) RH12(bare)`.
  - Refused as mis-keyed: `RH09 RH18`. No capture: `RE18`.
  - 17 mis-keyed ids. 17 captured-high verdicts dropped. 0 cut by the cap.
- `--plan`: 9 of 20 requests. "nothing was called".
- `--quota`: 0 starts and 0 3.8 Flash lines since 07:00Z, coverage yes. It refuses without `--confirm-quota-clean`, as designed.

## Prior findings
| Finding | Status | Evidence |
|--|--|--|
| B1 | FIXED | See the notes below the table. |
| I1 | FIXED | `diag38.mjs:129` sorts by source, then tier, then score, then roster order. |
| I2 | FIXED for Live | `diag38.mjs:286-290`. An acceptable S gives a fixed label, and a B-only item reads on B alone. |
| M1 | FIXED | `START_NEED=3` and `MAX_ITEMS=9` (`diag38.mjs:28-29`). The loop's `needOf` is the pending requests + 1 (`diag38.mjs:458`). |
| M2 | FIXED | `quotaReading` and `quotaProblems` (`diag38.mjs:214-248`) run before any write (`diag38.mjs:418-421`). |

B1 details:
- `captureMatch` (`diag38.mjs:85-95`) is checked in both `--select` and `loadPlan` (`diag38.mjs:339-340`).
- The calibration cases are right: RH04 scores 0.00 and fails, RH08 and RE01 score 1.00 and pass.
- The gap is real: the valid ids score 0.75 to 1.00, the mis-keyed ids 0.00 to 0.50.

## New findings

### IMPORTANT N1: bare-sourced items are read with the plain table, the same mislabel as I2 (`diag38.mjs:286`)
- `reading()` special-cases only `src === 'live'`. RH07 and RH12 have `src=bare`, and in both the answer actually shown was acceptable:
  - RH07: Live acc 4/4 and S acc 4/4;
  - RH12: in-app acc 4/4.
- Their only failure is bare 3.5-lite HIGH weak (c=2/4) on a clean prompt.
- So "A wrong, B right" prints **pipeline defect**, and "both right" prints **lite-model ceiling**, about a pipeline that answered acceptably.
- These two items take 4 of the 9 requests.
- **Fix:** for `src=bare`, label the row as "bare-arm weakness; pipeline shown acceptable", or read only B ("3.8 vs lite on the clean prompt"). Alternatively, spend those requests on N2. Add a mutant for this case. Update DESIGN's reading section.

### IMPORTANT N2: RH09, an in-app weak answer the flight showed, is refused; the table should still report it (`diag38.mjs:133`)
- RH09 is in-app weak (c=3/4) with a top source rank. Its captured-high c0 is correctly dropped.
- It is refused because its capture is mis-keyed: it holds RH10's turn.
- Its own capture does not exist. The run window (00:01:34 to 00:24:28Z) has 44 `verbal-prompts.log` records, and none matches RH09 at 0.70 or above.
- So no A can exist. B-only, however, is allowed only for Live items.
- Net effect: the flight's weak answers are RH19, RH09, RH08 and RE06.
  - RH19 gets an A/B verdict.
  - RH08 and RE06 collapse to "pipeline S acceptable".
  - RH09 gets nothing.
- **Fix:** make an in-app item with no valid capture B-only, with its own reading ("in-app weak; no capture; 3.8 on the clean prompt right/wrong"). At minimum, have `--read` say "RH09 in-app weak: not diagnosable (no capture)".

### MINOR N3: `--plan` and `--read` do not report refused and skipped ids (`diag38.mjs:402-408`, `486-503`)
- `RH09`, `RH18` and `RE18`, with their reasons, appear only in the `--select` stdout and in `selection.json` (`refusedMisKeyed`, `skippedNoPrompt`).
- The final table, the thing the user reads, omits them.
- **Fix:** print `sel.refusedMisKeyed`, `sel.skippedNoPrompt` and `sel.cappedOut` with their best source in `--read`.

### MINOR N4: the RE06 B-only template is leak-free but not the same as RE06's own context (`diag38.mjs:320-326`)
- Leak checks pass, computed ids-only:
  - the intent and USER QUESTION blocks are removed (0 left);
  - 0 of RE01's question 6-shingles remain;
  - 1 of 142 RE01-transcript shingles survives, after CONTEXT. It is the `[INTERVIEWER]:` label running into the roster line, and RH08 and RH07 show the same 1 in their own Bs;
  - the system prompt is identical.
- The fairness gap: the CONTEXT block is chosen per turn (39 distinct blocks over 42 captures, with chunk order varying). RE06's B therefore carries RE01's CONTEXT (3489 chars), not RE06's.
- RE06's true capture exists in `prompts.json` under **RH04's key**: it matches RE06 at 1.00 and `buildB` succeeds.
- **Fix, optional:** re-pair by content. Use the capture whose last interviewer line matches the id, wherever it is keyed. That gives RE06 a real A and its own CONTEXT. It also recovers RH18 (EF07 slot) and RE18 (RH18 slot).
  - DESIGN `:49-50` should say that the donor's CONTEXT is not this item's.
  - Because RE06's S is acceptable, its reading is unaffected either way.

## Not shown
- The real runner, `claude` and any 3.8 call were not exercised.
- Short roster questions pass the pairing check on few tokens: RH02 has 1 token, and RE11, EF05 and RH14 have 2. None is selected.
- RH09's missing capture is shown only by content match over the run window. Why it is missing (hedge front or another path) was not traced.
