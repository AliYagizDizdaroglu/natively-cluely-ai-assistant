# S1: premature not-a-question close (SQ07) — debugging phases 1-3

Read-only. MAIN read at HEAD (incl. 55eee88a); no code changed, no model/API calls, no .env. Run read: `electron/test/golden/interview60.runs/2026-10-12T21-26-53-st25-smoke` (st25 run 3, build cabda156). Item text below is the synthetic roster only.

## Verdict
The "no" was correct for the text it judged; it was applied to a turn that had grown since. The classify verdict is scoped to the turn **id** (R20), not to the **finals it judged**. The question's own final joined the turn 230 ms before the stale "no" landed, and the close threw it away. The machine forgets closed turns, so the recovery fell to a Live-only turn: **+4.8 s on this item** (agenda: +10.96 s vs +4.96/+5.05 s in the earlier runs).

## 1. Symptom
SQ07 (roster: "Okay, great. So, how would you design a rate limiter?", clip 5.40 s) was answered ~6 s later than in the two earlier st25 runs. Read ST25-READ: closes `not-a-question:1, continuation-expired:1`, dispatches 1, answered YES (late, not missed).

## 2. Reproduction path (natively_debug.log line numbers, times 2026-10-12T21:25:xx)
| line | t (s) | event |
|---|---|---|
| 2970/2973 | 42.695 / 43.091 | Finalize on a VAD stop (F2b) → final 1 (textLen 5) |
| 2978/2981 | 43.476 / 43.755 | Finalize → final 2 (textLen 6) |
| 2987/2993 | 44.694 / 44.972 | Finalize → final 3 (textLen 2) |
| (gate= on 3041) | 46.576 | last energy-VAD off (`lastVoiceOffAt` = 53.661 − 7.085) |
| 3006, 3008 | 46.833, 46.899 | Finalize sent; an interim carrying the question's words is already in |
| 3013 | 47.777 | `turn: classify finals=3` (= VAD off + gateMs 1200; settled since 44.972) |
| 3018-3020 | 48.102 | **final 4, textLen 36: the question itself** → joins the open turn (classifyAsked=true, verdict pending) |
| 3024 | 48.327 | that classify returns detected=false (3 lead-in words) |
| 3027 | 48.335 | `turn: close reason=not-a-question` → finals 1-4 discarded |
| 3029-3031 | 48.876-48.879 | detector chip on final 4 → `dispatch: mark source=whisper` → opens a NEW turn, finals=0 |
| 3033-3034 | 49.948 | Live question → `mark source=live` → live=1 |
| 3041-3042 | 53.661 | `turn: gate=7085 finals=0 live=1` → dispatch (Live-only text) |

Counterfactual (no close): at 48.879 the turn has 4 finals, VAD off since 46.576, last final settled by 48.504, joined text reads finished (ends "?", ≥ 4 words) → dispatch at the gate at **48.879**, 4.8 s before the actual 53.661.

Timing caveat: the agenda's "speaker still talking" at classify assumes OFFSET_MS=1150. The log suggests the clip started ≤ 42.26 (Deepgram speech-started 42.260, first Finalize 42.695). Then the voice had stopped (46.576) and the question's words were still in transit in Deepgram (Finalize 46.833 → final 48.102, 1.27 s). The mechanism is the same either way.

## 3. Observed evidence in code (MAIN)
- `electron/services/interviewerTurn.ts:321-324` — classify fires when `quiet()`; the decision carries `finals: t.finals.length` and `turn: t.id`.
- `electron/main.ts:1033-1043` — the verdict comes back as `turn.detected('whisper', now, v, d.turn)`. `d.finals` is logged but never passed back.
- `interviewerTurn.ts:263` (R20) — a verdict is dropped only if the turn **id** changed. Here it hadn't: the same turn now holds 4 finals.
- `interviewerTurn.ts:268, 284-286` — `not-a-question` sets `notAQuestion`, and the next tick closes unconditionally. No check that finals arrived after the classify.
- `interviewerTurn.ts:133-141` — `close()` keeps only the D2 fields (id, closedAt, answeredAt, voiceAfterDispatch). Finals and Live text are gone.
- `main.ts:2181` + `interviewerTurn.ts:259-267` — the next mark opens a fresh turn (`open()`, `:144-167`) with finals=0. `detected()` carries no text, so it can't be matched to the closed turn.
- `interviewerTurn.ts:331-333` — Live-only text never dispatches at the plain gate, only on unfinished-hold (gate + 2500 from the Live claim at 49.948 → 53.648 ≈ 53.661) or fail-safe. That is where the extra 3.7 s comes from.
- `main.ts:1303-1305` — Deepgram speech-started only calls `voiceHeard` (records, never `speech(true)`), and interims never reach the machine. The turn can't see that words are still in flight.

## 4. Possible causes
1. **A stale verdict applied to grown content (most likely, sufficient for SQ07).** R20 scopes by turn id, not by finals judged. Any final that joins between the classify and its verdict (~550 ms Groq round trip here) is closed along with the lead-in.
2. **Classify on an incomplete text.** `settled()` (`:199`) looks only at finals already received. With F2b, a lead-in becomes 1-2-word finals, and the last segment's final can lag its Finalize by ~1.3 s. Interims and Deepgram speech-started don't hold the gate. This makes cause 1 likely on every "lead-in + question" turn. Alone it costs nothing: a correct "no" on a grown turn is harmless if cause 1 is fixed.
3. **The machine forgets closed turns** (the Oct-1 DIAGNOSIS root). It turns a wrong close into an unrecoverable one: the mark 0.54 s later starts from zero, and only Live's copy of the text survives. This is the general defect: br1 S1Q08 (a "no" on 5 finals, then "yes" 1.4 s later), 23 of 24 recorded not-a-question closes were real questions.
4. Ruled out: a classifier error. Groq's "no" was right for 3 lead-in words. The same model on final 4 said yes, 0.99 (line 3029).

## 5. Minimal fix design (two parts; A fixes SQ07 with no revive risk, B is the saved option 1)
**A. Finals-scoped verdict (do first, tiny).** `detected(..., verdict, forTurn, forFinals?)`; main passes `d.finals` (`main.ts:1042`). If `verdict === 'not-a-question'` and `turn.finals.length > forFinals`, don't set `notAQuestion`. Set `classifyAsked = false` instead, so the grown text is re-classified at the next quiet, or a mark dispatches it first. A `'question'` verdict still applies (more text can't make a question less of one). SQ07 → dispatch at 48.879 via the whisper mark.

**B. Option 1: revive instead of forget.**
- **State kept:** at a `not-a-question` close (and only that reason), keep `declined = { id, finals[], live[], vadSeen, lastSpeechAt, closedAt, revived: false }` next to `lastClosed`.
- **When it revives:** a fresh detector/Live **question mark** at `at - closedAt < continuationMs` (8 s, reuse the constant). It revives only if no turn is open, or the open turn is undetected and undispatched (opened after the close). The mark's text must also overlap the declined text: share ≥ 60 % of the mark's content words, the same similarity the dedupers use. That needs `detected()` (or a new `revive(text, at)`) to receive the mark's question text.
- **What reviving does:** reopen with the same id and the declined finals, plus that open turn's finals, then `detected = true`, `notAQuestion = false`. The normal gate decides from there; no immediate dispatch.
- **Bounds:** one revive per turn. Cleared by the window running out, `candidateSpoke`, `reset()`, or any dispatch. A classify verdict (`forTurn`) never revives: only a fresh ear detection does.
- **Ships with Oct-1 part 2** (a Live claim quoting an answered turn is absorbed as a late echo at any age). Per DIAGNOSIS, part 1 alone turns br1 into a double.
- **F3/F3b stale-mark:** `isAnsweredDuplicate` runs before `turn.detected` (`main.ts:2176-2181`). A re-emission of the last answered question is dropped first, so it can't revive a declined statement. Keep that order, and add a test that pins it.
- **F1 small talk:** `isSmallTalk` drops the mark before it reaches the machine (`main.ts:2159`), and runs again on the revived turn's dispatch text (`turnDispatch` goes through `dispatchDetection`). A revived small-talk turn is dropped there.
- **D2 late finals:** a `not-a-question` close has `answeredAt = null`, so the absorb rule (`:231-233`) never fires on it. On revive, set `lastClosed` back to its previous value (or null), so the D2 snapshot doesn't point at a turn that is open again.
- **Option 2** (Finalize only on pauses ≥ ~0.7 s) addresses cause 2's symptom only. Not recommended as the fix.

## 6. Tests to write first (watch each fail)
Unit, `electron/services/interviewerTurn.test.ts` style (T-relative times, `turn.tick` / `toEqual`). SQ07 offsets from the log, T = 43.091:
- **T-NQ1 (A):** finals at T, +664, +1881; `speech(false, +3485)`; `tick(+4686)` → classify finals=3; final 4 (a question) at +5011; `detected('whisper', +5236, 'not-a-question', id, 3)`. Expect `tick` ≠ close. Then `detected('whisper', +5788)` → `tick` = dispatch, finals 4, text includes final 4.
- **T-NQ2 (A):** the same verdict with forFinals equal to the current count still closes. This pins today's correct behaviour on statements.
- **T-NQ3 (B):** close not-a-question on 3 finals; a question mark with overlapping text at +540 ms → reopened (same id), finals 4 → dispatch at the gate.
- **T-NQ4 (B):** the same mark at closedAt + 8001 → no revive (a new turn, today's behaviour).
- **T-NQ5 (B):** a mark with no word overlap → a new turn, declined not revived.
- **T-NQ6 (B):** `candidateSpoke` after the close → no revive. A second mark after one revive+close → no second revive.
- **T-NQ7 (B, main-level / turnDispatch):** after an answered question Q, a declined statement followed by a re-emission of Q → `stale-mark` drop, no revive, no dispatch.
- **Replay:** `interviewerTurn.replay.test.ts` replays `electron/test/golden/fixtures/*-turns.json` but never feeds classify verdicts (why it passed 116/116). Add the verdict feeding and an st25-run-3 fixture (events from lines 2969-3042), each watched failing first.
- **Lab replay harness:** `natively-lab\sp\dispatcher\replay.mjs` already feeds the recorded verdicts. Run it over all logs (`run-all.mjs`; fixtures `fx-br1*`, `fx-cuesmoke*`, `fx-s50*`, plus st25 runs 2-3), before and after. Bars: SQ07-shape late items earlier, 0 new doubles (br1 needs part 2), 0 new answered statements/small talk (st25: ST01-ST14).

## 7. Risks
- **Reviving a declined statement** (the Oct-1 unmeasured risk): a real statement followed within 8 s by a detector/Live mark that shares its words. Mitigated by the overlap bar, stale-mark order, F1 and one revive per turn. Still unmeasured outside st25: st25 has 11 statements; the run-3 replay is the check.
- **A alone:** a turn re-classified after growth costs one more Groq call; a Groq outage (10 of 24 closes) still closes. Oct-1 part 3 (`detectNow` → `unknown` on an outage) is separate.
- **Merging** a post-close turn into a revived one could glue a new question onto a declined lead-in. The gate/whole-turn text handles that today for in-turn lead-ins.
- **API change:** `detected()` needs the mark text (B) and `forFinals` (A). R20 tests T-C1..C3 must still pass.

## Not shown
Nothing was run. The counterfactual dispatch time (48.879) is computed by hand from the machine's rules, not replayed. The play-window offset is ambiguous (see §2). Only run 3 was read, not runs 1-2 or the other hours' closes (DIAGNOSIS has those). The overlap threshold (60 %) is a proposal, not calibrated.
