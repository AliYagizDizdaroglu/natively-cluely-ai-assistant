# REVIEW of qt-thinking PREREG rev0 (fresh Opus reviewer, no dialogue, 2026-12-15)
Read: PLAN.md, PREREG.md, PREREG-notes.md; q4-1209 REVIEW-prereg.md (house shape); q4-1210/night run-graders.mjs, lib/app-chain.mjs,
config.mjs; q4-1212 REPORT-night2.md + LEDGER.md (F2 provenance); wt-integrate f601fa29 llamaLocal.ts, llamaServer.ts, qwenFallback.ts;
`git diff 197ce0d2 f601fa29` (F2's commit -> integrate). Nothing run except read-only scans: the GGUF template was extracted from the
part-1 header (counts, hash and the effort lines only), F2's prompts file hashed and its ids counted. No model, server, GPU or API call.

## Verdict: FREEZE AFTER FIXES
The design answers PLAN Q1-Q6 and Q8, the MED drop is correct, the prompt source is clean, and the gates are the house gates. But three
decision rules can produce a label the data do not support: a cap check a non-binding cap passes (1), a "NO GAIN" the test cannot
avoid at the RH ceiling (2), and a zero-new-wrong rule never run against its own null (3). All fixes are text plus small harness
checks; none needs a new run before Phase 0.

## Claims verified (no finding)
- **D1 (no MED):** true. Template extracted from the GGUF: 11,670 chars, sha256 prefix FA5C7FB06AB489F8 (= PREREG line 55). The
  allowed set is exactly `xhigh, high, low, off`; anything else raises "Unexpected reasoning effort". `enable_thinking` absent ->
  effort defaults to `high`; true + off and false + non-off both raise. The effort turn `<|im_start|>system\nReasoning effort is set to
  <effort>.<|im_end|>` comes first; the generation prompt ends `<think>` (+ `</think>` when off). So V-a/V-b/V-c (line 112) are valid
  known-refusal cases, F-d = HIGH, and the D4 cache argument holds (two efforts share only the effort line's prefix).
- **F2 source:** sha256 prefix AE5C8F6EE3D870A2 matches; 44 ids = RH 18, RE 20, EF 6. F2 ran on wt-guard 197ce0d2; between it and
  f601fa29 `prompts.ts` is unchanged, and the only llama-leg change is cueRuleToUser, which the PREREG applies. The prompts are the
  app's current prompts. The missing ids are restated, not imputed.
- **App deadline:** QWEN_FIRST_TOKEN_MS 8,333, QWEN_START_MS 6,000, QWEN_TOTAL_MS 60,000 (qwenFallback.ts:21-29). LLAMA_SAMPLING and
  llamaArgs match PREREG lines 53 and 70/77 (llamaServer.ts:27-30, :89).
- **Commit arithmetic:** (42,354 + 18,400) / 60,117 = 101.1%; (32,295 + 18,400) / 60,117 = 84.3%. **Time arithmetic:** 75 s x 44 =
  55 min, cooling 0.5 x 3,300 + 3 x 352 = 45 min.
- **Blind grading:** the q4-1210 launcher restricts Read to the grader prompt and the one pairs file (run-graders.mjs:39-40), so KEY in
  `blind/` cannot be read.

## Findings

### 1. BLOCKING: P4 passes a cap that never binds (PREREG:115, :87-95)
P4 checks "thinking tokens <= N + T_msg + 4" on every prompt. If LOW's natural thinking on a prompt is below N, the cap holds with no
cap at all. For CAP-512 (and for CAP-192 if LOW is short), a server that ignores `reasoning_budget_tokens` passes P4. Method S is
then frozen and the full run's "cap" arms are just LOW with another `max_tokens`.
**Fix:** add to P4, per method and per N:
- (a) **Binding proof:** on >= 2 of the 5 prompts the uncapped reference at the same effort (LOW, or HIGH when E_cap = high) had
  thinking tokens > N + T_msg + 4. Where that fails for an N, run the same N against HIGH on the same prompts (a cap is a cap at any
  effort). Still no prompt where it would bind = "cap unproven at N", and that CAP arm is dropped (not frozen).
- (b) **Mechanism proof** on every bound record: method S's reasoning_content ends with QCLOSE (string compare, count only); method C's
  control POST returned success true before the end of thinking; method A's phase-2 `cache_n` >= phase-1 prompt tokens + N - 4 (the
  prefix was reused, so the renderer and the thought re-tokenized as sent).
- Calibration: a mutant body with the cap fields removed must FAIL (a) + (b) on the same probe records.

### 2. BLOCKING: the RH gain rule has a ceiling the calibration ignores (PREREG:140-143, :175-183)
- Line 179: "A true +4 of 18 passes g1 with P 0.74" at p 0.8 is impossible: OFF-a's expected RH acceptable is 14.4 of 18, so the
  largest possible gain is 3.6. At p 0.83 (line 176) it is 3.1. A floor of 3 then needs X at 18/18, or 17/18 with OFF-a at 14.
- So "NO GAIN" on RH is near-certain whatever thinking does, unless OFF-a happens to draw low. And a low OFF-a draw passes the rule by
  noise (the "beats OFF-b by 1" clause partly guards that). The user's question, "how much does quality differ", cannot be answered
  by acceptable counts alone at this ceiling.
**Fix:**
- Compute the power at the measured baseline: use the RH acceptable rate of Qwen4 OFF from the most recent graded Qwen4 records (the
  q4-1209 night or the F3 drill), not 0.8. State the largest gain the rule can detect.
- Add a pre-registered ceiling label: if A_OFFa,RH + B_RH > 18 (and the same for RE/EF), class c is **CEILING** (not NO GAIN), and the
  report reads the weak and wrong counts (K+W) for that class instead, with the same band rule on K+W reversed ("weak+wrong fell by
  >= B_c").
- Fix line 179 to a gain that fits the baseline (for example +3 at p 0.75), and recompute its pass probability.

### 3. BLOCKING: the zero-new-wrong rule Z is never calibrated against its null (PREREG:146-147, :164)
- Z fails on any id that any grader marks wrong under X and that is not wrong in OFF-a (or, g1 only, OFF-b). Wrongs are partly
  id-specific noise: Qwen3.8 off vs off differed by 3 wrong of 43 (line 181). One noise wrong labels an arm UNSAFE, and UNSAFE
  overrides everything (line 164).
- The rule is also tilted. A twice-graded arm (LOW, the best cap) gets two chances to fail it; a once-graded arm gets one.
**Fix:**
- Calibrate: apply Z to OFF-b as X, with OFF-a as the only reference, under g1 and (for the per-id clause) under any grader OFF-b
  has. Report it in the tally. If the null fails Z, Z cannot separate signal from noise at this n. Then the pre-registered fallback is
  a count rule: W_X,c <= max(W_OFFa,c, W_OFFb,c) under each grader, plus the per-id list reported, not decided on.
- Make the per-id clause grader-symmetric: compare g2 wrongs only against g2 OFF-a, and require it only for arms both graders graded.
- Add to C11 (line 314) a synthetic null with one random wrong moved to a new id. Its expected label must be the one the calibrated
  rule gives, written down before the run.

### 4. SHOULD-FIX: the cue grading files break the one-copy-per-file rule (PREREG:274, :262-264)
184 cue blocks are 8 copies of each of 23 ids. Five files means a grader sees two or more arms' blocks for the same id side by side.
That is the cross-arm comparison the answer batch is built to prevent. **Fix:** cue g1 = 8 files of 23 (one copy per id per file,
the same S4 dealing, its own seed), cue g2 = 3 files. Update the launch count (line 290): 13 answer + 11 cue = 24 launches, and the
cue time estimate (line 288).

### 5. SHOULD-FIX: G2 undercounts if our own server grows past 18,400 MB (PREREG:206, :122)
The per-block rule subtracts our server's current private MB and adds back a fixed 18,400. The 18,400 is the OFF-only measurement
(llamaServer.ts:46: 16,377 MB). `--cache-ram 24576` lets the host prompt cache grow up to 24 GB. Thinking arms, effort switches and
HIGH's long states are exactly what fills it. Once the server is above 18,400 MB, the formula reports less commit than is held. Only
G3's 95% stop is left, and a second stop ends the night.
**Fix:**
- Per block: committed - private_ours + max(private_ours + 1,024, 18,400).
- P11: record our server's private MB after each Phase-0 block, and after the switch test. Growth > 2,048 MB over Phase 0 = amend the
  18,400 before the full run.
- Report the per-arm growth (PLAN Q5, "the per-prompt cost in RAM").

### 6. SHOULD-FIX: OFF-b is not proven to be an independent draw (PREREG:78)
The whole band rests on OFF-a and OFF-b differing by sampling. Neither body sets `seed`. If the server's default seed were fixed, or
the cache path reused output, OFF-b would copy OFF-a. Then the band collapses to the floor and "beats OFF-b by 1" becomes "beats OFF-a
by 1". **Fix:** add a Phase-0 check (P3 already runs OFF-a; add OFF-b on the 5 prompts). The spoken texts must differ (byte compare,
count only) on >= 4 of 5. If they do not: send an explicit random `seed` per request in every arm (amend first). The full run reports
the number of ids with OFF-a = OFF-b text.

### 7. SHOULD-FIX: the 8,333 ms deadline is measured on the wrong event (PREREG:63-65, :150)
llamaLocal.ts clears the deadline at the first non-empty `delta.content` (llamaLocal.ts:92, :96). For the 23 cue items that piece is
the `__CUES__` block, not spoken text. So fw (the first spoken character after the chain) is later than what the app's deadline
sees. The sentence at line 63-64 is therefore wrong, and S-H2 can fail an arm the app would keep.
**Fix:**
- Record `t_content` (first non-empty content delta) beside fw.
- S-H2 uses t_content > 8,333 ms (what the app enforces). S-H1 and S-E1/E2 keep fw (what the user hears).
- Correct the text at line 63-65.

### 8. SHOULD-FIX: the app's 60 s total cap is not applied (PREREG:79-84, :100)
QWEN_TOTAL_MS starts at the request (llamaLocal.ts:50) and aborts at 60,000 ms. Thinking arms run to 90 s. A record that finishes
between 60 and 90 s is graded whole, but the app would have cut it. **Fix:** for any record with total > 60,000 ms, grade the spoken
text released by 60,000 ms, using the chunk times C2 already records, and count it as `cut60` in section 12. Or count it as a hole.
Pick one before the run.

### 9. SHOULD-FIX: speed is judged only in the cooled best case, and heat hits thinking hardest (PREREG:196, :350-351)
Cooling to 75 C before every request is right for a fair comparison. But thinking time scales with decode speed, while OFF's fw is
mostly the prompt read. The 11-11 probe saw decode fall to about half at 88 C. A CAP-192 that passes +3 s cooled, at ~2.7 s of
thinking, needs ~5.5 s hot. That breaks the user's 3 s on an interview hour.
**Fix:** add a pre-registered hot projection:
- fw_hot = fw - t_think + thinking_tokens / (0.5 x the measured cool thinking tok/s).
- Apply S-H1 to it as a second reading. A level that passes cooled but fails hot is labelled CANDIDATE-COOL-ONLY, and the
  recommendation says so.
- Measuring it hot is a later flight. The 0.5 factor and its source (11-11) go in the text.

### 10. SHOULD-FIX: the refusal check reads only the HTTP status (PREREG:112, :125)
- "Returns an HTTP error" can be met by something other than the template. For example, the server rejects the body for another
  reason, and then a valid body (F-a) would also fail.
- A template raise inside an SSE stream may also arrive as a 200 with an error line.
**Fix:** V-a/V-b/V-c pass only when the error text names the template's exception ("Conflicting thinking settings" for V-a and V-c,
"Unexpected reasoning effort" for V-b). Match the text, print only match/no-match. The STOP rule then fires on "200 with content", not
on "200". Calibrate it on OFF-a, which must give no error text.

### 11. SHOULD-FIX: a reasoning leak the guard misses is invisible (PREREG:157, :336)
The leak guard counts tags or a guard trip of the reasoning-head class. A leak without tags that the guard does not catch (the q4-1210
"The user is asking..." class in a new form) is not counted. **Fix:** a mechanical check per thinking record. Flag a leak if the
spoken text shares any 8-word span with that record's reasoning_content (counts only). Count it in G. Calibrate it on a synthetic
record that has a copied span (flagged) and on OFF-a records (0 flags, since they have no reasoning).

### 12. SHOULD-FIX: the router label may not exist when the backup answers (PREREG:235-238, :343)
Qwen answers only when Gemini has produced no token by 6 s (QWEN_START_MS). In an outage, the Gemini Live router (label source b) is
likely degraded too: in F3, Live answered 10 drilled turns itself. **Fix:**
- State in section 8 that (b) assumes Live is up while the answer model is down.
- Make the roster label (a) and the detector label (c) the readings for the outage case.
- Add to section 13: "routing on a label that exists during the outage is not shown."

### 13. SHOULD-FIX: the switch penalty is measured in one direction and applied in both (PREREG:116, :242)
The penalty is taken from the switched OFF steps only, but it is added to thinking records too. The switch test already has LOW steps.
**Fix:** penalty_OFF from the switched OFF steps and penalty_LOW from the switched LOW steps (vs LOW block hits). Apply each to its own
level. For HIGH and the caps, use penalty_LOW and label it "approximate".

### 14. NIT: the app chain omits stripUnknownMarkers (PREREG:56; app-chain.mjs:24)
The app's outermost filter is stripUnknownMarkers (WhatToAnswerLLM.ts, the `outer` compose). The replay chain has not got it. Thinking
arms may emit stray `__WORD__` markers more often. Either add it from the built dist, or count raw `__[A-Z_]+__` markers that are not
cue or offer markers as a shape metric.

### 15. NIT: PLAN items thinly covered
- **Cold load (PLAN:57):** record the load time and the first request after load (q4-1206: 17-20 s) once, as a reported number.
- **Q8 (PLAN:43):** the PLAN says "for the best level"; the PREREG tests it at LOW, which is likely not the best level (H4). Say so in
  the report's not-shown line.
- **User-visible wait:** report 6 s (QWEN_START_MS) + fw for the hard routing result. The user's 3 s is on top of about 7 s already.

### 16. NIT: the rotation keeps parity and predecessors fixed (PREREG:190)
A step of 2 over 8 arms keeps every arm on positions of one parity, with the same predecessor in every round. OFF-b always follows
HIGH (the hottest block), OFF-a always follows CAP-512. Cooling to 75 C limits this, but OFF-b's band partly measures heat carryover.
No change is needed if the report gives OFF-a vs OFF-b fw p50 and the first-request temperature per block. Otherwise use a step of 3
(positions 0, 3, 6, 1), which breaks the fixed parity.

### 17. NIT: the rules at 3 rounds (PREREG:227-228)
With 33 ids, RH has ~13-14 and EF ~4-5. The floors F_RH 3 and F_EF 2 become larger fractions, and EF decisions mean little. State
that EF is reported, not decided on, if fewer than 6 EF ids complete.

## Not checked
- Whether b13016 honours `reasoning_budget_tokens` or `/control`: Phase 0 decides that, with finding 1's binding proof.
- Whether the q4-1210 `ask.mjs` fw accounting for guarded records fits thinking records: read by name only.
- The cue-rubric hash and the AGENDA lines were not re-hashed.
- The router-label counts in F2 verbal-diag (20/21/8) were not recounted.
