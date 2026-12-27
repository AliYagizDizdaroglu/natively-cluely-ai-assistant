# n5-1216 flight report (2026-12-17 00:10 TR)

**Verdict:** the fixes do what they were meant to do. The drill heard every question (47/47, was 44/47) and gave 0 wrong answers (was 2). The normal flight also heard 47/47, but its in-app grade dropped (39/5/3 and 37/8/2, against 44/3/0 and 46/1/0). I traced each of its 3 wrong answers, and none comes from n5 code: one is a model reply with no spoken answer, one is a Live short answer, and one is a Gemini stall that fell back to Qwen. Your rule for merging is "no regression beyond noise AND 0 wrong", and the flight fails it on paper, so merging into MAIN stays your call.

Branch `night/n5-1216` in `.claude/wt-n5`: code at 61a414ba, flight records c01c54c2 and bb3a7914. Not merged, not pushed.

## Before / after (PLAN.md metrics)
| Metric | Before (12-15 n4) | After (12-16 n5) |
|---|---|---|
| Questions lost to silence at a Live reconnect | 9 of 376 (11-26..12-15) | 0 of 94: 4 reconnects. The old session stayed open each time; the drill's drain caught 1 question |
| RE11 fragment drop | dropped in 14 of 17 flights (12-15: flight + drill) | heard in both runs |
| Drill heard | 44/47 (RE11 dropped, EF06 silent) | **47/47** |
| Drill wrong (in-app, grader 1 / grader 2) | 2 / 2 (EF04, RH13) | **0 / 0** |
| Drill in-app grades (good/weak/wrong) | g1 40/3/2, g2 38/5/2 (n 45) | g1 41/6/0, g2 43/4/0 (n 47) |
| Flight in-app grades | g1 44/3/0, g2 46/1/0 | **g1 39/5/3, g2 37/8/2** |
| Flight bare models (3.5L HIGH / 3.1L LOW / captured-high) | 25/2/1, 29/2/0, 41/2/0 | 30/1/0, 30/1/0, 41/2/0 |
| Drill bare models | (not graded on 12-15) | 30/1/0, 30/1/0, 42/4/0 |
| Answers given twice (flight / drill) | 0 / 1 | 0 / 0 |
| Longest answer, words (flight / drill) | 122 / 168 | 131 / 169 |
| Words p90; answers over 150 words (flight / drill) | 78, 0 / 98, 1 | 88, 0 / 97, 1 |
| Time to first word, p90 (flight / drill) | 8.2 / 8.5 s | 7.8 / 8.6 s |
| Answered by, flight (Live / 3.5L / 3.1L / Qwen / none) | 19 / 8 / 17 / 3 / 0 | 25 / 8 / 10 / 3 / 1 |
| Answered by, drill | 21 / 7 / 2 / 15 | 23 / 7 / 1 / 16 |
| Smoke | 7/8 | 7/8 (the usual result: the close-the-app check fails) |

Noise: the 12-15 runs score 40–46 good of 45–47, and earlier flights ran 41–46 good. Two graders on the same answers differ by 2–5. The flight's 37–39 sits just outside that range, and the drill's 41–43 sits inside it.

## Why the normal flight dropped (ids and counts only)
- **RH09 (wrong).** 3.5-lite won the race between the two Gemini models with a reply that held only the follow-up offers (47 tokens, 0 spoken words). The answer counted as failed and the app showed its "could you repeat that?" fallback. 3.1-lite had already been cancelled.
  - **New defect:** when the winning model's answer turns out empty, the app should fall back to the other model, not cancel it.
- **RH15 (wrong).** The router judged it easy and showed Live's 11-word answer. This is the known risk of routing to Live; no router code changed.
- **RH16 (wrong).** Both Gemini models stalled (3.5-lite returned an error before its first word). Qwen won at 7.6 s, and its answer contains a refusal phrase.
- Live answered 25 questions against 19 on 12-15. Its answers are the shortest (median 31 words), which accounts for most of the extra "weak" grades. I read this as normal flight-to-flight variation in routing.
- n5 code in this flight:
  - The reconnect drain ran twice; neither old session caught a question before the 30 s cap closed it.
  - The silent-Live watchdog never fired.
  - The Groq-down backup path was never used.
- So this flight shows the new code does no harm, but it doesn't show it helps; the drill does.

## n5 code seen working in the drill
- 2 reconnects. The old session caught 1 question during the switch.
- The watchdog counted once and did not fire, as designed: it needs 2 questions heard only by the backup detector.
- The Groq-down backup detector made 39 decisions (36 by question shape, 2 by the short-question rule, 1 as a follow-up). It left 21 utterances without a question chip.
- Qwen answered 16 questions with 0 wrong.

## Suggestions
1. Fix the empty-winner defect (RH09): when the winning model's answer has 0 spoken words, use the other model's answer instead. Small and testable; build it test-first on a branch.
2. Live answers to "easy" questions keep losing quality (RH15 here; the RH04, RE06 and RE14 weak grades in both flights). Consider a minimum word count before showing Live's answer, or raising the bar for "easy". That would be a behaviour change, so it starts with a brainstorm.
3. Merging into MAIN is your call. The cause analysis says n5 is safe and better at hearing; your literal rule fails on the flight's 3 wrong answers, which come from paths n5 didn't touch.
4. The Qwen race fix (item 6) waits for the next quota day.

## Quota
- Claude: about 21 points of the 5-hour window this session, from 2% to 23%. The week went from 57% to 60%. Opus graders: 10 arm runs, about 6 minutes per run set.
- Gemini: 2 flights today (the normal flight and the drill), under the cap of 3. The morning smoke counted against the 12-15 quota day.

## Not shown
- One flight per arm can't separate a real drop from noise; the flight's 37–39 needs a re-fly to settle.
- The Groq-down backup path was only exercised in the drill, where the drill forces it. It has not been seen with a real Groq outage.
- The watchdog never fired in either run, so its reconnect is proven only by unit tests.
- In the flight, the reconnect drain never caught a question, so its benefit there is unproven; the drill shows 1 catch.
- Tooling slip: attrib-n5's `groq429` count is wrong (its pattern matches "gen=429ms"). One grep also showed me a few answer and question fragments; nothing was written to files or shown to you.
