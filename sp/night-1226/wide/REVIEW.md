# Review: wide Version 2 (935d965b) + early lookup (730f0a20, 4c0b0e30)

**Verdict: FIX FIRST** (one small guard, wide sessions only). Early lookup commits: MERGE OK.

## Fix first
Both states were reproduced with the real RouterArbiter in a throwaway probe. Neither was seen in the lab runs. The arbiter code is older than this change, and the old instruction could hit it too; the wide rule makes it likelier, because 4 Live now answers "how / why / when" questions.

1. **Two questions in one turn: the first half is lost.** routerArbiter.ts:254-265 (tryDecide), with early() at :215.
   - Google ends a turn after 0.8 s of silence, our gate after 1.2 s. With a pause in between, 4 Live makes two calls in one turn.
   - The first call is "early" and is dropped. The second is shown as the whole answer, and the main model's full answer is hidden.
   - Probe: 11-word two-part question, screen = second half only, main answer not shown.
   - Same result if 4 Live speaks on the first half and the replacement session hears only the second.
   - The lab could not show this: mkJ.mjs joins all show_answer texts before grading, while the app shows one. wide3 was not run on the two-part stress60 items.
2. **Screen questions: the screenshot answer can be hidden.** main.ts:2713 still takes the screenshot, but the arbiter does not know about it.
   - Probe: a 13-word "problem on screen" question, 4 Live's blind answer shown, screenshot answer hidden.
   - Lab wide3: 3 screen items, 2 handed off, 1 called "not a question"; 0 answered. Only the prompt protects this.

**Smallest fix:** in tryDecide, beside the 20-word rule (:257), decide 'pipeline' when wide Version 2 is on and either (a) the turn has another router turn that early() rejects, or (b) mentionsScreen(t.question). Gate it with a new dep from main.ts:3173, `() => this.spotter !== null && process.env.NATIVELY_LIVE4_WIDE !== '0'`, so Version 1 and switch-off stay unchanged. Cost: those turns get the slower main answer. Tests: both probe cases, plus the same cases with the gate off.

## Checked, no change needed
- **Type:** show_answer has none, so main.ts:1198 uses 'verbal'. Coding: no effect on the answer, IntelligenceEngine.ts:468 already turns a spoken 'coding' into 'general', and screenshots go by mentionsScreen, not type. Behavioural: the main answer behind 4 Live's uses the technical path instead of the behavioural one; a follower inherits it.
- **question, status, relation:** no code reads them; the advice log shows "-".
- **Coding / personal wording (rough word search):** in set J wide3 answered 1 item with coding words (the old instruction answered the same one) and 2 with personal words.
- **Limits:** 80 words pass whole, 81 is cut and the main answer appended (probe). < > [ ] in an answer also appends. Set J: 39 answered, 6 blocked by the 20-word rule, 1 at 2041 ms (just over 2 s), so about 32 of 126 would show. The 10 s cap cannot matter: a tool call arrives whole.
- **Shown vs hidden:** history and the export get the text that was shown; the main answer is only logged. For 4 Live answers the history question is usually the last final only (routerArbiter.ts:310 passes pQuestion, normally still empty). Old behaviour, now more frequent; `?? t.question` would fix it.
- **Spoken aloud:** 12 of 126 against 3 of 99 on the old instruction (set J; the base run was still going, so not the same items). Each opens one new session, setup 0.5-0.84 s. No cap per hour, but only one opens at a time, failures back off 5-60 s, and quota closes were 0 in all runs. Connections: 29 for 126 items. The spoken question goes to the main model. The old session is kept until the new one is ready, but words said while it speaks may go unheard by 4 Live; the text rule and Groq remain.
- **Silent:** 4 of 126; the text rule must catch these.
- **sha:** wide text equals variants.mjs output; bf1a4e4cd435 / 053cf6a6ba6c / 65ae7915e70b recomputed and match. A changed text refuses the session.
- **Standby, rotation, reconnect:** all use openSession and the value read at start(). Archive switch list has the name.
- **Early lookup:** runs for every kept final in both versions. A joined follower sends the leader's text too, so its early lookup misses: one wasted call, no loss.

## Tests (one worker)
- Targeted: 595 passed, 14 skipped. electron tsc: 6 errors, the known count.
- Broken on purpose, all caught, all restored: off switch keeps the lean tools (1 fails); Version 1 gets the wide text (5 fail); lookup skipped in Version 2 (1 fails, a source-text test).
- Worktree clean at 935d965b.

## Not covered
No live session, app run or full suite. wide3 has not been run on the stress60 small talk or two-part items: run those before or in the flight.
