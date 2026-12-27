# Implementer brief, round 1: Tasks 0, 1, 8, 9 (B, F, G1) — Sonnet

Where this fits: fix day 2026-11-19 for the Natively interview app; these three small fixes fly in today's smoke and flight. A (Tasks 2-7) comes after, in a second round to the same implementer.

Read FIRST, in full: `C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\fix-1119\PLAN.md` — its Global Constraints and Tasks 0, 1, 8, 9 are your requirements, with the exact values to use verbatim. Then `SPEC-PLAN-REVIEW.md` (same folder): its findings are BINDING amendments where they touch your tasks — M1 (Task 8 Step 2 wording: the synthetic main case, its control and the 11-17 case FAIL before the fix; the real-ones calibration PASSES), M3 (tsc "same as Task 0's baseline"), and any other finding naming Task 0/1/8/9. RULINGS.md (same folder) is binding too.

Workspace (Task 0, done by you): you run in your own git worktree under MAIN\.claude\worktrees. In it, run `git checkout -b fix/b1-1119 063c7712` (if the branch exists, `git checkout fix/b1-1119` and confirm it is at or after 063c7712 with only your commits). `$WT` in the plan = your worktree path; `$MAIN` = `C:\Users\sotka\OneDrive\Masaüstü\natively-cluely-ai-assistant` (READ ONLY for you — never edit, build, or run git in MAIN). node_modules resolves up the tree to MAIN's.

Rules: test first (watch each new test FAIL before the fix, quote the failing line), one commit per task on fix/b1-1119 ending with the line `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`, no push, no `git add -A` (add only your files), no stash. Never read .env or print keys, captured prompts or answer texts. Do not dispatch subagents of any kind (no helpers, no reviewers). Do not start the app.

Report: write the full report to `C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\fix-1119\task-B-F-G1-report.md` (baseline output summary, per task: red evidence, green evidence, commit sha, files changed, deviations). Reply with only: status (DONE / DONE_WITH_CONCERNS / NEEDS_CONTEXT / BLOCKED), your worktree path, the commit shas, a one-line test summary, and concerns.
