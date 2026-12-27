# Item 2 calibration: degraded-detector admit rule (n5-1216), 2026-12-16

Script: `groqdown-calib.cjs` (throwaway; counts, run ids and roster ids only, no question or answer text).
Per-run table: `groqdown-new.out.txt` (new rule) and `groqdown-old.out.txt` (old rule).
Inputs: 83 logs (every `interview60.runs/*/natively_debug.log` + n4-1215 drill/flight/smoke logs); 75 contain Deepgram interviewer finals:
7107 finals, 700 of them 1-3 words. Roster texts come from the golden answers JSON (in-process, never printed).
Each final is replayed on its own (the turn/`detectNow` path, which has no prev join). `lastChip` = the last `chip emitted` line or the last
admission by the rule, so the follow-up gate (180 s cap) is exercised on real timing.

## Known-answer checks of the script
- OLD rule (`isFragment || !looksLikeQuestion`): admits 0 of 700 short finals, 0 coding-opener finals. As required.
- NEW rule, hard-coded: "Makes sense?", "Any questions?", "Sound good?", "Okay, makes sense?", "So, ready?" DENIED; "Okay?", "Right?", "Hmm?" DENIED;
  "Write a function that ...", "Implement quicksort." admitted as coding; "Can you implement an LRU cache?" admitted (rule shape, coding intent);
  "What is overfitting?" admitted (short). "Why?" admitted at 1 s after a chip, denied with no chip and at cap+1 ms. 12 of 12 plus the follow-up triple OK.

## Pass bar 1: the drill's short questions
RE11 (44 occurrences across runs), RH02 (47), EF06 (44): every occurrence ADMITTED under the new rule (135 of 135). Old rule: 0 of 135.
(R05 is the only other 3-word roster id; it never occurs as a final in these logs.)

## Admissions and denials, all 75 runs
| | old rule | new rule |
|---|---|---|
| short (1-3 word) finals admitted | 0 of 700 | 335 of 700 (238 `short`, 97 `follow-up`) |
| short finals denied by the tag list | n/a | 0 (the scripted roster has no tag questions) |
| coding-opener finals (2+ words) | 0 admitted | 115 admitted, all newly (old rule dropped all 115) |
| 4+ word finals admitted by shape | 3599 | 3599 (unchanged) |

## Pass bar 2: admitted short finals that are not roster questions
- 335 admitted: 135 roster (RE11, RH02, EF06), 200 non-roster, about 2.7 per run (per hour).
- Non-roster composition (first-word / length buckets, no text): 47 are "and why"-shaped follow-ups, the rest are mostly STT tails of longer questions that end in "?"
  (one to three words, one of them very frequent). 16 of the 200 are contained in a final from the previous 20 s, which ChipDeduper containment (R2-3) absorbs.
- Decision: no new deny entry. None of the 200 is a back-channel or a tag question (the tag list matched 0 and `hasQuestionSubstance` removes the 0-content-word ones).
  They are accepted as a KNOWN FALSE-POSITIVE CLASS: a short STT tail of a question whose parent was a different chip. On the debounce path a tail within 6 s of its
  parent is joined to it first (4+ words, same as today), so the exposure is mostly the `detectNow` path and tails more than 6 s after the parent. About 2.7 per hour
  while Groq is down; every one needs flight confirmation (spec R2-1).

## Coding opener (S4)
- 115 finals of 2+ words open with write / implement / code up (optionally after can you / please / let's / filler). All 115 are statements of 4+ words with no "?",
  so the old rule dropped every one of them (0 of 115 reach a chip today when Groq is down). Per run: about 1.5.
- 19 of the 115 start with the same four words as a roster question (long prompts are split over several finals, so prefix matching undercounts).
  The remaining 96 cannot be identified without reading text, which this record does not do. They are admitted with intent `coding`; the cost of a wrong one is a
  coding-path answer to a non-coding "write/implement" sentence (e.g. "Let's write some tests later"), not a silent loss.
- 0 of the 115 are 2-3 words, so the 2-3 word coding branch (rule 3, "Implement quicksort.") is covered by unit tests only.

## Tag-question deny list: what this calibration could not show (S4)
The roster is scripted TTS and has no tag questions, so the list was NOT stress-tested by data. It stands on the pinned known answers above.
Seeded beyond the spec's list with the obvious cases a roster cannot show: agreed, correct, fair, understood, done, finished, thoughts, still there.
The dead entries (4-word "does that make sense"; "is that clear" and "you with me" only matter at 3 words, which they do) are handled as: the list applies to the
<4-word branch only, and "does that make sense" is removed (it would never be reached).
Leading filler (okay, so, right, well, yeah, sure, now, great, cool, good, got it, i see) is stripped before the match.

## Not shown
- Old logs predate a real Groq outage except the 12-15 drill (65 x 429), so "what would have fired" is simulated on STT finals, not on a live outage.
- Finals only from Deepgram lines; runs on other STT providers contribute nothing.
