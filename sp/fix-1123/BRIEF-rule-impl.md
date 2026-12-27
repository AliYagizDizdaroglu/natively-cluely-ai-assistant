# Brief: land-ready spoken-commands rule on a branch (NOT landed; lands only if the bench PASSes)

Repo: C:\Users\sotka\OneDrive\Masaüstü\natively-cluely-ai-assistant (MAIN, branch fix/coding-style-suffix-all-gemini @199d7a30).
Work in YOUR isolated worktree; create branch fix/b1-1123-commands from 199d7a30. Do not touch MAIN's working tree, do not push.

Binding spec: C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\fix-1123\REGISTRATION-spoken-commands.md (Revision 3, sha 3af6c320e1bd):
use its EXACT rule line, anchor and placement (constant name as registered, inside SPOKEN_LENGTH_AND_DEPTH in electron/llm/prompts.ts),
and its landing-commit note about the structure block. The bench built arms by inserting the rule text verbatim at the anchor of the captured
system prompts — the code change must produce byte-identical prompt text to the bench treatment arm (bench check: fix-1123\bench\build-arms.mjs
and arms/T*; compare the rendered prompts from the code against the treatment arm's system text for the two verbal prompt variants; print only
"identical"/"differs at offset N", never the text).

Test first (superpowers:test-driven-development): failing tests that (1) both verbal prompts the hedge legs use contain the rule line exactly once,
(2) the coding prompt and any non-verbal prompt do NOT contain it, (3) rendered verbal prompt == captured prompt + inserted line (or an equivalent pin).
Watch them fail, implement, watch them pass. Update existing prompt pins/snapshots that legitimately change (ipcHandlers.typedPrompt.test.ts etc.) —
list every pin you changed and why.

Gates: `npx tsc --noEmit -p .` (root, expect 0), `npx tsc --noEmit -p electron/tsconfig.json` (expect the 6 pre-existing errors, unchanged),
vitest full (expect all pass except the pre-existing interview60.prompts.test.ts load failure). Run vitest from a temp cwd with --root <worktree> if
tests write cwd-relative files.

Commit on fix/b1-1123-commands (message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`), named files only, never `git add -A`.
Never print prompts/answers/.env. Return: status, commit sha, test counts (before red / after green), gate totals, pins changed, the byte-identity result.
