# Review of DESIGN-4live.md (fresh Opus, 24 Dec 2026)

**Verdict: MUST-CHANGE.** The premise correction is right. The design is bigger than its gain, and three takeover rules can lose a question.
Read-only: code at 171a57c6, logs of the 12-23 and 12-24 flights, raw lab calls. No app run, no API call.

## 1. The key claim: holds, with two corrections

| Flight | Answers | Text rule marked first | 3.1 marked first | 3.1's first report after the answer was sent | Typical delay after sending |
|---|---|---|---|---|---|
| 12-23 (4 Live) | 91 | 78 | 13 | 64 | 2.1 s |
| 1 | 94 | 80 | 14 | 71 | 2.0 s |
| 2 | 91 | 82 (+1 revived) | 8 | 71 | 2.1 s |
| 3 | 92 | **76** (+1 revived) | 15 | 70 | 2.2 s |

- The spec's "80 of 92 first" in flight 3 is the *label on the answer*. A verified text mark replaces an earlier unverified 3.1 mark (turnDispatch.ts:8-12). Truly first: 76. My count of late reports is 70, the spec says 64 (different attribution). The conclusion is unchanged.
- **All of this is with Groq off.** In the everyday app Groq reads the words first. So the share 3.1 saves, and what 4 Live could add, is **not known for the app the user really runs**.

### What 4 Live can really add, per stress hour (80 questions, 14-16 small-talk lines)
| Gain | Evidence | Size |
|---|---|---|
| Extra answers to small talk or invented questions | 0 in both 12-23 runs and in flight 2; flight 1: 7 (5 of them before the late-report rule existed); flight 3: 3 small talk + 1 repeat | 0 to 4, zero in 3 of 5 runs |
| Questions missed today | A10, D05 | 1 to 2 |
| **Faster answers where the text rule says no (the spec misses this)** | D07, F14, A10 and C16 waited 3 to 7 s for 3.1. 4 Live reports about 1.1 s after speech, before our "not a question" verdict; the turn then goes out at the normal 1.2 s. Checked in the real turn code: report at 1.1 s -> sent at 1.2 s; at 2.9 s in other words -> 6.6 s | about 4 to 5 questions, 2 to 5 s each |
| Everything else | the text rule is already first | nothing |

Good answers (57-58 of 76) could rise by 1 or 2: inside normal variation, so a flight cannot show it.
**Worth it? Not as designed. Yes in the small form below, if the everyday app with Groq on still shows the problem.**

### Options
| | What it does | Gets | Cost |
|---|---|---|---|
| 0. Nothing | today | - | - |
| 1. "No" only | 4 Live's "no" stops 3.1's reports that the words do not support | the extra answers only | same instruction change, same easy-answer re-grade |
| **2. Second opinion (recommended)** | Text rule and 3.1 stay as they are. 4 Live's "question" marks the turn like any other report. Its "no" (whole sentence heard, no voice since) blocks only a 3.1 report that the words do not support (`replaced` / `unverifiable`) on a turn the text rule declined | all three gains | instruction change + about one rule |
| 3. This spec | 4 Live leads, 3.1 held or dropped | the same three gains; nothing extra found in the logs | five rules, a hold timer, a 20 s switch, router model changeable mid-meeting |

In option 2 a cut, silence or refused session needs **no takeover at all**: 4 Live says nothing, so today's app runs unchanged. That fits "the backup fills in wherever 4 Live fails" best. Option 1 costs nearly the same as option 2 and gives less.
Limit of option 2: a 3.1 invention that quotes real words still passes, as today.

## 2. Disagreement and pass marks

- 3, 6, 6, 8 of 93 is correct (the fifth run, 12-23 with 3.8: 4). **But 3.1 disagrees with itself between flights on 1 to 8 of 93.** So 3-9% is mostly run-to-run noise. It says nothing about the user's 1%. Only the same-run shadow count can.
- One flight (about 93 stretches) can separate 1% from about 8%, not 1% from 3%. The spec's 300-stretch figure is right.

| Mark | Problem |
|---|---|
| Small talk answered: pass at most 1 of 14, stop over 3 | **Cannot decide.** Today's rate is 5 of 42, so today's app passes a flight about half the time (flight 2 had 0). The stop would almost never fire. This is the main gain |
| Found: at least 3.1's count minus 1 | 3.1 itself found 80, 79 and 82 of 82 in flights 1-3. The margin is smaller than the variation. Compare the same run and list the ids |
| Good answers at least 55, stop under 53 | A guard against big harm only. A real loss of 3 passes about half the time. Say so |
| Drills 0 lost / 0 twice | No number of trials given. 0 of 5 still allows a 45% failure rate |
| Spike: at most 3 of 60 | A model with a true 5% error fails 35% of the time; a pass only proves under about 12% |
| Spike: at most 2 of 97 | A pass only proves under about 6%; a true 3% fails more often than not |

## 3. Takeover rules: sequences that go wrong

1. **Which stretch does a 3.1 report belong to? Not defined.** 3.1 typically reports 2.8 s after speech, at worst 7 to 21 s. In rapid questions the report for Q1 lands while Q2 is running. 4 Live down for Q1, back for Q2, says "question": rule 1 drops Q1's report. **Q1 lost.** "No new rule" (section 1) does not cover this.
2. **Rule 1 treats "4 Live said question" as "the app accepted it".** The later checks can still drop 4 Live's report (stale-mark, fragment, unverifiable). Then 3.1's report, which today would have rescued the turn, is dropped as a duplicate. The second-half rescue (B02) works only *after* the turn is declined, and 4 Live reports about 0.6 s *before* that, so an early dropped report cannot rescue. Not seen in the data: with the lab's own words B02 marks correctly. Fix: a duplicate only if 4 Live's report **marked or answered that turn**.
3. **"No" to a half-heard sentence.** The lab's 4 Live said "no" to the lead-in of 6 items (B06 B09 B12 B15 B18 C15) and "question" 1.0-1.2 s after the rest. If that second call never comes, rule 3 matches before rule 4 and drops 3.1's report. **Question lost.** Fix: a "no" counts only if there was no voice after it.
4. **Switching to `today` mid-interview:** a 3.1 report held by rule 4 has no stated fate. It must be released at once. 4 Live calls already on the way must be ignored for marking.
5. **The 20 s switch** opens a *new* 3.8 session, on the same key, just when Google is refusing sessions, and is one-way for the rest of the meeting. Rule 2 already gives the same cover. It also contradicts "no backup mode to get stuck in".
6. Session refresh: safe for spotting (2 s of quiet, new session first). A forced swap or cut inside speech is covered by rule 2, once point 1 is fixed.
7. Double answers: none found beyond today's.
8. A10 through "3.1's path": 4 Live's wording scores 0.00 against the words (`replaced`). It works only because it arrives before our "no" verdict. Later than that, it waits 3.7 s and may be dropped as a fragment, as in flight 3. Needs a test.

## 4. What to cut

- Rule 4's hold, rule 5, the 20 s switch, and the router model changeable mid-meeting: none was asked for, and option 2 needs none of them.
- Change of router model: takes effect at the next meeting. Spotting returns to today's at once.
- `router-mute` stays (the user asked for silence to be tested). In option 2 it is one check: with 4 Live silent, the event log equals today's.
- Keep: no 4 Live wording in the answer prompt, "no" emits no answer event, separate instruction constant with checksum.

## 5. One setting, nothing deleted

- Nothing is deleted. Correct.
- `today` as default is right (unset = 3.8). **"Exactly today's app" is not yet true:** two changes sit outside the setting: the refresh's new quiet detector (section 2) and 3.1's changed stuck check (section 3). Tie both to `shadow`/`4live`, or list them as separate changes with their own tests.
- Switching to `4live` also changes who writes the easy answers (3.8 -> 4 Live). BEFORE = flight 3 already had 4 Live there, so no flight compares against the user's real default. Say so in the setting text.

## 6. The spike

Right question (can "no" be trusted?), wrong material.
- 97 clean questions mostly re-test what is known (77 of 78). The error that matters is a wrong "no" **where the text rule also fails**.
- "Production parameters" are missing: clean audio only, although 3.1's inventions were worst in the noise section and refreshes there were skipped 5 of 5. No pause after a lead-in, no cut.
- 157 clips at the stress pace (33 s each) take about 87 min, not an hour.

**Smaller and sharper:**
- **Step 0 (minutes, no 4 Live):** run the everyday Groq detector over the interviewer lines of flight 3. If it already finds A10, D05, D07, F14 and rejects E13, E15, E16, most of the gain is gone: stop here. Needs about 100 to 200 Groq calls. Groq cannot fix 3.1's inventions, so also count those.
- **Step 1 (about 50 min, one run through `LiveRouterSession`, refresh every 5):** 30 fresh questions that the text rule rejects (pick offline, free) + 50 fresh non-questions + 10 lead-ins with a 1.5-3 s pause; a third under noise; 2 cuts mid-question.
- Marks: at most 1 of 30 called "no"; at most 4 of 50 non-questions called "question"; every lead-in's second half reported; at most 1 spoken reply. State what a pass proves.

## 7. Blocking or not

- **Not blocking by default on gemini-4-live.** Google's [Live API tools page](https://aistudio.google.com/docs/live-api/tools): function calls run `NON_BLOCKING` by default on gemini-4-live and gemini-3.8-live. Only 3.1 Flash Live always waits for the reply.
- Our logs agree: the lab arm made 44 calls over 10 sessions in the last segment with no reply sent, and later calls kept coming.
- The comment at LiveRouterSession.ts:19 is wrong; the spec is right. The page does not say what happens when a reply is never sent, so "no reply" rests on our tests only.

## Must change
1. Choose option 2, or justify what option 3 adds that the logs show.
2. Correct the premise numbers (76 first, not 80), add the missed speed gain, state "Groq off" as a limit on the whole case.
3. Measure with Groq on before building (step 0), and fly the shadow with it on at least once.
4. Define which turn a 3.1 report belongs to; duplicate = 4 Live's report was accepted for that turn; "no" void after new voice; held reports released on a switch.
5. Drop the 20 s switch and the mid-meeting router change.
6. Put both side changes behind the setting.
7. Replace the small-talk mark (same-run count over more lines, plus replay); compare "found" within one run; give the number of drills.
8. Replace the spike with the two steps above.
9. State that 3-9% equals 3.1's own variation.

## Not verifiable here
- Groq's effect in the everyday app, and whether the user's daily quota lasts an interview.
- 4 Live's "no" on real voices; all evidence is synthetic, 13 small-talk lines (true error up to about 20%).
- The paired disagreement rate: no run has both spotters on the same audio at the same time.
- Google's undocumented limit on simultaneous sessions, and behaviour with no tool reply over a full hour.
- My turn-code checks used 4 Live's lab calls with another run's words. The offline duplicate check agreed with the app on 104 of 107 logged cases.

---

# Round 2: re-check of DESIGN-4live v2 (24 Dec, same reviewer; read-only, offline checks only)

**Verdict: MUST-CHANGE, one correctness item: the rule that ties a mark to a turn.** All nine points of round 1 are settled.

## Round 1 list
| # | State |
|---|---|
| 1 smaller form, 2 numbers, 3 Groq first, 5 cuts, 6 setting, 7 marks, 8 spike, 9 disagreement | done |
| 4 takeover rules | done for the "no" (void after new voice, whole turn heard, 30 s check, switch acts at once). The "question" side is the item below |

## The author's rejections: all accepted
- "1.2 s only for finished questions of 4+ words": right, my sentence was too broad. (A10 as Deepgram writes it does read as finished in all 5 flights, so it should go at 1.2 s, not 3.7 s.)
- C16 left out: right, the lab run did not contain it.
- 71/71/70 depends on pairing: right. The conclusion does not.
- Stuck check untouched: right, because 4 Live's wording never enters the turn.

## The new finding: confirmed
Real turn code, "no" verdict at 1.2 s, a mark at 2.9 s without matching words: the declined turn is closed, an empty turn opens, and it closes 8 s later as nothing-heard. **The question is lost.** With 4 Live's wording passed on, it would go out at 6.6 s in 4 Live's words. So the small function is needed.
Block check also confirmed: unsupported 3.1 marks after a "no" in flights 1-3 are E13 E16 / E08 E13 E15 E16 (small talk) and A10 three times, F14 twice (real), plus C16.

## Must change: "the turn must have opened at least 0.8 s earlier"
The age of the turn is the wrong clock. It fails both ways:
1. **Refuses the right turn.** While an answered turn is still open (8 s), new voice does not open a turn; the next Deepgram final does. Checked: a short rapid question whose final comes 0.7 s after speech gets a turn only 0.4 s old when 4 Live calls. The mark is ignored: the short questions this is built for.
2. **Marks the wrong turn.** On a slow connection, Q1's call arrives 2 s or more after Q1. Q1 is already answered, the next line (small talk) opened its turn over 0.8 s ago, and that line gets the mark: **small talk answered**. Lab calls took at most 1.4 s, so this needs a delay. Weak internet is in the plan's tests.

**Fix: use the voice, not the turn's age.** Accept the mark only if the open turn's own speech has already *stopped* at least once, about 0.8 s or more before the call (allow for clock differences), counting from when its voice began, even if the turn opened later at the final. A line still in its first stretch of speech can then never take an earlier question's call. If our detector saw no stop (noise), ignore the mark: today's behaviour.
Remaining hole: a call so late that the next line has also finished. Rare; log the delay and refuse if two stops have passed since the last answered turn.

Tests to add: both cases above, a call during the next line, a mark with no detector stop.

## Smaller, fix in the text
- The mark must carry a "supported" verdict into the dispatch. With `unverifiable`, a question under 4 words is still dropped as a fragment (turnDispatch.ts:20-30).
- "It cannot cause a second answer" is too strong: a new turn that repeats an answered question can be marked. The existing duplicate check at dispatch covers it; say that.

## Not verified
The new function does not exist, so only its rule was checked. Groq's result was not read. Voice timing in case 1 is a synthetic sequence.
