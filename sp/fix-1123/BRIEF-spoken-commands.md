# Brief: spoken-commands prompt rule — registration + rule text (2026-11-23)

You are an Opus author. Write `REGISTRATION-spoken-commands.md` in this folder (C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\fix-1123\).
Do NOT edit any repository file, do NOT call any model API, do NOT run the app. Read-only investigation + one markdown file.

## Product context
Natively = interview copilot (Electron). The interviewer's question is answered by a hedge: Gemini 3.5-flash-lite (thinking HIGH)
front leg + 3.1-flash-lite (LOW) back leg; the text is SPOKEN by the user. The model emits a `__CUES__` block (`N| phrase` lines) then
the spoken answer; built filters (electron/llm/verbalStreamFilter.ts, WhatToAnswerLLM.ts) strip cues, fences, markers, notation.
MAIN checkout: C:\Users\sotka\OneDrive\Masaüstü\natively-cluely-ai-assistant (branch fix/coding-style-suffix-all-gemini @199d7a30).

## The defect (measured, census.out.txt in this folder; script census.cjs, calibrated)
- RE18 (question about git reset --soft vs --hard): in-app answer weak with delivery 0 in 3 of the last 4 graded flights
  (11-17, 11-21, 11-22; acceptable on 11-19). Grader reasons: commands/flags read aloud ("dash dash hard"), garbled when spoken.
- The same item carries CLI flags in every model arm (3.5-lite high 6/6 runs, captured-high 7, 3.1-lite low 4, Qwen 4, Live 5).
- No other in-app item has flags; RH13 contains a function call but grades acceptable every time (do not target it).
- OUT OF SCOPE: answer length (RH09). Earlier work showed prompt length levers cost acceptable answers; do not touch length.

## What the user approved
"Include the rule in today's flight IF its offline bench passes" — bar pre-registered BEFORE any bench call; pre-registered rules
are never renegotiated afterwards.

## Your deliverable (the registration) must contain
1. The exact rule text and its exact insertion point (file:line, which prompt(s): find the system prompt(s) the hedge legs actually
   use for verbal answers — confirm via the captured prompts in a run folder, e.g.
   electron/test/golden/interview60.runs/2026-11-22T07-52-57-b1-final/interview60.prompts.json — read its STRUCTURE only; never quote
   prompt or answer text in your file beyond the rule itself). The rule: name commands/flags/paths the way a person says them in an
   interview (e.g. "the hard option of git reset") instead of literal syntax. Keep it short; one block. Say whether it goes behind a
   flag (default ON if it passes) or straight in, and why.
2. Bench design reusing what exists. Find the newest captured-prompt replay + paired blind grading harness (candidates:
   natively-lab\sp\bench-replay.mjs / bench-pairs.mjs / bench-score.mjs (Sep), natively-lab\sp\overnight-1020\af\bench\run-bench.mjs,
   the cue bench recorded in MAIN electron/test/golden/passes (commit c2fff1e9 era) and natively-lab\sp\PREREGISTER-cuebench.md).
   State exactly which script runs, what must be adapted (a Sonnet implementer will do it), arms (control = today's prompt,
   treatment = + rule), models (both hedge legs as in-app), reps, items (all captured calls of the 11-22 flight + a targeted RE18
   set with more reps), and how answers pass the BUILT filter chain before grading (the user hears filtered text).
3. Grading: Opus graders only, via natively-lab tooling claude-grader.cjs (one at a time, `--setting-sources project,local`,
   claude-opus-5-5), paired + blinded (coin per item, key file the grader never sees). Name the rubric/instrument used by the flights.
4. The PASS bar, numeric, decided now: target effect on RE18 (e.g. delivery-0 rate across reps), no-harm on the full set (acceptable
   count difference vs the measured noise floor — control vs control was ±4 on 38; size reps accordingly), 0 new wrong, no word
   inflation beyond a stated bound, 0 markers/backticks. Include VOID conditions (quota/503 holes) and what happens on FAIL
   (rule stays out of today's flight, flight still flies the header fix).
5. Budget: Gemini free tier, ~500 requests/model/day for the lite models (reset 07:00 UTC); today's flight later also needs quota
   (~100-150 calls on each lite model incl. bare arms). State the max bench calls per model and per grader. No paid key.
6. Timeline: bench must finish (incl. grading) by ~15:30 TST so the flight can start ~17:00. Say what to cut if it runs late.

## Rules
- Never print or copy prompts, answers or .env/credential contents; counts and shapes only.
- Keys stay in the env file; scripts read them in-process.
- Be concise: the registration should be skimmable (bar first).
Return: the file path and a 5-line summary (rule text, bar, call budget, scripts to adapt).
