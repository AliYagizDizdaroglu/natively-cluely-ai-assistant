# Deepgram backup: design (26 Dec 2026, code read at bc9b0dfa). Nothing built; waits for the user's yes.

**Verdict.** Two steps. (1) Repair Deepgram's own reconnect: it has four holes, one of which leaves the app deaf for the rest of the call. (2) When Deepgram misses an utterance, use the words **4 Live already heard**. The app asks Google for that text today and never reads it. No new connection, no new quota, no new provider.

## What happens today
Short names: DG = `electron/audio/DeepgramStreamingSTT.ts`, main = `electron/main.ts`.
"Tested" = the app's compiled class and the real Deepgram library against a local fake server, no key (`cls.cjs`, `refuse.cjs` here).

| Failure | Today | Basis |
|---|---|---|
| Socket drops (1011, 1006) | Retries after 1, 2, 4 ... 30 s (DG:365-390). Audio held so far is thrown away on purpose (DG:368-370); words since the last final are lost. A close sends no status (DG:335-356), so a clean drop leaves the screen on "connected". | read |
| Refused: bad key (401), no credit (402) | The library's message says "Unexpected server response: 401", but DG:332 turns it into `[object Object]`. main:1642 therefore never sees "auth"; the user gets a vague error after 5 tries. After 10 tries it says "giving up", but the next audio chunk reconnects at once (DG:161), with **no pause between tries**: 96 false "giving up" lines in 5 s. | tested, backoff sped up 100x |
| Handshake never answered | `isConnecting` stays true, with no timeout (DG:181). **One attempt, then deaf for the rest of the call, no error.** | tested |
| Open but silent | Nothing notices. Status stays "connected", audio keeps being sent. | tested |
| Network drop without a close | Same as silent until Windows gives up on the connection. How long that takes is not measured. | read |
| Server closes with 1000 | Reconnects on the next chunk. Fine. | tested |
| Credit runs out mid-call | Unknown whether the socket is cut or only the next connection is refused with 402. | not known |

**Answers meanwhile (read, not run).** 3.1 Live still reports questions in its own words. With no transcript, the turn waits about 3.7 s after the voice stops, at worst 8 s (`interviewerTurn.ts:793-797`), instead of about 1.2 s. 3.1 is also poor in noise (33% word errors).

## What else could supply words
- **4 Live** (runs in both versions): one whole text per utterance, requested (`LiveRouterSession.ts:353`), **never read** (:406).
- **3.1 Live:** fragments, kept only as a log line and a "still alive" signal (main:2747-2750).
- **gemini-transcribe-live-1:** streams, interims and finals; lab only.
- **Other providers in the app:** Soniox, ElevenLabs, OpenAI, Google and Natively stream; Groq, Azure and IBM upload in pieces. Each needs its own key or account (not checked). None takes over mid-call: main:1439 picks one at the start.

## Options
| | A. Repair Deepgram only | **B. A + 4 Live's raw words** | C. A + transcribe-live-1 on standby |
|---|---|---|---|
| Covers | Drops, silence, hung handshake | Also refusals, no credit, and the gap while reconnecting | Same as B, plus 4 Live down |
| Word errors (12-24 lab, 93 lines) | Deepgram 2.0% | 7.4% overall, 1-2% outside two forced cuts and one spoken episode | 2.4% |
| Words arrive after the voice stops | about 0.7 s | 1.1 s typical, 1.2 s slow end. In the same message as its tool call, 111 of 112 | about 1.0 s |
| New parts | None | One small module | New client, 10-minute session changes, audio replay |
| Quota | None | None | One more Live session. Version 1 already runs two; two caused no closes, five caused 13. Three is untested |
| Main risk | Useless when refused | Leans on 4 Live, which also spots questions and gives easy answers | Third session may upset the two we need |

**Recommendation: B.** C only if the drill shows B is not enough. Use the **raw** transcript, never 4 Live's tidied `question` field (17 of 34 good answers against 22-23).

## Step 1: repairs in DG
1. Pass the real error message on. 401, 402 and 403 = "refused": show it at once, retry every 60 s.
2. A handshake with no answer after 10 s counts as failed (slowest healthy one seen: 8.5 s).
3. "Giving up" becomes a retry every 30 s. The next chunk never reconnects on its own while a retry is planned.
4. A close reports "reconnecting".
5. Silence watch, below.

## Detecting silence without false alarms
Ordinary silence never counts, because **only speech starts the clock**. When our own detector hears the voice stop, the app already sends Deepgram a Finalize (DG:149). That works as a heartbeat:
- 14 flights, **1,894 voice stops: Deepgram answered every one**. Typical 0.2-0.3 s, slowest 1.84 s.
- During speech, the longest wait for its next message was 1.95 s (3,776 gaps).
- Check of the check: with Deepgram's lines removed after minute 20, every later stop was flagged (127 to 151 per run).

**Rule:** no message *of any kind* (empty ones count as alive) within 3 s of a voice stop, or for 4 s while the voice is on. Then restart the socket, at most once per 30 s. A false alarm costs one reconnect, about 1 s, with 4 Live covering the gap.
**Limit:** all 14 flights use a synthetic voice. Clicks and coughs may get no reply. The detector runs only in Auto mode (main:1239), so other modes get no silence watch.

## Handover: decide per utterance, not by switching modes
4 Live's text is held for each utterance, then:
- **Deepgram's socket stayed open and it replied:** drop 4 Live's text. This is every normal utterance, so a healthy call behaves as today.
- **Socket not open for the whole utterance:** send 4 Live's text at once.
- **Socket open, no reply:** send it when the 3 s rule fires.
- **Socket broke mid-utterance:** the utterance becomes 4 Live's.
  - No doubles: find Deepgram's last three or more words in 4 Live's text and add only what follows. No match: add all of it; a repeat harms less than a lost half.
  - Deepgram's later finals for that utterance are held, and used only if 4 Live delivers nothing within 3 s of the voice stop.

The text goes in as an ordinary final through the same handler (main:1539), so transcript, turn machine, spotter, question check and recording all get it. `turn.final(text, at)` already accepts finals without Deepgram's timing data (`interviewerTurn.ts:525`). In Version 2 the words must be sent **before** the spot event of the same message.

**Handing back needs no step:** the first utterance Deepgram hears whole is Deepgram's again.

**If 4 Live is down too:** today's 3.1 path stays as it is. If the network is down, nothing here helps.

**Lost in backup mode:** live interim words, Deepgram's keyterm help, and words 4 Live misses when it speaks aloud or is cut.

## What the user sees
The existing System Audio card, plus one small line that needs no click:
- Amber: "Deepgram reconnecting, 4 Live is supplying the words"
- Red: "Deepgram refused: check key or credit. 4 Live is supplying the words"
- Red, both down: "No transcript"

It clears at Deepgram's first words. Each takeover writes one log line with the reason and word counts, no text.

## Cheap lab probe first (no sound, no app window)
Feed about 10 minutes of `stress60.wav` in real time into the app's own Deepgram and 4 Live classes, with a small local relay in front of Deepgram that can cut, mute, hang or refuse. Two cuts mid-question, two mutes, one hang, one refusal, plus two minutes of clicks and quiet. Cost: one 4 Live connection plus its usual refreshes, and about 10 minutes of Deepgram.

It settles the biggest unknown: **do the merged words come out whole, once, and in time?**
- Go: at least 95% of the longer words kept in the broken utterances, no sentence doubled, words within 1.5 s of the voice stop (3.5 s for the first silent one), 0 false alarms.
- No-go: test C the same way, with 3.1 and 4 Live running beside it.

## The drill that proves it (real app)
Add `stt-drop`, `stt-mute`, `stt-hang` and `stt-refuse` to `NATIVELY_FAULT_DRILL` (`faultDrill.ts`, harness only). Same audio, same times, each fault mid-question, five questions after each, run **before** and **after**, in Version 1 and Version 2.

Report side by side: questions answered, words lost and doubled, first word time, time until noticed, time until Deepgram is back, what the screen said. Then one ordinary flight: 0 takeovers expected, answers level with the last one.

## Not proven
- Real Deepgram failures. Real drops are rare in the logs: none in the 14 recent flights.
- What Deepgram does when credit ends mid-call. Its [error page](https://developers.deepgram.com/docs/errors) lists 402 for no credit, nothing about open calls.
- 4 Live's transcript with **Version 1's** instruction over an hour: the lab has 33 calls of it, against 112 with a Version 2 style instruction.
- 4 Live's transcript through the app's thinned audio, with human accents, and its unpublished daily limit.
- The retry times and the three-word match are first guesses; the 3 s and 4 s limits rest on the measurements above.

Scripts in this folder: `cls.cjs`, `refuse.cjs` (failures), `cal.mjs`, `mid.mjs` (heartbeat), `f4.mjs` (4 Live timing).
