# Task 4 (+5): `spotter.ts`, the one module that decides for Version 2
Read COMMON.md, INTERFACES.md, design sections 1, 3 (joined rule) and 4 (log). RULINGS.md last line: Groq gives **100 requests a day**. **You own** the T4 row of INTERFACES.md. Never edit main.ts. T3 is built beside you: in unit tests use a fake `markSpotted`.

**State it keeps itself:** voice starts/stops; per turn: joined finals, first voice, last stop, declined, dispatched at, answered, first marker, Groq state; calls by `gen:id`; which `gen` is live since when. Drop what is older than 60 s (a stop still needed for `joinsTurn` stays).
- *First voice of a turn* = the first voice that was on after the previous turn's dispatch (or its close, if it had none). Not the time the turn opened: a follow-up's voice starts on the old turn.

**Decisions**
1. **Binding:** a call belongs to the latest stop at least 800 ms before it. Then exactly one of: mark, used up (`answered`), kept, not used (`no-stop`). See the design's table for each.
2. **Kept question:** tried again at each `final`, `voice` stop and `turnIs`; by time only. Ends when placed, when a dispatch covers its stop, or after 30 s.
3. **"No":** stored on its utterance; voided by new voice or `spotVoid`. A "question" for the same utterance wins over a "no".
4. **Groq:** conditions of rule 2. Clock 2.0 s after the last stop; while the detector still says "speaking" (noise), 2.0 s after the last words (`words` or `final`), with no `ruleNo` needed, since the machine never asks the rule then. Only turns with a final. **At most one request per turn id, ever**, also if the turn grows. `question` = detected, confidence >= 0.6, 3 words or more (QuestionDetector.ts:324-336). Result null = `none`, never retried. Its "question" marks by turn id even if the turn grew; its "no" counts only for the words it saw.
5. **Rule yes, 4 Live no:** log `disagree`, call `noEasyAnswer(turnId)` once.
6. **Report 3.1:** compute the full condition, log it, return `pass` while `RULE5_ACTIVE` is false. Default when unsure: pass.
7. **Deaf:** 2 turns in a row with 4+ words, a session up, no call by 3 s after the stop: `reopen()`. Pause 2 min, doubled after each reopen without a call; any call resets both.
8. **`joinsTurn`:** gaps between voices from the previous *answered* turn's last stop to this turn's last stop all under 5,000 ms, both stops seen, no other turn with words between. Fixed at the first question for a turn (a correction keeps it).

One timer for everything. Nothing may throw into main: an unknown turn id is a no-op.

**Other files**
- `QuestionDetector.setClient`; `IntelligenceManager.ts:56-60`: Version 1 passes today's client object itself. `askGroqOnce`: a second `GroqDetectionClient` with `timeoutMs: 3000`, input = the text, context = `getFormattedContext(60)` (as detectNow, :289-290). It returns null without a request when detection is muted (`getDetectionEnabled()`).
- `RouterArbiter.noEasyAnswer`: a flag on the turn. In `tryDecide` (:235), after the `routerUpAtQ` check: flag set, no decider = decide the pipeline at once, row 3, reason `spot-no`. It may come before or after the dispatch (the answer queue can delay `turnDispatched`). A turn already decided, or with an easy answer waiting, is unchanged. Unknown turn: no-op.

**Tests, each seen failing** (`spotter.test.ts`, fake clock): one per rule, per row of "The details" and of "Known ways"; the 0.79/0.80 s, 1.99/2.00 s, 4.9/5.1 s and 29.9/30.1 s edges; and:
- call 0.3 s after its own turn's dispatch = used up; the same with a follow-up already spoken = kept
- cut with a ready standby mid-question (`promoted`), and a `swap` mid-question = Groq at once
- one-content-word question only Groq finds; noise with no stop; Groq's answer after the turn was answered, closed, grew
- turn declined, grown, declined again = one request in total; null at once = no second request, and later turns may still ask
- two calls in one message; cancelled "no"
- `reset()` with a timer, a kept call and Groq in flight: nothing happens afterwards
- log lines hold no text (feed a marker word, search the log)
- `routerArbiter.spotNo.test.ts`; client test: Version 1's client is the same object, V1→V2→V1

**Traps**
- Stops are stamped at the last loud frame and arrive about 250 ms later (energyVad.ts:109): always use `at`, never arrival time.
- `onMarked` makes main tick, which calls `dispatched()` back inside your call: finish your own state first.
- The advice never reaches you. Do not add it to any type.
- The detector's own chip path stays alive in Version 2 through the text rule; it reports as `marked(turn, 'rule')`.
- The start-up self-test (IntelligenceManager.ts:91-107) spends one of the 100 requests per launch. Leave it.
