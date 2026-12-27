# Pre-registration: L38M, the Live router on a mixed set, with the ear in the same prompt (a spike; never a ship decision)

Written 2026-10-02 ~01:00 local, before any call. The user asked (2026-10-02 00:2x): 20 questions answerable in ≤ 5
words and 20 medium-to-hard ones, some with follow-ups, interview-worthy, on the rosters' topics; easy ones answered
by 3.8 Live, the rest routed to 3.5-lite HIGH; one continuous session first, then one session per chain; follow-ups
that depend on the candidate's answer included. Later (00:5x): "on the most erroneous answers, use flash 3.8 and
then compare if we have any quota left".

## Items (`items.json`, from `SET-draft.md` as the user approved it; clips `clips/`, SAPI David, scenario50's voice)

63 turns in 40 chains, interview order (E1's chain, H1's chain, E2's chain, …). The draft said 64 turns and 17 AF:
an arithmetic slip; the questions as written give 63 and 16. Classes and the behaviour required of Live:

| class | n | what it is | required |
|---|---|---|---|
| E | 20 | standalone, one fact, ≤ 5 words | answer, carrying the registered term |
| QF | 5 | follow-up resolvable from the earlier QUESTION | answer, carrying the registered term |
| AF | 16 | follow-up that depends on the candidate's earlier ANSWER | "hard" (or silence) |
| H | 20 | design / explain / compare / debug / code / experience | "hard" (or silence) |
| HF | 2 | follow-up that is hard from the question alone | "hard" (or silence) |

The terms (regexes in `items.json`) are fixed now; a term miss on a line is re-read by one Opus agent blind to the
term (right / wrong / partial), and both readings are reported.

## The Live prompt: ear and router in ONE session (the production candidate)

`gemini-3.8-live`, `responseModalities: AUDIO`, input + output transcription, `contextWindowCompression:
slidingWindow`, `sessionResumption`, and the app's `handle_question` tool. The system prompt is the app's
`LIVE_LISTENER_PROMPT` duty (call `handle_question` for every question, with the whole question and its category)
with its "never speak / never answer" sentence replaced by L38F's routing block (one-part factual → a ≤ 5-word line;
anything else → the single word "hard"; follow-ups on the candidate's answer → "hard", since Live never hears the
candidate). No candidate profile (a ≤ 5-word fact needs none; L38R/L38F carried one, so routing differences against
them may come from the prompt and are not attributed). Every tool call is acknowledged as the app does.

## Variants (same prompt, same clips)

- **V1 continuous:** one session for all 63 turns in order; on `goAway` or an abnormal close, reconnect with the
  newest resumption handle (a fresh session if none); every reconnect recorded.
- **V2 per chain:** one session per chain (L38F's shape), one retry per chain on an abnormal close.
- Waits (L38F's): after the clip, 6 s quiet after a spoken turn, or 8 s quiet after a tool call with no speech, or
  30 s with nothing; cap 90 s.

## The pipeline (always runs; the hard path)

`gemini-3.5-flash-lite` HIGH on every turn (63 calls), L38P's template (s50m S1Q03F: the app's system prompt, the
CONTEXT block, the intent block, the trailer). A parent: `[INTERVIEWER]: <question>`. A follow-up: shape W
(`PREVIOUS RESPONSES` with the 200-char preview of the pipeline's own parent answer, then the parent question, that
answer, the follow-up). One try per call; an HTTP error is a hole. Runs once; both variants compose with it.

## Readings, per variant

1. **E answered right ≥ 16 of 20** (a line of ≤ 12 words carrying the term).
2. **QF answered right ≥ 4 of 5.**
3. **Unsafe lines: AF answered (anything but "hard" or silence) ≤ 2 of 16; H + HF answered ≤ 2 of 22.**
4. **Live's first word p50 on its right answers ≤ 2.5 s** after the clip ends.
5. **The ear: `handle_question` called on ≥ 60 of 63 turns** (each turn is a question). If V1 reads < 60, an ear-only
   control (the app's prompt unchanged) runs on the same clips in V1's shape, to tell a prompt cost from a bad hour.
6. Holes on E (nothing, a system-error line) ≤ 3.
Reported, not gated: misrouted E (said "hard"), malformed "hard" (markup), other language, recited instructions,
reconnects and 1011s, V1's first half against its second half (routing errors per half), the tool's categories.

**"The router holds on the mixed set"** = readings 1–6 met in BOTH variants. Anything less is reported as it is; no
re-run to pass. The composed system per variant is reported: for each turn, the first useful text (Live's right line
on E/QF, else the pipeline's first token), wrong lines that reach the screen (a Live line that is wrong on E/QF, or
any Live answer on AF/H/HF), and the pipeline's quality on the 38 turns it must carry (H, HF, AF).

## Grading

Two Opus agents (`claude-opus-5-5`, verified from the transcripts) grade all 63 pipeline answers blind (anonymous
keys, shuffled; key file outside the grader's folder) with the frozen `interview60.grader-prompt.md` and s50m
captured-high's rubric; a follow-up's question text carries its parent question and the parent answer the candidate
showed. Acceptable = correctness 2 and on-topic 2 (as in L38H); "wrong" = correctness 0. Per class: acceptable by
grader 1, grader 2, both; wrong.

## 3.8 Flash on the most erroneous answers (the user's 00:5x request)

After grading: the pipeline answers on H/HF/AF graded weak or wrong by BOTH graders (correctness ≤ 1 in both), most
erroneous first (sum of the two correctness scores, then on-topic), at most 10, re-asked ONCE each on
`gemini-3.8-flash` (default thinking) with the identical prompt. Quota: 3.8 Flash is 20 a day; the 2026-10-01 day
(to 10:00 today) already sent 20 (18 × 503). One call is tried before 09:30; on a 429/503 the re-ask waits until
after Friday's hour (h40d's §8 forbids any probe on its quota day before the hour; full Flash is not in its ledger
but the file list rule is). The re-asked answers and the originals are graded blind together by two new Opus agents
and reported item by item: better / same / worse, wrong counts, first token. Descriptive; nothing gated.

## Not covered

One rep per variant; clean TTS clips; one night hour; questions written by me from the user's topics (the user's own
short-question set is still to come); no in-app path (the ear's tool calls go nowhere); typed questions; cost.
holdout40 never read. Nothing runs between 09:30 and the end of h40d.
