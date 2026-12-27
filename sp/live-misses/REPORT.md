# Live ear misses across recent hands-free flights

## Verdict

- Live (primary ear) failed to report a roster question 15 of 376 times in the last 8 normal flights (4.0%); 27 of 799 across all 17 normal flights since 2026-11-02 (3.4%).
- The Groq/Deepgram detector caught 15 of those 15 in the last 8 (27 of 27 overall): no question was lost by both ears in any normal flight.
- Two repeat offenders, plus one outage: RE11 (filtered as a fragment, 3 words, 1 content word) and EF06 (silent). The rest is one 7-question silent tail in the 2026-11-30 flight (Live went quiet after a goAway reconnect) and one RH09 silent (2026-11-19).
- A 1-content-word rule would turn 6 of 15 last-8 misses (14 of 27 overall) into reports (all RE11, the filtered ones); the other 9 (13 overall) are truly silent and need another fix.

## Method

Harness: attrib.mjs in this folder (read-only). Per flight it reads the run folder's interview60.timeline.json (47 items, playedAt per clip) and natively_debug.log, and attributes each log event to the item whose play window [playedAt_i, playedAt_i+1) contains it (last item: +30 s). Live reported = a "[Main] Live question" (or "[LiveRouter] kept follow-up") line in the window; filtered = "[LiveRouter] ignored fragment" and no report; silent = no Live event; Groq = "[QuestionDetector] chip emitted" in the window. Run folders: MAIN interview60.runs, and the .claude/wt-guard, wt-llama, wt-integrate worktrees.
Calibration on a known case (2026-12-15 normal flight, n4-flight): the script gives RE11 filtered + Groq caught and nothing else missed, matching the known result. Second check: RE11 reported in 3 flights (11-21, 12-04, 12-13 16:56) turned out to be Live emitting a 4-word, 2-content-word variant of the same question, which passes the filter; in the filtered flights the fragment is always 3 words, 1 content word.
Excluded: 4 drill flights (Gemini made to fail), tallied separately below. Flights 2026-12-13 q4-1210 / f2-guard are normal flights run from the Qwen branches.

## Last 8 normal flights

| flight | reported | filtered | silent | total | Groq-only saves | Groq chips | missed ids |
|---|---|---|---|---|---|---|---|
| 2026-11-26T22-07-53-b1-final | 46 | 1 | 0 | 47 | 1 of 1 | 43 | RE11(f) |
| 2026-11-30T04-07-48-b1-final | 39 | 1 | 7 | 47 | 8 of 8 | 46 | RE11(f) RE17(s) EF07(s) RH18(s) RE18(s) RH20(s) RE19(s) RE20(s) |
| 2026-12-02T04-12-24-b1-final | 46 | 1 | 0 | 47 | 1 of 1 | 45 | RE11(f) |
| 2026-12-04T03-22-53-b1-final | 47 | 0 | 0 | 47 | 0 of 0 | 45 | - |
| 2026-12-13T09-54-50-q4-1210 | 45 | 1 | 1 | 47 | 2 of 2 | 43 | RE11(f) EF06(s) |
| 2026-12-13T11-54-23-f2-guard | 45 | 1 | 1 | 47 | 2 of 2 | 45 | RE11(f) EF06(s) |
| 2026-12-13T16-56-38-f2-guard | 47 | 0 | 0 | 47 | 0 of 0 | 44 | - |
| 2026-12-15T09-57-30-n4-flight | 46 | 1 | 0 | 47 | 1 of 1 | 44 | RE11(f) |

Totals: reported 361, filtered 6, silent 9, of 376; Groq-only saves 15.

## All 17 normal flights since 2026-11-02

| flight | reported | filtered | silent | total | Groq-only saves | Groq chips | missed ids |
|---|---|---|---|---|---|---|---|
| 2026-11-02T17-46-22-b1-final | 46 | 1 | 0 | 47 | 1 of 1 | 45 | RE11(f) |
| 2026-11-04T12-59-46-b1-final | 46 | 1 | 0 | 47 | 1 of 1 | 45 | RE11(f) |
| 2026-11-17T05-22-59-b1-final | 45 | 1 | 1 | 47 | 2 of 2 | 44 | RE11(f) EF06(s) |
| 2026-11-19T13-08-08-b1-final | 45 | 1 | 1 | 47 | 2 of 2 | 45 | RH09(s) RE11(f) |
| 2026-11-21T17-53-53-b1-final | 47 | 0 | 0 | 47 | 0 of 0 | 45 | - |
| 2026-11-22T07-52-57-b1-final | 45 | 1 | 1 | 47 | 2 of 2 | 42 | RE11(f) EF06(s) |
| 2026-11-23T12-08-13-b1-final | 46 | 1 | 0 | 47 | 1 of 1 | 46 | RE11(f) |
| 2026-11-25T03-37-44-b1-final | 45 | 1 | 1 | 47 | 2 of 2 | 44 | RE11(f) EF06(s) |
| 2026-11-25T09-24-10-b1-final | 46 | 1 | 0 | 47 | 1 of 1 | 41 | RE11(f) |
| 2026-11-26T22-07-53-b1-final | 46 | 1 | 0 | 47 | 1 of 1 | 43 | RE11(f) |
| 2026-11-30T04-07-48-b1-final | 39 | 1 | 7 | 47 | 8 of 8 | 46 | RE11(f) RE17(s) EF07(s) RH18(s) RE18(s) RH20(s) RE19(s) RE20(s) |
| 2026-12-02T04-12-24-b1-final | 46 | 1 | 0 | 47 | 1 of 1 | 45 | RE11(f) |
| 2026-12-04T03-22-53-b1-final | 47 | 0 | 0 | 47 | 0 of 0 | 45 | - |
| 2026-12-13T09-54-50-q4-1210 | 45 | 1 | 1 | 47 | 2 of 2 | 43 | RE11(f) EF06(s) |
| 2026-12-13T11-54-23-f2-guard | 45 | 1 | 1 | 47 | 2 of 2 | 45 | RE11(f) EF06(s) |
| 2026-12-13T16-56-38-f2-guard | 47 | 0 | 0 | 47 | 0 of 0 | 44 | - |
| 2026-12-15T09-57-30-n4-flight | 46 | 1 | 0 | 47 | 1 of 1 | 44 | RE11(f) |

Totals: reported 772, filtered 14, silent 13, of 799; Groq-only saves 27.

## Ids Live missed (all normal flights)

| id | class | words | content words | filtered | silent | Groq caught | flights |
|---|---|---|---|---|---|---|---|
| RE11 | RE easy | 3 | 1 | 14 | 0 | 14 | 14 of 17 |
| EF06 | EF follow-up | 3 | 2 | 0 | 5 | 5 | 5 of 17 |
| RH09 | RH hard | 77 | 40 | 0 | 1 | 1 | 1 of 17 |
| RE17 | RE easy | 10 | 5 | 0 | 1 | 1 | 1 of 17 |
| EF07 | EF follow-up | 10 | 3 | 0 | 1 | 1 | 1 of 17 |
| RH18 | RH hard | 12 | 6 | 0 | 1 | 1 | 1 of 17 |
| RE18 | RE easy | 9 | 4 | 0 | 1 | 1 | 1 of 17 |
| RH20 | RH hard | 14 | 4 | 0 | 1 | 1 | 1 of 17 |
| RE19 | RE easy | 11 | 4 | 0 | 1 | 1 | 1 of 17 |
| RE20 | RE easy | 11 | 4 | 0 | 1 | 1 | 1 of 17 |

Misses by class (misses / question-slots): RE easy 18/340; RH hard 3/340; EF follow-up 6/119.
Misses by question length in words (misses / slots): 1-5: 19/119; 6-10: 3/340; 11-15: 4/204; 16+: 1/136.
Same-set view, last 8 only:

| id | class | words | content words | filtered | silent | Groq caught | flights |
|---|---|---|---|---|---|---|---|
| RE11 | RE easy | 3 | 1 | 6 | 0 | 6 | 6 of 8 |
| EF06 | EF follow-up | 3 | 2 | 0 | 2 | 2 | 2 of 8 |
| RE17 | RE easy | 10 | 5 | 0 | 1 | 1 | 1 of 8 |
| EF07 | EF follow-up | 10 | 3 | 0 | 1 | 1 | 1 of 8 |
| RH18 | RH hard | 12 | 6 | 0 | 1 | 1 | 1 of 8 |
| RE18 | RE easy | 9 | 4 | 0 | 1 | 1 | 1 of 8 |
| RH20 | RH hard | 14 | 4 | 0 | 1 | 1 | 1 of 8 |
| RE19 | RE easy | 11 | 4 | 0 | 1 | 1 | 1 of 8 |
| RE20 | RE easy | 11 | 4 | 0 | 1 | 1 | 1 of 8 |

## Do misses repeat?

Yes, on two ids. RE11 was filtered in 14 of 17 flights (the same 3-word fragment every time; it passes only when Live adds a word). EF06 was silent in 5 of 17. RH09 once (2026-11-19). The 2026-11-30 tail (RE17, EF07, RH18, RE18, RH20, RE19, RE20) is one event: after the goAway reconnect at about 974 s into the run, Live reported nothing for the rest of the roster (RE17 starts at 989 s); Groq caught all 7.

## 1-content-word rule vs truly silent

- Filtered by the fragment rule: 14 (last 8: 6); each logged fragment has exactly 1 content word, so a rule of one content word would pass all 14 (last 8: 6).
- Truly silent (no Live event of any kind): 13 (last 8: 9); the rule changes nothing for these.
- Side effect to check before shipping the rule: it was introduced to stop "What is?"-type junk cards (0 content words); a 1-word rule still blocks 0-word fragments but would let one-topic-word fragments through. Not tested here.

## Drill flights (Gemini answering failed on purpose), for completeness

| flight | reported | filtered | silent | total | Groq-only saves | Groq chips | missed ids |
|---|---|---|---|---|---|---|---|
| 2026-12-13T13-59-30-f3-drill | 46 | 1 | 0 | 47 | 1 of 1 | 45 | RE11(f) |
| 2026-12-14T08-31-46-f3-drill | 46 | 1 | 0 | 47 | 1 of 1 | 44 | RE11(f) |
| 2026-12-14T09-40-22-f3-drill | 46 | 1 | 0 | 47 | 1 of 1 | 44 | RE11(f) |
| 2026-12-15T10-52-25-n4-drill | 45 | 1 | 1 | 47 | 0 of 2 | 40 | RE11(f) EF06(s) |

Totals: reported 183, filtered 4, silent 1, of 188. The 2026-12-15 n4-drill row shows 0 Groq saves for its 2 misses (RE11, EF06 both lost by both ears in that drill).

## Not shown

- Question text is deliberately not printed. Live "reported" means a report arrived in the window, not that it was the right question: up to 8 RH/EF items per flight (typically 1 to 5) have a Live text with under 40% content-word overlap with the scripted question (Live paraphrases follow-ups with added context); misattribution of a late report to the wrong window was not separately ruled out beyond that.
- Groq "caught" means a chip fired in the window, not that the chip text was correct.
- Reports that arrive after Groq already dispatched (dispatch: drop source=live reason=stale-mark) still count as Live reported; Live-first versus Groq-first latency is not measured here.
- 2026-11-02 and 2026-11-04 folders only exist for earlier builds; the filter code and Live prompt changed over this period, so flights are not one population.
- Duplicate-suppressed Live reports (isDuplicate) are silent in the log and so counted as silent.
- The 2026-11-30 cause (reconnect, then silence) is inferred from the log order, not proven.
