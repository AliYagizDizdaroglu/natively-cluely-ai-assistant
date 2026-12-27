# T12: Version 2 never replaces an answer (the follower rule)
Read first: ../COMMON.md (binding rules), DESIGN-s2.md section A (requirements), REVIEW-s2.md, then the rulings below (they win). Base: feat/simple-pipeline 2fe6c528, you are the only agent in the tree and own every file of the design's change list + their tests + questionShape/GeminiLiveRouter if a helper must be exported.

## Rulings
R1 (must-fix 1). Own words go out ALONE only if they end in "?" with 4+ words, or `looksLikeCodingRequest`. Everything else = the sent text of T1 + own words.
R2 (must-fix 2). Own words equal to, contained in, or near-identical (the deduper's existing threshold, reuse its function) to T1's SENT text: send nothing (`reason=follow-repeat`). A repeat that ends in "?" while T1 failed or gave no answer must still go out: check what the code knows about T1's outcome; if it cannot know, say so in the report.
R3 (must-fix 3). One named pure function `followerAsksNothing(own)`: small talk by the existing list, an exact-phrase list of encouragements ("take your time", "just think out loud", "that makes sense", ... about 15, normalised, whole utterance only), or no content at all ("okay"). NOT `hasQuestionSubstance`: "In Go." must pass. Log `reason=follow-empty`.
R4 (3b). A joined follower whose leader is a joined follower still QUEUED takes its place via the existing `answerQueue` merge (QB3). A leader already started or shown is never touched.
R5 (must-fix 4). On follow-empty and follow-repeat: `turn.answerDue(T2)`, T1's sent text stays the leader text, `joinsTurn` skips T2.
R6 (should-fix 5). A follower takes T1's type unless its own words give one; keep "behavioral". Store T1's type before `syncTurnIdentity` clears it.
R7 (should-fix 6). 4 Live's "no" on a follower sends `noEasyAnswer` like `disagree` does.
R8. main keys on `d.follows`, never on `this.spotter` (2->1 switch in between).
R9. Findings 7 and 8 are accepted limits; no code.
R10. One log line per follower: `[Spot] follow turn=<id> of=<id> text=own|joined why=sent|follow-empty|follow-repeat|merged` so a flight can be counted. Ids only.

## Tests
All of the design's list + the "No test at all" list of the review, behaviour tests, seen failing first. Replay with `admitFollower` and gateOffs over the 7 flights: 0 replacements in Version 2, each Version 1 replacement = one new answer, nothing missing or moved; Version 1 decisions identical old/new.
Mutants, one per deciding check: rule 1 off; R1 back to looksLikeQuestion; R2 off; R3 replaced by hasQuestionSubstance; R4 off; answerDue left out.
A flight is in the air on this PC: single-worker targeted tests only. NO full suite, NO build.
Report: T12-report.md in this folder (one page). Commit(s) by path on feat/simple-pipeline, no push.
