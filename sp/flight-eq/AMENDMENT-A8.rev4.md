# Amendment A8, revision 4: the re-fly re-pinned to MAIN 2ebbba56, and the 2026-11-12 sitting restated (pre-data)

Written **2026-11-11 15:44 TST by `date`** (Opus, author, no dialogue). No datum of the A8 replay or the re-fly exists:
the replay has never been run and no sitting exists. `AMENDMENT-A8.rev3.md` stays on disk untouched. **Precedence:
A8.rev4 > A8.rev3 > A8.rev2 > A8.rev1 > A8 > A7 > … > A1 > the registration.** Every earlier clause not restated or
changed here stands verbatim. **No bar of any decision rule changes** (replay R1–R4, re-fly rules 1–5); where the new
build changes what a clause reads, A8r4.2 says so and gives the minimal restatement. Ids, counts and hashes only: the
author read no captured prompt or answer text, no `.env` and no credentials file; no model or API was called. MAIN was
read through the shared git object store from the whole-turn worktree (`git log/diff/show/grep/rev-parse` on commit
ids) and by hashing named files; nothing in MAIN was written, staged or run.

## A8r4.0 The rulings this revision applies

**`USER-RULING-A8.txt`** (now sha256 `9594a93f…c9c6`, 6 lines; rev3 read `45effd3c…cfc`, 5 lines), its new line verbatim:

> USER RULING, 2026-11-11 ~16:00 local, via the question dialog: "Run the follow-up (A8) replay tomorrow from 10:15,
> with no 3.5-lite use before it, then re-pin and re-fly?" = "Yes, tomorrow 10:15 (Recommended)" (offered as: ~300
> lite calls on tomorrow's quota day; morning kept free of smokes; re-pin amendment written by Opus today).

Applied: **(a)** the sitting's quota day is named: **2026-11-12** (A8r4.3); **(b)** "re-pin" = the re-fly's code pin
moves to today's MAIN, **`2ebbba56`**, under the 10-27 ruling ("re-fly code version = Today's MAIN, pinned") (A8r4.1).
Rev2 A8r2.3 cut the re-fly on a branch at `347fcd42` because MAIN moved after the ruling; the 11-11 ruling asks for the
re-pin, so the branch rule is re-based on `2ebbba56` instead.

**Correction the controller owes the user before the go (A8r4.3):** the ruling was offered as "~300 lite calls". The
registered sitting is **540 calls (432 on 3.5-lite + 108 on 3.1-lite), up to 610 with retries and fills**; the front
leg alone uses 432–480 of 3.5-lite's 500 for the quota day.

## A8r4.1 The re-fly's tree, re-pinned (replaces rev2 A8r2.3's tree paragraph and rev3 A8r3.5's "covers it" paragraph)

**MAIN read now (2026-11-11 15:37–15:44 TST):** `fix/coding-style-suffix-all-gemini` =
**`2ebbba56ccfba1d7764809e7a6647687b371daf5`** (MAIN's `.git/HEAD` names that branch); `git merge-base --is-ancestor
347fcd42 2ebbba56` → true. `git log --oneline 347fcd42..2ebbba56` → **43 commits** (`git rev-list --count`; 2026-10-28 20:34 → 2026-11-11
08:43 +0300): turn revive (`a162fb17`, `8e82d225`), the Haiku shadow (`24d0f756`, `c8cf7c1b`, `c4bab4d3`, `b3cd1b9f`),
meeting autosave and interview records (`c2307b06` … `8b0831ce`), the interview archive (`dd80bd90` … `26b3f24e`,
`154650ba`), and bundle-2 (`c0004608`, `c9810b66`, `8538281b`, `cabaab33`, `2aad10f1`, `a168b7e7`, `726178cd`,
`abfbf3bb`, `62034201`, `2ebbba56`). `git diff --stat 347fcd42 2ebbba56` → **69 files, 9431 insertions, 128 deletions.**

**The tree:** MAIN at **`2ebbba56`** + the A8.1 framing build commit, plus commits that touch only
`electron/test/golden/passes/`. The registered HEAD is the last of those. **The tree-delta guard now reads `git diff
--name-only 2ebbba56..HEAD`**, rev1's allow-list unchanged (A8.1's files and `passes/`); anything else → `GUARD
FAILED`. Calibration: rev1's stub touching `electron/main.ts` → FAILED; rev2's stub touching `routerArbiter.ts` →
FAILED; **added:** a stub touching `electron/services/answerQueue.ts` → FAILED. If MAIN gains any other code commit
before the build lands, the build is cut on a branch at `2ebbba56` and THAT branch flies; the guard pins it.

**Byte-unchanged 347fcd42 → 2ebbba56 (empty `git diff --stat`; equal git blob ids at both commits):**
`electron/llm/earlierQuestion.ts` (`290cdb9e…`; sha256 `2c9b6266…cdd97ef` = A8's pin), `earlierQuestionGate.ts`,
`electron/llm/verbalStreamFilter.ts` (`0a1159bb…`), `electron/test/golden/earlierQuestionArm.mjs` (`c8e03103…`),
`interview60.answers.mjs`, `interview60.run.mjs` (`04935341…`; still passes `NATIVELY_AUTOSTART_MEETING: '1'`,
`NATIVELY_LIVE_MODE: 'auto'`, `NATIVELY_CAPTURE_PROMPTS: '1'`, l. 292), `interview60.flight.mjs`,
`interview60.judge.mjs` (`97ee2a15…`), `problems.coding.mjs` (`45a2a235…`). `WhatToAnswerLLM.ts` changed by abort-signal
plumbing only (no prompt byte added or moved). **Rev1's twins argument therefore stands:** each block/no-block twin
pair still differs by the block bytes only; nothing below enters a twin call. Rows 2a–2d, 3a, 4b, 4c, the F4 row and
the twins' grading read scripts on captured bytes and are not touched by any row of A8r4.2 except through G itself.

## A8r4.2 Every behaviour difference 347fcd42 → 2ebbba56 that can touch a re-fly row (adds to rev1 A8r.5's table)

The launcher's cleared-env list gains every name below (set empty); the guard checks each, each check calibrated
with one failing case; the app log's startup lines (last match before the run window) must read as pinned, else
**VOID (rule 1)** — rev1's pattern for the router line. Rev1's rows (router `0`, Live mode `auto`, fault drill unset,
cue gate as shipped) stand unchanged; `[Router] flag`, `describeEarlierQuestionAtStartup` and the fault-drill read
are still in `main.ts` at 2ebbba56 (l. 2764, 3812, 2474).

| # | change (commits) | flag, default at 2ebbba56 | rows it can touch | pin; rule, bar or guard consequence |
|---|---|---|---|---|
| 1 | **hedge back leg at 2500 ms** (`c9810b66`; `verbalHedge.ts` `DEFAULT_HEDGE_TRIGGER_MS` 5000 → 2500; MAIN's live dist `verbalHedge.js` l. 30 reads 2500) | `NATIVELY_VERBAL_HEDGE_TRIGGER_MS` unset = 2500 | **1(a)** (its literal line); the in-app answers of **3b, 4a, 4e** (more answers won by 3.1-lite LOW; the commit's own note: front first token over 2500 ms in 92 % of 232 hedges); **2e** (in-app clocks, reported against br1's 5000-era figures); the re-fly's 3.1-lite quota | **Flies as shipped (2500), under the 10-27 ruling.** Guard: both hedge names unset, hedge resolves ON, built trigger 2500 (calibrated: a stub default of 5000 → FAILED; `_TRIGGER_MS=5000` → FAILED). **1(a) restated (minimal):** its second line reads **`[Main] verbal hedge: on trigger=2500ms`** (was `trigger=5000ms`; the clause's meaning — "the hedge default as shipped" — is kept, its literal is not). The registration's in-app arm "back from 5 s" reads "back from 2.5 s". 3b/4a/4e bars unchanged; they now judge the shipped 2.5 s hedge's leg mix, and the result note prints the won-by share beside them (already reported). 1(h) unchanged (it counts `reason=front-error` only). The re-flight note re-estimates rev1's ≈272 3.1-lite calls (it rises by up to one back start per hedged answer); §11 ruling 6's ≥ 400 headroom per lite stands. *Override open to the user before arming:* `NATIVELY_VERBAL_HEDGE_TRIGGER_MS=5000` (the code's named rollback) keeps the flown hour's leg mix and 1(a)'s old literal, but is not today's default. |
| 2 | **answer queue**: one hands-free answer at a time (`cabaab33`, `2aad10f1`, `a168b7e7`, `2ebbba56`) | `NATIVELY_ANSWER_QUEUE` unset = on | **G and 1(c)** (a queued answer, and so its block and its parent-present test, is built when the previous answer ends, not at dispatch); **1(b)** (a window's diag line appears at queue start); **2e** (screen clock includes the wait); **3b/4a** | Pin unset; `[Main] answer queue: on`. **No restatement:** a queue drop happens only on `clear('reset')` (Ctrl+R; none in a hands-free hour), so 1(b)'s denominator is unchanged; a `[Main] answer queue: dropped` line is named and counts against 1(b) as registered (expected 0); a dropped G item is "lost after dispatch" → 3b INCOMPLETE (registered). Reported: every `answer queue: wait/start … waitedMs/release/merged` line, by item, G items named. |
| 3 | **first-token cap 30 s; stall releases** (`726178cd` R16/R16b, `2ebbba56` I1) | `NATIVELY_ANSWER_CAP_MS` = 30000, `_STALL_MS` = 10000, `_START_STALL_MS` = 35000 | **2f** (no token in 30 s now ends as the failure text `[No answer — … ask again]` instead of a late answer); **3b** (a capped G item = charged failure → INCOMPLETE, registered); **4a/4e** (a stall-released answer is cut when the next queued answer starts and is graded as delivered, as before for a superseded stream) | Pins unset; lines `[Main] answer cap: 30000`, `[Main] answer stall: 10000`, `[Main] answer start stall: 35000`. No bar changes. **Instrument pin:** `h40d-clocks.mjs` term 2 already matches `[No answer —`; the re-flight note calibrates it on one stub window whose last `[Answer] full:` is the cap's text (→ charged 1). Reported: `first-token cap:` diag lines and `release reason=stall/no-first-token` lines, G items named. |
| 4 | **turn seal** (`8538281b`, `2aad10f1`, `a168b7e7`) | `NATIVELY_TURN_SEAL` unset = on | **1(b), 1(f)**, doubles (new evidence on a sealed turn opens a new turn instead of superseding: a long G follow-up sealed on its first complete sentence can be answered twice) → **3b** (best answer) and **4a** (both answers); **5c** `supersede` row (reached less often) | Pin unset; `[Main] turn seal: on`. No bar changes; the counting rulings (3b best, 4a every answer) already cover a seal-split double. Reported: `[Main] turn: sealed turn=` lines by item. |
| 5 | **stale-positive rescue** (`8538281b`, `2aad10f1`) | `NATIVELY_TURN_RESCUE` unset = on | **1(f)** (a turn closed as not-a-question reopens on a whisper stale-mark positive within 20 s: fewer items lost); **5b** (a rescued question enters the earlier-question ledger, which can change a later block's parent) | Pin unset; `[Main] turn rescue: on`. Works with revive OFF (`rescue()` reopens `lastDeclined`, `interviewerTurn.ts` l. 460–486). No bar changes; 5b's referent check runs as registered. Reported: `revived source=whisper-stale` lines. |
| 6 | **turn revive** (`a162fb17`, `8e82d225`) | `NATIVELY_TURN_REVIVE` unset = **off** | none when off (the parked `declined` state is "Revive flag only", l. 174) | Pin unset; `[Main] turn revive: off`; guard calibrated with `1` → FAILED. Not proven inert by a run (residual). |
| 7 | **generation abort** (`726178cd` R16b): starting a generation aborts the previous one's requests at once | none | **5c** `supersede` (an in-place supersede now cancels the old request immediately); request counts | No pin (no flag); baseline. |
| 8 | **ear-silence tail** (`c0004608`, `62034201`) | `NATIVELY_EAR_SILENCE_TAIL_MS` unset = 10000 | none under router OFF: `main.ts` builds the watch only when `this.routerEnabled` | Pin unset; the `[Router] ear silence … tail=10000` line is recorded, not gated. |
| 9 | **Haiku shadow** (`24d0f756`, `c8cf7c1b`, `c4bab4d3`, `b3cd1b9f`) | `NATIVELY_HAIKU_SHADOW` on only at `1` | none (detached; never reaches an answer); but **user rule 2026-11-10: off in every smoke and flight** | Guard: unset or `0`, calibrated with `1` → FAILED. No startup line exists, so any `[LLMHelper] haiku shadow:` line in the hour is named in the result note as a rule breach; no row reads it. |
| 10 | **interview archive** (`252a5d12` … `26b3f24e`, `154650ba`) | `NATIVELY_ARCHIVE` unset = on, **except** a harness process (`NATIVELY_AUTOSTART_MEETING=1`, unpackaged) = off | if on: a system-audio tap after the other consumers, a prompt sink, staging writes during the hour (load on the ear's machine); prompt bytes unchanged | **Must be off.** Pin: `NATIVELY_ARCHIVE` empty in the cleared list (so an inherited `1` cannot ride in through `run.mjs`'s `...process.env`); guard refuses `1`; app log must read `[Archive] mode=off reason=harness (NATIVELY_AUTOSTART_MEETING=1)` (or `reason=LOCALAPPDATA unset`), else VOID. The startup sweep of leftover staging runs whatever the mode, before the window; its lines are reported. |
| 11 | **meeting autosave, save on quit, recovery** (`bf8d418b`, `a218bfe4`, `6f10e031`, `f02083c4`, `6ca86878`, `8b0831ce`) | none | none on the answer path; a DB write every 60 s during the hour | No pin; reported if any `[MeetingPersistence]` error line appears in the window. |
| 12 | **prompt capture sink** (`48109e76`) | file still gated on `NATIVELY_CAPTURE_PROMPTS=1` (set by `run.mjs`) | **1(e)** reads the file: unchanged with the archive off | No pin beyond row 10. |

**Bars whose meaning the new build changes:** none of the twins' bars. The in-app bars 3b, 4a, 4e keep their
thresholds but now judge the shipped 2.5 s hedge with the queue, seal, rescue and cap (rows 1–5); 1(a) is restated
literally (row 1). A8r.8's residual "the in-app clauses measure today's app" now covers 43 more commits.

## A8r4.2b Is the REPLAY affected by the MAIN move? No (adds to rev3 A8r3.5)

The replay imports **no MAIN dist file**: `grep dist-electron` over `a8-*.mjs` and `falsefail-a8.mjs` finds none; the
filter chain and the LABEL come from `A8\dist-snapshot\` (sha pins in `a8-common.mjs`, checked by `checkSnapshot`).
What it reads from MAIN live, each byte-unchanged 347fcd42 → 2ebbba56 and equal in MAIN's working tree (git blob id of
the working-tree file = the commit's):
- `electron/test/golden/earlierQuestionArm.mjs` — imported by `a8-build.mjs` (`importMainArm`, `a8-common.mjs`
  l. 102–103) for the F = withEarlierQuestion(N, oldBlock + FRAMING) check. Blob `c8e03103…`, sha256 `4d0adc4c…db57`.
- `electron/test/golden/interview60.judge.mjs` (and its import `problems.coding.mjs`) — imported by `a8-blind.mjs`
  l. 18 to build the blind files. Blobs `97ee2a15…`, `45a2a235…`. *Rev3's list missed this one; it is unchanged.*
- The captured-prompt and timeline data under `interview60.runs\` (the eq prompts file still hashes `83960e9b76a9…`,
  = the A8 MANIFEST's sha12); `MAIN\.env` (key, read in-process after every guard, never printed); MAIN's,
  whole-turn's and live-router's `natively_debug.log`/`.1` via `quota-ledger-today.mjs`.
- `createRequire(MAIN/package.json)` (`a8-run.mjs` l. 96) is a resolution base only: the snapshot
  `verbalStreamFilter.js` requires `fs` and `path` alone.

**MAIN's live dist was rebuilt 2026-11-11 ~12:21 TST** (mtimes 09:21Z); its `verbalStreamFilter.js` and
`earlierQuestion.js` still hash to the snapshot pins (`eea487cc…0d68`, `56bfb8b1…6644`). Nothing reads them, so this
only confirms the snapshot equals what 2ebbba56's sources build. The ledger's request markers (`verbal hedge:
front=… back=… trigger=`, `back started at`) are unchanged at 2ebbba56; at 2500 ms an app run logs more back starts,
which matters only if the app runs on the quota day (forbidden, rev2 A8r2.5). The A8 tools hash as
`instruments.sha256.txt` pins them (REREVIEW-tools-r2 READY stands).

## A8r4.3 The sitting, restated (replaces the date clauses of rev2 A8r2.5 and rev3 A8r3.2; all else stands)

- **Quota day 2026-11-12:** reset **2026-11-12 10:00 local (07:00:00Z)**; **start no earlier than 10:15 local**.
  No 3.5-lite use by anyone on this quota day before the start (the user's ruling); the app is not run from the reset
  to the last call; no smoke, probe, flight or other Claude session calls either lite model (rev2's A8.5 clause).
- **Before the go:** the controller tells the user the true counts (below), corrects "~300", and says the app stays
  closed until the last call. The runner's log then quotes the go verbatim with its time (`--go`, `--go-at`).
- **Start read refuses** (`GUARD FAILED: quota`) unless `LEDGER-SUMMARY` reads **`used35=0`**, `extra=0` (passed
  explicitly), `complete=yes`, `used31 ≤ 370` (extra included), and section 2 lists no file written since the reset
  other than this sitting's own (rev2/rev3, unchanged).
- **The 120 s stop (rev3 A8r3.2):** no call later than 120 s before the next reset, **2026-11-13 06:58:00Z (09:58
  local)**. The runner implements it stricter: it refuses a call when now + 120 s ≥ 06:58:00Z, so no call starts after
  06:56:00Z; a call it cannot start is a hole (`transientError`). Rev1's ladder 2 (a leg straddling a reset is VOID)
  stands.
- **Mid-sitting re-reads** (after the front leg's last call, before the back leg's first) as rev3 A8r3.3; the back
  leg starts only if `500 − used31 − (3.1 calls this sitting made) ≥ 130`.
- **Call counts:** front **3.5-lite HIGH, 18 entries × 3 arms × 8 reps = 432**, cap **480**; back **3.1-lite LOW,
  12 entries × 3 arms × 3 reps = 108**, cap **130**; **540 planned, ≤ 610 with retries and same-day fills.** A 429 is
  a hole and stops that model for the day (rev2). 3.5-lite left for the rest of quota day 11-12: 20–68 calls. Grading
  (36 Opus graders + 1 alias probe + 1 pilot) calls no Gemini model.
- **Before 10:00 local on 11-12:** rev1 A8r.7's F14d commit (the A8 documents into MAIN `passes/`, passes-only, temp
  index) is not yet made (no `flight-eq-*A8*` file at 2ebbba56). It must land **before the reset**: a `passes/` file
  whose name contains `flight` with an mtime after 10:00 is a section-2 hit (ledger `PASSY`, depth 2 under
  `electron/test/golden`) and the start read refuses on it; the runner exempts only its own outdir and MANIFEST.
  The commit carries A8, A8-RECHECK, rev1–rev4, the three checks and `USER-RULING-A8.txt`.
- **This file's hash:** the runner's `A8_DOCS` (8 documents) does not list rev4; it is not added (a tool edit would
  re-open the tools' review). The controller writes rev4's sha256 in the controller ledger before the go, and the
  replay's result note quotes it. Rev4 changes nothing the replay reads, builds, calls or decides.
- **The re-fly** is never on the replay's quota day: earliest quota day 2026-11-13, and only after the replay PASS,
  its result note, the A8.1 build, its seam tests and Opus review, and a fresh Opus re-check of this revision's
  A8r4.1–A8r4.2.

## A8r4.4 Residual risk (adds to rev2 A8r2.6)

- Rows 2–5 (queue, cap, seal, rescue) change how the hour dispatches and delivers, so G, 1(c) and the doubles can
  differ from the flown hour's; read from code and commit notes, **not run** here. G\* stays the prediction.
- Revive OFF is read inert from code (row 6), not by running the app.
- Bundle-2's dispatch counts on scenario50 S1+S2 are unknown; 1(f) and 1(b) may move either way.
- Not verified here: that MAIN's live dist was built from a clean 2ebbba56 tree; the new guard checks' calibrations;
  whether `h40d-clocks` term 2 sees the cap's exact `[Answer] full:` text (calibrated at the re-flight note).

## Hashes as read (sha256, 2026-11-11 15:40 TST)

- `USER-RULING-A8.txt` `9594a93f8aa80ec7fee5db12790d580bcda4ebefe9cf6bce431b2638e327c9c6` (6 lines, CRLF)
- `AMENDMENT-A8.rev3.md` `99e75f7af2373636ad62c416eb8bdf3b39a4c69360b3e826da05e8b92c9c6a04` (untouched)
- `AMENDMENT-A8.rev2.md` `32ac9e7cb0caa018fee611dc3d18fbd6926de8f0961b24a4dd73b5e65570e6ef` (as rev3)
- `A8-REV2-CHECK.md` `5abe8904581b696a9ea986b2f2bfb48c20621d50643d71ea0e5256de0b838cc3` (as rev3)
- `AMENDMENT-A8.rev1.md` `36873da7b426b9663c1a86bcb5509f50494ad8ee08c190fbd233097b54ee4f5e`; `A8-REV1-RECHECK.md` `b2931bad7a42727abbcc09f44e449d391ec299735955c437757d829e2f2d8afa`
- `AMENDMENT-A8.md` `d32ca341949400a1e75994a76a4514fb785366449fc0fdf81e8aafda10ede1eb`; `A8-RECHECK.md` `b4e93c431bc26e8d794e8f4462b9c3ff3ad2e72663bc488d4c96548e496ff6c7`
- `PREREGISTER-flight-eq.md` `9ca3149bfb5ed44bff9f7d7c81e6203c15d9fe1b6442b47210ccfb59e2d14f44` (unchanged); `RESULT-flight-eq.md` `e71fc8a018dc9dcd8045263b4150c9faa02ac9a06d9bd567699ae8a324d70fc5`
- `A8\a8-common.mjs` `67eaa744999086862cf710a09da225d08e2a99c87c504599836a89f289d26e37`; `a8-run.mjs` `489a5004367839efd1a2a339550f0947fe66b90bd9638c04ff05a89db4f372eb`; `a8-build.mjs` `025d800b116450bab4f5036e9246bacc9538d6c1d97d2dade396215246c50674`; `a8-blind.mjs` `7b1b14459106b6f10711466ee156ef526913c89fd33aeff1d4f0cbb54b215e3d`; `a8-decide.mjs` `7fa53da9a0503e22d909c791c0e4de6ee934784da3193eabf430f5eb1cb6f4e9`; `a8-slots.mjs` `47e9c18bb7c620d557e865dd62b944f98f73b566b86fdc37c5b7735f2b98968f`; `falsefail-a8.mjs` `698e7f9a92100880995010b6a3cd7043440d506e61e0799d10c2b4991d37b8eb` (all = `instruments.sha256.txt`)
- `A8\MANIFEST.txt` `4aa52947d941c293ba66ea994b54a2f0b6fd319c083b933a577dfb851af212b2`; `instruments.sha256.txt` `0df3085330022a366217af114cc0e04eff6e246321d0d65fdbc07129d83c1af6`; `REREVIEW-tools-r2.md` `462bf1fb9f23b282483ee3bac31ebe4489ca3d5a403cc259c10fc5665a22b970`
- `A8\dist-snapshot\verbalStreamFilter.js` `eea487cccef5b64859de388028cd71575162066be303f3bde4b7a6fcf2400d68`; `earlierQuestion.js` `56bfb8b11c522dd40ea5d99382de140407874b3894f1d6088e36c5a162fb6644` (= pins; = MAIN's live dist of 11-11)
- `sp\quota-ledger-today.mjs` `bd1c5b500b82281d64b17966629bfe15cc280a05844ae2d02dbaa30f38ec6e68`; `followup-turn\R\scripts\gemini.mjs` `542538d936feb45575cc1356fc4feb6f3110f89155da6adb1a1cc898ffedc5db`; `followup-turn\R\scripts\common.mjs` `b8dcdf91445c8597ef4778e02774d83383e1cda8fc5c2bd3951174753c55723a`; `followup-context\earlierQuestions.ref.mjs` `0459f578e47706424df0c41684a46c041fa52109923c1eb25df1c484d0dda256` (= `REF_SHA`)
- Sources: eq `interview60.prompts.json` `83960e9b76a9e0cb118e6032fc71d7595245ff799c3d6d43181e33228a24a14f`; `s50m-gated-turn.json` `897d18cd99433d7a8cd801b6754d1f7d51e7ae7b82e1982b9e9d550c15b1e50c`; `s50l-gated-turn.json` `ea9464fef039790f65e95cf55b9e73271967d554feb5f4d7aff264b132693992` (= MANIFEST sha12s)
- MAIN working tree: `earlierQuestionArm.mjs` `4d0adc4c71359df68dae57b97a6782cbee453434e235714073eec94a10ccdb57`; `interview60.judge.mjs` `c445405b8c5b38d0c4fb6edacfc0fa25ec4e419d97f1d21c3bb6e22372470a65`; `problems.coding.mjs` `b998657c824c2d4d5457f6fefdda73b126ff249f778b61d3c1c35209c6f94e0b`; `earlierQuestion.ts` `2c9b62667bd6ac2ece0ca2c68ef14214a529df2be9a4068344a44f1f3cdd97ef`; `verbalStreamFilter.ts` `05cfd11ed01d978595dfc26030b07ded8086eafc2ab31f15c053b11dc3f578bb`; `interview60.run.mjs` `cf472c04aedf27f8b951be4500678079c3ce03ea56a1202293a6e5fbda872dec`
- `sp\overnight-1020\LEDGER.md` `3190554966847ae024a6a180429a9ea89475df6b71522892428803e8d21b5f0f` (a live file; this hash is the state read)
- MAIN branch HEAD **`2ebbba56ccfba1d7764809e7a6647687b371daf5`** (rev3 read `8e82d225…`; the re-fly pin moves from `347fcd422e0b…` to it)

## Change log (A8.rev3 → A8.rev4)

| # | where | change | source |
|---|---|---|---|
| 1 | A8r4.0 | 11-11 ruling quoted verbatim, new ruling sha; "~300 lite calls" corrected to 540 (≤ 610) before the go | ruling 11-11 |
| 2 | rev2 A8r2.3, rev3 A8r3.5 → A8r4.1 | re-fly pin 347fcd42 → **2ebbba56** (43 commits); tree-delta guard re-based on 2ebbba56; calibration case `answerQueue.ts` added; branch-at-pin rule re-based | rulings 10-27 + 11-11 |
| 3 | rev1 A8r.5 table → A8r4.2 | 12 rows: hedge 2500, queue, cap/stalls, seal, rescue, revive OFF, generation abort, ear-silence tail, Haiku off, archive off, autosave, prompt sink; 10 env names added to the cleared list with guard checks and startup-line VOID checks | MAIN moved |
| 4 | reg. rule 1(a) | literal `trigger=5000ms` → **`trigger=2500ms`** (meaning kept: the shipped hedge default); in-app arm "back from 5 s" → 2.5 s; no bar changes | MAIN moved (`c9810b66`) |
| 5 | rev1 A8r.5 hedge row | guard "trigger 5000" → "trigger 2500"; rollback 5000 named as a user override | MAIN moved |
| 6 | A8r4.2 row 3 | `h40d-clocks` term 2 calibrated on the cap's failure text at the re-flight note | MAIN moved (`726178cd`) |
| 7 | A8r4.2b | replay unaffected: no MAIN dist import; live MAIN reads listed (judge added to rev3's list), all byte-unchanged | read now |
| 8 | rev2 A8r2.5, rev3 A8r3.2 → A8r4.3 | quota day 2026-11-12, start ≥ 10:15, stop 2026-11-13 06:58Z (runner: no call after 06:56Z), counts restated; F14d commit before the 10:00 reset; rev4's sha via the ledger, `A8_DOCS` unchanged; re-fly earliest 11-13 after a re-check of A8r4.1–A8r4.2 | ruling 11-11 |
| 9 | A8r4.4, hashes | residuals added; inputs re-read | this revision |
