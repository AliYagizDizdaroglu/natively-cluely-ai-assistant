# Amendment A8, revision 3: the A8-REV2-CHECK minor edits, and MAIN's move to 8e82d225 recorded (pre-data)

Written **2026-10-29 21:55 TST by `date`** (Opus, author, no dialogue). No datum of the A8 replay or the re-fly exists.
`AMENDMENT-A8.rev2.md` stays on disk untouched as the record of what was checked. **Precedence: A8.rev3 > A8.rev2 >
A8.rev1 > A8 > A7 > … > A1 > the registration.** Every rev2 clause not restated or changed here stands verbatim. This
revision folds in exactly the four MINOR findings of `A8-REV2-CHECK.md` (verdict READY; "they can be made without
another re-check"), as the check proposes, and records two facts read now. **No bar, price, count or rule changes.**
Ids, counts and hashes only: the author read no captured prompt or answer text and no `.env`; no model or API was
called. MAIN was read through the shared git object store (commands in A8r3.5).

## A8r3.1 R2's rationale (finding 1; replaces the second sentence of rev2 A8r2.2's R2 bullet)

The rule is unchanged: **R2 — no rise in off-topic, front, n complete F–B pairs (nominal 144): F − B ≥ +4 = FAIL;
≤ +3 = PASS, at every n ≤ 144.**

Rev2's "The line does not scale: fewer pairs only make +4 stricter (a smaller sample reaches +4 less often under no
effect), never looser." is replaced by:

> The line is fixed and does not scale; fewer pairs make +4 slightly harder to reach, with no effect and under a real
> rise alike (a small loss of power), and n stays near 144 because holes beyond the rule are INCOMPLETE.

## A8r3.2 The 120 s stop before the reset (finding 2; added to rev2 A8r2.5 "The day")

Rev1's clause, dropped by rev2's replacement of "When", is restated in "The day": **the runner makes no call later than
120 s before the next 10:00 local reset (06:58 UTC); a call it cannot start in time is a hole (`transientError`).**
Rev1's ladder 2 (a leg straddling a reset is VOID) stands unchanged.

**Earliest quota day (rev2's date, restated, not moved):** the replay runs on the first quota day on which `used35=0`
at the start read and the user says go, and never before rev2's earliest (quota day 10-29, from 10:15 local). No later
date is named here.

## A8r3.3 The start read and the mid-sitting re-reads (finding 3; edits two lines of rev2 A8r2.5)

- Start-read bullet **`used31 + extra ≤ 370` (≥ 130 left on 3.1-lite)** becomes **`used31 ≤ 370` (extra already
  included in used31) (≥ 130 left on 3.1-lite)**. Reason: `quota-ledger-today.mjs` l. 141 computes
  `used31 = sent[M31] + extra` (the check's reading); at the required `extra=0` the two texts give the same answer.
- Mid-sitting re-reads: "both reads must still show `used35=0` and the start's `used31`" becomes **"both reads are
  expected to show `used35=0` and the start's `used31`."** The consequence stands as rev2 wrote it: a rise is printed
  and named in the result note; it does not void the arms by itself. The back-leg start condition and the 429 rule are
  unchanged.

## A8r3.4 N7, the back leg's 3 reps (finding 4; replaces rev2 A8r2.2's N7 bullet)

- **N7 — back leg 3 reps:** the author's reading of ruling 2 (the ruling names "the replay's repeats"; the front leg
  carries every gating bar except R1's back cells). **Recorded in the controller ledger
  (`sp\overnight-1020\LEDGER.md`, entry 2026-10-28 09:30):** on 2026-10-28 ~09:30 local the user replied "Do as
  recommended, we can postpone the flight" to a message that named the A8 replay go with the drafted 3.1-lite back leg
  of 3 reps as overridable (`USER-RULING-A8.txt` line 5 records the same exchange as the controller's reading). The
  user may override before the first replay call; **the runner's log still quotes the user's go for the sitting, with
  its time, before the first call.**

## A8r3.5 Facts read now (no rule changes)

**MAIN moved again.** Read 2026-10-29 21:55 TST from the whole-turn worktree
(`C:\Users\sotka\OneDrive\Masaüstü\natively-cluely-ai-assistant\.claude\worktrees\whole-turn`):
- `git rev-parse fix/coding-style-suffix-all-gemini` → **`8e82d2251646b2e3dd2fbf22bb1831b8bfac9232`**.
- `git log --oneline 347fcd42..fix/coding-style-suffix-all-gemini` → two commits: `a162fb17` "fix(turn): a declined
  turn stays parked so a matching later question verdict revives it" and `8e82d225` "fix(turn): review fixes for turn
  revive: …" (committer date 2026-10-28 20:47 +0300). This is the turn-revive change, flag `NATIVELY_TURN_REVIVE`
  **OFF by default**.
- `git merge-base --is-ancestor 347fcd42 8e82d225` → true (347fcd42 is an ancestor).
- `git diff --stat 347fcd42 8e82d225` → 7 files: `electron/main.ts` (13 lines), `electron/services/interviewerTurn.ts`,
  `interviewerTurn.logReplay.ts`, `interviewerTurn.revive.test.ts`, `interviewerTurn.reviveReplay.test.ts`, and the
  fixtures `turn-revive-RE14.json`, `turn-revive-RH19.json` (739 insertions, 8 deletions).
- **No file the replay reads changed:** `git diff --stat 347fcd42 8e82d225 -- electron/llm/earlierQuestion.ts
  electron/llm/earlierQuestionGate.ts electron/test/golden/earlierQuestionArm.mjs electron/llm/verbalStreamFilter.ts
  electron/test/golden/interview60.answers.mjs` → empty; `git diff --name-only 347fcd42 8e82d225 | grep -cE
  "earlierQuestion|verbalStreamFilter|interview60.answers"` → `0` (paths taken from `git ls-tree -r --name-only
  8e82d225`; the same `--stat` form lists the 7 files above, so it does report a change when one exists).

**Rev2's rule already covers it:** MAIN gained code commits before the A8.1 build landed, so the re-fly build is cut
on a branch at **`347fcd42`** and that branch flies; the tree-delta guard (`git diff --name-only 347fcd42..HEAD`, rev1's
allow-list) pins it, and `main.ts`/`interviewerTurn.ts` from 8e82d225 are not in the flown tree (A8r2.3, unchanged).
The replay is a script over captured prompts and reads only the files listed above.

**Read in the controller ledger (no rule follows):** its 2026-10-29 21:55 entry notes the 10-29 10:15 slot passed with
quota day 10-29 so far at `used35=0 used31=0 complete=yes`. The earliest-day rule of A8r3.2 decides the sitting.

## Hashes as read (sha256, 2026-10-29 21:55 TST)

- `AMENDMENT-A8.rev2.md` `32ac9e7cb0caa018fee611dc3d18fbd6926de8f0961b24a4dd73b5e65570e6ef` (untouched; = the check's `32ac9e7c…e6ef`)
- `A8-REV2-CHECK.md` `5abe8904581b696a9ea986b2f2bfb48c20621d50643d71ea0e5256de0b838cc3`
- `USER-RULING-A8.txt` `45effd3c8483b61e2ef8ceada14ccc5f69d89b58d3b9ef238630187fac844cfc` (5 lines; rev2 read `09bea14e…3aba3`, 4 lines; the file gained line 5, the 10-28 ~09:30 exchange)
- `AMENDMENT-A8.rev1.md` `36873da7b426b9663c1a86bcb5509f50494ad8ee08c190fbd233097b54ee4f5e` (as rev2)
- `PREREGISTER-flight-eq.md` `9ca3149bfb5ed44bff9f7d7c81e6203c15d9fe1b6442b47210ccfb59e2d14f44` (unchanged)
- `sp\overnight-1020\LEDGER.md` `90960e2ddefdc4319ef334f428030fe6a69cadcab2e94fb0f403564f87d21198` (a live file; this hash is the state read)
- MAIN branch HEAD **`8e82d2251646b2e3dd2fbf22bb1831b8bfac9232`** (rev2 read `347fcd422e0bde25bf4eb1077175ed943a014de7`, the re-fly pin, unchanged)

## Change log (A8.rev2 → A8.rev3)

| # | where | change | source |
|---|---|---|---|
| 1 | A8r2.2 R2 → A8r3.1 | rationale sentence replaced (fixed line; small loss of power under no effect and a real rise alike; n near 144); the rule +4 FAIL / +3 PASS at every n ≤ 144 unchanged | check finding 1 |
| 2 | A8r2.5 "The day" → A8r3.2 | rev1's stop restated: no call later than 120 s before the next 10:00 local (06:58 UTC); a call not startable in time is a hole; earliest day restated as "first quota day with `used35=0` at the start read and the user's go", no date beyond rev2's | check finding 2 |
| 3 | A8r2.5 start read, re-reads → A8r3.3 | `used31 + extra ≤ 370` → `used31 ≤ 370` (extra already included); "must still show" → "are expected to show" (a rise printed and named, does not void) | check finding 3 |
| 4 | A8r2.2 N7 → A8r3.4 | "left it standing" replaced by the ledger's 2026-10-28 ~09:30 record; the runner's log still quotes the go with its time before the first call | check finding 4 |
| 5 | A8r3.5 | MAIN 347fcd42 → 8e82d225 (turn revive, flag OFF) recorded; replay-read files shown unchanged; rev2's branch-at-347fcd42 rule covers the re-fly | read now |
| 6 | hashes | inputs re-read | this revision |
