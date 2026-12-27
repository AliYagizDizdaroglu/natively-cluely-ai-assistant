# Realtime speech model as EAR + ROUTER with a stronger text pipeline (Gemini Live focus, OpenAI Realtime comparison), state as of Dec 2026

Method note: ~22 tool calls. Search-engine summaries are used only where marked; the primary pages fetched were Google AI Studio/Gemini API docs, Google Cloud blog, Google blog, LiveKit docs, Deepgram docs, Artificial Analysis leaderboard, GetStream blog. Items tagged [Gemini Live] apply specifically to Gemini Live; [general] are cross-vendor.

## 1. Hybrid "fast realtime + slow smart model" patterns (delegation, router, speculative, filler)

### Takeaway
Everyone converges on the same shape: a low-latency front model keeps the conversation, hard work is delegated through a NON-BLOCKING tool call to a stronger model, the front model is told not to answer the delegated question itself, and the result is voiced when it returns. For Gemini Live, async tools exist on gemini-live-1, gemini-4-live, gemini-3.8-live and 2.5-flash-live, but NOT on gemini-3.1-flash-live-preview (sync only).

### Cited Findings
- LiveKit documents the "talker-reasoner / fast brain, slow brain" pattern: primary agent on a low-latency model, a subagent (separate LLM with its own context, example: gemma-4-31b-it front, gemini-3.1-pro subagent) behind a non-blocking async tool; `ctx.update()` at tool start releases the conversation, the result is voiced as a follow-up. LiveKit says to try a single agent first if one model meets both latency and quality needs. — [LiveKit subagent delegation](https://docs.livekit.io/agents/logic/patterns/subagent-delegation/)
- LiveKit specifics: the front agent acknowledges in one short sentence and its instructions PROHIBIT answering the delegated question itself (so it cannot contradict the later result); subagent gets a focused context (system message + question, not full history, or a truncated copy); subagent told to answer in at most three sentences in voice-ready prose; filler `delay=5s, interval=10s, max_steps=3`; `CANCELLABLE` so abandoned reasoning stops; `on_duplicate="reject"` to block a repeated delegation while the first runs; default `reply_maybe_covered_template` lets the model return an empty reply when it thinks the result was already covered, so the result can silently never be spoken (override it to require delivery). — [LiveKit subagent delegation](https://docs.livekit.io/agents/logic/patterns/subagent-delegation/)
- LiveKit caveat: filler is reliable on the non-blocking path; on a blocking tool a latency-optimized model may treat its own filler as a user turn; blocking calls leave the conversation silent for their whole duration so keep them short; behavior depends on instruction following and a single manual test can miss dropped results. — [LiveKit subagent delegation](https://docs.livekit.io/agents/logic/patterns/subagent-delegation/)
- [Gemini Live] Async function calling: `behavior: NON_BLOCKING` (default on gemini-live-1, gemini-4-live, gemini-3.8-live) vs `BLOCKING`; `scheduling` on the FunctionResponse: `INTERRUPT` (stop and report now), `WHEN_IDLE` (wait until current output finishes), `SILENT` (use later, do not announce). When thinking_level on gemini-live-1/gemini-4-live is LOW/MEDIUM/HIGH, only NON_BLOCKING is allowed and scheduling is NOT supported. — [Gemini Live tools doc](https://aistudio.google.com/docs/live-api/tools.md.txt)
- [Gemini Live] Model support matrix for function calling: gemini-live-1 and gemini-4-live: sync+async at default/MINIMAL, async-only at LOW/MEDIUM/HIGH; gemini-3.8-live: sync+async; gemini-3.8-live-extended-thinking: async only; gemini-live-duplex-1: async only, keep tool calls short because calls over ~20 s can cause filler speech or made-up answers; gemini-3.1-flash-live-preview (labelled legacy): sync only, always pauses until you send the tool response; gemini-2.5-flash-live-preview: sync+async. — [Gemini Live tools doc](https://aistudio.google.com/docs/live-api/tools.md.txt)
- [Gemini Live] The tools doc has no delegation example; the capabilities doc confirms 3.1 Flash Live Preview: function calling sync only, no proactive audio, no affective dialog. — [Gemini Live capabilities](https://aistudio.google.com/docs/live-api/capabilities)
- [Gemini Live] Google's reference architecture: "To avoid freezing the audio while waiting for a slow tool call, default to non-blocking execution of tool calls, database queries, and delegated sub-agent tasks"; orchestrator "delegates complex work to background domain sub-agents"; barge-in needs tool cancellation reconciliation; tool/DB calls take "a few seconds" so must stay off the media path (media packets every ~20-40 ms). No router or filler technique described. — [Google Cloud reference architecture](https://cloud.google.com/blog/topics/consulting/a-reference-architecture-for-live-multimodal-agents/)
- [Gemini Live] Google Live best-practices: state in system instruction when each tool should be called, in its own sentence in the flow; "the model performs best with single function calls" (use prompt chaining); persona -> rules -> guardrails order, if-then guardrails; one distinct system instruction per agent; include desired and undesired examples. — [Vertex Live best practices](https://docs.cloud.google.com/vertex-ai/generative-ai/docs/live-api/best-practices)
- [Gemini Live] Gemini Live 1 "narrates naturally during multi-step function calls instead of repeating stock phrases"; Duplex 1 has async tool calling. — [Google blog, Live 1 / Duplex 1](https://blog.google/innovation-and-ai/models-and-research/gemini-models/gemini-live-duplex-1/)
- [Pipecat + Gemini Live] Functions registered with `cancel_on_interruption=False` use Gemini's NON_BLOCKING mechanism on models that support it; a complete async example exists in the Pipecat repo (`examples/realtime/realtime-gemini-live-async-tool.py`, name from a search summary, contents not read). — [Pipecat Gemini Live docs](https://docs.pipecat.ai/pipecat/features/gemini-live) (search summary only)
- [general] Speculative tool calling: two parallel tracks, A = spoken filler to TTS immediately, B = predict and run the tool silently; small router (Llama-3-8B class, regex, or fine-tuned classifier, ~50-100 ms) vs main LLM ~500 ms+; filler costs ~20-50 extra tokens; eager execution only for read-only tools; wrong tool on write action may be irreversible; keep speculative results separate from response generation until the LLM explicitly uses them; no accuracy figures for router. — [GetStream speculative tool calling](https://getstream.io/blog/speculative-tool-calling-voice/)
- [general] Practitioner view: filler masks but does not fix latency; Retell says filler does not fix a slow model or bloated prompt; fast models may skip verification or call tools too early while reasoning models mean dead air. — [Retell, why AI voice agents pause](https://www.retellai.com/blog/why-ai-voice-agents-pause) (search summary only); Vapi says TTFT of the model is often the largest part of voice-to-voice latency — [Vapi understanding latency](https://docs.vapi.ai/assistants/model-intelligence/understanding-latency) (search summary only)
- [OpenAI Realtime] Function tools: model emits call, app runs it and returns `function_call_output`; remote MCP tools are executed by the Realtime API itself. No official "delegate to smarter model" recipe found; prompt must define when to act, ask, confirm or defer, otherwise tools are called too early or repeated; start minimal, evaluate, add rules only for failing behaviors. — [OpenAI realtime function calling](https://developers.openai.com/api/docs/guides/realtime-function-calling), [realtime models prompting](https://developers.openai.com/api/docs/guides/realtime-models-prompting) (search summaries; prompting-guide skeleton incl. a Tools section "names, usage rules, and preambles" confirmed in [cookbook](https://developers.openai.com/cookbook/examples/realtime_prompting_guide))
- Deepgram eager end-of-turn is the speculative-answering primitive on the STT side (see section 2).

### Inferences
- For the copilot, the only safe Gemini Live route to a "hand off" is a tool call (NON_BLOCKING on live-1/4-live/3.8) or a text classification the app parses itself; on gemini-3.1-flash-live-preview any tool call blocks the session until answered, so the handoff must return a quick ack (not the slow answer) and the answer must travel out-of-band to the text pipeline.
- Because the listener is a third party, "filler" should not be spoken audio at all; the app can render the Live model's easy answer or a "thinking" chip in the UI. LiveKit's "front must not answer the delegated question" rule maps to "front must emit the route token only".
- LiveKit's empty-reply risk (`reply_maybe_covered`) is the same failure class as lost results; the copilot should deliver the pipeline answer from app code, not rely on the model voicing it.

### Gaps
- No Vapi or Retell primary doc describing fast/slow handoff; only general latency posts (and only via search summaries).
- No OpenAI primary recipe for realtime-to-stronger-model delegation (only function-calling mechanics); the Pydantic AI doc was named in a summary but not read.
- No published accuracy/false-easy numbers for any router prompt in Live.
- Cookbook example for Gemini delegation: none found.

## 2. Turn detection for a third-party speaker

### Takeaway
No vendor targets a non-user speaker. Practical levers: Gemini server VAD (`silence_duration_ms`, sensitivity, 500-800 ms recommended), manual activity signals with your own end-of-turn model, or a dedicated end-of-turn STT such as Deepgram Flux with eager/final thresholds; speculative work must be cancelable on resume.

### Cited Findings
- [Gemini Live] `automaticActivityDetection` fields: `disabled` (default false), `start_of_speech_sensitivity`, `end_of_speech_sensitivity`, `prefix_padding_ms`, `silence_duration_ms`. Sample values in docs (LOW/LOW, 20 ms, 100 ms) are examples, not defaults. Server silence default about 800 ms; recommended range 500-800 ms; prefix padding 0 may clip word starts. Manual mode: send `activityStart`/`activityEnd`, no `audioStreamEnd`; use an end-of-speech silence threshold of at least 500 ms. Duplex 1 does not support custom VAD. — [Gemini Live capabilities](https://aistudio.google.com/docs/live-api/capabilities)
- [Gemini Live] Google best practice: send 20-40 ms audio chunks, avoid ~1 s buffering, 16 kHz; `explicit_vad_signal=True` returns VAD events; for custom turn detection disable automatic detection and send ActivityStart/ActivityEnd yourself. — [Vertex Live best practices](https://docs.cloud.google.com/vertex-ai/generative-ai/docs/live-api/best-practices)
- [Gemini Live] Turn coverage default is `TURN_INCLUDES_AUDIO_ACTIVITY_AND_ALL_VIDEO` on Live 1, 4 Live, 3.8 Live, 3.1 Flash Live; `TURN_INCLUDES_ONLY_ACTIVITY` on 2.5 Flash Live. — [Gemini Live capabilities](https://aistudio.google.com/docs/live-api/capabilities)
- [Gemini Live] Proactive audio is permanently on for Live 1 / 4 Live / 3.8 Live (setting false errors), configurable on 2.5, unsupported on 3.1; i.e. the newer models decide for themselves whether to respond, which is a router-like behavior but gives no control point. — [Gemini Live capabilities](https://aistudio.google.com/docs/live-api/capabilities)
- [Gemini Live] Reported issues: docs define `prefixPaddingMs` two different ways (min speech duration vs audio retained before speech) — [Google AI forum](https://discuss.ai.google.dev/t/conflicting-definitions-of-prefixpaddingms-in-the-gemini-live-api-documentation/179129); a cookbook issue reports `silenceDurationMs` / `endOfSpeechSensitivity` may not be honored on gemini-3.1-flash-live-preview, unresolved in what I saw — [cookbook issue 1262](https://github.com/google-gemini/cookbook/issues/1262); with automatic detection disabled, input transcription dropped the start of long pause-heavy turns (forum report) — [search summary of discuss.ai.google.dev results](https://ai.google.dev/api/live). All from search summaries; verify empirically.
- [Gemini Live] Gemini Live Duplex 1 is built so users can "pause mid-sentence" or give acknowledgements without stopping the model; but LiveKit says Google advises against Duplex 1 in always-on applications, and it accepts no text/history, ignores `tool_choice`, no session resumption. — [Google blog](https://blog.google/innovation-and-ai/models-and-research/gemini-models/gemini-live-duplex-1/), [LiveKit Gemini plugin](https://docs.livekit.io/agents/models/realtime/plugins/gemini/)
- [LiveKit] Multimodal audio turn detector: use with Gemini by `automatic_activity_detection.disabled=True` plus `turn_detection=inference.TurnDetector()`; page says it works directly on audio, no separate STT required (a separate LiveKit plugin page and a community answer say a streaming STT is required; unresolved). Silence window default 0.5-3.0 s, with multimodal detector 0.3-2.5 s; text model latency ~50-160 ms, 396 MB, Qwen2.5-0.5B-based. — [LiveKit Gemini plugin](https://docs.livekit.io/agents/models/realtime/plugins/gemini/), [LiveKit turn detector](https://docs.livekit.io/agents/build/turns/turn-detector/) (search summary)
- [general] Deepgram Flux: `eager_eot_threshold` fires EagerEndOfTurn early (range 0.3-0.9), `eot_threshold` confirms (0.5-0.9; eager must be <= eot), `eot_timeout_ms` backstop (default 5000). `TurnResumed` means cancel the draft. Eager adds ~50-70% more LLM calls and saves roughly 100-200 ms; start with EndOfTurn only, add eager for expensive pipelines (RAG, function calling); use a smaller model for drafts and call the full LLM on EndOfTurn; cache drafts and reuse if the final transcript matches; log EagerEndOfTurn->TurnResumed vs ->EndOfTurn ratios. Example presets: eager ~0.4 / eot 0.7 fast; eot ~0.85 plus longer timeout for high-reliability. — [Deepgram eager EOT guide](https://developers.deepgram.com/docs/flux/voice-agent-eager-eot), [Flux configuration](https://developers.deepgram.com/docs/flux/configuration) (search summary)
- [general] Full-Duplex-Bench v1.5 includes "user talking to others", backchannel, interruption and background-speech scenarios (498 examples) — [arXiv 2507.23159](https://arxiv.org/html/2507.23159v3) (search summary). Full-Duplex-Bench v1.0 metric: lower takeover rate is better for pause handling and backchanneling; latency is time from user turn end to response start — [arXiv summary via search](https://arxiv.org/html/2507.23159v2).

### Inferences
- Long multi-part questions: with a Gemini silence of 500-800 ms an interviewer's 1-2 s thinking pause will end the turn; options are (a) high `silence_duration_ms` and tolerate latency, (b) disable server VAD and drive Activity start/end from a text-aware end-of-turn model (LiveKit-style, Flux), (c) accept early fires and supersede them (the Deepgram "draft until EndOfTurn" model). Option (c) matches the "TurnResumed = discard" rule.
- The 3.1 `silenceDurationMs` bug report plus differing prefix-padding definitions mean VAD tuning should be measured, not assumed.

### Gaps
- No source addresses third-party/interviewer audio specifically (system audio, no echo, multi-speaker).
- No published numeric pause-handling false-fire rate for Gemini Live server VAD.
- LiveKit detector accuracy tables not retrieved.

## 3. Live as transcriber vs dedicated STT; combining

### Takeaway
Google now ships a dedicated live transcriber (`gemini-transcribe-live-1` / "Gemini 3.5 Transcribe Live") with interim + final results and custom vocabulary; no independent head-to-head versus Deepgram on the same audio was found.

### Cited Findings
- [Gemini Live] On conversational Live models, enable `input_audio_transcription` with an empty object; `custom_vocabulary` up to 1,000 terms, best results up to ~100; put vocabulary there not in the system instruction; set `language_codes`; transcription adds tokens. — [Gemini Live capabilities](https://aistudio.google.com/docs/live-api/capabilities), [Vertex best practices](https://docs.cloud.google.com/vertex-ai/generative-ai/docs/live-api/best-practices)
- [Gemini Live] Dedicated Live transcription model `gemini-transcribe-live-1`: 16 kHz/8 kHz PCM, ~100 ms chunks, 88 languages, TEXT modality; `interim_input_transcription` (speculative partials) vs `input_transcription` (final); `mode` VERBATIM (segments to append) or SMART (cumulative, removes disfluencies); streaming up to 10 min; no diarization or word timestamps (400 INVALID_ARGUMENT); hybrid VAD: client sends `audio_stream_end` on its own silence detection, server VAD as fallback. — [Live transcription doc](https://aistudio.google.com/docs/live-api/live-transcribe.md.txt)
- Google-reported WER (measured by Artificial Analysis): Gemini 3.5 Transcribe 4.0% streaming, 2.6% non-streaming; Gemini Transcribe Live 1 2.6% streaming, ranked 3rd. One secondary table gives Deepgram Nova-3 15.77% vs Gemini 3.5 Transcribe Live 5.50% with no stated test set; treat as unverified. — [Google blog](https://blog.google/innovation-and-ai/models-and-research/gemini-models/gemini-3-5-transcribe/) (search summary), [secondary table](https://mer.vin/news/gemini-3-5-transcribe-google-speech-to-text-api/), [hands-on test](https://flaviocopes.com/gemini-transcribe/)
- Conflict: session limits in docs: audio-only Live sessions 15 minutes without session management (Live capabilities), transcription-only stream 10 minutes. — see the two Google pages above.
- [Gemini Live] Live input transcription is a by-product of the speech model; a developer forum report says it dropped the start of long pause-heavy turns when automatic VAD was disabled — [Google AI forum](https://discuss.ai.google.dev/t/live-text-modality-for-stt/118142) (title only seen; claim from search summary)
- LiveKit's repo example pairs a text-space turn model with Deepgram STT and an OpenAI Realtime model with its own turn detection off — [livekit realtime_turn_detector.py](https://cdn.jsdelivr.net/gh/livekit/agents@main/examples/voice_agents/realtime_turn_detector.py) (search summary)

### Inferences
- Combination that the sources support: send the same audio to both; use the dedicated STT final text (and Flux-style end-of-turn) as the authoritative question text for the text pipeline, and use Live as the router/easy-answerer; reconcile by comparing the two transcripts (disagreement is itself a "hard/uncertain" signal).
- The user's own project findings (Live and Deepgram lose different facts) is consistent with using both; no external source quantifies it.

### Gaps
- No independent Deepgram vs Gemini Live transcription WER on the same audio (confirmed absent in search).
- Latency numbers for Live interim transcripts not published.

## 4. Grounding on long context (resume, prep notes, JD)

### Takeaway
Hard limits are known, but no source measures how faithfully Live models use a long system instruction; OpenAI's guidance says keep prompts short, labelled, non-conflicting. Treat long-context grounding as an unproven risk to test.

### Cited Findings
- [Gemini Live] Context window 128k tokens for native-audio output models (32k for other Multimodal Live models); audio accrues ~25 tokens/s; context-window compression example `trigger_tokens=100_000`, `SlidingWindow(target_tokens=4_000)`, compression discards history; every turn bills all context tokens including the system instruction; implicit caching on Live 1/Duplex 1 with 95% discount on cached input tokens. — [Gemini Live capabilities](https://aistudio.google.com/docs/live-api/capabilities), [Vertex best practices](https://docs.cloud.google.com/vertex-ai/generative-ai/docs/live-api/best-practices), [Google blog](https://blog.google/innovation-and-ai/models-and-research/gemini-models/gemini-live-duplex-1/)
- [Gemini Live] Per-turn updates: on Gemini 3.8 Live, a context-update message (`BidiGenerateContentContextUpdate`, named `send_context_update` in the capabilities doc) can replace `system_instruction` and `tools` mid-session; on Duplex 1 these updates are rejected; on Gemini Live 1 with LOW/MEDIUM/HIGH thinking, declare at least one custom function at setup before updating tools; LiveKit: Gemini Live 1 does not accept conversation history and `update_instructions()` does not change the current session; on 3.1, mid-session updates need livekit-plugins-google 1.8.2+ else close 1007. — [Gemini Live capabilities](https://aistudio.google.com/docs/live-api/capabilities), [LiveKit Gemini plugin](https://docs.livekit.io/agents/models/realtime/plugins/gemini/), [Vertex Live reference](https://docs.cloud.google.com/vertex-ai/generative-ai/docs/model-reference/multimodal-live) (search summary)
- [Gemini Live] Best practice for tool/instruction hygiene: one persona, if-then guardrails, include desired/undesired behavior examples. — [Vertex best practices](https://docs.cloud.google.com/vertex-ai/generative-ai/docs/live-api/best-practices)
- [OpenAI Realtime] gpt-realtime-2 context 128k (earlier models 32k, max input 28,672 tokens); short labeled sections, short bullets beat paragraphs, conflicting instructions degrade; remove overlapping always/never/must rules. One forum thread reports a 16,384-token instruction limit and attention dilution as prompts grow (anecdotal, not official). — [OpenAI voice prompting](https://developers.openai.com/api/docs/guides/voice-prompting.md), [community thread](https://community.openai.com/t/realtime-api-instruction-limit-16-384-tokens-is-too-low-for-production-voice-agents-with-tool-calling/1378932) (search summaries)
- Google's reference architecture recommends proactive sliding-window compression with a compact "session state card". — [Google Cloud](https://cloud.google.com/blog/topics/consulting/a-reference-architecture-for-live-multimodal-agents/)

### Inferences
- Put facts the router must NOT answer from (long resume detail) in the text pipeline and give Live only a compact profile card plus routing rules; use the context-update path only on 3.8 Live, otherwise restart/resume the session to change context.

### Gaps
- No measured recall/faithfulness of Gemini Live over long system instructions; no needle-in-haystack data for Live models.
- Exact system-instruction size limit for Live not found.

## 5. Evaluating a voice router; published benchmarks

### Takeaway
Public benchmarks measure reasoning (Big Bench Audio), duplex behavior (Full-Duplex-Bench), and agentic tool use (tau-Voice), plus TTFA; none measures hand-off accuracy or false-easy rate, which must be built in-house from labelled easy/hard questions.

### Cited Findings (Artificial Analysis snapshot; date not shown on page; GPT-Realtime-2.1/GPT-Live-1 appear alongside)
| Model | SI Index | Big Bench Audio % | Full Duplex Bench % | tau-Voice 2.0 % | TTFA s |
|---|---|---|---|---|---|
| Gemini Live Duplex 1 (Medium) | 91 | 98.3 | 95.2 | - | 0.58 |
| Gemini Live 1 (High) | 90 | 96.9 | 96.2 | - | 0.55 |
| Gemini 4 Live (High) | 87 | 97.9 | 95.6 | 75.0 | 0.41 |
| Gemini 3.8 Live Ext. Thinking (High) | 79 | 97.7 | 91.9 | 68.6 | 1.35 |
| Gemini 3.8 Live | 76 | 91.7 | 96.1 | 30.1 | 1.18 |
| Gemini 3.1 Flash Live High | 71 | 96.6 | 74.3 | 37.7 | 2.99 |
| Gemini 3.1 Flash Live Minimal | 63 | 71.3 | 72.3 | 26.2 | 0.96 |
| Gemini 2.5 Flash Native Audio Dialog | - | 68.6 | - | - | 0.63 |
| Gemini 2.5 Flash Native Audio Dialog Thinking | - | 90.7 | - | - | 3.87 |
| Gemini 2.5 Flash NA Preview Dec 2025 | - | - | 44.0 | 22.8 | - |
| GPT-Live-1 (Astra, medium) | 84 | 90.1 | 94.9 | 74.5 | 1.34 |
| GPT-Realtime-2.1 High | 73 | 95.8 | 95.7 | 45.7 | 1.21 |
| GPT-Realtime-2 High | 72 | 96.6 | 95.3 | 39.8 | 1.14 |
— [Artificial Analysis speech-to-speech leaderboard](https://artificialanalysis.ai/speech-to-speech) (fetched; "-" = no value shown). Methodology: [AA methodology](https://artificialanalysis.ai/methodology/speech-to-speech-benchmarking); Big Bench Audio dataset: [HF blog](https://huggingface.co/blog/big-bench-audio-release); index launched June 23, 2026 combining Big Bench Audio, Full Duplex Bench, tau-Voice (search summary).
- Key reading for a router: Gemini 3.1 Flash Live Minimal scores 71.3% on Big Bench Audio vs 96.6% at High, i.e. thinking level changes reasoning accuracy by 25 points, but TTFA goes 0.96 s -> 2.99 s. Gemini 4 Live (High) has the best TTFA (0.41 s) among Gemini rows with 97.9%. — [Artificial Analysis](https://artificialanalysis.ai/speech-to-speech)
- Google-reported: Duplex 1 Full-Duplex-Bench v1.5 88.4% average (interruption, listener cues, background speech, side conversations); Live 1 Sierra Tau-Bench 3.0 Voice 88.0% (prev 79.2%); Gemini 2.5 native audio ComplexFuncBench Audio 71.5%; 90% instruction adherence on the updated 2.5 model. Note Google's v1.5 88.4% and AA's Duplex Full Duplex Bench 95.2% are different metrics/versions. — [Google blog](https://blog.google/innovation-and-ai/models-and-research/gemini-models/gemini-live-duplex-1/), [Google audio update](https://blog.google/products/gemini/gemini-audio-model-updates/)
- Full-Duplex-Bench metrics: takeover rate, response latency, stop latency, responding rate (RpR) for overlap scenarios; v1.5 has 498 examples. — [arXiv 2507.23159](https://arxiv.org/html/2507.23159v3) (search summary)
- Deepgram suggests logging the ratio EagerEndOfTurn->TurnResumed vs ->EndOfTurn as a tuning metric. — [Deepgram](https://developers.deepgram.com/docs/flux/voice-agent-eager-eot)
- LiveKit recommends unit tests per path and Agent Simulations incl. mid-answer interruption and the blocking path. — [LiveKit](https://docs.livekit.io/agents/logic/patterns/subagent-delegation/)
- Google reference architecture: automated simulations scoring turn-taking, action accuracy; log time-aligned multimodal content. — [Google Cloud](https://cloud.google.com/blog/topics/consulting/a-reference-architecture-for-live-multimodal-agents/)
- No VoiceBench numbers for Gemini Live found.

### Inferences
- Suggested in-house metrics (not from sources): hand-off accuracy (precision/recall on a labelled hard set), false-easy rate (hard question answered by Live; the costly error), false-hard rate (latency cost only), time to first word per route, supersede/duplicate rate on mid-pause fires, transcript-disagreement rate between Live and dedicated STT.
- Benchmark rows differ strongly by thinking level; compare the router at the exact thinking level used.

### Gaps
- Leaderboard page gave no snapshot dates; numbers may shift.
- No published false-easy / hand-off accuracy benchmark; no VoiceBench scores for Gemini Live; no Retell/Vapi router evaluations.
