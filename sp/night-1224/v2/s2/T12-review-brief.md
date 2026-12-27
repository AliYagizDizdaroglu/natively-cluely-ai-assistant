# Review of T12 (fresh Opus): Version 2 never replaces an answer
Diff: `git -C C:/Users/sotka/natively-wt/llama-b diff 2fe6c528..feat/simple-pipeline`. Requirements: DESIGN-s2.md section A, REVIEW-s2.md, T12-brief.md rulings. R2 was later changed: a repeat = own words 4+ AND no new content word against the first question's sent text (similarity threshold only if that question went out on 3.1's words alone). Builder's claims: T12-report.md (check, do not trust).
Check against the REQUEST, what is missing first:
1. Version 1 identical (every shared-file change behind an option; payload keys absent, not undefined).
2. A question lost or answered twice in any order of: final, 3.1 report, 4 Live call (kept, late), voice stop, queue start, abort, 2->1->2 switch, answer failing or stalling while a follower waits.
3. The R4 merge in answerQueue/turnFeed: can it ever drop a real own-words question or a started answer?
4. Is the code as small as it can be? Name what can go.
5. Break each deciding check yourself where the builder's mutants did not.
6. READY FOR SMOKE yes/no.
Rules: never print prompt/question/answer text, keys, .env. Work in a scratch copy for mutants (never edit the shared tree). Targeted vitest single worker only; no full suite, build, app or API (flight in the air). No subagents. Python with -I.
Output: T12-review.md, max 60 lines.
