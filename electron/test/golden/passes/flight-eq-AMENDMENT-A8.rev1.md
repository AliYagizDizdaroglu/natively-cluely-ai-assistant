# Amendment A8, revision 1: the A8-RECHECK fixes and the user's 03:10 ruling (pre-data)

Written **2026-10-27 03:36 TST by `date`** (Opus, author, no dialogue; a separate fresh Opus re-checks). No datum of
the A8 replay or the re-fly exists. `AMENDMENT-A8.md` stays on disk untouched as the record of what was reviewed.
**Precedence: A8.rev1 > A8 > A7 > … > A1 > the registration.** Every A8 clause not restated or changed here stands
verbatim (A8.1's FRAMING text, place, pin and tests; A8.2's material, arms, builder and T/S′/S split; A8.4's
"replay PASS → build → ONE re-fly", "replay FAIL or INCONCLUSIVE → PARKED"). Ids, counts and hashes only: the author
read no captured prompt or answer text. Read-only checks of MAIN were done through the shared git object store
(`git log/diff/show/grep` on the branch ref); MAIN's working tree was not inspected beyond one file hash (A8r.5).

## A8r.0 The rulings this revision applies, and two items already closed

**`USER-RULING-A8.txt`** (sha256 `b7a8376a709bd310a17abcfc8360a6d220167cc7bd577278943c313777d12817`), verbatim:
1. 2026-10-26 ~23:10: "B for item 3, and re-run the smoke tomorrow morning 7 am" (option B: the framing line, its own
   pre-registered replay first, then the ONE re-fly with the framing line).
2. 2026-10-27 ~03:10, via the question dialog: re-fly code version = "Today's MAIN, pinned (Recommended)"; replay
   repeats = "8 repeats (Recommended)"; A8 replay calls wait until the user is back ("probe on your initiative before
   committing deep").

**This ruling, in writing, is what licenses a changed treatment (the A8 block) under the registration's one re-fly
(§5 item 4)**, and it is the written ruling F3's option (b) requires for flying on a newer MAIN (A8r.5).

**F7 (closed):** the ruling is saved verbatim with its time (above). **F8 (closed):** `S2Q05F-DIAGNOSIS-2026-10-26.md`
carries a dated CORRECTION (2026-10-27 ~00:10, sha256 `423ccfe1…0c201`). A8's "Why" is corrected accordingly: the same
parent block read **0/5 (s50m), 3/5 (s50l), 0/5 (flight-eq)** acceptable on the front leg (no-block 0/5, 1/5, 4/5). The
item is unstable under the block, not deterministically broken; the flight-eq hour's 0/5 vs 4/5 is one reading. The
framing is still motivated by that hour's diagnosed failure mode (a stated cap ignored), and T stays report-only.

## A8r.1 Changes to A8.1 (the build), minors F9, F12, F14b

- **F12:** the regenerated parity fixtures are written to a NEW folder `E\A8\parity\`; the parity test's DIR points
  there; `F\R\` and its MANIFEST stay byte-unchanged (their shas are re-read and printed before and after the build).
- **F14b:** if the replay PASSES but the build fails its seam test, a mutation case or the Opus review, nothing flies
  until it passes; any change to FRAMING's text, place or separator = a new amendment AND a new replay (A8.1, kept).
- **F9 (wording not changed, one line why):** the conditional variant is equally untested and would need a new sha,
  length and range; the presupposition risk is measured instead: **D's F − B (D1 + D3, 32 front pairs) is printed as
  its own row beside R3**, and R2 gates off-topic. Reported, never gating.

## A8r.2 Changes to A8.2 (the replay): 8 repeats on the front leg, and what the material really is

**Legs and reps (user ruling 2):**
- **Front: 3.5-lite HIGH, 8 reps, 18 entries × 3 arms = 432 calls** (was 5 reps, 270).
- **Back: 3.1-lite LOW, 3 reps, 12 roster entries × 3 arms = 108 calls** (unchanged; the ruling names the replay's
  repeats and the front leg carries every gating bar except R1's back cells).
- Pairs: front all 144; **S′ 104**; **T 40**; **S 72**; D 32; the eq source's 4 entries 32. Back: 36 (S′ 27, T 9).
- The runner's rotation through the 6 arm orders by (entryIndex + rep) mod 6 is unchanged; with 8 reps each entry sees
  6 orders once and 2 orders twice (printed).

**F5 — independence, stated honestly.** S′ is **11 distinct prompts over 3 follow-up questions** (S1Q04F, S1Q06F,
S2Q08F), not 13 independent entries: D1 and D3 are byte-identical in s50m and s50l (userA and userB; also equal to the
rejected s50k's); D1/D3 reuse S1Q06F's/S2Q08F's follow-up text; each question has only 2 distinct blocks across the
3 sources; eq S2Q08F shares its block and tail with s50l S2Q08F. R3 and R4 therefore rest on 3 items. `falsefail-a8`
treats D1 and D3 as one entry each with 16 front pairs (two sources pooled), and prints the item-level spread (A8r.3).
A8.6's "13 entries from 3 sources" is replaced by this paragraph.

**Grading (counts change, form unchanged):** each blind file still holds ALL arms and reps of its own entries:
**12 roster files of 33** (front 24 + back 9) and **6 D files of 24** (one per D entry; was 3 files of 30).
**18 files × 2 graders = 36 graders**, plus one alias probe and one pilot. Total graded answers 540 = 12·33 + 6·24.
- **F14c:** the eq blind adapter takes `questionForGrader` from the eq run's timeline with `followup-turn-blind.mjs`'s
  chain check (l. 43–44); D entries keep the TRUE parent (`rosterId`) as today. Known answer before use: a mutated
  chain → refused.

## A8r.3 Bars for 8 reps (replace A8.3's R1–R4 numbers; formulas, definitions and "every clause printed" stand)

Prices: no effect, independent arms, per-entry rates from the replay's B/A arms (`RESULT-front-back.txt`,
`e391344890f5…`) and the G sitting (`RESULT-flight-eq.md`, `e71fc8a018dc…`), a rate of 0/5 or 5/5 clamped to
0.001/0.999. Computed 2026-10-27 03:40 by exact convolution (a throwaway script), calibrated first on A8's 5-rep
figures: R3 non-PASS 11.9 % (A8: 12.6 %, sampled), R4 F = N FAIL 87.1 % / PASS 0.3 % (A8: ≈ 87 / 0.3) reproduce.
**Two A8 prices do not reproduce exactly:** R1 at 5 reps is 11.4 / 20.6 / 39.9 % (A8: ≈ 14 / 24 / 41; the recheck's
Poisson 12 / 21 / 41) and R2 is 3.0 / 8.7 / 19.3 % (A8: 2.6 / 11.8 / 25.9). The bars never depended on them;
`falsefail-a8` recomputes every figure below before the sitting and prints them; the bars do not move with the figures.

- **R1 — no new wrong. Formula unchanged:** per cell (front S′ 104, front T 40, back S′ 27, back T 9 answers per
  arm), consensus-wrong **F ≤ B**, no netting. It is a safety bar and is not loosened for more reps, so its price rises:
  **15.4 / 26.8 / 47.5 %** at a 0.1 / 0.2 / 0.5 % wrong rate per answer (5 reps: 11.4 / 20.6 / 39.9). Observed base:
  0 consensus-wrong in 180 front + 72 back graded answers (replay + G sitting).
- **R2 — no rise in off-topic. Front, 144 pairs: F − B ≥ +4 = FAIL; ≤ +3 = PASS** (was +3 on 90; +4 keeps the price
  at or under A8's at every rate). Price at 1 / 2 / 5 % off-topic per answer: **2.0 / 6.8 / 17.0 %** (+3 would be
  6.5 / 14.1 / 24.8). *Calibration:* the framing re-answering the parent in 1 of 10 answers → F − B ≈ +14 → FAIL.
- **R3 — keeps the block's wins. Front, S′ 104 pairs: F − B ≥ −8 PASS; ≤ −16 FAIL; between INCONCLUSIVE** (A8's
  −5/−10 of 65 = −7.7 % / −15.4 % of pairs, scaled to 104). No effect: **non-PASS 7.5 %, FAIL 0.4 %** (sd 5.9).
  *Calibration (F11 recomputed):* a framing that erases the block reads ≈ **−48** on S′ at 8 reps (≈ −30 at 5 reps;
  A8's −22 counted S only) → FAIL. **Item-level spread:** a harm confined to ONE of the three questions reads, in
  expectation, −9.6 (S2Q08F), −12.8 (S1Q04F) or −25.6 (S1Q06F, with D1): two of three land between the lines, i.e.
  park as INCONCLUSIVE rather than FAIL, and the S2Q08F case only just crosses the PASS line.
- **R4 — the gain the re-fly needs. Front, S 72 pairs: F − N ≥ ceil(0.20·72) = +15 PASS; ≤ max(floor(0.05·72),
  ceil(72/21)) = max(3, 4) = +4 FAIL; between INCONCLUSIVE.** *Calibration:* F at the block's earlier rates (B − N
  ≈ +24 of 45 → mean +38.4 of 72) PASS ≈ 100 %; half that gain PASS 83.2 %, FAIL 0.1 % (5 reps: 81.8 / 1.4); no gain
  (F = N) FAIL 87.5 %, PASS < 0.1 %.
- **Reported rows added:** D's F − B (F9); the eq source's F − N on 32 pairs as the re-fly forecast against 3a's line
  (the re-fly gates 20 pairs; scale is the reader's). A8's other reported rows stand.

**F6 — the combined chance of parking a harmless framing** (F ≡ B in distribution: any of R1 FAIL, R2 FAIL, R3
non-PASS, R4 non-PASS; bars treated as independent):

| assumed rate per answer (wrong, off-topic) | R1 | R2 | R3 | R4 | **P(park), 8 reps** | 5 reps (A8 bars) |
|---|---|---|---|---|---|---|
| 0.1 %, 1 % | 15.4 % | 2.0 % | 7.5 % | ≈ 0 | **23.3 %** | 24.3 % |
| 0.2 %, 2 % | 26.8 % | 6.8 % | 7.5 % | ≈ 0 | **36.9 %** | 36.1 % |
| 0.5 %, 5 % | 47.5 % | 17.0 % | 7.5 % | ≈ 0 | **59.7 %** | 57.3 % |

**Read:** 8 reps halve R3's and R2's false-park but raise R1's, so the total is unchanged (~23–60 %, ~37 % central).
R1 dominates; it is not loosened, because "a wrong answer under the block stops the flag" (registration §5 item 1).
The wrong rate is the unknown: 0 of 252 observed answers bounds it only loosely (95 % upper ≈ 1.2 %).

**F10 (minor, a rule, not a bar):** if any replay F − N median (TTFT, words, `thoughts`) is beyond a re-fly FAIL line
(2b +150; 2c +1000; 2d +10), the controller puts it to the user before the build, quoting the median and the line.

## A8r.4 Holes, remedies and the ladder (replace A8.3's "Holes" and "Ladder", and A8.4's last line) — F1, F2

**Two stages, a gate between them.** *Model stage* = all calls and their records. *Grading stage* = blind files,
graders, verdicts. **The pre-grading check** (`a8-decide.mjs --precheck`, counts only) runs on the records before any
blind file is built: builder run id, model and thinking per record, filter-chain sha per arm, quota day and reset,
holes per (leg, rep). "**A verdict is opened**" = any verdicts file of the sitting is read by the controller or by
`a8-decide` beyond the validity checks below. Validity checks read only: file exists, parses, ids complete, the
transcript's model, memory ABSENT, audit clean — never a score.

**Model-stage remedies (before any blind file exists):**
- A record with `transientError` = a hole; its pair is incomplete. More than 1 incomplete pair in a (leg, rep) → that
  (entry, rep)'s three arms are re-called back to back, fresh tags, **the same quota day, within the retry budget**
  (A8r.6), before blind files are built. This fill is not "a re-run".
- **One re-run, at most, of any kind, per A8:** a whole sitting re-run (VOID, or holes the fill could not close) under
  A8.rev1 unchanged on the next free quota day — **allowed only while no verdict of any sitting has been opened.**
- After a verdict has been opened: **no model is ever re-called.** Excluded pairs stay excluded; bars are formulas on
  the complete-pair counts, printed with them.

**Grading-stage remedies (re-grade only, never re-call):**
- **Verdicts file missing** (a launched grader ends with a tool call but no parseable verdicts file), **grader not
  `claude-opus-5-5`** (transcript model ≠ the pin), **memory LOADED**, or **audit not clean** → that grader slot is
  re-graded by a fresh grader on the same blind file (same seed, same keys), at most **two replacements per slot**.
  A refused launch (`rate_limit`, no tool call) is not an attempt (reg. §6). Grading may span as many usage-window
  sittings as needed; the 85 % rule applies.
- **If `claude-opus-5-5` can no longer be served** (the alias probe or a launch reports the id unavailable): ALL 18
  files are graded by the model `opus` then resolves to, both slots, one model for the whole replay, named in the
  result note (the registration's §6 ruling). Allowed once; no verdict computed until every slot is valid.
- `a8-decide` refuses to compute any bar while a slot is invalid, so no bar is seen before grading is complete.

**Ladder — the first that applies (F1: FAIL above VOID, as PREREGISTER §5 items 1–2):**
1. **FAIL → PARKED** — R1 or R2 breached, R3 ≤ −16, or R4 ≤ +4, on complete pairs whose records passed the
   pre-grading check, validly graded. Read in ANY sitting that reached grading, whatever else applies to it (a hole
   elsewhere, a later-found condition, a re-grade): a wrong under the framing parks it; sampling until it passes is
   not allowed.
2. **VOID** — only model-stage conditions that make the arms invalid: a builder check failed or skipped; F/B/N not from
   one builder run; a record's model or thinking not as registered; filter-chain sha differs between arms; a leg split
   across quota days or straddling a reset. Remedy: the one re-run, if unspent and no verdict opened. A grader problem
   is never VOID (it is a re-grade).
3. **INCOMPLETE** — holes beyond the ruling after the same-day fill (remedy: the one re-run, same conditions), or a
   grader slot still invalid after its two replacements (no remedy: there is nothing left but re-calling).
4. **INCONCLUSIVE** — R3 or R4 between its lines. Treated as FAIL → PARKED (A8.4, kept).
5. **PASS** — R1–R4 all PASS, every clause printed.

**Bounded (F2c):** a **second** VOID or INCOMPLETE, of any kind, in any sitting = **PARKED**, with FAIL's
consequences (A8.4). So does a VOID or model-stage INCOMPLETE found after a verdict was opened (the precheck was
skipped or wrong), and an INCOMPLETE with no remedy (item 3). The result note names the clause that parked it.

**`a8-decide` known answers** (A8's k1–k6 stand with rev1's numbers: k4 +3 → PASS, +4 → FAIL; k6 R4 +15 → PASS,
+14 → INCONCLUSIVE, +4 → FAIL; R3 −8 → PASS, −9 → INCONCLUSIVE, −16 → FAIL), plus: **(k7)** an R1 breach in a
valid cell together with a model-stage VOID condition in the other leg → FAIL, not VOID; **(k8)** `--precheck` on a
record set with one F record on the wrong model → VOID before any blind file; **(k9)** a second VOID → PARKED;
**(k10)** a slot with an invalid grader → the tool refuses to print any bar.

## A8r.5 The re-fly's tree and its pins (F3; replaces A8.4's "Same registration … unchanged" as to the tree)

**The tree (user ruling 2, option (b) of F3):** MAIN `fix/coding-style-suffix-all-gemini` at **`20e43a8c0eee`**
(HEAD as read 2026-10-27 03:36, the "today's MAIN" of the 03:10 ruling) **+ the A8.1 framing build commit**, plus
commits that touch only `electron/test/golden/passes/` (A8.rev1, the replay's result note, the re-flight note). The
registered HEAD is the last of those. **The guard gains a tree-delta check:** `git diff --name-only 20e43a8c..HEAD`
may list only A8.1's files (`electron/llm/earlierQuestion.ts`, its tests, `electron/test/golden/earlierQuestionArm.*`,
`WhatToAnswerLLM.earlierQuestion.test.ts`, the parity test's DIR line) and `passes/`; anything else → `GUARD FAILED`
(calibrated: a stub commit touching `electron/main.ts` → FAILED). If MAIN gains any other code commit before the
build lands, the build is cut on a branch at 20e43a8c and THAT branch flies; the guard pins it.

**Verified read-only (2026-10-27 03:36):** 56bda9eb (the flown tree) is an ancestor of 20e43a8c; 66 commits,
183 files apart. **Byte-unchanged since 56bda9eb (empty `git diff`):** `electron/llm/earlierQuestion.ts` (sha256
`2c9b6266…cdd97ef`, = A8's pin; MAIN's working-tree file hashes the same), `earlierQuestionGate.ts`,
`electron/test/golden/earlierQuestionArm.mjs`, `electron/test/golden/interview60.answers.mjs`.

**Every answer-path default changed since 56bda9eb, named and pinned** (the launcher's env block = A8.4's
re-flight note's; the guard checks each, each check calibrated with one failing case):

| change (commit) | what it does on today's MAIN | pin for the re-fly |
|---|---|---|
| Live router ON by default (`eb720081`; router itself `4511f208`, absent from the flown tree) | 3.8 Live answers "easy" questions; the pipeline (and so the block) answers only hard/invalid/late routes | **`NATIVELY_LIVE_ROUTER=0`**; guard: exactly `0` (unset → FAILED), built main.js carries `[Router] flag`; app log must read `[Router] flag NATIVELY_LIVE_ROUTER=off`, else VOID (rule 1) |
| model defaults (`9d5571eb`) | saved-nothing default model 3.1-lite → 3.5-lite; dropdown 3.5-lite at HIGH; Live mode starts `auto` at every launch (was: restored from the store) | hedge path does not read the default model: guard records the persisted `defaultModel`; Live mode must equal the flown hour's, read from its own log before arming (not verified here; if the log does not name it, the user rules) |
| hedge levels explicit (`55eee88a`); redirect asks its named model first, levels keyed on model (`56d113b7`, `0e712b79`) | front 3.5-lite HIGH, back 3.1-lite LOW from 5 s, as flown; a pre-token redirect round now starts 3.1-lite (LOW) | `NATIVELY_VERBAL_HEDGE` and `_TRIGGER_MS` UNSET (guard: hedge resolves ON, trigger 5000, as guard-rd 6–7); redirect lines in the hour counted and reported per G item |
| cue gate (`a4894f82`, `789c4193`; per-id no-cue twins `826a699b`; cue sentinel `a73c1356`, `1e9535dd`) | no CUE_RULE for a short single-part question (≤ 12 words, no `,;`, no "and", ≤ 1 "?"); no flag exists | flies as shipped (registration §1 ruling "as shipped, cues on" now means "cues by shape"); per G item the result prints whether CUE_RULE was sent |
| turn / not-a-question (`69a6a25d`, `341d440f`, `999b5152`, `cabda156`, `8c455774`, `18c1c4d5`), dedup (`bb8a5740`, `197f9f5f`, `8d665ef9`, `ea9cfa60`, `3737dafc`), live-ear follow-up window (`f87a8771`, `dbb95636`), small-talk drop (`f11ea92e`) | can change which follow-ups dispatch, their heard text and their turn, so G | no flag; baseline. G is computed live as registered; G\* stays the prediction; a G\* item lost to these is 1(c)/3b's reading, named |
| silent-listener failover, fault drill (`388be4e1`, `0bc075d9`) | failover default on; drill env-gated | `NATIVELY_FAULT_DRILL` added to the cleared list (guard: unset); any failover line in the hour reported |
| harness (`interview60.flight.mjs` +128 lines, `run.mjs` router read, judge attribution `889da817`, `7d2503e2`) | arms, pairing, attribution | re-flight note re-runs b1–b4, the launcher's arm-line proof and the dry twin on this tree |

**Why the twins comparison stays valid on the newer code.** 3a, 4b, 4c and 2b–2d compare the block and no-block
twins: `interview60.answers.mjs` calls on THIS hour's captured prompts with the model and level fixed per arm, the
no-block side stripped by `splitEarlierQuestion`. Those three files and the gate are byte-unchanged since the flown
tree (above), so each twin pair still differs by the block bytes only, and the router, hedge, redirect and
default-model changes never enter a twin call. What the newer code can change is the captured bytes themselves
(CUE_RULE presence, heard text, earlier context) and G: a within-hour, same-bytes contrast stays valid; any
comparison with the first hour (3a's +3, per-item rows, the replay's eq source as a forecast) is weaker by that
much and is reported only, as RESULT's "no pooling" already requires. The in-app clauses (3b, 4a, 4d, 4e, 5a–5d,
in-app clocks) read today's app, not the flown one; that is the configuration change the user ruled.

**F4 — the re-fly prints 3a without S2Q05F** beside the gated 3a, on G minus S2Q05F, with its pair count; the result
note says in words when a PASS is carried by S2Q05F ("tuned evidence"). Reported only; no bar changes. The holdout40
registration states that the framing was tuned on scenario50 S2Q05F.

## A8r.6 Quota and the day (replace A8.5's figures; its one-day, no-straddle rules stand)

- **Calls: 432 on `gemini-3.5-flash-lite` (HIGH) + 108 on `gemini-3.1-flash-lite` (LOW) = 540**, plus retries.
- **Headroom within 500/model/day** (reset 07:00 UTC = 10:00 local): **3.5-lite 432 + 48 retries = 480, leaving a
  20-call margin; 3.1-lite 108 + 22 = 130.** Retries = transient re-calls plus same-day hole fills (3 calls each);
  the runner stops calling a model at its cap (480 / 130) and the rest is a hole.
- **F13:** the start read (`quota-ledger.mjs`, quoted with its clock time) counts every caller of that quota day (app,
  harness, other sessions, smokes); it must show **≥ 480 left on 3.5-lite and ≥ 130 on 3.1-lite**. In practice the
  front leg needs a quota day on which 3.5-lite has been called ≤ 20 times by anyone. If the read cannot count every
  caller, the sitting moves to a quota day the user confirms untouched on 3.5-lite. Less = the sitting moves whole.
- **When:** not before 2026-10-27 10:15 local (the 07:00 smoke spends the 10-26 quota day) **and not before the
  user is back and says go** (ruling 2). Duration grows by 162 calls; the sitting's last call still starts ≥ 120 s
  before the next reset. **The re-fly** (≈ 375 / ≈ 272 plus its smoke) is never on the replay's quota day.

## A8r.7 Steps added (F14a, F14d)

- **F14d:** A8.md, A8-RECHECK.md, this file and USER-RULING-A8.txt are committed to MAIN `passes/` (passes-only commit,
  a temp index per `tooling_commit_shared_index`) **before any replay call**; their shas are printed by the runner.
- **F14a:** the replay's result is a pass record (`passes/<date>-a8-replay-result.md`) plus its INDEX.md line,
  committed **before** the A8.1 build starts.

## A8r.8 Residual risk (adds to A8.6)

- **Item dependence (F5):** 3 questions carry R3/R4; the pair-level prices understate item-level variance; a harm on
  one question can park as INCONCLUSIVE rather than FAIL (A8r.3).
- **Park rate (F6):** a harmless framing is parked ~23–60 % of the time (central ~37 %), mostly by R1, which is kept.
- **Newer tree:** the re-fly flies 66 commits after the flown hour; the in-app clauses measure today's app; the
  router OFF pin keeps the flown answer path but is not the daily app's configuration (router ON since 10-18).
- **Not verified here:** MAIN's working tree cleanliness (worktree isolation; the guard checks it at arming); the
  flown hour's Live-mode value; each new guard check's calibration (built with the A8 tools); whether a redirect
  round ever fires on a G item.
- **The two A8 prices that do not reproduce (R1, R2)** were plausible but not exact; nothing gated on them.

## Hashes as read (sha256, 2026-10-27 03:36 TST)

- `AMENDMENT-A8.md` `d32ca341949400a1e75994a76a4514fb785366449fc0fdf81e8aafda10ede1eb` (untouched)
- `A8-RECHECK.md` `b4e93c431bc26e8d794e8f4462b9c3ff3ad2e72663bc488d4c96548e496ff6c7`
- `USER-RULING-A8.txt` `b7a8376a709bd310a17abcfc8360a6d220167cc7bd577278943c313777d12817`
- `S2Q05F-DIAGNOSIS-2026-10-26.md` (with CORRECTION) `423ccfe13314c5d38eeb3a8851c53ddfa95f0b992fe759811979ae0edcd0c201`
- `PREREGISTER-flight-eq.md` `9ca3149bfb5ed44bff9f7d7c81e6203c15d9fe1b6442b47210ccfb59e2d14f44` (unchanged)
- MAIN branch HEAD `20e43a8c0eee632f20978ecc29d020db12a7cf4b`; flown tree `56bda9eb`
- MAIN `electron/llm/earlierQuestion.ts` `2c9b62667bd6ac2ece0ca2c68ef14214a529df2be9a4068344a44f1f3cdd97ef` (= A8)

## Change log (A8 → A8.rev1)

| # | where | change | source |
|---|---|---|---|
| 1 | A8.3 ladder | FAIL ranks above VOID; VOID limited to arm-invalidating model-stage conditions; grader problems are re-grades | F1, reg. §5 1–2 |
| 2 | A8.3 holes, A8.4 | re-grade only, never re-call; no re-run once a verdict is opened; ≤ 1 re-run of any kind; a second VOID/INCOMPLETE parks; remedies for missing verdicts and non-Opus graders; pre-grading check; k7–k10 | F2 |
| 3 | A8.4 | re-fly tree = 20e43a8c + framing build (+ passes-only); every changed default named and pinned (router 0, hedge unset, Live mode, fault drill); tree-delta guard; twins validity argued | F3, ruling 2 |
| 4 | A8.2, A8.5 | front 8 reps: 432 + 108 = 540 calls; headroom 480 / 130 within 500; 36 graders, 18 files | ruling 2 |
| 5 | A8.3 | R2 +4 on 144; R3 −8 / −16 on 104; R4 +15 / +4 on 72; R1 formula kept; prices recomputed exactly; combined false-park table | ruling 2, F6 |
| 6 | A8.4 | re-fly prints 3a without S2Q05F; holdout40 registration names the tuning item | F4 |
| 7 | A8.2, A8.6 | 11 distinct prompts over 3 follow-up questions; D1/D3 pooled in falsefail-a8; item-level spread | F5 |
| 8 | header | verbatim ruling quoted with sha; diagnosis correction cited (0/5, 3/5, 0/5) | F7, F8 (already done) |
| 9 | A8.1 | wording kept (one line why); D's F − B reported row | F9 |
| 10 | A8.3 | F − N beyond a re-fly FAIL line → put to the user before the build | F10 |
| 11 | A8.3 | erased-block calibration −30 (5 reps) / −48 (8 reps), was −22 | F11 |
| 12 | A8.1 | parity fixtures to `E\A8\parity\`; R untouched | F12 |
| 13 | A8.5 | ledger counts every caller; 20-call margin | F13 |
| 14 | new A8r.7, A8r.1, A8r.2 | pass record before build; build failure blocks the re-fly; eq blind adapter chain check; commit before any call | F14a–d |
| 15 | A8r.3 | A8's R1/R2 5-rep prices noted as not reproducing exactly | this author's check |
