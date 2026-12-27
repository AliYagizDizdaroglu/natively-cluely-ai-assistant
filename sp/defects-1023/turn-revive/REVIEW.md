# Turn revive: review of a162fb17 (fix/turn-revive, 347fcd42..a162fb17)

Reviewer: fresh Opus, read-only. Inputs: R2-RECHECK-2026-10-27.md §2–5, BRIEF.md, REPORT.md, review-package.diff, and the code in
wt-d3. I ran the three turn test files with MAIN's vitest (83/83 pass, RP3 over 9 runs with NATIVELY_RUNS_DIR set to MAIN's runs). I also ran throwaway
probes in the scratchpad: esbuild bundles of the worktree's own modules, with nothing modified. No app, no .env.

## Verdict: APPROVED WITH FIXES

The core is correct and matches r3-min:
- Δ1–Δ4 behave as specified.
- The revive keeps the same open turn id, which is the arbiter constraint.
- With the flag off, the change is inert by construction.

Fix before the first flag-on smoke: one behaviour bug in the step-aside (F1), one spec deviation in the logs (F2), and two test gaps (F3, F4). The
rest are minor.

### Flag off is today's machine (brief check 1): guaranteed
- `declined` is set non-null in one place only, interviewerTurn.ts:320-323, under `revive && verdict === 'not-a-question'`.
- Every new branch is gated on `t.declined`: final :284, reopenIfStale :227-230, the revive/step-aside :325-341, tick :366-372 and nextTimerAt
  :440-445. With the flag off, none of them can run.
- `detected()` returns an outcome only from those branches. main.ts:1045 and :2188 therefore print nothing, and the decisions, timers and log lines are
  unchanged.
- The text argument at main.ts:2187 has no side effects.
- Tests that pin it:
  - all 51 tests in interviewerTurn.test.ts use the default options (off) and pass;
  - RV0 runs `createInterviewerTurn()` and `{revive:false}`;
  - RP1 and RP1b check the flag-off arm. That arm reproduces the recorded loss: close not-a-question, then nothing-heard.
- The startup line `[Main] turn revive: off` is the one intended addition.
- A junk value throws at main.ts:3702, inside the existing refuse-to-start try. That is before `AppState.getInstance()` at :3728, whose field
  initializer at :40 reads the flag again.

### Arbiter and turn ids (brief check 2): constraint met
- **Revive:** keeps `t.id`; it only clears `declined` and sets `detected`. RV1, RV2 and RP1's `turnIds` pin the same id from classify to dispatch.
- **No double dispatch:** a revive needs `declined`, and a declined turn is never dispatched. `dispatched` is then set once (tick :421-423).
- **No dispatch on a closed id:** revive acts only on the open `turn`.
- **The arbiter is told about a silent close:** the step-aside and the reopenIfStale close of a declined turn are both silent. main.ts:2192
  (`syncTurnIdentity`, :1112-1119) then calls `routerWiring.turnIdentity(old, new)`, which runs `arbiter.turnClosed(old)` and `turnOpened(new)`
  (routerWiring.ts:26-31). It also clears `turnDetection` and `turnDedupId`. Only the log line is missing (F2).
- **Expiry:** goes through tick, then main's `close` case (:1084-1090), then `turnIdentity(N, null)`.
- **Meeting end:** `resetTurn` (:1121-1127) resets the machine and closes the arbiter turn. A classify in flight is dropped at :1043.
- **A turn that never closes:** possible only under a stuck VAD. Tick :367 requires `!speaking`, so a declined turn with the voice stuck on has no
  timer. It closes at the next final or positive (reopenIfStale ignores `speaking`) or at reset. Today's undetected turn has the same property, and
  `evict()` (routerArbiter.ts:496-501) does not depend on it.

## Findings

### F1. Important: the step-aside drops the VAD state, so a fresh turn opened mid-speech can dispatch while the interviewer is still talking
- **Where:** interviewerTurn.ts:336-340 (`close(t, at); t = open(at)`).
- **Today:** the turn closes at the verdict. A `speech(true)` arriving after that opens a fresh turn with `speaking=true, vadSeen=true`
  (speech() :259-265). The later positive marks that turn, so it waits for the voice to stop.
- **Flag on:** the same `speech(true)` lands on the parked turn. The step-aside then opens a turn with `speaking=false, vadSeen=false, lastSpeechAt`
  from the claim or −∞. The VAD sends no new transition until the voice stops, so the fresh turn believes it is quiet.
- **Reproduced** (scratchpad probe `vad.cjs`): a statement is declined at 2000. Voice is on from 2500. A non-fitting Live claim arrives at 3400. The
  VAD stays on.

  | arm | snapshot after the positive | first decision |
  |---|---|---|
  | off | `speaking=true` | fail-safe at 11400 |
  | on | `speaking=false` | `dispatch` (Live-only, unfinished hold) at **7100**, mid-question |

  The same applies to a whisper step-aside: its later finals gate on `lastFinalAt` instead of the VAD. This is the C3 shape: a statement, then a new
  question whose ear fires before its finals rejoin. The likely outcome is a premature answer and then a supersede.
- **Fix:** in the step-aside, carry `speaking`, `vadSeen` and `lastSpeechAt` from the parked turn into the fresh one (or at least `speaking`/`vadSeen`
  when `t.speaking`). Re-carry the Live claim's `lastSpeechAt` only when `!vadSeen`. Add an RV test: decline, `speech(true)`, a non-fitting Live
  positive, then `tick` → `hold speaking`.

### F2. Important: the step-aside close prints no `close reason=not-a-question` (spec Δ3 names it). The reopenIfStale close of a declined turn prints nothing either.
- **Where:** interviewerTurn.ts:337 and :227-230. main.ts:2187-2192 logs only `revived`. This is the implementer's concern 3.
- **Effect:** flag on, a st25-style statement logs `turn: declined … turn=N`. Then N disappears with no close line, and N+1's `close
  reason=nothing-heard` follows.
  - Log readers that count not-a-question closes, such as the not-a-question-close analysis, under-count.
  - The first smoke cannot tell "stepped aside" from "still parked".
  - The arbiter itself is fine (see above).
- **Fix:** return `{ outcome: 'stepped-aside', turn }` from `detected()`, and have main print `[Main] turn: close reason=not-a-question` before
  `syncTurnIdentity`. For the stale close, either expose it through the same outcome (and from final/liveClaim), or document that it matches today's
  silent stale close of a dispatched turn.

### F3. Important (test): the 0.5 fit threshold is unpinned. A revive on a loosely related positive would pass every test.
- **Where:** `REVIVE_FIT`, interviewerTurn.ts:72, used at :331. These are the revive tests and the (score, shared) pairs they exercise:

  | test | score | shared words |
  |---|---|---|
  | RV1, RV2, RV9 | 1.0 | ≥ 2 |
  | RV5, RV5b | 0 | 0 |
  | RV8 | 1.0 | 1 |
  | RP1 / RP1b fixtures | ≥ 0.69 | ≥ 2 |
  | RP3 b1 runs | ≥ 0.69 | ≥ 2 |
  | RP3 st25 runs | ≤ 0.17 | ≤ 1 |

  No test has ≥ 2 shared words with a score below 0.5. Setting `REVIVE_FIT = 0` would survive the whole suite, and that threshold is the guard
  against answering a statement on a topical positive. The report's 15 mutations were of the deltas, not the thresholds.
- **Fix:** add these cases:
  - 2 of 6 claim words in the finals → step aside;
  - exactly 0.5 with 2 shared → revive;
  - a long claim that is a superset of the finals (score < 0.5) → step aside. This documents a known miss.

### F4. Important (test): RP3 cannot catch a revive that answers a statement
- **Where:** interviewerTurn.reviveReplay.test.ts:63-65. An item whose dispatches go from 0 to 1 counts as "explained" when it has a revive, and only
  `b > 1 && a <= 1` fails.
- **Measured** (scratchpad probes `fit.cjs`, `marks.cjs`):
  - In the 3 st25 runs, 13 of 31 declines are followed within about 0.6–2.2 s by a positive mark. All scored ≤ 0.17 with ≤ 1 shared word, so all
    stepped aside. That is why revived = 0.
  - No recorded case exists of an ear quoting a declined statement.
- **Fix:** assert that no `ST*` item (roster `id` prefix; a statement) gains a dispatch in the on arm. Print the revived item ids per run.
- **Note:** "identical decisions" is checked on dispatches only, not on closes, which also hides F2.

### F5. Minor: RP3's "no item gains a second answer" is true on the replay but narrow
- **Breadth:** all 11 revives across the 9 runs are the same two roster items, RH19 and RE14:

  | runs | revives per run |
  |---|---|
  | r2, r3, 10-26a, 10-26b, 10-27 | 2 |
  | 10-28 | 1 |

  In 4 of those runs another ear answered the item in both arms, and the flag-on arm answered it once, earlier. That is good evidence for "revive +
  late Live mark ≠ double" on these two shapes only.
- **Replay fidelity:**
  - The off arm reproduces the recorded per-item dispatch counts on 47/47 items in every b1 run. In two st25 runs, 2 items (ST02, ST03) get 1
    dispatch where the run had 0, in both arms; small talk is not modelled.
  - Each run has 0–3 classifies the machine asks for that have no recorded answer. The replay never answers them, so those turns stay open until a
    mark.
  - Many recorded classifies have no paired verdict, up to 17 of 21 in 10-26T17.
  - Recorded not-a-question closes versus replay declines: 13 vs 11 and 11 vs 10 in two st25 runs, so 1–2 declines per run are not exercised.
- **Read:** RP3 supports "no regression on the recorded shapes", not the general claim. The VAD stand-in (concern 2) puts RH19's +3.46 s on the
  spec's own inferred stop, so the 3.7 s budget is not independent evidence. The smoke must measure it.

### F6. Minor: RP2 (br1 S1Q08, the S3 late-echo after a revive) is not built
This is a spec deviation (concern 4). A revived dispatch goes through the normal answer branch (main.ts:2249-2256: `markAnswered`, then the ring), so
S3 applies as it does to any answer. The risk is low, but the deviation should be recorded. A synthetic main-level test is optional: revive, answer,
then a Live echo at +62 s reaches `answeredDuplicate` and is reported as `late-echo`.

### F7. Minor: these states are not tested; on reading, the code handles each correctly
- A second decline after a rejoin and re-classify (sets `declined` again with a new `at`).
- A rejoin, then a "question" verdict, then a dispatch of the grown text. RV4 stops at the classify.
- `reset()` while declined.
- `candidateSpoke` while declined (closes `candidate`).
- A positive that arrives after the expiry but before the timer's tick (reopenIfStale closes silently, then a fresh turn opens: today's path).

### F8. Note: the carried-claim match compares the trimmed live entry with the untrimmed `text`
The match is `t.live[t.live.length-1] === claim` at interviewerTurn.ts:336; `liveClaim` trims the stored entry at :300, while `claim` is the raw
`text`. It is safe today because GeminiLiveRouter.ts:506 trims the question. Compare `claim.trim()` so a future caller cannot lose the carried claim.

### Concern 7 readings
- **(a) "≥ 2 content words" read as ≥ 2 shared words.** This is stricter than "the claim has ≥ 2 content words". What it costs: a 2-word claim with 1
  shared word (score 0.5) steps aside and dies `nothing-heard`, exactly as today. So it is not a regression, only a revive forgone. It is safe, and
  consistent with keeping statements unanswered. The user may want to confirm it against "lean loose".
- **(b) A non-fitting Live claim is carried into the fresh turn.** This is required, not a liberty. Today the close happens before `liveClaim`, so the
  claim opens a Live-only turn. Carrying it reproduces that; dropping it would lose Live-only rescues. It is safe, apart from F1's missing VAD state.

### Other concerns
- **Concern 1:** the env read, the startup line and the main log lines are pinned only by source-string tests. The first smoke must grep for
  `turn revive: on`, `turn: declined` and `turn: revived`.
- **Concern 5 (C3 and the > 60 s whisper re-chip):** unmeasured, as the spec says. F1 makes C3 worse until it is fixed.
- **Concern 6:** the fixtures carry scripted roster text, and the repo is pushed to a public fork. The roster text is already public, so this is low
  risk.

## Not shown
- No live run.
- The VAD stand-in decides RH19's timing.
- A statement that an ear quotes, followed by a revive, has no recording.
- I did not run mutations myself. F3 rests on enumerating every test input's (score, shared) pair.
