# F3 review: 8c455774 (fix/stale-mark, parent 0b59979c)

Verdict: CHANGES (one Required scoping change + a test). The evidence fix itself is correct.

Reviewer: Opus, read-only (no app/model calls). Evidence: MAIN interview60.runs/2026-10-12T17-38-08-st25-smoke.

## What the diff does right
- Root cause matches the log: QuestionDetector `chip updated` re-emissions reach dispatchDetection's auto branch and mark the open turn. ST11 ("Why that one?" answered 17:34:18.8, re-marked +20.3 s) and ST14 ("Do you have any questions for us?" answered 17:37:25.477, re-marked 17:37:49.002, ST14's "Thanks so much..." dispatched 146 ms later) both reproduce.
- isAnsweredDuplicate is read-only; findSimilar keeps D1's short-anchor rule; the re-ask past 60 s is allowed.

## The SF01 "Why?" risk: exactly why
- The dropped SF01 whisper mark is NOT "Why?". The whisper detector never detects "Why?": `dropping fragment (1 words): "Why?"` (17:33:29.796). What arrived at 17:33:30.506 was the PARENT's re-emission (`chip updated` id=4b2d2930, "What can go wrong when two database transactions...", +21.7 s after its answer).
- That parent re-mark is caught by plain findSimilar (long text, passes the tail floor, containment), not by the new identical-text rule and not by a D1-style short-anchor overlap. It is a stale mark by the request's own definition, so dropping it is correct.
- Before F3, SF01 was carried on whisper only by coincidence (the detector re-emits the last chip when the next final arrives). After F3 the turn has the Live `kept follow-up` mark only (17:33:31.239; answered 17:33:34.951). If Live misses a one-word follow-up, SF01 is lost, but it was never the whisper detector's catch; it was a stale mark that happened to land on a real follow-up. Not a regression of the whisper path; it is a loss of an accidental rescue. Worth naming in the pass record.

## Required
1. **Scope the identical-text rule (and the guard) to the most recently answered entry.** As written, an identical whisper detection within 60 s of ANY answered entry is dropped. A repeated 2+ word follow-up after a DIFFERENT parent (P1 → "Why that one?" answered → P2 answered → "Why that one?" again within 60 s) is silenced on whisper. Live dropped "Why that one?" before F2a, so that follow-up can be lost entirely. The `!d.followUp` guard does not protect it: `followUp` is only ever set on the Live path (main.ts 2306-2309, 2439-2452), so on `source === 'whisper'` it is always undefined (dead condition, and the comment implies otherwise).
   All three evidence cases (ST11, ST14, SF01's parent) are re-emissions of the LATEST answered question, so "match only the newest answered entry, and only when no other question was answered after it" keeps the fix and frees repeats after a different parent. (Alternative scoping: only `question-detected-update` / chip-updated re-emissions, not fresh `chip emitted` detections. Weaker: the detector may also fold a genuine repeat into an update.)
   Add a test: P1 answered, "Why that one?" answered, P2 answered, "Why that one?" at +40 s → not stale.
2. **The replay is not calibrated for this case.** Across the 41 run logs there are 0 pairs of identical answered questions within 60 s (scan of `dispatch: answer` lines), and no roster in the repo has a repeated short follow-up. "No roster question lost" therefore could not have caught Required 1. State this in F3.report.md, or add a synthetic replay case.

## Minor
- Remove or fix the `!d.followUp` term and the "Live's F2a follow-up keep is not touched" comment wording: the exemption is by `source`, not `followUp`.
- The 8 non-st25 drop-then-answer cases were not judged; with Required 1 they shrink or stay, either way list them by id in the record.
- main.ts branch not exercised (report says so): one replay of the st25 log through dispatchDetection, or the next smoke, must show `reason=stale-mark` on ST11/ST14 and SF01 still answered.

## Not shown
- Whether Live misses one-word follow-ups in practice: 3 Live `kept follow-up` lines and 6 whisper fragment drops across 41 logs; too few to estimate a miss rate.
- Turn dispatch with a Live-only unverifiable mark was observed once (SF01, pre-fix, with the stale whisper mark also present), never without it.

## Re-review 1: cabda156

Verdict: APPROVE.

- Scope: isAnsweredDuplicate now considers only the entry with the highest answeredSeq (set by markAnswered from a monotonic counter), and only while it is inside the 60 s answered window. Both findSimilar and the identical-text rule see only that entry. Re-answering a different question moves "latest" at once.
- Per session: reset() (main.ts 2003, meeting end) empties the cache; answerSeq is not reset but only ordering matters, so that is harmless.
- New test fails on the old code (by inspection, not run: the old filter kept every answered entry under 60 s, "Why that one?" answered at 10 s and checked at 40 s matches by identical text, so it returns true where the test expects false). Passes now.
- Evidence tests: ST11 and ST14 pass; ChipDeduper suites 45/45 (vitest run in wt-d1).
- The dead `!d.followUp` term and the misleading comment were removed (Minor 1). No other files touched (3 files, +24/-6).

Minor (not blocking):
- The window is still measured from `latest.at` (admit time), not the answer time, same as before. It matters only if an answer lands long after its admit.
- If the latest answered entry is evicted by cacheSize (10 newer admits inside 60 s), an older answered entry becomes "latest". This is unlikely at interview pace.
- Required 2 (state in F3.report.md that the replay is uncalibrated for repeats) and the main.ts live exercise are still open. They are not part of this commit.
