# Proposal: test set version 3 (27 Dec 2026)

**Verdict: keep the present set as the base, cut it from 96 to 51 clips, and add 26 that aim at what it misses. The hour becomes about 31 minutes. Around it go a short check, ten fault drills (five with two or more things failing together) and a truly unseen set. Nothing is built; you decide first.**

Three facts behind this:
- **59 of the 82 questions were good in all four recent flights, for both graders.** They cost time and tell us little.
- **17 of 64 failure kinds are caught by nothing today**, 20 only partly (FAILURES.md).
- **The "unseen" set was not unseen.** 30 of the 45 holdout40 clips are also in stress60, on which Version 2 was tuned. On the other 15, last night's Version 2 flight had 12-13 good and the app of 2 October 14 good and 1 wrong. That is too few to rank them, but it does not support "proven on 45 unseen questions". Please read this morning's comparison on that set as 30 + 15.

## 1. The set, organised by job
Checks name the job, never the model: "the part that spots questions is silent", not "4 Live is silent". Swap a model and the tests stay valid. (P and T numbers: FAILURES.md.)

| Job | What is played | Failures aimed at |
|---|---|---|
| **Hear** | noise section; terms and figures (S1Q04F, S2Q02); drills 1-3, 6, 8 | P01-P04, P07 |
| **Spot** | 3-word questions (A10, RE11, RH02); requests without a question mark (D05, D07, F14, L03); 12 small-talk lines, 3 of them shaped like questions; two-part questions and lead-ins | P10-P13, P17 |
| **Decide** | pauses of 0.6-3 s, 6 s and 10 s; pauses inside a sentence; long questions; typing noise; quick follow-ons | P18-P22, P24, P26, P51 |
| **Look up** | a follow-up after 150 s of silence; one that returns to a question several turns back; one personal question; the lookup time | P27, P28 |
| **Write** | all 64 questions, graded; the Qwen4 stretch | P29, P30, P34 |
| **Take over** | drills 1-10 | P01-P04, P36, P38-P42 |
| **Display** | corrections and added conditions; one screen question; the screen compared with the log | P44, P45, P47 |

### Keep, drop, add
| | Count | What |
|---|---|---|
| Keep from stress60 | 51 | A01-A04 A09 A10 A12 A14 A15; B01 B02 B12 B14 B17 B18; C01 C02 C04 C05 C07 C10 C12-C16; D01-D08 D10 D12 D15; E01 E04-E08 E10 E13-E16; F12 F14 F15 |
| Drop | 45 | mostly items that were good every time. Silences of 62 s become 22 s, except one of 150 s |
| Add: follow-on clips, already recorded | 11 | X01-X06, X09-X13: corrections, added conditions, remarks, a repeat |
| Add: clips from older sets | 11 | long: S1Q04, S2Q02, L03, L07. Broken off mid-sentence: U05, U12. Follow-up with a misheard term: S1Q04F. Very short: RE11, RE14 + RH02. Screen: C03 of interview60 |
| Add: existing recordings, re-cut | 2 | the same two-part questions with a 6 s and a 10 s stop, just before and after the app's 8 s limit (from B05 and B13) |
| Add: new recordings | 2 | one follow-up to a question several turns back; one personal question (4 Live became the default without one in any set) |
| **Total** | **77** | **64 questions, 12 lines to ignore, 1 where either is fine (X13)** |

Two of the noise items get typing sounds instead of hiss. That adds no item.

### Your questions about coverage
- **4 Live's job.** Largely covered already, better than first thought: small talk shaped like questions (A02 A03 E01), two-part questions (section B), noise (section C), and 208 silent lab lines. Missing were pauses inside a sentence, other kinds of noise, and long questions. Added.
- **Two questions in one breath.** The app handled 12 of 12 in a lab replay, so no item is added beyond the two-part ones.
- **Qwen4.** It has written answers in the real app: 22 in one drill flight, and 10 on 26 December when Google was overloaded (8-9 of the 9 graded were good). In the Version 2 flight that day: 0. Its share follows Google's load, so nothing tests it on purpose on today's versions. Drill 5 does.
- **Follow-ups.** 6 of the kept items follow the question just before; none reached further back. One returning follow-up and the 150 s silence close that. The silence matters: people often talk for minutes before the follow-up comes.
- **Stopping and going on later.** Tested to 3 s in flights and 4 s in the lab. Now 6 and 10 s; the 10 s one also covers going on while our answer is on screen.
- **Correcting or changing the question.** Exists (C05, X02, X04), but the X clips never ran in Version 1. Now they will.
- **Cutting in while you speak.** No item needed: your microphone goes only to the recording, so the app hears an ordinary question.

## 2. The tiers
Times from past runs and the real clip lengths. Requests to 3.5 Flash-Lite are scaled from about 185 for a 92-answer flight, so they are estimates.

| Tier | When | Sound | Total time | Flash-Lite (500/day) | Groq (100/day) | 4 Live |
|---|---|---|---|---|---|---|
| **1. Quick check** | after any change to the answer path | 4.4 min, 13 clips | ~15 min | ~25 | V1 ~25, V2 0-3 | 1 session |
| **2. Standard flight** | before a merge | ~31 min, 77 clips | ~40 min, a pair ~80 | ~130, a pair ~260 | V1 ~135 (runs out), V2 under 20 | 1 at a time |
| **3. Fault drills** | when a backup, Version 2 or a connection changes | 10 runs of 4-6 min | ~65 min; two runs ~13 | ~90 | up to ~60 | 1, or none |
| **4. Sealed set** | once, before a new default or a big merge | ~16 min, 34 clips | ~25 min, a pair ~50 | ~60, a pair ~120 | V1 ~65 | 1 |

- One full round before a big merge (pair, drills, sealed pair) is about 470 requests: **a whole Google day, nothing beside it.** Two standard pairs do not fit in one day.
- V1 cannot fly an hour, or this half hour, without spending Groq's day. That is its real state, so it is reported, not hidden.
- The question set for the quick check: A04 A10 B02 B12 C01 C12 D05-D08 E04 X03 X04. It also runs the affected tests and the replays of recorded flights.
- Grading: only tiers 2 and 4 and drill 5 need graders.

**Only when that part changes** (all exist): sound output switch, microphone stall, stop/crash recording, version switch, silent 4 Live lines, model benches (126 recorded prompts for the writer, 40 easy questions for 4 Live).

### The ten drills
The simulated video call runs beside them, as in flights; the camera effect must be started.

| # | What fails | What must happen | Exists? |
|---|---|---|---|
| 1 | Spotter cut; later words cut; later a connection that never answers | 0 lost, 0 doubled, words whole | yes, as two runs |
| 2 | Words go silent; later the spotter goes silent | words back within 10 s, 0 lost | yes, as two runs |
| 3 | The writer fails once; later the words service refuses | message shown, 0 lost, words back after about a minute | V1 only |
| 4 | Spotter out for the whole call, with 2 small-talk lines | 0 lost; small talk answered is counted (1 seen) | yes, but by editing the built app |
| 5 | **Google's writers fail for 12 hard questions in a row: Qwen4 writes them all** | 12 answered, 0 empty; quality and speed, first four against last four; graphics memory never under 1.5 GB free | the switch exists, the run does not |
| 6 | **Spotter out + words silent** (4 Live is also Deepgram's spare) | 0 of the clear questions lost once the silence is noticed | no |
| 7 | **Spotter out + Groq's day spent** | 0 of the clear questions lost; the rest counted | no |
| 8 | **Steady noise + words silent** (fix under way) | 0 lost | no |
| 9 | **All of Google gone** (one key: 4 Live, 3.1, both Flash-Lites) | Deepgram, Groq and Qwen4 carry the call; never a blank | no |
| 10 | **Google's writers fail + Qwen4 frozen** | a visible message; Qwen4 back in about 30 s | yes, never on V2 |

### Rules for the sealed set
1. Two sets, A and B: 30 new questions and 4 small-talk lines each, two voices. A separate writer gets the list of shapes, not our clips or our code notes.
2. They stay in their own folder with a fingerprint. Builders never open it. A script refuses any clip or question that is also in another set.
3. A set serves **one decision**: each version once, or twice if a flight is void. Only totals are shown before the decision.
4. As soon as anyone changes the app because of one of its items, the set is seen. It moves to the ordinary pool, B takes over, and a new B is written.
5. holdout40 is retired as "unseen". Its other 15 clips stay as extra material.

**Rule for the standard set:** a new failure adds one item, in the same change that fixes it. An item that was good in six flights in a row and guards no failure kind leaves. Limit 80 items or 35 minutes. After any change of the list, both versions fly again, because scores of different lists cannot be compared.

## 3. Measures and marks
| | Measure | Mark |
|---|---|---|
| **Reliability** | questions lost; answers replaced, doubled, empty; small talk answered; stray marks; wrong screenshots; errors | each 0. One miss = find the cause; a second try does not erase it |
| | words kept when Deepgram fails | at least 95% of longer words |
| | screen matches the log (every answer visible, none gone) | all |
| **Speed, ours** | end of question to decision, typical / slowest 10% | V2 at most 0.9 / 1.9 s (measured 0.6-0.7 / 1.1-1.7). V1 at most 0.9 / 3.5 s (0.7-0.75 / 3.1-3.2) |
| | decision to asking the model, typical | at most 0.05 s (0.013; before the fix 0.45-0.49) |
| | easy question, first word, typical | at most 1.0 s (0.7) |
| **Speed, Google's** | hard questions, first word; share over 5 s | reported with Google's refusals per flight; compared only inside a pair flown back to back |
| **Quality** | good / weak / wrong, two blind graders, all versions in **one** batch | wrong: at most 2 more than the other version, each one read. Good: not lower by more than the noise below |
| **Qwen4 stretch** | the same grades beside Flash-Lite on the same 12 | alarm at 2 wrong or 3 fewer good. Speed: report first, set the mark after run one (seen so far: 0.7-3.8 s mostly, 7 s after a stall) |

**A flight is void for quality** if a daily allowance ran out, a fault did not fire, or the machine check failed. It still counts for reliability.

### What each tier can and cannot see
Worked out from the four graded flights of 25-26 December, where two flights of one version differ on 13-15 of 82 items. The new clips have never been graded, so expect about these values.

| Test | Smallest change it can show | It cannot show |
|---|---|---|
| Quick check | something broken; our own time off by about 0.3 s | any change of quality |
| Standard, one flight each | about 7 of 64 good answers | 3-4 answers better or worse |
| Standard, two flights each (order V2 V1 V1 V2, two Google days) | about 5 of 64 | less than that |
| Old full hour, one each | about 7 of 82 | shown for comparison: per flight it is finer, per minute it is not |
| Sealed set, one each | about 5 of 30 | anything finer: it catches a fall, not a small gain |
| Drills | lost, doubled, slow recovery | quality; drill 5 shows only a clear fall |
| Writer bench, 126 prompts twice | about 6 of 126 | the app around it |

- "0 lost of 64" still allows a true loss of up to about 1 in 20.
- Passing means "no loss we could see", never "equal".
- Small quality questions belong on the bench, not in flights.

## 4. How each check is proven first
No check counts until it has gone red on a case known to be bad. Most of these are recorded logs and cost no flight.

| Check | Known-bad case |
|---|---|
| Scoring | recorded flights with hand-checked answers: B17 (w1), D06 and D08 (g1), R05 (h1), E05 E07 E14 (23 Dec) |
| Replaced answers | V1 with its follow-up rule switched off |
| Short question lost | today's V1: A10 |
| Lookup time | flight g1p1, before the fix |
| Noise time | flight of 23 Dec: 7.3 s |
| Lost words, drills 1-3 and 6 | the Deepgram backup switched off |
| Drill 8 | feat/v2-complete 5281ddb3, without the noise fix |
| Drill 5 and 9 | the same with Qwen4 switched off: must report unanswered |
| Drill 7 | an empty "nobody spots" log: must report all lost |
| Drill 10 | the freeze log of 24 Dec before the fix |
| "The fault really fired" | v2e4, v2e5 and the first mid-answer freeze: must be called void |
| Allowance ran out | flight v2f2: must be called void |
| Graders | in each batch 3 known wrong and 3 known good answers, plus 10 old ones to see drift |
| Sealed set check | holdout40 against stress60: must find 30 |
| 6 s and 10 s stops, returning follow-up, mid-sentence pauses | no known-bad build exists; the first flights show where both versions stand |

## 5. What it takes
Claude builds, a second Claude reviews. Past builds of this size took 20-50 minutes each including review; sound runs take real time.

| Order | Work | Size |
|---|---|---|
| 1 | One scorer in the harness: the four corrections, void rules, all jobs, screen against log. Proven on recorded flights | 1-2 builds |
| 2 | The 77-clip set: assemble, re-cut 2, record 2 | 1 build |
| 3 | Missing drill switches (spotter out, Groq spent, all of Google gone, noise) and a drill checker that knows every fault | 1-2 builds, app code for test runs only |
| 4 | Sealed sets A and B, with the overlap check | 2 blind writers |
| 5 | Small: time limit in the start check; memory and priority in the machine check; the 5 always-red tests repaired or removed | 1 build |
| 6 | Proof runs, then first flights of both versions | ~4 h with the PC free, over two Google days |

Roughly 5-7 builds, about 3 hours, partly side by side. Step 1 comes first: it also makes the flights already flown more trustworthy.

## 6. What stays untested, on purpose
- **Real speech**: accents, mumbling, two interviewers, people talking over each other, a real Zoom or Meet. Your practice call stays the only test of that.
- **The network gone completely**: only drill 9 comes near.
- **Tests without sound only**: P06, P14, P15, P16 (needs a test first), P23, P25, P31-P33, P35, P43, P46, P49. Rare or purely internal, cheap to test that way.
- **Watched, not provoked**: skipped 4 Live refresh (P50), Qwen4 without enough memory (P37).
- **Only when touched**: headset change, microphone, recording (P08, P09, P48). Bluetooth call mode and sleep were never tested.
- **A distant voice as noise** (half of P22): only typing sounds are added.
- **Silence starting between the halves of a two-part question** (P05): accepted earlier.
- **Tool failures:** T01, T02, T04, T06, T07, T10, T12 are fixed by the build; T03 and T13 by planted answers and the noise table; T05, T09, T11 by launch checks. T08 (a test passing for the wrong reason) is covered only by breaking code on purpose and by the quick check.

## 7. Your decisions, most important first
1. **May Version 2 become the default only after all ten drills and a new sealed set?** I recommend yes. In Version 2 one part does three jobs, and no planned double failure has ever run.
2. **Replace holdout40 with two new sealed sets?** I recommend yes. Without it there is no honest "unseen" result.
3. **Accept the 31-minute set instead of the hour?** I recommend yes: about the same sensitivity per minute, far more kinds of failure. Price: old scores can no longer be compared, so both versions fly again.
4. **What should happen when all of Google is gone?** I recommend: Qwen4 answers every clear question, slower is fine, and the screen says so. This becomes the pass mark of drill 9.
5. **Should drills block ordinary merges too?** I recommend only the drills of the part that changed, plus one double.
6. **Turn on the existing repair for late follow-ups (P28)?** I recommend deciding after the first flight with the 150 s silence and the returning follow-up shows how often it hurts.
