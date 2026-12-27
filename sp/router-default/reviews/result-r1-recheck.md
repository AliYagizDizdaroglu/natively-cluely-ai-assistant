# Re-check: RESULT-flight-r1.md (+ staging pass record, INDEX row) — CHANGES

Reviewer: fresh Opus agent, 2026-10-07. Files only; no git, no model calls; ids, counts and hashes only.
Verdict INCONCLUSIVE is correct and follows §6.1 as written. Every number re-derived from source matches. Changes are
one IMPORTANT gap for the r2 decision and five minor precision fixes.

## What was re-derived (all MATCH)

| claim | source re-read | result |
|---|---|---|
| bars, verdict, scorer/reader sha12, score-r1 vs final diff (arms + 10→13 slots only) | score-r1-final.txt, score-r1.txt, sha256 of files | match (4c6a5cffb497, 87fbf677af9b, 50e0bc95bfb0, 2d17df40226e, 7f55e63ece05) |
| decisions 21/15/9/2, 47 in-hour + 2 outside, speed, words, shadow, router down 0.01 | RUN-READ.txt | match |
| misrouted RH04 RH05 RH07 RH08; EASY missed RE09 late, RE14 nrt, RE20 late; HARD late 7 (list), nrt RH19 | natively_debug.log decision lines mapped by playedAt+1150 | match (my own mapping, 47 in-hour, 0 multi) |
| blind L 19/21 (RH08, RE06 both c1/o2), S 21/21, 0 wrong | key-rd.json + 8 blind verdicts | match |
| in-app 44/47, mains 28/31, fu 16/16, weak RE06 RH09 RH19; high 28 (weak RH07 RH12 RH19); low 28, wrong RH19, weak RH18 RE18 | pairs + verdicts | match |
| 16 launch records, all memory ABSENT; 3 attempt-1 exit 1, model "", tools {}; attempt 2 13:17:24–13:20:06Z exit 0 pinned; pairs/verdicts sha12 bound | launches.jsonl (4663960e6d73) | match |
| registration seal 4a9acfdef836, HEAD fade67f, code 19937ab; T 00:00:03.9Z, FLIGHT EXIT 0 03:40:25; dist proofs unchanged | ARMING-flight-rd.md, MAIN passes copy, flight.done.json, flight-rd.launcher.log | match |
| prompts.json sha12 c0a71cc06961, 42 keys, no key RE06 RE09 RE17 RE18 RE20 | prompts.json | match |
| 17 mis-keyed, chains exactly as written, RE04 own 0.00 graded c1/o1 | last [INTERVIEWER] line vs roster question and heard text | match |
| on-topic 0 = correctness 0 = the 16 listed ids; other 12 verdict files 0 on-topic-0 | verdicts | match |
| reader's "captures MATCH" never reads prompts.json | router-hour-read.mjs (no "prompts" anywhere; lines 281, 293 read router capture files) | match |
| chain RH09→RH10→RH11→RE09 has no Live-shown turn | router-live ids (21) | match |
| re-fly quotes §6.1, §6.3 | registration | verbatim |
| INDEX row: 13 columns, same order/format as line 43 | INDEX.md | match |

## Findings

1. **IMPORTANT — RESULT-flight-r1.md:94-103:** the re-fly section omits registration steps that bind r2: §9.1/A7 require
   the smoke and the run in one quota day, and r1's smoke ran on the 2026-10-06T07:00Z day, so r2 needs a new smoke
   (or a user ruling); A4 makes the r2 amendment a new commit with a new seal/HEAD and a fresh arming; guard r6 and §10
   tie the run to `RESULT-smoke.md`'s sha. A reader deciding r2 needs this list (and the ~50 + ~135/~44 lite cost).
2. **RESULT-flight-r1.md:107-108:** "r2's Routing is uncertain either way" understates the evidence: two live readings of
   the same wav gave 3/27 and 4/27 against a bar of ≤ 1, with RH04 and RH08 in both and no tuning allowed, so r2 is
   likely a second INCONCLUSIVE (no automatic outcome, user rules), as A10 predicted for r1.
3. **RESULT-flight-r1.md:83 (and diag38 B1 framing):** "token overlap 1.00 with that question" holds against the
   *heard* text for all 16, but against the roster wording RH09 0.19, RH10 0.24, RH15 0.29, RE16 0.33 (RE04 0.43);
   say "with that question as heard".
4. **RESULT-flight-r1.md:88-89:** "24 ≥ 0.8; RE07 is 0.75" does not reproduce and its source is a scratchpad probe with
   no stated metric: against heard text all 25 are ≥ 0.92 (RE07 1.00); against roster wording 11 of 25 are < 0.8 (RE07
   0.86). The substance (all 25 best-match their own question) holds; name the metric or drop the figures.
5. **RESULT-flight-r1.md:116-117:** true but weaker than the data allows: all five chain heads (the dispatches that lost
   their own capture: EF02, RH09, RH15, EF07, RH20) are pipeline-shown, none Live-shown; say that, it is the direct test
   of the review's "likely Live-shown" guess.
6. **RESULT-flight-r1.md:118:** the harness gate failed on two rows, not one: "1 doubles" and "Interview-acceptable
   answers (Opus 5 judge): not run" (interview60.report.md); flight.done.json also records `autoExit: 1`.
7. **RESULT-flight-r1.md:52:** the router connect/reconnect/close counts are SESSION-WIDE tallies (RUN-READ.txt:22-28,
   probe and preflight included), not in-hour; label them so.
8. **RESULT-flight-r1.md:72; staging pass record:28; INDEX-row.txt:** "VOID" is a registration verdict term (§6.1);
   for a reported-only arm say "no reading (mis-keyed input)" to avoid the collision.

## Not checked
- The author's scratchpad overlap probe itself (not durable; re-derived instead).
- verbal-prompts.log against dispatches (the review's suggested root-cause confirmation); not done here.
- Style: verdict first, exact numbers and a "Not shown" section are present in both files; no filler found.
