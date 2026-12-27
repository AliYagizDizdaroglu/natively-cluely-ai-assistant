# Task 1: the 4 Live session for Version 2
Repo worktree: C:/Users/sotka/natively-wt/llama-b. Make branch feat/simple-pipeline from 48dc636c there. Spec: ../DESIGN-v2.md sections 1, 3 (advice) and 5 row 1; ../DESIGN-v2-review2.md "Task 1 additions" + M2, S1, S2; RULINGS.md here wins over both.
Lab source of the instruction (arm b): ../e4 (find the prompt/tools of arm b; copy its wording exactly, then add only the two notes paragraph of section 3).
Deliver, behind an option of LiveRouterSession (Version 1 = option absent, setup message and events byte-identical, proved by a test against a snapshot taken BEFORE your change):
1. The V2 instruction + three tools (incl. "not a question") with optional `status` / `relation`, own checksum.
2. `spot` event per call: {gen, id, kind: question|no, type?, easy?, at}. Advice values go to the LOG WRITER ONLY, in a separate object, never on the spot event. A malformed call counts as question. Two calls in one message = two events.
3. "no": no answer event, counts toward the refresh of 5. A cancelled "no" is voided, no answer event; a cancelled question behaves as today.
4. `session` event {gen, at, why: up|swap|promoted|closed}, also on a swap and on a standby takeover.
5. The refresh swap waits until the last utterance got its call, or 3 s after its voice stop. "Quiet" comes from our own detector. A refresh can be asked for by reason (`silent`, `version`).
Tests first, seen failing. Targeted tests only: npx vitest run <files> --maxWorkers=1 --minWorkers=1. Root tsc 0 errors, electron tsc exactly the 6 known. No full suite, no app start, no sound, no API call, no subagents. Never print .env, keys, or prompt/question/answer text. Never stash, never `add -A`; commit by path; message ends with:
Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>
Report to T1-report.md here: what changed (file:line), tests with the failing run seen, states not exercised.
