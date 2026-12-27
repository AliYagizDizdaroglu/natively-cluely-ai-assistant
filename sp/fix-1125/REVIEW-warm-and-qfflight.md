# Review: warm-up runner options (2c7cfe45) and the QF FLIGHT tooling

Reviewer: Opus, read-only, 2026-11-25 (after the flight). No app start, no Gemini/Ollama calls, .env not read.
Evidence read: `git show 2c7cfe45`, qwenShadow.ts / qwenLocal.ts / qwenFallback.ts / LLMHelper.ts / main.ts at 2c7cfe45,
Ollama `%LOCALAPPDATA%\Ollama\server.log` (request and scheduler lines only), MAIN natively_debug.log (+ .1) Ollama lines only,
b1-flight.launcher.log, the fix-1125\smoke tooling, qwen-warm.cjs + qwen-warm.log, schtasks.

## Verdict: READY (with follow-ups)

The fix is correct and complete for the path it targets (warm vs leg), it held in the flight (0 "reloading model" lines
after 10:56:36; the last was the warm-reload-check), and nothing found invalidates the reading of run
2026-11-25T09-24-10-b1-final. Findings 2-4 are residual production/flight risks outside the commit; none needs fixing
before the flight is graded.

## Findings

1. **Fix correct and sufficient for warm vs leg (PASS).** Warm, leg and shadow all send the same exported `OPTIONS`
   (num_ctx 16384, num_batch 2048); only runner options trigger the reload and they now match. Model names match
   (`qwenFallbackModel()` on both). Live proof in the flight: server.log shows the warm loading at predicted_num_ctx=16384
   num_batch=2048 (12:01:48), `qwen warm: ok 53957ms`, then 0 reloads through the flight's last chat at 12:22:49.
   Release (`keep_alive: 0`, no prompt, no options) and `/api/ps` cannot reload: an empty-prompt keep_alive-0 generate
   expires the runner without scheduling a load, and /api/ps is read-only. The shadow is disabled when the fallback is on and
   sends the same OPTIONS anyway (its keep_alive '30m' would only shorten the pin, not reload).

2. **Residual reload path in the app's own Ollama provider code (production, not in the flight).** `LLMHelper.callOllama`
   (`options: {temperature, top_p}` only) and `warmUpOllamaModel` (no options) load with DEFAULT runner options (4096/512).
   If the user's Ollama chat model is the Qwen fallback model (`setModel('ollama-qwen3.8-...')`, or USE_OLLAMA=true with
   Qwen first in /api/tags so `initializeOllamaModel` sends "Hello" to it), each such call reloads the runner and the next
   leg's reload can again be aborted at 8.3 s: the original death loop. Not exercised; fix = send `OPTIONS` (or at least
   num_ctx/num_batch) whenever the model equals `qwenFallbackModel()`, or document the restriction.

3. **App startup evicted Qwen in the flight (observed, harmless this time).** This MAIN environment starts LLMHelper with
   useOllama=true (log: `Unloaded Ollama model from GPU: llama3.2` -> Ollama 404 at 12:01:09). `initializeOllamaModel`
   then sent "Hello" to /api/tags' first model, Inkling-2-Mini, at default options (server.log 12:01:09: "evicting"
   predicted_num_ctx=4096, Inkling loaded, 42.16 s). Qwen (held since the smoke) was evicted, so the warm-up took 53.9 s
   instead of ~0.85 s (smoke rerun). The first Qwen chat came at 12:04:47, 2 min 43 s after the warm finished, so no leg
   met a loading model. A question inside the first ~55 s would have. Not an invalidation; the smoke at 11:15 did not hit
   it only because its first /api/tags returned 500. Suggest: unset USE_OLLAMA / OLLAMA_MODEL in the flight launchers (or
   find where they come from without printing values), and record this in the flight notes.

4. **The release never reaches Ollama when the app exits (production + flights).** No `qwen warm: released` / `release
   failed` line in any run log, 0 "Ending Meeting" lines in the flight, and no Ollama request after the last chat at the
   end of either the 11:36 smoke or the 12:24 flight. The harness tree-kills the app (endMeeting never runs) and the
   before-quit `void qwenMeetingEnd()` is fire-and-forget, so the process exits before the POST lands. Result: the 13.5 GB
   model stays pinned (keep_alive -1) after the app is gone, until Ollama restarts or another model evicts it. A user's
   normal "end meeting" release is unexercised live. Not a reload trigger; spec section 5 ("release at the end") is not met
   on quit.

5. **qwen-warm.cjs sends no options (latent, not used for this flight).** It posts `{model, keep_alive:'30m'}` -> default
   4096/512 runner. Used before a fallback flight it would cost one non-aborted reload at the app's warm-up (not the death
   loop, since the warm request itself is not aborted, but up to ~50 s with no Qwen). Not used here: last run 02:59Z
   (keep_alive 30m expired long before 09:01Z), task Natively-qwen-warm "Next Run: N/A". Fix before it is armed again:
   add the same options (copy of OPTIONS from qwenShadow.ts) or retire it for fallback flights.

6. **The test is meaningful, with two small weaknesses.** It captures what the REAL `ollamaChatStream` sends and deep-
   compares it to the warm's options, so a warm that drops or diverges from the leg's options fails (red-first per the
   ledger; not re-run here). Weak points: (a) the source-text regex `keep_alive: -1, options: OPTIONS \}` breaks on any
   reformat and adds nothing the deep-equal does not; (b) the comment says "same object" but `toEqual` after a JSON round
   trip can only prove equal values. It cannot prove Ollama's reload rule; the live warm-reload-check and the flight's
   server.log do.

7. **Launcher diff vs launch-b1-flight.cmd: every changed line intended (PASS).** 9 hunks: header comments; B1T found by
   the Masa* wildcard (exit 11 if missing) for b1-proofs.mjs and observe-session.ps1; guard -> `%~dp0guard-qf.mjs`
   (exists check, exit 11); `NATIVELY_QWEN_SHADOW=` (was =1), `NATIVELY_B1_QF=2` and `NATIVELY_QWEN_FALLBACK=1` plus six
   overrides unset, all set at lines 64-73 before the guard call at line 140; one extra launcher-log echo. Everything else
   byte-equal (CRLF, ASCII enforced by the generator). The flown file's certutil SHA256 in b1-flight.launcher.log
   (35f77f0d...4b43307) equals the file on disk now. The flown log shows `QWEN SHADOW` empty, `QWEN FALLBACK 1 QF 2`,
   `Q1 OK: QF FLIGHT arm exact ... built startup line matches`, GUARD OK, RUN EXIT 0, launcher done (both dist proofs
   passed). Cosmetic: line 2 still says "UNREGISTERED until the user picks a time" (inherited); the flight wrote into the
   b1-flight.* log names it shares with the b1 flight (by design, same task).

8. **Smoke mode unchanged, and mode 2 calibrates (PASS).** guard-qf-rows' mode-2 branch runs only for `NATIVELY_B1_QF === '2'`;
   the `'1'` and unset branches are the old code; make-guard-qf's `isQf` and the QF_BUILT_FILES spread add '2' only.
   `guard-qf-cal.mjs --main MAIN --dist MAIN\dist-electron` re-run now: **GUARD-QF CAL PASSED** (32 of 32 rows ok,
   including both end-to-end guard rows). guard-qf-cal.mjs has no mode-2 rows (mtime 10:00, before the edits); the ledger's
   11:45 mode-2 calibration is not recorded in a file. A throwaway scratch calibration of mode 2 passed 17/17: intended
   arm and empty shadow pass; fallback unset, each of the 7 overrides set, built breaker 3/10 -> 3/3, breaker N 4,
   stall 9000 and fallback off all refused; B1_QF=1 without the drill still refused. Suggest adding those rows to
   guard-qf-cal.mjs so the calibration stays repeatable.

9. **dry-guard-qf.cjs / set-qf-action.cjs kind argument: fine.** Unknown second arguments fall back to `smoke`, so a typo
   (`flght`) silently targets the smoke task and launcher; the action read-back names the task, which would show it.
   Minor.

## Does anything invalidate the flight's reading?

No. The flight ran at 2c7cfe45 with the intended env (guard Q1 line, launcher hash), 0 runner-option reloads, and the
warm-up finished 2 min 43 s before the first Qwen leg. Finding 3 cost warm-up time only. Finding 4 affects only the
state left after the run.

## Not shown

- The unit test was not re-run here (the ledger reports 2507 pass at 2c7cfe45).
- The USE_OLLAMA / OLLAMA_MODEL source was inferred from the app's own log lines, not from .env (not read).
- Ollama's reload rule (runner options only) is taken from the server.log behaviour seen today, not from Ollama's source.
- Whether a user's "end meeting" button releases the model was not exercised; only harness exits were observed.
