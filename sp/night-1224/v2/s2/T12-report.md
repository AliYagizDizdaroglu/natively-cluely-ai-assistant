# T12 report: Version 2 never replaces an answer (the follower rule)

**Changed** (under `electron/`): new `services/follower.ts` (R1-R3, R6, R10, main's follower steps); `services/interviewerTurn.ts` (`split` option, follower turn, leader text, `follows` on the decision); `services/spotter.ts` (`marked 'follow'`, `skipped`, `takesPlace`); `services/answerQueue.ts` (`replaceQueued`) + `turnFeed.ts` `commitAnswer(..., replaces)`; `services/ChipDeduper.ts` (`admitFollower`, `DEDUP_THRESHOLD`); `main.ts` (wiring); `interviewerTurn.logReplay.ts` (`gateOffs`, `split`). Two source pins updated (`main.answerQueueWiring.test.ts`, `interviewerTurn.revive.test.ts`).

**Failing first:** follower/machine tests 30 failed of 50 (no `follows`; a `supersede` instead of a second dispatch); queue, spotter order and wiring 13 failed of 129. Two faults found by the replay and tests: a follower lost the leader's voice state (answer 0.8 s later than today's, 3 items; fixed, test seen red), and a short follower was judged "unfinished" on its own words.

**Replay, 7 flights** (stress-38, stress-4l, n24a, n24b, n24c, g1, v2f2), gateOffs + admitFollower:
- V1 replacements 4/2/3/2/3/3/2 = 19; V2 replacements 0; followers 19, one at each replacement's moment; dispatch times identical (nothing missing, extra or moved); silent 0, drops 0. All 19 went out on their own words (joined 0).
- V1 old source (2fe6c528) vs new, `split` absent and false, 3 option sets: identical on all 7.

**R2'' (rulings after T12-review.md), replaces R2 and R2':** nothing is sent only if ALL hold: own words 4+; near-equal (0.7) to the sent text or, when joined, to its last part; no content word it lacks (ear-only leader: near-equal is enough); and the leader's answer has text on screen and has not failed. The code learns "on screen" from main's one `send` to the renderer (pipeline and 4 Live tokens and finals), so "answer finished" was not needed. A "?" no longer matters to R2. The "committed" set it replaces is gone.
- MF1, MF2, SF1: fixed by the rule above. SF2: a Version 1 replacement of a joined (or silent) follower keeps the leader's text in front. SF3: one test per surviving mutant.
- Seen failing first: MF1, MF2, SF1, failed-after-text-showed, SF2 joined, the `send` pin. The three SF3 tests guard behaviour that was already right: each fails under its mutant.

**Mutants** (19, each fails tests): rule 1 off (55), R1 = looksLikeQuestion (4), R2 off (9), R2 without: on-screen (7), near-equal (1), last part (1), content words (3), ear-only branch (2), 4-word floor (1); R3 = hasQuestionSubstance (3), R4 off (1), answerDue out (1), late-final absorb left in (2), R7 off (1), SF2 off (1), silent follower seals (1), `fromLive` lost over a silent follower (1), joins not taken over (1), a failed answer stays "shown" (3).

**Concerns**
- A repeat is now answered twice until the first answer has text on screen, when under 4 words, or when reworded below 0.7 or with a new word.
- Still dropped: 4+ words near-equal to a shown question with no new word (e.g. the two sides of a comparison swapped); after an ear-only T1, a one-word swap over 0.7.
- "On screen" means sent to the renderer window, not seen. The replay never reports it, so it does not exercise the repeat drop.
- R4 is literal: a queued T2 that is not itself a follower (after a sealed T1) is not merged; both are answered.
- R6 as ruled: a new verbal question right after a coding turn takes type coding.
- A follower's later finals are never absorbed; an empty final would open a silent follower. SF2 on a silent follower keeps its filler words in the replaced text.
- `answerQueue.ts`, `turnFeed.ts` and `logReplay.ts` changed beyond the design's "nothing" row (R4, replay).
- With `NATIVELY_RUNS_DIR` set to that run folder, 3 older replay tests fail, the same 3 with 2fe6c528's sources. The folder holds only flights from 16 Dec on; none of it is the flight in the air (no run folder yet). Without the variable llama-b has no runs, so the full suite skips them.
  - `ChipDeduper.paraphraseReplay` "flag off reproduces the recorded drops": wants 615 claims from the runs of 13 Oct to 11 Nov, the folder has 0.
  - `interviewerTurn.reviveReplay` "revives the two recorded losses": the runs of 26 and 28 Oct are absent, 0 revived.
  - `interviewerTurn.reviveReplay` RP3 row `2026-12-25T01-41-33-g1-v1`: items decide differently revive on/off with no `revived` outcome. The test replays Groq verdicts only and g1 has them for 13 of 36 classify calls (my reading of the cause; the arms were compared on the first 4 items).
- Final targeted run with the logs: 864 passed, 3 failed (those), 64 skipped; replay 19 -> 0 unchanged; Version 1 old/new identical (21 comparisons). `tsc` root 0, electron the 6 known.

**Incident:** the shared session scratchpad holds a leftover `types.py` that shadows Python's stdlib. Three of my script runs executed it and each re-inserted a block into `electron/preload.ts`. Removed; `preload.ts` equals HEAD and is not in the commit. Run Python from that folder with `-I`.

**Not exercised:** nothing live (no app, build, sound or API); no full suite; `main.ts` itself only by source pins (behaviour is tested on a harness in main's order); real corrections, repeats and encouragements (no flight has them); the joined branch on recorded audio; a switch 1->2 in a running app.

**Three holes after the re-check (seen failing first, 7 tests):**
- SF2 narrowed: only a joined follower that sent keeps the leader's text on a 2->1 switch (`t.lead.turn === t.id && t.lead.joined`); after a silent one the next question is no longer dropped by the deduper.
- A turn whose answer ended failed is never "shown" (`answerNeverShown`, called in main before the arbiter hears of the end, decided or not). If 4 Live's answer wins while the pipeline's failed, a repeat is answered again.
- Ctrl+R (`reset-intelligence`) clears what counts as shown (`forgetShownAnswers`). The call also runs in Version 1, where the set is never read.
- After: 891 passed, 3 failed (the same), 64 skipped; replay 19 -> 0; Version 1 identical (21 comparisons); `tsc` 0 / the 6 known. `ipcHandlers.ts` is a new touched file. No new mutant run; `main.ts`'s two new calls are pinned on source only.
