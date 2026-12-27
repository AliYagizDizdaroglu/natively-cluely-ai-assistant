# Common rules for every Version 2 brief
**Read first:** your brief, INTERFACES.md, RULINGS.md (wins over everything), ../DESIGN-v2.md (the sections your brief names). T1-brief.md is task 1's; its code is the truth for the session's types.

**Where:** worktree C:/Users/sotka/natively-wt/llama-b, branch `feat/simple-pipeline`. Line numbers are those of 48dc636c. Several agents share this tree and its index:
- Edit only the files your brief says you OWN. Need something elsewhere: stop and report, do not edit.
- Commit by path only: `git add -- <new files>` then `git commit -- <your paths>`. Never `add -A`, never stash, no checkout/reset, no branch change, no push. If the index is locked, wait and retry.
- The commit message ends with: `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`

**Tests:** written first and SEEN FAILING, each for its own reason; put the failing line in the report. Then break the code once per deciding check and see the test fail. Only targeted: `npx vitest run <files> --maxWorkers=1 --minWorkers=1`. Also run the existing tests of each file you touch.
**Types:** `npx tsc --noEmit` gives 0 errors; `npx tsc --noEmit -p electron/tsconfig.json` gives exactly the 6 known. An error in a file you do not own is another agent's half-done work: re-run later, else report it.
**Never:** full suite, starting the app, a build, sound, any API call, subagents, edits to old snapshots.
**Privacy:** never print or log .env, keys, prompt, question or answer text. `[Spot]` lines carry ids, times and types only.

**Version 1 is byte-identical:** same decisions, events, payload keys (an absent field is absent, not `undefined`), log lines and network calls. New code in shared files sits behind the Version 2 object or an optional argument.

**Style:** smallest change; match the file (`services/` 4 spaces, `main.ts` 2). A measured number gets its source in a comment. No unrequested options.

**Report:** `Tn-report.md` in this folder, at most a page: what changed (file:line), each test with its failing run, mutants tried, states NOT exercised, anything here that did not match the code.
