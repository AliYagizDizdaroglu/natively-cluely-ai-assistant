# Task 3: `markSpotted` in the turn machine
Read COMMON.md, INTERFACES.md ("Turn machine"), design section 1 (Mark, Groq's way in). **You own** `electron/services/interviewerTurn.ts` and a new `interviewerTurn.spotted.test.ts`. Small task: one method, no change to any existing one.

**Behaviour** of `markSpotted(turnId, at)`
- No open turn, another id, or a turn that is about to close (`candidateAt` set, or `notAQuestion`) = `gone`.
- A dispatched turn, pending words or not = `dispatched`. It never reopens, supersedes or re-marks.
- Already detected = `already`; `detectedAt` stays as it is (it drives the 8 s fail-safe, :469).
- Else: clear `declined`, set `detected` and `detectedAt = at`, return `marked`.
- It opens no turn, never compares words, never calls `reopenIfStale`, adds no live text.
- A parked turn whose window has run out but was not yet closed by a tick: call it `gone` when `tick(at)` would close it (:670-676), so the answer does not depend on timer order.

**Tests, each seen failing** (drive the real machine with `tick`, revive + seal + rescue on, as main.ts:1034)
1. Marked before the text rule's verdict: no `classify` comes, dispatch at the normal gate.
2. Marked after "no": the parked turn dispatches at the next tick, text = its finals.
3. The "no" was asked for before the mark and arrives after it: the turn stays marked (:559-563).
4. A 3-word question; and one whose only long word is one word, after "no": marked and dispatched. (Show in the same test that a plain `detected('whisper', ...)` with that text steps aside: that is why this method exists, :590-611.)
5. Turn opened by voice, no words yet: marked; dispatches when the final comes; with no final it closes `nothing-heard` as today.
6. Voice came back after the mark: no dispatch while speaking; the grown text goes out once.
7. The turn grew after "no" (final rejoined, :515): marked, whole text goes out.
8. Answered and still open; sealed; replaced by a newer turn; closed: `dispatched` or `gone`, and `snapshot()`, `nextTimerAt()` and the following ticks are the same as without the call.
9. Marked twice: one dispatch.
10. Stored stale positive (:226) plus a mark: one dispatch.

**Traps**
- `lastDeclined` (:292) is another road back for closed turns (`rescue`, `rescueLive`). Leave it: a closed turn is `gone`.
- With revive off a "no" closes the turn at once. Version 2 refuses to run that way (T2), so test only that the call then returns `gone`.
- Tests and helpers that build a fake `InterviewerTurn` may need the new method for tsc: they use `Pick`, so they should not. If one does, report it.

**Run** all `interviewerTurn*.test.ts` and `turnFeed*.test.ts`. **Do not touch** main.ts, the replay reader, any constant.
