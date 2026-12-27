# Review: fix/live-short-questions @63f3765d (base integrate/n4-1215 @70676573)

Verdict: CHANGES (1 blocking, 4 minor). Reviewed against the request, no code edited.

## Blocking

### B1. The router fix does not reach an answer for questions of 3 words or fewer: main.ts drops them one layer later
- `main.ts` dispatchDetection -> `turnDispatch.dropsAsLiveFragment`: a Live claim with `isFragment(question)` (< 4 words) and no `followUp` flag is dropped ("R36 round 3"), before the turn is marked. The check runs on the Live text before the reconcile verdict is trusted.
- Affected targets of this request: RE11 "What is overfitting?" (3 words, 34 of the 48 historical router drops), "Example?" (1), "Redis or Memcached?" (3), "What's the downside?" (3). The last two already passed the router before this branch and still never got answered from Live.
- Flight logs prove the path is live: `[Main] dispatch: drop source=live ... verdict=fragment` appears 8 times in interview60.runs; 6 are 3-word Live claims that are real roster questions: "Redis or Memcached?" x2 (2026-09-26 h40b, 2026-09-29 h40c), "What's the downside?" x3 (2026-11-10, 11-19, 11-25 b1 smokes).
- The new test `keeps "What's the downside?" with no answer before it` asserts `followUp` is undefined, so it pins the very shape main.ts drops.
- Result: after this branch RE11's Live log changes from "ignored fragment" to "dispatch: drop ... verdict=fragment"; the question is still answered only because Groq catches it (as it did before). No user-visible change for RE11, the main target.
- Fix (one of):
  - (preferred) `turnDispatch.dropsAsLiveFragment`: do not drop a Live claim when its reconcile verdict is `match` or `paraphrase` (transcript-verified); keep dropping `unverifiable` and `replaced`. Note dispatchDetection must see the verdict at that point (it does: `reconcileAndDispatchLive` passes `verdict`). Tests in turnDispatch.test.ts: `{source:'live', question:'What is overfitting?', verdict:'match'}` -> false; same with `verdict:'unverifiable'` -> true; `"Explain bias."` unverifiable -> true.
  - (narrower) only exempt when `hasQuestionSubstance(question)` and the text ends in `?` and the verdict is verified.
- Then verify live (rule 7): a smoke/flight where RE11 and "What's the downside?" show `[Main] Live question` and no `verdict=fragment` drop in their play window, and the card's first token time is Live's, not Groq's.

## Minor

### M1. Back-channel-prefixed follow-ups regress ("Okay, what else?")
Adding okay/right/sure/no/not/one/else/anything/something to FUNCTION_WORDS takes questions whose 2+ content words were all such words from passing (old floor 2) to 0 content, and the follow-up shapes anchor at `^`, so the prefix defeats them. Now dropped, passed on base: "Okay, what else?", "Okay, why not?", "Right, which one?", "No, why not?", "Is there anything else?", "Something else?", "Is that good or not?". Measured exposure: 0 such reported questions in 610 saved logs (none would flip), so not blocking, but it cuts against "cover the follow-ups, even short ones".
Fix: in `isFollowUpQuestion`, strip leading discourse words before matching, e.g. `body.replace(/^(?:(?:okay|ok|alright|right|sure|so|well|yeah|yes|no|hmm|really|interesting|great|good|cool|i see|got it)\s+)+/, '')`, and add `(?:is there |was there )?anything else` and `something else` to the anything-else shape. Tests for the four examples above.

### M2. "go" as a function word blocks Go-the-language one-topic questions
"Why Go?", "What about Go?" stay dropped (they were dropped at floor 2 too, so no regression, but floor 1 would otherwise have rescued them). "Go on?" is the only reason for the entry; cover it by leaving `go` out and treating `^go on$` as junk explicitly, or accept and note it.

### M3. Most of the 40 new FUNCTION_WORDS are untested
Tested by some drop or flag assertion: okay, hmm, right, sorry, really, go, cool, interesting, not, one (via "Why that one?" followUp flag), else. Untested: ah, alright, exactly, fine, good, gotcha, great, hm, huh, indeed, mhm, mm, nice, no, ok, ones, pardon, such, sure, thank, thanks, uh, well, yeah, yep, yes, yup, anything, something. Removing any of these would leave the suite green. Add one `it.each` of single back-channels ("Yeah.", "Sure.", "Thanks.", "Uh-huh?", "Gotcha.", "Nice.", "Exactly.", ...) expecting `hasQuestionSubstance === false`.

### M4. Report wording
LIVESHORT-REPORT.md's table marks "What is overfitting?" / "What's the downside?" / "Example?" as kept; they are kept by the router only (see B1). Say so.

## Checks done

1. Other users of FUNCTION_WORDS / questionContentWords / hasQuestionSubstance / isFollowUpQuestion in electron/ (and the whole repo, non-test): none. FUNCTION_WORDS is module-private; the only call site is the Live tool-call gate (GeminiLiveRouter.ts ~530). isDuplicate normalizes raw text and does not use content words; questionShape.ts has its own TRAILING_FUNCTION_WORDS; reconciler, ChipDeduper, follow-up parent and topic-moved logic do not import these. So the additions change only the router gate (regressions: M1, M2).
2. Historical ignored fragments (610 natively_debug.log* files under natively-lab and every interview60.runs folder, MAIN + worktrees): 59 lines, 9 distinct texts; attributed by play window over 88 run folders (53 lines, 0 unattributed):
   - Whole roster questions now passing: RE11 x34, RH14 x7, SQ08 x3, EF05 x3, SF03 x1 (48). Of these only RH14, SQ08, EF05, SF03 (>= 4 words; 14 lines) also survive main.ts; RE11 does not (B1).
   - Partial (mid-question) fragments now passing: 3 lines, all 5 words, 1 content word: M01 (2026-09-02, middle of a 15-word question), H04 (2026-09-06, last 5 of 19), S2Q07 (2026-09-13, last 5 of 43). All three predate 2026-10; none since. They are >= 4 words, so main.ts would not drop them either; the whole-turn hold/supersede is the remaining guard (unmeasured here).
   - Still dropped: SF01 "Why?", SF02 "Why that one?" (now kept by the follow-up shapes after an answer).
   - Reported questions that passed on base and would now be 0-content: 0.
3. Follow-ups: one-content-word follow-ups ("What's the downside?", "How would you detect it?") pass by substance at any time, with no answer needed and no followUp flag. Accepting them outside the follow-up window is fine (they are real questions), but the missing flag is what main.ts keys its < 4-word exemption on (B1). Roster follow-ups still dropped at the router: none (SF01/SF02 rely on the window; the 180 s cap and topicMoved still apply). "Sorry?" (a repeat request) and "Really?" (a challenge with nothing to answer) dropped: sensible.
4. Tests: `vitest run electron/audio` from a scratch cwd: 14 files, 263 tests passed. Revert sensitivity (by reading, not by mutation runs): MIN_CONTENT_WORDS 1 -> 2 fails the "keeps What is overfitting?" cases; removing the FOLLOWUP_SHAPES line fails the isFollowUpQuestion list (Such as?, For example?, ...); removing the FUNCTION_WORDS block fails the Okay./Hmm?/Right?/Sorry?/Really?/Go on?/What is not? drops and the "Why that one?" followUp flag. The implementer's before-run (14 failed with old code) agrees. Untested words: M3.

## Not shown
- No live Gemini Live session or flight on this branch; B1 is from code plus historical logs, not a run of this branch.
- The three partial fragments' fate under the whole-turn hold/supersede was not replayed.
- Mutation sensitivity was reasoned, not executed.

## Re-review (round 1): 9fe9709f

Verdict: APPROVE. No blocking findings; the round still needs its live smoke before merge (rule 7).

- B1 resolved. `dropsAsLiveFragment` now also requires `!isVerified(verdict)`: short Live claims with `match`/`paraphrase` pass, while `unverifiable`, `replaced` and no verdict still drop. Tests cover all four of "What is overfitting?", "What's the downside?", "Redis or Memcached?" and "Example?", both as a mark and as a Live-text turn dispatch.
- Implementer's concern: yes, a short junk claim verifies easily, and through `match`, not just `paraphrase`. `overlap()` counts every word longer than 3 letters, so "what", "does", "that's" and "would" count as content. Examples against unrelated transcript text:
  - "How does Redis?" gives {does, redis}. A line "How does the scheduler retry?" hits "does": score 0.5 = MATCH.
  - "What is?" gives {what}. Any line containing "what" scores 1.0 = MATCH. The router drops it first (0 content words), so it never gets here.
  - "Explain bias." against "Can you explain the deploy?" scores 0.5 = MATCH.
  - So for claims of 1-2 long words, the verdict is close to "the transcript shares one common word".
- Why that is not blocking:
  - In auto (hands-free) mode a short claim only marks the turn. The turn dispatches the STT finals text (`textOf`: finals first, `fromLive` false), so the short Live text is never what gets answered.
  - In other modes a claim under 4 words hits `looksFragmentary` -> fragmentHold right after this gate, so it waits for the other ear.
  - With no interviewer speech in the window the verdict is `unverifiable`: still dropped.
  - Historical exposure: of the 8 R36 drops in interview60.runs, 5 were real roster questions (Redis x2, downside x3), 2 were cut-offs of a real question in the same turn (s50m), and 1 was "?" (router drops it now). 0 were a short claim on a statement turn.
- Residual (minor, not blocking): a short claim on a statement turn now marks it. Example: the interviewer says "Let's talk about caching." and Live claims "Caching?". The claim verifies on "caching" and could get the statement answered; R36 used to stop this. Unobserved in history.
  - Possible tightening: for claims under 4 words, require the claim's long words to appear in ONE line and ignore wh-words and auxiliaries ("what", "does", "would", "that's") in `overlap`. Or keep R36 for short claims marking a turn that has no Groq/STT question evidence.
- M1 resolved: `LEADING_FILLER` is stripped before the anchored shapes. "Okay, what else?", "Right, which one?", "Is there anything else?", "Okay, why not?", "No, why not?", "So, why that one?", "Well, how so?" and "Something else?" are kept with `followUp: true`. A lone filler ("Okay?", "Right, so?", "Yeah, okay?") strips to nothing or "so" and matches no shape: still false.
- M3 resolved: one drop test per added word (32 cases). It also caught a real gap: hyphenated "uh-huh" / "mm-hmm" are single tokens and were content words; they are now in FUNCTION_WORDS.
- Tests: `vitest run electron/audio electron/services/turnDispatch.test.ts` from a scratch cwd on HEAD 9fe9709f: 15 files, 335 tests passed.
- Not shown: no smoke or flight on this branch. Still needed: RE11 and "What's the downside?" show `dispatch: mark source=live` with no `verdict=fragment` drop, and no statement turn is answered from a short Live mark. M2 ("go") is unchanged, as accepted.
