# Re-check: SPEC-live-echo-double.md Revision 1 (scoped, fresh Opus, 2026-11-12)

**Verdict: READY WITH FIXES.** Findings 1–6 are closed. Two fixes remain, both edits to the spec text: (A) the GIL calibration claimed in §5 is false as written; (B) the bracket-topic guard's "shares any one word" test drops real new-topic follow-ups that share a single generic word (`data`, `model`, `system`, `python`). §7 names this residual but scopes it too narrowly. Fixing B costs nothing on the recorded data.

I wrote and ran nothing in MAIN. My probes are throwaway files in the session scratchpad (`recheck.cjs`, `g.cjs`). They use the same `words`/`stripCtx`/`squash` as `replay2.cjs` and the real FRAME_WORDS from `ChipDeduper.bundle.cjs`.

## Re-runs

- `cases.cjs`: 16/16 ok. Removing the guard makes N1–N7 drop. Removing the stripping makes T1 keep. Both match the spec.
- `replay2.cjs` (all runs): 2,499 claims. The output is identical to `replay2.out.txt`. Extra drops vs today: 2 with the guard and 2 without (h40c L4295 at +28 s, 11-11T10 L4321 at +46 s).
- `SINCE=2026-10-13`: 611/615 agree with the recorded drops. The 4 disagreements are exactly the 4 the spec names. One extra drop (EF06).

## First-review findings

| # | status | evidence |
|---|---|---|
| 1 Blocking: bracketed new topic | CLOSED for the reviewer's cases | N1–N7 keep with the guard and drop without it (measured). EF06 and h40c still drop. 0 of 12 saves lost. Residual: see B below. |
| 2 Tests cannot fail | CLOSED, with one false claim (A) | The no-guard and no-strip calibrations are measured. I ran the two the author only reasoned. Removing `squash` makes T2 keep, so T2 fails as claimed. Removing the Ta ⊆ Tf half leaves the GIL case as written **still keeping**, so the claim is false (A). |
| 3 Baseline / count | CLOSED | Anchored baseline 611/615. Real change: 2 claims (1 against the post-F3 runs). Count corrected to 8 of 12. |
| 4 Restatements | CLOSED | Stated in §2. With anchors, today's code drops all 12 before the new rule is reached. |
| 5 Interactions | CLOSED | T6–T10 pin rescue, unmark, revive, Suggest mode and supersede. |
| 6 G2 skip / unclassified | CLOSED | D gets its own `describe` and presence check. The rule runs on all 2,499 claims. |

## Fixes

**A. The GIL calibration is false.** For "What is the GIL (Global Interpreter Lock) in Python?" against "What is a Python decorator?":
- Tc = {python} ⊆ Ta, and B = {global, interpreter, lock}.
- With the two-way check removed, the **guard** keeps the claim, because B shares nothing with Ta and the ring has no predecessor. The case therefore cannot fail on the two-way check.
- Measured: the no-bracket form "What is the GIL in Python?" gives spec = keep and no-two-way = **drop**.
- Fix: add the no-bracket GIL case to T4. Make it the two-way calibration in §5, and mark that calibration as measured.

**B. The guard passes on one shared generic word.** The spec's rule DROPS each of these. In each, the new parent is introduced in the same utterance, so no "Later" entry holds it:

| Live claim | ring (A, prev) | spec |
|---|---|---|
| "What's the downside (of a data lake)?" | "What's the downside?", prev "What is a data warehouse?" | DROP |
| "How would you monitor it (the ranking model)?" | "How would you monitor it?", prev "How would you deploy a fraud model?" | DROP |
| "How would you scale it (the notification system)?" | "How would you scale it?", prev "Design a URL shortener system." | DROP |
| "How would you test it (the Python service)?" | "How would you test it?", prev "Write a Python function that reverses a list." | DROP |

- §7 calls this "a new topic inside the same domain". In an ML or system-design interview, one generic shared word (`data`, `model`, `system`, `python`; none is a FRAME_WORD) is the common case, not an edge case.
- It is Live-only, so it is rare. But it is the asymmetric loss finding 1 was about: a dropped claim cannot mark or revive a turn.
- Fix (measured on all of the cases above):
  - Require **every** word of B to be covered by Ta ∪ P, with prefix matching so that "indexes" matches "index".
  - Under that rule, EF06 still drops (B = {database, indexes} ⊆ P by prefix). h40c is unaffected (B = ∅). N1–N7 and the 4 rows above all keep.
  - The rule changes nothing in replay2: EF06 is the only extra drop with a non-empty B.
- Add the 4 rows above to T4 as must-answer cases. Then re-run G1.

## Other new-defect hunt (no fix needed)

- **Generic words in a later answer.** A shared word between B and a later answer makes the guard keep the claim. That errs toward a double answer, which is the safe direction.
- **Merged answered entries.**
  - G2 and G2b behave as stated (measured).
  - A merged entry passed as `prevText` (via `extend` → `lastAnsweredText`) widens P, which loosens the "any word" guard. Fix B removes most of this risk.
  - Note it in §4.
- **The `squash` substring escape on Ta ⊆ Tf.** Any answered word that appears as a substring of the joined claim text passes ("data" inside "metadata", "test" inside "latest"). This weakens the two-way check slightly. I found no natural failing case. Name it in §7 beside "`than` and `squash` rest on one case".
- **Named residual (a Live-only new topic in the same area, asked before its parent is answered).**
  - Acceptable and named **only after fix B**: what remains is brackets whose every word sits in the old question or its predecessor.
  - As written (any one shared word), it must be fixed.
