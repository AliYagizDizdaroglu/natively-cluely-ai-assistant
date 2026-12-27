# Rules for every builder tonight
- Work ONLY in your own worktree (named in your task). Never touch MAIN or other worktrees. node_modules there is a junction to MAIN: never delete it, never `git worktree remove`, no npm install, no new dependency.
- Test first: see each new test fail, then pass. After it passes, break the code once on purpose for each deciding check and see it caught.
- Run only affected tests while working (`npx vitest run <files> --maxWorkers=2`), then both type checks: `npx tsc --noEmit` = 0 errors, `npx tsc -p electron/tsconfig.json --noEmit` = 6 known errors.
- Minimum code, match the style, surgical diff. Every new behaviour has an env off switch that restores today's behaviour exactly. New env names go into electron/archive/setupInfo.ts like the others.
- Never read or print .env, credentials or keys (names and presence only). Never print or log prompt, question, answer or transcript text: ids, counts and times only.
- No app start, no sound, no Windows settings, no network calls unless your task says so. Never close the user's apps.
- Commit by path (never `git add -A`, never stash, never push), message ending with: Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>
- No subagents. Write your report to the file named in your task: what was built (file:line), every state and whether a test exercised it, mutants, what is NOT covered. Return only: status, commits, one-line test summary, concerns.
