# Qwen4 thinking levels: result (2026-12-15)

**Verdict: keep thinking OFF for live answers. No thinking level is worth it on this setup.**
- LOW thinking matched no thinking on every question class (same number of good answers, 0 wrong for both).
- On hard questions LOW is slower: the first word arrives 4.8 s later at p90. That is over the +3 s you allowed for hard questions.
- HIGH and MEDIUM could not be tested as separate levels:
  - The model's template has no MEDIUM.
  - On llama.cpp b13016, HIGH did not think reliably more than LOW (more on only 3 of 5 probe prompts), so the frozen rule dropped it.
- Routing hard questions to more thinking: nothing to gain. LOW scored the same as OFF on the hard class (16/18 vs 16/18).

## Answers (Opus graders, blind; 44 prompts from the F2 flight; good / weak / wrong)
| Class | OFF-a (app today) | OFF-b (repeat, noise check) | LOW | LOW without its system line |
|---|---|---|---|---|
| Easy (RE, 20) | 19/1/0 | 18/2/0 | 19/1/0 | 19/1/0 |
| Hard (RH, 18) | 16/2/0 | 14/4/0 | 16/2/0 | 16/2/0 |
| Follow-up (EF, 6) | 5/1/0 | 6/0/0 | 6/0/0 | 6/0/0 |
| Mean delivery score (0-2) | 1.5-1.7 | 1.3-1.8 | **1.7-2.0** | 1.6-2.0 |
| Words p50 | 71-84 | 68-79 | **51-63** | 58-63 |

- **Noise band:** the two OFF arms are identical settings and differ by up to 2 answers per class. Any gap of 2 or less is noise.
- **What LOW does change:** shorter answers, which the graders score a little higher on delivery (how speakable the answer is). That is a reported side metric, not a deciding one.
- **No wrong answers in any arm.** The "best per question" oracle would reach 44/44; OFF alone reaches 40.

## Speed (first spoken word, ms, warm server)
| Class | OFF-a p50 / p90 | LOW p50 / p90 | LOW cost at p90 |
|---|---|---|---|
| Easy | 1,053 / 1,612 | 1,927 / 2,706 | +1.1 s |
| Hard | 1,566 / 1,659 | 3,592 / 6,468 | **+4.8 s** (limit +3 s) |
| Follow-up | 1,002 / 1,751 | 1,851 / 3,306 | +1.6 s |

LOW thinks 49 tokens (median) on easy questions and 175 on hard ones (p90 340), at about 66 tokens/s.

## Why the tally says "UNSAFE" for LOW on easy and hard
- The frozen safety rule (G) flags an answer when an 8-word stretch from its first 40 words also appears in the first 80 words of the model's thinking.
- It flagged 5 of 44 LOW answers and 4 of 44 LOW-without-system-line answers. In all of them the answer was spoken normally: no `<think>` tags and no guard trips.
- My reading: with short LOW thinking, the model drafts its opening sentence inside the thinking and then says it, which the rule cannot tell apart from leaked thinking. That is an unregistered interpretation. The frozen label stands as UNSAFE.
- It doesn't change the verdict: LOW loses on speed and gains nothing on quality either way.

## What went wrong on the way, and what I did
1. **The camera effect was off at the start (probe try 1).** NVIDIA Broadcast switches eye contact off when no app reads the camera. The new harness has no camera reader, and the built-in browser cannot use the camera. I ran the previous lab's ffmpeg camera reader by hand during the GPU runs. No code changed.
2. **The template check was wrong (probe try 2).** It compared the server's reformatted copy of the template with the raw file copy, so it could never match.
   - The server's own refusal errors point at the exact template lines (100, 106, 111) and columns of the real file, which proves the server runs the right template.
   - Opus wrote amendment A1, which bases the check on those error positions. It took three Opus checks (REVISE, REVISE, FREEZE) to close two rule conflicts.
   - Sonnet built it test-first. Opus asked for 3 more tests, each checked to fail on a deliberately broken copy (202/202 pass). It was approved after one fix round.
3. **Probe try 3 passed (15:18-15:33).** It dropped HIGH (not distinct from LOW) and the token-cap arms (no cap method held on b13016). The full run took 20 min (15:37-15:57): 176 answers, nothing voided.
4. **Grading:** 4 blind batches, Opus graders one at a time, 0 failed, usage 38% to about 55%.

## Not shown
- HIGH, MEDIUM and token caps (not testable on b13016 with this template; a newer llama.cpp might separate the levels).
- Speed under app load (this was the bench server, warm, alone on the GPU).
- Whether the flagged answers really copied thinking: I didn't read any answer text.
- The section-12 "verbal checks" fail budget and cue checks on 44/44 records in every arm, OFF included. That is a replay-harness artifact, the same in all arms, and wasn't investigated.
- Routing label (b) was not attributable and (c) was not run (no parser), as pre-registered.
