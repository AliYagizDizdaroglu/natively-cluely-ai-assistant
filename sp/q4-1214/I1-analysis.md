# I1 analysis: why llama legs still re-read the prompt (F5b, branch feat/local-llama-answer-guard @ dd299084)

Read-only. Nothing run, nothing edited in the repo. No prompt or answer text is quoted; only lengths, counts, offsets.

## Verdict

- CONFIRMED: every full re-read follows a request whose system message differed, or is itself a request on the other system. 23 of 23 completed legs
  are explained by "hit iff the previous llama request had the same system message"; 0 unexplained. The split is clean: hits 988-2,141 promptTok,
  misses 4,227-5,582, nothing in between.
- The route difference is ONE ~110-character line: the identity header. Technical route (T) = typed prompt [+ cue rule] + "\n\n" + header + notes block;
  redirect round and behavioral route (S) = the same minus the header. The header sits BEFORE the ~2,880-character notes block, so the bytes diverge
  mid-system and the end-of-system checkpoint cannot match.
- Smallest fix: extend the llama-leg transform to move the header out of the system message too, to the head of the user message, by exact match of a
  known constant (refuse to guess). It changes only the technical route's llama request; S requests are byte-identical to today.
- Estimate (not measured): misses 8 -> 1 of 23 (the first leg after the warm-up stays a full read), summed promptTok 64,424 -> ~39,000, first-round
  p50 unchanged, redirect legs ~4,400 -> ~600-740 tokens. Needs a live drill to confirm.

## 1. Every Qwen leg of F5b, in order

Source: natively_debug.log `qwen leg:` lines (24 starts, 23 with a `done` line, 1 aborted before any), route and cue flag from verbal-diag.log,
captured system/user lengths from verbal-prompts.log (44 entries in the flight window; technical route only). System class: T = with header,
S = without. W = the warm-up request (llamaServer.ts:443-447, raw prompt, no language header, no notes, never matches).

| # | Time (UTC) | Reason | Round | Route of the turn | Cue | System | Previous llama request (system / round) | promptTok | promptMs | Hit? | Hypothesis predicts |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | 09:21:09 | both-failed | redirect | technical | yes | S | W warm-up | 4,227 | 3,624 | miss | miss (OK) |
| 2 | 09:21:37 | stall | first | technical | no | T | S / redirect | 5,088 | 4,415 | miss | miss (OK) |
| 3 | 09:22:22 | stall | first | technical | yes | T | T / first | 1,805 | 1,462 | hit | hit (OK) |
| 4 | 09:23:12 | stall | first | technical | yes | T | T / first | 1,856 | 1,381 | hit | hit (OK) |
| 5 | 09:23:34 | stall | first | BEHAVIORAL | no | S | T / first | aborted ("lost", no done line) | - | n/a | n/a |
| 6 | 09:23:58 | stall | first | technical | yes | T | S / first (the aborted behavioral leg) | 5,494 | 2,658 | miss | miss (OK) |
| 7 | 09:24:43 | stall | first | technical | no | T | T / first | 1,503 | 1,199 | hit | hit (OK) |
| 8 | 09:25:29 | stall | first | technical | yes | T | T / first | 1,763 | 1,309 | hit | hit (OK) |
| 9 | 09:26:24 | stall | first | technical | yes | T | T / first | 1,701 | 1,276 | hit | hit (OK) |
| 10 | 09:27:14 | stall | first | technical | no | T | T / first | 1,327 | 1,176 | hit | hit (OK) |
| 11 | 09:28:06 | stall | first | technical | yes | T | T / first | 1,744 | 1,388 | hit | hit (OK) |
| 12 | 09:28:27 | both-failed | redirect | technical | yes | S | T / first | 4,483 | 2,347 | miss | miss (OK) |
| 13 | 09:29:18 | stall | first | technical | yes | T | S / redirect | 5,582 | 2,710 | miss | miss (OK) |
| 14 | 09:30:08 | stall | first | technical | yes | T | T / first | 1,216 | 1,517 | hit | hit (OK) |
| 15 | 09:31:02 | stall | first | technical | yes | T | T / first | 2,141 | 1,627 | hit | hit (OK) |
| 16 | 09:31:47 | stall | first | technical | no | T | T / first | 1,566 | 1,274 | hit | hit (OK) |
| 17 | 09:32:35 | stall | first | technical | yes | T | T / first | 1,834 | 1,263 | hit | hit (OK) |
| 18 | 09:33:21 | stall | first | technical | yes | T | T / first | 1,902 | 1,368 | hit | hit (OK) |
| 19 | 09:34:08 | stall | first | technical | yes | T | T / first | 1,988 | 1,283 | hit | hit (OK) |
| 20 | 09:34:36 | stall | first | technical | yes | T | T / first | 988 | 991 | hit | hit (OK) |
| 21 | 09:35:01 | stall | first | technical | no | T | T / first | 1,657 | 1,035 | hit | hit (OK) |
| 22 | 09:35:19 | both-failed | redirect | technical | no | S | T / first | 4,365 | 2,223 | miss | miss (OK) |
| 23 | 09:35:46 | stall | first | technical | yes | T | S / redirect | 5,551 | 2,550 | miss | miss (OK) |
| 24 | 09:36:35 | stall | first | BEHAVIORAL | yes | S | T / first | 4,643 | 2,542 | miss | miss (OK) |

(The behavioral turns' `cue` and capture columns were read from diag; no capture exists for S requests, see "not shown".)

### Counts

| | Legs | Explained | Unexplained |
|---|---|---|---|
| Completed legs | 23 | 23 | 0 |
| Misses (promptTok >= 4,227) | 8 | 8 | 0 |
| - own system is S (redirect x3, behavioral x1) | 4 | 4 | 0 |
| - T leg right after an S request (after redirect x3, after the aborted behavioral leg x1) | 4 | 4 | 0 |
| Hits (promptTok <= 2,141), all T after T | 15 | 15 | 0 |
| T leg after T that missed | 0 | - | - |
| T leg after S that hit | 0 | - | - |

- The user's "3 both-failed + 5 first-round full re-reads" = rows 1/12/22 plus rows 2, 6, 13, 23, 24. Of the five first-round misses, four are T legs that
  followed an S request (rows 2, 13, 23 right after a redirect leg; row 6 right after the aborted behavioral leg) and one (row 24) is a behavioral S leg
  itself.
- Row 6 shows an ABORTED S leg (about 0.8 s in, before its prompt finished) still evicting the T prefix. Consistent with one slot and a rewritten cache; the
  llama-server log was not read, so "evicted" is inferred from the next leg's promptTok.
- Calibration of the token estimate: the four T misses give 4.29-4.32 characters per token (system+user chars / promptTok), stable to 1%.
- Row 1 (miss after W) is a miss for a second reason: the warm-up system can never equal the answer system (review finding m1). 1 of the 8 misses.

## 2. How the system message differs, in code

A single question-dependent piece exists; everything else is per-profile or per-setting, constant across a sitting.

| Part | Technical route (T) | Redirect round (S) | Behavioral route (S) | Per question? |
|---|---|---|---|---|
| Language header (auto mode) | LLMHelper.ts:2556 -> injectLanguageInstruction 1108-1120 | :3475 same function | :3475 | no (a setting) |
| Typed verbal prompt | WhatToAnswerLLM.ts:383 verbalPromptFor -> :399-408 streamChat as the caller override | :545-552 same `verbalPrompt` string | :413-420 | no |
| CUE_RULE (972 chars) | inside verbalPromptFor (prompts.ts:2444, 2463, `cueRuleApplies` 2451-2457) | same string | same string | YES (the only one); already moved to the user message by cueRuleToUser (llamaLocal.ts:14-18) |
| Identity header (110 chars, one line) | appended by keepVerbalPrompt (knowledgePromptBudget.ts:33-36) at LLMHelper.ts:2489; text from buildIdentityHeader (ContextAssembler.ts:75-106), from the resume + JD | NOT present (:3473-3475 builds `systemPrompt + notesBlock` only) | NOT present | no (per profile); absent also when knowledge mode is off or no resume (returns '') |
| Notes block `<user_context>` (about 2,877 chars in this run) | LLMHelper.ts:2547-2550, after the header | :3473-3475, same source (`this.customNotes`) | same | no (a setting) |
| Style suffix | '' for the verbal prompt (prompts.ts:384-388) | none | none | no |
| Knowledge context block (resume nodes) | goes to the USER message (:2492-2496) | not sent | not sent | per question (user side only) |

Order, so the divergence point is clear: T = lang + typed + [cue] + "\n\n" + header + notes. S = lang + typed + [cue] + notes.
Divergence is at character offset 13,234 (header start) of a 16,223-character T system, i.e. about 3,070 tokens in, before the 2,880-character notes block.
Notes are in BOTH forms; the block after the header is identical, but the checkpoint at the end of the system message can only be used on an exact match.

Routes that reach the llama leg (all via startQwen, LLMHelper.ts:3718-3737): technical first round (stall), technical redirect, behavioral first round,
behavioral redirect, breaker-back (:3809). Requests per answer: at most one (`qwenTried`).

## 3. Smallest llama-leg-only transform

Change: generalise `cueRuleToUser(system, user)` (llamaLocal.ts:14-18; the only call site is LLMHelper.ts:3726, llama branch only) to also move the
identity header. Gemini and Ollama calls keep `systemInstruction` and `userMessage` untouched (same as today: the pair is computed only when `llamaCfg`).

Rules (exact match of known constants, refuse to guess):
1. Cue rule: unchanged (exactly one occurrence of CUE_RULE, else both strings as given).
2. Identity header: let `P = "\n\nYou generate interview-ready speech for "` (export the prefix as a constant from the module that builds the header, so the
   builder and the matcher cannot drift; ContextAssembler.ts:106 would read it). Require exactly ONE occurrence of P in the system. The header runs from
   P+2 to the first `"\n\n<user_context>\n"` after it, else to the end; require no "\n" inside it. Cut it out together with its leading "\n\n". Zero or
   several occurrences, or a newline inside: leave the system as given (the S forms land here on purpose; they already have no header).
3. User message: `header + "\n\n" + CUE_RULE.trim() + "\n\n" + user` (header first, then the rule, then the question), identical in all rounds that have a header.

Result: the llama system is `lang + typed + notes` in every round and route (T and S converge, the cue rule is out of both).

### Simulation on what exists

Run with a throwaway script on the 44 captured technical prompts (verbal-prompts.log, flight window) and the notes/lang found in them; T bytes are real, S is
reconstructed by deleting the header line from T (see "not shown").

| Distinct llama system messages | Before c3da9218 | After c3da9218 (today) | After this transform |
|---|---|---|---|
| Captured technical prompts (44) | 2 (cue / no cue) | 1 | 1 |
| Across routes (technical + redirect + behavioral) | 4 (2 x T/S) | 2 (T, S) | 1 |

(The captured set only contains T, so "across routes" is built from the code in section 2.)

Estimated promptTok per leg after the transform (chars / 4.3, anchored on the four T misses; processed tokens = user + cue rule + header; cached
system estimated at 3,747 tokens = 16,111 characters without cue and header):

| Group | Legs | Before (promptTok) | After (estimate) | Note |
|---|---|---|---|---|
| T hits | 15 | 988-2,141, p50 1,744 | +27 each (header moved to the user side, about 110 chars) | +20-30 ms per leg |
| T after S (rows 2, 6, 13, 23) | 4 | 5,088 / 5,494 / 5,582 / 5,551 | ~1,420 / ~1,860 / ~1,920 / ~1,930 | no longer evicted |
| Redirect S (rows 12, 22) | 2 | 4,483 / 4,365 | ~740 / ~620 | needs the previous leg to be on the same system |
| Behavioral S (row 24) | 1 | 4,643 | ~900 | same |
| Redirect after the warm-up (row 1) | 1 | 4,227 | 4,227 | unchanged unless the warm-up system is made the same |
| Whole flight (23 legs) | 23 | misses 8, sum 64,424, p50 1,856 | misses 1, sum ~39,000, p50 ~1,770 | estimate; promptMs of the 7 converted misses summed 19,445 ms, expected to fall to ~1,000-1,500 ms each |

Real evidence anchors the "after" for T-after-T (rows 3-4, 7-11, 14-21: hits 988-2,141); the S and T-after-S numbers are extrapolations from lengths.

## 4. Behaviour risk and the check that bounds it

Risk. Only the technical route's llama request changes: the identity line (name, role, target job) moves from the system message into the head of the user
message, just before the cue rule that already lives there. The model may weight it less, echo it, or let it blur into the question (for example answering
"as <role>" less often, or reading the line as part of what the interviewer said). Redirect and behavioral requests are unchanged from today. A second,
smaller risk: for requests where no header exists nothing moves, so there is no attribute drift there; but if a later change makes the S forms start
carrying the header, they would again diverge (guard: a unit test that asserts one system string for T and S).

Lab check (A7-style, offline, llama-server on the lab port, same 44 captured T prompts + the 3 redirect and 5 behavioral turns rebuilt from code):
- Arms: current (cue rule only moved) vs transformed (header also moved), same sampling, same order; n = 44+8, repeated twice for a noise band.
- Counts, bounded by the A7 noise: cue-block present and well-formed rate; leaked second `__CUES__` count; answer word count p50/p90; stripped-sentinel
  rate; empty-answer count.
- Identity-specific counts: answers that name the candidate or role, first-person rate, any reference to the interviewing-for line. Pass = no difference
  beyond the repeat-to-repeat spread.
- A blind Opus pair grade on the 20 questions where the header matters most (resume-specific questions), per the grading rules. Pass = not worse than the
  noise band.
- Cache check on the same run: alternate T / redirect / behavioral requests and read promptTok per leg from llama-server; expect only the first request
  after a restart to be a full read.

## Not shown

- The S system bytes were never captured: capturePrompt is only on the streamChat path (LLMHelper.ts:2763); redirect and behavioral requests are not in
  prompts.json or verbal-prompts.log. S = T minus the header is read from the code (:3473-3475 versus :2489), consistent with promptTok but not byte-proven.
  The token estimates for the S and T-after-S legs rest on that and on 4.3 chars/token (about +-3%).
- Whether notes and language are identical in S and T is read from code (same `customNotes` source and same language function); a mid-meeting settings change
  would change both and cause one legitimate miss.
- llama-server's own log and slot state were not read; "evicted by an aborted leg" (row 6) is inferred from the following promptTok.
- The 44 captures include turns whose Qwen leg never started; legs were matched to captures by time, so capture lengths for S legs are of the previous T
  turn and were not used in the table above.
- The first leg after a server load stays a full read even with this fix (W differs, review m1); making the warm-up use the canonical system is a separate
  change and not estimated here.
- No live exercise of the transform: unit behaviour (exact-match, zero/several occurrences, a newline in the header, header with and without notes) must
  come with tests that fail on the current code, plus one live drill leg sequence T, S, T on the real llama-server before anything depends on it.
- Gemini/Ollama paths are unchanged by construction (the pair is built only when `llamaCfg` is set); not re-run.
