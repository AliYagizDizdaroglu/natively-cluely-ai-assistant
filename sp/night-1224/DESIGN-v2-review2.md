# Review 2 of DESIGN-v2.md, revision 3 (fresh Opus, 25 Dec 2026)

**Verdict: BUILD AFTER FIXES (5 must-fix).** The per-turn rule is right and the display rule is sound. The must-fixes are places where the text does not match how the code behaves.
**Task 1 can start now, but not unchanged:** add the three points in "Task 1 additions" (M2, S1, S2). The other fixes concern tasks 3-6 and the tests.

Read-only: code at 48dc636c, the design, the plan, round 1, split-1224, the e4 lab script, counts from the 24 Dec flight logs. Nothing was run in the app; sequences were traced by reading.

## 1. Round-1 findings
| Finding | Applied? |
|---|---|
| M1 Groq per turn | Yes in the rule; its way back into the turn is missing (M3 below) |
| M2 unplaced "question" is kept | Yes, but too widely (M1 below) |
| M3 only unsupported 3.1 reports ignored | Yes |
| M4 gain against Groq on | Yes |
| M5 replay reads the rule's verdicts, plus a log with Groq on | Partly (S3) |
| M6 lab run: 3.1 open, noise mark, fillers, one hour, 2 of 50 | Yes |
| Small: tell the arbiter when 4 Live says "no" | **No** (S4) |
| Small: a refresh waits for the last line's call | **No** (S1) |
| Small: reopen opens the new session first | Yes |

## 2. Must fix

### M1. A call for a question that is already answered is "kept", which switches rule 5 off most of the time
- Rule 3 keeps every "question" with no *open, unanswered* turn, and until it is placed (30 s) rule 5 is off.
- The text rule dispatches at 1.2 s (`interviewerTurn.ts:29`, gateMs); 4 Live calls at 0.99-1.82 s. So its call for the **same** question often comes after the dispatch.
- Measured from the `[Router] turn=` lines: **29, 30 and 57 of 85-89 calls per flight** came after the dispatch (n24a, n24b, n24c).
- Nothing can take such a call: a later turn's stop is after the call, so "Fits" fails. It waits out its 30 s.
- Effect: no lost question, but the small-talk gain mostly disappears, and the flight could not show why.
- The text also disagrees with itself: rule 3 says "whose *words* fit it", the table defines Fits by time only.

**Fix:** tie each call to an utterance, the latest voice stop at least 0.8 s before it.
- That stop belongs to a turn already dispatched, with no voice since the dispatch → the call is used up (log `used=no why=answered`), not kept.
- Keep it only if there was new voice after that dispatch, or no turn exists.
- Write "Fits" as time only.
- Tests: call 0.3 s after its own turn's dispatch; the same with a follow-up already spoken.

### M2. "Heard whole" cannot be computed: a swap or takeover is invisible outside the session class
- The only signals are `state` and `turn`. On a refresh, or when a ready standby takes over from a cut session, `up` never changes (`LiveRouterSession.ts:351`, `:394-415`), so **no event is sent**.
- A cut mid-question during a refresh therefore looks like one unbroken session. That is the F11 case again: the new session can say "no" to a question it did not hear, Groq is not asked, and an unsupported 3.1 report is dropped.
- The turn machine keeps no time of first voice for a follow-up either: voice on an answered turn is stored on the *old* turn (`interviewerTurn.ts:480-492`), and the new turn starts at the final.

**Fix:**
- Task 1: the session sends `session {gen, at, why: up|swap|promoted|closed}` and puts `gen` on every `spot` event.
- Task 4: `spotter.ts` keeps its own list of voice starts and stops. It does not read them from the turn.
- Tests: cut with a ready standby in the middle of a question; follow-up on a still-open answered turn.

### M3. Groq's late "question" has no safe way back into the turn
Task 5 puts the gate in Groq's client and says nothing about how a 2.0 s answer marks the turn. Through today's path it goes wrong in three ways:
1. **A short question is lost.** By 2.0 s the turn is `declined`. The chip arrives as a fresh positive and must share at least 2 content words with the turn (`interviewerTurn.ts:590-611`). A question with one long word fails: the turn is closed, an empty one opens, and it ends as "nothing-heard" 8 s later. In Version 1 the chip arrives *before* the "no", so the same question is answered.
2. **The gate does not know which turn is asking.** `QuestionDetector` calls the same client from the final's fast path, from its 1.5 s debounce and from the gate (`QuestionDetector.ts:158-165, 233-238, 212-218`). An opened gate can be used by the wrong one.
3. **With no voice stop there is no 2.0 s clock.** If noise keeps the detector "speaking", rule 2 never fires. Version 1 still asks Groq after each final. The design says "Groq remains"; as written it does not.

**Fix:**
- In Version 2 the `QuestionDetector` client always returns null, so the text rule runs.
- `spotter.ts` calls the Groq client itself with the turn's text and the same context, and applies the detector's own checks (confidence, at least 3 words).
- It marks by turn id through the same `markSpotted()` as 4 Live, carrying Groq's type. Never through the chip event.
- The clock is 2.0 s after the last stop; with no stop, 2.0 s after the last final. If the rule's "no" comes later than that, ask at once.
- Give this call its own limit of about 3 s; the client's is 8 s (`GroqDetectionClient.ts:71-74`).
- Tests: a one-content-word question found only by Groq; no stop seen; Groq's answer after the turn was answered, closed or grew.

### M4. The free limits do not fit the test plan, and the later version would be hurt more
- **Groq:** 200,000 tokens a day. Version 1 makes 196-198 detector calls per flight (counted in 3 logs) at about 640 tokens, so **about 126,000 per flight**. Two Version 1 flights do not fit in one Groq day; the second would fly with Groq dead. PLAN step D9 is not possible as written.
- **3.1:** on 3 Sep it went silent, without an error, after about 2 h 15 min in one day; the note calls about 2 h the practical limit. This Gemini day already holds flight 3. Adding g1, a 65 min lab run *with 3.1 open*, the smokes and V2's flight makes more than 4 hours. The rule "3 flights a day" does not count the lab run.
- V2 flies last, so a silent 3.1 would hit only V2. That is the backup its rules lean on.

**Fix:**
- Count the lab run as one of the three.
- Just before each flight run the existing 3.1 probe and a Groq check, and write both in the pass record. If either is spent, wait for the reset.
- One Version 1 flight per Groq day.
- After each flight compare 3.1 reports per hour and Groq 429s. If they differ clearly between versions, the pair is void.

### M5. The flights use the lines 4 Live's instruction was shaped on
- The e4 lab ran on stress60, and arm b got its third tool after its first small-talk lines failed there (e4/PREREG.md, "Change 04:46"). D05, D07, F14 and A10 are stress60 lines.
- So flights on stress60 can show **no regression**, but not that V2 finds more questions. That claim now rests on one line (A10).

**Fix (cheap):** score **all three spotters on the fresh lab lines**: the text rule, 4 Live, and Groq offline on Deepgram's text of the same lines.
- This gives V1 against V2 on 30 unseen odd questions and 50 unseen non-questions, instead of 1.
- About 150 calls, 96,000 tokens: on a Groq day without a Version 1 flight, spaced to 8,000 tokens a minute.
- Report it beside the pass marks. In the final report call the flights "regression only".

## 3. Should fix

| # | Finding | Fix |
|---|---|---|
| S1 | A refresh swaps after 2.0 s of quiet and the old session's later calls are thrown away (`LiveRouterSession.ts:48, 262-263, 383-390`). Round 1 asked for this. | In V2 swap only when the last utterance got its call, or 3 s after its stop |
| S2 | **Cancelled calls.** A cancelled id sends a "hard" answer event (`:319-323`). A cancelled "no" would then create an answer event, against task 1's own rule, and could still count as a valid "no". Rare: 1 in the 5 stress flights | A cancelled "no" is voided and sends no answer event. A cancelled "question" stays, as today. Test both |
| S3 | **Replay on g1.** With Groq on, the text rule never runs (`QuestionDetector.ts:321-323`), so g1's log holds almost no rule verdicts for V2 to replay | Run the real `QuestionDetector` with a null client over g1's finals. Say that its verdicts are recomputed, not recorded |
| S4 | When 4 Live says "no" and the rule says "question", the finished answer is held until 2.0 s after the stop (`routerArbiter.ts:245-248`). Up to 0.8 s slower, no loss | Tell the arbiter at once that no easy answer is coming |
| S5 | **Deaf reopen.** "2 turns with words and no call" can be two fillers. At most every 2 min still means up to 30 extra sessions an hour | Count only turns of 4 or more words; double the pause after each reopen without a call |
| S6 | **Session count.** Flights open 25-26 an hour. "No" calls now count toward the refresh of 5, and the 118 items hold about 152 utterances, so the lab opens about 30 in 65 min | Good as a harder test than a flight, but write 30, not 19-26. On a quota close, record the hourly count before blaming the model |
| S7 | **Joined rows and corrections.** A second question corrected in place finds its row by role `user` and the microphone prefix (`answerMessages.ts:277-281`). If the divider changes either, the *first* question's text is overwritten | Keep role, prefix and id; only the drawing changes. Pass `joinsTurn` in all three `answerStart` calls (`main.ts:1146, 1147, 2438`), including `fresh` for a queued turn. Test a correction of the second question while shown and while queued |
| S8 | **Chained talk.** "Never silent for 5 s since the previous *answered* turn" also joins across small talk or a long introduction in between | Join only if no other turn with words lies between the two |
| S9 | **Rule yes, 4 Live no.** Today Groq can refuse what the text rule would accept; in V2 nobody can. 0 wrong in the lab, but on one synthetic voice | Log and count these pairs. Make them the first thing read in the practice call |
| S10 | **Changing version mid-meeting.** The client is fixed when the app starts (`IntelligenceManager.ts:56-60`), so "V1 client not wrapped" and "switch mid-meeting" conflict | One replaceable client reference. Test V1→V2→V1; going back cancels the 2.0 s timer, the kept call and any Groq call in flight |
| S11 | **Lab lines.** In split-1224 the writer of the lines also wrote the instruction, and the result fell on lines without the cue | Someone who has not seen the instruction writes them. Run the real text rule over all lines first: the "rejected" 30 must really be rejected. Use a second voice for half |

## 4. The questions asked

**Lost questions and double answers**
- No path found where V2 answers one question twice. A mark cannot reopen a dispatched turn, a kept call cannot fit a later one, and the duplicate check at dispatch stays. This holds only if Groq marks by turn id (M3).
- Losses left after the fixes, both stated or small: 4 Live says "no" to a real question the rule also rejects, and 3.1 is silent or unsupported; or Deepgram delivers no words and 3.1 is silent (the same in V1).
- The 0.8 s limit is safe on our side: the detector stamps the stop at the last loud frame, not after its 250 ms wait (`energyVad.ts:109`).
- Connection loss: fine once M2 is in. Down, refused or in backoff means "not heard whole", so Groq at once.

**Joined display**
- The overlay is **oldest first, newest at the bottom**: rows are appended (`answerMessages.ts:187, 214, 285`) and drawn in order (`NativelyInterface.tsx:2650`). So "directly under the first answer" is right.
- The queue ends the first answer before the second question's row is added, and a finished answer keeps its `turnId`, so rule 3 can be checked by comparing it with `joinsTurn`.
- One rare way to misplace text: a "(full answer)" block of turn 1 is added at the *end* of the list, so it could land under question 2. It exists today and needs a cut easy answer, which whole tool calls nearly rule out. Add one test; no new code unless it fails.

**The lab run**
- It would answer differently if 4 Live were bad: always "question" fails 2 of 50, never calling fails 29 of 30, noise has its own mark. The percentages given are correct.
- Before believing it, feed the scorer two fakes (always "question", always "no") and see both fail.
- 118 items in 65 min is a realistic pace: about 26 s per utterance.
- "29 of 30" fails half the time at a true 5% miss rate. The design says so. Do not lower it; report the pooled count over both tries as well.

**Advice fields, setting, Version 1**
- Safe as written: log only, tested with every combination. Pass them to the log writer in a separate object the spotter never receives; then the types prove it, not only the test.
- A bad saved value falls back to Version 1; a bad environment value refuses to start, like the existing switches (`main.ts:3957-3977`). Good.

**V1 against V2 with one flight each**
- Not enough to rank them. Two flights of the same build differ by 2-4 answers, and the design's own marks need two of each. Tonight's pair can show only a large loss or a broken rule.
- Same mic fix in both builds, same launcher, drills off, quotas checked (M4). Next time fly V2 first.

## 5. Too much, or missing

- **Rule 5 is the only rule that can throw evidence away.** Its conditions need most of the new state, for 0-3 small-talk answers an hour. **Suggested: first V2 flight with rule 5 in shadow** (log "would ignore", let the report through). The mark "0 were real questions" is judged the same way, and nothing can be lost while it is unproven. Turn it on if every logged case was right. This follows the user's order: reliability before quality.
- Task 8's `router-refuse` drill can be a unit test: the quota close path already has backoff.
- Missing: what the user sees when V2 runs without 4 Live for minutes. One log line and the Live button's tooltip are enough.
- Missing: tonight's order. The lab run (with 3.1) should come after g1, and V2's flight only after the probes in M4.

## Task 1 additions (start with these)
1. A `session` event with the generation number, also on swap and takeover; `gen` on every `spot` event (M2).
2. The swap waits for the last utterance's call, at most 3 s (S1).
3. A cancelled "no" is voided and creates no answer event (S2).

## Not verified
- Google's session limit for 4 Live and today's real 3.1 limit: neither is published; the 3.1 figure is from September.
- That Groq's day limit is still 200,000: from the project notes, not checked today.
- The lab lines and the new instruction do not exist yet, so neither could be reviewed.
- "After the dispatch" counts in M1 use the router's own first-text times; calls paired with no turn are left out.
