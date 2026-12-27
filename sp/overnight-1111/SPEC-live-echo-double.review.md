# Review: SPEC-live-echo-double.md (independent, Opus, 2026-11-12)

**Verdict: NOT READY.** One blocking finding: the bracket stripping lets the rule drop a real repeated follow-up asked about a new topic. The replay cannot see this risk, so its "0 of 12 saves lost" says nothing about it. The fix is small (finding 1). Everything else is Important or Minor.

Verified against b763ef77 (read with `git show`; nothing written, built or run in MAIN):
- Every file:line seam checks out: ChipDeduper 102-123, 166-172, 224-237, 244-250; main.ts 994, 2266-2268 (drop line), 2276-2286, 2296 (R37 hold), 1098-1104 and 3815; interviewerTurn 384-394; logReplay 39 and 52; bundle2Replay 26, 165 and 238.
- The counts check out: 22 = 9 + 13, split 12 / 8 / 2. `than.out.txt` reproduces the 14 extra drops. `replay.out.txt` and `sq.out.txt` are the 12-drop variant without `than`/`squash`.
- My scripts: `rule.cjs` (constructed cases) and `rep2.cjs` (roster scan), in the session scratchpad.

## Findings

### 1. Blocking: the rule drops a real new follow-up when Live puts the new topic in brackets

Live puts context in brackets routinely: 12 of the 14 replayed drops do it, e.g. "Have you used it [running code on AWS…] in production?". The rule strips that context before comparing, then requires only that the generic frame equal an answered question. Any generic follow-up the interviewer re-uses for a new parent within 3 answers is therefore dropped.

I ran the spec's exact rule (`rule.cjs`) on constructed cases. Each ring holds the earlier generic question plus the new parent:

| Live claim | Result |
|---|---|
| "What is the downside (of a message queue)?" | DROP |
| "Have you used it [Kafka] in production?" | DROP |
| "Can you give me an example (of each, mutable and immutable)?" (after "Can you give me an example?") | DROP |
| "How would you detect it (data leakage)?" | DROP |
| "And how would you monitor it (the feature store)?" | DROP |
| "What are the trade-offs (of sharding)?" | DROP |
| "How would you test it (the retry logic)?" | DROP |
| "Why that one (Postgres)?" | kept (Tc = ∅) |
| "Which one do you use day to day (…)?" | kept |
| "What is the downside of a message queue?" (no brackets) | kept |

Why the replay misses it: across every timeline, no roster item's topic words contain the topic words of an item 1–3 places earlier (`rep2.cjs`: none). I checked the scan with a whole-roster window, where it finds 4 pairs, so the scan works. Each generic follow-up (EF02 "Have you used it…", EF06 "What's the downside?", "Can you give me an example?") appears once per roster.

Why the damage is not limited to "STT deaf at that moment" (§7):
- A dropped claim returns before `turn.liveClaim` and `turn.detected(…, text)` (main.ts:2267-2278). It therefore cannot mark the turn, and it cannot revive a declined turn. Turn revive is default ON on the branch, and short follow-ups are the turns the classifier declines.
- Live-only saves are 12 of the 22 dispatches.
- The trade is asymmetric: the rule fixes a double answer at the risk of a lost one.

**Fix:** add a context guard on the bracket-only words B = Tf \ Tc.
- When B is empty, keep today's rule (this covers h40c).
- When B is non-empty, drop only if both hold:
  - B shares a word with topic(A ∪ A's predecessor). Store `prevText` on each ring entry in `markAnswered`. For EF06 the predecessor is RE16 "What is a database index for?" and B = {database, indexes} shares "database".
  - B shares no word with any ring entry answered after A. A new parent is answered after the earlier generic question; EF06's newer entries are about Git.
- When the words do not match (paraphrased brackets), the claim is kept, so the guard errs toward a double answer, never a lost one.

Add every DROP row above to T4 as a must-dispatch case, with the new parent in the ring. Then re-run G1 and check that EF06 plus the 12 restatements still drop.

### 2. Important: the test plan cannot fail on the dangerous half of the bracket stripping

- Removing the stripping does make T1 fail (Tc gains "database" and "indexes"), so the efficacy half is pinned.
- No test pins safety: T4 has no bracketed new-parent claim. Add the cases from finding 1.
- G1 and G2 replay rosters that never contain this pattern, so they cannot gate it. Say so in §6 and §7.

### 3. Important: G1's baseline does not match the app, and the restatement count is off by one

- `replay.cjs` gives claims no anchors, so its "today" baseline misses the app's anchor-based stale-mark drops.
- Of the 12 restatements, the recorded runs already dropped **8** as stale-mark (10-13, 10-23, 10-27, 10-28, 11-04, 11-09, 11-10, 11-11 L933), not the 7 in §2. The other 4 were marks (h40a L5468, router-smoke L878, 10-08 L895, 10-11 L908).
- The real behaviour change is therefore 6 claims: 4 marks become drops, plus the 2 echoes.
- Fix: in the G1 port, take each claim's anchor from the `mark`/`drop` line that follows it. Pin the diff between flag on and flag off from that run, not from replay.cjs.

### 4. Minor: the 12 restatements are harmless

- Each comes 0–2 s after its own answer, on the already-dispatched turn.
- Today, stale-mark catches 8 of them through sameAnchor on the anchors. The other 4 are absorbed by `liveClaim`'s R7 `sameAnchor` early return.
- The new rule catches all 12 because stripping the bracket makes the claim equal the answered text.
- Dropping them only removes a no-op mark. State this in §2.

### 5. Minor: interactions with rescue, revive, unmark and Suggest mode are correct, but state them and pin them

- **Rescue:** `staleDrop` is whisper-only (turnFeed.ts:80) and fires only for stale-mark (main.ts:2270), so a live-only reason correctly does no rescue. Add a test that `late-echo-paraphrase` never calls `rescue`.
- **Unmark:** `unmarkAnswered` removes a failed answer from the ring, so a re-ask after a failure is not dropped. Pin it with one test: T1 after `unmarkAnswered` → null.
- **Supersede:** `extend` keeps merged texts in the ring; T4 covers this.
- **Revive:** see finding 1.
- **Suggest mode:** `answeredDuplicate` runs only in auto mode (inside main.ts:2256), so a Live double in Suggest mode is out of scope. Say so.

### 6. Minor: smaller gaps

- **G2 skip:** adding D to `NAMES` makes the whole bundle2Replay test skip whenever any one run is absent (`present`, bundle2Replay.test.ts:18). Name this or give D its own presence check.
- **Spot-checks:** all classifications I checked hold.
  - Saves: h40a R05, br1 S1Q08, h40d R13, 10-28 RE03, s50i S2Q07F, 10-08 RE15.
  - Echoes: h40c R18 (+29 s after the whisper answer of "When is PRAUC better?"), cuesmoke 09-30T13 S1Q08 (tail, +77 s), st25 ST09, EF06.
  - No save is misread as an echo and no echo as a save.
- **Unclassified turns:** the ~40 match/paraphrase `finals=0 live=1` turns were not classified for echoes. The replay does run the rule over all 2,499 claims, so drop counts include them.
