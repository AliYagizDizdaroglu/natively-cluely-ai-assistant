# Review: PREREGISTER-4source.md (sha256 313ef38f…15ae), 2026-10-13, before any grade

VERDICT: READY WITH FIXES. The fixes marked BLOCKING must land in the registration (new sha) before B is flown or any grader runs. The others tighten it.

Read: PREREGISTER-4source.md, RESULT.md, analyze.mjs (detector and classify), rd-grader-dispatch.txt, grader-prompt fields, live40.questions.mjs headers. Not read: run.mjs, A's answers file, the pairs export code, the full grader prompt.

## BLOCKING

F1. HARD comes from the wrong field. Items says EASY/HARD comes from `level`, but in live40.questions.mjs `level` is `main` / `followup`. EASY/HARD is in `route`, and analyze.mjs reads `route`. As written, the split cannot be computed.
Fix line: "EASY/HARD = the `route` field of live40.questions.mjs; main = `level: \"main\"`. File path = <full path>, full sha256 = <64 hex>." There are several copies (for example router-default\stage\task-12-fix1\…), so name one.

F2. The latency gate uses instruments the registration itself calls non-comparable. Section 3 says the comparison is "indicative, not exact". Section 4 still makes "start p50 <= A first-token p50" a decision clause. A's `ttft` starts at the request send, which comes after the app's endpointing (VAD/hold, about 1.2 to 2.5 s). Live's start begins at clip end (+0.7 s tail) and includes its own endpointing. The clause compares two different intervals.
Fix line (pick one): (a) "A's start = clip end -> first token, from the flight timeline (OFFSET_MS=1150), computed by <script>"; or (b) "the latency clause is reported, not gating; DECISION uses only the acceptable, wrong and detectability clauses."

F3. Non-answers can be substituted but are never timed. Fallback replaces "apology or non-answer" items. The detectability clause times apologies only. A non-answer is detectable only after the 30 s quiet rule (RESULT.md: a holding line, then 30 s of silence), so its fallback can never arrive in time.
Fix line: "Non-answer detectable time = clip end -> last holding-line text + 30 s. The detectability clause (p90 <= 3.0 s) applies to apologies AND non-answers together. If any non-answer exists, the clause fails unless the non-answer is NOT substituted (it keeps its own grade)."

F4. Fallback can be gamed. A variant that apologizes on every HARD item inherits A's grades and passes "acceptable >= A - 2" and "wrong <= A" by construction.
Fix line: "CANDIDATE also requires substituted HARD items <= 3 (or <= 20% of HARD mains). The no-fallback HARD counts are reported beside the fallback counts in the decision table."

F5. Detector outcomes are not mapped to the registration's terms. analyze.mjs emits answered / error / nonanswer / silent / notplayed, plus a cut-off flag and errAfterAnswer.
Fix line: "apology = outcome `error`; non-answer = outcome `nonanswer` OR `silent`; missing = `notplayed` (stops scoring); answered with errAfterAnswer = answered (graded text = the answering turn only); cut-off = graded text truncated at the next clip start; detector = analyze.mjs ERR_RE + classify at sha <…>."

F6. The graded Live text is not defined. "the answering turn's output transcript" does not cover holding lines, multi-turn items, or items with no answering turn.
Fix line: "Graded text = text of `classify().out` only. For `nonanswer`, the concatenated holding-line text. For `silent`, the literal string `(no answer)`."

## SHOULD FIX

F7. B's protocol is under-specified. B is said to be a run through run.mjs, but run.mjs as described plays 47 items in chains with a thinkingConfig, and the model id differs.
Fix line: "B plays all 47 items in the same 31 chains (follow-ups played, not graded), model id `gemini-3.8-live`, thinkingConfig omitted, code diff vs run.mjs sha recorded; one re-run allowed only for notplayed / abnormal close, decided before reading any text."

F8. The grading batch's mechanics are missing: file split, keys, and the unblinding map. Is it one 124-item pairs file or several? Which question text goes in each pair? Where does the key->source map live?
Fix line: "Pairs files of <= 40 items (k files), each graded by 2 graders. Question text = the live40 `text`. The key->source map is written and sha-recorded before the first grader and opened only after all verdicts exist."

F9. Grader failures have no rule. Only "memory LOADED" triggers a re-run.
Fix line: "A grader whose verdicts miss any key, have malformed JSON or have out-of-range scores is re-run (max 2 attempts). Still failing = the batch is VOID, no partial scoring."

F10. Blinding is weak. Live text is spoken transcription: no markdown or code, ASR artefacts, and canned apologies and holding lines are recognisable. A is formatted text. Graders can tell the sources apart, and transcription errors may cost Live correctness.
Fix line: "A's text is stripped of markdown before export (same normaliser for all sources); listed under Known limits: style still reveals the source, and ASR errors in the Live transcript are scored as the model's."

F11. Tie and denominator wording.
Fix line: "Denominator = HARD mains printed by the script (expected n stated now: <n>); 'A - 2' uses A's HARD acceptable on the same n; an item graded acceptable by neither definition and not wrong counts as neither."

F12. A grader disagreement is already mechanical (acceptable needs both graders; wrong needs either). State it explicitly, and report per-grader counts beside the joint counts so the -2 noise margin can be checked against this batch.

F13. The truncated hashes (e820f5bb...07d9c2 and others) cannot be checked mechanically.
Fix line: "all pinned files listed with full 64-hex sha256; the scorer refuses on mismatch."

## Not covered by this review
- run.mjs B adaptation, the export or pairs code, and A's answers file were not read; whether A's 31 texts really match live40 by exact string was not checked.
- The exact HARD-main count is unknown here; at about 15 or fewer, the -2 margin is about 13% or more of n.

## Re-check rev 2 (sha256 24f75684e20d66bba355ab9ce2dfc73900cebb2afcff0e2a499f2aac971d6cc1), 2026-10-13, before any grade

VERDICT: NOT READY — one line short. All 13 findings are closed; rev 2 left the grader prompt that defines `correctness`/`on_topic` unpinned (N1). Add that one pin and it is READY.

Checked mechanically (node, hashes and ids only, no answer text read):
- Pinned Q, I, analyze.mjs, run.mjs, rd-grader-dispatch.txt: all 5 full sha256 MATCH rev 2.
- A exists: MAIN electron\test\golden\interview60.runs\2026-10-13T03-23-31-b1-final-r2\interview60.answers.gemini-3.5-flash-lite_high.json
  sha256 bf05b5c503429e7063d4590bd25befe33c9c5dd86f310d286bb901adcde9f685 (prefix bf05b5c5, suffix cde9f685: MATCH). Pin this.
- A = 31 ids = exactly I's 31 items with no `parent` (0 extra, 0 missing). Q.level == I.route on all 47 items (0 mismatches), so rev 2's correction of the review's F1 premise holds.
- HARD mains = 11 (EASY 20). So n = 11: the -2 margin is 18% of n, and "substituted HARD <= 3" allows 27%. Known limits says "~15 / ~13%"; update it to 11 / 18%.
- analyze.mjs: turns carry `text`, `first`, `last`; classify().out is the error turn for `error`. So graded text (F6), apology detectability (out.first = startMs) and non-answer detectability (last holding turn's `last` + 30 s) can all be computed.
- runs\bare-r1(.json, .answers.json), low-r1, medium-r1 exist.

| F | Status | Note |
|---|---|---|
| F1 | CLOSED | Split from I.route, Q pinned with full path + sha, cross-check rule; verified 0 mismatches |
| F2 | CLOSED | Option (b): latency is reported only |
| F3 | CLOSED | Non-answer time = last holding text + 30 s; silent = 30 s; the clause covers both |
| F4 | CLOSED | Substituted HARD <= 3; no-fallback counts reported beside |
| F5 | CLOSED | Outcome mapping matches analyze.mjs's outcome names and `cut` flag |
| F6 | CLOSED | Text per outcome defined; `error` text = out.text (the apology turn) |
| F7 | CLOSED | Model id, no thinkingConfig, 47 items in chains, re-run rule decided from the summary line. Minor: where the code diff is recorded is not named |
| F8 | CLOSED | Files <= 40, keys, map sha'd before graders. Minor: the seed's and the map's file locations are not named |
| F9 | CLOSED | Missing key / malformed / out-of-range -> re-run (max 2), else VOID |
| F10 | CLOSED | One normaliser (rules listed) + Known limit |
| F11 | CLOSED | n = the printed HARD count (now known: 11); "neither" defined |
| F12 | CLOSED | Both-for-acceptable / either-for-wrong stated; per-grader counts reported |
| F13 | CLOSED | Full hashes for 5 files; A's verified above and can be pinned in full |

Introduced by rev 2 / still unappliable:
- N1 (BLOCKING, one line). The DECISION reads `correctness` and `on_topic`, but neither word appears in the pinned rubric rd-grader-dispatch.txt. That file is a procedure that points to `interview60.grader-prompt.md` and `launch-grader-rd.mjs` (and to other runs' pairs files). Neither is pinned, so the score fields and the launcher can drift. Fix line: "Grader prompt = <path>\interview60.grader-prompt.md <64 hex>; launcher = <path>\launch-grader-rd.mjs <64 hex> (or the et-relcheck launcher that replaces it); the score fields are `correctness` 0-2 and `on_topic` 0-2 as defined there."
- N2 (tighten). Update Known limits to n = 11 (from ~15).
- Not checked: the grader prompt's field names themselves; B's code diff and model id inside bare-r1.json; the normaliser and pairs code, which do not exist yet.

- rev 2a (session, pre-data): N1 closed by pinning grader-prompt + launcher hashes (line 14).
