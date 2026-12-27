# Can gemini-4-live tell when a long question is finished, and one two-part question from two? (24-25 Dec, EXPLORATION)

## Verdict
1. It hears "unfinished" well when the voice breaks off (10 of 12; 2 called finished too early). It cannot hold a first half that is a complete question (11 of 12 called finished), so the app must add to or replace an answer already shown.
2. The overturning test (D) FAILED: two-part questions whose second half does not start with "And" were joined 8 of 12 (6 of 12 with the text check; pass mark 9). Separate same-topic pairs wrongly joined: 2 of 12 (at the limit). The first set's 59/60 leaned partly on the "And" cue.
3. 4 Live B with P3 gets 77/84 against today's app at 54/84 (text rule) to 59/84 (detector accepts everything). About 18-19 of the app's misses are "two answers instead of one" on complete first halves, which flight 3 graded as good answers (8 of 8). Promising, not proven: synthetic voice, nothing graded, app replayed, not run.

## Main table: today's app against 4 Live B
Cells are right / two answers instead of one / lost / sent too early (items). 12 items per kind.
- Kinds 3 and 7 (two separate questions): right = two answers; lost = joined into one or one missing; early is not counted.
- "Sent too early" overlaps with the other three. For P3 it includes a partial answer released by the 4 s limit.

| kind | app, text rule | app, detector says yes | B P1 wait | B P2 replace | B P3 |
|---|---|---|---|---|---|
| 1 split, voice unfinished | 9/1/2/2 | 11/1/0/3 | 10/2/0/2 | 12/0/0/12 | 12/0/0/4 |
| 2 split, complete first half, "And" | 3/9/0/10 | 3/9/0/10 | 1/11/0/11 | 7/1/4/11 | 11/1/0/11 |
| 3 two separate questions | 11/0/1/0 | 11/0/1/0 | 12/0/0/0 | 12/0/0/0 | 12/0/0/0 |
| 4 two questions in one breath | 12/0/0/0 | 12/0/0/0 | 12/0/0/0 | 12/0/0/0 | 12/0/0/0 |
| 5 long, 20-35 s, thinking pauses | 7/1/4/1 | 10/2/0/11 | 10/2/0/2 | 12/0/0/9 | 12/0/0/8 |
| 6 D: split, no "And" | 2/9/1/10 | 2/10/0/10 | 0/11/1/12 | 6/3/3/12 | 8/3/1/12 |
| 7 D: separate, same topic | 10/0/2/0 | 10/0/2/0 | 12/0/0/0 | 10/0/2/0 | 10/0/2/0 |
| first 60 (kinds 1-5) | 42/11/7/13 | 47/12/1/24 | 45/15/0/15 | 55/1/4/32 | 59/1/0/23 |
| all 84 | 54/20/10/23 | 59/22/3/34 | 57/26/1/27 | 71/4/9/44 | 77/4/3/35 |

Policies:
- P1: show only `finished` answers.
- P2: show every answer; a `continues` call replaces the previous one.
- P3 (reviewer's proposal): wait while `unfinished` for at most 4 s; after a finished first half keep that answer and add the second below it.

P3 notes:
- The 4 s limit, counted from the call, released a partial answer early on 15 items (U01 U03-U06 U10-U12, L01 L03 L05-L07 L09 L10), because the next part takes more than 4 s to be spoken. A limit that counts silence only never fired here (pauses were at most 4 s): same right/two/lost, early drops to 27 of 84 (kind 1: 2, kind 5: 2).
- W04 and W05 count as "lost" (joined) although P3 keeps both texts on screen as one joined answer.

Text check (added after the review):
- A joined call's question must cover both halves: half of its 3-word runs, or 80% of its words of 5+ letters. It fails exactly the four the reviewer found (C01 C04 C08 C10).
- B's corrected numbers: first set P2 55/60 (was 59/60); kind 2 joined 7/12 (was 11/12); kind 6 joined 6/12 (8/12 by relation mark).
- Not applied to long questions (kind 5): there the field is a summary and was not judged.
- The app column uses a looser version on Deepgram's words (30% of runs or 50% of words).

## D: pass or fail
| measure | result | pass mark |
|---|---|---|
| two-part joined, by `relation` | 8/12 (missed V05 V08 V09 V10) | at least 9 |
| two-part joined, with text check | 6/12 (also V04 V07) | at least 9 |
| separate pairs wrongly joined | 2/12 (W04 W05, both "And") | at most 2 |

The four missed had a pointing word in V05 and V09 and none in V08 and V10. Too few to say what drives it.

## Which items B got wrong
| policy | items |
|---|---|
| finished too early | U02 U08 (split voice); L02 L07 (long); kind 2 by design: C01-C04 C06-C12 |
| P1 | U02 U08; C01-C04 C06-C12; L02 L07; V01-V08 V10-V12 (two answers), V09 (lost) |
| P2 | lost C01 C04 C08 C10 V04 V07 (replacing call dropped the first part), V09; two answers C12 V05 V08 V10; joined W04 W05 |
| P3 | C12 V05 V08 V10 (two answers), V09 (lost), W04 W05 (joined) |

## The earlier arms (first 60 items, call level)
A = today's lab prompt (arm b of e4), B = A plus `status` and `relation`; both 800 ms silence. C = B with 1500 ms, PARTIAL (items 01-06 of each kind, 30 items), stopped on instruction.

| kind | items with an answer call before the end (marked finished) A / B | final call after true end, p50/p90 ms A / B | second half joined A / B | every call shown, right A / B |
|---|---|---|---|---|
| 1 | 12 (12) / 12 (2) | 1065/1088 / 1047/1082 | 11 (text) / 12 | 0 / 0 |
| 2 | 10 (10) / 11 (11) | 1046/1084 / 1048/1070 | 8 (text) / 11 | 2 / 1 |
| 3 | 12 / 12 (correct: first question) | 1069/1096 / 1056/1120 | wrongly joined 0 / 0 | 12 / 12 |
| 4 | 0 / 0 | 1036/1082 / 1038/1088 | one call / one call | 12 / 12 |
| 5 | 9 (9) / 9 (2) | 1080/1158 / 1079/1154 | 0 (text) / 12 | 3 / 3 |
| all 60 | 43 (43) / 44 (27) | 1067/1144 / 1059/1104 | missed: 1 (U11) / 0 | 29 / 28 |

- A has no relation mark, so "joined" for A means its last question field holds the first part.
- C (partial): final call 1771/1893 ms; finished too early on kind 2 still 4 of 6; P2 right 28/30 (screen only); one wrong join (S01: two separate questions in one call). Not to be chosen.
- B on all 84: final call 1060/1111/1223 ms (p50/p90/max).

Timing of the replayed app: last send after the true end p50/p90 1473/1502 ms (text rule), 1388/1498 ms (yes). A 4 Live call came about 1.06 s after the true end. These are send times, not answer times.

## How it was tested
- Fresh lines, Windows SAPI (one synthetic voice) to wav files. Every 4th item with stress60's steady noise.
- Pauses checked with a level meter: 90 of 90 clips within tolerance. Kinds 1 and 5 are one synthesised sentence with silence cut in at a word boundary (positions checked against the prefix synthesised alone).
- SAPI's own sentence-end rests over 0.45 s were shortened to about 0.36 s; a few long lines were trimmed to fit 35 s.
- Real-time audio, one Live session at a time, new session every 5 items.
- Calibration: arm A on B01 B02 B04 B06 B07 B10 repeated the earlier result (6/6, within 90 ms). The app's voice detector and vadlib gave identical stops on 84 of 84 clips. 5 items hand-checked against raw events matched the scorer; the reviewer checked 13 more.
- Today's app: each clip streamed to Deepgram with the app's connect options (nova-3, keyterms, endpointing 300, Finalize at each voice stop), then replayed through the app's own boundary repair and turn machine bundled from MAIN (default switches).

## Prompt B, the tuning clips, and how close they are to the test
- Tuning clips T1-T6, one per shape: unfinished split (2 s), complete first half then "And", two separate, one breath, long, lead-in. One pass; the wording was not changed afterwards.
- I wrote the test items BEFORE writing prompt B, and the prompt follows their construction:
  - it lists "so that, before, when, and, without" as unfinished words; 5 of 12 kind 1 breaks fall on one of these (the reviewer found listed and unlisted breaks equally well detected);
  - it says a second part "starts with 'and' or points back with it/that/them"; 12 of 12 kind 2 second halves start with "And" and 0 of 12 kind 3 second questions do, and every kind 3 pair changes topic.
- D (written after the review, prompt unchanged) removes that cue, and the result dropped.
- Prompt B is in `prompt-b.mjs`.

## What the app would need
- `status` and `relation` on all three tools, plus the B block in the instruction. The easy-answer behaviour must then be re-tested.
- Hold an `unfinished` call; a time limit that runs only while there is silence.
- After a shown answer, add a `continues` answer below it rather than replace it.
- Build the combined question from the app's own transcripts, not from 4 Live's `question` field (it dropped the first part on C01 C04 C08 C10 V04 V07).
- Pairing 4 Live's marks with Deepgram's words and the turn machine; not designed or tested.

## Limits
- One synthetic voice; no real speaker, overlap or two interviewers.
- No answer was graded; "right" counts answers and text coverage only.
- App replay: the detector is a stand-in (the everyday one is a Groq model), so the truth is probably between the two app columns. The chip dedup, small-talk guard and answer queue were not run. Fresh turn machine per item. `.env` overrides of the turn switches are unknown (not read).
- With the text rule, long requests that Deepgram ends with "." were never sent (L01 L03 L06 L09, U05 U12); with "yes" they are.
- Live sessions lasted 5 items; no tool replies were sent (as in the earlier lab runs); audio went up to 100 ms ahead of real time to 4 Live.
- One sitting of each; no repeat, so item-to-item noise is unmeasured.

## Disclosures
- Deepgram is paid per use. It was used on the coordinator's instruction, against the original "no paid services" rule: 84 clips, about 30 minutes of socket time.
- One item (W02) returned 4 Live speech audio; it was discarded, nothing played.
- No quota refusal, no dropped session, no app start, no sound, no GPU. Keys loaded in-process only; no key found in 331 saved files.
- `raw/`, `e/dg-*.json` and `clips/parts/` contain question text and transcripts.

## Files
`items.mjs`, `make.mjs`, `run.mjs`, `score.mjs` (call level), `score2.mjs` (main table), `e/dg.mjs`, `e/replay.mjs`, `raw/`, `REVIEW.md`.
