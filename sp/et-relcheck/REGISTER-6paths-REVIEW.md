# Review: REGISTER-6paths.md rev 1 (sha d3da1517...fa98, verified) — 2026-10-16

**Verdict: READY WITH FIXES** (F1–F4 must land in a rev 2 before the build; F5–F8 are wording/limits).
No model calls, no .env, no answer text read. Evidence: the r2 run dir
`electron/test/golden/interview60.runs/2026-10-13T03-23-31-b1-final-r2` (timeline, prompts.json ids/`at`/question tails,
answer-file ids, verbal-diag.log `[Router]` lines), bundle-1/flight/grade-r2/score-b1-r2.final.out.txt.

## Controller's concern: A has no follow-ups
- Confirmed: A (`..._high.json`, bare 3.5-lite HIGH) holds the 31 mains only (incl. RH15, RH20).
- **The replay is already done.** The r2 flight wrote `interview60.answers.gemini-3.5-flash-lite_captured-high.json`
  = the app's captured prompts replayed on 3.5-lite HIGH: 43 items, **14 of 16 follow-ups** (missing EF02, EF07: no
  captured prompt). Never graded ("REPORTED captured-high: not graded").
- Pairing checked for the 14 follow-ups: every prompts.json `at` lies inside its item's play window (3.4–8.3 s after
  playedAt) and the question tail is in the prompt; EF05's prompt says "detective" (STT of "detect it"), same item.
  r2 postdates the dcefca0 pairing fix. No mis-key found.
- **Ruling: use the existing captured-high follow-up answers (14), graded in the new batch; do NOT re-replay**
  (a re-call is a second sample with nothing gained; the flight's own replay is the r2 sample).
  Label it A' (captured app prompt, with chain context), not A: mains stay bare-A, follow-ups A' — say so.
  EF02, EF07 stay `n/a` (2 items) for P6 and for rescue.
- **Do not substitute the in-app r2 verdicts for P6.** In-app is a different system (3.8-Live router session shows
  easy-answer turns; HARD/invalid go to the hedged pipeline), a different batch, and its Live answers are not the harness
  bare-Live that P6 composes. Report it as a reference row only: in-app r2 mains 29/31, follow-ups 15/16 acceptable
  (score-b1-r2.final.out.txt).
- Fix line: "P6 follow-up slot (HARD-routed) = A' = captured-high r2 (sha recorded), 14 graded in the new batch; EF02,
  EF07 n/a. Rescue on follow-ups uses A' (14). In-app r2 shown beside as reference, not composed."
- Verify before use: captured-high ran at the same thinking level (HIGH) as A — read it from the flight code/report, not the filename.

## Findings
- **F1 (must) REAL counts are wrong.** Register: 52 turns, 20 easy / 19 hard / 13 invalid. Inside the timeline window
  (startedMs..endedMs by q_at): 48 route lines = **47 turns, 18 easy-answer / 16 hard / 13 invalid**; every one of the 47 items
  has **exactly one** turn (no item missing, none with two). The whole 10-13 log: 50 lines, 19/18/13. No reading gives 52/20/19.
  Fix: "47 turns in window, one per item; 18/16/13. The build refuses unless every item has exactly one turn."
- **F2 (must) `superseded=` is not always present.** RH09 (turn 22) has two route lines; the first has no `superseded=` field
  (a late route line, the same pattern as the 10-06 session). Both say hard, so no effect here, but the rule is not mechanical.
  Fix: "per turn, the LAST route line; a line without `superseded=` counts as not superseded; superseded=yes lines dropped."
- **F3 (must) invalid → ORACLE hides the real P6 behaviour.** 13/47 items are invalid: HARD mains RH03 RH05 RH07 RH12 RH17
  RH18 RH19 (7 of 11), EASY mains RE09 RE14 RE20, follow-ups RH08 EF04 RH10. So REAL for HARD mains is mostly ORACLE.
  The app shows the pipeline on invalid, i.e. A for P6. Fix: "P6-REAL: invalid → A (as the app does). P1–P5-REAL: invalid
  → ORACLE, flagged, count per path." Other REAL vs ORACLE differences to expect: EF01 (follow-up) routed easy-answer.
- **F4 (must) rep is confounded with grading batch.** r1 mains reuse the old 124 verdicts; r2 mains are graded in the new
  batch, so r1 vs r2 differences mix sampling with batch drift (the register already admits relative grading per file).
  Fix: add A's 31 mains as anchors to the new batch (31 answers; old-vs-new agreement reported, not used in tables).
  New batch = 189 + 14 A' + 31 anchors = 234 answers (6 files of <= 40).
- **F5 latency for non-answers is undefined.** `(no answer)` items have no endMs; apology turns have a startMs that is not an
  answer. Fix: "latency over items with a graded non-apology answer; apologies and no-answer counted and listed, not in p50/p90."
  A' follow-up latency = its own `ttft` (A instrument, NOT comparable to Live).
- **F6 routed-item latency is computable** (source run's own startMs/endMs; P6 HARD from A/A' ttft). Hand-off not simulated is
  stated. OK.
- **F7 rep pairing.** A/A' is one sample used in both reps: report the A/A' row once and say rescue counts in r1 and r2 share it
  (not two observations). bare-r2 gate (file >120 s old, 47 played, summary line) is mechanical. OK.
- **F8 weak** = neither acceptable nor wrong, incl. grader disagreement: mechanical from the two verdicts. OK. Per-grader counts
  beside joint: OK. Label P6 "proxy of today's path" (bare Live + bare A/A', not the app's router session or hedge).

## Not checked
lib4s extension and new packet builder (not written yet); captured-high thinking level; I.route of RH15/RH20; the answer
texts (not read, by instruction).

## Re-check rev 2 (sha 610d4bd3...a7f5, verified) — 2026-10-16

**Verdict: NOT READY.** F1–F8 and the A' ruling are all CLOSED. Three report rules that rev 2 introduced are not
mechanical. Pin them in a rev 2a (wording only; the batch composition does not change) BEFORE the first grader,
because once grades are seen any choice between readings is post hoc. No model calls, no .env, no answer text read.

| Item | Status | Evidence in rev 2 |
|---|---|---|
| F1 counts + gate | CLOSED | 47 turns, 18/16/13, one turn per item; the build refuses otherwise |
| F2 route-line rule | CLOSED | last line per turn; a missing `superseded=` counts as not superseded |
| F3 invalid mapping | CLOSED | P6-REAL invalid -> A/A'; P1-P5-REAL invalid -> ORACLE, flagged, counted per path; all 13 ids listed |
| F4 batch confound | CLOSED | 31 A anchors, kept out of tables; 48+141+14+31 = 234, 6 files of <= 40 |
| F5 latency | CLOSED | graded non-apology answers only; apologies and no-answers listed; A/A' ttft flagged not comparable |
| F6 | CLOSED | routed items carry their source run's latency; hand-off not simulated (stated) |
| F7 | CLOSED | the A/A' row is reported once; r1 and r2 rescue counts share one sample |
| F8 | CLOSED | weak is mechanical; per-grader counts beside joint; P6 labelled a proxy |
| A' ruling | CLOSED | sha 65f0da8d...; 14 follow-ups; EF02/EF07 n/a; HIGH-level build gate; no re-replay; in-app r2 is a reference row only |

Not mechanical (introduced in rev 2):
- N1 (must) Latency vs `nonanswer`/`silent`. The prereg (line 36) maps apology = `error` and non-answer = `nonanswer`
  OR `silent`, and grades the holding text of a `nonanswer`. Rev 2 excludes only "apology and `(no answer)`", so a
  `nonanswer` item (graded holding text; its startMs is not an answer) is neither clearly in nor out of p50/p90.
  Fix: "p50/p90 over the `answer` outcome only; `error`, `nonanswer` and `silent` are counted and listed by id."
- N2 (must) Rescue scope in P6-REAL. Rev 2 says "P6 HARD-slot items: rescue `n/a`" but does not say whether the
  13 REAL-invalid items (whose slot is also A/A') count as HARD-slot. Fix: "every item whose P6 slot is A/A' (HARD,
  or REAL-invalid) has rescue `n/a`."
- N3 (should) The last item's play window. "[playedAt, next item's playedAt)" has no next item for the last item.
  Fix: "the last item's window ends at endedMs."
- N4 (no effect) Route-rule order. If a turn's LAST line were superseded=yes, rev 2 does not say whether to drop the
  turn or take the previous line. The r2 verbal-diag.log has 0 superseded=yes lines, so it changes nothing here; one
  clause in rev 2a closes it.

Not checked: the captured-high thinking level (left to rev 2's build gate); outcome counts per Live run; the lib4s extension.

## Re-check rev 2a (sha 80fa2266...1fbd, verified) — 2026-10-16

**Verdict: READY.** No model calls, no .env, no answer text read.

- N1 CLOSED — Report 3 (lines 82-84): p50/p90 over `answer` outcomes only; `error`, `nonanswer`, `silent` counted and listed by id.
- N2 CLOSED — Report 2 (line 81): every item whose P6 slot is A/A' (ORACLE/REAL HARD, or REAL-invalid) has rescue `n/a`.
- N3 CLOSED — Routing (line 56): the last item's window ends at endedMs.
- N4 (no effect) not taken up; still changes nothing (0 superseded=yes lines in r2).

Unchanged vs rev 2: no rev 2 copy exists on disk, so no byte diff was possible. Checked instead against this
review's rev 2 evidence table: F1-F8 and the A' ruling all still read as recorded (47 turns 18/16/13 + gate;
last-line rule; invalid mapping + 13 ids; 234 = 48+141+14+31, 6 files <= 40; F6/F7/F8 text; A' sha 65f0da8d,
14 follow-ups, HIGH gate, reference row). The only new text is the rev 2a changes-list line and the N1-N3
clauses; batch composition unchanged. Cosmetic: header line 8 still names only rev 1's sha, not rev 2's.
