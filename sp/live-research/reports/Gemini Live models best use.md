# Keep Live listening, let the pipeline answer

**Verdict:** Google's ranking and our bench agree on speed and disagree on depth. Gemini Live 1 is Google's recommended production Live model, and it scores near the top of Artificial Analysis's audio reasoning board ([AA]). On our 126-question blind bench it answers medium and hard interview questions acceptably only 36% of the time. 3.8 Live scores 32% and 4 Live 36-37%, against 82-85% for the app's Gemini text pipeline. So the external evidence does not reopen "Live as the answerer". It does change two things. First, 3.8 Live (the router) and 3.1 Flash Live (the ear) are now the previous generation and legacy, and Google points users to Live 1 ([models], [38]). Second, the newer models hold a connection for about 60 minutes ([sess], [bp]), which makes Live 1's 20-requests-a-day free limit ([rl]) less tight for interviews than we feared. The binding cost is benchmarking, not flying.

**Recommendation:**
- Keep the roles: Live is the ear and the router. The flash-lite pipeline answers, with Qwen4 as backup.
- Make the router bench (LIVE-NEXT-STEPS step 1) a **migration bench**. Run 3.8 Live as the baseline against **4 Live at MINIMAL** (Google's direct 3.8 replacement, no published daily cap) and **Live 1 at MINIMAL**.
- Bench **gemini-transcribe-live-1** offline as the replacement for the 3.1 ear before any Live 1 ear flight.
- Skip Duplex 1.

Tags: **[O]** official Google · **[3P]** third party · **[ours]** our bench (lv-1205 / lv-live1 / lv-4live) · **[NP]** not published / not found.

## Side by side: what the numbers say

| Item | 3.8 Live (router today) | 4 Live | Live 1 | 3.1 Flash Live (ear today) | Duplex 1 | Transcribe Live 1 |
|---|---|---|---|---|---|---|
| Status | GA Sep 15 2026; previous gen; page points to Live 1 [O] | Dec 2 2026; stable, no shutdown date [O] | GA Dec 16 2026; recommended production [O] | Preview Mar 26 2026; legacy [O] | v1beta Dec 16; best-effort, not for always-on [O] | dedicated live STT [O]; date [NP] |
| Context in / out tokens | 131,072 / 65,536 [O] | 131,072 / 65,536 [O] | 131,072 / 65,536 [O] | [NP] | [NP] | n/a |
| AA speech-to-speech index | 76 (ET 79) [3P]; Google: ET 82.6, #1 at launch [O] | 87 High [3P]; 83.4 per AlphaSignal [3P] | 90 High [3P]; Google: #3 [O] | 71 High / 63 Minimal [3P] | 91 Medium [3P]; Google: #1 [O] | n/a |
| Big Bench Audio % | 91.7 [3P]; ET 97.7 [O] | 97.9 High [3P] | 96.9 High [3P] | 96.6 High / 71.3 Minimal [3P] | 98.3 [3P] | n/a |
| tau-Voice 2.0 % | 30.1 (ET 68.6) [3P] | 75.0 [3P] | – [3P]; Tau-Bench 3.0 Voice 88.0 [O] | 37.7 / 26.2 [3P] | – | n/a |
| Full Duplex Bench % | 96.1 [3P] | 95.6 [3P] | 96.2 [3P] | 74.3 / 72.3 [3P] | 95.2 [3P]; v1.5 avg 88.4 [O] | n/a |
| Time to first audio | 1.18 s [3P] | 0.41 s [3P]; ">3x lower than 3.8" at MINIMAL [O] | 0.55 s High [3P]; [O] none | 2.99 s High / 0.96 s Minimal [3P] | 0.58 s [3P] | interim latency [NP] |
| **First word p50 / p90** | 529 / 1,297 ms grouped; 861-934 / 1,603-1,702 per chain [ours] | 309 / 513 ms no thinking; 424 / 25,144 MEDIUM [ours] | **310 / 524 ms** [ours] | not benched | not tested | not tested |
| **Medium+hard acceptable (n=106)** | 32% [ours] | 36%; MEDIUM 37% [ours] | 36% [ours] | not benched | – | – |
| **Easy acceptable (n=20)** | 55-70% [ours] | 60%; MEDIUM 55% [ours] | 45% (9/20) [ours] | – | – | – |
| Wrong (MH) / missing (of 126) | 4 / 5 grouped [ours] | 3 / 0; MEDIUM 32 / 2 [ours] | 1 / 0 [ours] | – | – | – |
| Connection length | ~10 min (earlier models) [O] | ~60 min, GoAway ~57 min; audio-only 15 min w/o compression [O] | as 4 Live; Live Interactions: server-side compaction [O] | [NP]; GoAway regression Aug [3P] | 60-min legs, idle end 60 s [O] | 10-min stream [O] |
| Resumption | handle valid 2 h [O] | handle valid 2 h [O] | state ≤24 h, evicted after 1 h idle, no transparent resume [O] | [NP] | none [O] | [NP] |
| Free tier | [NP] | 65,000 TPM only; RPD/concurrency not listed [O] | 5 concurrent, 5 RPM, 65k TPM, **20 RPD** (unit unstated) [O] | [NP]; forum: paid project needed [3P] | 1 concurrent, 5 RPD [O] | [NP] |
| Paid tier 1 | [NP] | 250k TPM [O] | 150 RPM, 5,000 RPD [O] | [NP] | 10 RPM, 500 RPD [O] | [NP] |
| Price | audio $0.005/min in, $0.018/min out [O] | same [O] | same; cached input −95% [O] | same [O] | $0.09/min session [O] | [NP] |
| Thinking levels | none (omit) [O] | MINIMAL default / LOW / MED / HIGH [O] | same as 4 Live [O] | minimal default .. high [O] | low / medium default / high [O] | n/a |
| Async (non-blocking) tools | sync + async + scheduling [O] | both at MINIMAL; async only above [O] | same as 4 Live [O] | **sync only** [O] | async only, keep calls short [O] | n/a |
| Mid-session update / history seeding | context update yes [O] | context update yes; history seeding yes [O] | **no history seeding**, inline base64 only [O] | [NP] | updates rejected [O] | n/a |
| Languages | 97 [O] | 70+ [O] | 70+ [O] | "multilingual" [O] | English-optimized [O] | 88 [O] |
| Streaming WER | [NP] | [NP] | [NP] | [NP] | [NP] | 2.6% (AA via Google, search summary) [3P] |

Reading notes:
- The AA rows use each model's best thinking level (High or Medium). Our runs used no thinking unless marked MEDIUM. The Live 1 thinking level is not written in our comparison file.
- Clocks differ. AA measures time to first audio, and ours measures first word from the end of the question audio. Compare speed only within one source.
- AA index values (87, 90, 91) do not match the launch figures (83.4, 82.6). The board appears to have been rescaled or re-run, and no snapshot date is shown ([AA]).
- Live 1's 88.0% and 4 Live's 75-79.6% come from different tau benchmark versions. Do not compare them.

## Where outside and inside views meet

- **Conflict: "recommended production" vs answer depth.** Google ranks Live 1 #3 overall and reports 88.0% on Tau-Bench 3.0 Voice ([gb-l1]), and AA puts it at 96.9% on Big Bench Audio at High ([AA]). Ours: 36% acceptable on medium and hard questions, and 63-67 of 106 Live answers were graded "weak" (on topic, generic). Public benchmarks measure tool completion and short-answer reasoning. None measures grounded, specific interview answers from prep notes, and no community depth comparison was found. Both views can be true. Our bench is the one that matches our task.
- **Conflict: easy answers.** Google calls Live 1 an upgrade over 4 Live ([L1]). Ours: Live 1 got 9/20 easy answers acceptable vs 14/20 for 3.8 Live. With n=20 this is a lean, not proof.
- **Agree: thinking buys reasoning and costs the conversation.** AA: 3.1 Flash Live goes from 71.3% to 96.6% on Big Bench Audio when thinking moves from Minimal to High, and from 0.96 s to 2.99 s ([AA]). Google: deeper levels reason in the background with spoken updates and allow only non-blocking tools ([think], [tools]). Ours: 4 Live MEDIUM lifted hard questions from 20% to 37% but added holding lines in 56 items, 32 wrong answers, a 25 s p90 and 6 abnormal closes. For a silent copilot, spoken filler is just noise.
- **Agree, with different sizes: 4 Live is faster than 3.8.** Google says more than 3x lower TTFA ([4L]). AA: 0.41 vs 1.18 s ([AA]). Ours: 309 vs 529 ms p50, about 1.7x.
- **Agree: early turn ends are real.** Community: 3.1 closed the turn on a 1.0 s mid-sentence pause in 24/24 trials ([gh37]), and `silenceDurationMs` above ~2000 ms appeared ignored ([gh1262]). Google recommends 500-800 ms of silence ([cap]). Ours: about 1 in 6 questions got an answer that started before the question ended (20-21 of 126 grouped). The app's turn logic already guards this. It must stay app-side, because no server VAD setting covers interviewer thinking pauses.
- **Agree: Live 1 is the most dependable session.** Ours: 0 drops, 0 missing, 1 wrong. Community: silent stalls in ~1-2% of sessions on 3.1, 3.8 and 4 Live ([f-stall], [f-4empty]). There are no Live 1 reports yet, because it is two days old.
- **Changes our worry: the 20-requests-a-day limit.** LIVE-NEXT-STEPS feared 2-3 interviews a day. Live 1 and 4 Live connections last ~60 min with compression, against ~10 min for earlier models ([sess], [bp]). If a request means a session open, one interview hour costs 1-2 requests, so 20/day covers interviews. The real squeeze is the bench: one session per chain needs far more than 20. Google does not say what counts as a request ([rl]), and a forum report shows free-tier admission failing with close 1011 well below the visible TPM ([f-quota]). Paid Tier 1 is 5,000 RPD ([rl]).
- **New risk the bench did not test: phantom speech.** 3.8 Live invented user speech from background noise in 5/5 runs at START_SENSITIVITY_HIGH (0/5 at default; 3.1 0/5; 4 Live did not reproduce). It was still open on Dec 15 ([f-phantom]). In our design a phantom turn becomes a wrong route or an answer to nothing.

## What Google and developers recommend

- **Thinking:** use MINIMAL (or omit it) on 4 Live and Live 1 for latency. Only MINIMAL allows blocking tools and response scheduling ([cap], [think]).
- **VAD:** silence 500-800 ms (server default ~800). 100-200 ms splits utterances, and 2000 ms or more adds latency. Do not set prefix padding to 0 ([cap]). Send `audioStreamEnd` on pauses so the server VAD flushes (Google staff, [f-stall]).
- **Watchdog:** about 7 s with no server content, then resume with the latest handle. That resume took under 1 s ([f-goaway]). Stale handles and 1008 after a 1011 close are reported ([f-1011]).
- **Long sessions:** turn on `contextWindowCompression` with a sliding window (audio is ~25 tokens/s). Handle GoAway `timeLeft`. Client inactivity over 120 s closes with 1008 ([sess], [bp]).
- **Transcription:** put custom vocabulary in `input_audio_transcription` (≤1,000 terms, best ≤100), not in the system instruction. Set `language_code`. A 3.1 es-MX session was transcribed as Portuguese despite it ([gh1262], [cap]).
- **Temperature:** leave the Gemini 3.x default. 3.1 at 0.0-0.1 sent 10-40 s of near-silent billed audio ([f-temp]). Google's Live docs say nothing on temperature ([NP]).
- **Tools:** put `scheduling` at the top level of FunctionResponse. Nested, it is ignored and defaults to WHEN_IDLE ([f-silent]). Single function calls work best ([bp]).
- **Delegation pattern:** the fast front model must not answer the question it hands off. Deliver the slow model's result from app code, because LiveKit's default lets the model silently skip it ([lk]). Our "route token only" router already matches this.
- **Migration:** 3.8 to 4 Live is a model-string change; omit thinking to keep behaviour ([4L]). Live 1 has breaking changes: no `history_config` or `role:"model"` seeding, and inline base64 only. To keep history seeding, stay on 4 Live ([L1]). LiveKit: on Live 1, `update_instructions()` does not change the running session ([lkg]).
- **Billing:** proactive audio is always on for 3.8, 4 Live and Live 1, so listening is billed as input audio. Every turn re-bills the whole context ([bp]). That is free on the free tier ([price]).

## Changes to our plan and settings

1. **Router bench arms:** 3.8 Live as the baseline, 4 Live MINIMAL, Live 1 MINIMAL. Drop 4 Live MEDIUM: our holding-line and wrong-answer counts disqualify it, and its async-only tools break the route call. Record the thinking level for each arm.
2. **Router bench metrics to add:**
   - **false-easy rate**: a hard question that Live answers itself. This is the costly error.
   - false-hard rate (latency cost only).
   - hand-off precision and recall.
   - route-decision time.
   - early starts, missing replies, and watchdog-detected stalls.
   - Live-vs-Deepgram transcript disagreement, logged as an uncertainty signal.
3. **Bench sets to add:**
   - grow the easy set from 20 to at least 60 items. At n=20 one sample has a standard error of about 11 points.
   - silence, noise and music clips, to count phantom turns per arm at the app's actual start sensitivity.
   - questions with 1-2 s mid-sentence pauses.
4. **Fit Live 1 into 20 RPD:** run it one session per interview set, not per chain, and log the sessions used. Add a **quota-counting probe**: one 60-min Live 1 session with compression on, forcing one GoAway reconnect. Read the AI Studio usage before and after to learn whether reconnects count.
5. **Before choosing Live 1, check the app** for history seeding, File API URIs and mid-session instruction updates (grep `history_config`, `role: 'model'`, context-update calls). If any are present, 4 Live is the lower-risk move.
6. **Move off 3.8 as the router** once step 1 shows 4 Live or Live 1 at no worse false-easy and easy-answer grades. There is no urgency: no shutdown date for 3.8 was found [NP]. The forced move would come from Google, not from quality.
7. **Ear trial: gemini-transcribe-live-1 offline first.** Replay recorded flight audio through it, 3.1 Flash Live and Deepgram. Score dropped fragments on long, pause-heavy questions, technical-term errors, and interim-to-final latency, in both VERBATIM and SMART modes ([tr]). Known limits: 10-min streams (reconnect logic), no word timestamps or diarization, quota [NP]. Fly only if it beats 3.1 on dropped fragments. A Live 1 ear trial stays parked behind this.
8. **Settings audit (cheap, no quota):**
   - check that the 3.8 start sensitivity is not HIGH.
   - check that `audioStreamEnd` is sent.
   - check that a ~7 s watchdog exists.
   - check that compression is on.
   - check that `language_code` is set.
   - check that vocabulary sits in the transcription config.
   - check what temperature reaches the Live sessions.
9. **Do not test Duplex 1.** It is English-optimized, takes no text or history, has no resumption, does not support custom VAD, costs $0.09/min, allows 5 RPD free, and Google advises against always-on use ([dup], [lkg]).
10. **Keep the reopen rule:** Live answers medium and hard questions only if a new model reaches 60% or more on this bench. Live 1 at HIGH (AA's best Gemini turn-based row) is the only untested arm worth one run, and it would carry the same async-only and spoken-update costs as 4 Live MEDIUM.

## Not shown / unverified

- **Router behaviour:** no model has been tested on hand-off decisions. Every number of ours is an answerer number.
- **Our sample sizes:**
  - Live 1 and grouped 3.8 Live have one sample each, and their 4-point gap is noise.
  - The easy results rest on 20 items.
  - Grouped sessions shift per-set scores in ways this bench cannot separate.
- **Old backup column:** the Qwen column is Qwen3.8. Qwen4 (the current backup) has not been run on this bench.
- **Quota:** what Live 1's 20 RPD counts (sessions, reconnects or turns) is not published. The ~60-minute connection is Google's figure, not measured by us. 3.8 Live and 3.1 Flash Live have no published free-tier limits.
- **Third-party figures:**
  - AlphaSignal and OrcaRouter figures (0.39 s, 83.4, and per-hour costs of $4.15 / $0.84 / $3.50) are unverified, and the costs contradict Google's per-minute prices.
  - The AA board shows no snapshot date.
  - The transcribe WER (2.6%) and the Deepgram comparison come from search summaries and a secondary table.
- **Community coverage:** there are no reports yet for Live 1, Duplex 1 or transcribe-live-1, all two days old. No interview-copilot or hybrid-router reports were found, and Reddit, HN and X were not reachable.
- **Not checked in the app:** whether it seeds history, which VAD sensitivity it sends, and which temperature reaches Live. This report did not read the app code, so items 5 and 8 are checks, not findings.
- **Not tested in any source:** accent and technical-term WER for any Live model, and how faithfully any Live model uses a long system instruction (prep notes).

## Conclusion

The external view gives no reason to reopen Live as the answerer. Every public benchmark that favours Live 1 measures something other than grounded interview depth, and our blind grades on the real task do not move across three generations. The value is in the plumbing. The newer models hold an hour-long session, run without thinking at ~0.3 s, and take tools without blocking. That makes them better routers and possibly better ears, provided the router bench adds the false-easy rate, phantom-turn clips and a quota probe. The live question is which model to migrate to: 4 Live for the least disruption, Live 1 for Google's long-term track. The router bench decides that, not the leaderboards.

[models]: https://aistudio.google.com/docs/models
[38]: https://aistudio.google.com/docs/models/gemini-3.8-live.md
[4L]: https://aistudio.google.com/docs/models/gemini-4-live.md
[L1]: https://aistudio.google.com/docs/models/gemini-live-1.md
[dup]: https://aistudio.google.com/docs/live-api/duplex.md
[cap]: https://aistudio.google.com/docs/live-api/capabilities
[sess]: https://aistudio.google.com/docs/live-api/session-management.md
[bp]: https://aistudio.google.com/docs/live-api/best-practices.md
[think]: https://aistudio.google.com/docs/live-api/thinking.md
[tools]: https://aistudio.google.com/docs/live-api/tools.md.txt
[tr]: https://aistudio.google.com/docs/live-api/live-transcribe.md.txt
[price]: https://aistudio.google.com/docs/pricing
[rl]: https://aistudio.google.com/docs/rate-limits
[gb-l1]: https://blog.google/innovation-and-ai/models-and-research/gemini-models/gemini-live-duplex-1/
[AA]: https://artificialanalysis.ai/speech-to-speech
[f-phantom]: https://discuss.ai.google.dev/t/gemini-3-8-live-hallucinates-user-speech-que-when-nobody-has-said-anything-3-1-does-not/191293
[gh37]: https://github.com/google-gemini/gemini-live-api-examples/issues/37
[gh1262]: https://github.com/google-gemini/cookbook/issues/1262
[f-stall]: https://discuss.ai.google.dev/t/live-api-session-goes-silent-mid-call-input-accepted-no-servercontent-no-goaway-or-error-gemini-3-1-flash-live/186152
[f-goaway]: https://discuss.ai.google.dev/t/regression-since-aug-4-goaway-no-longer-sent-before-live-api-connection-close-gemini-3-1-flash-live-preview-connections-now-die-silently/177402
[f-1011]: https://discuss.ai.google.dev/t/gemini-3-8-live-1011-1008-session-drops-runaway-audio-and-output-transcription-with-unspoken-text/190881
[f-temp]: https://discuss.ai.google.dev/t/gemini-3-1-flash-live-preview-stalls-at-low-temperature-0-0-0-1/174126
[f-4empty]: https://discuss.ai.google.dev/t/gemini-4-live-model-sometimes-produces-no-reply-after-a-clear-user-turn-empty-turn-or-no-generation-after-a-when-idle-tool-response/209407
[f-silent]: https://discuss.ai.google.dev/t/gemini-4-live-keeps-generating-after-silent-toolresponse-repeating-or-self-answering/208817
[f-quota]: https://discuss.ai.google.dev/t/native-audio-live-free-tier-setup-quota-rejection-below-visible-tpm-which-admission-metric-applies/186840
[lk]: https://docs.livekit.io/agents/logic/patterns/subagent-delegation/
[lkg]: https://docs.livekit.io/agents/models/realtime/plugins/gemini/
