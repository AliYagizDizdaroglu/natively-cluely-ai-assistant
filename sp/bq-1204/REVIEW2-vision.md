# REVIEW2-vision (Opus, 2026-12-05, scoped re-review of the vision fix round)

**Verdict: GO.** B1-B7, S1, S2, S4, S5 and the three vacuous tests are fixed in the code as REPORT-harness.md says. The main night's
code and arguments are unchanged. Nothing found blocks the unattended night. Four should-fix items below, all about the morning
edge or lost data, none about the night's numbers.

Evidence (this session): `node --test test/*.test.mjs` **187/187 pass, 0 fail**. `node dry-run.mjs`: **NIGHT DONE 14 complete, 0 voided,
VERDICT SWITCH-WORTHY** (fake answers). PREREG.frozen.md SHA256 = **E719E8F9AD01EDB0781285856D649A22767476E40C4AFC7CF2745D61FE6E9477**
(= lib/plan.mjs FROZEN_SHA256; PREREG.md identical). Files changed after 23:13: clients.mjs (00:55) plus the vision/check/chain files only.
night.mjs, lib/runner.mjs, lib/plan.mjs and lib/env-real.mjs were not touched. In clients.mjs the text-only llama and Ollama bodies are
pinned byte-for-byte (fix1.test.mjs:158, :162) and pass. Nothing was run for real: no chain, night, vision, check, model or server.

## Fixes verified in code
| # | Verified at | Note |
|---|---|---|
| B1 | vision-env.mjs:51 sends `vision/img-app/<id>.jpg` as `data:image/jpeg`; vision-core.mjs:27 records LLMHelper.ts:958-965 | img-app/*.jpg exist (15-21 KB), sizes.json present |
| B2 | vision-run.mjs:43, :47, :55: start-failed -> `failed.add`, `continue`, later blocks skipped | stop only on WoW/unload/thermal/time/REFUSED |
| B3 | vision-run.mjs:35-37, :41-61: `status` set before every return/break; finally writes it | |
| B4 | vision-core.mjs:64-85: word-boundary multi-word keywords OR `def/class <stub>`; 5 decoys | the decoy "Of course..." no longer counts |
| B5 | ollama-bonsai-check.mjs:29 (SKIPPED-LATE after 10 min), :30 (create timeout min(10, cap-elapsed-3)), :45 (rm after any attempt), :52 (taskkill /T on the CLI); chain.mjs:13-17 runStepTree tree-kill, check timeout 20 min | |
| B6 | vision-core.mjs:106-113: `complete`, `viable:null`, INCOMPLETE reason, comparison rates only | |
| B7 | vision-core.mjs:89-93 visionWindow (same-morning 08:40, no start >= 08:30); vision.mjs:19 refuses; chain.mjs:32 night timeout = next 08:30, :35 skipped=late | |
| S1/S2/S5 | vision-run.mjs:18-20, :29 + :61, :74 | |

## The questions asked
- **Chain order**: check (20 min tree-kill) -> `night.mjs --stop-at 08:00` (timeout = next 08:30) -> `vision.mjs --stop-at 08:40` only if READY and before 08:30. A failure or throw in one step never blocks the next. chain.done is written in `finally`. Correct.
- **Check time budget**: create ends by minute 12 at the latest (10 + min(10, 15-10-3) = 12); the last prompt starts before minute 13 and ends by about 15.2; unload and verify take 0.5-1 min normally; rm about 0.1 min. About **17 min nominal, under the 20 min kill**. The kill can only fire if Ollama itself hangs: 15 x (10 s ps timeout + 2 s) = 3 min verify + 2 min rm. In that case the finally's rm is lost (see S-b).
- **Does a killed `ollama create` break night.mjs preflight? No.** The work runs in the Ollama *server*, which is not a descendant of the CLI, so taskkill /T only ends the CLI (by hashing or uploading the blob). Preflight needs (1) calibration, (2) the Wow wait, (3) `unloadAll` = keep_alive:0 + ps-empty wait + `forceKillAll` of runners only (env-real.mjs:69, never `ollama serve`), and (4) `/api/version` reachable (runner.mjs:167-168). A dropped client connection affects none of these. A created model is never loaded unless `create` returned ok, and the check unloads it in its finally. If it were still loaded, preflight's forceKillAll (runner.mjs:24) clears it before the baseline.
- **No daytime run**: vision cannot start at or after 08:30 (checked in both chain and vision.mjs). It stops at 08:40 on the same morning and is tree-killed at about 08:42. The night stops itself at 08:00 and is tree-killed at 08:30.
- **Night unchanged**: same args `['--stop-at','08:00']` (chain.test.mjs:16). Hash matches. Runner and env-real are untouched.

## Should fix (not blocking)
- **S-a: a night killed at 08:30 can leave Qwen on the GPU all day.** Night requests use `keep_alive: -1` (clients.mjs:37, env-real.mjs:73). Ollama's runner is not in the night's process tree, so taskkill /T does not reach it. The night's own unload sits in `finally` (runner.mjs:197) and does not run after a kill. Vision is then skipped as late, so nothing unloads Qwen. That leaves ~14 GB VRAM held into the user's day. Likelihood is low: the night ends by itself around 08:00-08:20 at worst (partial at stop-at, versionWithWait 5 min, thermal pause 10 min). Fix: in chain.mjs, after any step that exits -1, POST `/api/generate {model: qwen tag, keep_alive: 0}` (best effort, about 3 lines).
- **S-b: vision's 2-minute kill margin can cut the summary.** One request can take 120 s total, and runProblem and stopServer run after it. `startServer` waits up to 400 x 3 s (vision-env.mjs:46), and a block can begin just before 08:40 (the time check at vision-run.mjs:41 comes before unloadAll + load). A tree-kill at about 08:42 skips the finally, so `summary.json` is never written. results.jsonl and raw/ survive, and the GPU is freed because llama-server is a child. Fix: allow 5 min of margin in chain.mjs:36, or do not start a block or load with less than about 5 min left.
- **S-c: nothing stops the chain from starting the night after 08:30.** If the chain is launched late (after about 08:00), `parseStopAt('08:00')` moves to tomorrow and `msUntilLocal(…8,30)` to about 24 h, so the night would run through the day. This is the same rollover class as B7. Today it depends only on the launcher. Fix: chain refuses the night step when local time is between 07:30 and 20:00 (or what the controller picks), and logs it.
- **S-d: a leftover `bonsai-q2-check` (disk only) after a create timeout.** If the server finishes the create after the CLI is killed and after `rm` has already run (rm fails with not-found, so `removed=false`), the copy stays in the store, about 7.6 GB on disk. It is never loaded and does not affect the night. Morning action: `ollama list`, then rm it if present.

## Tests
The three vacuous assertions are replaced by real ones. The new tests cover the stated paths: 16 named B/S tests in vision-fix.test.mjs, including a real grandchild process tree-kill, and 6 in ollamacheck.test.mjs. The REPORT says 6 mutations each fail a test. I did not re-run those mutations. Gap: no test pins the check's total worst-case time against the 20 min kill, and none covers S-a, S-b or S-c.

## Not shown
The real envs have never run. Untested: vision-env (llama-server with `--mmproj` for either model on b12854); the real check env, meaning `ollama create` of a ternary Q2_0 GGUF and how the Ollama server behaves when the CLI is killed mid-create (the claims about it above come from Ollama's client/server split, not from observation); whether `prompt_n` counts image tokens; Qwen + F16 projector fit on 16 GB (S3 still open); real time per request. Before the run, check that the Qwen projector shows DONE sha OK in dl.log, or vision REFUSES as designed.
