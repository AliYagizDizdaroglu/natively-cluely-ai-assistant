# IMPL-B: item 2 (degraded detector) + B2 + item 6 pinning tests

Worktree `.claude/wt-n5`, branch `night/n5-1216`, from 0fd12ad3. Status: DONE_WITH_CONCERNS (concerns at the end).

## Commits
- 8ef0ee0d item 2: the degraded detector admits short questions, follow-ups and coding openers (QuestionDetector.ts, questionShape.ts + tests)
- 686cead5 B2 (LLMHelper.ts: a cut leg counts at the mark only if cut at QWEN_START_MS or later) + the item 6 pinning tests (qwenFallback.hedge.test.ts)

## Calibration (before the build): `calib/GROQDOWN-CALIB.md`, script `calib/groqdown-calib.cjs`
- 83 logs, 75 with Deepgram finals: 7107 finals, 700 of 1-3 words. Old rule: admits 0 of 700 (script known answer OK).
- New rule: RE11 44/44, RH02 47/47, EF06 44/44 occurrences admitted. 335 of 700 short finals admitted (238 short, 97 follow-up): 135 roster, 200 non-roster (about 2.7 per run), mostly STT tails ending in "?" plus "and why" follow-ups; 16 absorbed by containment. Accepted as a known false-positive class, no entry fits.
- Tag list matched 0 finals: the scripted roster has no tag questions, so the list rests on pinned known answers ("Makes sense?", "Any questions?", "Sound good?", "Okay, makes sense?", "So, ready?" all denied) and hand seeding.
- Coding opener: 115 finals, all newly admitted (old rule dropped all), 0 of them 2-3 words; 19 match a roster prefix, 96 not identifiable without reading text.
- Prototype rule in the script was written before the TS and mirrors it; the shipped TS was not re-bundled into the script.

## Tests
- questionShape.test.ts +4: `looksLikeCodingRequest` (true and false tables), `isDegradedTagQuestion` (true with filler, false for real short questions).
- QuestionDetector.test.ts +11 (describe `n5-1216 item 2`): short question chipped verbal; follow-up within/at/past FOLLOWUP_CAP_MS and none without a chip; no parent prefix; no "?" dropped; back-channels and tag questions dropped incl. after filler; coding opener routed coding; long non-coding stays verbal; update path keeps intent; log line `rule=… intent=…`; detectNow admits/denies; clear() forgets the last chip.
- qwenFallback.hedge.test.ts +8 (describe `start at the trigger`): Qwen beside the back and wins; 3.1 token first, Qwen aborted lost; front token in the trigger tick keeps Qwen out; front 503 at 1000 ms gives Qwen at 2500 (Q4); B2 early win (3801 ms) no count; B2 win cut at 6000 counts once at 10 s; 5999 does not; three early wins keep the breaker CLOSED (count 0) and a fourth entry still races the real back. "Unset keeps 6000" is the existing `start 6 s, mark 10 s` describe, re-run, not duplicated.
- Production change for item 6: none. B2 is LLMHelper.ts, +5 lines (`cutAt`, the condition, an import).

## Deliberate breaks (every new deciding test caught; source restored after each)
Item 2 (8 breaks, scripts `calib/breaks-item2.cjs`): no tag deny -> 2 fail; cap ignored -> 1; intent always verbal -> 3; clear keeps lastChipAt -> 1; no filler strip -> 3; no 2-3 word coding -> 2; no content-word test -> 4; lastChipAt not set on a new chip -> 3.
B2/item 6: cut always counts -> 3 fail (early win, 5999, three-in-a-row); threshold 6001 -> 2; threshold 5999 -> 1; cutAt never set -> 3; start timer ignores the env -> 14; start timer not cleared -> 1 (T3).
Not caught: removing only stallFire's fire-time re-check leaves the "front token in the trigger tick" test green, because the timer is also cleared when a leg wins (each guard masks the other). The test pins the outcome; neither guard alone is pinned by it.
Before B2, the red run showed the bug live: a Qwen win at 2501 ms logged `qwen breaker: 3.1-lite failure 1/3 (stall)`, and three wins reached count 3.

## Suite and tsc
- Full suite once at the end: 2950 passed, 81 skipped; 1 failed file = `interview60.prompts.test.ts` (dist-electron, the known one). Baseline 2927, so +23 (4 + 11 + 8).
- `npx tsc --noEmit`: 0 errors. `npx tsc --noEmit -p electron/tsconfig.json`: 6 (the known ones).

## Deviations, with reasons
1. Deny list applied to the <4-word branch only; the dead entry "does that make sense" was removed (A1/S4 allows either). "is that clear" and "you with me" stay: 3 words, reachable. Seeded extras: agreed, correct, fair, understood, done, finished, thoughts, still there.
2. Filler is stripped by a local regex (the router's LEADING_FILLER is private), widened with now/next/great/cool/good/got it/i see; it also feeds the coding opener match.
3. The follow-up gate strips closing quotes and full-width "？" before `isFollowUpQuestion` (N5). `hasQuestionSubstance`, `isFollowUpQuestion` and `FOLLOWUP_CAP_MS` are imported from `../audio/GeminiLiveRouter` (N1: that is its path, not `electron/services`).
4. `lastChipAt` is set on the normal path too (detectedAt of every new or updated chip).
5. Test timing: Qwen's "start at 2500" appears as 2501 ms on the fake clock (a 0 ms timer); tests say so.
6. B2 uses the constant QWEN_START_MS (6000), not the env value, as A1 ruled, so the flag-off behaviour is unchanged.
7. The log line is `degraded: rule=… intent=…[ sinceChip=…ms]` as specced; the old chip line is unchanged.

## Parked / concerns
- S5 (debounce-path join re-creating the parent prefix, "What is overfitting Example?") not built or tested; it is a residual (4+ words, goes through the shape rule and likely becomes an update of the parent chip).
- Not exercised against a real Groq outage or the real app: the follow-up gate, tag list and coding routing are unit-level plus replayed STT finals. Main's ChipDeduper may still drop a degraded "Why?" as stale-mark (R2-3): drill check.
- About 2.7 non-roster short admissions per hour while Groq is down (tails of questions), plus coding-opener admissions of unknown text (96 of 115 unidentified); both need the flight to judge.
- Item 6 risks R6-1/R6-2 (GPU abort load, more Qwen wins) are flight-only.
