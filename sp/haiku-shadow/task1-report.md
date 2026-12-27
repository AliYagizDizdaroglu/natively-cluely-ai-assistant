# Task 1 report: haiku shadow leg

Status: DONE_WITH_CONCERNS
Commit: 24d0f756d08a33a05bc22a1a49a26f8ee82100df on feat/haiku-shadow (base 8e82d225)
Worktree: C:\Users\sotka\OneDrive\Masaüstü\natively-cluely-ai-assistant\.claude\worktrees\agent-a8967c51b466b5f34

## What changed
- electron/llm/haikuShadow.ts (new): haikuShadowEnabled() (exactly '1'), runHaikuShadow() (client with pinned baseURL, messages.stream with
  model claude-haiku-5-5, max_tokens 8000, thinking adaptive, output_config effort medium, system block with ephemeral cache_control, no
  sampling keys; own AbortController + 60 s setTimeout passed as the request `signal`; all errors caught; JSONL record guarded by
  process.type === 'browser', path computed at call time from process.cwd()).
- electron/LLMHelper.ts (+15 lines): import, and in streamGeminiWithHedge right after the "verbal hedge: front=" log, a flag-guarded
  `void runHaikuShadow({...})` inside try/catch. Images: reuses this.processImageForVision (the Gemini legs' own reader), loaded inside the
  shadow's own async path so it cannot delay the hedge. Key: this.claudeApiKey (the app's Claude key; no key -> one "no key" line).
- electron/LLMHelper.haikuShadow.test.ts (new): 12 tests.
- The SDK 0.74.0 types already have thinking {type:'adaptive'}, output_config.effort and cache_control; no pass-through needed. `model` accepts any string.

## Tests
Written first: 10 of 12 failed against the unmodified hedge (the 2 passing were flag-off and no-yield, which hold trivially). After implementation:
`LLMHelper.haikuShadow + verbalHedge + stallFallback`: 3 files, 39 tests passed.
tsc -p electron/tsconfig.json --noEmit: exactly the 6 known errors (GeminiLiveRouter, ipcHandlers x3, KnowledgeOrchestrator x2), none new.

## Break-the-code
- `await runHaikuShadow` instead of `void`: 5 tests fail (hang, gated-slow, early-return, both record tests all time out).
- thinking_delta also sets ttft: the ttft-after-thinking test fails (the main record test does not catch it, by design it has thinking first AND a gate; the dedicated test does).
- `yield 'Use idempotency keys.'` in the hedge: the no-shadow-text test fails.
- Restored; working tree clean after commit.

## Not exercised / concerns
- No real Anthropic call: the actual wire shape (claude-haiku-5-5 accepting adaptive + effort + cache_control via SDK 0.74.0, the real stream event shapes for usage on message_start/message_delta, cache fields) is verified only against a mock built from the SDK types. First live flight must check one record.
- "Consumer stops -> not aborted" holds by construction (shadow shares no signal with the hedge); no mutation was run for it, only a behavioural test.
- Test strings: the Gemini legs get a decorated system/user string (streamChat adds to what it is handed); the shadow gets exactly what streamGeminiWithHedge receives (verified equal to what generateContentStream received), not the raw undecorated prompt.
- Image mime: processImageForVision falls back to image/png for unreadable files; the type cast to 'image/jpeg'|'image/png' is a cast, not validation.
- The 60 s timer is cleared in finally; a hung stream that ignores abort would still leave the promise pending (SDK honours signal).
- A record is also written on failure (with `error`), and ttft/total partials; the brief said error "when it failed", so this is consistent.
- Test hygiene: afterEach restores spies individually; vi.restoreAllMocks wipes the module mocks' implementations in this vitest version.
- Vitest was run through the main checkout's binaries with --root . (no node_modules in the worktree).

## Fix round 1
Commit: see `git log feat/haiku-shadow` (second commit, "review round 1").
- F1 `maxRetries: 0` and F6 `authToken: null` on the shadow client; pinned by the exact-constructor-args test.
- F2 screenshot turns (imagePaths non-empty): no request, no image loading (image code removed from the shadow); one record `{startedAt, hedgeFront, promptSha, skipped:'images'}` and the line `[LLMHelper] haiku shadow: skipped (images)`. Test: no Anthropic call, processImageForVision called once (the Gemini front leg's only), record and log asserted.
- F3 no code change (scorer dedupes on promptSha, keeps first).
- F4 record write is `fs.promises.appendFile(...).catch(() => {})`; tests spy on it and await the writes.
- F5 new tests: renderer-type process writes no file; after a finished shadow no timer remains (vi.getTimerCount()===0) and the signal is not aborted after 60 s.
- `haiku-shadow.jsonl` added to root .gitignore.
- Results: new + verbalHedge + stallFallback = 3 files, 41 tests pass; tsc = the 6 known errors only.
- Break-the-code: removing `maxRetries: 0` fails the request-shape test; removing the `process.type` guard fails the renderer test; both restored.
- Not covered: the Gemini image-order difference and thinkingChars=0 caveat (review item 7) remain registration notes; the async write is untested against a real OneDrive lock.
