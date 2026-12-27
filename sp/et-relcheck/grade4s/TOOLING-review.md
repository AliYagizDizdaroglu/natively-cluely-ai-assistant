# TOOLING-review: 4-source check tooling vs PREREGISTER-4source.md rev 2a (sha256 4f715d17...c444, re-hashed: MATCH)

Reviewer: Opus, 2026-10-13. No grader or model run; no .env read; no question/answer text quoted.

## Verdict: APPROVED WITH FIXES

F1 and F2 need fixing before the first grader launch. F3 must be settled before B's run is built for real. F4 and F5 are notes.

## Evidence this review ran
- `node cal-4s.mjs`: CAL PASS 42/42 (as the report says). Detector rows vs analyze.mjs summary.json: 0 mismatches on low-r1 and medium-r1.
- `node build-blind-4s.mjs --dry-without-B --out-dir <scratch> --key-dir <scratch> --allow-fresh`: 31 mains, EASY 20 / HARD 11. A sha bf05b5c5...cde9f685 MATCH. C: 30 answered / 1 apology. D: 28 / 3. 3 files x 31 items.
- Blinding probe on that dry export:
  - Every non-text field is constant: `kind` spoken, `level` null, `topic` null, `source` answers-pass, `id` = the random key.
  - No markdown or newlines are left after normalising.
  - The source mix per file is 8-13 per source.
  - Answer length p50 per source: A 356, C 340, D 329 chars. Mean position per source: 13.9-15.7 of 31.
  - File names are neutral. The key and the build record sit outside the packet dir.
  - Graders can read only the pairs file and the rubric (allowed-tools on absolute paths, dontAsk mode).
  - Result: no id, ordering, length or file-name leak.

## Checked and matching the prereg
- **Pins:** full sha256 of the prereg and all 7 pinned files, checked in every tool.
- **A's answers file:** prefix/suffix check. The full sha is printed and recorded, and the scorer compares it with the recorded one.
- **Items:**
  - Mains = A's ids, and these equal I's items with no `parent`.
  - EASY/HARD comes from I.route.
  - Q.level must equal I.route on all 47 items, or the tool stops.
  - A missing item stops the run; nothing is imputed.
- **Outcome mapping:**
  - `error` = apology.
  - `nonanswer` and `silent` = non-answer.
  - An item not played stops the run.
  - errAfterAnswer and `cut` count as answered.
- **Graded text:**
  - Answered and apology items: `out.text`.
  - Non-answer: the holding turns' text, joined.
  - Silent: `(no answer)`.
- **Detectability:**
  - Apology: `out.first`, measured from clip end.
  - Non-answer: the last holding-turn text + 30 s.
  - Silent: 30 s.
- **Tallies:** acceptable needs both graders at correctness 2 and on_topic 2. Wrong = either grader at correctness 0. Anything else counts as neither. Per-grader counts are printed.
- **Fallback:** A's grade replaces each apology or non-answer item. The substituted count and the no-fallback rows are shown beside the fallback rows.
- **Decision clauses** (HARD, with fallback):
  - acceptable >= A - 2
  - wrong <= A
  - substituted <= 3
  - detectability p90 <= 3000 ms
- **Latency:** reported only, never gating. The two instruments are labelled.
- **Refusals:** a missing or invalid verdict, a missing key, malformed JSON, an out-of-range score, or more than 2 attempts. All verdicts must exist before the key is opened. Run files must not change after the export.
- **Launcher vs launch-grader-rd.mjs:**
  - The following match the rd launcher character for character: `FLAGS` (`--model claude-opus-5-5`, `--setting-sources project,local`, `--tools Read,Write,Edit`, `--strict-mcp-config`, dontAsk), `pairsArgs`, `probeArgs`, `buildPromptFiles` (the same pinned dispatch text, plus the audit's dispatch check), and `probeRecordProblem`.
  - The probe gate runs cwdprobe-1, then 2 (pinned), then 3 (the alias read), and requires memory ABSENT, exactly one Read and one Write, and the pinned model in the transcript.
  - Exit 0 requires memory ABSENT.

## Findings

**F1 (rule: "any substituted non-answer fails this clause"; MUST FIX).** The detectability clause tests only p90.
- With interpolation, one non-answer among 10 or more fast apologies leaves p90 at or under 3 s. The clause then prints `pass`, which contradicts the prereg.
- Today the decision is still right, because the substituted <= 3 clause also fails in that case. But the clause row would be reported wrong.
- Fix in score-4s.mjs, `detectability`: `ok: d.n === 0 || (d.nonanswer === 0 && d.p90 <= DET_LIMIT_MS)`.
- Add a cal case: 10 HARD apologies at 1 s + 1 non-answer at 31.5 s. Expect detectability FAIL.

**F2 (rule 8: a check that was never shown to fail; MUST FIX).** The launch audit (`launchProblem` in score-4s.mjs) is never exercised, because the dry scoring skips it.
- That audit is the only place the scorer enforces memory ABSENT, the pinned model, at most 2 attempts and the file binding.
- Fix: export `launchProblem`. In cal-4s.mjs, feed it synthetic records and expect a non-null result for each of: `memory: 'LOADED'`, `pinned: false`, 3 records, a different launcher sha, and a verdicts file edited after the launch. Expect null for a clean record.
- These pre-grade refusals are also never exercised:
  - Q.level != I.route
  - an A sha mismatch
  - a changed pinned file
- Fix for those: one cal case each, by calling `loadItems`/`checkAFile`/`verifyPins` against a temp copy with one byte changed. A parameterised path is acceptable.

**F3 (the prereg's B re-run rule; FIX BEFORE THE REAL BUILD).**
- `LIVE_RUNS.B` is hard-wired to `bare-r1`. The re-run the prereg allows (`bare-r2`) cannot be used without editing lib4s.mjs. Such an edit would leave no record.
- The re-run decision is supposed to come from analyze.mjs's summary line, before any answer text is read. The build reads answer text into packets in the same step, and then refuses to overwrite.
- Fix:
  1. Add `--b-run <name>` (allowed: `bare-r1`|`bare-r2`) and record it in build-record-4s.json. The scorer reads it from the record.
  2. The controller runs `node analyze.mjs` on bare-r1 and records its summary line before `build-blind-4s.mjs` runs for real.

**F4 (note, no fix required).** Packets carry a `rubric` field taken from A's judge-pairs file.
- That field is not sha-pinned; only its sha is recorded.
- The pinned dispatch tells the grader to read the pinned interview60.grader-prompt.md verbatim, and the launcher grants Read on exactly that file. So the field is inert.
- Optional fix: set `rubric` to a fixed pointer string, or check `rubricFromJudgePairsSha256` against a pinned value.

**F5 (note, a limit the prereg does not cover).** Each pairs file holds 2-3 answers to the same question (with B, up to 4).
- A grader therefore sees answers side by side and may grade them relative to each other.
- This does not leak which source wrote an answer, but it is a known confound. Add it to the result note's limits.

## Not checked
- I did not mechanically diff the launcher against launch-grader-rd.mjs. I compared the functions listed above by eye.
- check-grader-memory/scan internals: they are imported unchanged.
- I did not run the real build with B or any part of the launcher (not even `--plan`/`--dry-run`).
- The B producer's code diff vs the pinned run.mjs is left to the controller.
- No non-answer occurs in C or D, so the non-answer text and timing paths have only been exercised synthetically.

## Re-review, fix round 1 (Opus, 2026-10-13)

## Verdict: APPROVED

- F1 CLOSED: the clause is now `d.nonanswer === 0 && p90 <= 3000` (score-4s.mjs:76). The cal case "10 apologies at 1 s + 1 non-answer" passes and the clause FAILS.
- F2 CLOSED: `launchProblem` is exported. Cal returns null on a clean record and refuses on 9 synthetic faults: memory LOADED, model not pinned, 3 attempts, exit 1, a tool outside the allowed set, a different launcher sha, no record, verdicts edited after launch, pairs edited after launch. The pins, A-sha and Q.level != I.route refusals are each exercised on a copy with one change.
- F3 CLOSED (code): `--b-run` accepts only bare-r1 or bare-r2, is written as `bRun` in the build record, and the scorer reads it from the record. The cal case for bare-r9 is refused; bare-r2 resolves to its own file. Still for the controller: record analyze.mjs's summary line for B before the real build.
- F4 is left as it was (inert). F5 is carried as a limit in the result note.

Evidence:
- `node cal-4s.mjs`: CAL PASS 60/60.
- `--dry-without-B` build: 31 mains (EASY 20 / HARD 11). A sha MATCH. Key sha ef4f5d85... is identical to the report's. 0 items carry a source/id field.

Not shown:
- If a real record lacked `bRun`, the scorer would silently fall back to bare-r1. Only a hand-edited record could lack it, because a non-dry build always writes it.
- I did not run the launcher. B's real build has not been exercised.
