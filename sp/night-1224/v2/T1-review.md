# T1 review (first review, Opus): 48dc636c..4f554274

**Verdict: FIX FIRST** (one fix, before the spotter/main wiring). **The lab run may use 4f554274 as it is.**
Method: read by commit; ran in a scratch copy of 4f554274; no API call, no app.

## Must fix (before T6 wiring)
**M1. A `silent` or `version` refresh that fails once is never retried on a session that makes no calls.**
- `rotate()` runs only from `refresh()`, a tool call or a spoken turn (LiveRouterSession.ts: refresh, handleToolMessage). `standbyFailed` and the 20 s give-up only leave `rotateDue` set. A deaf session makes no calls, and `silent` exists for exactly that session.
- Probes: standby connect failed once, network back at once: still 1 connection 5 min later, for `silent` and for `version` (for `version` the next call did open one).
- Also: after "rotate skipped reason=busy" (60 s back-off) a new `refresh()` is dropped without a log line or return value. Probe: no connection opened in the next 5 min; one asked after the back-off opened at once.
- Effect: the spotter believes it reopened and doubles its pause (2, 4, 8 min). Groq covers meanwhile, from a budget of 100 a day. After a version switch the old instruction keeps running until a call.
- Smallest fix: for these two reasons, one timer that calls `rotate()` when the back-off ends (or ~5 s after a failed standby), cleared in `stop()` and `swapTo()`. Tests: fail once then recover with no call; ask inside the back-off; no timer after stop.

## Should know / small
- **S1. The swap can fall between the two halves of a question.** Version 1 needs 2 s of quiet; Version 2 swaps at the first poll (up to 200 ms) after the call. Probe: 5th call = "no" to a lead-in 1.0 s after the stop, swap at 1.1 s. The new session then has not heard the first half. This is the brief's rule, not a coding error. The lab scorer should mark lines whose halves lie on two `gen`s and score them apart as well; `relation` is meaningless there.
- S2. Two calls for one utterance in *separate* messages: the second is lost if a ready standby is waiting. Not seen in e4 arm b (112 calls, smallest gap 2.4 s).
- S3. A `spot` listener that throws stops the rest of the message: the `turn` event (the answer) is not sent (probe). T6 must not let its handler throw, or guard the emit as `logAdvice` is guarded.
- S4. With `spot` given and model 3.8 the router refuses to start at all, even with `enabled()` false. T6 must leave `spot` out on 3.8.
- S5. Two good `show_answer` calls in one message: both spots say `easy: true`, the turn says "hard". `easy` is not proof that an easy answer exists.
- S6. Test gaps, code right: these breaks pass all 117 tests: `noCalls` not cleared at a swap; detector fed only while up; old swap rule on a mixed 1/2 swap; new swap rule while `enabled()` is false.

## Checked and right
| Point | Evidence |
|---|---|
| Version 1 identical | Snapshot passes on 48dc636c's own code and on 4f554274 (both models). Also passes with `spot` present and `enabled()` false, except the added `session` events |
| Instruction | Computed from e4.mjs's own expression: V2 = arm b + one paragraph, equal to DESIGN-v2 section 3. Tools minus `status`/`relation` = arm b's tools |
| Advice | Only `logAdvice` receives it; putting it on the event fails a test |
| Session events | One per up, swap, takeover, close; right `gen`. After a takeover a late call from the dead session is dropped, not duplicated |
| Cancel | "no" gives one `spotVoid`, no answer event; question gives "hard" as today |
| Stop | 0 timers, 0 later events, both sockets closed, with a waiting or an opening standby and an open spoken turn |
| Swap rule | Waits while speaking; 3 s cap; early call (< 0.8 s) does not count |
| Capture stops mid-speech | Skipped after 20 s, standby closed, live session kept |

Tests: 8 files, 218 passed (router session + routerArbiter). Breaks: 12 tried, 8 caught, the 4 survivors are in S6.

## Not checked
- That 4 Live accepts the three tools with the optional notes, and the effect of the notes on its choices (lab try).
- The detector on real capture audio; the full suite; tsc (the shared tree has others' edits).
- main.ts wiring (does not exist yet).
