# Second re-check of AMENDMENT-r6-2026-11-03.md (rev 2)

- **Checker:** a separate fresh Opus session, 2026-11-03 ~12:10 TST (`date` read Tue Nov 3 12:08:23 TST 2026), before any r6 data. Wrote neither revision and did not do the first check.
- **File checked:** rev 2, sha256 `711c01175c1e564aa2962e55e71ca29509f2fc301c32a8a02592386d15f19052` (mtime 12:07; its header says 12:04).
- **Hashes re-computed, all equal to rev 2 §10:** rev1 `565f9e53…acfa`, CHECK `c07a9e4c…7d9e`, task2-report `06f7f65b…f806`, `launch-b1-flight.cmd` `ba6d4398…8c59`, `guard-b1.mjs` `c22229f6…1646`, `haiku-read-b1.mjs` `5b7c1ead…0d5b`, the sealed registration `4fa5db4b…f653d`, r4 rev 2/3/4, r5, R4-RESULT. Also equal to task 2: `score-b1.mjs` `6ab26e89…050e`, `launch-grader-b1.mjs` `da91767a…38c8`, `cal-score-b1.mjs` `49e194ea…3eb7`, `cal-haiku-read-b1.mjs` `c69abe65…bb0`, and the other three launchers.
- **Read:** rev 2, rev 1, CHECK, the base and precedent files named in the brief, and task2-report. Tool source was read for rules and line patterns only: `launch-b1-flight.cmd`, `guard-b1.mjs`, `haiku-rows-b1.mjs`, `guard-b1-cal.mjs`, `b1-precheck.ps1`, `register-b1.ps1` (the action lines), `b1-proofs.mjs`, `score-b1.mjs`, `cal-score-b1.mjs`, `haiku-read-b1.mjs`, `cal-haiku-read-b1.mjs`. MAIN source was read the same way: `interview60.flight.mjs` (exit codes), `interview60.judge.mjs` (export and merge), `interview60.prompts.mjs` (header), `interview60.run.mjs` (offsets), `live40.questions.mjs` (the gapMs values only), `electron\llm\haikuShadow.ts`, `LLMHelper.ts` (the call site), `routerArbiter.ts` (the dispatch and decision lines) and `.gitignore`. Ledger line 218 was read: the plan quote is word-for-word. MAIN HEAD was read from `.git` files (no git run): `fix/coding-style-suffix-all-gemini` = `c8cf7c1b…ddc16`.
- **Not done:** no run folder, launcher log, shadow file, `.env` or key was opened. No git command was run and no subagent was used.

## Verdict: FREEZABLE_WITH_FIXES

- **The 20 findings.** All 20 are applied as their fix texts intended. I3, I6 and I11 deviate, and each deviation is technically sound:
  - **I3:** the judge takes the tag from the items' `model` (MAIN `interview60.judge.mjs` 351–353), and the reader writes `haiku55-shadow`.
  - **I6:** in the launcher, exit 14 is the pre-run move; the post-run move falls through to `exit /b %RUN_EXIT%`; and the run's own codes are only 0/1/2 (`interview60.flight.mjs` 374–468), so they collide with no pre-playback code.
  - **I11:** T is a constant (`score-b1.mjs` R4, the cal's SIT).
- **The verdict side holds.** No Haiku shadow path reaches a verdict rule:
  - `haikuShadow.ts` logs only `[LLMHelper] haiku shadow: …` lines.
  - No reader matches those lines: K1 `score-b1.mjs` 163–164, failed answers `[Answer] full:`, and bar 3 `[Router] turn=`.
  - Its files are git-ignored: `.gitignore` 19 and 260.
  - It uses no Gemini quota.
  - An app crash stays VOID from any cause, as before.
- **What needs fixing:** new gaps in the retry and classification protocol and in the Haiku report's rules (below). None of them lets the Haiku shadow change the r6 verdict.
- **O8 cannot be built as written without further choices.** The O8 implementation spec below supplies them.

**Counts: 0 blocking, 7 important, 9 minor.**

---

## Important

### N1. §4.4, §9.1 O1: an hs3 refusal at the 15:54 precheck disables the task, so neither §4.4's classification nor O1's rule-1 branch ever sees it
- **Section:** §4.4 "Rule 1 against the order", §9.1 O1, §4.3 "Consequence".
- **Misfire.**
  - The precheck (`b1-precheck.ps1`, run at T−6) starts the dry twin, and the dry twin runs the full guard, hs3 included.
  - A 529 at 15:54 fails the `dry-twin` gate. On any FAIL the precheck runs `Disable-ScheduledTask Natively-flight-b1` (header lines 4–5, line 185). r4 rev 3 is the precedent: a precheck fail disabled the task.
  - So T never runs. There is no launcher exit 4 and no r6 start line, and the Task Scheduler last-result of `Natively-flight-b1` is still the result of its previous run (r4's).
  - §4.4 would read that stale result as "playback may have happened" and ask Q1–Q3 for a flight that never ran.
  - O1's rule-1 branch keys on a launcher refusal, so it never fires.
  - The controller may not read `b1-flight-precheck.out.txt` or `b1-flight-dry.launcher.log` before the answers, because §4.4 lists only two allowed reads.
- **Fix text** (add to §4.4, before the exit-code bullet):
  > Before the questions the controller may also read the `LastRunTime` of `Natively-flight-b1` and the last line of `smoke\b1-flight-precheck.out.txt`. A `PRECHECK FAILED` line stamped for this attempt, with `LastRunTime` earlier than this attempt's T, means the task was disabled and there was no hour: Q1–Q3 are not asked. The controller may then read `interview60.runs\b1-flight-dry.launcher.log` (the dry twin's `GUARD FAILED` line) and the precheck file to classify the refusal. An hs3 refusal there is classified by O1, exactly as at T; any other precheck FAIL is handled as in N3. A last-result whose `LastRunTime` is earlier than this attempt's T is never read as this attempt's.
- **Also in O1**, replace "(The hs3 status is read from the launcher log only under §4.4's pre-playback rule.)" with:
  > (The hs3 status is read from the flight launcher log (refusal at T, exit 4) or from the dry twin's launcher log (refusal at the precheck), only under §4.4's pre-playback rules.)

### N2. §9.1 O1: hs3 outcomes that carry no HTTP status are not classified
- **Section:** §9.1 O1.
- **What the guard can print.** Besides `HTTP <n>`, `haiku-rows-b1.mjs` can make the guard refuse with these messages:
  - `the request did not complete: TimeoutError` (the 30 s timer);
  - `the request did not complete: TypeError <code>`, where the code is ENOTFOUND, ECONNRESET, ECONNREFUSED, UND_ERR_* or none;
  - `.env` refusals made with no request: `has no CLAUDE_API_KEY= line`, `declares … times`, `also declares …`, `is empty`, `cannot read`.
- **How O1 reads them.** O1 names "a network timeout" as a disruption and "any other non-200 (400/401/403/404)" as a key problem. The DNS, connection and `.env` cases are neither, so the controller chooses rule 1 or not after the fact.
- **Fix text** (append to O1):
  > Classification is by the guard's `(hs3)` message alone:
  > - `got HTTP 429`, `got HTTP 5xx` (529 included) or `did not complete: TimeoutError` → provider disruption (rule 1);
  > - `got HTTP <any other n>` → key or account problem (no re-arm; ask the user);
  > - `did not complete: <anything else>` → machine network problem;
  > - any `.env` message → key-file problem.
  >
  > The last two are not rule 1 and are handled as in N3.

### N3. §4.4: "fixed and retried in a new window, not rule 1" is an unbounded unasked retry
- **Section:** §4.4, first exit-code bullet ("anything else is a tooling or machine refusal, fixed and retried in a new window, not rule 1").
- **Misfire.** The user's rule 1 authorises unasked retries for provider disruptions only. As written, any tooling refusal can be "fixed" and re-armed any number of times, at any hour, with no count and no user question.
  - "Fixed" may also mean a tool edit, and §4.5 requires such an edit to be re-calibrated and reviewed first; this bullet does not say so.
- **Fix text** (replace the clause):
  > anything else (the launcher's 5–9 and 11–14 refusals, a guard row other than hs3, a precheck gate, an hs3 machine-network or key-file problem) is a tooling or machine refusal, not rule 1. The controller fixes the cause; any tool change goes through §4.5's procedure. It may re-arm **once** inside "Today" (2026-11-03, T no later than 22:00 TST) as a controller slip recorded like the 16:00 ruling. Any further re-arm, or one outside "Today", needs the user's yes in chat.

### N4. §4.1 I11 and §4.5: the T-edit procedure covers only rule-1 re-arms, and its backup name collides with §4.5's
- **Section:** §4.1 "A rule-1 re-arm's T", §4.5, §9 O8.
- **Every attempt at another T needs the same edit.** T `2026-11-03 16:00` is a constant in `score-b1.mjs` (R4), `launch-grader-b1.mjs` and the cal's SIT. So the I11 edit is needed for every attempt at another T, not only rule-1 re-arms:
  - §4.5's same-day slip (O8 not finished by 15:54);
  - N3's single tooling re-arm.

  As written, those attempts have no registered path into the tools.
- **Backup names collide.**
  - §4.5's changes back up `cal-score-b1.mjs` as `*.pre-r6b.bak`, and a first re-arm's T edit also writes `cal-score-b1.mjs.pre-r6b.bak`. The second copy overwrites the base of the §4.5 diff.
  - `score-b1.mjs` and `launch-grader-b1.mjs` are not changed by §4.5, so for them only the I11 naming applies.
- **Fix text.**
  - In §4.1 replace "A rule-1 re-arm's T (rev 2, I11)." with:
    > Any attempt at a T other than 2026-11-03 16:00 (a rule-1 re-arm, a §4.5 slip, an N3 re-arm).
  - In §4.5 replace "`*.pre-r6b.bak` copy" with:
    > `*.pre-r6-rev2.bak` copy
  - In the I11 bullet replace "`*.pre-r6b.bak` (a further re-arm: `*.pre-r6c.bak`)" with:
    > `*.pre-r6-T<HHmm>.bak`, named after the T being replaced

### N5. §5.2 Latency (I1): "if that gap is unknown" has no definite reading, and the gap is in fact logged
- **Section:** §5.2 Latency.
- **No definite reading.** "No claim that Haiku is faster is made from a difference smaller than the median dispatch→t0 gap if that gap is unknown" cannot be applied: once the gap is unknown, "smaller than" has nothing to compare against. A writer could read it as "no claim at all" or as "any negative difference is a claim".
- **The gap is measurable.**
  - `routerArbiter.ts:110` logs `[Router] dispatch turn=<id> at=<dispatchedAt>` in epoch ms.
  - `shadow=` is `pipeFirstAt − dispatchedAt` for the same turn (`routerArbiter.ts:463`).
  - The Haiku record's `startedAt` is the hedge's t0 (`haikuShadow.ts:28`).
  - Both come from `Date.now()` in the Electron main process, so the per-item gap is `Date.parse(startedAt) − at`.
- **A third origin.** `live_first_ms` is measured from `q_at` (`routerArbiter.ts:462`), not from the dispatch, and rev 2 does not say so.
- **Fix text** (replace the §5.2 Latency bullet):
  > **Latency.**
  > - **In-app** = the `shadow=` value of the item's first in-hour `[Router] turn=` decision line (lowest turn; pipeline first token − dispatch; the bar-3 quantity), on every item whatever `shown` says.
  > - **Gap** = `Date.parse(compared record's startedAt)` − the `at=` of the `[Router] dispatch turn=` line with that same turn. A gap < 0 or > 20000 ms (the live40 inter-clip gap) marks the item **unpaired**; unpaired items are listed by id and left out of every difference.
  > - **Haiku from dispatch** = gap + `ttftMs`.
  > - Reported: p50/p90 of the gap, of Haiku `ttftMs` as recorded, of Haiku from dispatch, of in-app, and of `totalMs`. The per-item difference "Haiku from dispatch − in-app" gets its median, over paired items only.
  > - All figures are given overall and split by `shown`.
  > - `live_first_ms` is printed on Live-shown items only, labelled "from q_at (a third origin)", and never compared.
  > - The report states the difference as numbers only; "faster/slower" wording is used only for the dispatch-origin difference.

### N6. §5.1 Duplicates (I2): the dedupe population is open, and one reading re-creates the I2 defect
- **Section:** §5.1 Duplicates.
- **Who takes part is unstated.** "Dedupe on `promptSha` across the whole file … keeping the earliest" does not say whether errored, skipped, out-of-window records, or records without a `promptSha`, take part.
- **Misfire: excluding errored records.** Suppose item k's Haiku call errors and the Gemini legs both fail, so the redirect re-fires the same strings 22–62 s later.
  - The valid duplicate survives, lands in item k+2's window and, if earlier than k+2's own record, becomes k+2's compared record.
  - Item k's answer is then graded against k+2's question: exactly what I2 was meant to prevent.
- **Misfire: missing `promptSha`.** `new Set()` treats every `undefined` as one value, so records without a `promptSha` all collapse into a single record (the current per-item code has the same flaw).
- **Fix text** (append to §5.1 Duplicates):
  > The dedupe runs over every parsed record with a usable `startedAt` and a 12-hex `promptSha`, whatever its status (errored, skipped) or window. Ties on `startedAt` go to the earlier file line. A removed record is "same-window" when it and the kept record fall in the same item's window, otherwise "cross-window" (outside-every-window included). The compared record is the earliest kept in-window record of the item whatever its status; if it is errored or skipped, the item has no compared Haiku record (§5.3). The 20% error rule (§5.4) is computed before the dedupe.

### N7. §5.3: three counting inputs are still open
- **Section:** §5.3 Counting and "Reported beside it".
- **(a) Empty text after the filter chain.**
  - What happens: the compared record has non-empty `text` that the chain filters to empty (e.g. an offers block only). `interview60.judge.mjs` `pairsFromAnswers` drops it, because its `v.spoken` is falsy.
  - The gap: it is never graded, and no rule says how it counts.
- **(b) "In-app acceptable/wrong on the same items" has no tool and no rule.**
  - `score-b1.mjs` computes per-item acceptance (`itemRows`, lines 350–357: the item's first in-hour dispatch, its joined pair, `accept`) but does not export it.
  - §4.5 gives the reader no such job, so the in-app side of the comparison would be computed by hand after the data exists.
- **(c) N is not pinned.** "Items with an in-app answer" can be read as roster items with a delivered pair, or as score's "answered items" (dispatch plus decision).
- **Fix text** (append to §5.3 Counting):
  > A compared record whose filtered text is empty is counted as covered, not acceptable and not wrong, and is listed by id ("empty after filter"). N = the number of distinct roster ids with a non-empty `answer` in `<r6 run>\interview60.judge.pairs.json`. Haiku acceptable / wrong use the single-grader rule of the reported arms (`score-b1.mjs` `accept1`: correctness 2 and on_topic 2; `wrong1`: correctness 0).
  >
  > The in-app side "on the same items" is computed by `haiku-read-b1.mjs --verdicts` with score-b1's `itemRows` rule. For each item: the first in-hour `[Router] dispatch` by time, its turn, the in-app pair joined to that turn (`joinInapp`), then `accept` / `isWrong` over the two gating verdict files. An item with no joined pair is not acceptable and not wrong. These numbers are reported for the N items and for the covered items, and are descriptive: bar 1's own count is the score's.

---

## Minor

### m1. §5.4: parseable records without a usable `startedAt` or `promptSha` are in no rule
- **Section:** §5.4 malformed lines.
- **Gap:** the reader counts such records as `noStart`. They are neither "in-window" nor "malformed", so the 20% rule is silent on them.
- **Fix text:**
  > a JSON object without a parseable `startedAt` or without a 12-hex `promptSha` is a malformed record (same treatment).

### m2. §5.1: the earliest record versus the in-app graded pair, on items with several prompts
- **Section:** §5.1 compared record.
- **Why it fits most items.** The compared record (the earliest) lines up with bar 1, which grades the item's first dispatch (`score-b1.mjs` 352–355).
- **Where it can fail.** On an item with a premature fire plus a supersede, the in-app pair may carry the replacing answer (`interview60.prompts.mjs` 23–27). Haiku and in-app would then answer different prompts.
- **Fix text** (append to §5.1):
  > Every Haiku-vs-in-app quality line is also printed excluding the items listed with more than one kept distinct `promptSha`.

### m3. §9.1 O4: copying leaves a stale target that a failed post-run move can pass off as the new run's
- **Section:** §9.1 O4.
- **Misfire.**
  - The launcher sets `HAIKU_HAS=1` when the source exists. If the `move /y` then fails (a OneDrive or AV lock), `find.exe` counts the existing target, which is the earlier attempt's file left by O4's copy, and logs it as this run's.
  - `--expect-lines` then matches the wrong file.
- **Fix text** (O4):
  > the controller **moves** (not copies) the earlier attempt's `b1-flight.haiku-shadow.jsonl` into `flight\grade-r6\attempt-<n>\`, without reading it, before the re-arm's launcher runs.

### m4. §6: the hs3 status at T can only be read after the §4 answers
- **Section:** §6.
- **Gap:** the T-time status sits in the flight launcher log (the `GUARD OK … HTTP 200` text), which §4.4 forbids opening before Q1–Q3. The arming record is "filled at arming".
- **Fix text:**
  > hs3 status at T: recorded after the §4 answers (from r6's launcher block).

### m5. §5.3 Order: "right after `inapp.g2`" can be read as "while the gating graders run"
- **Section:** §5.3 Order, against §5.3 Timing.
- **Fix text:**
  > launched first among reported slots, right after both gating graders complete and the usage reading.

### m6. §10: the `interview60.judge.mjs` hash is MAIN's copy, not the worktree's
- **Section:** §10, §5.3.
- **The label is wrong.** `c445405b…0a65` is MAIN's `electron\test\golden\interview60.judge.mjs`. The whole-turn worktree copy hashes `f5dba64f…f3ef`.
- **Which copy matters.** The export runs in MAIN (as the flight's own exports do).
- **Fix text** (§10 label):
  > MAIN copy (lines 346–364)
- **Fix text** (§5.3):
  > the export uses MAIN's `interview60.judge.mjs` (sha256 in the record; `c445405b…` at rev 2)

### m7. §5.2: three report items name no producer
- **Section:** §5.2.
- **"Total time p50/p90 (in-app vs Haiku)":** no in-app total is logged as a quantity, and the reader prints Haiku's only.
- **"Hits below n − writes are reported as a caching defect":** the reader prints no such line.
- **"Timer aborts named":** these are error records, not stop reasons.
- **Fix text:**
  > total time is Haiku's only. The reader prints `CACHING DEFECT` when read hits < kept calls − calls that wrote. Error records whose message matches /abort/i are counted as "timer aborts" beside the stop reasons.

### m8. Re-arm after an attempt that played: the flight's pass record dirties MAIN and refuses the next guard
- **Section:** §3 rule 1, §9.1 O4.
- **Misfire.**
  - `interview60.flight.mjs` step 5 (`interview60.pass-record.mjs`) modifies MAIN `passes\INDEX.md` and adds a pass record (r5 tree note).
  - A rule-1 re-arm after an attempt that reached step 5 is then refused by guard 10b. That reads as a tooling refusal and ends the rule-1 chain.
- **Fix text** (append to O4):
  > Before any re-arm, MAIN `passes\` changes left by the earlier attempt are saved to `flight\grade-r6\attempt-<n>\` and restored byte-identical to c8cf7c1b (r5 precedent). That is part of the re-arm, not a fix under N3.

### m9. §4.1, §5.4: the reader and the launcher count lines differently
- **Section:** §4.1 (`--expect-lines`), §5.4.
- **Gap:** the launcher counts with `find.exe /c /v ""` (every line, blank ones included). The reader counts non-blank lines. A blank line, as a stray `\n`, would make a genuine file "not r6's".
- **Fix text:**
  > the reader's line count follows `find.exe /c /v ""`.

  The rule is specified in O8 A1.

---

## Checked and consistent (no finding)

### Identifiers and dates
| item | rev 2 value | also matches |
|---|---|---|
| label | `b1-final-r6` | |
| commit | c8cf7c1b…ddc16 | §2, §4.1, launcher line 91, score R4, cal SIT, MAIN `.git` ref |
| T | 2026-11-03 16:00 | score, launch-grader, cal SIT |
| precheck | 15:54 = T−6 | `register-b1.ps1` 92 |
| grading deadline | 2026-11-04 23:59 TST = 20:59Z | §4.4, §7, score `deadlineMs`, cal SIT |
| quota day | 11-03 10:00 → 11-04 10:00 | |
| practical §4 cutoff | ~03:30 TST 11-04 | |
| run-folder stamp day | 2026-11-03 (UTC) | covers re-arms until 02:59 TST |

### §4 order and the user's rules
- **§4 order:** unchanged from r4/r5, and the Haiku file and launcher log are explicitly included in it.
- **Unwatched:** best verdict INCONCLUSIVE.
- **Rule 1:** re-arms at +1 h, then +2 h, then stop, matching the user's rule text (r4 rev 4). It is limited to provider disruptions once N1–N3 are applied.

### The launcher and the guard
- **Exit codes:** the pre-playback list (4, 5, 6, 7, 8, 9, 11, 12, 13, 14) matches the launcher's comment and code.
  - Exits 6–9 and 11–13 happen before the start line is written, so they leave no r6 block; their message is in `%TEMP%\natively-b1-flight-launcher-error.log`.
  - The guard's exit 10 (clock only) becomes the launcher's 4.
- **Post-run Haiku move:** cannot change the exit code (launcher lines 142–158).
- **hs1–hs3 rows, `HAIKU KEY: HTTP <n>`, and the `.env` rules:** match `haiku-rows-b1.mjs` and `guard-b1.mjs` 59–66 and 154–160.
- **M8:** `NATIVELY_HAIKU_SHADOW` is indeed absent from `ENV_NAMES_GUARDED` (line 332).

### The shadow's request and the export path
- **§2 request shape:** matches `haikuShadow.ts` (max_tokens 8000, adaptive, effort medium, cached system block, `maxRetries: 0`, `authToken: null`, 60 s timer, async append under `process.type === 'browser'`).
- **The answer arms:** they do not call the hedge (`interview60.answers.mjs` mentions LLMHelper in comments only), so the launcher's flag cannot make extra Haiku calls after the hour.
- **I3 export path:** `interview60.judge.pairs.haiku55-shadow.json` is correct (tag from `model`, reader `MODEL_TAG`).

---

## O8 implementation spec

**Order (each step gates the next):**
1. Rebuild MAIN's dist from c8cf7c1b.
2. C (guard) and its full guard cal.
3. The O3 smoke (needs a guard that passes hs2).
4. A and B, which do not depend on 1–3 and may run in parallel with them.
5. The Opus review of A–C.
6. The dry twin.
7. The precheck at 15:54.

**For every changed file:**
- Copy it first to `<file>.pre-r6-rev2.bak` (N4).
- Write `<file>.r6-rev2.diff.txt`.
- Run its calibration from MAIN under `node --import file:///C:/Users/sotka/OneDrive/Masa%C3%BCst%C3%BC/natively-lab/sp/flight-eq/A8/cal-mut/nonet.mjs …`, with 0 fetch attempts.
- Each new rule has ≥ 1 mutant that the cal catches (the cal goes BAD), after which the file is restored and re-hashed equal to the pre-mutation copy.
- One Opus review covers A–C.
- Put the new sha256s, the cal and mutant result lines, and the review verdict in the arming record.
- Nothing may be printed except ids and numbers.

### Step 0. Dist rebuild (precondition; no tool change)
- **Build:** rebuild `<MAIN>\dist-electron` with MAIN at c8cf7c1b and the tree clean (`tooling_build_cwd_trap`: build from MAIN, then check a marker and a timestamp).
- **Verify** (quote each result line):
  - `node smoke\b1-proofs.mjs --root <MAIN>` → `B1 PROOFS: ALL PASSED`;
  - `dist-electron\electron\llm\haikuShadow.js` contains `claude-haiku-5-5` and its mtime is later than `electron\llm\haikuShadow.ts`;
  - `dist-electron\electron\LLMHelper.js` contains `haikuShadow`;
  - `node smoke\guard-b1.mjs --kind flight --only-haiku-key` → `HAIKU KEY: HTTP 200` (one paid call; status only).

### C. `smoke\guard-b1.mjs` (M8) and the full guard cal
**C1.** Add `'NATIVELY_HAIKU_SHADOW'` to `ENV_NAMES_GUARDED` (line 332). The 10a message then names it when `.env` declares it.

**C2. A calibration seam** (rows 10a and hs3 must read one file):
- The `const envPath` line (334) becomes `const envPath = opts['--env-file'] ?? \`${PROJ}/.env\`;`
- `--env-file` is already a calibration-only option that no launcher passes, so production behaviour is unchanged.
- In the cal, every child already receives `--env-file good.env` (FOO, CLAUDE_API_KEY, BAR), so the base cases still pass 10a.

**C3. One new case in `guard-b1-cal.mjs`'s full (non-`--haiku-only`) section, both kinds (smoke and flight, `--dry`):**
- The input is `good.env` plus a line `NATIVELY_HAIKU_SHADOW=1`.
- Expected: tag `10a`, with stderr containing `NATIVELY_HAIKU_SHADOW`.
- **Control:** the unchanged base case still ends `OK`, so the case is known to reach 10a.
- **Mutant:** remove the name from the list. Both new cases must turn BAD; then restore.

**C4. Run the full cal once on the rebuilt tree:** `node --import <nonet> smoke\guard-b1-cal.mjs --out smoke\guard-b1-cal.r6-full.out.txt` from MAIN.
- Required: `CALIBRATION PASSED`, 0 BAD, 0 real fetch attempts.
- Also re-run `--haiku-only` (unchanged 31 ok).
- Needs a host free of electron.exe, tail.exe and other Natively tasks.

**C5.** Do not regenerate the launchers: they do not embed the guard's sha. Record the guard's new sha.

### B. `flight\grade\cal-score-b1.mjs` (M7): the K1 case
**B1. One case inside the `isR4` block, after the K1 cases (it therefore runs under both `b1-final-r4` and `b1-final-r6`):**
- Name: `K1 PASS in-hour haiku shadow lines are not answering-model lines`.
- Mutation: `S.log.extra.push(` the three lines below `)`. The text is exact, and the `[LOG] ` prefix is required by the scorer's line regex:
  - `{ ts: T0 + 400000, text: '[LOG] [LLMHelper] haiku shadow: ttft=3108 total=3611 cacheRead=5839 out=212' }`
  - `{ ts: T0 + 400500, text: '[LOG] [LLMHelper] haiku shadow: failed: 529 overloaded_error claude-haiku-5-5 Overloaded' }`
  - `{ ts: T0 + 401000, text: '[LOG] [LLMHelper] haiku shadow: skipped (images)' }`
- Expected:
  - `verdict: 'PASS'`;
  - `has: [/^ROW ANSWER-MODEL CLEAN in-hour answer-source \/ won-by lines 4 \(answer-source 2, won-by 2\), outside gemini-3.5-flash-lite \/ gemini-3.1-flash-lite: 0$/m, /failed answers 0/]`.

**B2. Mutant, added to `mutants-score-b1-r6.mjs` (44 → 45):**
- In `score-b1.mjs` line 164, widen the won-by pattern to `/^\[LLMHelper\] (?:verbal hedge: won by|haiku shadow: (?:failed: )?)(\S+)/`.
- The new case must fail (VOID). Any other case that fails is acceptable as well; the mutant must not survive.

**B3. Required results:**
- `cal-score-b1.mjs --label b1-final-r6` → `CAL PASSED: 142 checks, 0 bad`;
- `--label b1-final-r4` → `142, 0 bad`;
- old labels byte-identical by `haiku-shadow\gen-cal\cal-old-labels.mjs`;
- `mutants-score-b1-r6.mjs` → `45 mutations, 0 survived, 0 bad controls`;
- `mutants-score-b1-r4.mjs` → `36, 0 survived`.

`score-b1.mjs` itself is not changed.

### A. `flight\grade\haiku-read-b1.mjs` and `cal-haiku-read-b1.mjs`
**A1. Line count and parsing.**
- **Line count** (find.exe semantics): the number of `\n` in the file, plus 1 if the file is non-empty and does not end in `\n`. Blank lines count.
- **Refusals:** `--expect-lines` refuses on any difference. An empty file (0 bytes or only blank lines) refuses.
- **Malformed** (each one listed by line number):
  - a non-blank line that fails `JSON.parse`;
  - a line that parses to a non-object;
  - an object with an unparseable `startedAt`;
  - an object whose `promptSha` does not match `/^[0-9a-f]{12}$/`.
- **Blank lines:** counted and printed (`blank lines n`).

**A2. Dedupe (N6).**
- Group every non-malformed record by `promptSha`, whatever its window or status.
- Sort each group by `Date.parse(startedAt)`, with ties broken by file line, and keep the first.
- Each removed record is **same-window** if `itemAtTime` gives both it and the kept record the same item id. Otherwise it is **cross-window** (outside-every-window included).
- Print `DEDUPED n (same-window a, cross-window b)`.

**A3. Classification and the compared record.**
- Errors: E = in-window errored records counted before the dedupe, plus the malformed lines. D = in-window records before the dedupe (skips included), plus the malformed lines.
- Print `ERRORS E of D`. If E/D > 0.2, print `UNUSABLE (5.4: errors > 20%)`.
- Window assignment uses kept records only; out-of-window counts are split into before and after.
- An item's compared record is its earliest kept in-window record, whatever its status.
  - If it is errored or skipped, the item has "no compared record (errored|skipped)", listed by id.
  - If it is valid but its filtered text is empty, the item is "empty after filter", listed by id.
- **Multi-sha list:** items with more than one kept in-window record with distinct `promptSha`.
- **Covered** = items whose compared record is valid (text-empty items included).
- **Coverage rule:** if covered < 38, or covered < ceil(0.8 × N), print `QUALITY not comparable (coverage covered/N)`. The latency, length and caching tables are still printed. N is defined in A6.
- The answers file contains only valid compared records with non-empty spoken text (the judge drops the others anyway).

**A4. Latency (N5).**
- **Parse:** from the session slice, re-parse `[Router] dispatch turn=<n> at=<int>` (turn → `at`) and, for each turn's first decision line, `live_first_ms`. Use `sessionSlice` (exported by `score-b1.mjs`) on the same slice `parseLog` uses.
- **In-app:** the item's first in-hour decision (lowest turn whose decision is in-hour and has that item, as now) gives `shadow=`.
- **Gap:** `Date.parse(compared.startedAt) − at[thatTurn]`. Paired only if the gap is between 0 and 20000 inclusive.
- **Lines:**
  - `LATENCY <scope> n=…: gap p50/p90; Haiku ttft (from hedge t0) p50/p90; Haiku from dispatch p50/p90; in-app shadow= p50/p90; per-item (Haiku from dispatch − in-app) median; Haiku total p50/p90`;
  - one line each for scope all, shown=pipeline and shown=live;
  - `UNPAIRED ids…`;
  - `LIVE_FIRST_MS (from q_at, a third origin; Live-shown items only) p50/p90 n`.
- p50 is score's median and p90 is score's nearest rank (already copied).

**A5. Length, caching and stops.**
- **Words:** Haiku over covered items with text; in-app as now.
- **Caching:** `CACHE read hits h / k kept-valid calls; writers w`. If h < k − w, also print `CACHING DEFECT`.
- **Stop reasons:** over every non-error, non-skip record.
- **Timer aborts:** the number of error records whose message matches `/abort/i`.
- **Tokens and $:** as now.

**A6. `--verdicts` mode.**
- **Command:** `--verdicts <grade-r6\verdicts\haiku55-shadow.verdicts.json> --pairs <run>\interview60.judge.pairs.haiku55-shadow.json --inapp-g1 <grade-r6\verdicts\verdicts.inapp.g1.json> --inapp-g2 <…g2.json>`, together with the A1–A5 arguments. It re-runs A1–A5 and then counts.
- **Refusals:**
  - any of the four files missing;
  - the Haiku verdicts failing `verdictProblem` (exported) against the keys of `--pairs`;
  - the `--pairs` key set differing from the ids of the reader's own covered-with-text items;
  - either in-app file failing `verdictProblem` against the keys of `<run>\interview60.judge.pairs.json`.
- **Haiku counts:** acceptable = correctness 2 and on_topic 2 (copy of `accept1`); wrong = correctness 0 (copy of `wrong1`).
  - Print `HAIKU acceptable x / N; wrong y / N; acceptable x / covered`.
  - N = distinct ids with a non-empty `answer` in `<run>\interview60.judge.pairs.json`.
  - Items with no compared record, or empty after the filter, are not acceptable and not wrong.
- **In-app counts (N7b):**
  - For each roster item, take the first in-hour `routerDispatch` by `ts` (from `parseLog`), then its turn, then the pair whose `joinInapp` turn equals it (pairs with a `defect` are ignored).
  - acceptable = `accept({g1, g2})`; wrong = `isWrong({g1, g2})` (both exported).
  - No pair = neither.
  - Print `INAPP acceptable / wrong` on the N items and on the covered items.
- **Splits:** print the same lines split by main/followup and by `shown`, and again excluding multi-sha items (m2).
- **If A3 printed `UNUSABLE`:** the mode prints the counts it has and the line `UNUSABLE: quality not counted`.

**A7. Calibration additions (known answers, nonet, 0 fetches)** on the synthetic run:
- **A1:**
  - a blank middle line plus a final line with no `\n`, so the reader's count equals `find.exe /c /v ""` run on the fixture (spawned, local);
  - an object without `promptSha`, and one with a bad `startedAt`, both counted malformed.
- **A2:**
  - an I01 duplicate in I03's window gives cross-window 1 and same-window 1, and I03's compared record stays its own;
  - an errored I02 record earlier than a valid same-sha record in I04's window: the valid one is removed (cross-window), I02 has "no compared record (errored)", and I04 keeps its own.
- **A3:**
  - E and D on the fixture equal hand values;
  - a second fixture with 3 errors of 10 prints `UNUSABLE`;
  - a fixture covering 37 of 47 items prints `not comparable (coverage 37/…)`.
- **A4:**
  - dispatch lines with known `at=`, so the gap, Haiku from dispatch and the difference median equal hand values;
  - one record with a gap of 25000 is listed `UNPAIRED`;
  - `live_first_ms` 1500 appears on Live-shown items only.
- **A5:** a fixture with 1 hit and 2 writers of 4 kept prints `CACHING DEFECT`; an `Request was aborted.` error counts as 1 timer abort.
- **A6:**
  - Haiku and in-app verdict files with known values reproduce hand counts;
  - an item with two dispatches whose pairs are graded differently shows that the first dispatch is used;
  - an extra key, a missing key, or a score of 3 each refuses.
- **Mutants, one per new rule; each must move the count it owns:**
  - (i) per-item dedupe restored → cross-window 0, and I03's compared record becomes I01's prompt;
  - (ii) errored records excluded from the dedupe → I04's compared record changes;
  - (iii) malformed excluded from E/D → the `UNUSABLE` fixture is no longer flagged;
  - (iv) the gap bound removed → `UNPAIRED` empty;
  - (v) the last dispatch used for in-app → the in-app count changes;
  - (vi) `on_topic` ignored in Haiku acceptable → x changes;
  - (vii) the find-semantics line count replaced by non-blank → the `--expect-lines` case refuses wrongly.
- **Existing checks:** the existing 30 ok lines and 5 mutants still pass, with their expected values updated only where the new rules change them; each such update is listed in the diff note.
- **Required:** `CAL PASSED`, 0 BAD, attempts 0.

### Not covered by this spec
- Whether A–C, step 0, the O3 smoke and the review fit before 15:54 (§4.5's last bullet and N3 govern if not).
- How the O3 smoke's three Haiku counts are read without printing text: no tool is named. A one-off counts-only read of `b1-smoke.haiku-shadow.jsonl` is needed; its command goes in the record.
- The `b1-precheck.ps1` header still says the dry twin makes "no model call", but hs3 makes one. The comment is stale and has no effect on behaviour.
