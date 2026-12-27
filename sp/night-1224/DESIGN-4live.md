# Design S1, version 2: 4 Live as a second opinion

24 Dec 2026. Replaces DESIGN-4live-v1.md after the fresh review. Nothing is built. Code read at MAIN 171a57c6. **[A]** = assumption.

**In one line:** today's app keeps running unchanged. 4 Live adds two things: its "question" can start an answer our text rule missed, and its "no" can stop a question 3.1 made up. If 4 Live fails, nothing has to take over.

**Condition: build only if the problem remains with Groq on.** The everyday app uses the Groq detector. All flights had it off. That check is running now.

## 1. Who spots questions today (flights, Groq off)

| | Flight 1 | Flight 2 | Flight 3 |
|---|---|---|---|
| Answers | 94 | 91 | 92 |
| Text rule marked the question first | 80 | 82 | **76** |
| 3.1 marked it first | 14 | 8 | 15 |
| 3.1's first report came after the answer was sent | 71 | 71 | 70 |

(Review's counts. My recounts: 58-81 for the last row, 77 for flight 3, depending on how reports are paired with answers.)

**So 4 Live can only help where the text rule says "not a question".** What that is worth, per stress hour of 96 lines:

| Gain | Seen in the 5 stress flights | Size |
|---|---|---|
| Short or oddly worded questions no longer lost | A10 lost in 4 of 5; D05 lost in 1 of 5 | about 1 question |
| Faster start | D05, D07 and F14 wait for 3.1 and start 3.0-7.1 s after the clip ends. With 4 Live, about 1 s **[A]** | 3 questions, 2-6 s each |
| No answers to small talk | 0, 0, 2, 0, 3 answered. Every one was a 3.1 report that Deepgram's words did not support | 0-3 answers |
| Everything else | text rule is already first | nothing |

Good answers might rise by 1 or 2 of 76. That is inside the normal variation (57-61), so no flight can prove it.

**Groq decides the build.** Four questions matter: A10, D05, D07, F14.
- Groq still misses 2 or more of them: build.
- Groq finds 3 or 4: only the small-talk gain is left. Groq cannot fix that one, because by the code a Groq "no" leaves the same opening for 3.1. I would then not build, unless those 0-3 extra answers bother the user.
- Also check that Groq's free daily quota lasts an interview; without it the app is back to the plain rule.

"Text rule" below means whichever is active: Groq, or the plain rule.

## 2. How it works

**Report.** 4 Live's calls get two fields, plus one new call, exactly as tested in the lab:

```
show_answer    { question, category, text }
hand_off       { question, category }          category = behavioral | verbal_technical | coding_heavy
not_a_question { }
```

Lab: 77 of 80 questions, 0 of 13 small-talk lines, typically 1.1 s after speech. No extra session. By Google's docs these calls do not block by default; we send no reply, as today.

**Its "question"**
- Marks the turn that is open and not yet answered. It never opens a turn and never re-opens an answered one. If a new turn repeats an answered question, today's duplicate check at dispatch still stops the second answer.
- It is tied to the turn by **our detector's voice stop**, not by comparing words or by the turn's age. The turn's own speech must have stopped at least once, 0.8 s or more before the call. Its speech counts from when the voice began, even if the turn opened later, at Deepgram's final. **No stop seen (noise): the mark is ignored**, which is today's behaviour.
  - All 90 lab calls came 0.99-1.82 s after the voice stopped, so 0.8 s leaves room. The detector dates a stop back to the real end of the voice (energyVad.ts).
  - Remaining hole: a call so late that the *next* line has also finished can mark that line. Rare; the delay is logged.
- If the text rule has already said no, it cancels that no. **This needs a small new function.** In the real turn code, a late mark through the existing path, with no matching words, *loses* the question.
- Our detector still decides when to send, and Deepgram's words are what gets answered. A question that reads as finished goes out after the normal 1.2 s of quiet. That includes A10, as Deepgram wrote it in all 5 flights. One that reads as unfinished, or is under 4 words, waits 3.7 s.
- The mark goes into the dispatch as "supported" (`match`). Otherwise a question under 4 words would still be dropped as a fragment (turnDispatch.ts:20-30).
- 4 Live's wording is not passed on, so it cannot reach the answer prompt or hide a stuck 3.1. Its category is used only if nothing else gives one.

**Its "no"** blocks a 3.1 report only if **all** of these hold:
1. Deepgram's words do not support the report (today's own check: `replaced` or `unverifiable`).
2. The text rule declined that turn.
3. 4 Live's session heard the whole turn: not cut, swapped or speaking aloud.
4. **No new voice or words since the "no".** New voice voids it.
5. Every other turn declined in the last 30 s also got a 4 Live "no". 3.1 can report up to about 20 s late, so its report may belong to an earlier, missed question.

In every other case the "no" does nothing. It never blocks the text rule.

**Checked against the logs** (lab 4 Live calls laid over flights 1-3; different runs): of the unsupported 3.1 reports on declined turns, it blocks all 6 on small talk (E13 and E16 in flight 1; E08, E13, E15, E16 in flight 3) and none of the 5 on real questions (A10 three times, F14 twice). C16 was not in the lab run. A promising sign, not proof.

## 3. When 4 Live fails

| Failure | What happens |
|---|---|
| Cut, silent, refused, out of quota | No calls arrive, so spotting is exactly today's. Easy answers go to Flash-Lite, as in flight 3 |
| Cut in the middle of a question | Condition 3 voids a "no" based on half a sentence (this happened in the lab, F11) |
| It comes back | Its next call counts. Nothing to switch |
| 3.1 fails | Today's switch to 2.5 stays. 4 Live's "question" still helps |

**Not fixed:** a made-up 3.1 report that quotes real words still passes, as today. A question both 4 Live and the text rule call "no" is lost if 3.1's report does not match the words.

## 4. The setting

**"Question spotting": `today` (default) / `shadow` / `second opinion`.**

- **`today` is exactly today's app.** Two changes therefore exist only in the other two values: the new 4 Live instruction (a separate text with its own checksum), and the 4 Live refresh using our repaired detector for "quiet". The refresh is skipped all through noise today (5 of 5), and the lab result was measured with the repaired one.
- **`shadow`** logs what 4 Live would have done; it changes no spotting. Its new instruction does affect the easy answers.
- **Switching to `today` mid-interview** stops 4 Live's marks and blocks at once. Easy answers stay with 4 Live and the new instruction until the next meeting.
- `shadow` and `second opinion` need 4 Live as router. The user's default is 3.8, so choosing them **also changes who gives the easy answers**. The setting text must say so.

**Logged:** ids, times, call type, category, and word-overlap numbers. 4 Live's question text is not written.

## 5. Tests

**Step 0, running:** Groq on flight 3's lines (section 1).

**Step 1, about 50 min of audio, before any app code.** One unbroken run through the app's own session class with the new instruction, on **fresh** lines: 30 questions the text rule rejects (and Groq too, where possible), 50 lines that are not questions, 10 lead-ins with a 1.5-3 s pause. A third in noise, 2 cuts mid-question.

| Mark | Pass | What a pass proves (95%) |
|---|---|---|
| Real questions called "no" | at most 1 of 30 | true rate under about 15% |
| Other lines called "question" | at most 4 of 50 | true rate under about 17% |
| Second half reported after a lead-in | 10 of 10 | true miss rate under about 26% |
| Speaks aloud | at most 1 | - |

It catches only a bad failure. That matters because the idea dies if the "no" is unreliable on lines it was not tuned on. One instruction fix, then other fresh lines; a second fail = stop.

**Step 2, build, test first.** Unit tests for each condition of the "no", marks before and after the text rule's no, a 3-word question, a short rapid question whose turn opens only at Deepgram's final, a call that arrives during the next line, and a mark with no voice stop seen. Then:
- **4 Live silent = today's app:** replay the 5 stress flights (458 answers) with no 4 Live calls. Every decision must be identical. This is the real proof of the backup.
- One live drill each for cut, silence and refusal, one of them mid-question. These prove only the wiring.

**Step 3, shadow with Groq on:** at least two stress flights plus the user's practice call. 4 Live and 3.1 hear the **same** audio, so run-to-run variation drops out:

| Compare line by line | Switch on only if |
|---|---|
| Real questions its "no" would have blocked | 0, every case read |
| Extra answers prevented, against new ones it would cause | prevents more than it causes, and at least 5 prevented |
| Questions the text rule declined | 4 Live reports at least 1 s before 3.1 in 4 of 5 |

- Fewer than 5 cases = "not shown". Collect more calls rather than decide.
- **This also gives the user's disagreement rate, with noise counted apart.** Today it is unknown: lab and flights differ on 3-9%, but 3.1 differs from *itself* between flights by 1-8 of 93 lines. Proving 1% takes about 300 lines.

**Step 4, one flight with it on. A safety check only; it cannot show the gain.** BEFORE = flight 3.

| | Flights 1-3 | Accept | Stop |
|---|---|---|---|
| Good answers (of 75-76) | 57-61 | 53 or more | below 53 |
| Wrong answers | 0-3 | up to 5 | above 5 |
| Two-part questions split (of 18) | 8-9 | up to 11 | above 11 |

The limits lie beyond the 2-4 answers that move between equal flights. So a real loss of 3 good answers could go unseen. **Easy answers** have the same limit: 40 items, old and new instruction graded blind together (lab: level). Only a loss of more than 4 would show.

**Cost:** the same 2 Live sessions as flight 3 (0 quota closes in flights 1-3), no new process.

## 6. The full replacement you first asked for

There 4 Live leads and 3.1 is only the backup (written out in DESIGN-4live-v1.md).

- **What it would add:** one clear leader, and protection from 3.1 reports that quote real words. In five flights I found no further gain.
- **What it would cost:** five takeover rules, a wait of up to 2.5 s on 3.1's reports, and a tested takeover for each failure. The review found three ways it could lose a question. More code, more flights.
- **It would not make 4 Live the main spotter by itself:** the text rule is still first in most turns. Switching that off too would put every question behind a Google connection.
- **You can still choose it later:** step 3's logs are the evidence it would need.

## 7. Not covered

Real voices (the lab is one synthetic voice), several interviewers, other languages, "suggest" mode, an instruction change by Google.

## Questions for the user

1. **Second opinion instead of full replacement?** Recommended: yes. Same gains in our logs, and today's app needs no takeover.
2. **If Groq already finds 3 or 4 of the four missed questions, stop there?** Recommended: yes, unless the 0-3 small-talk answers per hour bother you.
3. **The new setting also moves easy answers from 3.8 to 4 Live. OK?** Recommended: yes for the practice call. Decide on the default after it.
4. **When unsure, an extra answer or a missed question?** Recommended: an extra answer. That is why the "no" needs all five conditions.
