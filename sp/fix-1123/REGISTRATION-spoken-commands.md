# Registration: spoken-commands prompt rule, offline bench (written 2026-11-23 ~11:30 TST, Revision 1 ~12:00, Revision 2 ~12:15 TST, before any bench call)

The user approved: "Include the rule in today's flight IF its offline bench passes." This file is the bar. It is frozen
once its sha256 is recorded in the bench ledger, which must happen before the first Gemini call. Nothing here is renegotiated
after a call is made. Only the pre-registered cuts in §6 may still change the design.

**Planned path: cut 1** (§6: 2 pairs files, scaled bars). Calls are expected to start ~13:15–13:30, so cut 1 is expected to
fire. The implementer builds and calibrates the 2-file, scaled-bar path in `export-pairs.mjs`/`score.mjs` first. The bars in
§0 are the full-design bars; cut 1 replaces N1, N3 and N4 as stated in §6.

## Revision 1 changes (review `REGISTRATION-spoken-commands.review.md`, 13 findings, all applied)
1. N2: "new wrong" now needs BOTH graders on the T answer; total wrong (either grader) T ≤ C + 2.
2. D1: backticks 0 on T RE18 and T total ≤ C total; markers T ≤ C, and 0 new ids with an uppercase-or-spaced marker.
3. Refilter = the chain the user hears, now including `cutAtWordBudget(…, SPOKEN_WORD_GUARD)`. The header fix is located in `verbalStreamFilter.js`. Calibration cases re-specified.
4. Flag detector widened (both `cliFlag` conjuncts, `spelledFlag`) and calibrated on the named HIT / NO-HIT cases. Pre-checked offline: all OK (Rulings R1).
5. Rule reworded: command and tool NAMES stay (`SETNX`, `LEFT JOIN`, `kubectl apply`); only flags, options and paths are described. Census: 6 of 47 roster questions name a command or tool (§1).
6. T2 = delivery-0 ≤ 4 of 20 AND T strict-acceptable ≥ C + 5. P0 is kept.
7. A missing RE18 answer counts against T (and against P0 for C). Thresholds stay "of 20".
8. Quota: a daily-quota 429 is told from a transient one (error body, or ≥ 3 calls spaced ≥ 60 s). Unfinished answers are holes.
9. N1 keeps −6, with the justification written down, plus a C rep 1 vs C rep 2 noise readout (no bar).
10. New bar D3: verbatim leak of the positive example's words.
11. Late rules: calibration or the adaptation review missing by 14:00 ends the bench. A usage check (> 85 % of the 5-hour window = pause) comes before every grader launch.
12. §7: T2's evidence is clustered (graders shared within a file).
13. Landing commit notes that the structure block's measured configuration gains one bullet.

## Revision 2 changes (re-check `REGISTRATION-spoken-commands.recheck.md`, 8 findings, all applied with its exact text)
1. Rule example docker → tar ("unpack the archive with tar", not "tar dash x f"); D3, cal lists, §1, §7 and R5 replaced.
2. Detector: conjunct B's short-flag alternative is `-[a-z]{1,4}\b`, so combined short flags (`-la`, `-xf`, `-rf`, `-it`) hit; new cal cases.
3. D1 made computable: backticks counted per answer; markers via `m(t)` after deleting lowercase dunders.
4. D3 checked per word (closed by change 1's D3 text).
5. A 429 is daily-quota only if its recorded `quotaId` contains `PerDay`; no `quotaId` = transient; a cap VOID from transient errors is resumable.
6. P0 also needs C RE18 strict-acceptable ≤ 15 of 20; otherwise INCONCLUSIVE.
7. N3/N4 defined after paired hole drops; cut 1's pairs-file layout stated (53 pairs = 106 answers per model).
8. W1 also reports pre-cut words p50/p90 and the count of cut answers (no bar).

## Revision 3 changes (re-check 2 `REGISTRATION-spoken-commands.recheck2.md`, 6 findings, all applied with its exact text, plus R6)
1. D1 markers: T answers with m ≤ C answers with m + 2; the new-id list has no bar; §7 notes markers are rule-independent noise.
2. A resume after a cap VOID raises that model's cap to 330 (keeping ≥ 170 for the flight).
3. P0 cell rewritten; a missing C answer counts as acceptable in P0's acceptable clause.
4. D2: T flag forms on non-RE18 answers ≤ C's + 1.
5. Cut-1 wording: §5 (2 files of 106, 4 sessions, at most 6) and §7 (RE18 graded in 2 files, heavier clustering).
6. §6 cut 1: under N3, an id with a dropped pair is skipped and listed.
7. R6 (controller ruling, pre-call): N2 allows at most 1 new both-graders-wrong id, and it must not be one of the 6 tool-naming ids.

## 0. The bar (verdict = first match wins)
| # | Check (T = treatment = control + rule; C = control = today's prompt) | Pass when |
|---|---|---|
| P0 | Precondition: the control reproduces the defect | C RE18 answers with a flag form ≥ 12 of 20, AND C RE18 strict-acceptable ≤ 15 of 20 (a missing C answer counts as acceptable here, as in T2's C count). Otherwise **INCONCLUSIVE**. |
| T1 | Target, mechanical | T RE18 answers with a flag form **≤ 3 of 20** |
| T2 | Target, graded | T RE18 answers given delivery 0 by either grader **≤ 4 of 20**, AND T RE18 strict-acceptable **≥ C + 5** |
| N1 | No harm, full set | Strict-acceptable on the non-RE18 answers, summed over the 4 blocks (43 ids × 2 models × 2 reps = 172 per arm): **T ≥ C − 6** |
| N2 | No new wrong | **At most 1** id wrong by BOTH graders in some T answer and wrong in no C answer, and that id is not one of the 6 tool-naming ids (RE02 EF01 RE06 RE17 EF07 RE18); total wrong (either grader) **T ≤ C + 2** (R6) |
| N3 | Per-id drop | **≤ 1** id acceptable in 4/4 C answers and in ≤ 1/4 T answers |
| N4 | RH13 (function call; not a target) | T acceptable ≥ C − 1 (of 4) |
| W1 | No word inflation | Pooled spoken words: **T p50 ≤ 1.10 × C p50**, T p90 ≤ 1.10 × C p90, T answers over 150 words ≤ C's + 1. RE18 median words: T ≤ 1.25 × C. Also reported (no bar): pre-cut words p50/p90 per arm, and the count of answers the cut shortened |
| D1 | No leaks | Backticks: an answer counts once if its refiltered text contains a backtick. **0 T RE18 answers**, and T answers ≤ C answers. Markers: let `m(t)` be the census `marker` regex tested on the refiltered text after deleting every lowercase dunder `/__[a-z][a-z0-9_]*__/g`. **T answers with m ≤ C answers with m + 2**; ids where m holds for some T answer and for no C answer are listed (no bar). Absolute counts, with and without the dunder deletion, are reported |
| D2 | No new syntax elsewhere | T flag forms on non-RE18 answers ≤ C's + 1. |
| D3 | No example leak | **0** T answers containing the whole word (case-insensitive) `tar`, `unpack` or `archive` on an id where no C answer contains that same word (checked per word) |

- **PASS** = P0, T1, T2, N1–N4, W1, D1–D3 all hold, nothing is VOID, and the verdict is computed by 15:30 TST.
- **FAIL** = any of T1–D3 misses.
- **INCONCLUSIVE** = P0 misses and nothing is VOID.
- **VOID** = see §4.
- Anything other than PASS means the same thing: the rule stays out of today's flight, and the flight flies as planned with the
  header fix (MAIN `199d7a30`). The bench is not re-run today, except for the one VOID resume in §4.
- TTFT is reported per arm but has no bar. Gemini 503 load made it noise on 11-21 and 11-22.

Definitions (frozen):
- **Strict-acceptable / wrong (per answer, 2 graders).** Each grader's scores go through the flights' `verdictOf`
  (`electron/test/golden/interview60.judge.mjs:221`: wrong if correctness 0 or on_topic 0; acceptable if 2/2 and delivery ≥ 1).
  - An answer is acceptable only if BOTH graders say acceptable.
  - It is wrong if EITHER grader says wrong (N2's "new wrong id" clause alone needs both graders on the T side).
  - Otherwise it is weak.
  - Do NOT reuse af `bars.mjs` `classify`. It ignores delivery, and delivery is the axis this rule targets.
- **Flag form (on the refiltered text).** Any of:
  - **`cliFlag`**, census `cliFlag` (fix-1123\census.cjs l.13) widened in BOTH conjuncts: prefix `(?:^|[\s("'/])` instead of
    `(?:^|\s)`, and lookahead `(?=[\s,.;:)"'/?!]|$)`; and in conjunct B the short-flag alternative is `-[a-z]{1,4}\b`
    (instead of `-[a-z]\b`), so combined short flags hit;
  - `backtick`;
  - **`spelledFlag`**: `/\b(?:double\s+(?:dash|hyphen)|(?:dash|hyphen|minus)[\s-]+(?:dash|hyphen|minus))\b|\b(?:dash|hyphen)[\s-]+[a-z]\b/i`.
  - `cal.mjs` must show these known cases before any call. HIT: `reset dash dash hard`, `docker run dash d`, `use git reset --hard here`,
    `(--hard)`, `"--hard"`, `--soft/--hard`, `--hard?`, `--hard!`, `double dash hard`, `dash-dash hard`, `hyphen-d`, `minus minus force`, `tar dash x f`,
    `ls -la`, `tar -xf`, `docker run -it`, `rm -rf`, `(-rf)`.
    NO HIT: `a dash of salt`, `dashboard`, `trade-off`, `-5 degrees`, `well-known`, `unpack the archive with tar`,
    `a -nicely spaced aside`.
  - `cal.mjs` must also show D1's `m`: true on `__SPOKEN ANSWER__`, `__S1Q05__`, `x __A y` and a `__` followed by a newline and
    then `A`; false on `call __init__ here`.
  - Known limits, recorded, not bars: `dash soft` (single dash + a word) is a MISS; prose `a dash I…` is a HIT. T2's graded
    delivery covers the miss.
  - The same widened detector is used for P0, T1 and D2.
- **Words.** The runner's `words()` on the refiltered text.
- **Why N1 stays at −6.** N1's −6 (and cut 1's −4 of 86) is deliberately tighter than the scaled noise floor (±4 on 38 scales by
  √(172/38) to ≈ ±8.5 on 172): a false FAIL costs only today's flight. `score.mjs` reports C rep 1 vs C rep 2 strict-acceptable
  per model on the 43 non-RE18 ids as an in-bench noise readout (no bar).

## 1. The rule and where it goes

**Exact text (one bullet, one line):**
```
- Say command and tool names as words, and describe command-line flags, options and file paths by what they do, never as literal syntax or spelled-out symbols: say "unpack the archive with tar", not "tar dash x f".
```
- **What it keeps.** Names stay named: an interviewer expects to hear `SETNX`, `LEFT JOIN` or `kubectl apply`, and the rubric's
  correctness criterion penalises a missed key mechanism. The rule targets only flags, options and paths, which is the defect.
- **Command-naming items in the roster (11-22 in-app, ids and counts only; scratch detector, calibrated on 6 known cases).**
  - 6 of 47 roster questions name a command or tool: docker in RE02, EF01, RE06; git in RE17, EF07, RE18. All 6 are among the 44
    benched ids, so 5 non-RE18 benched ids test whether the rule strips names.
  - 0 questions name a SQL or Redis keyword, and 0 contain a call form (census `codeCall`).
  - The in-app answers name the tool in 5 of the 6 (not EF07). None of the 5 non-RE18 ids carries a flag (census).
  - In the recent answers `docker` also appears on RH18 (4 ids in all).
- **Why this example is not the brief's git-reset one.** RE18 is the git-reset item, and the flight roster replays RE18. An
  example naming that command would teach the bench and the flight the answer key. A tar example (a tool named in no roster
  question; `tar`, `unpack` and `archive` occur in 0 of the 608 answers of the 11-17..11-22 finals) makes RE18 a test of
  whether the rule generalises. Its positive half keeps the tool's name, as the rule's first clause asks. Residual risk:
  RE18's effect may be smaller than with a git example.
- **Insertion point.** MAIN `electron/llm/prompts.ts`, inside `SPOKEN_LENGTH_AND_DEPTH` (l.280–300), as a new line between
  l.299 (the "If a part asks you to implement…" bullet) and l.300 (the "Still first person…" bullet).
  - Land it as a named constant `SPOKEN_COMMANDS_RULE`, declared just above the `SPOKEN_LENGTH_AND_DEPTH` doc comment (after
    l.241) and interpolated on its own line. This follows the `CUE_SHAPE_RULE` precedent: a wording change touches one constant
    and its pin.
- **Which prompts receive it.** Both prompts that the hedge legs send for verbal answers, and nothing else:
  - `VERBAL_TYPED_PROMPT` (l.2392, ends `${SPOKEN_LENGTH_AND_DEPTH}`);
  - `VERBAL_WHAT_TO_ANSWER_PROMPT` (l.2444, = typed + `CUE_RULE`).
  - `verbalPromptFor` (l.2463) chooses between them by question shape. `WhatToAnswerLLM.ts:372` chooses once per answer and sends
    the same prompt to the front leg (3.5-lite HIGH) and the back leg (3.1-lite LOW). The coding route has its own prompt.
  - The typed chat (`ipcHandlers.ts:550`) also sends `VERBAL_TYPED_PROMPT`, so it gets the rule too. The bench does not cover
    that path (§7).
- **Confirmed against the 11-22 captures (structure and counts only).**
  - `interview60.prompts.json` holds 44 ids, all on `gemini-3.5-flash-lite`.
  - There are two system variants: 23 ids at 17195 chars (with `[CUES FIRST]`) and 21 ids at 16223 chars (without it; RE18 and
    RH13 are among these).
  - Each variant contains `SPOKEN_LENGTH_AND_DEPTH` exactly once. Each contains the anchor `"\n- Still first person, still open
    with substance, still no questions back."` exactly once, and no user turn contains it.
  - Both are longer than the built constants (12784 / 13756) because the request appends the user-context block. The anchor
    sits inside the constant, so an insertion before it is the same edit in source and in captured bytes.
- **No flag: it goes straight in if it passes.**
  - The rule is one line in a constant.
  - A runtime flag would need prompt composition in three places: hands-free `verbalPromptFor`, the typed `ipcHandlers`, and
    the flight's bare arms, which read `P.*` from dist. That is more code than the rule.
  - A FAIL means it is never landed, so the decision does not need a flag. Rollback is reverting one commit. Earlier prompt
    changes (cue gate, header) landed the same way.
  - Cost: the flight cannot A/B the rule within the hour, because its bare and captured arms will carry the rule too. The bench
    is the A/B. The flight compares against 11-17/19/21/22.
- **Landing gates (only on PASS).**
  - TDD pins in `prompts.test.ts`:
    - the rule occurs exactly once in each verbal prompt;
    - it sits immediately before the "Still first person" bullet;
    - the existing `endsWith` pins (l.239, 245–246, 311, 321) and the l.231 pin still hold;
    - the rule contains no backtick.
  - Root tsc, `tsc -p electron/tsconfig.json` (6 known errors), and vitest.
  - Build, then a marker plus timestamp check on the dist.
  - **Benched = shipped:** new `VERBAL_TYPED_PROMPT === old.replace(ANCHOR, "\n" + RULE + ANCHOR)`, and the same for
    `VERBAL_WHAT_TO_ANSWER_PROMPT`, byte for byte against the pre-change dist.
  - Opus review of the diff.
- **To state in the landing commit.**
  - `cueArm.withCueRule` anchors on `SPOKEN_LENGTH_AND_DEPTH`, so `--cues` on a pre-rule captured hour will refuse loudly (it
    returns null). Today's flight arms (high, low, captured-high) do not use `--cues`.
  - The rule sits inside the `[ANSWER THE QUESTION'S STRUCTURE — THIS OVERRIDES THE LENGTH RULE…]` block, so that block's measured
    configuration (doc comment l.268–277) changes by one bullet. The bench measured exactly these bytes.

## 2. Bench design (a Sonnet implementer adapts; an Opus review of the adaptation comes before any call)

Folder: `natively-lab\sp\fix-1123\bench\`. Derive it from **`sp\overnight-1020\af\bench\`**, the newest captured-prompt
replay. Use the pairing of **`sp\bench-pairs.mjs`** (Sep), the paired blind design that measured the ±4-on-38 noise floor.

| Piece | Source | Adaptation |
|---|---|---|
| Runner | MAIN `electron/test/golden/interview60.answers.mjs` (unchanged, read-only) | Invoked as `node --import <fetch-ledger.mjs> --env-file=<MAIN .env> interview60.answers.mjs --model M --thinking L --tag X --captured <arm file> --only <ids>`, with env `NATIVELY_ROSTER=live40` |
| `common.mjs` | af | Paths → fix-1123/bench. SRC = 11-22 `interview60.prompts.json`. Ids = its 44 keys, which must equal live40 minus {EF02, RH15, RH20} (refuse otherwise). Drop af's frozen NOCUE/MP/SH/C1/S1 sets |
| `build-arms.mjs` | af | C = the 44 captures byte for byte. T = C with `"\n" + RULE` inserted before the anchor (§1). Gate refuses unless: the anchor occurs once; line count +1; exactly one added line equal to the rule; the user turn and all other fields unchanged; the manifest holds sha12 of both files |
| `run-bench.mjs` | af | Runs and arms are listed in the table below. Keep its resume, its stale-file refusal and its move-to-runs. Run both models in parallel (separate quotas), with arms interleaved C1 T1 C2 T2 within each model |
| `fetch-ledger.mjs` (new, ~30 lines) | — | Preload: wraps `fetch` and appends `{model, at, status, quotaId}` to `bench/ledger.jsonl`, where `quotaId` is the quota metric id a 429 body names (read from a clone of the response; nothing else of the body is stored). It **throws before sending** once a model reaches its cap (§5). The wrapper also refuses to spawn at the cap |
| `refilter.mjs` (new) | — | **The runner's chain lags the app's.** The app wraps the chain in `stripUnknownMarkers` as the OUTERMOST filter (`WhatToAnswerLLM.ts:467–475`) and then in `cutAtWordBudget(…, SPOKEN_WORD_GUARD)` (`:490`; `{limit 200, floor 120, ceiling 200}`, `verbalStreamFilter.ts:1082`). The runner (`interview60.answers.mjs:201`) applies neither. Graded text = `cutAtWordBudget(stripUnknownMarkers(stripSpokenNotation(stripSuggestionBlock(filterVerbalLines(filterCodeFences(stripCueBlock(raw)))))), SPOKEN_WORD_GUARD)` from MAIN's dist, fed char by char. stripUnknownMarkers is the gap; the header fix (`CUE_HEADER` in `stripCueBlock`, 40c20b11 + 199d7a30) is already in the runner's `verbalStreamFilter.js`. Grade that text, and run P0, T1, D1–D3, W1 on it |
| `export-pairs.mjs` | bench-pairs.mjs and af export-blind | One file per (model, rep), 4 files. Each holds the 44 (C, T) pairs plus that file's RE18 extra pairs (reps 3–6 go to rep 1, reps 7–10 to rep 2), so 48 pairs = 96 answers. The two answers of a pair sit **adjacent**; a seeded coin per pair (seed `blind:fix-1123:spoken-commands`) decides which arm comes first; keys are opaque `qNNN`; question and heard text use af's `questionOf`/`heardOf`. The key file goes in `bench/keyhold/`, outside every grader's allowed paths |
| Grader runner | `sp\fix-1122\grade-1122\run-graders.cjs` | Same frozen dispatch text, same flags, same allowed-tools form. The arm list becomes the 4 pairs files × g1/g2. Add af `launch-grader-b1.mjs`'s post-session checks: model pin in the transcript, memory ABSENT, tools ⊆ Read/Write/Edit, and a verdicts key set equal to the file's |
| `score.mjs` | af score-af + bars-af | Joins on the key, then applies the §0 bars (holes as in §4). Reports the N1 noise readout. Integrity refusals = VOID |
| `cal.mjs` | af cal-af | Known answers, no network (a stub `fetch` that counts; per memory: a mutant once made a cal run a real sitting). It must show each of these FAILs on a broken input, and pass on the intact one: the arms gate; the flag detector on every §0 known case; refilter (below); the ledger cap; the daily-vs-transient 429 classifier (§4); the pair coin/key round trip; every bar in §0 broken one at a time, including the hole accounting of §4 |

Refilter calibration (in `cal.mjs`): the refilter
- equals the runner's `spoken` on a marker-free stored answer under 120 words;
- strips a planted `__S1Q05__` mid-sentence (stripUnknownMarkers);
- consumes a `__SPOKEN ANSWER__` line placed directly after a cue block (stripCueBlock);
- keeps `__init__`;
- cuts a 260-word answer exactly as `cutAtWordBudget` with `SPOKEN_WORD_GUARD` does.

Runs (both arms use the same captured bytes except for the one inserted line):
| Model / thinking (as in-app) | Full set | RE18 extra | Successful calls |
|---|---|---|---|
| gemini-3.5-flash-lite, HIGH (front leg) | 44 ids × C,T × reps 1–2 = 176 | RE18 × C,T × reps 3–10 = 16 | 192 |
| gemini-3.1-flash-lite, LOW (back leg) | 44 × 2 × 2 = 176 | 16 | 192 |

- That gives RE18 n = 10 per arm per model, 20 per arm pooled.
- The extras need one tag per rep (the runner stores by id), so there are 32 single-call runner invocations.
- Each leg is benched alone. The hedge race (back leg from 5 s) is not reproduced. On 11-22 the two legs answered 25/24, so both
  carry equal weight.

## 3. Grading
- **Instrument:** the flights' frozen grader prompt, MAIN `electron/test/golden/interview60.grader-prompt.md`. Its file
  sha256/12 was `dfed74d41014` on 2026-11-23 (last commit 2026-09-14). Before grading, confirm that the path has no commit since
  the 11-22 grading. Scores are correctness, on_topic and delivery, each 0–2.
- **Graders:** Opus only, `claude-opus-5-5`, through `natively-lab\sp\claude-grader.cjs` (its own token; it refuses without one).
  - Flags: `--setting-sources project,local`, `--strict-mcp-config`, tools Read/Write/Edit.
  - **One at a time, never in parallel.**
  - 2 graders (g1, g2) per pairs file, each in a fresh cwd.
  - **Usage check:** read get_usage before every grader launch. Above 85 % of the 5-hour window, launch nothing and pause until
    it is below. The deadlines in §6 still apply during a pause.
- **Blinding:** the grader sees only `qNNN` keys, the question, the heard text and the answer. It never sees the arm, model, rep,
  key file or rule. The adjacent-pair design lets one grader's severity cancel within a pair.

## 4. VOID, holes and quota (the scorer refuses to compute a verdict on any VOID)
- **Holes.** A hole is a missing answer, an answer whose `finish` ≠ `STOP`, or an answer stored with a `transientError`.
  - VOID if, after the wrapper's 3 passes, a (model, arm, rep) block has more than 2 non-RE18 holes, or a model has fewer than
    9 of 10 RE18 answers per arm.
  - Non-RE18 holes of 2 or fewer are dropped from BOTH arms of that block (paired), and N1's 172 shrinks by the same count.
  - RE18 holes (P0/T1/T2): a missing T RE18 answer counts against T: it counts as a flag form, as not acceptable and as
    delivery 0. A missing C RE18 answer counts against P0 (no flag form) and as acceptable in T2's C count. Thresholds stay
    "of 20".
  - After a paired drop, N3 counts an id when all its remaining C answers are acceptable and at most 1 of its remaining T
    answers is (an id with fewer than 3 remaining pairs is skipped and listed). N4 compares acceptable counts over RH13's
    remaining pairs.
- **Quota.** VOID on a daily-quota 429 on either model, or on a model reaching its cap (§5) before its runs finish. All calls
  stop at once.
  - A 429 is daily-quota only if `fetch-ledger.mjs` recorded a `quotaId` containing `PerDay`. A 429 with no `quotaId` is
    transient. A VOID reached by exhausting the cap on transient errors is resumable under "One resume".
  - Any other 429, and every 503, is **transient**: it counts against the 260 cap and is retried by the wrapper's passes.
  - `cal.mjs` case: a 429 with no `quotaId` must be classified transient.
  - Precedent: A8 was lost to a transient 429 read as day exhaustion.
- **Grader.** A grader session fails its checks (not pinned, memory loaded, tool outside Read/Write/Edit, or invalid verdict
  keys) after its one relaunch.
- **Dist.** The dist filter differs from MAIN `199d7a30`'s build. Check `unknownMarkerFilter.js` and `verbalStreamFilter.js`
  sha16, recorded at start; dist built 2026-11-22 08:30Z.
- **One resume.** A VOID caused by holes or transient 429/503s may be resumed once, for the missing calls only and within the
  caps, if the resume starts before 14:00 TST. Otherwise the verdict is VOID and the rule stays out. A resume after a cap VOID
  raises that model's cap to 330 (500 − 170, keeping §5's ≥ 170 for the flight; lower it by the same rule if
  `quota-ledger-today.mjs` shows other use). Every other resume stays within 260.

## 5. Budget (free tier only, no paid key)
- **Quota today (read-only ledger at 11:19 TST, reset 10:00 TST):** 0 used, 500 headroom on each lite model.
- **Gemini cap, enforced by `fetch-ledger.mjs`:** **260 HTTP attempts per lite model**: 192 planned plus 68 for retries.
  - The flight then keeps ≥ 240 per model against its ~100–150 need.
  - Run `quota-ledger-today.mjs` before the first call. If either model has used more than 70 today, lower that model's cap so
    that at least 170 remain for the flight.
  - Run it again after the bench with `--extra-requests <ledger count>`.
  - No other model is called.
- **Graders:** 8 sessions planned (4 files × 2), **at most 10** (one relaunch each for up to 2 failed sessions). Each session
  grades one file of 96 answers. No other Claude calls are made for grading. (under cut 1: 2 files of 106, 4 sessions, at most 6).

## 6. Timeline (TST; the flight starts ~17:00)
| By | Step |
|---|---|
| 12:45 | Adapt the bench, `cal.mjs` all OK, Opus review of the adaptation; record the registration sha |
| 13:45 | Gemini calls done (both models in parallel; ~192 sequential calls each at ~5–10 s + 1.5 s pacing) |
| 14:45 | Pairs exported; 8 graders run serially (~3–5 min each), each after a usage check (§3) |
| 15:30 | `score.mjs` verdict. **Hard deadline: no verdict by 15:30 means the rule stays out** |
| 16:30 | On PASS: land (TDD pin, constant), gates, build, benched-equals-shipped check, Opus diff review, pass record. If this is not done by 16:30, the rule stays out even though it passed |

Cuts if late (pre-registered, in this order):
1. **If the call phase starts after 13:15, or rep 2 is not complete by 14:15.**
   - Drop full-set rep 2 on both models (a partial rep 2 is discarded and never graded).
   - Keep RE18 at n = 10 per arm per model by running reps 2–10 as extras.
   - Scale the bars: N1 becomes T ≥ C − 4 (of 86); N3 becomes "≤ 1 id with C 2/2 and T 0/2"; N4 becomes T ≥ C − 1 of 2.
     The N1 noise readout (C rep 1 vs rep 2) is not available and is reported as such.
   - This leaves 2 pairs files and 4 grader sessions. Every other bar is unchanged.
   - Each model's single pairs file holds the 44 rep-1 pairs plus RE18 reps 2–10 (53 pairs = 106 answers).
   - Under N3, an id with a dropped pair is skipped and listed.
2. **If grading is still running at 15:15.** No partial reading; the rule stays out.
3. **If `cal.mjs` is not all OK, or the adaptation's Opus review is not approved, by 14:00, or the call phase has not started by
   14:00:** no bench today and the rule stays out.
4. **Usage above 85 % of the 5-hour window before a grader launch:** pause (§3). A pause that runs into cut 2 or the 15:30
   deadline keeps the rule out.

## 7. Not covered (residual risks)
- **The typed-chat path** receives the rule but is not benched.
- **The hedge race and Live** are not covered. Live-path answers carry flags too (census live 5) and their prompt is untouched.
- **Other questions with flags.** The roster has no other in-app item with flags, so generalisation beyond RE18 rests on
  one item plus D2. Name-stripping is tested on 5 non-RE18 command-naming ids (RE02, EF01, RE06, RE17, EF07) through N1–N3 only.
- **Example leak.** The tar example's topic matches no roster question, and its words occur in 0 of 608 recent answers, so
  D3 sees every id. Paraphrases of the example are not detected.
- **n = 20 RE18 answers per arm** detects a large effect only. A small delivery gain would read as a FAIL.
- **Clustered RE18 grading.** RE18's 20 answers per arm are graded in 4 files by 2 graders each; grader severity is shared
  within a file, so T2 has less independent evidence than n = 20 suggests. Under cut 1 the 20 answers sit in 2 files, so
  clustering is heavier.
- **Marker leaks are rule-independent noise** (5 of 421 recent arm answers after unknown-marker stripping), so D1's marker
  bar has slack +2 and its per-id list has no bar.
- **N1 is tighter than noise** (§0): a harmless rule can FAIL N1. Accepted, because a false FAIL only keeps the rule out today.
- **Flag detector limits.** `dash soft` (single dash + word) escapes T1; `a dash I…` prose hits it (§0).
- **Grader drift.** The Opus 5 → 5.5 strictness shift is held fixed by the pin, but bench and flight numbers are only
  comparable within the same grader.
- **Result record.** `passes/2026-11-23-spoken-commands-bench.md` plus INDEX, committed with the landing, or alone on FAIL.

## Rulings (where Revision 1 departs from or adds to the review's fix text, verified against the real files)
- **R1 (finding 4).** The review's widened `cliFlag` prefix must apply to BOTH census conjuncts: census `cliFlag` is
  `A && B`, and B (`(?:^|\s)--[a-z]|(?:^|\s)-[a-z]\b`) alone still misses `(--hard)` and `"--hard"`. Pre-checked offline
  (scratch `flagcal.cjs`, no network): all 12 HIT and 6 NO-HIT cases above OK, plus `use git reset --hard here` hit and
  `a well-known trade-off` / `it is -5 degrees` miss (the census self-test cases). The unwidened census `cliFlag` misses
  `(--hard)`, so the cases discriminate. The review names `dash soft` as a miss but its widened regex does not catch it;
  catching it would also hit `a dash of salt`, so it is recorded as a known limit instead.
- **R2 (finding 8).** The runner keeps only `HTTP 429`, not the body (`interview60.answers.mjs:167`), so "the error body names a
  per-day metric" is not observable from the records. `fetch-ledger.mjs` therefore records the 429's quota metric id. The
  lead's "≥ 3 calls spaced ≥ 60 s" rule is added for a 429 whose body names no metric. (Superseded by Revision 2 change 5: a
  429 with no `quotaId` is transient.)
- **R3 (finding 11.4).** The review makes high usage VOID; the lead's instruction and the global usage rule make it a pause.
  Revision 1 pauses, bounded by the existing deadlines, so the outcome on a long pause is the same (rule out).
- **R4 (finding 3).** With `cutAtWordBudget` in the chain, refilter equals the runner's `spoken` only below the budget floor,
  so that calibration case is limited to an answer under 120 words. Locations confirmed: `cutAtWordBudget` at
  `WhatToAnswerLLM.ts:490`, `SPOKEN_WORD_GUARD` at `verbalStreamFilter.ts:1082`, `CUE_HEADER` at `verbalStreamFilter.ts:428`;
  `unknownMarkerFilter.ts` strips only `__[A-Z][A-Z0-9_]*__`. The app's `stripModelSentinel` removes an app-injected sentinel
  that a direct API call never carries, so it is not added.
- **R5 (re-check).** The docker example was replaced by tar. The docker example overlapped 4 benched ids (3 by question, plus
  RH18 by answer), and its positive half dropped the tool's name.
- **R6 (controller ruling, pre-call).** N2 becomes: at most 1 id wrong by BOTH graders in some T answer and wrong in no C
  answer, and that id is not one of the 6 tool-naming ids (RE02 EF01 RE06 RE17 EF07 RE18); total wrong (either grader)
  T ≤ C + 2. Reason: re-check 2 estimated a 20–40 % false-FAIL rate for the "0 new wrong ids" form (recent wrong rate about
  0.4 % per answer), and the rule acts only on tool-naming answers, so a new wrong on one of those ids still FAILs.

Hash procedure: sha256 over this file's UTF-8 bytes up to and including the newline that ends the line before the final line;
first 12 hex. `node -e "const s=require('fs').readFileSync(process.argv[1],'utf8');const i=s.trimEnd().lastIndexOf('\n');console.log(require('crypto').createHash('sha256').update(s.slice(0,i+1),'utf8').digest('hex').slice(0,12))" <file>`
sha256/12 (Revision 3): 3af6c320e1bd
