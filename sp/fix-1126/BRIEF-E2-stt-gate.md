# Brief E2: the STT gate ignores one-word partials that were never finalized (scorer change, branch only, NOT landed)

Read this first — it is your requirements, with the exact values to use verbatim.

## Where you work
- Your OWN isolated worktree. First: `git switch -c fix/stt-gate-one-word fba180aa` (MAIN's current head); confirm `git log --oneline -1` shows fba180aa. Commit only there (exact `git add` paths; never `-A`, never stash). Never touch MAIN's checkout or other worktrees.
- node_modules missing → junction: `cmd /c mklink /J node_modules "C:\Users\sotka\OneDrive\Masaüstü\natively-cluely-ai-assistant\node_modules"` (not committed).
- Recorded runs (read-only data): `C:\Users\sotka\OneDrive\Masaüstü\natively-cluely-ai-assistant\electron\test\golden\interview60.runs\<run>\natively_debug.log`. Read them from MAIN's path; never write there.

## Rules
No app start, no network/model calls, no .env/credentials, no subagents, no Monitor / `tail -f`. NEVER print transcript text (partials/finals) to output or to any file: counts, word counts, timestamps, run names only. Test first (watch red, then green). Commit trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## The change
`electron/test/golden/interview60.metrics.mjs` ~lines 174-195: a "lost utterance" = an empty Deepgram final whose last partial (within 12 s, after the last real final) had words, and no non-empty final within 5 s carries those words. Measured 2026-11-26: all 7 lost utterances since 11-21 are partials with exactly ONE normalized content word (`normWords`: lowercase, non-alphanumerics removed, words longer than 2 chars), never finalized, no Deepgram reconnect within 3 s, and 47/47 questions were dispatched in every flight → noise, yet they fail the STT gate (`pass: m.lostUtterances === 0`).
Make the metric count as lost ONLY partials with >= 2 normalized content words. Report the dropped one-word cases separately (e.g. `droppedOneWordPartials` count) so nothing is hidden, and show it in the gate's `show` text, e.g. `0 / 0 (10 resolved within 5 s; 1 one-word partial dropped) / 0`. The constant (2) gets a comment with its provenance (this measurement). Do not change any other gate.

## Calibration (must be in your report, counts only)
1. Unit test(s) in the existing metrics test file (find it; if none, create `interview60.metrics.lost.test.ts` near it) with synthetic log lines: one-word partial dropped → not lost, counted as dropped; a 2+-word partial dropped → lost; a resolved case stays resolved; a non-word partial ("uh") → behaviour stated.
2. A lab script `C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\fix-1126\e2-cal.mjs` (not committed) that runs the OLD and NEW rule over EVERY run folder with a natively_debug.log, and prints per run: old lost, new lost, dropped-one-word, plus the word counts of every case the old rule counted. The known answer: the 7 cases in 2026-11-21T16-30-02-b1-smoke, 2026-11-22T07-52-57-b1-final, 2026-11-25T07-51-55-b1-smoke (3), 2026-11-25T08-36-41-b1-smoke, 2026-11-25T09-24-10-b1-final become 0 lost; any multi-word case anywhere stays lost (list them — the gate's "before" column cites 2 real losses from an older flap era: find whether those runs exist and show they are still counted). If NO multi-word case exists in any run, say so plainly (then the change can't be shown to keep real losses except via the unit test).
3. Break check: temporarily set the threshold to 1 and show the cal script reports the 7 cases as lost again; restore.

## Gates
Touched tests; full suite (`npx vitest run`; the file needing dist-electron may fail in a worktree — name it); root tsc 0, electron tsc 6 (pre-existing).

## Report
`C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\fix-1126\e2-report.md`. Return only: status, worktree path, commit hash, one-line test summary, the cal table summary (runs changed, multi-word losses kept), concerns.
