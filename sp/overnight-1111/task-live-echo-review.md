# Review: 3db27a44 (feat/late-echo-paraphrase, base b763ef77): late-echo-paraphrase

Reviewer: fresh Opus, 2026-11-12. Read-only (git show/diff from the shared object store). Nothing was checked out, built or run in any checkout. The only thing executed was a throwaway regex probe (scratchpad `re.cjs`).

**Verdict: APPROVED WITH FIXES.** The rule, the A1 guard, the flag, the log line and the replay plumbing match SPEC rev 1, the re-check and A1-A4. The calibration mutants show that the tests bite on every half of the rule. Four fixes, all small:
- add the missing T8 test;
- pin the main.ts wiring;
- reset the predecessor on unmark;
- make T6 non-vacuous.

## Verified (no change needed)

- **Rule = spec §3 + A1.**
  - `ChipDeduper.ts:269-290`: Tc and Tf are taken from the claim with the `(…)`/`[…]` spans removed and with only the bracket characters removed.
  - Two-way check: `tc ⊆ ta` and `ta ⊆ tf ∪ squash`.
  - Guard: EVERY bracket-only word must prefix-match `Ta ∪ topic(prevText)`, and NO bracket word may match a ring entry answered later.
  - That later-answer check is stricter than A1's "none only a later one". It errs toward a double, which is accepted.
  - Order is stale-mark → late-echo → paraphrase (`:253-255`).
  - Live only, and only when the flag is on.
- **Exemption is exactly as narrow as ruled.**
  - `:279` skips only the one ring entry whose `normalizeForContainment` text EQUALS the claim's. Other entries are still checked.
  - "What is the downside?" against answered "What's the downside?" is not equal, so it still drops (intended).
  - The latest entry inside 60 s is already caught as stale-mark before this rule (`:251`). Beyond 60 s, an exact repeat dispatches, as it did before this change.
- **Flag garbage refuses to start.**
  - `switchOn` throws on garbage. `describeLateEchoParaphraseAtStartup()` runs in the validation try at `main.ts:3816`, which `app.exit(1)`s before `AppState.getInstance()` (`main.ts:3848`). So the field initializer at `main.ts:994` never sees a junk value.
  - T5 covers unset, '', '1', '0', and junk throwing.
- **Bracket edge states.** All of them fall to "keep" or to the no-bracket behaviour, so none can drop a new topic:
  - empty `()` → B=∅ (same as no brackets);
  - a claim that is only a bracket → Tc=∅ → keep;
  - unbalanced `(of database indexes?` → nothing stripped, Tc ⊄ Ta → keep (an echo is missed; this is the safe side);
  - nested `(a (b) c)` → the residue ` c)` stays in Tc → keep.
- **Untouched paths:**
  - whisper (`source==='live'` gate, tested);
  - Suggest mode (`admit` does not call the rule; T9 is a by-construction pin);
  - rescue (`main.ts:2270` and `bundle2Replay` onRaw call `staleDrop` only for `reason === 'stale-mark'`).
- **Log format.**
  - `main.ts:2268` already prints `reason=late-echo-paraphrase age=46000`.
  - `interviewerTurn.logReplay.ts` `DROP_RE` parses it, giving reason=`late-echo-paraphrase` (probe run).
  - Golden `interview60.metrics.mjs:67` (`reason=\w+`) still matches the line as action=`drop`. Its `question` capture comes back undefined because `\w` stops at the hyphen. Today's `stale-mark` and `late-echo` drops behave the same way (probe). Drops are excluded from `surfaced` (`:273`), and `pinned` reads answers only (`:104`). So this is compatible and introduces no new loss.

## Findings

1. **T8 (revive) is missing.** The spec §4 and §7 claim that a dropped claim cannot revive a declined turn, and that a kept new-topic claim still can. Nothing pins either half.

   Add this test to `electron/services/ChipDeduper.paraphrase.test.ts`, inside the describe, and import `createInterviewerTurn, readsFinished, DEFAULT_TURN_CONSTANTS` from `./interviewerTurn`. It mirrors main.ts:2266-2278. It must fail with the T1 half if the drop is removed (calibrate with `paraphraseEcho: false`):

   ```ts
   it('T8 revive: a kept new-topic claim revives a declined turn; a dropped echo never reaches turn.detected', () => {
     const declined = (stmt: string) => {
       const turn = createInterviewerTurn(DEFAULT_TURN_CONSTANTS, readsFinished, { revive: true });
       turn.final(stmt, 0); turn.speech(false, 300);
       const c = turn.tick(1500); expect(c).toMatchObject({ kind: 'classify', finals: 1 });
       turn.detected('whisper', 2000, 'not-a-question', (c as any).turn, 1, 0);
       return turn;
     };
     // main.ts:2266-2278: a dup returns before liveClaim/detected
     const feed = (d: ChipDeduper, turn: ReturnType<typeof declined>, claim: string) => {
       if (d.answeredDuplicate({ question: claim, source: 'live' })) return 'dropped';
       turn.liveClaim(claim, 3000);
       return turn.detected('live', 3000, undefined, undefined, undefined, undefined, claim);
     };
     const n1 = build(['What is a database index for?', "What's the downside?", 'When would you use a message queue?']); n1.at(80_000);
     expect(feed(n1.d, declined('The downside of a message queue is one more hop.'), 'What is the downside (of a message queue)?')).toMatchObject({ outcome: 'revived' });
     const t1 = build(T1_RING, {}, T1_AT); t1.at(46_000);
     expect(feed(t1.d, declined('Database indexes have a downside on writes.'), T1_CLAIM)).toBe('dropped');
     const t1off = build(T1_RING, { paraphraseEcho: false }, T1_AT); t1off.at(46_000);   // calibration: without the rule the same claim revives
     expect(feed(t1off.d, declined('Database indexes have a downside on writes.'), T1_CLAIM)).toMatchObject({ outcome: 'revived' });
   });
   ```

   If the N1 half does not revive, the spec's T8 premise is false. Report it. Do not loosen the test.

2. **The main.ts wiring is unpinned.** If someone reverts `main.ts:994` to `new ChipDeduper()`, the rule stays ON by default and every test stays green, but the `NATIVELY_LATE_ECHO_PARAPHRASE=0` rollback silently stops working.

   Add a source pin to `turnFeed.latEcho.test.ts`, the same pattern as `interviewerTurn.revive.test.ts` "main.ts wiring":

   ```ts
   const src = fs.readFileSync(path.resolve(__dirname, '../main.ts'), 'utf8');
   expect(src).toContain('new ChipDeduper({ paraphraseEcho: lateEchoParaphraseEnabled() })');
   expect(src).toContain('console.log(describeLateEchoParaphraseAtStartup())');
   expect(src).toContain("dup.reason === 'stale-mark' && staleDrop(");
   ```

   The third line also pins T6 by construction.

3. **A failed answer becomes the next entry's predecessor.** At `ChipDeduper.ts:~357`, `unmarkAnswered` removes the entry from the ring but leaves `lastAnsweredText`/`lastAnsweredId` pointing at it. The next answered question then gets `prevText` = a question that was never answered. That widens P, which loosens the guard: the unsafe direction, and not "the question answered just before A" as §3 defines it.

   Fix, in `unmarkAnswered` after the ring filter:

   ```ts
   if (id === this.lastAnsweredId) { const last = this.ring[this.ring.length - 1]; this.lastAnsweredText = last?.text; this.lastAnsweredId = last?.id; }
   ```

   Add a test: answer "What is a database index for?"; admit and mark "What is a message queue?", then unmark it; answer "What's the downside?"; then claim N1 "What is the downside (of a message queue)?" at +80 s. Expect `null`. Watch it fail first: today P = the message-queue question, so the claim drops.

   Low frequency (a failed answer immediately before a generic follow-up), but it is a spec deviation.

4. **T6 is possibly vacuous.** `interviewerTurn.paraphraseReplay.test.ts` asserts `on.rescued === off.rescued` on D. If D has no declined turn when the drop happens, both are 0 and the check proves nothing. Finding 2's third pin closes this by construction. Otherwise, also assert `off.rescued` ≥ 0 together with a declined turn present at the drop clock, or drop the "T6" label.

5. **Note (no code change).** G1 and G2 are `skipIf` when the run folders are absent. The default path in a worktree is absent, so a plain `vitest` run skips the only replay gates silently. The pass record must state that they ran with `NATIVELY_RUNS_DIR` set (the report says 2,499 claims, 611/615, exactly the 2 pinned; G2 D removed only fromLive).

6. **Note.** T3 uses a synthetic unrelated ring, not each case's recorded ring of 3 (spec §5). The 12 real saves are covered only by G1 (finding 5). This is acceptable given G1, but say so in the pass record.

7. **Note, residual to name in §7.** `wordsMatch` is a two-way prefix test, so a 4-letter bracket word matches longer answered words ("data" ~ "database", "test" ~ "testing"). The `squash` substring escape on Ta ⊆ Tf comes from the re-check. Both are unmeasured; neither occurs in the data.

## Not shown

- I ran none of the tests or replays. Pass counts (24 unit, 839 suite, G1/G2) and the mutant calibrations are the implementer's.
- The T8 test above is unrun: the revive scoring (REVIVE_FIT 0.5, shared ≥ 2) was read from `interviewerTurn.ts:425-432`, not executed.
- No live app run. The flag reaching the process and the startup line are checked by source reading only.
