# AMENDMENT-r6 CHECK5: ruling R-B2 and the B3 commit re-pin. Written 2026-11-03 22:38 TST, before any r6 data

**Verdict: CHANGES_REQUIRED.** 0 blocking / 3 important / 5 minor.

- **The re-pin itself is clean.** Only r6's commit changed (c8cf7c1b → `b3cd1b9fcdc9415bffc5b8879626d22da279206a`) in the 9 files. r4 is byte-identical.
- **R-B2 cannot reach the shown-answer path or the verdict.** Its only route is the Haiku load already registered under §2 "One condition" and §8 R1.
- **What needs changing is the amendment's text:**
  - Active sentences still name c8cf7c1b as the r6 build. R-B2's "governs every build or commit pin" overrides them, but §4.1 also says "this file governs" over the tools, so the mapping line now contradicts the tools unless the reader applies the override.
  - The 07:00 smoke gate is ambiguous.
  - The full-guard-cal prerequisite after the 22:29 rebuild is ambiguous.

Scope: an independent check by Opus. I edited no files, dispatched no subagents, ran no state-changing git, read no `.env` or key, opened no run folder or log of any run, and ran no cal. Read-only git ran from the session worktree, which shares MAIN's object store.

## Inputs (sha256 at reading)
| file | sha256 |
|---|---|
| `flight\AMENDMENT-r6-2026-11-03.md` | `a6384e5e16112a6fce1e713c572db2891bb7b7495aa03b852e1120b3bc5f60ee` |
| `haiku-shadow\B3-commit-repin.diff.txt` | `c6e8ab30a0f67689c8481a5fcfd2d598d1abccea1db866856538f75ff1fc49ea` |
| `haiku-shadow\task2-report.md` (Fix round 3) | `44fb3d61a4c5ea1efb1a8a9a5a76f80d4091cc7b3f35f94c6828614e8399d66e` |
| `haiku-shadow\review-task3.diff` | `8ea0b47741bdb0666e6d8bac5d96a4c63e7e8299c96e4595802abf973abe9d0d` |
| `haiku-shadow\review-task3-fix1.diff` | `64295688938801fd99314faa4e534884369215285859436f288b4e41545b0d4d` |

## Evidence
- **Re-pin, diffed independently** (each current file against its `*.pre-r6-B3.bak`; the recorded diff file was not taken on trust):
  - Each of the 9 files differs only in the lines holding the r6 commit:
    - `gen-launchers-b1.mjs`: 1 line (`--commit` default);
    - the four launchers: 1 line each (`set NATIVELY_FLIGHT_COMMIT=`);
    - `score-b1.mjs`: 1 line;
    - `launch-grader-b1.mjs`: 2 lines (the constant and its comment);
    - `cal-score-b1.mjs`: 1 line (SIT r6);
    - `mutants-score-b1-r6.mjs`: 2 lines (S27, L11 match strings; their mutation target stays r4's commit).
  - In every changed line, the r4 branch (`8e82d225…9232`, T 2026-11-02 20:15, day, deadline) is textually unchanged. Each file holds `8e82d225…` once before and after.
  - `c8cf7c1b` count in the current files: 0. A grep of `bundle-1\smoke` and `bundle-1\flight` tooling (.mjs/.cmd/.ps1/.cjs, excluding backups, md, txt, log, run and grade-r4 folders) finds no remaining `c8cf7c1b`.
  - The sha256s of all 9 files equal the Fix round 3 table.
  - No old launcher sha256 is hard-coded anywhere; the launchers hash themselves with `certutil` at run time.
- **r4 byte-identical:**
  - `cal-score-b1.r4.B3.out.txt` is `cmp`-identical to `cal-score-b1.r4.T1104.out.txt` (previous round).
  - r4 mutants: 36/0, 0 bad controls, 0 fetch attempts.
- **Results (tails read):**

  | run | result |
  |---|---|
  | r6 cal | `CAL PASSED: 142 checks, 0 bad` |
  | r6 mutants | 45/0; S27 and L11 KILLED |
  | reader cal | `CAL PASSED (68 ok)` |
  | dry run | `REFUSED: … 0 start lines for r6 (commit b3cd1b9f T 2026-11-04 10:30)`: it names the new commit and T, and refuses because no data exists yet |

- **MAIN** (read directly, no git):
  - `.git\HEAD` → `refs/heads/fix/coding-style-suffix-all-gemini` = `b3cd1b9fcdc9415bffc5b8879626d22da279206a`.
  - Dist: `dist-electron\electron\llm\haikuShadow.js` defines `shadowKey` (`stored || env.CLAUDE_API_KEY?.trim() || null`), and `LLMHelper.js:2778` passes `shadowKey(this.claudeApiKey)` to `runHaikuShadow`.
- **Code (`git log 8e82d225..b3cd1b9f`, `git diff --stat c8cf7c1b b3cd1b9f`):**
  - 4 commits: `24d0f756`, `c8cf7c1b`, `c4bab4d3`, `b3cd1b9f`.
  - c8cf7c1b → b3cd1b9f touches 5 files (+72/−3). The only production lines:
    - the import of `shadowKey`;
    - `apiKey: shadowKey(this.claudeApiKey)`, inside the existing `if (haikuShadowEnabled()) { try { … } }` before the Gemini legs start;
    - the 4-line `shadowKey` function.
  - The rest is tests, `electron/vitest.setup.ts` and `vitest.config.ts` `setupFiles`.
  - In `haikuShadow.ts:59`, the no-key path logs `haiku shadow: no key; skipped` and writes no record.

## Answers
1. **Is R-B2 consistent with the rest of the amendment?** Only through its global override. §2 (heading, build line, "One condition"), §4.1's start-line rule, §4.3's generator default and dist-rebuild line, §6's HEAD line and §9.1 O3/O4 still name c8cf7c1b as active text (I1, m1). No other active sentence contradicts R-B2's facts. §6 has no slot for the B3 re-pin's records (m4).
2. **Does an active sentence still name c8cf7c1b as the r6 build?** Yes. The sentences are listed in I1 and m1, with exact fix text.
3. **Can the change reach the shown-answer path or the verdict?** No, except through the registered Haiku load.
   - **Shown path:** `shadowKey` is a synchronous, non-throwing `||` chain inside the shadow's own try, so the hedge's sequence, winner, tokens and errors are unchanged.
   - **Behaviour:** the shadow now really calls Anthropic, where c8cf7c1b skipped every call for lack of a key. That network/CPU load is the condition §2 "One condition" and §8 R1 already register.
   - **Verdict:** `vitest.setup.ts` is test-only. In the tools, the commit only keys G3's block slice, and a mismatch refuses loudly (0 start lines); it cannot mis-map. K1 is untouched.
4. **Is the smoke re-run gate unambiguous?** No (I2).
5. **Would the calibrations catch a wrong commit?** Partly (m5).
   - **Caught:** a drift between `score-b1`/`launch-grader-b1` and the cal. S27 and L11 are KILLED, and any other value fails the same G3 case.
   - **Not caught:** the cal keys its synthetic log on its own `SIT.commit`, and nothing ties the tools' commit to the launcher's `NATIVELY_FLIGHT_COMMIT` or to the generator default. A wrong but consistent commit across score/grader/cal/mutants would pass the cal and the mutants and would only refuse at grading, after r6 data exists.
   - **Today all 7 places carry the same 40-hex value, which equals MAIN HEAD** (verified above). The guard's 10b ties launcher to HEAD.

## Findings

### I1 (important): active sentences still pin c8cf7c1b as the r6 build, including the §4.1 mapping rule
§4.1 says "If a tool and this file disagree, this file governs". Read alone, its start-line rule (line 53) names a commit the launcher no longer writes. Only R-B2's "governs every build or commit pin" reconciles them. The same holds for the verdict's condition (§2 line 33) and the arming check (§6 line 153). Fix text:
- §2 heading (line 22): `## 2. The build: MAIN \`b3cd1b9f\` (§9 R-B2; rev 1–4 had \`c8cf7c1b\`)`
- §2 line 23, replace the bullet with: `- **MAIN \`b3cd1b9fcdc9415bffc5b8879626d22da279206a\`** (§9 R-B2) = the r4/r5 build \`8e82d2251646b2e3dd2fbf22bb1831b8bfac9232\` + the Haiku shadow, four commits: \`24d0f756\` (the shadow leg, test first), \`c8cf7c1b\` (review fix round 1), \`c4bab4d3\` (the shadow's key falls back to \`process.env.CLAUDE_API_KEY\` when no key is stored) and \`b3cd1b9f\` (unit tests clear \`NATIVELY_HAIKU_SHADOW\` and \`CLAUDE_API_KEY\`). The launcher pins \`NATIVELY_FLIGHT_COMMIT=b3cd1b9f…\` and the guard refuses any other HEAD. (Rev 1–4 named \`c8cf7c1b\` as the build: history.)`
- §2 line 33: replace "the verdict is about c8cf7c1b with revive ON and the Haiku shadow ON" with "the verdict is about b3cd1b9f (§9 R-B2) with revive ON and the Haiku shadow ON".
- §4.1 line 53: replace "`commit c8cf7c1baeb9e4490621014cee60f249b35ddc16 T 2026-11-04 10:30` (R-T2; rev 2 had 2026-11-03 16:00, rev 3 18:00)" with "`commit b3cd1b9fcdc9415bffc5b8879626d22da279206a T 2026-11-04 10:30` (R-B2, R-T2; rev 1–4 had commit c8cf7c1b…; rev 2 had 2026-11-03 16:00, rev 3 18:00)".
- §6 line 153: replace "MAIN HEAD = `c8cf7c1b…` and branch read" with "MAIN HEAD = `b3cd1b9f…` (§9 R-B2) and branch read".

### I2 (important): the 07:00 smoke gate in R-B2 is ambiguous
R-B2 says the smoke "must show ≥1 Haiku record with no `no key` line, or r6 is not armed". There are four problems:
- **(i) Which gate applies.** R-B2's gate is weaker than O3's (O3 requires SMOKE READ all rows, the `won by` split, and a record with no `error`, non-empty `text` and cache tokens > 0). R-B2 is the later ruling and "governs", so a reader can take it as the whole gate. Under that reading, an error record (a 401, say) passes.
- **(ii) Where "no key" is read.** The no-key path writes no record (`haikuShadow.ts:59`), so the condition can only be read from the smoke's app log, and R-B2 does not say so.
- **(iii) A preflight-VOID smoke.** The smoke at 19:30 was VOID at the harness preflight (Live 1008). R-B2 does not say whether such a smoke can pass. O3's "unless the controller names why it does not touch the flight" would allow controller discretion on the very failure mode just seen.
- **(iv) Another run.** R-B2 does not say whether a second smoke run is allowed before 10:24.

Fix text (replace R-B2's last bullet):

`- **The O3 smoke is re-run on b3cd1b9f** at 2026-11-04 07:00 (precheck 06:54), launched by its scheduled task \`Natively-smoke-b1\`, as the user asked ("do the smoke this morning at 7 am then flight when ready"; T kept at 10:30, "Keep 10:30"). Its gate is every O3 condition (§9.1), read on this run, plus: zero lines containing \`haiku shadow: no key\` in this smoke run's \`natively_debug.log\`. For this re-run O3's "unless the controller names why it does not touch the flight" does not apply: a SMOKE READ with any FAIL (a harness-preflight VOID included) does not pass. No further smoke run is made on 2026-11-04. A gate not passed, with its counts quoted in §6, by 10:24 is R-T3 (a): no flight that day; the next attempt needs the user's explicit yes.`

The strict text above is the default. If the controller prefers to allow one more smoke run, it must say so here with its latest start time (finished and read by 10:24), not leave it to judgement on the day.

### I3 (important): the full guard cal before arming does not cover the 22:29 rebuilt tree, and no rule says whether it must
- §4.3 line 82 requires the full older-row guard cal "re-run once on the rebuilt tree", and R-T3 (a) makes it a 10:24 prerequisite.
- The only full run on disk is `smoke\guard-b1-cal.r6-full.out.txt`, 12:32 on 2026-11-03. That was on the c8cf7c1b tree, before the 22:29 b3cd1b9f rebuild.
- R-B2 lists the re-pin's cals but not this one, so it is unclear whether the 12:32 line still satisfies (a).

Fix text (§4.3 line 82, replace the bullet):

`- **Before any guard can pass:** MAIN's dist is rebuilt from b3cd1b9f (§9 R-B2; rebuilt 2026-11-03 22:29; \`shadowKey\` present in \`dist-electron\electron\llm\haikuShadow.js\` and passed in \`dist-electron\electron\LLMHelper.js\`; rev 1–4 said c8cf7c1b), and the full older-row guard calibration (\`guard-b1-cal.mjs\` under the preload, all cases) is re-run once on that rebuilt tree, after 22:29 (the 12:32 run predates the rebuild and does not count); its result line goes in the arming record.`

If the controller rules the 12:32 run still valid, it must say so in R-B2 with the reason. For example, the cal never reads MAIN's dist; this check did not verify whether it does.

### m1 (minor): the remaining c8cf7c1b mentions in active text
- §4.3 line 73: replace "default `--commit` c8cf7c1b…" with "default `--commit` b3cd1b9f… (§9 R-B2; c8cf7c1b… until fix round 3)".
- §9.1 O3 line 288: replace "the smoke on c8cf7c1b" with "the smoke on b3cd1b9f (§9 R-B2; rev 1–4 said c8cf7c1b; the 19:30 smoke on c8cf7c1b was VOID)".
- §9.1 O4 line 289: replace "restored byte-identical to c8cf7c1b" with "restored byte-identical to b3cd1b9f (§9 R-B2)". `passes\` is not among the 5 changed paths, so the content is the same.
- §8 R2, §9.1 O7 and the §7 rev 1 entry are history. No change is needed beyond m3.

### m2 (minor): the key's source and O6 are now stale
- **§2 line 27.** "key `CLAUDE_API_KEY`" no longer describes the code. Replace it with: "key: the CredentialsManager-stored Claude key if any, else `process.env.CLAUDE_API_KEY` trimmed (`shadowKey`, c4bab4d3; the value is never logged or recorded)".
- **§9.1 O6, third bullet.** "so the app uses the `.env` key (via dotenv)" was false on c8cf7c1b (R-B2's root cause). Append: "(Corrected by R-B2: on c8cf7c1b the app used no key, because `USE_OLLAMA=true` builds the helper without env keys; from b3cd1b9f the shadow falls back to `process.env.CLAUDE_API_KEY`, the `.env` line hs3 tests.)"
- **§8 R2.** Append: "The `shadowKey` fallback (c4bab4d3) has made no app call yet; the first is the 2026-11-04 07:00 smoke (R-B2)."

### m3 (minor): R-T3 (a) and the header do not name the R-B2 work
- **R-T3 (a).** After "the §4.1 T edit and its cal/mutants/dry run/review," insert: "the R-B2 commit re-pin and its cals and Opus review,".
- **Header.** After the R-T3 line, add: "- **Controller ruling R-B2** (§9, 2026-11-03 22:3x TST, before any r6 data) moves the r6 build from c8cf7c1b to b3cd1b9f; it was added after rev 4, not by a revision, and is checked by `AMENDMENT-r6-CHECK5.md`."
- **§7.** Add a matching entry with the same text.

### m4 (minor): §6 has no line for the B3 re-pin
After §6 line 155, insert:

`- the R-B2 re-pin: backups \`*.pre-r6-B3.bak\`, diff \`haiku-shadow\B3-commit-repin.diff.txt\`, the r6 and r4 cal lines (142/0 each, r4 output identical), r6 mutants 45/0 and r4 36/0, reader cal 68 ok, \`SHADOW MOVES PASSED\`, the dry run naming \`commit b3cd1b9f T 2026-11-04 10:30\`, and its Opus review; the code reviews \`task3-review.md\` / \`task3-rereview.md\` and the landing (\`land-haiku-shadow-key.sh\`, ~22:28);`

### m5 (minor): no calibrated check ties the tools' commit to the launcher's
The cal is self-referential on the commit (Answer 5). Add to §6, as a pre-arming read:

`- one read-only command listing the 40-hex commit in the four launchers (\`set NATIVELY_FLIGHT_COMMIT=\`), \`gen-launchers-b1.mjs\`'s default, and r6's constant in \`score-b1.mjs\`, \`launch-grader-b1.mjs\` and \`cal-score-b1.mjs\`, with MAIN HEAD beside it: all eight equal, quoted;`

(This check did that read on 2026-11-03 22:3x: all equal `b3cd1b9f…` = HEAD.)

## Not covered
- **The guard was not run.** This check did not show that the guard's 10b, b1-proofs, hs2 and stale-dist rows pass on the b3cd1b9f tree, or that the full guard cal passes there (I3).
- **dotenv was not verified.** This check did not confirm that the Electron main process loads `.env` into `process.env` under `USE_OLLAMA=true`. Only the 07:00 smoke can prove the fallback live (I2).
- **The task 3 Opus reviews were not re-read.** Fix round 3's own concern 3 (the Opus review of the re-pin is still to be done) is not satisfied by this check, which is scoped to consistency.
- **The smoke's night-gate/waiver coverage was not checked.** Whether the 2026-11-04 waiver covers the 06:54 smoke precheck is unknown.
- **The launchers' other generated content** (other than the diffed line) was trusted from the generator's read-back, not re-derived.
