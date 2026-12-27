# Review: b1r6 added to the cue grader kit (ids and counts only)

Verdict: CHANGES_REQUIRED (1 blocking, 1 important, 3 minor)

Reviewed: BRIEF-r6-add.md, b1r6-add.report.md, the diffs of the 6 changed files against their .pre-r6.bak, pairs p-f2fc0af6.json / p-ec074379.json against p-10b195cf.json / p-ed37f610.json, keyhold key.b1r6-*.json, and MAIN's haikuShadow.ts and IntelligenceEngine.ts (read only). Checks were throwaway read-only scripts that print ids and counts only. I did not re-run cal-kit, cal-launch or the dry runs.

## What holds (checked)
- Frozen files are byte-unchanged: the sha256 of rubric.md, SPEC-cue-grader.md and thresholds.json equal rubric.sha, spec.sha and thresholds.sha. All frozen files keep their 2026-10-07 mtimes. launch-grader-cue.mjs is a979e4bc..., cue-grader-dispatch.txt is e17b51bc... and trim.mjs is 1aab6510....
- The diffs are surgical and match the report: lib +4 tags (30), extract + extractHaiku/haikuGrades + the b1r6 Router join, export + EXPECTED_REAL.b1r6 + the Haiku file, score-cue + the Haiku section, cal counts 26->30 and 15->17 plus 14 checks.
- Pairs shape: both new files are `{items:[{key,question,cues,answer}]}` with one key set, opaque keys c01.. (3 characters), 1-3 cue lines, at most 5 words a line, and no `__X__` markers, `$`, `**` or backticks. The token "haiku" appears 0 times. onInappShown, id and report live only in keyhold, outside pairs. This is the same shape as p-10b195cf / p-ed37f610.
- Counts: in-app 16 graded / 13 empty, joined 29, unjoined 2. Haiku 25 graded / 22 empty. Shown subset 29 = 16 + 13. The in-app 16 graded ids equal the Haiku shown-graded 16, and the 13 empty ids also coincide (13/13). The key files agree: haiku items 25, onInappShown 16, emptiesShown 13.
- Joins: 25/25 Haiku blocks join verdicts.haiku55-shadow.json (keys = roster ids = pairKey; 24 acceptable, 1 wrong). 16/16 in-app blocks join the in-app grades. The `b1r6-haiku:` prefix keeps the two apart.

## Ruling on the trim concern: trimming Haiku cues IS the fair, like-for-like choice, and it is applied identically
- In-app: IntelligenceEngine.ts:473 runs `trimCues(raw, CUE_MAX_LINES, CUE_MAX_WORDS)` and logs `t.cues` as `[Answer] cues:`. The kit reads that line and drops "" lines (makeBlock).
- Haiku: the shadow logs raw stripCueBlock output, because it is never displayed. extractHaiku runs `displayedArmBlock` = the same `trimCues(raw, 3, 5)` and drops "" lines the same way. Had Haiku been the front leg, its cues would have gone through that same onCues path. Without the trim, Haiku would be graded on 6-word lines that in-app blocks cannot have.
- The version question the implementer left open is now VERIFIED (read-only `git show`):
  - The trimCues region at b3cd1b9f equals MAIN's working-tree verbalStreamFilter.ts (region sha12 ff8d512ee3fb; the whole file is identical).
  - Behaviour sha12 57078be4581b is the same for the b3cd1b9f region compiled and for MAIN's dist, over 669 blocks (the 25 Haiku raw blocks plus the r1/h40d battery).
  - The dist was built 2026-11-03 22:29:25, 3 minutes after b3cd1b9f (22:26:00). The .ts has not changed since 2026-10-25.
- Effect on Haiku: 6 blocks were changed, all by cutting a 6-word line. 0 changes were cleaning only, 0 lines were dropped as over 3, and no raw block had an empty line. A cut can draw G = 0 ("cut mid-phrase"). That is the same penalty an in-app cut receives, so it is like-for-like.

## Blocking
B1. The Haiku arm is graded against a different QUESTION text than the in-app arm on the same ids. This mis-grades R and V and breaks the same-ids comparison the brief asks for.
- extractHaiku takes `question = a.q`. On 14 of the 29 shown ids, `q` is a strict substring of the in-app judge-pair question: the in-app question is 11-97 words, Haiku's 3-16 words. The affected ids are RH01 EF01 EF02 EF03 RH06 RH10 RH11 EF05 RH13 RH14 RH02 RH16 EF06 EF07.
- 7 of the 16 graded both-arm ids are affected: EF01 RH06 RH10 RH11 RH14 RH16 EF07. RH10 and RH11 show 94-97 words (in-app) against 13-16 (Haiku).
- Across all 47 roster ids, 16 differ, including RH08 and EF04 on the Live-shown side.
- Why it matters: haikuShadow.ts says Haiku "gets the SAME system and user strings as the verbal hedge's Gemini legs, at the same moment". So Haiku answered the same full turn as in-app. The kit, however, would score its R/V against a shortened question. Lines that address the omitted lead-in or parent can drop to R 1/0 and V 1, which biases Haiku against in-app on the same ids.
- It also breaks SPEC line 86: the question "already carries a follow-up's parent". The EF* follow-ups in the Haiku file do not.
- Note: the brief's own wording ("its question `q`") produced this. q equals the haiku judge-pairs question 47/47, so the implementer followed the letter. The fix departs from that letter, so confirm it with the user if unsure. The brief's stated purpose ("compared on the same ids", "exactly in the shape the kit's pairs already use for an in-app block") requires it.
- Fix:
  1. In extractHaiku, take `question` from the run's in-app `interview60.judge.pairs.json` by id (all 47 ids are present). Refuse a missing id. Also refuse when that question does not contain `q` (today 31 are equal and 16 contain it).
  2. Update the cal fixture check "the block carries the record's q" to the new source. Add one known-answer check where the pair question differs from q.
  3. Move `pairs\p-ec074379.json` and `keyhold\key.b1r6-haiku.json` aside deliberately. Export never overwrites, and exportReal also writes the in-app file, so move `pairs\p-f2fc0af6.json` and `keyhold\key.b1r6-inapp.json` aside too.
  4. Re-run `node export.mjs real b1r6`. Confirm the in-app line reproduces pairs sha12 d85d951b4c5c (seeded shuffle), and that the Haiku counts stay 25 / 22 / shown 16 / 13.
  5. Re-run cal-kit (expect the same 6 pre-existing FAIL lines only) and both dry runs.
  6. Say in the report that the question is now the in-app judge-pair question, and why.

## Important
I1. The report leaves the trimCues version "unverified". Replace that with the evidence above: region ff8d512ee3fb identical at b3cd1b9f and in the working tree; behaviour 57078be4581b identical for b3cd1b9f and the dist over 669 blocks; dist built 3 minutes after the commit.
- Also state that export.mjs skips trimVersionCheck for b1r6 (`EXPECTED_REAL.b1r6.high == null`). The Haiku trim therefore has no in-code version guard; this one-time check stands in for it.

## Minor
M1. Add a caveat to the report: verdicts.haiku55-shadow.json (one grader) graded the Haiku answers against the SHORT q. It shares the root of B1 and does not change after the fix. The adds-error / echo / good-while-wrong join for Haiku therefore rests on one grader and on a different question text than the in-app grades.
M2. export.mjs line 15 is a stray `//   // b1: ...` comment, left over from moving the old trailing comment. Fold it back or delete the extra `//`. This is cosmetic.
M3. The scorer's b1r6 Haiku section has only been exercised on fixtures (the report says so). Once the cue verdicts exist, the first `score-cue --real` must show the same-ids line with both = 16 and "only one arm" 0/0. If it does not, the onInappShown key or the in-app join drifted.

## Not checked
cal-kit 96/102 and cal-launch 94/94 were not re-run, and neither were the two dry runs (I relied on the report). I did not look at the content quality of any cue or answer. Whether the user wants Haiku graded against q, for parity with its answer grades, rather than against the in-app question was not asked of the user.
