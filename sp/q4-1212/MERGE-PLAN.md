# q4-1212 merge plan: feat/local-llama-answer-guard (A) and feat/router-length-guard (B)

Written 2026-12-13. This was a read-only review. Nothing was merged, checked out, built or tested; vitest, tsc and the app were not run, because a smoke was using the CPU. The USER decides and runs every command below.

## Verdicts
| Branch | HEAD | Verdict |
|---|---|---|
| A feat/local-llama-answer-guard | 9c0c6da0 | **READY AFTER FLIGHTS** (smoke + F1). No blocking findings. |
| B feat/router-length-guard | d3b9e500 (= A + 2) | **READY AFTER FLIGHTS** (F2), and only after A. No blocking findings. |

## Refs (as of this review)
- **MAIN checkout:** C:\Users\sotka\OneDrive\Masaüstü\natively-cluely-ai-assistant, on `fix/coding-style-suffix-all-gemini` @ 54025643 (2026-12-04, "the 2026-12-04 baseline flight record"). This is the working main line; the merge target below.
- **`main`:** points to dfb16bb1. That is an ancestor of the MAIN line, 0 ahead and 473 behind. Merging A or B into `main` would also bring in those 473 MAIN-line commits, so do not use `main` as the target unless you mean to.
- **A's base:** merge-base(A, MAIN line) = 54025643, the MAIN line's own tip. The merge is a fast-forward and has no conflicts.
- **A:** 19 commits (a85694b0 .. 9c0c6da0). 24 files, +3,367 / -28. About 2,400 of those lines are tests.
  - New: answerGuard.ts, answerGuardChat.ts, llamaServer.ts, llamaLocal.ts, plus 11 test files.
  - Modified: IntelligenceEngine, LLMHelper, ipcHandlers, WhatToAnswerLLM, qwenFallback, main.ts, faultDrill, vitest.setup.
- **B over A:** 2 commits (4b488ff6, d3b9e500). 7 files, +52 / -20: routerArbiter, routerWiring, turnFeed, main.ts (1 line), the hour-read REASONS list, and 2 test files.

## Conflicts
- `git merge-tree --write-tree --name-only` reports no conflicts for any of these merges:
  - MAIN line + A: tree 3d8ce554
  - MAIN line + B: tree 9dd38395
  - `main` + B: tree 9dd38395
- **Uncommitted changes in MAIN:** this session's sandbox refused `git -C <MAIN> status`, so the full list could NOT be read.
  - What was checked instead: the working-tree blobs of all 15 tracked files that A and B modify are byte-identical to the MAIN-line HEAD.
  - None of the 15 files that A adds exist in MAIN yet.
  - So the merge clobbers nothing on those paths. Still run step 0 below before merging.

## Findings (A, whole diff)
No blocking findings.

**Important**
- **I1. The verbal answer guard is default ON and has never flown a full flight.** It changes the head of every hands-free answer: hold, retry through the redirect, strip, or the named no-answer "answer guard: <kind> — ask again".
  - Code: answerGuard.ts:12-17 (default on); WhatToAnswerLLM.ts ~456-517 (wiring) and ~589-595 (no-answer).
  - Evidence so far: the q4-1210 smoke and the calibration (0 false trips in 6,218 Gemini answers). F1 is its first hour.
  - Kill switch: `NATIVELY_ANSWER_GUARD=0`.
- **I2. `NATIVELY_LOCAL_LLAMA=1` replaces the Ollama backup; it does not add to it.**
  - qwenFallback.ts:244 skips the Ollama warm-up. LLMHelper.ts ~3636 (`qwenGate`) declines the Qwen leg (`llama-unavailable` / `llama-down`) whenever llama-server is not ready.
  - So a machine that has the flag on but no exe, no model, no NVIDIA GPU, too little VRAM (< 13,900 MiB) or too much commit has NO local backup at all, not even Qwen3.8 on Ollama.
  - The failure is graceful (a log line, then Gemini-only hedging; the late decline at LLMHelper.ts ~3807 falls back to the real 3.1-lite back). But it means the default-on step must not flip the code default (see "Default-on" below).
- **I3. Process: neither branch carries a pass record.** User rule: every pass goes to passes/<run>.md + INDEX.md, committed with the change it measures. The smoke, F1 and F2 records must be committed on A / B before the merge.

**Minor**
- **m1. answerGuard.ts:31: meta_subject also matches ordinary spoken openers.** Checked with node; each of these returns true:
  - "User authentication needs two factors."
  - "User data needs encryption at rest."
  - "The user wants low latency, so I would cache."
  - Path: only the verbal path (the typed paths only observe). Cost: one retry; if both answers open that way and are a single paragraph, the named no-answer.
  - F1 should list every `guard: trip kind=meta_subject` with its answer.
- **m2. answerGuard.ts:79-97: an unfenced typed/screenshot answer that opens with `[` or `{` is held until a sentence end or 160 characters.** This costs latency only; it never loses text (a final trip passes the original through).
- **m3. answerGuardChat.ts:16: every typed, screenshot, code-hint, brainstorm and refine answer now writes a `guard:` line to verbal-diag.log** (with `path=`). Any log reader that counts `guard:` lines must filter on `path=`.
- **m4. llamaServer.ts:89 passes `--cache-ram 24576` (prompt cache in host RAM), and the commit check (LLAMA_COMMIT_MB 16,400, :47) does not count it.** It was measured over 60 answers only; growth over a longer meeting is unmeasured.
- **m5. llamaServer.ts:78-79 hard-codes the default paths** `~/natively-models/llama.cpp/b13016/llama-server.exe` and the GSQ gguf name. On another machine this gives "UNAVAILABLE missing exe/model" (graceful). The overrides are `NATIVELY_LLAMA_EXE`, `NATIVELY_LLAMA_MODEL` and `NATIVELY_LLAMA_PORT` (default 8092).
- **m6. A typo in NATIVELY_ANSWER_GUARD or NATIVELY_LOCAL_LLAMA, or LOCAL_LLAMA=1 with QWEN_FALLBACK=0, makes the app refuse to start** (main.ts ~3836-3853, app.exit(1)). This is by design (rule 11), but a launcher typo blocks the whole interview, so check the launcher env once.
- **m7. What A writes and spawns.**
  - With the llama flag ON: it writes `~/.natively/llama-server.pid` and `~/.natively/llama-server.log` (the log is truncated each meeting). It spawns llama-server.exe (~16.4 GB commit, ~13.4 GB VRAM), a detached watchdog (the Electron exe with ELECTRON_RUN_AS_NODE=1), and powershell (CIM), nvidia-smi, netstat and taskkill.
  - With the flag OFF: nothing is spawned, unless `~/.natively/llama-server.pid` exists. In that case the app-start cleanup runs powershell to read that pid's command line, and taskkill if it is ours (llamaServer.ts:321-334).
  - `process.on('exit', killLlamaSync)` is always registered; it does nothing when no server was started.
- **Debug leftovers:** none found. There are no TODO, debugger or trace calls; the `q4-121x` tags in comments follow the project's style.
- **Cross-task interactions checked; all hold:**
  - guard × Qwen leg: a retry trip re-allows the leg through `qwenTried.delete`.
  - guard × the cue block: cues are buffered until the guard passes.
  - guard × the model-source sentinel on the typed paths: sentinels are moved ahead of the text.
  - guard × supersede on gemini-chat-stream: `it.return()` runs in the finally.
  - llama readiness × the breaker back: there is a late-decline fallback.

## Findings (B, delta over A)
No blocking findings.

**Important**
- **I4. routerArbiter.ts:223: the long-question rule (20 or more dispatched words go to the pipeline, reason=long-question) has no flag.**
  - To undo it you must revert 4b488ff6, or set `NATIVELY_LIVE_ROUTER=0`, which also turns off every Live answer.
  - Replay of 7 live40 flights: 12 turns move. 5 of those were graded not acceptable; the other 7 move too, at about +3.4 s to the first word.
  - F2 must show that this pays off.

**Minor**
- G1-review M1, M3, M4 and M5 are still parked.
  - M1: an in-place supersede keeps the head text, so a merged long turn can still be decided Live.
  - M5: spoken lead-ins can push short questions past 20 words; this is unmeasured on live40.
- **Interaction with A:** the moved turns run through WhatToAnswerLLM. There they meet the default-on guard (I1) and, with llama on, the Qwen4 leg. F2 runs on A's code plus B, so this is covered only if F2 is flown on d3b9e500 (it is: the f2-guard launcher).

## Ride-alongs
- **Commits:** all 21 commits (A 19, B 2) belong to these features, and every changed path is under `electron/`. There are no lab files, scratch scripts, .env files or logs.
- **Personal data:** none found in the added lines. Searched for names, employers, home paths, emails and keys.
  - The only personal-looking strings are test-fixture paths built with `path.join(home, 'natively-models', ...)`.
  - The `MAIN_ROOT` path with the user name in router-hour-read.mjs was already there and is already public; B changes only its REASONS line.
  - The commit author email is the one already on every commit in the public fork.
- **Not riding along:** the dirty files in this worktree (whole-turn: ipcHandlers.typedPrompt.test.ts, interview60.report.md, natively_debug.log.1, out-*.txt, sim-gates.mjs) are on a different branch and are not part of A or B.

## Default-on after the merge
| Switch | After merging A (+B) | Off / undo |
|---|---|---|
| NATIVELY_ANSWER_GUARD | **ON** (unset = on). Covers the verbal path (retry/strip/no-answer) plus the typed, screenshot, code-hint, brainstorm and refine paths. On those paths it strips `Thinking...` heads, trips on unfenced error objects, never replaces an answer, and only observes meta_subject. | `NATIVELY_ANSWER_GUARD=0` |
| NATIVELY_LOCAL_LLAMA | **OFF**. The Qwen fallback stays on Ollama (Qwen3.8) exactly as before. | (unset) |
| Router long-question rule (B) | **ON** whenever the router is on (NATIVELY_LIVE_ROUTER unset = on). | revert 4b488ff6 |
| NATIVELY_DRILL_GUARD | harness only; refused when packaged or without AUTOSTART | (unset) |

**Making Qwen4 the default backup** (the brief's goal) is a separate step, after F1 and with the user's OK:
- Set `NATIVELY_LOCAL_LLAMA=1` in the user's own launcher / user env on THIS machine.
- Do not change the code default: that would remove every local backup on machines without the Qwen4 files (I2).
- If a code default is ever wanted, it first needs an "unavailable → Ollama" fallback, a new change with its own test and flight.

## Merge order and commands (for the USER; nothing here has been run)
Use merge commits (`--no-ff`) so that each branch can be rolled back with one revert. All commands run in the MAIN checkout.

```
cd "C:\Users\sotka\OneDrive\Masaüstü\natively-cluely-ai-assistant"
# 0. Preconditions
git rev-parse --abbrev-ref HEAD          # expect fix/coding-style-suffix-all-gemini
git rev-parse HEAD                       # expect 54025643...; if it moved, re-run the merge-tree check below
git status --porcelain                   # nothing staged; no dirty file under electron/llm, electron/services, electron/main.ts, ipcHandlers, IntelligenceEngine, LLMHelper, vitest.setup
git diff --cached --name-only            # must be empty (the index is shared with other sessions)
git merge-tree --write-tree --name-only HEAD feat/router-length-guard   # one tree id, no conflict lines

# 1. After the smoke + F1 pass, with their pass records committed on A
git merge --no-ff feat/local-llama-answer-guard -m "merge: Qwen4 llama.cpp backup (flag off) + answer guard on all answer paths (q4-1212)"

# 2. After F2 passes, with its pass record committed on B
git merge --no-ff feat/router-length-guard -m "merge: router sends 20+ word questions to the pipeline (q4-1212 G1)"

# 3. Rebuild MAIN's dist before the next real use (cwd = MAIN), then the gates: vitest (from a temp cwd with --root MAIN), tsc root + tsc -p electron/tsconfig.json (baseline 6)
```
- Do not push until you have decided, separately, to push to the public fork.
- If F2 fails, skip step 2. B stays a branch, and A is unaffected.

## Rollback
- **A:** `git revert -m 1 <merge-A>`. For a fast stop without a commit, set `NATIVELY_ANSWER_GUARD=0` and leave `NATIVELY_LOCAL_LLAMA` unset.
- **B:** `git revert -m 1 <merge-B>`. Revert B first if both have to go.

## What the pending flights must show before the merge
**Smoke (wt-llama 9c0c6da0, NATIVELY_LOCAL_LLAMA=1)**
- obs 1-5, 7 and 8 PASS. Obs 6 (tray Quit) is checked later by the user.
- The probe line logs commit and VRAM numbers and the start is not refused.
- Compared with smoke 3: Qwen4 first token ≈ 4.5 s or better; guard held 0 chars on clean answers; kill → gone ≈ 328 ms; no llama-server.exe or watchdog left after quit; `~/.natively/llama-server.pid` removed.

**F1 (wt-llama, Qwen4 on, guard on)**
- 47/47 run, with in-app 0 wrong.
- Good answers within ~5-7 of the 12-04 baseline (42 and 41 of 47) and of the same-day bare arms (3.5-lite HIGH, 3.1-lite LOW).
- **Guard:**
  - 0 `answer guard final` and 0 "ask again" on undrilled items.
  - Every `guard: trip` listed with its kind and model, and judged true or false. Any false meta_subject trip on a real answer is a finding (m1).
  - Typed / screenshot items: only `pass` lines or justified trips; 0 clean answers changed.
- **Qwen4:**
  - The EF (Qwen4-answered) items are answered and graded, with no empty answers.
  - Available RAM min ≥ ~9.9 GB (q4-1210 -lm none), commit max < 90%, VRAM peak, Broadcast fps.
  - No `UNAVAILABLE` or `down` mid-meeting.

**F2 (wt-guard d3b9e500)**
- RH05 / RH09 / RH07: better grades than F1 (the replay predicts that 5 not-acceptable turns move).
- First word +~3.4 s on moved turns only.
- `reason=long-question` on 0 RE items.
- Everything else inside noise (~7), with 0 wrong.

## Not shown
- No test, tsc or build was run in this review (smoke CPU rule); the suite and tsc numbers are the task reports' (2,807 / 2,799; tsc 6 → 6).
- MAIN's full `git status` was not readable from this session; only the touched paths were verified.
- Behaviour with a call app (Zoom/Meet) using the GPU beside Qwen4 is untested.
- How the guard behaves on non-Gemini answers (Qwen4) is unmeasured until F1's EF items.
