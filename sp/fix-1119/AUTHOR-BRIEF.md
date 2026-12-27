# Fix day 2026-11-19 — spec + plan author brief (Opus)

You write ONE design spec and ONE implementation plan for four small fixes found by the 2026-11-17 flight. No product code.
The user is away and delegated approval to the controller; a separate Opus reviewer reads your output next.

## Where things are
- MAIN checkout (read only for you): `C:\Users\sotka\OneDrive\Masaüstü\natively-cluely-ai-assistant`, branch fix/coding-style-suffix-all-gemini, HEAD 063c7712. The fixes are built on a new branch `fix/b1-1119` from 063c7712.
- Flight run folder (evidence): `MAIN\electron\test\golden\interview60.runs\2026-11-17T05-22-59-b1-final\` (debug log, report, metrics inputs). Never print captured prompts or answer texts in your outputs; quote log line numbers and short non-answer fragments only.
- Write your outputs to `C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\fix-1119\`: `SPEC.md` and `PLAN.md` (plan format: superpowers:writing-plans — bite-sized test-first tasks, exact files/lines, exact test code, exact commands, Global Constraints section).

## The four fixes (the user agreed this scope; do not add others)
A. **Winner stream dies mid-answer (EF01, the flight's only wrong answer).** In `electron/LLMHelper.ts` `streamGeminiWithHedge` (~3592-3716), the winner is delivered by `deliver()` → `yield* leg.gen`. On 11-17 the 3.5-lite winner sent a few words then the SDK threw "Incomplete JSON segment at the end"; nothing recovers after the first token, so the user saw half a sentence. Required behaviour: when the delivered winner throws AFTER its first token (and the generation was not aborted/superseded — `answerSignal`), re-ask the other Flash Lite with the same prompt and the user ends up seeing ONE complete answer, not the half answer followed by a second full answer. Trace how the stream is consumed (WhatToAnswerLLM "Stream failed" path, IntelligenceEngine runWhatShouldISay: cue-line parsing on the first visible token, endKind, the turn's answer text, the renderer and the debug-log answer line the grader reads) and choose the mechanism (e.g. a reset sentinel the consumers honour, or another) with its reasons. Bound the re-ask (its own first-token deadline; if it fails or stalls, end as today with the partial + today's failure handling). Log one line per recovery. Consider the cue block (the re-ask produces its own). Also the non-hedge stall race path (`streamGeminiWithStallFallback`, NATIVELY_VERBAL_HEDGE=0): say whether it gets the same treatment (minimal scope preferred; justify).
   Testing: unit tests with fake legs (before/after first token, abort during re-ask, re-ask fails, re-ask stalls), AND a live seam check on the BUILT module (`dist-electron/electron/LLMHelper.js` under `ELECTRON_RUN_AS_NODE=1 electron.exe`, shim per the 2026-09-23 probe method) with a stream forced to break mid-answer — the flight will almost certainly not trigger it (1 in 47).
B. **Hidden front-leg error.** Line ~3712: when the back leg wins after the trigger and the front already failed, the log says only `other=failed`; 8 of 10 front failures on 11-17 left no reason. Log the loser's error message (same style as line 3686). Test first.
F. **Scorer artifacts** in `electron/test/golden/interview60.metrics.mjs` (+ its test): (1) RH15 counted as a race loss / not dispatched although answered at 05:18:50 — the detector mark came 72 ms BEFORE the clip's spokeEnd; (2) RH02 counted as a "double" although one answer was shown — a mark plus the gated answer 2.3 s later. Find the exact rules that misfire, fix them minimally, and calibrate: the 11-17 run must lose both artifacts while real doubles / real race losses from earlier runs (e.g. r6's RH02 never dispatched, the EF06 real double in the 11-12 12:40 smoke; find runs in the runs folder) are still counted. State the tolerance you choose and why.
G1. **Stale count pin**: `electron/services/ChipDeduper.paraphraseReplay.test.ts` pins since-10-13 claims = 615; new runs made it 657 (data growth in the untracked runs folder). Make it robust (cap the replay to runs before a fixed date, or another minimal choice) without weakening what it proves.

## Constraints (copy into Global Constraints)
- One branch fix/b1-1119 from 063c7712; commits per task; no push. Test first (watch it fail). Minimal code; match existing style.
- Gates: `npx tsc --noEmit` root AND `npx tsc -p electron/tsconfig.json --noEmit` (6 pre-existing errors in electron — no new ones); vitest for touched files plus `electron/services` and `electron/llm` suites; `npm run build:electron` (or the project's build) then grep a marker of each fix in dist-electron.
- Never AbortSignal.any (leaks under Electron 33); forward stop signals as the existing code does.
- No prompt changes; no model changes; hedge trigger unchanged.
- Today's schedule: build ~12:45-14:30, smoke ~15:30, flight ~17:00 TST. Keep the plan small enough for that.

## Return
Reply with only: paths written, a 5-line summary of the A mechanism you chose, and any open question the controller must rule on.
