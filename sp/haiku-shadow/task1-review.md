# Review: task 1, haiku shadow leg (8e82d225 -> 24d0f756, feat/haiku-shadow)

Reviewer: Opus, 2026-11-03. Read: brief, report, full diff, LLMHelper.ts (streamWithGeminiModel 3324-3422, stall fallback 3480-3552, hedge 3568-3657, processImageForVision 940-953), routerDiag.ts, verbalHedge.ts, SDK 0.74.0 MessageStream.js and client.js. Ran `vitest run LLMHelper.haikuShadow + LLMHelper.verbalHedge` (read-only, --root worktree): 2 files, 32 passed.

## Verdict: CHANGES_REQUIRED

Both changes are small. One line (`maxRetries: 0`), plus a decision on the screenshot-turn CPU overlap (fix it or accept it in writing). Everything else the brief binds holds:

| Constraint | Holds? | Evidence |
|---|---|---|
| Hedge sequence, winner and errors unchanged; no unhandled rejection | yes | `void` plus an internal catch-all. The real SDK's MessageStream iterator registers `on('error')` and `on('abort')` (MessageStream.js:556/563), so its `Promise.reject` paths (285, 302) never fire. connected/end promises are pre-caught (69-70). |
| No AbortSignal.any | yes | Own AbortController + setTimeout, cleared in `finally`. |
| Byte-identical strings | yes | streamWithGeminiModel sends `fullMessage` as `parts[0].text` and `systemInstruction` as `config.systemInstruction` with no further decoration (3332, 3360). The shadow receives the same two parameters of streamGeminiWithHedge. The decoration noted in the report happens upstream in streamChat, so both sides get it equally. Fair. |
| Request shape, pinned baseURL, key not logged, no key = one line | yes | SDK 0.74 types carry adaptive / output_config / cache_control, so no pass-through is needed. |
| Record fields; ttft on the first text delta; main-process guard | yes | Same `process.type !== 'browser'` guard as routerDiag. |
| Flag off = path not entered; not aborted on consumer stop; 60 s + max_tokens bound | yes | |
| No shadow text reaches yield/IPC/UI | yes | Only metrics go to console. Text goes only to the JSONL file. |
| Concurrency | yes | Per-call client, controller, timer and record. No shared mutable state. Several in flight at once is safe. Each holds at most 60 s. |

## Findings

### 1. important: SDK auto-retries silently inflate the measurement. electron/llm/haikuShadow.ts:53
`new Anthropic({ apiKey, baseURL })` keeps the SDK default `maxRetries = 2` (client.js:72). On a 429, 529 (overloaded), 5xx or connection reset, the SDK retries with backoff (0.5 s to 8 s, and it honours `retry-after`).
- Failure scenario: Haiku is overloaded on the first attempt and succeeds on the retry. The record shows `ttftMs` around 9000 with no `error` and no sign that a retry happened. The Gemini legs have no such retry (a hedge leg failure is a failure). So the comparison the flight exists for is biased, and invisibly so: a transient failure looks like slow latency.
- The 60 s timer still bounds it, so this is a measurement defect, not a safety one.
- Fix: `new Anthropic({ apiKey, baseURL: 'https://api.anthropic.com', maxRetries: 0 })`. A test can pin it: `expect(ctorCalls[0].maxRetries).toBe(0)`. The existing `toEqual` on ctorCalls will need updating anyway.

### 2. important: on screenshot turns the shadow's image work runs ahead of and alongside the front leg's. electron/LLMHelper.ts:3587
The shadow is started before `start(FRONT)`, and its `loadImages` calls `processImageForVision` (readFile, then a sharp resize to 1280 and JPEG q80) on the same files. Its readFile is queued on the libuv threadpool first. Its sharp/libvips job then competes for the same cores as the front leg's own identical job.
- Failure scenario: a screenshot turn with one large capture. The front leg's image prep (the hedge's t0-to-request time) gets slower by the shadow's share of the CPU. This was not measured; likely tens of ms. That violates "the hedge's timing unchanged whatever the shadow does" on exactly the turns where image prep dominates time-to-first-token.
- The text-only turns (most of the hour) are unaffected. The shadow's synchronous prefix there is one sha256 of the prompt and one `existsSync` per path, which is negligible.
- Fix, options in order of preference:
  - (a) Load the images once per hedge call and give the same promise to the legs and the shadow. This touches the Gemini path, so it needs its own care and test.
  - (b) Start the shadow's `loadImages` only after the front leg's first token, or after its `first` settles. This costs the shadow "same moment" on screenshot turns only.
  - (c) Accept it, and state the residual in the brief/registration with one measured number (front t0-to-first-token on a screenshot turn with the flag on vs off).
- Untested either way: the image test uses an undecodable file, so only the raw-PNG fallback ran, never sharp.

### 3. minor: the verbal redirect round fires a second shadow for the same question. electron/LLMHelper.ts:3581
When both hedge legs fail, WhatToAnswerLLM's pre-token redirect (WhatToAnswerLLM.ts:442, primaryFirst) re-enters streamGeminiWithHedge, and that launches another shadow with the same strings.
- Failure scenario: a Gemini 503 day like r4 (6 "nothing shown"). That produces two records per affected question: same `promptSha`, different `startedAt`/`hedgeFront`. A naive per-record grade double-counts Haiku on exactly the questions where Gemini failed.
- Fix: either document it for the grader (dedupe on promptSha, keep the first), or skip the shadow when `frontModel !== GEMINI_FLASH_FALLBACK_MODEL` (the redirect round). The first option is cheaper and keeps the code minimal.

### 4. minor: a synchronous append of up to ~30 KB on the Electron main thread. electron/llm/haikuShadow.ts:25
`fs.appendFileSync` of the full answer text (up to 8000 tokens) into `process.cwd()`, which is the OneDrive-synced repo. It can land while another hedge is streaming, because the shadow often finishes during the next question.
- Failure scenario: a OneDrive or AV lock makes the write take hundreds of ms. That blocks the main process event loop: IPC, the hedge's token relay, STT handling.
- The brief said "copy the guard", which applies to the `process.type` check. It did not require copying the sync write, though verbal-diag.log does the same at smaller sizes.
- Fix: `fs.promises.appendFile(...).catch(() => {})`. One write per line is still atomic enough for JSONL at this size.

### 5. minor: test gaps (the break-the-code list does not cover these)
- Removing the `process.type !== 'browser'` guard fails no test. Add one with `process.type = 'renderer'` expecting no file.
- Timer cleanup on success is unasserted. For example `vi.getTimerCount()` after settle, or check that the signal is still not aborted after advancing 60 s on a completed shadow.
- The image test checks `typeof data === 'string'` only. It should compare `content[0].source` to the Gemini call's `parts[1].inlineData` (data and mime). As written, a shadow that sent different bytes would pass. It also exercises only the fallback path (see finding 2).
- `maxRetries` (finding 1) is unpinned.

### 6. minor: environment leakage into the shadow client. electron/llm/haikuShadow.ts:53
The SDK reads `ANTHROPIC_AUTH_TOKEN` from the environment when `authToken` is not passed (client.js:49). If the app is launched from a shell that has it set, the shadow also sends `Authorization: Bearer ...`, possibly for another account. baseURL is pinned, but auth is not.
- Fix: pass `authToken: null`.

### 7. minor: residuals to state in the flight registration (no code change)
- **Image order differs by design:** Gemini gets text then images (3332-3339), Haiku gets images then text (per the brief). Same bytes, different order.
- **`thinkingChars` may read 0 even when the model thought.** SDK 0.74's `ThinkingConfigAdaptive` has no `display` field. If the API omits thinking text by default for this model, `outputTokens` still includes the thinking. Check one live record.
- **The Claude key may be bad.** Project memory (s50f, 2026-09-15) records the .env Claude key returning 401. If that is still true, every record will carry `error`. Run one live probe with the app's key before arming the flight. (I did not read the key.)
- **A typo in the flag is silently off.** `NATIVELY_HAIKU_SHADOW=true` turns the shadow off with no warning, unlike verbalHedgeEnabled, which throws on a typo. That follows the brief ("anything else = off"), but a flight could collect nothing silently. The launcher should assert at least one `haiku shadow:` line early in the hour.

## Not shown
- No real Anthropic call was made, so the wire acceptance of adaptive + effort + cache_control on claude-haiku-5-5 and the real event/usage shapes are unproven.
- The CPU overlap in finding 2 is inferred, not measured.
- I did not run tsc. I relied on the report's "6 known errors".
