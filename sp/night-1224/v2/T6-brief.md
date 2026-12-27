# Task 6 (+8): wiring in main.ts, and the `router-mute` drill
Read COMMON.md, INTERFACES.md, design sections 1, 4 and 5 ("The main.ts wiring"). Starts after T1, T2, T3, T4, T7 are committed: read their reports. **You own** `main.ts`, `services/faultDrill.ts`, new `main.v2Wiring.test.ts`, `services/spotter.wiring.test.ts`, `audio/LiveRouterSession.refuse.test.ts`.

**Rule:** main passes events and acts on the answer. No Version 2 decision in main. Every hook is `this.spotter?.…`; `spotter` is null unless Version 2 is chosen **and** `liveMode === 'auto'`.

| Where (48dc636c) | Hook |
|---|---|
| :1074 our detector's change | `voice(u.speaking, u.at)` before `turn.speech` |
| :1369 interim | `words(at)` |
| :1381 final, only `joined` | sync the turn id first (Version 2 only), then `final(id, text, at)`, then today's `turnTick` |
| :1105 verdict | outcome `declined` = `ruleNo`; `revived` = `marked(…, 'rule')` |
| :1118, :1130, :1133 dispatch, supersede | set `joinsTurn` on the input (all three commit paths read that object), then `dispatched` |
| :1144, :2437 `answerDue` | `answered` |
| :1044, :2440, :2936 `answerFailed` | `answerFailed` |
| :1201, :1151 turn identity, close | `turnIs(prev, next, now)` |
| before :2363 (after small talk, duplicate and stale checks) live source | `report31(d.verdict, now)`; `ignore` = return |
| :2374 mark | `marked(id, live ? '3.1' : 'rule', now)` |
| :1210 `resetTurn` | `reset()` |
| :2603 session | option `spot: { enabled, logAdvice }` when the router model is 4 Live, in both versions (else no switch mid-meeting); `spot`, `spotVoid`, `session` events to the spotter |

`onMarked`: sync the turn id; if `turnDetection` is null, set `{ question: '', intent: intent ?? 'verbal', source: 'whisper', verdict: 'match' }` (the dispatch fills in the finals, turnDispatch.ts:15-17); then `turnTick()`. A detection that is already there keeps its type. A detection set this way is a stand-in: a later `match` or `paraphrase` mark (:2373) replaces it, so 4 Live's or Groq's type counts only when it alone marked the turn (`pickTurnDetection` alone would keep the first).

**Switching** (`setPipelineVersion`, `setLiveMode`): apply at once when no turn is open or it is dispatched, else at the next turn-id change. To 2: create the spotter, `setDetectorGroq(false)`, `refresh('version')`. To 1, or mode not auto: `reset()`, null, `setDetectorGroq(true)`, `refresh('version')`. Before a meeting: the spotter must exist before `startRouterSession` (:2247), else the `up` event is lost.
**Without 4 Live for 2 min** in Version 2: status `spotterDown`, one log line, broadcast; cleared at the next `up`.
**Drill `router-mute@<sec>`:** `faultDrill.ts:14, 24`; at :1542 the router session gets `muteChunk` zeros until the next `session` event, so the deaf reopen brings hearing back. Same refusals as today.

**Tests, each seen failing**
- `spotter.wiring.test.ts`: the real turn machine, `ChipDeduper`, `reconcileLiveQuestion`, `QuestionDetector` and spotter in main's order, fake clock and Groq: one-word-topic question found only by Groq, answered once; 4 Live question, then 3.1's report of it: one answer; an unsupported report after a valid "no" passes and is logged `would-ignore`; follow-up on an open answered turn; 1→2→1 with Groq in flight; correction of a joined second question, on screen and queued.
- `main.v2Wiring.test.ts`: each hook of the table exists and is behind the optional object; existing pins untouched.
- `LiveRouterSession.refuse.test.ts` (this is `router-refuse`): real session, fake connect refused for quota: backoff as today, no `up`; the spotter asks Groq at once, `why=not-whole`.
- Router session with `spot` present and `enabled()` false: same setup, `turn` events, logs and swap times as with the option absent (T1's snapshot covers only "absent").
- `faultDrill.test.ts`: parse and refusals.

**Traps**
- A `version` refresh that is skipped (20 s of speech) or fails is retried only at the next call (T1-report): ask again at a turn change while no `swap`, `promoted` or `up` has followed the switch, at most once a minute.
- Actions run inside `turnTick`'s loop (:1085). Never call `turnTick` from `dispatched`, `answered` or `turnIs`.
- `interviewerVad = null` (:1219, 1549, 1669, 1713, 1931) while speaking: the stop never comes. Tell the spotter `voice(false, now)` only if it was told `voice(true)`.
- `startRouterSession` with the 3.8 model must not get `spot`: the session refuses to start.
- `stopRouterSession` (:2616) removes listeners after `stop()`: keep that order, or `closed` is lost.
- `ruleNo` belongs only to outcomes the machine really applied: a late verdict returns nothing (:554-563).
- Small talk and duplicates are dropped *after* the dispatch decision (:2335, :2410): `answered` comes only from `answerDue`.
