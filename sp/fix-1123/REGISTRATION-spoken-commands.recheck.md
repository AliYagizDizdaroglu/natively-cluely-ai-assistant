# Re-check: REGISTRATION-spoken-commands.md Revision 1 (fresh Opus re-checker, 2026-11-23 ~11:50 TST)

**Verdict: READY WITH FIXES.** All 13 review findings are closed, and rulings R1–R4 are sound. R5 is not: the overlap data
it cites argues against keeping the docker example. Revision 1 added two defects that should be fixed before the sha is
recorded:
- the rule's positive example drops the tool's name, which contradicts the rule's own first clause;
- D1's marker clause cannot be computed mechanically.

Apply fixes 1–3 now. Fixes 4–8 are a few lines each. Total edit time is about 15 minutes, which fits the 14:00 cut. After
editing, recompute the sha and record it as Revision 2. No bench call has been made yet, so revising the registration is
still allowed.

**Sha verified:** the stated procedure gives `8626382a9947`, which matches the file.

## Closure of the 13 review findings
| # | Status |
|---|---|
| 1 N2 | Closed. The text matches the review's fix. |
| 2 D1 | Closed in intent. The clause is still not computable (finding 3 below). |
| 3 refilter + cut | Closed. R4 is sound (the "under 120 words" limit on the equality case is correct). Line locations taken from R4/the review, not re-opened by me. |
| 4 detector | Closed. R1 is sound: I re-ran it offline and all 12 HIT and 6 NO-HIT cases are OK, while the census `cliFlag` misses `(--hard)`. It has a new gap (finding 2). |
| 5 rule wording | Closed in the wording. The example contradicts it (finding 1). |
| 6 T2 | Closed. There is a ceiling edge case (finding 6). |
| 7 RE18 holes | Closed. N3/N4 after a hole drop are undefined (finding 7). |
| 8 quota | Closed. R2 (record `quotaId` in the preload) is sound. The fallback heuristic it added reintroduces the A8 trap (finding 5). |
| 9 N1 | Closed. |
| 10 D3 | Closed. The wording is ambiguous (finding 4). |
| 11 timeline | Closed. R3 (pause rather than VOID, bounded by the deadlines) is sound and gives the same outcome. |
| 12 clustering | Closed. |
| 13 landing note | Closed. |

## Findings

**1. Important: the docker example contradicts the rule and overlaps more benched items than the registration says. Replace it
with tar.**

What I measured (counts and ids only; scratch `words.cjs` and `tools.mjs`):
- **Questions.** `docker` is named in the questions of RE02 and RE06, and `container` in EF01.
- **Answers (608 answers across the 11-17..11-22 finals: in-app plus the three arms).**
  - `docker` appears in 4 ids: EF01, RE02, RE06 and **RH18**. The registration says three.
  - `container` appears in 11 ids.
  - `detached` appears in 0.
  - The calibration case for this count is `docker` = 39 answers, so the counter does find words that are there.

What this means for the bars:
- **The example contradicts the rule.** The rule says "Say command and tool names as words", but the positive example
  ("run the container in detached mode") leaves the name `docker` out. The example teaches exactly the name-stripping that
  Revision 1 meant to stop.
- **N1.** The example primes the content of 4 benched ids (16 T answers per arm in the full set). Priming can go either way,
  but any gain on those ids hides the same amount of harm elsewhere. That matters because N1's margin is −6. The same 4 ids
  are also replayed in the flight, so the flight's comparison against 11-17/19/21/22 on them is confounded.
- **D2.** Not meaningfully biased: C has 0 flags on those ids, so T ≤ C cannot be helped.
- **D3.** Partly blind, not fully blind. `docker` cannot be seen on the 4 ids above. `detached` can be seen everywhere.

Why tar is strictly better:
- `tar`, `unpack` and `archive` occur in 0 of the 47 roster questions and in 0 of the 608 answers. No roster question is
  about archives, shells or files. The roster's tool questions are about Python, pip, HTTP, Kubernetes, processes, docker and
  git.
- So D3 sees every id, no benched item is primed, and the flight's comparisons stay clean.
- The positive half keeps the name, as the rule's first clause asks.
- It is not git, so RE18 remains a test of generalisation.
- The negative half "tar dash x f" hits `spelledFlag` (`dash x`). The literal form `tar -xf` hits only once finding 2's
  widening is applied.

Fix text:
- §1 rule, replacing the code block line:
  ```
  - Say command and tool names as words, and describe command-line flags, options and file paths by what they do, never as literal syntax or spelled-out symbols: say "unpack the archive with tar", not "tar dash x f".
  ```
- §1 "Why this example…", replacing the last two sentences:
  > A tar example (a tool named in no roster question; `tar`, `unpack` and `archive` occur in 0 of the 608 answers of the
  > 11-17..11-22 finals) makes RE18 a test of whether the rule generalises. Its positive half keeps the tool's name, as the
  > rule's first clause asks. Residual risk: RE18's effect may be smaller than with a git example.
- §1 command-naming bullet, appended:
  > In the recent answers `docker` also appears on RH18 (4 ids in all).
- §0 D3:
  > **D3 | No example leak |** **0** T answers containing the whole word (case-insensitive) `tar`, `unpack` or `archive` on an
  > id where no C answer contains that same word (checked per word).
- §0 cal lists:
  - Replace the NO HIT case `run the container in detached mode` with `unpack the archive with tar`.
  - Add the HIT case `tar dash x f`.
- §7 "Example overlap", replaced with:
  > **Example leak.** The tar example's topic matches no roster question, and its words occur in 0 of 608 recent answers, so
  > D3 sees every id. Paraphrases of the example are not detected.
- R5, replaced with:
  > R5 (re-check). The docker example was replaced by tar. The docker example overlapped 4 benched ids (3 by question, plus
  > RH18 by answer), and its positive half dropped the tool's name.

**2. Important: the flag detector misses combined short flags (`-la`, `-xf`, `-rf`, `-it`) in literal form.**
- Cause: census conjunct B ends with `-[a-z]\b`, which needs a word boundary right after the single letter.
- Effect: D2 cannot see the most common literal shell form. T1 and P0 are unaffected, because RE18's defect is a double-dash
  flag.
- Checked offline (scratch `flagcal2.cjs`, no network) on 18 HIT and 12 NO-HIT cases:
  - Revision 1's B misses 5 cases: `ls -la`, `tar -xf`, `docker run -it`, `rm -rf` and `(-rf)`.
  - With B's second alternative changed to `-[a-z]{1,4}\b`, all 30 cases are OK, including the NO-HIT cases `a -nicely spaced
    aside`, `it is -5 degrees`, `a well-known trade-off` and `x-axis, re-run, e-mail, non-blocking`.

Fix text, appended to §0 "Flag form" `cliFlag`:
> and in conjunct B the short-flag alternative is `-[a-z]{1,4}\b` (instead of `-[a-z]\b`), so combined short flags hit.

Extra cal cases:
- HIT: `ls -la`, `tar -xf`, `docker run -it`, `rm -rf`, `(-rf)`.
- NO HIT: `a -nicely spaced aside`, `unpack the archive with tar`.

**3. Important: D1's marker clause cannot be computed mechanically.**
- "uppercase-or-spaced" has no regex.
- "whose matched shape" could attach to either the T marker or the C marker.
- "total" for backticks does not say whether it counts characters or answers.

Fix text, replacing D1:
> **D1 | No leaks |**
> - Backticks: an answer counts once if its refiltered text contains a backtick. **0 T RE18 answers**, and T answers ≤ C
>   answers.
> - Markers: let `m(t)` be the census `marker` regex tested on the refiltered text after deleting every lowercase dunder
>   `/__[a-z][a-z0-9_]*__/g`. **T answers with m ≤ C answers with m**, and **0 ids** where m holds for some T answer and for
>   no C answer.
> - Absolute counts, with and without the dunder deletion, are reported.

Add to cal:
- m is true on `__SPOKEN ANSWER__`, `__S1Q05__`, `x __A y` and a `__` followed by a newline and then `A`.
- m is false on `call __init__ here`.

**4. Minor: D3 "contains it" is ambiguous** (does any listed word count, or the same word?). Closed by finding 1's D3 text
("checked per word").

**5. Important: the quota rule's fallback for a 429 with no metric recreates the A8 trap, and the resulting VOID is not
resumable.**
- Under Revision 1, three 429s with no metric, ≥ 60 s apart, count as daily-quota.
- That describes a long overload burst, which is what the 11-02 and 11-19 Gemini load looked like.
- §4 allows one resume only for VOIDs caused by holes or transient errors, so this VOID ends the bench.
- Gemini's documented quota 429s carry a `quotaId` (not observed today; see "Not checked"), so the fallback likely buys
  nothing.

Fix text, replacing §4's "or, when the body names no metric, …" clause:
> A 429 is daily-quota only if `fetch-ledger.mjs` recorded a `quotaId` containing `PerDay`. A 429 with no `quotaId` is
> transient. A VOID reached by exhausting the cap on transient errors is resumable under "One resume".

Add a cal case: a 429 with no `quotaId` must be classified transient.

**6. Minor: T2's "≥ C + 5" cannot be met when C RE18 strict-acceptable ≥ 16 of 20, so a ceiling would read as FAIL.**
- This is unlikely once P0's ≥ 12 flagged answers hold, but the case is not defined.

Fix text, appended to the P0 row:
> and C RE18 strict-acceptable ≤ 15 of 20; otherwise **INCONCLUSIVE**.

**7. Minor: N3, N4 and the cut-1 layout are undefined after paired hole drops.**

Fix text, added to §4 Holes:
> After a paired drop, N3 counts an id when all its remaining C answers are acceptable and at most 1 of its remaining T
> answers is (an id with fewer than 3 remaining pairs is skipped and listed). N4 compares acceptable counts over RH13's
> remaining pairs.

Fix text, added to §6 cut 1:
> Each model's single pairs file holds the 44 rep-1 pairs plus RE18 reps 2–10 (53 pairs = 106 answers).

**8. Minor: W1 runs after `cutAtWordBudget` (ceiling 200), so inflation in the tail above about 200 words cannot be seen.**
- The over-150 count still works.

Fix text, appended to W1:
> Also reported (no bar): pre-cut words p50/p90 per arm, and the count of answers the cut shortened.

## Buildability by 14:00 / verdict by 15:30
- The sha procedure and the bar list are deterministic once fixes 1–3, 5 and 7 are in.
- Every threshold is numeric and fixed before any call.
- The realistic start of the call phase, given this re-check, is about 13:15–13:30, so **cut 1 will probably fire**.
- The Sonnet implementer should therefore build and calibrate the 2-file, scaled-bar path in `export-pairs.mjs`/`score.mjs`
  first, not as an afterthought.
- `cal.mjs`'s "every bar broken one at a time" is the largest piece. It is still the right gate; cut 3 (14:00) bounds it.

## Not checked
- I did not open the TS/dist files to re-verify the line numbers in R4.
- I did not read the roster question texts beyond keyword counts.
- `quotaId` strings in live 429 bodies are assumed from Gemini's documented error shape, not observed today.
- Whether tar's semantics prime anything on RE14: that id has 1 answer containing "compressed". I judge this negligible,
  but it is unmeasured.
