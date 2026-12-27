# Review: REGISTRATION-spoken-commands.md (fresh Opus reviewer, 2026-11-23)

**Verdict: APPROVE WITH FIXES.** The design is sound: the insertion point, the prompts the hedge uses, the capture structure, the
stripUnknownMarkers gap, the grader instrument and the budget all check out. But two bars (N2, D1) are absolute-zero bars on
events with a nonzero base rate that has nothing to do with the rule. As written, a harmless rule FAILs about half the time or
more, so the verdict cannot be trusted. Apply fixes 1–2 before the sha is recorded; 3–9 are cheap and should go in too.

## Verified (no action)
- `prompts.ts`: `SPOKEN_LENGTH_AND_DEPTH` at l.280. The "implement" bullet is l.299 and the "Still first person" bullet l.300.
  `CUE_SHAPE_RULE` is at l.219 and `CUE_RULE` at l.230. `VERBAL_TYPED_PROMPT` is l.2392 (it ends with `${SPOKEN_LENGTH_AND_DEPTH}`),
  `VERBAL_WHAT_TO_ANSWER_PROMPT` l.2444 and `verbalPromptFor` l.2463.
- `WhatToAnswerLLM.ts:372` chooses the prompt once per answer. The coding route uses its own prompt, so the coding path is untouched.
- The 11-22 `interview60.prompts.json` has 44 ids, all `gemini-3.5-flash-lite`, with fields `system,user,model,at`:
  - 23 ids at 17195 chars carry `[CUES FIRST]`; 21 ids at 16223 chars do not (RE18 and RH13 are among these);
  - the anchor occurs exactly once in each system and 0 times in any user turn;
  - EF02, RH15 and RH20 are absent.
- The runner (`interview60.answers.mjs:201`) lacks `stripUnknownMarkers`; the app has it outermost (`WhatToAnswerLLM.ts:467–475`).
- `verdictOf` is at judge.mjs:221 as described.
- The grader prompt sha12 is `dfed74d41014`; its last commit is 2026-09-14. It explicitly handles repeated questions
  ("grade every repetition independently").
- `run-graders.cjs` matches the claims (one at a time, `--setting-sources project,local`, `--strict-mcp-config`, Read/Write/Edit
  allow-list). The 11-22 sessions took 45–70 s per ~47 items, so 96-item sessions fit the timeline.
- The budget arithmetic holds: 260 cap leaves ≥ 240 per lite model for the flight's ~100–150.

## Findings

**1. Critical: N2 "0 new wrong ids" false-FAILs a harmless rule most of the time.**
- Measured base rate: in the 11-19/21/22 verdict files (in-app, high, low, captured-high), 2 of 598 single-grader scores were
  wrong. One of the two was RE18 itself (3.5-high, 11-19, correctness 0).
- With "wrong if EITHER grader", that is ≈ 0.67 % per answer. Over 192 T answers, ≈ 1.3 wrong are expected under the null, so
  P(≥ 1 T-only wrong id) ≈ 0.6–0.7.
- Fix text (replace N2):
  > **N2 | No new wrong |** 0 ids wrong by BOTH graders in some T answer and in no C answer (either-grader). Total wrong
  > answers (either grader): **T ≤ C + 2**.

**2. Critical: the D1 marker clause is absolute, but residual markers survive even the app's full chain.**
- The census marker regex `/__\s*[A-Za-z]/` hits several shapes:
  - uppercase `__X__` (stripped by stripUnknownMarkers);
  - spaced headers like `__AAAAA AAAAAA AAAAAA__` (3.5-high RH18, 11-17), which only `stripCueBlock` consumes, and only as a whole
    line directly after a cue block. The 21 no-cue-variant ids have no cue block;
  - fragments like `__A` (RH12, 11-22) and `__⏎A…` (RH03, 10-23);
  - Python dunders (`__init__`), which stripUnknownMarkers passes on purpose.
- The 3.5-high arms show ≈ 1–2 % per answer before the outer filter, and some of that survives it. "0 in any T answer" over
  192 answers is therefore roughly a coin flip, unrelated to the rule.
- Fix text (replace D1):
  > **D1 | No leaks |** Backticks: 0 in T RE18 answers, and T total ≤ C total. Markers (census `marker` regex, on refiltered
  > text): T ≤ C, and 0 ids with a marker in some T answer and in no C answer whose matched shape is uppercase-or-spaced (not a
  > lowercase `__word__` dunder). Absolute counts reported.

**3. Important: the refilter is still not the chain the user hears. `cutAtWordBudget` is missing, and the header-fix location is
misstated.**
- The app wraps the filtered stream in `cutAtWordBudget(…, SPOKEN_WORD_GUARD)` (`WhatToAnswerLLM.ts:490`; `{limit 200, floor 120,
  ceiling 200}`, verbalStreamFilter.ts:1082).
- The header fix (40c20b11 + 199d7a30) lives in `verbalStreamFilter.js` (`CUE_HEADER` in `stripCueBlock`), not in
  `unknownMarkerFilter.js`, which strips only `__[A-Z][A-Z0-9_]*__`. The runner already loads that dist file.
- Fix text (§2 refilter row):
  > graded text = `cutAtWordBudget(stripUnknownMarkers(stripSpokenNotation(stripSuggestionBlock(filterVerbalLines(filterCodeFences(stripCueBlock(raw)))))), SPOKEN_WORD_GUARD)` from MAIN's dist, fed char by char. (stripUnknownMarkers is the gap; the header fix is already in the runner's verbalStreamFilter.js.) cal: refilter strips a planted `__S1Q05__` mid-sentence (stripUnknownMarkers), consumes a `__SPOKEN ANSWER__` line placed directly after a cue block (stripCueBlock), keeps `__init__`, and cuts a 260-word answer the way `cutAtWordBudget` does.

**4. Important: the flag-form detector is not calibrated on the shapes most likely to escape it.**
- `cliFlag` needs whitespace before the flag and `[\s,.;:)]|$` after it, so it misses `(--hard)`, `"--hard"`, `--soft/--hard`,
  `--hard?` and `--hard!`.
- `spelledFlag` misses `double dash hard`, `dash-dash hard`, `hyphen-d` and `dash soft` (single dash + word).
- Its `\bdash\s+[a-z]\b` with `/i` also hits prose like "a dash I…" (rare, but should be known).
- Fix text (append to "Flag form" in §0):
  > `cal.mjs` must also show these known cases before any call. HIT: `(--hard)`, `"--hard"`, `--soft/--hard`, `--hard?`,
  > `double dash hard`, `dash-dash hard`, `hyphen-d`, `minus minus force`. NO HIT: `a dash of salt`, `dashboard`, `trade-off`,
  > `-5 degrees`, `well-known`. Widen the regexes until all hold: `cliFlag` prefix `(?:^|[\s("'/])` and lookahead `(?=[\s,.;:)"'/?!]|$)`;
  > spelledFlag `/\b(?:double\s+(?:dash|hyphen)|(?:dash|hyphen|minus)[\s-]+(?:dash|hyphen|minus))\b|\b(?:dash|hyphen)[\s-]+[a-z]\b/i`.
  > The same widened detector is used for P0, T1 and D2.

**5. Important: the rule wording can strip legitimate specificity on non-CLI items.**
- "Name commands … never as literal syntax" can push the model to avoid naming real commands and APIs that interviewers expect
  to hear: Redis `SETNX`/`EXPIRE`, SQL `LEFT JOIN`, `kubectl apply`, `heapq.heappush` in a spoken walkthrough.
- The rubric's correctness criterion penalises a missed "key mechanism". The defect is flags and syntax, not names.
- RH13 (N4) and N3 catch only part of this.
- Fix text (replace the rule; still one line, same docker example so RE18 stays a generalisation test):
  ```
  - Say command and tool names as words, and describe command-line flags, options and file paths by what they do, never as literal syntax or spelled-out symbols: say "run the container in detached mode", not "docker run dash d".
  ```
  - The benched-equals-shipped and no-backtick pins apply unchanged.

**6. Important: T2's absolute "≥ 15 of 20 strict-acceptable" fails on content noise the rule does not touch.**
- RE18 correctness was below 2 in 2 of the last 3 bare 3.5-high gradings (1 on 11-22, 0 on 11-19).
- "Strict" needs both graders. So even a perfect delivery fix plausibly lands around 12–15.
- Fix text (replace T2):
  > **T2 | Target, graded |** T RE18 answers given delivery 0 by either grader **≤ 4 of 20**, AND T strict-acceptable
  > **≥ C + 5**.

**7. Important: the RE18 "of 20" thresholds are undefined when holes leave 18 or 19 (VOID allows 9 of 10 per model).**
- Fix text (add to §4 Holes):
  > For P0/T1/T2, a missing T RE18 answer counts against T: it counts as a flag form, as not acceptable and as delivery 0. A
  > missing C RE18 answer counts against P0 (no flag form) and as acceptable in T2's C count. Thresholds stay "of 20".

**8. Important: the VOID quota rule does not say how a daily-quota 429 is told from a transient one.**
- This is precedent, not theory: A8 was lost to a transient 429 read as day exhaustion.
- Fix text (§4 Quota):
  > A daily-quota 429 is one whose error body names a per-day quota metric (e.g. `…PerDay…`). Any other 429 or 503 is
  > transient: it counts against the 260 cap and is retried by the wrapper's passes. An answer with `finish` ≠ `STOP`, or with a
  > `transientError`, is a hole.

**9. Important: the N1 bar is tighter than the noise floor, and the registration does not say so.**
- ±4 on 38 scales by √(172/38) ≈ 2.1 to about ±8.5 on 172. So "T ≥ C − 6" will false-FAIL a harmless rule a meaningful fraction
  of the time, while a real −6 harm is barely distinguishable from noise.
- Keeping −6 is defensible because the costs are asymmetric: a false FAIL only keeps the rule out today. But that choice must be
  written down.
- Fix text (add under §0 definitions):
  > N1's −6 (and cut 1's −4 of 86) is deliberately tighter than the scaled noise floor (≈ ±8.5 on 172): a false FAIL costs only
  > today's flight. Report C rep 1 vs C rep 2 strict-acceptable per model as an in-bench noise readout (no bar).

**10. Minor: verbatim example leak is watched only for the negative example.**
- spelledFlag/D2 catch "dash d"; nothing catches the positive example leaking.
- Fix text (add bar):
  > **D3 |** 0 T answers containing `docker` or `detached` on an id where no C answer contains it.

**11. Minor: timeline gaps.**
- Fix text (append to §6 cuts):
  > 3. If cal.mjs is not all OK, or the adaptation's Opus review is not approved, by 14:00, or the call phase has not started
  > by 14:00: no bench today and the rule stays out.
  > 4. Before the grader phase, read get_usage. Above 85 % of the 5-hour window, launch no grader: VOID.

**12. Minor: RE18 grading is clustered.**
- Each pairs file holds 5 RE18 pairs graded by the same two graders, so the effective n for T2 is closer to 4 files × 2
  graders than to 20 independent answers.
- Fix text (§7):
  > RE18's 20 answers per arm are graded in 4 files by 2 graders each; grader severity is shared within a file, so T2 has less
  > independent evidence than n = 20 suggests.

**13. Minor: the rule sits inside the `[ANSWER THE QUESTION'S STRUCTURE — THIS OVERRIDES THE LENGTH RULE…]` section.**
- That placement is acceptable, because the bench measures exactly those bytes. Note in the landing commit that the structure
  block's measured configuration (doc comment l.268–277) changes by one bullet.

## Not checked
- Whether any of the 43 non-RE18 ids name Redis/SQL/kubectl commands, which would show how much finding 5 matters.
- The live quota ledger.
- `claude-grader.cjs` internals.
- af `common.mjs` `questionOf`/`heardOf` behaviour on opaque keys.
