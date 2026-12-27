# Overnight 21→22 Nov: status at 00:50

**Verdict:** the RE18 backtick leak is fixed, landed and smoke-clean. Tonight's flight was blocked by the daily Gemini quota rule, so it's set for **10:30 today**.

**Please keep the machine quiet from 10:14 to about 11:15.** Any audio playing gets answered by the app. To cancel, disable the task `Natively-flight-b1` in Task Scheduler.

## The fix
- **Root cause:** the RE18 answer was a *Live*-shown answer, not a pipeline one.
  - Pipeline answers pass a filter that drops backticks.
  - Live-shown answers went straight to the screen (`routerArbiter.sendLiveToken` ran only the `__MARKER__` stripper).
- **Not new:** backticks leaked in 8 of about 400 Live-shown answers across 7 of 20 runs since 10-08. Pipeline answers leaked 0.
- **Fix:** commit `2105a1cf` on MAIN (`fix/coding-style-suffix-all-gemini`), 5 lines plus 1 test. Live tokens now drop backticks, so the screen, the final answer, the history and the grading export all carry none.
- **Test:** the test was watched failing first, and passes now.
- **Gates:**
  - tsc root: 0 errors;
  - tsc electron: the same 6 errors that were already there;
  - vitest: 2293 passed, 0 failed.
- **Review:** Opus approved with notes. The notes are minor: no fenced-code handling on Live, which has never been seen, and a capture word count that can differ by 1.
- **Not fixable by a filter:** Live garbles spoken commands (`--soft HEAD~1` became "soft HEAD one"), because Live's text is a transcript of its own speech.
- **Not pushed.**

## Smoke 00:20 (with the fix): 7 PASS, 0 FAIL
- 49 of 49 dispatched; 0 unanswered, 0 doubles, 0 failures.
- Both fault drills (D1, D2) passed, and cue blocks were 100% well-formed.

## Flight: moved to 10:30
- The dry twin was refused by guard r7. Gemini 3.5-lite had 200 requests of headroom left against the 224 required (300 used by the app and 150 by scripts, out of 500).
- The quota resets at 10:00 TST.
- Precheck runs at 10:24 and the Qwen warm-up at 10:14. I'll grade and send the before/after report when it ends.

## Qwen vs the default pipeline (your question), same items, Opus-graded
| | 11-21 (44 items) | 11-19 (46 items) |
|---|---|---|
| In-app pipeline (acceptable/weak/wrong) | **40/4/0** | **45/1/0** |
| Qwen raw | 14/27/3 | 13/31/2 |
| Qwen after the app's filters | 35/4/5 | 42/3/1 |
| Head-to-head, Qwen better / in-app better | 3 / 8 | 1 / 4 |

- **Raw Qwen output is not usable as-is.** Its markdown and cue formatting cost most of its marks, and the app's filters recover the bulk of them.
- **Even filtered, Qwen trails the pipeline.** It was 5–7 acceptable behind, with 1–5 wrong against 0.
- **It fits as an offline fallback, not as a replacement.** This matches the memory note from the 11-11 spike.
- **Qwen speed was not measured in this flight.** The shadow log has no timing field. The 11-11 spike measured about 3.1 s.

## Inkling 2 Mini
- **The watch is set:** task `Natively-inkling-watch` runs daily at 08:30 and 22:30. It writes its state to `natively-lab\sp\inkling-watch\STATUS.md`.
- **It downloads nothing until an Ollama release after 21 Nov appears.** Then it updates Ollama, pulls UD-Q3_K_XL (13.6 GB), and proves that both Inkling and Qwen answer a test prompt.
- **It stays clear of flights:** it defers if a flight is due within 3 h. Today's 08:30 run will defer because of the 10:30 flight.

## Not shown
- The flight with the fix hasn't flown yet.
- The fix has not been watched live on a Live answer that actually contained a backtick. That happens about 2% of the time, and the smoke may not have hit one.
- The watcher's install, pull and proof branches are untested until a real release exists.
