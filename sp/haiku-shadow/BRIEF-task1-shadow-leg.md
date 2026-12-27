# Task 1 — Haiku 5.5 shadow leg in the verbal hedge (test first)

## Where this fits
Natively (Electron interview copilot). Spoken answers come from `streamGeminiWithHedge` in `electron/LLMHelper.ts`
(~line 3567): gemini-3.5-flash-lite HIGH starts first, gemini-3.1-flash-lite LOW joins after a trigger, first token wins.
The user wants claude-haiku-5-5 measured **beside** that path in the next flight: same input bytes, same moment, fully
independent, never shown. This task builds the app side only.

## Approved design (user approved 2026-11-03; implement exactly this)
1. **Flag.** Env `NATIVELY_HAIKU_SHADOW=1` turns it on; anything else (or unset) = off and the code path is not entered
   at all. Follow the style of the existing `verbalHedgeEnabled()` helper.
2. **Fires** at the start of `streamGeminiWithHedge`, before/at the same time as the front leg starts, with the SAME
   `systemInstruction` string and SAME `userMessage` string the Gemini legs receive (byte-identical; no rewriting,
   no trimming, no extra instructions). `imagePaths`: when present, send the same files as Anthropic base64 image
   blocks before the text in the user turn (reuse however the Gemini path reads image files; if that is awkward,
   ask — do not invent a second reader with different behaviour).
3. **Independent / detached.** Started with no `await` on the hedge path; the hedge's timing, winner, yielded tokens
   and errors must be byte-for-byte unchanged whether the shadow succeeds, throws synchronously, rejects, or hangs.
   Every shadow error is caught and logged; none propagates; no unhandled rejection. Not aborted when the consumer
   stops the hedge generator (a superseding question) — it runs to completion so every answer can be graded;
   bounded by `max_tokens: 8000` and a 60 s abort timer of its own (use a plain AbortController + setTimeout; never
   `AbortSignal.any` — it leaks under Electron 33).
4. **Nothing reaches the UI.** The shadow's text is never yielded, never sent over IPC, never shown.
5. **Request shape** (Anthropic SDK already in the project, `@anthropic-ai/sdk` 0.74.0 — check its types; pass
   fields the types lack via the SDK's documented pass-through, do not hand-roll fetch):
   - `model: 'claude-haiku-5-5'`, `max_tokens: 8000`, streaming (`client.messages.stream`).
   - `thinking: { type: 'adaptive' }`, `output_config: { effort: 'medium' }` (measured choice: replay of 43 prompts,
     37/43 acceptable vs 35 at low and 30 with thinking off).
   - NO temperature / top_p / top_k (Haiku 5.5 returns 400 on non-default sampling). No assistant prefill.
   - `system: [{ type: 'text', text: systemInstruction, cache_control: { type: 'ephemeral' } }]` (5-minute TTL; the
     system block is identical across the hour and > 512 tokens; the user part is not cached).
   - Its own client: `new Anthropic({ apiKey: <the key the app already uses for Claude: CLAUDE_API_KEY>, baseURL:
     'https://api.anthropic.com' })` — baseURL pinned explicitly. No key → shadow logs one "no key" line and skips.
     Never log the key.
6. **Record per call**, one JSON line appended to `path.join(process.cwd(), 'haiku-shadow.jsonl')`, written only from
   the Electron main process (copy the guard that `electron/services/routerDiag.ts` / `WhatToAnswerLLM.diagLog`
   use for `verbal-diag.log`, ce4e730). Fields: `startedAt` (ISO, the same `t0` the hedge uses), `hedgeFront` (front
   model), `promptSha` (sha256 of systemInstruction + "\u0000" + userMessage, first 12 hex), `ttftMs` (first TEXT
   delta, thinking deltas excluded), `totalMs`, `stopReason`, `inputTokens`, `outputTokens`, `cacheReadTokens`,
   `cacheWriteTokens`, `thinkingChars`, `text` (full raw answer text), `error` (message only, when it failed).
   Also one console line `[LLMHelper] haiku shadow: ttft=<ms> total=<ms> cacheRead=<n> out=<n>` (or `failed: <msg>`).

## Tests (vitest; write them FIRST, watch them fail, then implement)
Put them in a new `electron/LLMHelper.haikuShadow.test.ts`, following `electron/LLMHelper.verbalHedge.test.ts`'s
mocking style. At minimum:
1. Flag off → the Anthropic client is never constructed/called.
2. Flag on → one stream call whose `system[0].text === systemInstruction`, `system[0].cache_control` is ephemeral,
   user text `=== userMessage`, model `claude-haiku-5-5`, thinking adaptive, effort medium, and no
   temperature/top_p/top_k keys.
3. Shadow rejects / throws synchronously / never resolves → the hedge yields exactly the same sequence (sentinel +
   tokens) and the same winner log as with the flag off; no unhandled rejection.
4. Consumer `.return()`s the hedge early → the shadow is NOT aborted (its stream still completes and writes its record).
5. The JSONL record has the fields above, with `ttftMs` measured on the first text delta (a thinking delta first
   does not set it).
6. No shadow text is ever yielded by the hedge generator.
Break-the-code check: after green, temporarily make the shadow `await`ed (or yield its text) and confirm tests 3/6 fail; restore.

## Constraints
- Work on a NEW branch `feat/haiku-shadow` created from commit `8e82d2251646b2e3dd2fbf22bb1831b8bfac9232` inside your
  isolated worktree. Commit there (end messages with `Co-Authored-By: Claude Sonnet <noreply@anthropic.com>`).
  Do not push, merge, stash, or touch any other branch or checkout.
- Do not run the Electron app. Do not make any real network call: tests mock the SDK.
- Never read, print or copy `.env` or any key value.
- Type-check: `npx tsc -p electron/tsconfig.json --noEmit` (6 pre-existing errors are known; add none). Run the
  LLMHelper test files touching the hedge plus your new file.
- Match surrounding style and comment density; minimum code; no unrelated changes. No subagents.

## Report
Write the full report to `C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\haiku-shadow\task1-report.md`
(what changed, commits, test output tail, the break-the-code result, open concerns). Reply with only: status
(DONE / DONE_WITH_CONCERNS / NEEDS_CONTEXT / BLOCKED), commit SHAs, one-line test summary, concerns.
