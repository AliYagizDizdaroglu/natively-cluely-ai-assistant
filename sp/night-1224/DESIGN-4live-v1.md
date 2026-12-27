# Design S1: 4 Live spots the questions, today's app stays as the backup

24 Dec 2026. Draft for a fresh review, then the user's approval. Nothing is built. Code read at MAIN 171a57c6 (`main.ts` = electron/main.ts). **[A]** = assumption, not verified.

**In one line:** the calls 4 Live already makes also carry "this was a question" (tested in the lab). They replace 3.1's reports. 3.1 keeps running and is used for every question 4 Live could not hear or did not react to.

## 0. What the code and logs show (corrects the plan)

1. **3.1 is not the main spotter today. A text rule is.** The question detector reads Deepgram's words and marks the turn (main.ts:3028-3050, 2342-2376). In flight 3, 80 of 92 answers were marked by it first and 12 by 3.1. 3.1's first report came after the answer was already sent in 64 of 92 (typically 2.0 s after). Flights 1 and 2: 80 of 94 and 83 of 91.
2. **Flights switch Groq off** (model=none, 197 of 197 calls failed), so they test the plain fallback rule (QuestionDetector.ts:321, 398-470). The everyday app asks Groq.
3. **So expect a modest gain:** no invented late questions, fewer answered small-talk lines, and very short questions such as A10. Most answers will not start sooner.
4. **Our own detector decides when to answer:** 1.2 s of quiet, words settled, turn marked (interviewerTurn.ts:29, 722-737). The answer uses Deepgram's words whenever there are any (455-459). Both stay.
5. A comment says 4 Live's tool calls block (LiveRouterSession.ts:19). Google's docs say they do **not** by default on this model. We keep the tested setup (no `behavior` field, no reply sent). The comment is wrong or out of date.

## 1. How 4 Live reports a question

| Way | For | Against |
|---|---|---|
| **A. Same calls, two more fields, plus a "no" call (recommended)** | Lab: 77 of 80 questions, 0 of 13 small talk, call 1.1 s after speech. No extra session | Changes the instruction behind the easy answers, so they must be re-graded |
| B. A second 4 Live session that only spots | Easy answers untouched | Third permanent session; untested; more to break |
| C. Read today's calls as "question" | No change to the instruction | Not usable: it also makes a call on small talk (3 of 3 in the lab) |

**Exact shape** (as in lab arm b, `e4/e4.mjs`):

```
show_answer    { question: string, category: C, text: string }   all required
hand_off       { question: string, category: C }                 all required
not_a_question { }
C = "behavioral" | "verbal_technical" | "coding_heavy"           (3.1's list)
```

- The first two mean "question", the third means "no". Silence means neither: that is how a failure is told apart from a "no".
- New instruction text = today's 4 Live text plus the lab addition, as a separate constant with its own checksum. Today's constants stay byte-identical.
- `LiveRouterSession` emits a new `spot` event beside today's `turn` event. `not_a_question` emits **no** `turn` event. Today any other call counts as "hard" (328-331) and the last call before the answer wins (routerArbiter.ts:192-193), so a "no" after a "thanks" could hide a good answer. It still counts toward the refresh every 5 calls, as in the lab.
- A bad or missing `question` or `category`: the call still counts as "question", with category `verbal_technical`, and is logged as malformed.

**Tying a report to the right turn: no new rule.** It takes 3.1's path: compared with Deepgram's recent words, then marks the open turn (main.ts:2635-2650, 2320-2376). All existing duplicate, small-talk and late-report checks apply. 3.1's checks for empty and short follow-up questions (GeminiLiveRouter.ts:150, 183) are reused.

**4 Live's wording never reaches the answer prompt when Deepgram has words.** Today 3.1's wording is added to it (main.ts:2470, WhatToAnswerLLM.ts:337). 4 Live reports earlier, so its wording would be added far more often, and its tidied question gave worse hard answers when used alone (17 of 34 good against 22-23).

## 2. Shadow phase (S2)

4 Live reports, 3.1 still decides. The rules of section 3 run too, but only log what they *would* do.

**One change comes along:** the 4 Live refresh must use our repaired detector for "quiet". Today it uses a fixed loudness limit (LiveRouterSession.ts:49, 383) and is skipped all through noise (5 of 5). The lab result was measured *with* the repaired version, and an old session starts talking.

**Logged, ids and numbers only.** 4 Live's question text is not written. (Its hidden answer texts are already logged today: routerArbiter.ts:227-231.)

```
[Spot] src=4l|3.1|2.5|text at=<ms> turn=<id|-> seq= gen= call=show_answer|hand_off|not_a_question|report
       cat= words= said=<0-1> other=<0-1|-> endMs= voiceMs= link=whole|down|swapped|spoke
[Spot] rule=1..5 used=yes|no would=yes|no turn=<id|->
```

`said` = share of its key words found in Deepgram's words. `other` = the same against the other spotter's last report. `endMs` = time since speech ended. `voiceMs` = voice heard since 4 Live's last call. `link` = did this 4 Live session hear the whole utterance.

**Counting (a script, not the app):**
- Unit = one stretch of interviewer speech. Two reports are the same question if they share a turn, or are within 10 s and `other` is at least 0.5.
- Rate = stretches where 4 Live and 3.1 differ, divided by all stretches. **Noise is counted separately**, as are stretches where 4 Live did not hear everything. The text rule is a third column.
- 3.1's extra reports with no new speech are their own line.

**The 1% expectation looks too low.** Lab 4 Live against 3.1 in four flights, 93 items: 3, 6, 6 and 8 differ (3-9%). Without the two forced cuts: 1, 4, 4, 6 (1-6%). These are different runs, so only an estimate. One flight cannot prove 1%: that needs about 300 stretches with no difference.

**Easy answers, before and after:** the 40 easy items of the stress hour, flight 3 against the shadow flight, mixed and graded blind by the same model (Opus) twice. Lab: today's 33-34 of 36 good, new 33 of 36. Hard questions answered by 4 Live itself are counted too (lab 5 of 40).

## 3. Live phase (S5): when the backup takes over

**No "backup mode" to get stuck in.** Every 3.1 report is judged on its own. First match wins:

| # | For this stretch of speech, 4 Live... | 3.1's report is |
|---|---|---|
| 1 | already said "question" | a duplicate: logged, dropped |
| 2 | was down, was swapped, or spoke aloud at any moment of it | **used at once** |
| 3 | said "no", having heard all of it | dropped *(provisional, section 4)* |
| 4 | made no call, and there was speech | held until 2.0 s after speech ends, at most 2.5 s; if still no call, **used** |
| 5 | made no call, and there was no speech | dropped as invented |

- **Speech** = new Deepgram words, or 500 ms of voice since 4 Live's last call (the same limit as interviewerTurn.ts:253).
- **2.0 s:** the slowest of 77 lab calls took 1.4 s. 3.1 itself reports about 2.8 s after speech, so the wait is usually already over.
- **Rule 2 comes before rule 3 on purpose:** after a forced cut the lab's 4 Live heard only the tail of a question and said "no" (F11).

| Failure | What happens | Who answers |
|---|---|---|
| Connection cut | Reconnect tries after 0.3, 0.6, 0.9 s, then every 15 s (LiveRouterSession.ts:37, 483-496). Rule 2 covers the gap | 3.1 or text rule spots; Flash-Lite answers |
| Silence with the line open | Rule 4 for each question. After 2 in a row: reconnect, at most every 2 min (3.1's own numbers, GeminiLiveRouter.ts:294-296) | same |
| Refused session, or down 20 s in a row (also at the start) | **Whole meeting returns to today's app**, same function as the setting (section 6) | today's app |
| Session refresh | New session opens first, swap after 2 s of quiet (exists: 351-391). Rule 2 if speech overlaps it | normally 4 Live |
| Late report | Existing late and duplicate checks. It never reopens an answered question | - |
| 3.1 down too (same Google key) | The text rule keeps working; 3.1's own switch to 2.5 stays | Flash-Lite, then Qwen4 |

20 s = all quick tries plus one slow one. It must be a timer: quota refusals never raise today's "failed" signal (471-478).

- **The user sees:** answers continue, a few seconds later in the worst case. No pop-up. The Live button's tooltip says "4 Live down, backup on".
- **No double answers:** rule 1, plus today's checks, which still run on everything that passes.
- **No lost question:** only rules 1, 3 and 5 drop a report, each with a log line. The text rule can still trigger an answer in all five.
- **4 Live returns:** it counts again from the next stretch of speech that starts after it is up. After the 20 s rule it stays off until the user switches it on, so it cannot flip back and forth.
- **3.1's own "stuck" check** counts turns no Live model claimed (main.ts:1117). It must now count turns *3.1* did not claim, or 4 Live's reports would hide a dead backup.

## 4. The four disagreements: PROVISIONAL, to be decided after the counts

| Case | Provisional rule | Why |
|---|---|---|
| Only 4 Live | Use it | 0 of 13 small talk in the lab; waiting for 3.1 costs about 1.7 s |
| Only 3.1 | 4 Live silent: use 3.1. 4 Live said "no": follow 4 Live | 3.1 reported 3, 0 and 5 of 14 small-talk lines in flights 1-3. 4 Live's only wrong "no" was after a cut |
| Both, different text | Answer Deepgram's words, one answer | Already so today |
| Both, different times | First one marks, the later one is dropped | Rule 1 |

Not a rule yet: the **text rule** says "question" and 4 Live says "no". Today that is answered, and S5 keeps it. S2 counts it.

## 5. Cost, quota, load

| | Today with 4 Live answering | This design |
|---|---|---|
| Live sessions | 2 (3.1 + 4 Live), 3 for a moment at a refresh | **the same** |
| Google closes for quota | 0 in flights 1-3; 13 in the lab with about 5 sessions open | expect 0 |
| Price | free tier: 0. Paid: $0.005 per audio minute per session, so about $0.60 an hour for two | the same, plus a few output words |
| Memory, processor | lowest free memory 7.1-9.4 GB in flights | no new process; expect no change **[A]** |

- Google's docs: a 4 Live connection lasts about 60 min (warning at about 57), older Live models about 10 min. Limits are per project. Free tier: 65,000 tokens a minute for 4 Live. No limit on simultaneous sessions is published for it.
- An older estimate of ours has paid Live cost several times higher, because context may be billed again every turn. Not re-checked.

## 6. The setting

**One setting, "Question spotting": `today` (default) / `shadow` / `4live`.** Stored in settings; `NATIVELY_LIVE_SPOTTER` overrides it for test runs. A bad value refuses to start, like the other switches (main.ts:3974-3978).

- `today` changes nothing: `NATIVELY_LIVE_ROUTER_MODEL` works as now (unset = 3.8). `shadow` and `4live` need 4 Live as router and choose it themselves; an explicit 3.8 beside them refuses to start.
- **Back mid-interview:** choose `today` in Settings. 3.1 decides from that moment, since it never stopped. 4 Live closes and 3.8 opens; until it is up, Flash-Lite answers. An answer in progress finishes.
- **Needed for this:** the router model, its label and its tool mode are fixed once at start (main.ts:997, 2901-2902). They must become changeable during a meeting.
- Hands-free ("auto") mode only. "Suggest" and "off" stay on today's path.

## 7. Tests and pass marks

**Order:** spike (section 8) -> S2 build and shadow flight -> S3 -> S4 practice call -> user picks the rules -> S5 flights.

- **Unit, test first:** the five rules, one test per row and time limit; `today` byte-identical in setup message and events; "no" emits no turn event; malformed calls; reports during a refresh; the 20 s switch for cut, refused and quota; switching mid-answer; 3.1's stuck check.
- **Replay, no Google calls:** feed the 3.1 reports, voice marks and Deepgram words of flights 1-3 plus the lab's 4 Live calls through the rules. Flight 3's invented reports must be dropped and no real question lost. Limit: the 4 Live side comes from another run.
- **S3 stress:** recorded real voices and accents, interruptions, a cut mid-question, weak internet, one full hour without a restart, hiss, keyboard and distant voice.
- **Takeover drills:** the existing `router-drop` covers the cut. New: `router-mute` (silence) and `router-refuse`. Each also fires *in the middle of a question*.

**BEFORE = flight 3** (same audio). Normal variation = flights 1-3.

| Measure | Flight 1 / 2 / **3** | Pass (S5) | Stop |
|---|---|---|---|
| Good answers of 75-76 (two graders) | 60-61 / 57 / **57-58** | at least 55 | under 53 |
| Wrong answers | 0-1 / 2-3 / **3** | at most 4 | over 5 |
| Easy answers good (paired, S2) | lab 33-34 of 36 | at most 2 fewer | over 4 fewer |
| Questions found by 4 Live, uncut | lab 77 of 78 | at least 3.1's count minus 1 | 3 or more below 3.1 |
| Small talk answered, of 14 | 2 / 0 / **3** | at most 1 | over 3 |
| Two-part questions split, of 18 | 8 / 9 / **9** | at most 10 | over 11 |
| First word, typical: all / noise (s) | 0.7/4.5, 0.7/3.7, **0.7/4.3** | at most 0.9 / 4.8 | over 1.2 / 7.3 |
| Speaks aloud, per hour | 0 / 1 / **0** | at most 1 | over 3 |
| Drills: questions lost / answered twice | - | 0 / 0 | any, after one fix round |

- Between pass and stop = not clear: fly once more, then ask the user.
- Two S5 flights; both must pass. S2 or S3 failing after one fix round = 4 Live keeps the easy answers only (the plan's stop rule).
- **Split questions are the main risk to watch.** 4 Live ends a turn after 0.8 s of quiet, and in 13 of 93 lab items it called before the question was over. An early "question" can mark a lead-in that today's app leaves alone.

## 8. Not covered, and the first spike

**Not covered**
- Two or more interviewers, other languages, "suggest" mode, the candidate's voice leaking into the call.
- Better words, faster end of speech, better hard answers: out of scope by decision.
- The everyday app with Groq on. No flight measures it; S4 should run with it on.
- Google changing the model or its limits. The setting is the answer to that.
- A wrong "no" from 4 Live is not rescued (rule 3) unless the text rule also marks the question.

**Spike, before any app code: does the new instruction still work on audio it was not tuned on?**
- **Why this one:** if 4 Live's "no" cannot be trusted, rule 3 fails and so does the point of the design. The "no" tool was added after seeing small-talk lines of this same stress hour. Only 13 such lines were tested, so the true error rate could still be about 20%. An earlier instruction also looked perfect on its tuning questions and failed on fresh ones.
- **What:** the 97-question fresh roster (clips exist; never used with this instruction) mixed with 60 new lines that are not questions: small talk, remarks, set-up sentences. Real time, one unbroken run of about an hour, through the app's own `LiveRouterSession` (the lab used its own connection), refresh every 5 calls. No app, nothing else on the key.
- **Pass:** at least 94 of 97 questions reported, at most 2 real questions called "no", at most 3 of 60 other lines called "question", at most 1 spoken reply.
- **Fail:** one instruction fix, then a re-test on *other* fresh lines. A second fail = stop, and 4 Live keeps the easy answers only.
- **It does not show:** real voices, noise, cuts, or the effect on answers.

## Questions for the user

1. **Our text rule marks most questions first today. Keep it beside 4 Live?** Recommended: yes. It works when Google is down. S2 counts how often 4 Live would have said "no", then you decide.
2. **3.1 says "question", 4 Live clearly said "no": which mistake is worse, an extra answer or a missed question?** Recommended for now: follow 4 Live, but only if it heard the whole sentence. Final choice after the counts.
3. **If 4 Live is gone for 20 s, return to today's app for the rest of the meeting?** Recommended: yes, with a manual switch back.
4. **Is a line in the Live button's tooltip enough when the backup is working?** Recommended: yes. A pop-up would distract you mid-interview.
5. **Start with the one-hour spike before any building?** Recommended: yes. It is the cheapest way to find out if the idea fails.
