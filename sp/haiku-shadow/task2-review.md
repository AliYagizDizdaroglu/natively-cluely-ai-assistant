# Task 2 review: flight tooling for the Haiku shadow (r6)

Reviewer: Opus, 2026-11-03. Read-only: no file edited, no git run, no network, no .env value read, no cal re-run (the outputs on disk were read). The shas on disk match the report's "after" column for all four launchers, guard-b1.mjs, guard-b1-cal.mjs, haiku-rows-b1.mjs, stub-fetch-b1-cal.mjs, score-b1.mjs, launch-grader-b1.mjs, cal-score-b1.mjs, mutants-score-b1-r6.mjs, haiku-read-b1.mjs and cal-haiku-read-b1.mjs.

## Verdict: CHANGES_REQUIRED

0 blocking, 5 important, 6 minor.

Nothing found lets a flight arm wrongly, VOIDs a good run, changes r4's grading, or leaks the key. Two important fixes (I1, I2) are cheap, and they touch files whose sha256 gets frozen in the arming record (a launcher and the guard). Make them before the dry twin. I3 and I4 must land before the reader or the score is run on r6 data. They do not block arming. I5 is a step the controller runs before arming.

## What was checked and holds
- **Launchers.** The diff against each `.pre-r6.bak` changes only five things: the commit, `set NATIVELY_HAIKU_SHADOW=1` (all four launchers), the exit-14 line in the rem, and the pre and post blocks (real launchers only). The files are ASCII with CRLF line endings. The only if-block is the exit-14 one, and its echo has no parentheses. The `if ... for /f (...)` line is a single-line `if`, not a block, and the generator's check handles it correctly. Each `%VAR%` sits on its own line, so it expands correctly. The dry twins only set the env. The new log lines sit inside the run's own block, after the start line. They do not disturb `b1-proofs --same-as-log` (which reads from `lastIndexOf DIST BEFORE`), `read-smoke-b1`, or score's `RUN EXIT` and `TURN REVIVE` regexes.
- **run.mjs.** It starts the app with `cwd: PROJ` and `env: {...process.env, ...}` (interview60.run.mjs:288-292, 326-327). The flag and the cwd therefore reach the app, and concern 5 holds in source. `haikuShadow.ts:24` writes `path.join(process.cwd(), 'haiku-shadow.jsonl')`, from the Electron main process only.
- **Guard rows hs1-hs3.** Each row refuses with its own tag, and each of the brief's breaks is calibrated: unset, `true`, file missing, no reference, key line missing, lookalike, 529, 401. Every case ran under nonet plus the stub, with zero real attempts. A cal-of-the-cal (the status check mutated) failed 3 cases. The key never appears in a message. A fetch error is reduced to `e.name` plus the cause code, so even an undici "invalid header value" message (which would include the value) cannot leak. The response body is drained and never read.
- **The guard's other behaviour.** The old rows' code is unchanged. Only the option parsing, the inserted rows and the GUARD OK text differ. hs1-hs3 sit before g4 and the clock row, so the "exit 10 = only the clock failed" meaning still holds.
- **The r4 label's behaviour is unchanged.** For r4, `R4` keeps the commit, T, day, deadline, pins and model list. `SITTING='r4'` makes the refusal strings identical. The only r4-visible change is the unknown-label message, which now lists r6. Results: cal 141/141 on r4 and on r6 (the old tools fail the r6 cal on 140 of 141). The old labels' cal output is byte-identical. Mutants: r4 36/0 survived, r6 44/0 survived, 0 fetch attempts.
- **The r6 rule set.** r6 uses r4's rules with the AMENDMENT-r6 values: commit c8cf7c1b, T 2026-11-03 16:00, UTC day 2026-11-03, deadline 2026-11-04T20:59Z, grade dir `grade-r6`. The shadow's console lines never match the K1 regexes (score-b1.mjs:164-165).
- **Reader.** The filter chain matches haiku-spike.mjs:62 call for call. The window maths matches score-b1.mjs:147-149, checked at 5 boundary instants. p50 and p90 use the score's median and nearest-rank. Skips, errors, unparseable lines, records with no usable startedAt and out-of-window records are all counted. `--expect-lines` refuses on a mismatch and on an empty file. The table prints no text. The judge `--export` accepts the answers file. Every count has a mutant that moves it, and the dedupe break moves the count 1 → 0.

## Findings

### I1 (important): a failed post-run move can report an older file as this run's
`smoke\gen-launchers-b1.mjs:156-162`. The generated lines are flight .cmd:143-149 and smoke .cmd:150-156.

**Failure scenario.** `HAIKU_HAS=1`, but `move /y` fails. MAIN sits under OneDrive, so a sync handle or a sharing violation can cause this. The failure is swallowed (`>nul 2>&1`) and nothing checks the result. If an earlier attempt's `b1-flight.haiku-shadow.jsonl` is still in the runs folder (O4 copies it but does not delete it), `find` then counts that older file. The log line reads `file lines N in b1-flight.haiku-shadow.jsonl` with the older file's count. That count matches the file, so `--expect-lines` accepts it, and the reader reads the wrong attempt's records as r6's. Meanwhile r6's real file stays in the root, and the next launcher moves it to `haiku-shadow.before-flight.jsonl`. The HAIKU_HAS guard only covers "no source file", not "the move failed". Scenarios A-F do not include this case.

**Fix.** In the generator, after the move line, add:
`L.push('if "%HAIKU_HAS%"=="1" if exist "haiku-shadow.jsonl" set HAIKU_HAS=2');`
and
``L.push(`if "%HAIKU_HAS%"=="2" echo === HAIKU SHADOW move failed - the file is still in the MAIN root === >> ${LOG}`);``
Guard the count with `=="1"`, as it is now. Alternatively, `del` the target before the move. Add a scenario G to `cal-shadow-moves.mjs`: an older target, a new root file, and a forced move failure (for example, the target made read-only, or the root file held open). It must log "move failed" and never print `file lines 3`. Then regenerate and record the new shas.

### I2 (important): hs3 proves the .env key, not the key the app will use
`smoke\haiku-rows-b1.mjs:31-44` and `smoke\guard-b1.mjs:60-66`.

**Failure scenario.** `main.ts:7` runs `require('dotenv').config()`, and dotenv does not override names that are already set. `ProcessingHelper.ts:38` reads `process.env.CLAUDE_API_KEY` (case-insensitive on Windows). `loadStoredCredentials` (`ProcessingHelper.ts:78-80`) then overrides it with any Claude key stored in CredentialsManager. Two cases follow:
- The launcher environment (user or system env of the task) carries `CLAUDE_API_KEY` in any case. The app then sends that value, while hs3 tested the .env line. The launcher does not clear the name.
- A stored key exists. The app sends the stored key.

Either way the guard says 200 and every shadow call can 401. The §5.4 error share then exceeds 20% and the Haiku report is UNUSABLE, which loses the purpose of r6 (O1). It is not a verdict risk. O6 covers only the stored key, and only from an older app log. The brief's "case-insensitive collision" rule exists because of this kind of risk, but it was applied only inside .env.

**Fix.**
- In `hs3()` (guard), before the request, refuse when `process.env.CLAUDE_API_KEY !== undefined`. The text, with no value: "the launcher environment carries CLAUDE_API_KEY, which dotenv will not override: the app would use it, not the .env line the guard tests". Alternatively, refuse only when it differs from the .env value, comparing in-process. Add one cal case: env set → hs3, 0 requests.
- For the stored key, the guard cannot see it. Add a read-time row instead (reader or arming record): r6's `natively_debug.log` must not contain `Loading stored Claude API Key from CredentialsManager`. If it does, the shadow used a key hs3 never tested, and this is stated in the report.

### I3 (important): a verbal-redirect re-fire can land in the NEXT item's window and become that item's compared Haiku answer
`flight\grade\haiku-read-b1.mjs:48-72`.

**Failure scenario.** The redirect re-runs `streamGeminiWithHedge` with a new `t0`, so `startedAt` is the redirect time, while `promptSha` is the same as the original call's. Under an overload like r4's (both legs pre-token failures or stalls, hedge winners at 22-62 s), the redirect can fire 10-20 s after dispatch. Windows are about 24 s apart and dispatch comes about 2 s after the clip ends, so the re-fire can fall in item N+1's window, before N+1's own dispatch. Dedupe is per item, so the copy survives there and is the earliest record. It becomes N+1's compared and graded Haiku answer: Haiku's answer to question N, graded against question N+1, which likely grades wrong. That is a mis-attribution, and only the `multiSha` id list hints at it. The cal's duplicate (`wstart(0)+11000`) stays inside one window, so it cannot see this.

The underlying gap is that the score attributes by `q_at` (when the question was heard), while the reader attributes by dispatch time. It is the "same rule" applied to a different timestamp.

**Fix.** Dedupe on `promptSha` across the whole file before attributing: the earliest occurrence wins and later copies count as `deduped` wherever they fall. The amendment says identical strings mean a re-fire, and two different questions cannot share a sha of system + user. Add a cal case: a duplicate sha placed in the next item's window must be deduped, the next item must keep its own record, and a mutant that dedupes per item only must fail that case. Also report the count of kept records whose `startedAt` falls in the first 3 s of a window (a likely previous-item spill), as a descriptive line.

### I4 (important; known, concern 3): r6's T is a constant, so a rule-1 re-arm cannot be graded until both tools are edited
`flight\grade\score-b1.mjs:33` and `launch-grader-b1.mjs:31` (plus the cal's `SIT`).

**Failure scenario.** O1 makes a B3 refusal a rule-1 re-arm at about +1 h, unasked. That writes `T 2026-11-03 17:xx`. Both tools then refuse ("0 start lines for r6"). This is the safe direction (no wrong block is read), but grading is blocked against a fixed deadline. AMENDMENT-r6 §4.1 ("the mapping reads that T instead") is not met by the code.

**Fix.** Before arming, the controller's arming record states the re-arm procedure: edit `R4.T` in both tools and `SIT.T` / `Twrong` / clocks in `cal-score-b1.mjs`, re-run cal-score (r4 and r6) and the r6 mutants, get an Opus review, and record the new shas. If code is preferred, accept a list of registered r6 Ts written into the tools at each re-arm. Do not add a free `--T` flag, which would let the grader pick a block.

### I5 (important; concern 2): the full guard cal (every older row) has not been run against the modified guard
`smoke\guard-b1-cal.mjs` (non-`--haiku-only` path) and `guard-b1-cal.txt:33`.

The older rows' code is textually unchanged, so this is not a found defect. However, the old cases now run with NODE_OPTIONS preloads, `--env-file` and `--haiku-dist-root` for the first time, and the guard's own premise ("calibrated by breaking each premise once") is not shown for this file.

**Fix.** After the dist is rebuilt from c8cf7c1b (concern 1: hs2 and `b1` refuse until then), the controller runs `node --import <nonet.mjs> smoke\guard-b1-cal.mjs` in full once, before the dry twin. It requires `CALIBRATION PASSED` and 0 real fetch attempts, and the output goes in the arming record.

### M1 (minor): the reader cal runs the judge (a model runner) without the no-network preload
`flight\grade\cal-haiku-read-b1.mjs:93`. The `spawnSync(JUDGE, ... '--export')` child gets no `NODE_OPTIONS --import nonet`, unlike the reader's CLI children (line 97). `--export` makes no call by code, but the lab rule (memory: cal network leak, 2026-10-29) is that every cal of a model runner gets the preload and a fetch counter. **Fix:** pass `env: { ...process.env, NODE_OPTIONS: '--import ' + NONET, A8_NONET_LOG: <tmp file> }` and assert 0 attempts.

### M2 (minor): the reader adds an after-the-hour cut that the score does not have
`haiku-read-b1.mjs:31`. The score's `itemAt` gives the last item everything after `endedMs`, and the reader instead counts those records as `outsideAfter`. This is reasonable (late or arm-time calls) and it is documented. For r4 the last clip ended about 19 s before `endedMs`, so a normal last dispatch fits. A last-item redirect after `endedMs` would be "after" rather than deduped, which I3's global dedupe fixes. **Fix:** none required. Note it in the report header as a deliberate difference from the brief's "same rule".

### M3 (minor): hs3 does not strip inline comments the way dotenv does
`haiku-rows-b1.mjs:42`. A line like `CLAUDE_API_KEY=sk-... # note` sends the comment as part of the key, gets a 401, and refuses. The guard then blocks a flight whose app (via dotenv) would work. This fails safe. **Fix:** for an unquoted value, cut at `\s#`, as dotenv does, or document that the .env line must be bare.

### M4 (minor): the guard's header comment does not list the new rows
`guard-b1.mjs:18-20`. The "checks, in run order" list does not mention hs1-hs3 (after `tr`, before g4). `launch-grader-b1.mjs:21`'s comment still says "b1-final (default), b1-final-r2 or b1-final-r3". **Fix:** update both comments.

### M5 (minor; concern 7): r6 cal case names say "r4"
The assertions use r6 values, so this is cosmetic. Rename when the file is next touched (for example at I4).

### M6 (minor; concern 4): hs3 costs one paid request per guard call and a transient 529 refuses
This is accepted by the O1 ruling. Note in the arming record that a same-T manual retry after a guard refusal writes a second `commit c8cf7c1b T 2026-11-03 16:00` start line, which makes r6 unmappable ("2 start lines"). Any retry must use a new T (rule 1).

## The implementer's 8 concerns
| # | Concern | Ruling |
|---|---|---|
| 1 | The dist is stale | Expected. Rebuild from c8cf7c1b before the dry twin, then run I5. |
| 2 | The full guard cal was not run | I5. Run it before arming. |
| 3 | T is a constant | I4. Write the re-arm procedure into the arming record before arming. |
| 4 | hs3 runs on every guard call | M6. Accepted by O1. |
| 5 | The file lands in the app's cwd | Holds in source (run.mjs cwd PROJ). The O3 smoke proves it live, and that smoke is a precondition for arming. |
| 6 | In-app first token is `shadow=` | This is what the brief and §5.2 ask for. The shown split is printed. No fix. |
| 7 | Cal names say r4 | M5. |
| 8 | `find.exe` falls back to "unreadable" | Fails loud (the reader cannot match a non-number). I1 covers the related silent-wrong case. |

## Before arming, in order
1. Fix I1 (generator plus scenario G) and I2 (guard plus a cal case). Regenerate, re-run `cal-shadow-moves.mjs` (both kinds) and `guard-b1-cal.mjs --haiku-only` under nonet, and record the new shas.
2. Rebuild the dist from c8cf7c1b. Run the full guard cal (I5).
3. Write the I4 re-arm procedure into the arming record.
4. Before running the reader on r6: I3 (global dedupe plus a cal case and a mutant) and M1.

## Not covered by this review
- Nothing was run here. Every result above is quoted from outputs on disk.
- The live cmd behaviour of the moves inside a real flight, and the whole shadow write path, are unexercised until the O3 smoke.
- Whether the task's environment actually carries `CLAUDE_API_KEY` was not checked (I2 is about the possibility).
- How long a redirect re-fire takes in practice was not measured from logs (I3's timing comes from r4's reported hedge winners).
