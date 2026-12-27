# D2 — land four fixes written on 2026-09-30 (base fed4b07) onto today's code (brief for the implementer)

## Where this fits
Natively defect queue item 2 (2026-10-23). Four fixes were diagnosed, written and tested on 2026-09-30 in separate worktrees, but never committed. MAIN has moved since (base fed4b07 → today's line). Your job: for EACH fix, prove the defect still exists on today's code, then land it test-first as its own commit — or report that it is already fixed / no longer reachable, and land nothing for it.

## The four fixes (patches are exact `git diff --binary --full-index fed4b07a` exports, untracked test files included)
Folder: `C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\defects-1023\D2-uncommitted\`
| # | Patch | What it fixes | Background note (read it) |
|---|---|---|---|
| a | `typed-more-leak.patch` (electron/ipcHandlers.ts + new ipcHandlers.typedVerbal.test.ts) | Typed (chat) non-coding questions bypass WhatToAnswerLLM's filters, so the `__MORE__` offers block is shown raw. Never wrap it in stripSuggestionBlock directly (it eats the hedge label's `__`). | `C:\Users\sotka\.claude\projects\C--Users-sotka-OneDrive-Masa-st--natively-cluely-ai-assistant\memory\project_ipc_routing.md` |
| b | `redirect-hedge-front.patch` (LLMHelper.ts, WhatToAnswerLLM.ts, verbalHedge.ts, verbalPrimaryModel.ts + new WhatToAnswerLLM.hedgeRedirect.test.ts) | The pre-token redirect named 3.1-lite but its hedge round asked 3.5-lite first (primaryFirst). | `...\memory\project_redirect_hedge_front.md` |
| c | `spoken-notation.patch` (verbalStreamFilter.ts + test) | The money branch of `held` claimed a pair's CLOSING `$` (stray "dollar"); `\frac{a}` released before its 2nd group. The test-file hunk CONFLICTS with today's test file: resolve by hand, keeping every existing test. | `...\memory\project_spoken_notation_chunking.md` |
| d | `coaching-card.patch` (verbalStreamFilter.ts + test, new WhatToAnswerLLM.negotiationCard.test.ts) | >200-word coaching cards cut by cutAtWordBudget. NOTE the memory says this path is UNREACHABLE today (main.ts drops the advisor's prompt). Verify reachability on today's code first; if still unreachable, do NOT land it — report it as "unreachable, parked". | `...\memory\project_coaching_card_chain.md` |

## Per fix, in order a, b, c, d
1. Read the background note and the patch.
2. On today's code, apply ONLY the patch's test changes. Run them: they must FAIL for the defect's reason (quote the failure line). If they pass, the defect is already fixed or the test is wrong — investigate briefly, report, land nothing for that fix.
3. Apply the code change (adapt it to today's code where the patch no longer fits; keep it minimal and in the file's style). Tests pass.
4. Run the related test folder(s) (electron/llm, and electron/ for ipcHandlers) — report pass/fail counts before and after; no new failures.
5. `npx tsc -p electron/tsconfig.json --noEmit`: 6 errors pre-existing; count must not rise.
6. One commit per fix: `fix(<area>): <what> (2026-09-30 fix, landed 2026-10-23)` with a short body (defect, evidence, tests). End with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
7. For c (and d if landed) — they touch verbalStreamFilter.ts: also re-run the D1 replay script `C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\defects-1023\D1-cue-closing-sentinel\replay.mjs` pattern idea for stripSpokenNotation: write `...\D2-uncommitted\replay-notation.mjs` that runs OLD vs NEW `stripSpokenNotation` (the exported function name may differ — find it) over every unique `"raw"` in answers*.json under MAIN's electron\test\golden (recursive, skip node_modules), prose only, and prints total / changed counts and, for changed ones, the changed span length — never answer text. The 09-30 memory says 625 replies unchanged, 0 regressions; report today's numbers.

## Where to work
- Worktree `C:\Users\sotka\OneDrive\Masaüstü\natively-cluely-ai-assistant\.claude\worktrees\whole-turn\.claude\wt-d3`. It is on branch `chk/d2-apply` at ea9cfa60 and clean. Create branch `fix/d2-landings` FROM the D1 commit on `fix/cue-closing-sentinel` (ask the controller for the sha in your first reply if `git rev-parse fix/cue-closing-sentinel` is not available in this worktree — it is the same repository, so it should be).
- Never touch MAIN's checkout or other worktrees, no push, never `git stash`, never `git add -A/-u`. Never read or print .env values. Do not dispatch subagents.
- Windows notes: paths contain "Masaüstü"; use PowerShell; put throwaway scripts in files; `git apply --3way <patch>` works with these exports.

## Report
Reply with the full report as text (you cannot write report files): per fix — status (LANDED sha / ALREADY FIXED / UNREACHABLE-PARKED / BLOCKED), the fail-before line, test counts before/after, tsc count, any adaptation you made, and concerns; plus the notation replay counts.
