# Task 7: joined display
Read COMMON.md, INTERFACES.md, design section 3 ("Joined display"). **You own** `electron/services/turnFeed.ts`, `src/lib/answerMessages.ts`, `src/components/NativelyInterface.tsx` and their tests. When to join is decided elsewhere (spotter, T4); you carry one number and draw it.

**Build**
1. `turnFeed.ts:111-145`: `CommitDetection.joinsTurn?: number`. Both `live-question` broadcasts in `answerStart` (`fresh` and `inPlace`) carry it **only when it is set**; the key must be absent otherwise.
2. `answerMessages.ts:270-286` `applyLiveQuestion(prev, question, replace, newId, joinsTurn?)`:
   - adding a row: if the **last** message is a finished answer (`role` system, `intent` what_to_answer, not streaming, some text) with `turnId === joinsTurn`, the new row gets `joined: true`. Otherwise today's row, with no extra key.
   - correcting (`replace`): exactly today's code. The row keeps its id, role, microphone prefix and `joined`; `joinsTurn` is not looked at. If no row is found, it is added by the rule above.
3. `NativelyInterface.tsx:865` passes `data.joinsTurn`; `Message` (:58) gets `joined?: true`. In the list (:2650-2734) a user row with `joined` is drawn as a thin divider with the question in small muted text, prefix not shown. Light and dark theme like the neighbours. Text may wrap: never cut it.

**Tests, each seen failing**
- `turnFeed.test.ts`: without the field both payloads deep-equal today's and have no such key; with it, both carry it.
- `answerMessages.test.ts`: joined; previous turn's row is a typed question, a streaming answer, a failed or empty one, another turn's answer: not joined; a finished "(full answer)" of the previous turn: joined; three in a row: each joined to the one before.
- **Correction of the second question, on screen: only the divider's text changes; the first question and answer are the same objects.** The same for a queued second question (it arrives as a normal add).
- Late "(full answer)" of turn 1 after question 2 is on screen: record where it lands today. If it lands under question 2, add the test as a known case and report it; no new code.
- `NativelyInterface.router.test.tsx` style, real handlers: two joined turns show both questions and both answers in order; the second streams, copies and shows its usage alone; without the field the drawing is identical to today (compare the HTML of the same events before your change).

**Traps**
- A correction finds its row by role `user` and the prefix `🎙 ` (:277). Change either and the *first* question is overwritten.
- Row ids are `live-${Date.now()}` (:865): two in one millisecond would share a key. Leave it; use distinct times in tests.
- A finished answer keeps `turnId` only through the tag stored at creation (:107-110, :266): check it on the plain path and on the Live path.
- `Message` in the component and `AnswerMessage` in the lib are two types.
- `data.joinsTurn` compiles only after T2's type commit. If root tsc shows only that error, say so in the report.

**Do not touch:** main.ts, preload, electron.d.ts, answerQueue.ts, scrolling, any other row's look.
