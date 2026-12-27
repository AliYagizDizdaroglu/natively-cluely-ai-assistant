# Tasks 6-7 report (SPEC-qwen-fallback rev 3)

Worktree `...\worktrees\qwen-fallback`, branch `fix/qwen-fallback`, from d960f05f. Nothing pushed; MAIN and its run folders only read; no app start, no network/Gemini/Ollama call.

## Commits
| Task | sha | What |
|---|---|---|
| 6 | daa0c9c7 | judge `answeredBy` (pairAnswers, exportParts, baseOf), tests T22 (judge part) + T23, LOW 1 revert (`DrillKind = 'router-drop'`) |
| 7 | none (lab only, not a git repo) | `fix-1125\smoke\read-smoke-qf.mjs`, `make-launcher-qf.mjs`, `launch-qf-smoke.cmd`; `fix-1125\grade-1125\tally.mjs` (Task 6 lab part) |

## Task 6
- `interview60.judge.mjs`: `answeredByIn()` reads the LAST `[Main] answer source: <m> (hedge|fallback)` line strictly inside a window. Plain pair: (effIdx, claimed full). Supersede: (supersede dispatch, superseding full). Extend: `answeredByExtended`, (extend dispatch, extend full). Head labels never read. Placeholder text and the `[No answer — ` sentinel give null. `exportParts(pairs)` strips both fields from the graders' items and returns the sidecar (all keys, undelivered = null). `--export` writes `interview60.judge.answeredBy<tag>.json`. `baseOf` adds the fields (only when the pair has them, so answer-pass pairs are unchanged), so the merged file keeps them. `run-graders.cjs` and the grader prompt are untouched.
- Tests (8 new, judge file 40/40): plain (hedge 3.1 and qwen-local), head-only/outside-window null, mid-answer re-ask `(fallback)`, failed redirect null, placeholder null, superseded (incl. no line -> null), extended (incl. lower bound), blindness + sidecar + merge.
- Mutations, each run on the judge file, each RED: head label read; `(fallback)` ignored; first line instead of last; no extend lower bound; placeholder check removed; supersede rule dropped; export leaks the field; merge drops the field; sidecar emptied; no head lower bound.
- Gates: full vitest 193 files passed, 2497 tests passed, 80 skipped; the one failing file is the pre-existing `interview60.prompts.test.ts` (no `dist-electron` in this worktree). Root tsc: 0 errors. `tsc -p electron/tsconfig.json`: the 6 pre-existing errors only.

## Calibration (`tally.mjs --calibrate`, read-only)
| Run | pairs with answer | agreement | per-model (sidecar = per-pair sum) |
|---|---|---|---|
| 2026-11-23T12-08-13-b1-final | 47 | 47/47 = 100.0 % | none 20, 3.5-lite 23, 3.1-lite 4 |
| 2026-11-25T03-37-44-b1-final | 47 | 47/47 = 100.0 % | none 23, 3.5-lite 24 |

- Calibrated the calibration: reading head labels drops 11-23 to 63.8 %; no head lower bound drops it to 57.4 %. "First line instead of last" is NOT caught (still 100 %): these runs have one hedge line per window (no re-ask or redirect). That rule is covered only by the unit test (spec R12).
- 20 of 47 (11-23) and 23 of 47 (11-25) pairs have `answeredBy` null AND no `won by` line in their window, so they agree trivially. Cause (read from the log, counts only): for those answers the claimed `[Answer] full:` is the Live router's (`[RouterAnswer] kind=live`) and lands BEFORE the hedge's `won by` / `(hedge)` lines. The hedge answer that runs beside it is not the delivered one. The spec's rule is followed (null), but null here means "Live router or unknown", not "no writer". A fallback flight's tally will show `none` for every Live-router answer.
- `tally.mjs --sidecar <file> --verdicts <file>...` (the per-writer join by key, `qwen-local n=<k>` row) is checked only on a synthetic 3-key file.

## Task 7
- `read-smoke-qf.mjs`: a copy of read-smoke-b1.mjs (b1 file and score-b1 untouched); every original row kept; `analyzeQf(lines)` is pure; rows QF-FLAG, QF-E, QF-S, QF-B (i)-(v), QF-ONLY, QF-TTFT, QF-CHAIN, QF-WARM; readings print ids, counts, times only. check-smoke-cues is reached by an absolute path into bundle-1.
- LOW 3: QF-B (v) accepts `window A -> B answers=` and `window A -> B (meeting end) answers=`; self-test has a fixture for each (and one with both, one with neither). A run that ends inside OPEN before OPEN+M owes no HALF-OPEN.
- `--self-test --real-log <log>`: the original 24 b1 cases (unchanged) + 27 QF cases, `SELF-TEST PASSED`. QF cases: 4 passing fixtures; one failing case per row/sub-bar (QF-FLAG; QF-E; QF-S x3 incl. failed-turn and superseded = not exercised; QF-B (i)-(v) and HALF-OPEN-due-but-missing; QF-ONLY; QF-TTFT x3; QF-CHAIN x4; QF-WARM), each flips exactly that row; a report-content check; and the real 11-24 smoke log (`2026-11-24T11-31-38-b1-smoke`): QF-FLAG FAIL ("not on"), the other 7 QF rows FAIL "no drill".
- Reader mutations (all RED): either window form dropped from the regex; E/S order not required; answer-failed ignored; interrupts ignored; (i), (ii), (iii), (iv) removed; QF-ONLY stall listing; fence/cue-words not checked; TTFT deadline / failed / first-token; WARM order.
- Whole-reader smoke on the 11-25 b1 smoke folder (read-only, `--reread`, output to scratch): original rows read as before; QF rows FAIL "no drill" as they must.
- `launch-qf-smoke.cmd` = `launch-b1-smoke.cmd` through `make-launcher-qf.mjs` (ASCII, CRLF, diff checked): adds `NATIVELY_QWEN_FALLBACK=1`, `NATIVELY_QWEN_BREAKER_MIN=3`, `NATIVELY_DRILL_GEMINI_FAIL=both@4,both@8,stall@6,stall@10,b31@32-34`, the other QF overrides unset, `NATIVELY_QWEN_SHADOW` empty; `NATIVELY_FAULT_DRILL` unchanged (guard-b1 pins it); b1 tools found in bundle-1 by wildcard; reader is read-smoke-qf.mjs. Never executed.

## Controller rulings
- LOW 1 done (in daa0c9c7). LOW 3 done (above).
- LOW 2 accepted, not fixed: a b31-drilled answer whose 3.5 winner dies mid-answer is re-asked on the REAL 3.1-lite model (the re-ask is not a hedge leg, so it is not drilled and not counted). The breaker count and OPEN timing are unchanged.

## Concerns / not shown
1. Live-router answers show as `answeredBy` null (see calibration). If the fallback flight should split them out, the judge needs a `[RouterAnswer] kind=live` rule; not in the spec, not added.
2. R10 turn naming: the spec's literal "latest `answer queue: start`" would pick a stale turn for an unqueued answer (only 3 of 49 answers log a start line on 11-24). I used the MORE RECENT of the latest start and the latest `dispatch: answer`. A dispatch-named drill has no turn number, so "answer failed" is any such line within 30 s of the drill line.
3. QF-CHAIN needs an `[Answer] full:` line after the Qwen leg start. If the Live router delivers the drilled answer first, no hedge full line exists and QF-CHAIN FAILs ("no full line"); the drill smoke will show whether that happens.
4. QF-ONLY on a run with no drill and no qwen starts is FAIL ("no drill, vacuous") by design, so an un-drilled run cannot pass.
5. `launch-qf-smoke.cmd` keeps `NATIVELY_FLIGHT_COMMIT` of the b1 launcher (f6ebf1c4...): it must be regenerated with the landed commit; guard-b1's behaviour with the new env names and the unmodified dist proofs is unverified until the real run.
6. The fixtures are synthetic from the format of the code's own log lines (qwenFallback.ts / LLMHelper.ts / faultDrill.ts); the only real-log check is the negative one (11-24). A real drill log has not been read.
7. Task 7 has no git commit (lab files are outside any repo); the Task 5 build + dist marker gate named in the spec is not part of 6/7 and was not run.

---

# Addendum: final-review findings 2, 3, 5, 8, 10

## Finding 5 (judge), commit 6178d3ec
- A claimed full text equal to a `[RouterAnswer] kind:"live"` capture after the pair's start gives `answeredBy = gemini-3.8-live` (also for supersede and extend). 4 new tests, red first (2 red before the change; the "capture before the dispatch" test goes red when the start bound is removed). Judge file 44/44.
- `tally.mjs --calibrate` now checks every Live-delivered pair (label AND text) beside the won-by check:

| Run | Live-delivered | Agreement | Per-model (sidecar = per-pair sum) |
|---|---|---|---|
| 2026-11-23T12-08-13-b1-final | 20 (label and text agree 20) | 47/47 = 100.0 % | gemini-3.8-live 20, 3.5-lite 23, 3.1-lite 4, none 0 |
| 2026-11-25T03-37-44-b1-final | 24 (agree 24) | 47/47 = 100.0 % | gemini-3.8-live 24, 3.5-lite 23, none 0 |

  The 11-25 mis-credit is gone (3.5-lite 24 -> 23, Live 23 -> 24). All 47 pairs now have a writer on both runs (before: 20 and 23 were null). A first run of the extended calibration with a broken regex failed 20/47 and 24/47, so the check can fail.

## Finding 2 (reader)
- QF-CHAIN: when the full line is Live's (a live capture equals it) or missing, the chain is read from the turn's `shadow`/`appended` capture; the reading says `chain read from router capture (Live shown)`. Fixtures: Live shown + clean capture (pass), no full line + clean capture (pass), capture with `__MORE__` (flips QF-CHAIN only), Live shown with no pipeline capture (flips QF-CHAIN only).

## Finding 3 (guard copy)
- `fix-1125\smoke\guard-qf.mjs` is GENERATED by `make-guard-qf.mjs` from guard-b1.mjs (bundle-1's file untouched; node --check ok). The launcher (`make-launcher-qf.mjs`) calls the copy, sets `NATIVELY_B1_QF=1`, and checks the copy exists.
- Added: the 8 names in the .env list (10a); row q1 (exact env: fallback `1`, breaker min `3`, other QWEN overrides unset, shadow empty, drill spec exact; .env names; BUILT `describeQwenFallbackAtStartup(env)[0]` exactly the expected line; BUILT `parseGeminiFailDrill` ok with 5 tokens; any other b1 kind needs fallback and drill absent); `llm/qwenFallback` and `llm/qwenLocal` in the stale-build list (QF only).
- Calibration `guard-qf-cal.mjs --main <MAIN> --dist <dist>`: GUARD-QF CAL PASSED (33 checks). Synthetic inputs only; the real .env was never opened (a synthetic `--env-file`); only names printed. Each of the 8 stray .env names refused; every wrong env value refused; the intended arm passes against a dist compiled from the worktree source; end to end through the real copy with the launcher's own `set` lines: a stray `.env` QWEN line is refused at q1, and the intended arm gets past the env and .env parts and stops only at "qwenFallback.js does not load" because MAIN has no build of it yet.
- Not covered: the copy's later rows (b1 proofs on the new build, HEAD pin 10b, host state) run only in the real smoke; q1 and the precheck use the bundle-1 smoke precheck stamp file, unchanged.

## Findings 8 and 10
- Spec section 7 turn-naming text amended; a "rev3a" note appended to SPEC-qwen-fallback.md.
- b1 rows the drill can move (the reader prints this as INFO each run): **S-H** (a drilled answer may be slow, fail or be superseded by design: its router dispatch, matched within 3 s of the drilled `dispatch: answer`, is excluded from "unanswered" and listed as INFO; any other unanswered dispatch still fails; self-test fixture), **S-CUE** (check-smoke-cues counts every answer incl. drilled Qwen cue blocks; not separable here, so it can still FAIL: read QF-CHAIN beside it), **D1/D2** (only when a drilled answer falls in the router-drop or ear-mute window; the reader reports whether any does). Not moved: S-SL, S-FLAG, OBS, S-R1/S-R2.
- Self-test after all changes: SELF-TEST PASSED (b1 cases + QF cases incl. the 4 Live-shown ones and the S-H drill case + the real 11-24 log).

## Concerns
- S-CUE remains a possible false FAIL on a drill run (needs check-smoke-cues to split drilled answers; not done).
- `make-guard-qf.mjs` must be re-run if guard-b1.mjs ever changes; the copy has no sha link to it.
- The dist used for the built-code calibration was compiled with ad-hoc tsc flags (two type errors from the flags, JS still emitted); it is the real source but not the project build.