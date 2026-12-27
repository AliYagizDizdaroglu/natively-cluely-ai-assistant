# C — mark a cut Live answer as cut (brief for the implementer)

## Where this fits
Natively (Electron + React interview assistant). The router shows a Live answer (bubble with origin 'live'). If the Live
answer cannot finish (session drop, 10 s cap, marker, too long, ended mid-sentence), the main process APPENDS the
pipeline's full answer as a second bubble for the same turnId (origin 'pipeline', append: true, label '(full answer)').
Today the cut Live text stays on screen looking like a finished answer. User decision (2026-10-26): keep it (never remove
text the user may be reading aloud), but render it DIMMED and ending with "… (cut off)", so it is clear the full answer
below is the one to use.

## Requirement (exact)
- When a "(full answer)" append bubble exists for a turnId, that turn's Live bubble (same turnId, origin 'live') is shown:
  - with reduced emphasis (dimmed: e.g. a lower-opacity class consistent with the file's existing Tailwind styling), and
  - followed by the literal suffix ` … (cut off)` (space, U+2026, space, "(cut off)") as UI text — NOT appended to the
    message's stored `text` (copy, history, metrics and tests that read `text` must not change).
- A Live bubble with NO append bubble for its turn renders exactly as today. Pipeline bubbles render exactly as today.
- The append bubble ("(full answer)" header, its cues, its source label) renders exactly as today.
- Prefer deriving "cut" in the render from the messages list (an append bubble with the same turnId exists) over new
  state; if you add a field, it must be set only in src/lib/answerMessages.ts where the append bubble is created, and
  covered by tests there.

## Files (read first)
- src/lib/answerMessages.ts (+ answerMessages.test.ts) — the message model, append bubble creation (~line 238).
- src/components/NativelyInterface.tsx — token/final handlers (~875, ~941) and the bubble render (find where `label` /
  the "(full answer)" header is rendered).
- src/components/NativelyInterface.router.test.tsx — case C test at ~line 77 (pattern for render tests: tok()/fin()).

## Process (test first)
1. Baseline: run `npx vitest run src/lib/answerMessages.test.ts src/components/NativelyInterface.router.test.tsx` and the
   whole `src` folder test run (`npx vitest run src`) — record pass/fail counts. Also `npx tsc --noEmit -p .` (root) and
   record the error count.
2. Write failing render tests in NativelyInterface.router.test.tsx: (a) case C → the Live bubble shows "… (cut off)" and
   carries the dim class; the "(full answer)" bubble does not show "(cut off)"; (b) a Live answer with no append → no
   "(cut off)" anywhere; (c) two turns where only turn k is appended → only k's Live bubble is marked. Run: they FAIL for
   the missing marker (quote the failure line).
3. Implement minimally, in the file's style. Tests pass.
4. Re-run the same suites + tsc: no new failures, error count not higher. Report before/after counts.
5. One commit on the current branch (fix/live-cut-marker): `feat(overlay): a cut Live answer is dimmed and marked "(cut off)" above its full answer`
   with a short body. End with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.

## Where to work / rules
- Worktree: C:\Users\sotka\OneDrive\Masaüstü\natively-cluely-ai-assistant\.claude\worktrees\whole-turn\.claude\wt-d3
  (branch fix/live-cut-marker, clean, at 0e712b79). Never touch other checkouts. No push. Never `git stash`; never
  `git add -A/-u` (add your files by name). Never read or print .env values. Do not dispatch subagents. Do not start the app.
- Windows/PowerShell; paths contain "Masaüstü".

## Report
Write the full report to C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\defects-1023\D9-live-partial-on-drop\C-REPORT.md
(status DONE / DONE_WITH_CONCERNS / BLOCKED, commit sha, the fail-before line, test counts before/after, tsc counts,
files changed, concerns). Reply with only status, sha, one-line test summary, concerns.
