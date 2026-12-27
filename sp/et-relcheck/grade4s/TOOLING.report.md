# TOOLING.report — 4-source check (prereg rev 2a, sha256 4f715d17...c444 verified; no model was called)

Files (all in et-relcheck\grade4s\): lib4s.mjs (pins, detector, Live rows, normaliser, shuffle), build-blind-4s.mjs, launch-grader-4s.mjs, score-4s.mjs, cal-4s.mjs.
Every tool re-hashes the prereg and the 7 pinned files (full sha256) and refuses on any change. Output: ids and numbers only.

## build-blind-4s.mjs
- Mains = I items without `parent` (31; EASY 20, HARD 11); Q.level == I.route on all 47; A's ids == mains; A's sha checked by prefix/suffix, full sha printed (bf05b5c5...cde9f685, full value recorded in keyhold\build-record-4s.json).
- Live sources are read through analyze.mjs's OWN source text (the function region is sliced out and evaluated; analyze.mjs is never imported, because its top level rewrites summary.json). Outcome mapping, graded text, detectability times as in the prereg.
- One normaliser; seed `blind:4source:et-relcheck:v1`; random keys `k<6 hex>`; 124 items -> 4 files of 31 (`blind\pairs.4s-N.json`, shape {model, rubric, items[key,id,kind,level,topic,question,heard,source,answer]}, model+rubric text from A's judge pairs file; question = I.text).
- Key map -> `keyhold\key-4s.json`; its sha256, the seed, every input sha and every packet sha -> `keyhold\build-record-4s.json` (written at build time, before any grader).
- B refusals: files absent; run.json older than 120 s required (a fresher file may still be in production; seam --allow-fresh); any of the 47 items not played; model/level not the registered one (bare = gemini-3.8-live).
- `--dry-without-B` writes A, C, D only, into grade4s\dry\ (never blind\ or keyhold\).
- Status at the build: the real run was REFUSED because bare-r1.json was 34 s old (B in production). Not yet built for real.

## launch-grader-4s.mjs (not run)
Hand-derived from launch-grader-rd.mjs (same machinery import, argv, probe gate, dispatch text used in place from router-default\grade\rd-grader-dispatch.txt). Changes: tags `4s-N.g1|g2`, packet dir grade4s\blind, no run folder, no test seams, attempt > 2 refused, a real launch also needs the prereg/pins intact and the build record with a matching key sha and packet sha. Order: cwdprobe-1, cwdprobe-2 (pinned), cwdprobe-3 (alias read), then graders, at most 2 at once. Verified with `--plan` and `--dry-run` on a scratch copy (plan, argv, permission rules, dispatch audit all produced; every refusal path tried: unpinned model, attempt 3, dry build record).

## score-4s.mjs
Order: pins -> A sha -> build record -> ALL 8 verdict files present and valid (else REFUSED, key not opened) -> launch audit (last attempt per tag: exit 0, memory ABSENT, pinned model, tools Read/Write/Edit, launcher sha, pairs/verdict sha bound; > 2 attempts = VOID) -> key opened -> Live rows recomputed and compared with the run-file shas of the export -> tables, latency, detectability, decision.
Prints per source EASY/HARD joint + per-grader acceptable/wrong, no-fallback and fallback (substituted count), latency (reported only), detectability, and the four-clause decision per Live source.

## Calibration (cal-4s.mjs: 42/42 as expected)
- Synthetic scorer (A: HARD 9 acceptable + 2 wrong, n 11): all-acceptable X -> CANDIDATE; acceptable 7 (boundary) -> CANDIDATE, 6 -> NOT (acceptable only); 3 wrong vs A's 2 -> NOT (wrong only); 4 apologies at 1 s -> NOT (substituted only), 3 -> CANDIDATE; fallback turns 3 apology-wrongs into 0 (no-fallback beside); grader disagreement = neither; on_topic 1 not acceptable; EASY damage does not touch the HARD decision.
- Latency alone: one HARD apology at 4.0 s -> NOT A CANDIDATE on detectability only; at 2.0 s and exactly 3.0 s -> CANDIDATE; 3.001 s -> NOT; one HARD non-answer -> NOT on detectability only; EASY apology ignored.
- Missing graded item, missing grader, missing Live row -> throws naming the id.
- Detector: our rows for low-r1 / medium-r1 vs analyze.mjs's summary.json rows: 0 mismatches in outcome, startMs, endMs (31 mains each).
- End to end through the real files on the dry export (A, C, D) with synthetic verdicts: all-acceptable runs; damage planted on C's keys lands on C only (so the key un-mapping is right); D's HARD apologies graded wrong -> no-fallback wrong 3, fallback wrong 0, substituted 3; missing verdict file, out-of-range score, missing key, extra key, malformed JSON -> REFUSED; real build without B -> REFUSED, nothing written.

## Findings to know before the flight
- On the existing runs, C's HARD apology (RH19) is detected at 12.0 s and D's (RH07, RH12, RH20) at 7.8, 6.0, 8.4 s. The detectability clause (p90 <= 3.0 s) therefore fails any variant that apologises once on a HARD main; with an all-acceptable grade, C and D are NOT A CANDIDATE on that clause alone. A non-answer can never pass (>= 30 s). This is the prereg as written, not a tooling choice.

## Not mechanical / corner cases
- B's re-run decision (notplayed / abnormal close, from the summary line) and the record of B's code diff vs the harness sha stay with the controller; the build prints the numbers and the pinned harness sha only.
- "Memory ABSENT in each transcript" is enforced from the launcher's record (the launcher re-reads the transcript); the controller still runs check-grader-memory as in earlier runs.
- A non-answer whose holding turns all have empty text: prereg silent; the tool grades the literal `(no answer)` and uses the 30 s rule. Does not occur in C or D.
- An `error` turn is graded on its own text (the apology); an `answered` item with errAfterAnswer is graded as answered (as the prereg says).
- grade4s\dry\ holds the dry-export test artifacts (A, C, D); harmless, delete at will. It is never read by a real scoring.

## fix round 1 (review TOOLING-review.md: APPROVED WITH FIXES)
- F1 fixed: detectability clause = no non-answer AND p90 <= 3000 ms (score-4s.mjs). Case: 10 HARD apologies at 1 s + 1 non-answer (p90 <= 3 s) -> clause FAIL. Watched FAIL with the old condition (59/60), pass after.
- F2 fixed: `launchProblem` exported; cal feeds synthetic records: clean -> null; memory LOADED, model not pinned, 3 attempts (VOID), exit 1, tool outside Read/Write/Edit, other launcher sha, no record, verdicts edited after launch, pairs edited after launch -> each refused. Pre-grade refusals now seamed (`verifyPins({prereg, files})`, `checkAFile(file)`, `loadItems({iFile,qFile})`) and tested on changed copies: prereg +1 byte, analyze.mjs +1 byte (names Detector), A file 1 byte short, Q.level != I.route (names the item).
- F3 fixed: `--b-run bare-r1|bare-r2` (anything else refused), recorded as `bRun` in build-record-4s.json, read from the record by the scorer. Cal: bare-r9 refused; bare-r2 reads bare-r2.json. Controller still runs analyze.mjs on B and records its summary line BEFORE the real build.
- F4 left as is (rubric field inert; its sha is recorded). F5 add to the result note's limits: each pairs file holds 2-4 answers to the same question, so graders may grade relatively; no source leak.
- Re-run: cal-4s.mjs CAL PASS 60/60; `--dry-without-B` build re-run (same key sha ef4f5d85...).
