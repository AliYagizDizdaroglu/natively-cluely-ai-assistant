# SPEC: Live paraphrase echo of an answered question (EF06 double, smoke 2026-11-11 12:40 TST)

Base: MAIN `fix/coding-style-suffix-all-gemini` @ b763ef77 (read only for this spec). Evidence scripts and outputs:
`natively-lab/sp/overnight-1111/live-echo/` (`scan.cjs` → `cases.json`, `classify.cjs` → `classify.out.txt`,
`bundle.cjs` bundles the REAL `ChipDeduper.ts`, `replay.cjs` → `replay.out.txt` (rev 0, unanchored, superseded),
`replay2.cjs` → `replay2.out.txt` (rev 1: anchored baseline + guard), `cases.cjs` (constructed cases, 16/16 ok)).
No answer text or prompt was read.

## Revision 1 (2026-11-12, after SPEC-live-echo-double.review.md: NOT READY; controller: apply all findings)

| finding | change | where |
|---|---|---|
| 1 Blocking: bracketed new topic dropped | bracket-topic guard (B = bracket-only words must meet A or A's predecessor, and no later answer); re-run: EF06 + h40c still drop, 0 saves lost, 7/7 invented new-topic follow-ups now kept | §3, §2, §5 T4 |
| 2 tests cannot fail on the stripping's unsafe half | N1–N7 must-answer + K1–K3 kept cases; calibration: no guard → N1–N7 fail, no stripping → T1 fails (both measured in cases.cjs) | §5 |
| 3 baseline lacked anchors; count off by one | anchor taken from the following mark/drop line; baseline matches the recorded post-F3 runs on 611/615 claims; real change vs today = **2 claims** (not 14, not 6); recorded stale-mark count corrected to 8 of 12 | §2, §6 G1 |
| 4 restatements harmless | stated; with anchors today's code already drops all 12 | §2 |
| 5 rescue / unmark / revive / Suggest / supersede | stated and pinned, one test each (T6–T10) | §4, §5 |
| 6 G2 skip; unclassified turns | D gets its own presence check; rule runs on all 2,499 claims incl. the ~40 match/paraphrase finals=0 turns | §6, §1 |

## 1. Root-cause count (all 58 run folders with a debug log, 2,499 Live claims)

Counted: every `dispatch: answer source=live … verdict=unverifiable` line (22), classified by the roster item playing
(timeline `playedAt` + 1150 ms) and every other answer dispatched in that item's window.

| era | (i) real question, Live-only save | (ii) echo of an answered question | (iii) other |
|---|---|---|---|
| pre turn machine (after5–after9) | 3: after5 W01 L514, after5 W06 L1362, after6 H02 L7644 | 4: after5 M21 L6664, after7 M04 L1555, after7 M27 L3843, after9 L05 L7568 | 2: after5 L367 (pre-roll audio, before timeline start), after8 L2327 (Live invented "multiple versions … one cluster" during M11) |
| turn machine (s50b → 11-11) | 9: s50b S2Q05 L5380 (finals=6), s50i S2Q07F L7124 (3), cuesmoke 09-30T02 S1Q07 L2990 (6), st25 21-26 SF01 "Why?" L2267 (1), **h40a R05 L1957 (0)**, **br1 S1Q08 L3850 (0)**, **h40d R13 L3247 (0)**, **10-28 RE03 L866 (0)**, 10-08 RE15 L3455 (supersede path) | 4: **h40c R18 L4305 (0)**, **cuesmoke 09-30T13 S1Q08 L3758 (0)**, **st25 21-26 ST09 L1895 (0)** "Tell me about yourself" re-announced in a statement's window, **11-11T10 EF06 L4335 (0)** = this defect | 0 |
| pooled | **12** | **8** | **2** |

(n) = interviewer finals in the sealed turn; bold = a `finals=0 live=1` sealed turn. Turn-machine finals=0 unverifiable
dispatches: 8 = 4 (i) + 4 (ii). The ~40 other `finals=0 live=1` turns dispatched `verdict=match|paraphrase` (STT interim
corroborated) and are out of scope.

What today's code (MAIN deduper, replayed) already does with the 8 (ii): after7 M04/M27 and st25 ST09 are dropped
(stale-mark, answeredWindowMs 60 s / F3); after5 M21 and after9 L05 are a Live full sentence after STT answered a fragment
of the CURRENT question, a path the turn machine now owns (R7 sameAnchor, supersede) — not judged here. **Still reachable
today: 3** — 11-11T10 EF06 (+46 s), h40c R18 (+28 s), cuesmoke 09-30T13 S1Q08 (+73 s).

Mechanism (defect): Live re-announced the answered EF06 with context added in parentheses. `answeredDuplicate`
(ChipDeduper.ts:224-237) misses it: stale-mark compares only the latest answer (EF07); `lateEcho` (244-250) needs >= 4
content words on both sides (answered "What's the downside?" has 1). The claim marks (main.ts:2276-2286),
`liveClaim` (interviewerTurn.ts:384-394) finds turn 44 sealed and not sameAnchor, closes it and opens turn 45 holding only
the Live text; the machine seals on quiet (gate 6161) with `finals=0 live=1` and main.ts:1098-1104 dispatches it
(`turnDispatchInput` sets `resolving: true`, so the R37 live hold at main.ts:2296 is skipped by design).

## 2. Candidates judged on the data

- (b) gate/hold finals=0 Live-only turns: the 4 (i) finals=0 saves (h40a R05, br1 S1Q08, h40d R13, 10-28 RE03) have no
  STT corroboration at all. "Drop unless corroborated" loses all 4; "hold X s, else dispatch" still dispatches all 4 (ii)
  — it removes nothing and costs X s on every save. **Rejected.**
- (a) plain subset (claim topic words ⊆ an answered question's): 29 extra drops, incl. "What is the GIL (…) in Python?"
  against "What is a Python decorator?" (a real question). **Rejected.**
- (a) tail containment (long claim ⊆ answered) would also catch cuesmoke S1Q08, but drops 3 real roster questions in
  11-11T00 (L2957, L6589, L9062: answered entries that are supersede-merged multi-question texts). **Rejected.**
- **(a) two-way paraphrase rule + bracket-topic guard (chosen, rev 1)**, below. `replay2.cjs`, 2,499 claims:
  - Baseline: each claim's anchor comes from the `dispatch: mark|drop source=live anchor=…` line after it. On the runs
    flown with F3/S3 in the app (2026-10-13 onward, 615 claims) the replayed `answeredDuplicate` agrees with the recorded
    drop/no-drop on **611/615** (the 4 misses: 10-26T17 L4168, 10-28 L2292, 11-02 L3439, 11-04T12 L2574 — failed-answer
    unmarks and timing, not this rule).
  - **Behaviour change vs today's code: 2 claims** — 11-11T10 L4321 (EF06, +46 s) and h40c L4295 (R18, +28 s), both
    class (ii). Identical with and without the guard: no recorded claim has a bracketed new topic (the rosters never
    re-use a generic follow-up for a new parent; review finding 1), so the guard costs nothing on the data.
    Against the recorded post-F3 runs alone the change is 1 claim (EF06; h40c flew on older code).
  - **(i) saves lost: 0 of 12. (ii) caught: 2 of the 3 still reachable** (not cuesmoke S1Q08, see §3).
  - Rev 0's "14" used an unanchored baseline. The 12 restatements (claim 0–2 s after its own answer: h40a L5468,
    "Have you used it […] in production?" ×8, "What is the GIL (…) in Python?" ×3) are no-ops: the recorded runs dropped
    **8** as stale-mark (10-13, 10-23, 10-27, 10-28, 11-04, 11-09, 11-10, 11-11 L933) and the other 4 (h40a L5468,
    router-smoke L878, 10-08 L895, 10-11 L908, all older code) were marks absorbed by `liveClaim`'s R7 sameAnchor return;
    with anchors today's code drops all 12 as stale-mark before the new rule is reached.
  - Age limit irrelevant (rev 0: 30/60/90 s/none gave the same set); none added, like S3.

## 3. The rule (ChipDeduper, Live claims only)

topic(s) = lower-case, `n't` → ` not`, tokens `[a-z0-9]+` longer than 3 letters, minus `FRAME_WORDS` ∪ {`than`}.
For a Live claim C and each of the last `ANSWERED_RING_SIZE` (3) answered entries A (the existing `ring`):

    Tc   = topic(C with every "(…)" and "[…]" span removed)        // what Live claims was asked
    Tf   = topic(C with only the brackets removed)                 // incl. the context Live added
    Ta   = topic(A.text)
    B    = Tf \ Tc                                                 // words only inside the brackets
    P    = topic(A.prevText)                                       // the question answered just before A (any age)
    Later= the ring entries answered after A
    drop iff Tc ≠ ∅  and  Tc ⊆ Ta  and  every w ∈ Ta is in Tf or is a substring of squash(C)
             and ( B = ∅                                           // h40c: no bracket context
                   or ( B ∩ (Ta ∪ P) ≠ ∅  and  B ∩ topic(L) = ∅ for every L in Later ) )   // bracket-topic guard
    squash(s) = s.toLowerCase() with every non-[a-z0-9] removed     // "PR AUC" covers whisper's "PRAUC"

Two-way equality keeps a different question safe: the claim may add nothing outside its brackets (Tc ⊆ Ta) and must
cover all of the answered question (Ta ⊆ Tf) — "GIL in Python" vs "Python decorator" fails the second; "Why?"/"Why that
one?" have Tc = ∅. A supersede-merged entry matches only if it adds no topic word the claim lacks ("What's the downside?
Which one do you use day to day?" still matches T1 — correct, it contains the asked question; "…? What is the difference
between Git merge and Git rebase?" does not). The **guard** handles a generic follow-up re-used for a NEW parent with the
new topic in brackets ("Have you used it [Kafka] in production?"): the bracket words must belong to the old question's
own topic (A or its predecessor: EF06's B = {database, indexes} meets P = RE16 "What is a database index for?") and to
no question answered since (the new parent "What is Kafka?" is answered after A). Paraphrased brackets that match neither
are kept: the guard errs toward a double answer, never a lost one. The STT path is untouched, so a re-ask Deepgram hears
still dispatches from the finals.

Not fixed (residual, stated): cuesmoke 09-30T13 S1Q08 (+73 s; Live re-heard the TAIL of the answered question, Ta ⊄ claim).

## 4. Seams (file:line at b763ef77)

1. `electron/services/ChipDeduper.ts`
   - 224: return type gains `{ reason: 'late-echo-paraphrase'; ageMs: number }`.
   - 235-236: after `lateEcho`, `const para = candidate.source === 'live' && this.paraphraseEchoOn ? this.paraphraseEcho(text) : undefined;`
     → `{ reason: 'late-echo-paraphrase', ageMs: now - para.answeredAt }`. Order: stale-mark, late-echo, then this.
   - new private `paraphraseEcho(text): RingEntry | undefined` beside `lateEcho` (244-250), plus `topicWords`/`squash`
     helpers; comment carries the provenance (EF06 2026-11-11T10 +46 s, h40c R18 +28 s, replay 2/2,499, 0 of 12 saves,
     guard from review finding 1).
   - 133-136 `RingEntry` gains `prevText?: string`; 258-267 `markAnswered` sets it to the text of the entry answered
     immediately before (kept in a `lastAnsweredText` field, since that entry may already have left the ring); `extend`
     (285-291) updates `lastAnsweredText` when it rewrites the latest entry. `unmarkAnswered` is unchanged: a failed
     answer leaves the ring, so its re-ask is not dropped (T7).
   - 102-123 options: `paraphraseEcho?: boolean` (default true); 166-172 store it.
   - Interactions (review finding 5), all by construction, each pinned in §5: rescue — `staleDrop` runs only for
     `reason === 'stale-mark'` (main.ts:2270) and is whisper-only (turnFeed.ts:80), so this reason never rescues (T6);
     revive — a dropped claim returns before `turn.liveClaim`/`turn.detected(…, text)` (main.ts:2267-2278), so it cannot
     revive a declined turn; the guard keeps every new-topic claim, which still can (T8); Suggest/off mode —
     `answeredDuplicate` runs only inside the auto branch (main.ts:2256), and `admit` does not call the rule, so a Live
     double in Suggest mode is out of scope (T9); supersede — `extend` keeps merged texts in the ring (T4 G2/G2b).
2. `electron/services/turnFeed.ts` 27-57: `LATE_ECHO_PARAPHRASE_ENV = 'NATIVELY_LATE_ECHO_PARAPHRASE'`,
   `lateEchoParaphraseEnabled = (env) => switchOn(...)` (default ON, `'0'` = rollback, same `switchOn` as seal/rescue),
   `describeLateEchoParaphraseAtStartup` → `[Main] late-echo paraphrase: on|off`.
3. `electron/main.ts` 994: `new ChipDeduper({ paraphraseEcho: lateEchoParaphraseEnabled() })`; 3815: log the startup line
   next to `describeTurnRescueAtStartup()`; 276-277 imports. **2268 needs no change**: the existing drop line already
   prints `reason=${dup.reason}` and ` age=` for any `ageMs` result, giving
   `[Main] dispatch: drop source=live anchor="…" verdict=unverifiable reason=late-echo-paraphrase age=46… question="…"`.
4. `electron/services/interviewerTurn.logReplay.ts` 39 and 52: add `'late-echo-paraphrase'` to `RawDetection.reason` and
   `DROP_REASONS`, else logs flown with the fix lose these drops from `raws`.
5. `electron/services/interviewerTurn.bundle2Replay.ts` 26 (`ReplayOpts`) + 165: `paraphraseEcho?: boolean` passed to
   its `ChipDeduper` (default true, as the app). `onRaw` (238) already calls `answeredDuplicate`, so the rule reaches the
   turn-level replay with no other change.

## 5. Tests first (watch each fail before the change)

`electron/services/ChipDeduper.test.ts` — drive `admit`+`markAnswered` with an injected clock, then `answeredDuplicate`:
- T1 EF06 repro: answered "What's the downside?" (t0), "What is the difference between Git merge and Git rebase?"
  (t0+21 s), "Which one do you use day to day? And why?" (t0+45 s); at t0+46 s Live "What is the downside (of database
  indexes)?" → `{ reason: 'late-echo-paraphrase', ageMs: 46000 }`. Fails today (returns null).
- T2 h40c: ring "How does target leakage sneak into a feature pipeline?", "Give me one leak that a time based split
  wouldn't catch.", "When is PRAUC better?" (+28 s) → Live "When is PR AUC better than ROC AUC?" drops.
- T1/T2 rings also carry `prevText` (T1: EF06's predecessor RE16 "What is a database index for?").
- T3 must still dispatch (null), each with its recorded ring of 3 (replay.cjs `RINGQ=1 TRACE=…` prints them):
  h40a R05 "Redis or Memcached? How do you choose?"; br1 S1Q08 "Now, extend the platform design to handle delayed
  outcomes and experimentation. …"; h40d R13 "Design a feature store end to end, including ingestion, storage, serving
  and how training and serving stay consistent."; 10-28 RE03 "How do you run a small piece of code on AWS without
  managing a server?"; and the other 8 class (i) claims of section 1 (after5 W01/W06, after6 H02, s50b S2Q05,
  s50i S2Q07F, cuesmoke S1Q07, 10-08 RE15, st25 "Why?").
- T4 MUST-ANSWER, new topic in brackets (review finding 1; ring = old generic question with its predecessor, then the new
  parent answered after it; all null). All 7 DROP without the guard (measured):
  N1 "What is the downside (of a message queue)?" [ring "What's the downside?" (prev "What is a database index for?"),
  "When would you use a message queue?"]; N2 "Have you used it [Kafka] in production?" ["Have you used it in production?"
  (prev RE03), "What is Kafka?"]; N3 "Can you give me an example (of each, mutable and immutable)?" ["Can you give me an
  example?" (prev "What is a Python decorator?"), "What is the difference between mutable and immutable types in Python?"];
  N4 "How would you detect it (data leakage)?" ["How would you detect it?" (prev "What is concept drift?"), "What is data
  leakage?"]; N5 "And how would you monitor it (the feature store)?" ["And how would you monitor it?" (prev "How would you
  deploy a model on SageMaker?"), "Design a feature store."]; N6 "What are the trade-offs (of sharding)?" ["What are the
  trade-offs?" (prev "When would you use a read replica?"), "How does sharding work?"]; N7 "How would you test it (the
  retry logic)?" ["How would you test it?" (prev "Write a function that parses dates."), "How would you add retry logic
  to an HTTP client?"].
  Kept with or without the guard: K1 "Why that one (Postgres)?"; K2 "Which one do you use day to day (merge or rebase)?";
  K3 "What is the downside of a message queue?" (no brackets).
- T4 other guards (null): "What is the GIL (Global Interpreter Lock) in Python?" vs "What is a Python decorator?";
  "Why?" vs any ring; the T1 claim from `source: 'whisper'`; T1 with `paraphraseEcho: false`; G2 T1 claim vs merged
  "What's the downside? What is the difference between Git merge and Git rebase?". G2b (drop): T1 claim vs merged
  "What's the downside? Which one do you use day to day?".
- T5 `turnFeed.test.ts`: env unset → on, `'0'` → off, startup line text both ways.
- T6 rescue: in `bundle2Replay.onRaw` (mirror of main), a T1-shaped raw with a declined turn present → counted
  `late-echo-paraphrase`, `rescued` unchanged (staleDrop never called).
- T7 unmark: T1, then `unmarkAnswered(EF06 id)` → null.
- T8 revive: a declined turn "…message queue…" + N1 claim → reaches `turn.detected` (revived); + T1 claim → not.
- T9 Suggest mode: `admit(T1 claim)` returns the same result with `paraphraseEcho` on and off.
- T10 supersede: `extend(EF06 id, merged)` then T1 → follows G2/G2b.
- Calibrate (rule 8): remove the guard → N1–N7 fail (drop) and remove the stripping → T1 fails (keep), both measured in
  `cases.cjs`; remove `squash` → T2 fails and remove the Ta ⊆ Tf half → GIL fails (derived, not yet run).

## 6. Gate: replay over all recorded runs (deciding)

- G1 deduper replay (new `electron/services/ChipDeduper.paraphraseReplay.test.ts`, skipped when runs are absent,
  `NATIVELY_RUNS_DIR` overrides as in bundle2Replay.test.ts): per run, walk the log in order; `dispatch: answer` →
  `admit`+`markAnswered`, `dispatch: supersede` → `extend`, every `Live question (…): "…"` → `answeredDuplicate`
  with its anchor taken from the next `dispatch: mark|drop source=live anchor=…` line, flag on and off (two deducers
  fed identically). PASS iff (a) flag off agrees with the recorded drops on >= 611 of the 615 claims from 2026-10-13 on
  (baseline calibration), and (b) the claims dropped only with the flag on are exactly the 2 pinned in §2
  (11-11T10 L4321, h40c L4295), none of the 12 class (i). Port of `live-echo/replay2.cjs`, not replay.cjs.
- G1/G2 cannot gate the bracket-topic risk: no roster re-uses a generic follow-up for a new parent. T4 N1–N7 are the only
  gate for it.
- G2 turn-level (`interviewerTurn.bundle2Replay.test.ts`): add `D: '2026-11-11T10-01-46-b1-smoke'` in its OWN `describe`
  with its own presence check (adding it to `NAMES` would skip the whole file when D is absent, test.ts:18); run
  `replayRun` with `paraphraseEcho` on vs off under logged/flap/stuck. PASS iff in D no `fromLive` dispatch is decided at
  09:59:29-30 (turn 45) with the flag on and one is with it off (proves the replay reproduces the defect), and across
  N/Q1/Q2/R6/D no roster item loses its dispatch and no other decision changes.
- Then the usual suites and both tsc gates; live check = next smoke: EF07 window shows one
  `reason=late-echo-paraphrase` drop and no `finals=0 live=1` turn after turn 44.

## 7. Not shown / risks

- A Live-only genuine re-ask of one of the last 3 answered questions (STT deaf at that moment) is dropped: 0 such in
  2,499 claims. A dropped claim also cannot mark the turn or revive a declined one (main.ts:2267-2278), so the trade is
  asymmetric (a lost answer vs a double); the guard narrows it to claims whose bracket words belong to the old question.
- Residual guard gap: a new parent that shares a word with the old question or its predecessor and is not yet answered
  (e.g. bracket = a new topic inside the same domain, asked Live-only) still drops. Constructed only; not in the data.
- `than` and `squash` each rest on one case (h40c); without them the rule still fixes EF06.
- cuesmoke S1Q08 class (ii) stays; the 4 pre-turn-machine (ii) were not re-judged through today's turn machine.
- Classification is by play window and question text, not by grading; replay2.cjs still approximates main (no
  failed-answer unmark: 4/615 baseline misses), so G1 must be rerun in the real test before pinning.
- The ~40 match/paraphrase `finals=0 live=1` turns were not hand-classified; the rule ran over all their claims.
