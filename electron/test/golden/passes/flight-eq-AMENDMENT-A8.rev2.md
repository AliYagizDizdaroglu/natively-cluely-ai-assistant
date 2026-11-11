# Amendment A8, revision 2: the A8-REV1-RECHECK fixes, the user's 10-28 ruling, and the re-fly re-pinned (pre-data)

Written **2026-10-28 00:44 TST by `date`** (Opus, author, no dialogue; rulings final; a separate fresh Opus re-checks).
No datum of the A8 replay or the re-fly exists. `AMENDMENT-A8.rev1.md` stays on disk untouched as the record of what
was re-checked. **Precedence: A8.rev2 > A8.rev1 > A8 > A7 > … > A1 > the registration.** Every rev1 clause not restated
or changed here stands verbatim. Ids, counts and hashes only: the author read no captured prompt or answer text. MAIN
was read through the shared git object store (`git log/diff/grep/rev-parse` on the branch ref) and by one grep of the
flown hour's `natively_debug.log` for its Live-mode lines (A8r2.4); no model or API was called.

## A8r2.0 The rulings this revision applies

**`USER-RULING-A8.txt`** (now sha256 `09bea14ea6b2023189250fdd0b4add53e994fc9864863e60442749af9ec3aba3`; rev1 quoted
`b7a8376a…`, the file gained line 4), its new line verbatim:

> USER RULING, 2026-10-28 ~00:35 local ("lets proceed on what you recommended"): re-fly with the router OFF
> (NATIVELY_LIVE_ROUTER=0, as A8 rev1 pins it); R1 (no new wrong) judged on all 8 repeats (not reps 1-5).

Applied: **(a)** the router pin `NATIVELY_LIVE_ROUTER=0` is the user's ruling, no longer the author's choice (closes
N2, A8r2.3); **(b)** R1 stays rev1's per-cell `F ≤ B` on all 8 front repeats; the recheck's reps-1–5 loosening is
declined by the user, so R1, its prices and the F6 table stand as in rev1 (A8r2.2).

## A8r2.1 Recheck findings: where each is closed

| finding | closed by | where |
|---|---|---|
| **N1** (blocking) R2/R3 fixed numbers vs "formulas on the complete-pair count" | R2, R3 (and R4, R1) restated as formulas on n; k11–k13 | A8r2.2 |
| **N2** (blocking) router value not ruled | the user's 10-28 ruling: OFF; the router-ON clauses are not needed | A8r2.0, A8r2.3 |
| N3 Live-mode pin could become post-data | read now: the flown hour ran `auto`; pinned `auto` with a log check | A8r2.4 |
| **N4** no rule against other lite callers during the sitting; 429 unclassified; 20-call margin | a dedicated quota day, a refusing start read, two mid-sitting re-reads, 429 = hole, A8.5's "no other lite run" restated | A8r2.5 |
| N5 k7 vs precheck; leg or whole re-run | one line each | A8r2.2 |
| N6 what 8 reps buy | one line | A8r2.2 |
| N7 back leg 3 reps is the author's reading | one line | A8r2.2 |
| N8 combined-park table assumes independence | wording | A8r2.2 |
| "Not shown": Live-routed G items may leave no captured block prompt | moot under router OFF (every G item takes the pipeline path); not verified, not needed | A8r2.3 |
| "Not shown": R3 7.5 % and R4 prices not re-derived | not fixed here (no new computation; one line why): `falsefail-a8` recomputes every price from `RESULT-front-back.txt` before the sitting and prints them; the bars do not move with the figures (rev1 A8r.3) | — |
| "Not shown": MAIN working-tree cleanliness; guard calibrations unrun | not fixed here (one line why): both are arming-time checks of the built guard (rev1 A8r.5), not text this amendment can settle | — |

## A8r2.2 Bars as formulas (replaces rev1 A8r.3's R1–R4 bullets as to thresholds; prices, calibrations and rows stand)

A **complete pair** for a bar = both of its arms hold a record without `transientError` for the same (entry, rep)
(F and B for R1–R3, F and N for R4). Each bar's n is ITS OWN complete-pair count, after the same-day fill;
`a8-decide` prints each n and each computed line beside the reading. Nothing below is chosen after the data.

- **R1 — no new wrong, all 8 front reps (user ruling 10-28) and 3 back reps:** per cell (front S′, front T, back S′,
  back T), consensus-wrong **F ≤ B** on that cell's complete pairs, no netting. Count-free; nominal cells 104 / 40 /
  27 / 9. Prices as rev1 (15.4 / 26.8 / 47.5 % at 0.1 / 0.2 / 0.5 %).
- **R2 — no rise in off-topic, front, n complete F–B pairs (nominal 144): F − B ≥ +4 = FAIL; ≤ +3 = PASS, at every
  n ≤ 144.** The line does not scale: fewer pairs only make +4 stricter (a smaller sample reaches +4 less often under
  no effect), never looser.
- **R3 — keeps the block's wins, front S′, n complete pairs (nominal 104): PASS if F − B ≥ −ceil(5n/65); FAIL if
  F − B ≤ −ceil(10n/65); between = INCONCLUSIVE.** At n = 104: −8 / −16 (= rev1). A8's −5/−10 of 65, scaled.
- **R4 — the gain, front S, n complete F–N pairs (nominal 72): PASS if F − N ≥ ceil(0.20n); FAIL if F − N ≤
  max(floor(0.05n), ceil(n/21)); between = INCONCLUSIVE.** At n = 72: +15 / +4 (= rev1).
- **New known answers for `a8-decide`** (added to rev1's k1–k10): **(k11)** R3 at n = 98 → lines −8 / −16 (ceil 7.54,
  ceil 15.08); −8 → PASS, −16 → FAIL. **(k12)** R3 at n = 91 → −7 / −14; −7 → PASS, −8 → INCONCLUSIVE. **(k13)** R2 at
  n = 130, +4 → FAIL, +3 → PASS. **(k14)** R4 at n = 64 → +13 / +4 (max(3, ceil 3.05 = 4)).
- **N5:** k7 models a VOID condition found AFTER grading (a later-found condition); a `--precheck` VOID stops the sitting
  before any blind file exists (k8) and never reaches grading. **A precheck VOID re-runs the WHOLE sitting** (one quota
  day, one builder run), never one leg, as rev1's one re-run, under the same conditions.
- **N6 — what 8 reps buy:** at a flat false-park rate (~23–60 %), 8 reps buy more power to catch a REAL harm on R1
  (more answers per cell) and R3 (tighter F − B), which is a safety bar's purpose; they were not bought to lower the
  park rate.
- **N7 — back leg 3 reps:** the author's reading of ruling 2 (the ruling names "the replay's repeats"; the front leg
  carries every gating bar except R1's back cells); the user's 10-28 "proceed on what you recommended" left it
  standing; the user may override before the first replay call.
- **N8 — the F6 table (rev1) reads "approximately, bars treated as independent";** R1's wrong and R2's off-topic share
  `on_topic = 0`, so they are positively correlated and the combined figures (23.3 / 36.9 / 59.7 %) are an **upper
  estimate**.

## A8r2.3 The re-fly's tree, re-pinned (replaces rev1 A8r.5's first paragraph and its "Verified" paragraph's pin)

**MAIN moved** (read 2026-10-28 00:43): `fix/coding-style-suffix-all-gemini` HEAD **`347fcd422e0bde25bf4eb1077175ed943a014de7`**,
two commits after rev1's `20e43a8c` (which is its ancestor): `cb8a3194` "fix(router): evict undispatched turns by age
so the turn map stays bounded" and `347fcd42` "test(router): pin the in-flight guard and the just-created-turn guard in
evict" (committer dates 2026-10-27 08:17 / 08:23 +0300, first seen by this amendment on 10-28; the recheck, written
08:14, saw none). `git diff --stat 20e43a8c 347fcd42`: **`electron/services/routerArbiter.ts` (+7 −3) and
`routerArbiter.test.ts` (+60) only.**

**Can it affect the re-fly with the router OFF? No — verified read-only at 347fcd42:**
- The change is confined to `RouterArbiter.turn()` (now calls `evict(t)`) and `evict()` (also drops never-dispatched
  turns, never the turn just created).
- `this.turn()` is reached only from `turnOpened`, `turnClosed` and `turnDispatched`, each of which returns first on
  `if (!this.deps.enabled) return;` (lines 78, 83, 105); `evict()`'s other caller sits in the line-writing path reached
  only through those. `main.ts:2645-2646` builds the arbiter with `enabled: this.routerEnabled`, and `main.ts:949`
  makes that `false` under `NATIVELY_LIVE_ROUTER=0`.
- With `enabled` false the turn list stays empty: `forward()` passes every event straight through (lines 319-322, the
  same code before and after), and `pipelineDecided()` returns `true` for every id (no record), as before.
- `main.ts`, `earlierQuestion.ts` and every file rev1 names as byte-unchanged are unchanged (same blob ids at both
  commits, e.g. `main.ts` `653d961a`, `earlierQuestion.ts` `290cdb9e`; sha256 of `earlierQuestion.ts` stays A8's pin).
- Residual: the built `routerArbiter.js` differs, so a dist-wide hash would differ; no proof of this hour pins that
  file's hash (rev1's dist proofs pin `earlierQuestion.js`).

**The tree (ruling 2, re-pinned):** MAIN at **`347fcd42`** + the A8.1 framing build commit, plus commits that touch only
`electron/test/golden/passes/`. The registered HEAD is the last of those. **The tree-delta guard now reads `git diff
--name-only 347fcd42..HEAD`** with rev1's allow-list unchanged (A8.1's files and `passes/`); anything else → `GUARD
FAILED` (calibration as rev1: a stub commit touching `electron/main.ts` → FAILED; add one case: a stub touching
`routerArbiter.ts` → FAILED, since after this pin the router file is no longer in the delta). If MAIN gains any other
code commit before the build lands, the build is cut on a branch at `347fcd42` and THAT branch flies; the guard pins
it. Rev1's "every answer-path default changed since 56bda9eb" table stands (the two new commits add no default).

**Router (N2, closed by the user's ruling):** `NATIVELY_LIVE_ROUTER=0`, guard exactly `0` (unset → FAILED), built
`main.js` carries `[Router] flag`, app log must read `[Router] flag NATIVELY_LIVE_ROUTER=off`, else VOID — rev1's row,
now ruled. Under OFF no G item is routed to Live, so the recheck's router-ON clause (a G item answered by Live: VOID,
INCOMPLETE or reported) is not needed and is not written. A8r.8's residual stands: OFF is not the daily app's
configuration (router ON since 10-18); a re-fly PASS means "the pipeline path with the block works", not "the app as
used daily works".

## A8r2.4 Live mode (N3; replaces rev1 A8r.5 row 2's "must equal the flown hour's … the user rules")

**Read now:** the flown hour's log (`MAIN\electron\test\golden\interview60.runs\2026-10-06T01-12-56-eq\natively_debug.log`,
grep for Live-mode lines only) carries `[Init] NATIVELY_LIVE_MODE=auto` once, `[CredentialsManager] Live Mode set to:
auto` once and `[Main] Live Mode → auto` once. The seed comes from the harness: `interview60.run.mjs` passes
`NATIVELY_LIVE_MODE: 'auto'` (56bda9eb l. 280; 347fcd42 l. 292), and today's default is also `auto` (rev1 row 2).
**Pin: `auto`.** The re-flight note's checks: `run.mjs` at the registered HEAD still passes `NATIVELY_LIVE_MODE: 'auto'`
(guard, calibrated on a stub with `'off'` → FAILED), and the app log before the run window carries `[Init]
NATIVELY_LIVE_MODE=auto`, else VOID (rule 1). The persisted `defaultModel` is still recorded (rev1).

## A8r2.5 Quota: a dedicated day and a refusing ledger (N4; replaces rev1 A8r.6's F13 bullet and "When")

**The day.** The replay runs on a lite quota day (10:00 → 10:00 local) **on which nothing else calls
`gemini-3.5-flash-lite`**. The 2026-10-29 07:00 checkpoint flight spends quota day **10-28** (it runs before the 10:00
reset), so the **earliest replay quota day is 10-29, from 10:15 local**, and still **not before the user says go for
the sitting** (ruling 2; the go is quoted with its time in the runner's log). If any call of that checkpoint flight
(its arms, twins or graders' model calls included) is stamped at or after 10-29 10:00 local, it has spent quota day
10-29 and the replay moves to the next free quota day. The re-fly is never on the replay's quota day (rev1).

**A8.5's clause, restated so it stands:** the user confirms, on the day, that no other lite run (app session, smoke,
probe, flight, replay, other Claude session) is scheduled or running on this quota day. **From the start read to the
last call, no other caller uses `gemini-3.5-flash-lite` or `gemini-3.1-flash-lite` on this key: the app is not run,
and the user is told so.**

**The start read refuses** (the runner exits before its first call, `GUARD FAILED: quota`) unless
`quota-ledger-today.mjs`'s `LEDGER-SUMMARY` line, taken at the start and quoted with its clock time, reads:
- `used35=0` — **any 3.5-lite request already logged on this quota day → refuse** (the sitting moves whole);
- `extra=0`, passed explicitly (`--extra-requests 0`; the operator attests no script-run lite call since the reset;
  `extra=unset` → refuse);
- `complete=yes` (a rotated-away start of day → refuse);
- `used31 + extra ≤ 370` (≥ 130 left on 3.1-lite);
- section 2 lists no file written since the reset that could hold model calls, other than files this sitting itself
  wrote before its first call (named in the runner's log); any other hit → refuse.
The guard is calibrated before use on stub trees (`--main`, `--now`): `used35=1` → FAILED; `extra=unset` → FAILED;
`complete=no` → FAILED; a clean day → OK.

**Mid-sitting re-reads.** The runner re-reads the ledger **after the front leg's last call** and **before the back leg's
first call**, and prints both summaries. The replay's own calls are script calls and never appear in an app log, so
both reads must still show `used35=0` and the start's `used31`. A rise means another caller during the sitting: it is
printed and named in the result note; it does not void the arms by itself (they share model, level and day). The back
leg starts only if `500 − used31 − (3.1 calls this sitting has made) ≥ 130`; else the sitting stops and is INCOMPLETE
(remedy: rev1's one re-run, whole sitting, if no verdict is opened).

**A 429 / `RESOURCE_EXHAUSTED`** is a hole (`transientError`), not a model-stage invalidity. On the first one for a
model the runner stops calling that model for the rest of the day (no hammering); the remaining calls of that leg are
holes; rev1's same-day fill applies only while the model has not returned `RESOURCE_EXHAUSTED`; otherwise the ladder's
INCOMPLETE and its one re-run apply.

**The margin.** Runner caps stay **480 on 3.5-lite and 130 on 3.1-lite** (432 + 48 retries; 108 + 22). With `used35=0`
required at the start and no other caller allowed during the sitting, the 20 calls under 500 are no longer a margin
against other callers' use; they cover only requests the ledger cannot see (a non-hedge stream from an app nobody
should be running; a 503 or stall that the provider counts). Any 429 the runner sees before its own cap is that
margin failing, and is handled as a hole as above.

## A8r2.6 Residual risk (adds to rev1 A8r.8)

- **The ledger counts only marked app requests;** typed chat or a hedge-off stream from a running app, and any script
  outside the scanned folders, stay invisible. The rule against other callers rests on the user being told and on the
  mid-sitting re-reads, which cannot see those either.
- **Re-pin to 347fcd42:** proven inert under router OFF by reading the code paths (A8r2.3), not by running the app;
  the built `routerArbiter.js` differs from 20e43a8c's.
- **Not verified here:** the new guard checks' calibrations (built with the A8 tools); whether the checkpoint flight
  of 10-29 ends before 10:00 local; R3's and R4's prices (recomputed by `falsefail-a8` before the sitting).

## Hashes as read (sha256, 2026-10-28 00:43 TST)

- `USER-RULING-A8.txt` `09bea14ea6b2023189250fdd0b4add53e994fc9864863e60442749af9ec3aba3` (4 lines; rev1 read `b7a8376a…`, 3 lines)
- `AMENDMENT-A8.rev1.md` `36873da7b426b9663c1a86bcb5509f50494ad8ee08c190fbd233097b54ee4f5e` (untouched)
- `A8-REV1-RECHECK.md` `b2931bad7a42727abbcc09f44e449d391ec299735955c437757d829e2f2d8afa`
- `AMENDMENT-A8.md` `d32ca341…ede1eb`, `A8-RECHECK.md` `b4e93c43…6ff6c7` (as rev1)
- `PREREGISTER-flight-eq.md` `9ca3149bfb5ed44bff9f7d7c81e6203c15d9fe1b6442b47210ccfb59e2d14f44` (unchanged)
- `S2Q05F-DIAGNOSIS-2026-10-26.md` `423ccfe1…0c201`, `RESULT-flight-eq.md` `e71fc8a018dc…` (as rev1)
- MAIN branch HEAD **`347fcd422e0bde25bf4eb1077175ed943a014de7`** (was `20e43a8c0eee632f20978ecc29d020db12a7cf4b`); flown tree `56bda9eb`
- git blobs equal at 20e43a8c and 347fcd42: `electron/main.ts` `653d961a72b1…`, `electron/llm/earlierQuestion.ts` `290cdb9e1c22…`

## Change log (A8.rev1 → A8.rev2)

| # | where | change | source |
|---|---|---|---|
| 1 | A8r.3 → A8r2.2 | R2 +4 FAIL / +3 PASS at every n ≤ 144; R3 −ceil(5n/65) / −ceil(10n/65); R4 and R1 stated on their own complete-pair n; k11–k14 | N1 (blocking) |
| 2 | A8r.5 row 1 → A8r2.0, A8r2.3 | router OFF now the user's ruling (10-28 00:35, verbatim, new ruling sha); router-ON clause not needed | N2 (blocking), ruling 10-28 |
| 3 | A8r.3 R1 | R1 judged on all 8 reps; reps-1–5 option declined by the user; prices and F6 table unchanged | ruling 10-28 |
| 4 | A8r.5 → A8r2.3 | re-fly pin 20e43a8c → 347fcd42; tree-delta guard re-based, one calibration case added; the router-arbiter change shown inert under router OFF | MAIN moved; controller |
| 5 | A8r.5 row 2 → A8r2.4 | Live mode read now from the flown log (`auto`), pinned `auto` with a harness and log check | N3 |
| 6 | A8r.6 → A8r2.5 | dedicated quota day (earliest 10-29 10:15, after the 10-28-day checkpoint flight); start read refuses on `used35>0`, `extra` unset/non-zero, `complete=no`, foreign pass files; two mid-sitting re-reads; back-leg start condition; 429 = hole, stop calling; A8.5's "no other lite run" restated; the 20-call margin re-scoped | N4 |
| 7 | A8r.4 → A8r2.2 | k7 = a VOID found after grading; a precheck VOID re-runs the whole sitting | N5 |
| 8 | A8r.3 Read → A8r2.2 | what 8 reps buy: power against a real harm on R1/R3 | N6 |
| 9 | A8r.2 → A8r2.2 | back leg 3 reps marked as the author's reading, user may override | N7 |
| 10 | A8r.3 F6 → A8r2.2 | combined park figures "approximately, an upper estimate" (R1/R2 overlap) | N8 |
| 11 | A8r2.1 | recheck "not shown" items: Live-routed G moot under OFF; R3/R4 prices and arming checks not fixed here, one line why each | recheck "Not shown" |
| 12 | A8r2.6, hashes | residuals added; hashes re-read | this revision |
