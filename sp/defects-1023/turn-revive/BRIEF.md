# Turn revive — brief for the implementer (Sonnet, test-first)

## Where this fits
Natively (Electron interview assistant). The interviewer-turn machine (`electron/interviewerTurn.ts` or wherever
`createInterviewerTurn` lives; find it) closes a turn the moment its classify call says "not a question". The
question detector or the Live ear often says "question" ~1 s later on the same words, but the turn is gone, so the
question is lost (smokes 2026-10-26 RH19, 2026-10-28 RE14). Approved by the user 2026-10-28: a declined turn stays
open (parked) for the continuation window and a matching later positive revives it. Lean: loose (do not lose questions).

## Requirements — read first, use verbatim
`C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\dispatcher-spec\R2-RECHECK-2026-10-27.md` section 5 ("r3-min",
deltas Δ1–Δ5, the flag, the log line, the tests RV*/RP*) and sections 2–4 (RH19 path, router-arbiter constraint: the
revived turn keeps the SAME open turn id; risks). That section is the spec. Where it names line numbers, re-locate them
in today's code (MAIN moved 20e43a8c -> 347fcd42: only electron/services/routerArbiter.ts + its test changed).

Flag: `NATIVELY_TURN_REVIVE` — unset or `0` = off (today's behaviour, byte-identical decisions and lines), `1` = on,
any other value refuses to start with a clear message (follow how existing flags such as the hedge flag are read and
logged at startup). Log a startup line naming the flag value, like the other flags.

## Process (test first)
1. Baseline in this worktree: full electron suite (use MAIN's vitest binary from
   C:\Users\sotka\OneDrive\Masaüstü\natively-cluely-ai-assistant\node_modules — this worktree's node_modules is empty;
   never run npx that downloads a vitest), `tsc -p electron/tsconfig.json` (6 pre-existing errors) and root tsc.
   Record counts. Known pre-existing file-level failure: interview60.prompts.test.ts (needs a built dist).
2. Write the spec's unit tests (RV*) and replay tests (RP*, using the recorded logs/fixtures the spec names) — each
   must FAIL on today's code for the stated reason; quote the failure lines. Include: RH19's recorded sequence answered
   once with the flag on, lost with it off; RE14 (run 2026-10-28T06-03-05-b1-smoke, natively_debug.log under
   MAIN electron\test\golden\interview60.runs\) the same; flag off = identical to today; no recorded run gains a second
   answer for any item (the spec's RP3 no-regression gate).
3. Implement minimally in the file's style. Make them pass. Mutation-check: revert each delta in turn and show at
   least one test fails for each.
4. Re-run the full suite + both tsc: no new failures, error counts not higher.
5. Commit(s) on branch fix/turn-revive in this worktree, conventional messages like the repo's (`fix(turn): ...`),
   ending with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Add files by name.

## Rules
- Worktree only: C:\Users\sotka\OneDrive\Masaüstü\natively-cluely-ai-assistant\.claude\worktrees\whole-turn\.claude\wt-d3
  (branch fix/turn-revive). Never touch MAIN or other checkouts (reading MAIN's logs/node_modules is fine).
- No push, never `git stash`, never `git add -A/-u`. Never read or print .env/credentials. Do not start the app.
  Do not dispatch subagents. Never print question/answer text from logs into reports (ids, counts only; synthetic
  test strings are fine).

## Report
Write `C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\defects-1023\turn-revive\REPORT.md`: status
DONE / DONE_WITH_CONCERNS / BLOCKED, commits, baseline and after counts, each new test's fail-before line, mutation
results, files changed, deviations from the spec with reasons, concerns. Reply with only status, shas, one-line test
summary, concerns.
