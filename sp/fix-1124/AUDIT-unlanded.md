# Audit: unlanded fixes vs fix/coding-style-suffix-all-gemini (31d76f3d) — 2026-11-24

Read-only. Method: worktree edits found by mtime after checkout, diffed against their base fed4b07a (`git show` + `diff -u`;
the worktree guard refused `git -C` / `--git-dir`); landing checked with `git merge-base --is-ancestor`, `git cherry`,
`git log --all -S`, and by reading the code at MAIN's tip.

| # | Item | Where | State | In MAIN 31d76f3d? | Applies to 31d76f3d | Tests | Recommendation |
|---|------|-------|-------|-------------------|---------------------|-------|----------------|
| 1 | Coaching card cut by cutAtWordBudget | worktree charming-lehmann-ea0bf0 (detached fed4b07a), uncommitted: verbalStreamFilter.ts +12, verbalStreamFilter.test.ts +22, WhatToAnswerLLM.negotiationCard.test.ts +81 (new) | Re-done as commit c699638e (2026-10-03) | YES, ancestor; `let payload` at verbalStreamFilter.ts:966 | N/A (already present) | yes: negotiationCard.test.ts + 3 cases in verbalStreamFilter.test.ts (in MAIN) | already landed; the worktree copy is stale |
| 2 | Redirect vs hedge front (primaryFirst) | worktree quizzical-lehmann-9c0829 (detached fed4b07a), uncommitted: LLMHelper.ts +14/-4, WhatToAnswerLLM.ts +2, verbalHedge.ts +2/-1, verbalPrimaryModel.ts +2/-1, WhatToAnswerLLM.hedgeRedirect.test.ts +78 (new) | Landed as 56d113b7 (2026-10-23) + follow-up 0e712b79 (thinking levels per leg) | YES, both ancestors; primaryFirst at LLMHelper.ts:3448-3502 | N/A | yes: hedgeRedirect.test.ts (+ hedgeCues pins updated in 56d113b7) | already landed; worktree copy stale (and older than 0e712b79) |
| 3 | Spoken-notation `$` / `\frac` chunking | worktree elastic-hertz-4344f1 (detached fed4b07a), uncommitted: verbalStreamFilter.ts +11/-1, verbalStreamFilter.test.ts +34 | Landed as 801442d9 (2026-10-03) | YES, ancestor; the `held` regex at verbalStreamFilter.ts:835 is identical to the worktree's | N/A | yes: 2 cases in verbalStreamFilter.test.ts (`$$` residual pinned, not fixed) | already landed; worktree copy stale |
| 4 | Router arbiter never evicts undispatched turns | branch fix/router-evict-undispatched (tip 347fcd42; fix cb8a3194 2026-10-27, test 347fcd42) | Committed | YES, ancestor; `evict(keep?)` at routerArbiter.ts:512 drops `lineWritten || dispatchedAt === null` | N/A | yes: routerArbiter.test.ts:829 "eviction bounds the turn map by age" + guard pins | already landed |
| 5a | feat/turn-revive-default-on 3a800be5 | worktree agent-ae9955f53af6aa6ff | Committed 2026-11-12 | YES, ancestor (git cherry empty) | N/A | (not inspected) | already landed |
| 5b | feat/late-echo-paraphrase aedf52f4 | worktree agent-a24f5a1e2964e3ca1 | Committed 2026-11-12 | YES, via merge 45df4ec4 (2026-11-15) | N/A | (not inspected) | already landed |
| 6 | Other unlanded `fix(` commits after 2026-10-01 | fix/rescue-before-verdict = fix/rescue-r1r2 (base 31d76f3d) | 8cfb1f9a 2026-11-24 + test 1d7e6e2b | NO | based on 31d76f3d, so yes by construction | yes (1d7e6e2b) | in progress today (fix-1124); land after its review |

## Details

### 1-3: the three Sept-30 worktrees
- All three are detached at fed4b07a (2026-09-30 docs commit) and still hold the uncommitted edits, which were later
  re-done/landed as commits. MAIN's code matches or supersedes each worktree diff (item 2's landed version is larger:
  +109/-9 over 6 files, plus 0e712b79).
- Applying the worktree diffs now would only duplicate/conflict with what is there. Discarding the worktrees is the
  user's call (they are uncommitted, so removal is permanent).
- Diffs saved (scratch, may be cleaned): C:\Users\sotka\AppData\Local\Temp\claude\e4380f4ecde0232f\9c5886c7-cdbd-48af-b8bc-e9275012ec64\scratchpad\aud\*.patch

### 4: evict
- Branch fix/router-evict-undispatched: 20e43a8c (test overlay, 10-26), cb8a3194 (fix, 10-27), 347fcd42 (test, 10-27);
  all ancestors of MAIN.

### 5
- 3a800be5 "feat(turn): turn revive on by default (NATIVELY_TURN_REVIVE=0 rolls back)" — ancestor of MAIN.
- aedf52f4 "fix(dedup): T8 revive test, main.ts wiring pins, unmark resets the predecessor" — ancestor via 45df4ec4.

### 6: every `fix(` commit after 2026-10-01 on a local branch that is not an ancestor of MAIN
Unlanded:
| sha | date | subject | branches |
|-----|------|---------|----------|
| 8cfb1f9a | 2026-11-24 | fix(turn): a stale-mark positive that arrives before the not-a-question verdict still rescues the turn | fix/rescue-before-verdict, fix/rescue-r1r2 |

Not ancestors but SQUASH-LANDED (the live-router lane commits, all 2026-10-06/07, on feat/live-router and
feat/live-router-a..d). MAIN has them as 4511f208 "feat(router): live router behind NATIVELY_LIVE_ROUTER" (2026-10-07),
then eb720081 (default on, 10-18); content probes ("ear failover from=", unknown `__WORD__` filter) are in MAIN, and
MAIN's routerArbiter.ts has moved on (+35/-5 vs feat/live-router's tip). No action:
37190785, 4c95c199, 6b422af2, 7a84d203, 8d2de5b7, 8da79cbd, c03702de, c88dd40c, d15eef59, fa3aadad, 16868de7, 2d34cbed,
47570025, 4878ad8b, 67939e21, 7408aacc, 9fbdf5bd, bf26b08b, dae41f9f, fa39d86f.

Not shown: worktrees in detached HEAD other than the three named (focused-hopper-5fc7f6 at 22929bcf) were not scanned for
uncommitted edits; commit dates used are committer dates; "squash-landed" for the live-router commits rests on the
squash commit + content probes, not a per-commit patch comparison (git cherry finds no patch-id match).
