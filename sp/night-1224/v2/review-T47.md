# Review of T4 (spotter) and T7 (joined display) (Opus): 03559bf4, abf9ae99

| Part | Verdict |
|---|---|
| (a) spotter, 03559bf4 | **FIX FIRST** (S1; S2 needs a ruling) |
| (b) joined display, abf9ae99 | **FIX FIRST** (D1, D2, both small) |

**Method.** Read by commit. Targeted tests: 6 files, 193 passed. A random simulation: the real turn machine and the real spotter in the order of the T6 brief, with the same meeting also played as Version 1. 9 kinds of meeting, 24,000 in the first run (33 s, one process). It leaves out: smallTalk, ChipDeduper, the real text rule, the answer queue, the arbiter. Its rates are stress rates, not forecasts.
**Checks calibrated by breaking the code:** the once-per-turn guard removed = 459 double requests found; the reset guard removed = 7 late callbacks; Groq not tied to the open turn = 71 requests on dispatched or closed turns; S1's fix removes the wrong-turn marks.

## What held in every run
- Groq twice for one turn: 0. Groq asked for a dispatched or closed turn: 0. Anything after `reset()`: 0. Error lines: 0.
- A question answered twice by the spotter: 0. (One case in 4,000 of the hardest meetings: the machine split one utterance; Version 1 had one too.)
- Clean ear: 16,533 of 16,533 questions answered, 0 Groq requests.
- Advice (`status`, `relation`): on no event type, never read. `easy` is on the event and is not read either.
- Version 1: `setClient` is not called, the arbiter's flag is never set, the payload keys are absent.

## Must fix, (a)
**S1. Voice is given to the wrong turn when a turn closes** (`spotter.ts:322`, used at :127, :132, :174, :191). The edge between two turns is the *close*, or the *dispatch*, but never the words. Two failures, both reproduced as short exact sequences:
- **Question lost.** The interviewer's voice stops, the user says something ("mm-hm") before the last final arrives. The turn closes, the final opens a new one, and its voice lies *before* the edge. 4 Live's "question" is not marked and can never be placed (`lastStopOf` is null). Only Groq is left; in simulation (seed 16) a following "no" hid that too, and Version 1 answered.
- **Wrong turn marked.** A follow-up joins the answered turn; the user starts talking and closes it; 4 Live's call comes after. It is kept, and given to the *next* turn at its first sound, up to 30 s later, whatever that turn says.
- The user talking over the end of a question or after an answer is normal in a call, so this will happen.
- **Fix (3 lines, tried):** a turn uses up voice only as far as its own last final. Store `finalAt` in `final()`; in `turnIs`, for every closing turn: `if (p) { if (p.dispatchedAt === null) p.closedAt = at; boundary = Math.max(boundary, p.finalAt ?? -Infinity); }`.
- Result: the 73 existing tests pass. Marks on the wrong turn: 26 to 0 (1,500 meetings, user talks in 40 % of the gaps), 14 to 0 (4,000 meetings, 10 %), 30 to 8 in the hardest mix (late calls, noise, cuts). Groq requests 723 to 537 and 443 to 312. Add both sequences as tests.

**S2. In noise a call is tied to a stop from long ago** (`spotter.ts:360`). While the detector is stuck on "speaking" there is no recent stop, but there is nearly always an old one within 60 s, so the call is not `no-stop`: it goes to the previous turn (seen: `afterStopMs=22058`, "kept / follow-up").
- A "question" is then thrown away after 30 s, though the open turn already has the words. Groq normally saves it, not when it is out of requests or a later "no" arrives.
- A "no" is stored on the *previous* turn. That can add a false `disagree` line, the first thing to be read in the practice call.
- **Fix, first half (follows the design):** a stop more than 3 s old, with voice since, that does not belong to the open undispatched turn = `no-stop`. (Slowest lab call: 1.82 s.)
- **Second half needs a ruling, it changes the design's "not used":** a "question" with no stop marks the open, undispatched turn if it already has a final. I recommend it. Noise with Groq dead: 23 questions 4 Live had named stayed unanswered, with the fix 1 (of 8,529). Cost: with very late calls, 2 marks on the wrong turn in 1,500 meetings.
- Three existing tests pin today's behaviour or need a turn without finals; they must be adapted.

## Must fix, (b)
**D1. A failure text is joined to** (`answerMessages.ts:292-293`; reproduced for both texts). The spotter's "answered turns only" does **not** prevent it: `joinsTurn` is fixed at question 2's dispatch, while answer 1 may still stream. If answer 1 then fails, main.ts:2958 starts the queued question 2 *before* `answerFailed` (:2963).
- **Fix:** in the `joined` condition, not when the text starts with `Could you repeat that?` or `[No answer — ` (`NO_ANSWER_SENTINEL`, WhatToAnswerLLM.ts:45). A real answer that begins so is only drawn as today.

**D2. Late "(full answer)" of question 1 lands under question 2** (`answerMessages.ts:189, 249`). With the answer queue, question 2 starts when the *pipeline* answer of turn 1 ends, so the likely case is a Live answer still streaming. Then question 2 is not `joined`, and a fix that looks only at `joined` misses it.
- **Fix (tried):** keep the number on the new row, joined or not (`...(joinsTurn !== undefined ? { joinsTurn } : {})`). A new `append` row whose turn is named by such a row goes right after the last row of its own turn; otherwise at the end, as today.
- Order after it, streaming or finished: question 1, Live answer 1, full answer 1, question 2, answer 2. Without the field: identical. Existing tests: only those that compare the whole row (new key) and the "known case" change.
- **It also hides an older defect, present in Version 1:** when the "(full answer)" finishes before answer 2, answer 2's end no longer finds its bubble (`unkeyedStreamingTarget`, :99). Answer 2 stands twice, one copy streaming for ever. Leave Version 1 alone tonight; worth its own fix.

Otherwise (b) is fine: nothing hidden or cut, a correction touches only its own row, the drawing without the field is pinned by a snapshot.

## Losses that remain by design (for the session to know, not blocking)
| Case | Size in simulation |
|---|---|
| Groq's one request was spent on an earlier statement of the same turn. A declined turn stays open 8 s and longer, so several statements share one id; then a question comes that 4 Live misses | 5 of 9,981 (4 Live silent on 20 %); 22 of 9,981 with 3 cuts per meeting |
| 4 Live misses a question, then says "no" to the next sentence of the same turn: `groqDue` (:214) looks at the last stop only, so Groq is never asked | 8 of 9,981 |
| The user talks at 1.2-2 s: Version 1 had dispatched, Version 2 still waits for 4 Live or Groq | about 25 of 26,485 (10 % talk) |
| 4 Live's wrong "no" | 36 of 22,566 at 5 % wrong |

- With Groq dead, Version 2 finds clearly more than Version 1: 9,892 against 9,492 of 9,981.
- **Groq's budget in noise:** 656 of 1,264 requests went to turns 4 Live had already called "no". A wordless sound after the "no" becomes the new last stop (:214), and the "speaking" branch (:209) does not look at calls at all. Still at most one per turn. Watch it in the smoke before changing anything.
- `noEasyAnswer` cannot be taken back: 4 Live's "no" to half a sentence, then an easy answer to the whole, shows the pipeline answer. Nothing is lost.

## What the T6 wiring must take care of
1. **`turnIs` last.** It can place a kept call and call `onMarked` at once, inside main's `syncTurnIdentity`. There today's hook runs *before* `turnSeenId` and `turnDetection` are set (main.ts:1201 at 48dc636c). In that place: endless recursion, or the detection just set is wiped. Call `turnIs` as the last statement, after both.
2. The same path can call `turnTick` inside `turnTick` (its sync, its loop). Clear the old timer before arming a new one, or put a flag on the nested call.
3. `final`: sync the turn id first; only for `joined`. `voice` before `turn.speech`.
4. `reset()` forgets the session. After Live mode off and on, feed the current state or refresh; else every declined turn is "not whole" and costs a Groq request.
5. After `reset()` nothing may still feed the old object (voice, words, session): it would start working again. Set it to null in the same step.
6. `joinsTurn` before `dispatched`; `answerFailed` in the end handler *before* `answerQueue.ended`.
7. `interviewerVad = null` while speaking: send `voice(false)`, else the spotter stays in the noise branch for the rest of the meeting.
8. `marked(…, 'rule' | '3.1')` only when the machine is really marked, with the id *after* the sync: a stepped-aside report belongs to the new turn.

## Not checked
- Real 4 Live, Groq, audio; the app; looks on screen. Type check not run (T6 is editing main.ts).
- The fixes were tried in a scratch copy only; D1 and D2 not in the real component.
- `RULE5_ACTIVE = true`. The deaf reopen was only read. joinsTurn in the simulation was called, its value not judged.

Simulation: `review-T47-sim/` (bundle with esbuild next to a copy of the source as `src/`; `seq.ts` also needs the patched spotter).
