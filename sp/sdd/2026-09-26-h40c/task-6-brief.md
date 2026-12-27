# Plan: h40c — post-h40b fixes and the verbal hedge (2026-09-26)

**Goal.** Land, behind two default-off env flags, (a) the follow-up parent restore and (b) the verbal hedge (3.5-lite HIGH front, 3.1-lite LOW raced in at 5 s, first token wins, loser aborted); fix the two flight instruments (paraphrase attribution; blind pairs without the parent); validate the follow-up fix offline on scenario50 captured prompts under a pre-registered rule; prepare flight h40c (hedge ON, follow-up OFF) with a pre-registration, launcher, guard and a ready-but-unrun registration; verify no regressions; report.

**Architecture.** Electron main process, TypeScript under `electron/`. Verbal answers: `IntelligenceEngine.runWhatShouldISay` → `prepareTranscriptForWhatToAnswer` + `pinSettledQuestion` → `WhatToAnswerLLM.generateStream` (head `__model_source__` sentinel, filter chain, `nameStallSwitch`, `withVerbalFallback`) → `LLMHelper.streamGeminiWithStallFallback` → `streamWithGeminiModel(…, stop)`. Flight harness in `electron/test/golden/*.mjs` (judge, metrics, prompts capture, answers passes). Two new pure modules carry the flags: `electron/llm/followUpParent.ts`, `electron/llm/verbalHedge.ts`.

**Tech stack.** Node 20 / Electron 33, `@google/genai` 1.44, vitest 2.1.9 (fake timers), esbuild transpile build (`scripts/build-electron.js`), PowerShell 5.1 launchers via Windows Task Scheduler, Opus grading agents with the frozen `interview60.grader-prompt.md`.

**Spec.** `docs/superpowers/specs/2026-09-24-verbal-hedge-proposal.md` (policy = `electron/test/golden/hedge-live.policy.mjs` `runHedge`, probed PROCEED in `passes/2026-09-25-hedge-probe-result.md`); the h40b findings in `passes/2026-09-26-h40b-result.md`; the brief `SP\sdd\plan-h40c-brief.md`.

**Paths.** `MAIN = C:\Users\sotka\OneDrive\Masaüstü\natively-cluely-ai-assistant` (branch `fix/coding-style-suffix-all-gemini`, HEAD 07a0e5e). `SP = C:\Users\sotka\AppData\Local\Temp\claude\C--Users-sotka-OneDrive-Masa-st--natively-cluely-ai-assistant--claude-worktrees-nifty-lederberg-49681a\9c5886c7-cdbd-48af-b8bc-e9275012ec64\scratchpad`. In PowerShell resolve MAIN as `$repo = (Resolve-Path (Join-Path $env:USERPROFILE 'OneDrive\Masa*\natively-cluely-ai-assistant') | Where-Object { Test-Path (Join-Path $_.Path '.git') } | Select-Object -First 1).Path`.

## Global constraints (every task)

- Rule-8 calibration for every check that decides something: run it on a known case, and prove it can fail (break the code, watch the test fail).
- TDD: failing test first, watched failing, for every code change.
- Tests: run MAIN's vitest from a temp cwd with `--root <MAIN>` (cwd-relative writes must not land in MAIN); timed-out tests can corrupt the next (serial queue exists, a63dc09). No `npx`; from PowerShell use `cmd /c "npm run ..."`. Two type-check gates: root `tsc` and `tsc -p electron/tsconfig.json`. The latter has 6 pre-existing errors (record them in Task 0; require "no NEW errors"): `electron/audio/GeminiLiveRouter.ts(125,44) TS2339 'length' on never`; `electron/ipcHandlers.ts(~3433,18) TS2339 'canceled' on string[]`; `electron/ipcHandlers.ts(~3433,38) TS2339 'filePaths'`; `electron/ipcHandlers.ts(~3436,31) TS2339 'filePaths'`; `electron/knowledge/KnowledgeOrchestrator.ts(349,35) TS2322 CompanyDossier→null`; `electron/knowledge/KnowledgeOrchestrator.ts(351,25) TS2322`. Compare by file+code+message, not line numbers (scratchpad `hc-tsc.mjs` shows the normalisation). Build: `cmd /c "npm run build:electron -- --force"` from MAIN; verify a marker per change in `dist-electron` with a timestamp (builds capture concurrent edits: check ListAgents and `.ts` mtimes before and after the build).
- Never start the Electron app from a Claude session (it reads a shadow credentials store); a live app exercise goes through a Windows scheduled task (`SP\register-natively-task.ps1` shape; the h40b task's settings: 5 h limit, AllowStartIfOnBatteries, DontStopIfGoingOnBatteries, WakeToRun) or is handed to the user. Stop the app only via `node electron/test/golden/interview60.run.mjs app:stop`.
- Keys live in `.env`/shell only; never print, read or copy key values; never read or edit `credentials.enc`.
- Commits are made by the CONTROLLER only, via `SP\commit-main-paths.ps1` (private index + compare-and-swap); implementers never run `git commit/add/stash`. Read-only `git -C <MAIN> status --porcelain` / `git diff` are allowed. Never stage the user's uncommitted files: `natively_debug.log.1`, `electron/test/golden/interview60.chains.json`, `electron/test/golden/interview60.report.md`, `resume_prompt.txt`, `retry_claude_print.bat`, `electron/test/golden/openrouter-probes/`, `openrouter.probe.mjs`, `zai-probes/`, `zai.probe.mjs`. Never `git stash`, `git add -A/-u`, push. New repo files are written with LF line endings (the commit script refuses CR).
- Committed pass records are never hand-edited or regenerated for old runs; the attribution fix is proven on COPIES of the h40a/h40b run folders in the scratchpad.
- holdout40 is NEVER used to tune or validate the follow-up fix.
- Gemini quota: lite models 500 requests/model/day, reset 10:00 local (07:00 UTC). Every live call is budgeted below; the replay must fit ~120 requests on 3.1-lite; if the ledger says it does not fit, the task says so and schedules after 10:00 tomorrow. Full Flash models (20/day) are not used.
- Throwaway scripts live in the scratchpad; `.cmd`/`.ps1` files are ASCII-only; paths contain the non-ASCII "Masaüstü" (PowerShell: resolve MAIN with the `.git`-filtered `Masa*` wildcard; use `-LiteralPath`).
- Surgical changes; no refactors; match existing style (comments explain the measured reason, as the neighbours do).
- Flags default OFF: `NATIVELY_FOLLOWUP_PARENT` and `NATIVELY_VERBAL_HEDGE`. Accepted values: `1` = on; unset/empty/`0` = off; anything else throws at the call (a typo must not fly silently OFF). h40c flies hedge ON, follow-up OFF.

**Standard commands** (PowerShell; `$SP`, `$repo` as above):

```powershell
# one test file (from a temp cwd)
New-Item -ItemType Directory -Force "$SP\vitest-cwd" | Out-Null; Push-Location "$SP\vitest-cwd"
& node "$repo\node_modules\vitest\vitest.mjs" run --root "$repo" --config "$repo\vitest.config.ts" electron/llm/followUpParent.test.ts
Pop-Location
# full suite (same cwd; record the counts line "Tests  N passed | M skipped (T)")
# tsc gates (absolute -p; no cwd dependence)
& node "$repo\node_modules\typescript\bin\tsc" -p "$repo\tsconfig.json" --noEmit --pretty false
& node "$repo\node_modules\typescript\bin\tsc" -p "$repo\electron\tsconfig.json" --noEmit --pretty false
# build
Push-Location $repo; cmd /c "npm run build:electron -- --force"; Pop-Location
```

Task dependency map: T0 → {T1 → T2}, T3, T4 are independent of each other (T1, T3, T4 touch disjoint files; T2 needs T1's export). T5 after T1–T4. T6 needs T3 + T5's build. T7 needs T4 + T5's build. T8 needs T4 (guard markers); its pre-registration text can be drafted any time. T9 last.

---


---

## Task 6 — Offline validation of the follow-up fix (after Task 3 + Task 5 build; live Gemini calls)

**Files (all scratchpad):** `SP\followup-replay\PREREGISTER-followup-replay.md` (written and mtime-stamped BEFORE any model call; the controller may also commit it as `passes/PREREGISTER-followup-replay.md`), `SP\followup-replay-build.mjs`, `SP\followup-replay-blind.mjs`, `SP\followup-replay-decide.mjs`, outputs under `SP\followup-replay\`.

**Pre-registered rule (write verbatim into the file before step 5):**
> Roster: scenario50, run `2026-09-22T08-22-50-s50m` (the newest scenario50 hour with captured prompts). Items: its 10 follow-ups whose captured prompt carries no parent line: S1Q04F S1Q05F S1Q06F S1Q07F S1Q08F S2Q04F S2Q05F S2Q06F S2Q07F S2Q08F; an id whose parent answer is absent from the hour's log is dropped before the run and named. Arms on gemini-3.1-flash-lite at LOW, 3 reps each, temperature 0.4 (the answers pass's own): A = the captured prompt exactly as the app sent it (parent absent); B = the same prompt with the parent exchange restored by the BUILT `withParentExchange` → `prepareTranscriptForWhatToAnswer` → `pinSettledQuestion` (flag on), the outer message bytes untouched. Instrument calibration before any call: with the flag off the rebuild reproduces every captured prompt of the run byte for byte. Grading: blind, both arms shuffled per item under anonymous keys, `question` = `questionForGrader` (carries "[Follow-up to: parent]"), Opus agents with the frozen grader prompt (stamp recorded), grader model recorded from the transcripts. Decision over the 30 (item, rep) pairs, in this order: (1) wrong(B) > wrong(A) → FAIL; (2) acceptable(B) − acceptable(A) ≥ +5 → PASS (the fix earns a pre-registered flight on a non-holdout roster); (3) delta ≤ +1 → FAIL (the flag stays off; the diagnosis is re-examined); (4) otherwise INCONCLUSIVE: one more replay of the same design on s50l is allowed after the quota resets, and its result is read by the same rule pooled with this one. Budget: 60 requests on 3.1-lite plus retries; not started unless the day's ledger shows ≥ 100 headroom. Nothing here touches holdout40.

- [ ] **Build script** `SP\followup-replay-build.mjs <run-dir> <out-dir> [--calibrate]`: loads the BUILT modules via `createRequire(MAIN/package.json)` — `dist-electron/electron/llm/followUpParent.js` (`withParentExchange`), `llm/transcriptCleaner.js` (`prepareTranscriptForWhatToAnswer`), `llm/lastInterviewerTurn.js` (`pinSettledQuestion`) — and MAIN's `interview60.judge.mjs` (`pairAnswers`) + `interview60.lib.mjs` (`logSince`). For each captured prompt: split `user` at `INTERVIEWER JUST SAID:\n` and at the first of `\n\nTHE LIVE LISTENER` / `\n\nYOUR RESPONSE`; parse the block's lines into turns (`[INTERVIEWER]`→interviewer, `[ME]`→user, `[ASSISTANT]`→assistant; timestamps = line index); `settled` = the last interviewer line verbatim (the pinned question); `window` = the lines before it; rebuilt block = `pinSettledQuestion(prepareTranscriptForWhatToAnswer(withParentExchange(window, history, NOW, env), 12), settled)`; `user' = before + rebuilt + after`. `--calibrate`: `env = {}` (flag off), `history = []`, for ALL ids in `interview60.prompts.json` → every `user'` must equal `user` → print `CALIBRATION OK <n>/<n>` or the mismatching ids (exit 1). Without `--calibrate`: for the 10 ids, `history = [{ text: <parent's answer from pairAnswers(...).find(id === chain).answer>, questionContext: <the parent's captured block's last [INTERVIEWER] line>, timestamp: NOW - 1000 }]`, `env = { NATIVELY_FOLLOWUP_PARENT: '1' }` → writes `prompts.A.json` (captured bytes) and `prompts.B.json` (rebuilt), prints per id the two inserted lines, and a second calibration: the same rebuild with `env = {}` must return the captured bytes (the flag gates the BUILT module — the default-off proof at dist level). Exit 2 if a parent answer is missing (name it).
- [ ] Run `--calibrate` on s50m → expected `CALIBRATION OK 44/44` (or the exact exceptions; an exception means the reconstruction is not the real builder for that id — exclude it only if it is not one of the 10, otherwise stop and report). Prove it can fail: run `--calibrate` with a deliberately altered `settled` (env `REPLAY_BREAK=1` appending a word) → mismatches reported. Then build the arms; inspect `prompts.B.json` for S1Q04F: block must read `[INTERVIEWER]: <parent lowercased>\n[ASSISTANT]: <parent answer lowercased>\n[INTERVIEWER]: How would you reduce the sorting cost …`.
- [ ] Blind builder `SP\followup-replay-blind.mjs`: reads the six answers files (below), per id 6 entries (A r1-3, B r1-3) shuffled with the seeded rng from `flash-h40b-blind-pairs.mjs`, keys `${id}#${n}`, `question: J.questionForGrader(tlItem, tl.items)`, `PER_FILE = 4` → `pairs.blind-1..3.json` + `key.blind-*.json` in `SP\followup-replay\blind\`. Decide script `SP\followup-replay-decide.mjs`: merges verdict files with keys, `J.verdictOf` per item, per arm counts, per-(id,rep) pairing, prints the four-step rule's outcome. Calibrate decide on two synthetic verdict sets: (all B acceptable, all A weak) → PASS; (identical) → FAIL; (B acceptable 3 more than A) → INCONCLUSIVE.
- [ ] Write `PREREGISTER-followup-replay.md` (rule above + the ids actually kept + the grader-prompt stamp from `J.graderPromptVersion()`); record its mtime. Controller may commit it to `passes/` now.
- [ ] **Quota decision.** Re-run `SP\quota-ledger.mjs`. Proceed only if `500 − used(3.1-lite) ≥ 100` (60 requests + retry margin). Otherwise write `SP\followup-replay\DEFERRED.txt` naming the count and schedule the run after 10:00 tomorrow (a scheduled task or the controller's cron), and tell the user in the report.
- [ ] **Run the arms** (PowerShell from MAIN, `--env-file=.env` loads the key; never echo it), alternating arms: A r1, B r1, B r2, A r2, A r3, B r3:
```powershell
$env:NATIVELY_ROSTER='scenario50'; $env:NATIVELY_SCENARIOS='S1,S2'
$ids='S1Q04F,S1Q05F,S1Q06F,S1Q07F,S1Q08F,S2Q04F,S2Q05F,S2Q06F,S2Q07F,S2Q08F'
Push-Location $repo
cmd /c "node --env-file=.env electron\test\golden\interview60.answers.mjs --model gemini-3.1-flash-lite --thinking LOW --captured ""$SP\followup-replay\prompts.A.json"" --tag fparent-A-r1 --only $ids"
# … B-r1, B-r2, A-r2, A-r3, B-r3 likewise (tags fparent-B-r1 etc.)
Pop-Location
```
  Expected per run: `ANSWER-ONLY PASS  model=gemini-3.1-flash-lite  variant=fparent-… thinking=LOW  prompts=captured … 10 spoken questions`, 10 answered lines, a file `electron\test\golden\interview60.answers.gemini-3.1-flash-lite_fparent-<arm>-r<n>.json`. After all six: `Move-Item -LiteralPath` each into `SP\followup-replay\`. Record the total requests made (10 per run plus any TRANSIENT retries) in the ledger.
- [ ] Build blind pairs; grade with Opus agents (one per file, the frozen prompt with `<PAIRS_FILE>`/`<VERDICTS_FILE>` substituted; write `verdicts.blind-N.json` beside); read the grader model id from each agent transcript; run decide → save `SP\followup-replay\RESULT.txt` with the verbatim output; write `SP\followup-replay\2026-09-26-followup-replay-result.md` applying the rule (the controller may commit to `passes/`).

---
