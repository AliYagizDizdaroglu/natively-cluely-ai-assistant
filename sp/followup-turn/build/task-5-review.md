# Task 5 review — WhatToAnswerLLM takes the block as its own argument (9d4bf6e..3e79152)

SPEC: PASS
QUALITY: APPROVE

Reviewer: Opus, 2026-10-05. Inputs: plan "Global Constraints", "Review Focus", "### Task 5"; task-5-report.md; task-5-package.diff (matches `git diff 9d4bf6e 3e79152`: 3 files, +119, no deletions).

## Spec compliance

| Requirement | Evidence | Result |
|---|---|---|
| 9th positional arg `earlierQuestionBlock?: string` after `onCues` | WhatToAnswerLLM.ts:202-206 | PASS |
| Push after PREVIOUS RESPONSES, before the join; nothing else changes | WhatToAnswerLLM.ts:232-236, the only production hunk (+11 lines incl. 5 comment lines in the signature) | PASS |
| Verbal only (`intentResult?.intent !== 'coding'`), truthiness so `''` = today | WhatToAnswerLLM.ts:234 | PASS |
| Byte rule: flag off / `''` / `undefined` / coding = byte-identical to before | Characterization test GREEN on the unmodified (9d4bf6e) file — re-run independently, see below; empty/undefined and coding tests green | PASS |
| Placement: last context part, immediately before `INTERVIEWER JUST SAID:\n` | `on === insertBlock(off, block)` in 3 shapes; every model call (coding streamChat :291, deep :330, fast :343, catch fallback :352, withVerbalFallback :425) uses the same `fullMessage` | PASS |
| `cleanedTranscript` / `knowledgeQuestion` untouched | block never enters `cleanedTranscript`; :251 reads it unchanged; "transcript not changed" test | PASS |
| Hedge test named "F." (controller ruling; "E." exists at hedgeCues.test.ts:191) | hedgeCues.test.ts:202 | PASS |
| Commit message as planned + attribution line | `git log -1 3e79152`: subject verbatim, body notes the F naming, Co-Authored-By line present | PASS |

## Independent verification (on a `git archive` export of 3e79152 under MAIN\.claude\worktrees\, never WT; export deleted after)

- 3e79152 as committed: earlierQuestion + hedgeCues 17/17; all 9 `WhatToAnswerLLM*.test.ts` files 54/54.
- Electron tsc on the export: exactly the six baseline errors (Compare-Object vs tsc-electron-baseline.txt: no difference). Root tsc not re-run (the export held only electron/; implementer reports 0 lines).
- Pre-change file (9d4bf6e WhatToAnswerLLM.ts) under the new tests: 4 failed (the 3 insertBlock tests + F), 13 passed — the characterization test is GREEN on the unmodified file (ruling satisfied), as are coding / empty / transcript controls.
- Mutants (each restored, restore asserted byte-equal):
  - M2 block pushed above PREVIOUS RESPONSES → only "extraContext non-empty" fails; characterization green.
  - M3 coding check dropped → only "coding framing drops the block" fails.
  - M4 `!== undefined` (empty string pushed) → only "empty or undefined block" fails.
  - M5 `join('\n')` instead of `join('\n\n')` (today's bytes changed) → characterization fails (+2 insertBlock tests): the I4 control detects a flag-off byte change.
  - M6 block placed AFTER the marker (inside the transcript section) → 3 insertBlock tests, "transcript not changed", and F fail.
  - M7 block pushed as the FIRST context part → "non-empty" and "Live texts" fail.

## Findings

Critical: none.

Important: none.

Minor:
- electron/llm/WhatToAnswerLLM.hedgeCues.test.ts:213 — F's placement check (`indexOf('EARLIER QUESTION') < indexOf('INTERVIEWER JUST SAID')`) is weaker than it reads: the LABEL itself contains "INTERVIEWER JUST SAID", so it passes whenever the block precedes the marker and nothing earlier in `contents` holds the phrase. It did catch M6 (block after the marker), so it is not vacuous; the real placement pin is earlierQuestion.test.ts:63/71. Plan-verbatim; no change needed.
- electron/llm/WhatToAnswerLLM.hedgeCues.test.ts:205 — the label is a literal, not `LABEL` imported from `./earlierQuestion`, so F would not notice a LABEL change. Plan-verbatim and F's job is leg equality, not the label; noting only.
- electron/llm/WhatToAnswerLLM.earlierQuestion.test.ts:93 — the comment cites "WhatToAnswerLLM.ts:211-239 at 89c8f53"; the assembly at the true base spans ~216-250 (fullMessage at :248-250). Cosmetic, plan-verbatim.

## Scope

Surgical: production change is the 5-line signature comment+param and the 6-line push block; no reformatting; test files are the planned new file and one appended `it` in the planned file.

## Not shown

- Task 6 does not yet exist at this commit: nothing passes the 9th argument, so no live prompt carries the block; the byte rule at the call site (flag off → `undefined`) is Task 6's to prove.
- The withVerbalFallback leg (:425) and the Flash catch leg (:352) receive the block only structurally (same `fullMessage`); no test drives them with a block.
- F's leg equality holds by construction in LLMHelper's hedge; no code mutant separates the legs (the implementer's test-side mutant M1 was not re-run here).
- WT was not touched by this review. Its status changed during the review (now `?? electron/test/golden/earlierQuestionArm.mjs`, `?? ...earlierQuestionArm.test.ts`; earlier ` M electron/services/turnDispatch.test.ts`) and HEAD is c94cdb5 (Task 6) — a concurrent implementer's work, not this review's.
