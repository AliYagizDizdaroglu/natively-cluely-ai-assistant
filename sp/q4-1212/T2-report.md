# T2 report: the answer guard on typed and screenshot answers

Status: DONE_WITH_CONCERNS. Commit 703f9d2e on feat/local-llama-answer-guard (on top of 54fc8817). Staged by name: ipcHandlers.ts, WhatToAnswerLLM.ts (one word), answerGuardChat.ts, answerGuardChat.test.ts, ipcHandlers.typedGuard.test.ts. faultDrill.ts and natively_debug.log.1 left alone.

## Paths found
- gemini-chat-stream: ONE wrap, `stream = guardChatStream(stream!, imagePaths?.length ? 'screenshot' : 'typed')`, just before the token loop. It covers all three branches (typed verbal Flash, streamChat typed, streamChat screenshot chain), since the screenshot answer is the same stream.
- gemini-chat: result through guardChatText (typed, or screenshot when images are attached).
- analyze-image-file: `text` through guardChatText ('screenshot').
- Hands-free screenshot cues: already go IntelligenceEngine.runWhatShouldISay -> WhatToAnswerLLM.generateStream, the guarded stream. Left as is.
- NOT wrapped (outside the brief): generate-code-hint (runCodeHint) and runBrainstorm stream through their own LLMs.

## Design
- New electron/llm/answerGuardChat.ts: guardChatStream / guardChatText / chatNoAnswer. It reuses guardAnswerHead with mode 'strip' and the same per-call NATIVELY_ANSWER_GUARD switch. Guard patterns untouched.
- Final trip text: `[No answer — answer guard: <kind> — ask again]`, the spoken path's words (NO_ANSWER_SENTINEL).
- Model-source sentinels (`__model_source:...__`) are taken out of the guard's input and passed on ahead of the next text. Without this the screenshot chain's sentinel is chunk 1, the guard decides "clean" on it, and the real text goes unguarded (caught by design, covered by a test).
- Logs, console + verbal-diag.log via the now-exported diagLog: `guard: pass held=Nc Nms path=typed|screenshot` and `guard: trip kind=K head=Nc held=Nms action=strip|final path=...`.

## BEFORE / AFTER
Source: copy of natively.db read through \\localhost\C$ (the sandbox AppData path is a stale MSIX shadow and is corrupt; the real file plus -wal/-shm copied to t2/). Table ai_interactions, type='chat' (typed + screenshot via both chat handlers; metadata_json is empty so typed and screenshot cannot be told apart). type='assist' is the spoken path and was excluded. No flight export holds typed/screenshot answers (hands-free screenshot answers are spoken-path).

| | BEFORE (classifyHead on stored) | AFTER (real guardChatStream, 1-3 chunk splits, 198 replays) |
|---|---|---|
| answers | 66 scanned (0 empty) | 66 |
| trips | 1: meta_subject, ai_interactions id=200 | 1: meta_subject, id=200 (equals BEFORE); 0 kind disagreements |
| clean answers whose output changed | n/a | 0 (byte compare, 195 clean replays) |
| held, clean answers | n/a | wrapper time p50 0.02 ms, p90 0.03 ms, max 2.02 ms |

Calibration: classifyHead gave meta_subject for "The user is asking about caching." and null for a clean head. A typed answer did slip through to storage in the real data (id=200), so the gap was real.

## Tests
- New: answerGuardChat.test.ts (27 tests: per path typed/screenshot, stream and text: clean byte-identical across 3 splits, meta stripped, final trip message, error object, guard off unchanged, sentinel pass-through, source error propagates, empty text; source pins that each of the three handlers is wired) and ipcHandlers.typedGuard.test.ts (4 tests on the REAL gemini-chat-stream handler with only the Gemini SDK mocked).
- Full suite BEFORE (re-measured at start): 2,757 passed / 80 skipped / 1 failed. AFTER: 2,788 passed / 80 skipped / 1 failed (+31). The one failure is ChipDeduper.paraphraseReplay.test.ts (0 vs 615, recorded run data absent), the known environment failure.
- tsc -p electron/tsconfig.json: 6 errors before and after, the same pre-existing ones (ipcHandlers ones moved 3491 -> 3497).

## Mutation (each reverted, file restored byte-identical)
- gemini-chat-stream unwired: 3 fail (typedGuard "planning head is stripped", typedGuard "only a planning line", wiring pin).
- gemini-chat unwired: 1 fails (wiring pin).
- analyze-image-file unwired: 1 fails (wiring pin).

## Concerns / not shown
- gemini-chat and analyze-image-file are covered by the module tests and source pins only, not by a real-handler run; their seam to the real LLMHelper was not exercised.
- The no-answer text is a normal token on gemini-chat-stream, so it is stored in session history, the usage log and the phone mirror's done message like an answer (the spoken path hides it via the engine). Small; say if you want it excluded.
- The AFTER "held ms" is the wrapper's wall time on stored text, not real model streaming latency; a clean head that starts like "The user..." or "{" is held until a sentence end (up to 160 chars) in live streaming.
- Only 66 stored answers, 1 trip: the rate is too small to say anything about Qwen4 on these paths. No live model or app run (not started per brief).
- diagLog in WhatToAnswerLLM.ts is now exported (one word) so both paths share the file writer.
- Throwaway files in t2/: before.mjs, after.mjs, mutate.mjs, schema.mjs, natively.db copy, stored.json (contains answer text; delete when done), guardchat.bundle.cjs.

## Fix round 1 (review B1, I1; controller ruling)
Commit: see the second T2 commit on feat/local-llama-answer-guard (after 703f9d2e).

Policy now on typed/screenshot paths: meta_subject observe only (logged `action=observe`, never held, bytes unchanged); meta_thinking stripped; error object at an unfenced head is a trip, a ```json fence is content; a final trip passes the ORIGINAL text (`action=final-passthrough`, the rest of the stream follows). The no-answer message and chatNoAnswer are gone, which also settles M1 (nothing odd enters history).

Code: answerGuard.ts GuardCtl gained two opt-in fields, `ignoreKinds` and `fenceIsContent`; the spoken path passes neither. answerGuard.test.ts is untouched and green (run with the new tests). answerGuardChat.ts rewritten: drives the source by hand so a trip does not close it, keeps what the guard consumed so a final trip can replay it, observes meta_subject on the first 160 head chars. I1: guardChatStream wraps runFollowUp ('typed'), runCodeHint and runBrainstorm ('screenshot') in IntelligenceEngine.ts.

Stored hit id=200 verdict (structural features only, text not printed): TRUE positive, planning text. It opens "The user wants...", with a 635-char first paragraph, 48 paragraphs and a 12,082-char answer after it, from a 31-char question that does not mention the interviewer. Caveat: judged from structure, not read. Consequence: under the ruling this real planning head is now only observed on typed paths, so it would show raw.

AFTER replay (real bundled wrapper, 66 stored answers, 198 replays in 1-3 chunk splits):
| | BEFORE | AFTER |
|---|---|---|
| hits | 1 meta_subject (id=200) | 1 meta_subject, action=observe (3/3 splits); 0 kind disagreements |
| tripped answers whose output differs from the original | n/a | none (all pass byte-identical) |
| clean answers changed | n/a | 0 of 195 clean replays |
| wrapper time on clean answers | n/a | p50 0.03 ms, p90 0.05 ms, max 2.49 ms |

Tests: new/updated files green; full suite 2,805 passed / 80 skipped / 1 failed (ChipDeduper.paraphraseReplay, known environment failure); was 2,788 after round 0 and 2,757 at start. tsc: the same 6 pre-existing errors.

Mutations (each reverted): gemini-chat-stream unwired (2 fail: handler test + pin), gemini-chat (pin), analyze-image-file (pin), code hint / brainstorm / follow-up unwired (pin each), meta_subject no longer ignored (6 fail incl. not-held test), fence no longer content (2), final trip no longer replays the original (7), thinking not stripped (16), core hold for ignored subject removed (2, the not-held test).

Not covered: the wiring of code hint / brainstorm / follow-up is pinned in source text only (no engine harness run); M3 (screenshot-branch handler test), M4 (sentinel timing) and M5 (model= in the log) not done. Real-model behaviour not exercised. Answer-text files (stored.json, DB copy) deleted from t2/.
