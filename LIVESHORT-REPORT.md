# Live short-question fix (branch fix/live-short-questions, base integrate/n4-1215 @70676573)

## Files changed
- electron/audio/GeminiLiveRouter.ts: MIN_CONTENT_WORDS 2 -> 1 (comment updated with the 2026-12-15 evidence); FUNCTION_WORDS gains back-channels and placeholders (ah, alright, cool, else, exactly, fine, go, good, gotcha, great, hm, hmm, huh, indeed, interesting, mhm, mm, nice, no, not, oh, ok, okay, one, ones, pardon, really, right, sorry, such, sure, thank, thanks, uh, well, yeah, yep, yes, yup, anything, something); FOLLOWUP_SHAPES gains `such as | like what | for example | for instance | anything else`.
- electron/audio/GeminiLiveRouter.test.ts: new describe for one-topic questions (7 kept, 19 dropped).
- electron/audio/GeminiLiveRouter.followUp.test.ts: more follow-up shapes, more junk, and "one-topic questions need no preceding answer" (3).

Why FUNCTION_WORDS grew: at a floor of 1, "Okay.", "Hmm?", "Right?" ("okay", "hmm", "right" were not function words) would have passed. They are now 0-content again.

## Roster short questions (<= 5 words, all of holdout40, interview60, live40, scenario50, smalltalk25; chains.json has none)
| Question | Rule |
|---|---|
| Redis or Memcached? | substance (2) |
| Bias versus variance, one breath. | substance |
| When is PR AUC better? | substance |
| Where does reproducibility still break? | substance |
| What is a Docker image? / What is a Python decorator? / What happens when it fails? | substance |
| What is overfitting? | substance (1; was dropped before) |
| How would you detect it? | substance |
| What's the downside? | substance (1; "what's" is a token, so it passed before) |
| Why that one? | follow-up shape only (after an answer, within cap); "one" is now a function word, so 0 content |
| Why? (smalltalk25) | follow-up shape |
| Can you hear me okay? / How are you doing today? / Tell me about yourself. | substance (smalltalk, unchanged) |
| Let me share my screen. | substance (unchanged) |
| Okay, cool. / Hmm, interesting. | dropped (0 content); before: "Okay, cool." passed |
| That makes sense, thanks. | still passes substance (makes, sense), unchanged from before; not a back-channel fix target |
| Alright, let's move on. | passes substance via "let's", "move" (2; unchanged) |

Not in any roster but required: Example? (substance), Why not?, Such as?, Like what?, For example?, For instance?, Anything else?, What else?, Which one?, And then?, Then what?, How so?, How come? (follow-up shapes, tests in followUp.test.ts); What is? / What? / And the? / Okay. / Hmm? / Right? / So? / Go on? / Sorry? / Really? stay dropped.

## Tests
- GeminiLiveRouter test files, before change (new tests added, old code): 14 failed. After: 105 passed (2 files). Baseline on integrate/n4-1215 before my tests: 62 passed.
- Full electron vitest after: 194 files passed, 1 failed, 4 skipped; 2732 tests passed, 81 skipped. The one failure, electron/test/golden/interview60.prompts.test.ts, is environmental: it imports gitignored dist-electron/electron/llm/promptCapture.js, absent in the new worktree (passes in wt-integrate, which has the build). Unrelated to this change.
- tsc -p electron/tsconfig.json: the same 6 errors as wt-integrate (GeminiLiveRouter.ts line 141 'never'.length, 3 in ipcHandlers.ts, 2 in KnowledgeOrchestrator.ts); no new ones.

## Notes
- node_modules: wt-integrate has only a .vite dir; modules resolve from the main repo's node_modules by walking up, so no junction was made. Tests were run with `node <repo>/node_modules/vitest/vitest.mjs run --root <worktree>` from a temp cwd.
- Not exercised: live Gemini Live session; only the router with a fake connection.
- Residual: with the floor at 1, a mid-turn fragment that carries one real word ("What is latency?" cut short, "How does Redis?") now passes; the 07-28 junk shape (0 content words) is the only one proven dropped.

## Fix round 1 (review REVIEW-FIX.md @63f3765d)
- Correction to the table above: "What is overfitting?", "What's the downside?", "Redis or Memcached?" and "Example?" were kept by the ROUTER only; main.ts dispatchDetection -> turnDispatch.dropsAsLiveFragment (R36 round 3: a Live claim under 4 words without followUp is dropped) still discarded them. That drop guards against unverified short Live claims ("What is?" style fabrications); a claim whose reconcile verdict is `match` or `paraphrase` was found in the interviewer transcript and is not that.
- B1: dropsAsLiveFragment no longer drops a short Live question with verdict match/paraphrase. `unverifiable`, `replaced` and a missing verdict still drop, unless followUp as before. Tests in turnDispatch.test.ts: the four roster questions x {match, paraphrase} x {mark, Live-text turn dispatch} -> kept; unverifiable/replaced -> dropped; the old "Live text + match -> dropped" test now uses verdict unverifiable. Mutation check: disabling the new clause turns 4 turnDispatch tests red. The "What's the downside?" followUp-undefined test stays: it describes the router (no flag on a substance pass); its comment now says main.ts is spared by the verdict, not the flag.
- M1: isFollowUpQuestion strips leading filler (okay, ok, alright, right, sure, so, well, yeah, yes, no, hmm, really, interesting, great, good, cool, i see, got it) before matching; shapes gain `(is there |was there )?anything else` and `something else`. Kept: "Okay, what else?", "Right, which one?", "Is there anything else?", "Okay, why not?", "No, why not?", "So, why that one?", "Well, how so?", "Something else?". Still dropped: "Okay?", "Right, so?", "Yeah, okay?".
- M2 accepted, not changed: "go" stays a function word, so "Go on?" drops; "Why Go?" / "What about Go?" stay dropped (also dropped at the old floor of 2).
- M3: new it.each of 32 lone back-channels covering the previously untested added words. It found a real gap: "Uh-huh?" is one hyphenated token, so uh-huh, mm-hmm, mm-hm were added.
- Tests: electron/audio + turnDispatch 15 files / 335 passed; full electron 194 files passed, 1 failed (interview60.prompts, the missing dist-electron build, as before), 2779 passed, 81 skipped. tsc: the same 6 errors, none new.
- Not done: the live verification the review asks for (RE11 and "What's the downside?" showing `[Main] Live question` with no `verdict=fragment` drop, first-token time from Live). Needs a flight; unproven here. Also unexercised: main.ts dispatchDetection itself (only the pure function and the existing wiring test).
