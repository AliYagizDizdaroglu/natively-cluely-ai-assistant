# Task 2 — flight tooling for the Haiku shadow (flight r6, T 2026-11-03 16:00, unwatched)

## Where this fits
The app commit `c8cf7c1baeb9e4490621014cee60f249b35ddc16` (MAIN branch fix/coding-style-suffix-all-gemini, landed 2026-11-03)
adds a detached claude-haiku-5-5 "shadow" beside the verbal hedge: when env `NATIVELY_HAIKU_SHADOW=1`, every pipeline answer
also sends the same system/user strings to Haiku and appends one JSON line per call to `<MAIN>\haiku-shadow.jsonl`
(fields: startedAt ISO, hedgeFront, promptSha, ttftMs, totalMs, stopReason, inputTokens, outputTokens, cacheReadTokens,
cacheWriteTokens, thinkingChars, text, error?; or {startedAt, hedgeFront, promptSha, skipped:'images'}). Source:
`<MAIN>\electron\llm\haikuShadow.ts`. Nothing about the SHOWN answers changes.
The bundle-1 flight tooling lives in the lab: `C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\bundle-1\` (smoke\ and flight\).
The next flight is r6 (label `b1-final-r6`): the r4 build rules + the shadow ON, Haiku reported DESCRIPTIVELY (no bar).
MAIN = `C:\Users\sotka\OneDrive\Masaüstü\natively-cluely-ai-assistant` (READ-ONLY for you: never edit, build, run git, or start the app there).

## Changes (test/calibrate each; keep every existing behaviour and exit code)
A. **`smoke\gen-launchers-b1.mjs`** (the ONLY way the four .cmd launchers are made — never edit a .cmd by hand or with sed;
   CRLF; follow its style rules, e.g. no parentheses inside echo in an if-block):
   1. Default `--commit` becomes `c8cf7c1baeb9e4490621014cee60f249b35ddc16`.
   2. Every launcher (flight, flight-dry, smoke, smoke-dry) sets `set NATIVELY_HAIKU_SHADOW=1` among "this run own names".
   3. Flight and smoke launchers, BEFORE the run: if `haiku-shadow.jsonl` exists in MAIN root, move it to
      `electron\test\golden\interview60.runs\haiku-shadow.before-<launcher kind>.jsonl` (that dir is gitignored; overwrite ok) and
      log one line. AFTER app:stop: move `haiku-shadow.jsonl` (if present) to
      `electron\test\golden\interview60.runs\b1-<kind>.haiku-shadow.jsonl` and log its line count; absent → log "no shadow file".
      Dry twins: neither move (they stop at the guard); they only set the env.
   4. Re-run the generator; it reads the bytes back. Record the new sha256 of each .cmd.
B. **`smoke\guard-b1.mjs`** — new rows (exit non-zero with the existing fail() style):
   1. `NATIVELY_HAIKU_SHADOW` must be exactly `1` (all kinds).
   2. The dist must carry the shadow: `<MAIN>\dist-electron\electron\llm\haikuShadow.js` exists, contains `claude-haiku-5-5`,
      and `dist-electron\electron\LLMHelper.js` references it (a `haikuShadow` require/import).
   3. Key reachability, status only: read `<MAIN>\.env` in-process, take the `CLAUDE_API_KEY=` line (refuse if missing or if any
      other line's name equals it case-insensitively — Windows env names collide), send ONE request
      (POST https://api.anthropic.com/v1/messages, model claude-haiku-5-5, max_tokens 16, a one-word prompt, header x-api-key,
      anthropic-version 2023-06-01) and require HTTP 200. Print only the status. Never print, log or copy the value.
   Calibrate: extend `smoke\guard-b1-cal.mjs` (or its documented method in guard-b1-cal.txt) so each new row is broken once and
   refuses (flag unset; flag `true`; haikuShadow.js missing; key line missing; HTTP non-200 via a stubbed fetch). ALL cal runs
   that load guard code run under the no-network preload `C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\flight-eq\A8\cal-mut\nonet.mjs`
   (`node --import <nonet.mjs> ...`) and assert zero real fetches — except one final live run of row 3 alone, status only.
C. **`flight\grade\score-b1.mjs` + `flight\grade\launch-grader-b1.mjs`**: accept `--label b1-final-r6` (grade dir `flight\grade-r6\`),
   with exactly the r4 label's rules (G5 revive row, K1 ANSWER-MODEL row with the same two-lite model list; the shadow never writes
   answer-source / won-by lines, so that row is unchanged). Follow how r4 was added (`*.pre-r4.bak`, `score-b1.r4.diff.txt`,
   `BRIEF-r4-tools.md`, `r4-tools.report.md`). Keep backups `*.pre-r6.bak`. Re-pin whatever G1/tool-sha pins the r4 work re-pinned,
   by the same method. Re-run `cal-score-b1.mjs` and the mutant suite the r4 work ran; all must pass as before.
D. **New `flight\grade\haiku-read-b1.mjs`** (descriptive; no verdict):
   `node haiku-read-b1.mjs --run <run folder> --shadow <b1-flight.haiku-shadow.jsonl> --out <dir>`
   1. Attribute each shadow record to a roster question by its `startedAt` using the SAME play-window attribution the score
      uses (timeline + OFFSET_MS 1150; reuse score-b1's exported helpers if exported, else copy the exact rule and say so).
      Records outside every window are counted, not dropped silently.
   2. Dedupe per question on `promptSha`, keep the earliest (the verbal redirect re-fires the shadow).
   3. Skip records with `skipped` (count them) and records with `error` (count + list the messages).
   4. Pass each kept `text` through MAIN's built filter chain exactly as
      `C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\local-spike\haiku-spike.mjs` does (stripCueBlock → filterCodeFences →
      filterVerbalLines → stripSuggestionBlock → stripSpokenNotation, from `<MAIN>\dist-electron\electron\llm\verbalStreamFilter.js`).
   5. Write `<out>\interview60.answers.haiku55-shadow.json` in the record shape the judge's `--answers` export accepts (copy the
      shape from `local-spike\answers\interview60.answers.haiku55-adaptive-medium.json`: id, q, words, ttft, total, spoken, ...),
      so `interview60.judge.mjs <run> --answers <file> --export` works.
   6. Print a table: n questions with an in-app answer, n with a Haiku record; Haiku ttft/total p50/p90; in-app first-token
      p50/p90 on the SAME questions (from the run's own per-question latency the score already reads); words median both;
      cache-read hits / n; tokens in/cacheRead/cacheWrite/out and $ at list (in 0.10, cache read 0.01, 5-min write 0.125,
      out 0.50 per MTok). Print ids and numbers only, never answer text.
   7. Calibrate on a synthetic fixture (a fake run folder + jsonl you build in the lab, never real answers): a record inside
      a window, one outside all windows, a duplicate promptSha, an images skip, an error record — and show each is counted as
      specified; break the dedupe once and watch the count change.
E. Do NOT touch the registration/amendment files (the controller writes AMENDMENT-r6).

## Constraints
- Lab files only (paths above). Back up every file you change first (`<name>.pre-r6.bak`). No git, no MAIN edits, no app runs,
  no flights, no scheduled tasks. Never read/print .env values except row B3's in-process read. No subagents.
- Match each file's existing style and comment density. Minimum change.
- The one live network call allowed: guard row B3's final status-only check. Everything else no-network.

## Report
Write `C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\haiku-shadow\task2-report.md`: each change, before/after sha256 of every
changed file, each calibration's command + output tail, and open concerns. Reply with only: status, files changed, one-line
calibration summary, concerns.
