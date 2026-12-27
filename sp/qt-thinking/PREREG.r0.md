# qt-thinking PREREG rev0: Qwen4 thinking levels on llama.cpp b13016 (offline replay)
Written 2026-12-15 before any data. Nothing has run. Sources and web facts: PREREG-notes.md. The sha256 of this file goes in
qt-thinking/LEDGER.md before Phase 0 starts. After hashing, a change to any number here voids the affected step, unless an amendment is
hashed before that step runs. PLAN.md is the approved plan; the deviations from it are listed in section 1 with their reasons.

## 0. Verdict format and what this test can decide
- For each level and each class (RH hard, RE easy, EF follow-up), one label: CANDIDATE, PROVISIONAL, NO GAIN, TOO SLOW, UNSAFE, or
  INCONCLUSIVE (section 6).
- A routing simulation: hard goes to level X and the rest stay OFF (section 8).
- A finding on whether effort levels and token caps work on b13016 with this template (Phase 0).
- Nothing here changes the app. A CANDIDATE only opens a new spec: test-first, reviewed, and flown before any merge (PLAN process 5).

## 1. Deviations from PLAN.md (each one is forced by evidence, or is a cost choice)
| # | PLAN said | PREREG does | Why |
|---|---|---|---|
| D1 | MED arm (effort medium) | **No MED arm.** Phase 0 sends one `medium` request as a refusal check (V-b) | The GGUF's own chat template accepts only `xhigh, high, low, off`, and raises `Unexpected reasoning effort` for anything else (template lines 98-100). The Qwen4 card lists the same four values. |
| D2 | - | **XHIGH runs in Phase 0 only** (5 prompts) | It is the card's top level. Reported as a ceiling hint only; it is too slow for any slot (expected), so it gets no full run. |
| D3 | 47 prompts | **44 prompts** (EF 6, RE 20, RH 18) | No flight has ever captured all 47. EF02 is never captured, and RH15 and RH20 almost never (section 3). No coding or screenshot prompts exist in live40 (47/47 timeline items are `spoken`). |
| D4 | Interleave the arms per prompt, rotating start | **Arm blocks inside 4 rounds, with Latin rotation, a priming request before each block, and cooling to 75 C before every measured request** | The template writes the effort as a SEPARATE first system turn: `<|im_start|>system\nReasoning effort is set to <effort>.<|im_end|>`, placed before the app's system message (template line 120). Two efforts therefore share only ~10 prefix tokens. Interleaving per prompt would make every request an effort switch and a full ~5,000-token re-read (q4-1214: 2,135 vs 883 ms). A fixed-level app never pays that, so first-word numbers would measure the switch, not the level. The switch cost is measured on its own in P5 and used in the routing simulation. |
| D5 | CAP arms, effort not named | CAP arms run on effort **low**, switching to **high** by a fixed rule (section 4) | LOW's long tail was the Qwen3.8 problem (p90 31.4 s). A cap on low is the most likely hard-question candidate, and the probe decides whether the cap binds. |

## 2. Hypotheses (written before data)
- H1: `chat_template_kwargs` reaches the template on b13016. Thinking tokens rise with effort: off (0) < low < high, paired by prompt.
- H2: a token cap holds, either through the server's per-request budget field or through one of the two fallbacks (section 4).
- H3: thinking raises the acceptable count on RH beyond the OFF-a vs OFF-b band. It does not on RE or EF.
- H4: only a capped level, at about 200 thinking tokens or fewer (~3 s at ~70 tok/s cool), meets the hard speed bar of OFF p90 + 3 s.
  No thinking level meets the easy/follow-up bar of OFF p90 + 300 ms.
- H5: thinking makes the spoken answers longer and the cues worse (the Qwen3.8 precedent of 11-11).
- H6: with a fixed effort, the prompt cache hits as often with thinking on as with it off. An effort switch costs a full prompt re-read,
  unless `--cache-ram` restores the other effort's state.
- H7 (Q8): with thinking on at low effort, the card's thinking sampling and our non-thinking sampling give the same quality within the band.

## 3. Fixed setup
- **Prompts (source run, frozen by hash):** F2 = `.claude/worktrees/whole-turn/.claude/wt-guard/electron/test/golden/interview60.runs/2026-12-13T11-54-23-f2-guard/interview60.prompts.json`,
  sha256 `AE5C8F6EE3D870A2F2C848EF19200CF747E83462D291B8C4D11772249F224728`. It holds 44 ids (missing EF02, RH15, RH20) and comes
  from a normal flight with Gemini healthy, graded clean (q4-1212 LEDGER 15:34).
  - **Why F2:** it has the most ids of any clean capture (F1 43, F3 44 but a drill flight, F4 quota-degraded with its captured arm
    empty, F5b 42 with RH12 captured empty). Its router labels come from an undisturbed flight.
  - **Fallback:** F3 `wt-llama/.../2026-12-13T13-59-30-f3-drill`, sha `8B705D2FAAD4547C55959A5BF116F063C64F5263E3B57463271D87B9DA8BB898`
    (44 ids, missing EF02, EF07, RH15). Used only if F2's hash no longer matches.
  - **Replacement:** tonight's n4-flight capture replaces F2 only if ALL of these hold, checked before Phase 0:
    - Its flight record is valid (not void, not drill, not quota-degraded: its captured-high arm has 0 empty spoken).
    - It holds >= 44 of the 47 ids.
    - After cueRuleToUser, its system strings collapse to exactly 1 distinct string (as F2 does).
    - The run was made from the wt-integrate commit the chain modules come from.
    Its hash is then written in LEDGER.md before Phase 0. In every case the ids used are those present in the chosen file, and the
    class counts are restated.
- **Prompt preparation (as the app's llama leg does):** `cueRuleToUser(system, user)` from the BUILT `wt-integrate/dist-electron/electron/llm/llamaLocal.js`.
  Measured on F2 (calibration already run, counts only): the rule occurs once in 23 prompts (RE 7, RH 14, EF 2) and is absent from 21.
  After the move, all 44 share 1 system string.
- **Server:** `C:\Users\sotka\natively-models\llama.cpp\b13016\llama-server.exe` (sha256 prefix E2F930D1F7A7D820), the GSQ Q2_K_XL
  GGUF pair at the sizes in q4-1210 config.mjs. Flags are the app's (llamaServer.ts llamaArgs, LLAMA_LOAD_MODE_NONE true):
  `-ngl 99 -c 16384 -fa on -b 2048 -ub 1024 -np 1 --cache-ram 24576 --jinja -lm none --port 8091`. No `--reasoning-*` server flag
  (the app sets none; default reasoning-format `auto`). One load for the whole run.
- **Template:** the GGUF-embedded template (11,670 chars, sha256 prefix FA5C7FB06AB489F8, extracted from the file header). P0 checks it.
- **Chain and checks:** app chain = q4-1210 app-chain.mjs (stripCueBlock -> answer guard -> filterCodeFences -> stripSuggestionBlock ->
  stripSpokenNotation) and q4-1210 ask.mjs (built guard in retry mode, empty-answer guard, transport retry), loaded from wt-integrate
  f601fa29's dist (MAIN is not fast-forwarded yet). Shape checks = VERBAL_CHECKS from wt-integrate `electron/test/golden/problems.verbal.mjs`.
  Frozen hashes (sha256 prefix): verbalStreamFilter.js C50857DB17A02049, answerGuard.js 571345BDC28F0071, llamaLocal.js 3675CF53BF3AA6E5,
  prompts.js F68C238A37E253A0, llamaServer.js B67A5A4F7DFB9E60, problems.verbal.mjs 339B4660465C0908. All are re-hashed at Phase 0
  start, at full-run start and at full-run end. A changed hash = STOP before the next step (a rebuild after the flights must be
  amended in, with the new hashes).
- **First word (fw)** = request start to the first non-empty spoken character the chain releases. This is the number the app's
  8,333 ms Qwen first-token deadline (QWEN_FIRST_TOKEN_MS) works against: llamaLocal.ts clears that deadline only on `delta.content`,
  never on `reasoning_content`. So any thinking past ~8.3 s loses the backup answer in the app. A record with no first word counts as
  +Infinity. Percentiles are q4 stats.mjs (nearest rank).

## 4. Arms (request bodies exactly; JSON, all with `stream: true, cache_prompt: true, timings_per_token: false`, messages `[{role:system, content:S'}, {role:user, content:U'}]`)
Sampling sets:
- `NS` (app, byte-identical to LLAMA_SAMPLING minus max_tokens): `temperature 0.7, top_p 0.8, top_k 20, presence_penalty 1.5, min_p 0, repeat_penalty 1.0`.
- `TS` (Qwen4 card, thinking): `temperature 1.0, top_p 0.95, top_k 20, presence_penalty 0.0, min_p 0, repeat_penalty 1.0`.
- `M` = min(8192, 16384 - P_max - 256), where P_max = the largest prompt token count (prompt_n + cache_n) seen in Phase 0.
- `QCLOSE` = `"\n\nConsidering the limited time by the user, I have to give the solution based on the thinking directly now.\n"` (Qwen's documented closing line, as the 11-11 probe used).

| Arm | Body (besides the common fields) | First content / total timeout |
|---|---|---|
| OFF-a | NS, `max_tokens 1024`, `chat_template_kwargs {enable_thinking:false, reasoning_effort:"off"}` (= the app) | 30 s / 60 s |
| OFF-b | identical to OFF-a (independent draw; noise control) | 30 / 60 |
| LOW | TS, `max_tokens M`, `chat_template_kwargs {enable_thinking:true, reasoning_effort:"low"}` | 60 / 90 |
| HIGH | TS, `max_tokens M`, `{enable_thinking:true, reasoning_effort:"high"}` (wall cap: no content by 60 s = `runaway`) | 60 / 90 |
| CAP-64 / CAP-192 / CAP-512 | TS, `max_tokens N + 1088`, `{enable_thinking:true, reasoning_effort:E_cap}`, plus the cap fields of the method chosen in Phase 0 | 60 / 90 |
| LOW-ns | NS values, `max_tokens M`, `{enable_thinking:true, reasoning_effort:"low"}` | 60 / 90 |
| XHIGH (Phase 0 only) | TS, `max_tokens M`, `{enable_thinking:true, reasoning_effort:"xhigh"}` | 60 / 90 |

- **E_cap** = `low`, unless Phase 0 shows LOW's thinking tokens p90 <= 192 over its 5 prompts (the caps would not bind). Then E_cap =
  `high`. This is decided mechanically from the probe; there is no other choice.
- **Cap methods, tried in this order; the first that passes P4 is frozen for all three caps:**
  - S (server, documented per-request since b9982): `reasoning_budget_tokens: N, reasoning_budget_message: QCLOSE`.
  - C (server realtime control, in the master README and present as strings in the b13016 dll): `reasoning_control: true`. When N
    reasoning deltas have arrived, the harness POSTs `/v1/chat/completions/control {id, action:"reasoning_end"}`.
  - A (our own abort, the 11-11 method): abort phase 1 at N reasoning deltas. Then send phase 2 as `/completion` with
    `prompt = R(S', U', E_cap) + thought + QCLOSE + "</think>"`, `cache_prompt true`, `n_predict 1088`, the same sampling.
    - R is the harness renderer of the template's exact layout: `<|im_start|>system\nReasoning effort is set to E.<|im_end|>\n<|im_start|>system\nS'<|im_end|>\n<|im_start|>user\nU'<|im_end|>\n<|im_start|>assistant\n<think>`.
    - fw = phase-1 abort time + phase-2 first released character.
    - The template puts no newline between `</think>` and the content (line 205), so none is added.
- **Wall cap and hang rule (all thinking arms):**
  - No SSE data at all (reasoning or content) for 30 s = `hang`. That is infra: one transport retry after 10 s, as ask.mjs.
  - Reasoning still streaming but no content by 60 s = `runaway`. That is a RESULT: the record is a hole, it is never retried, and it
    counts as a slot overrun.
  - Total past 90 s = `runaway` too.
- **Retries and guards, identical for every arm:** one transport retry for hang/error; the built answer guard in retry mode (a trip is
  re-asked once in strip mode, as the app does); the empty-answer guard once. A guarded or retried record's fw is counted as in
  q4-1210 ask.mjs.

## 5. Phase 0: timing and validity probe (mandatory; nothing in section 6 runs until it is written up as PROBE-RESULT.md)
One server load, the same gates as the full run (section 7). Prompts: **RH09, RH05, RH13, RE01, EF03** (all in F2; the longest RH,
a long RH, an RH follow-up, an easy main, an easy follow-up). Each check reads ids and counts only; no text is printed.

| Check | What | Pass condition (known answer) |
|---|---|---|
| P0 | template identity | `/props` chat_template sha256 = the GGUF extract's (FA5C7FB0...). If /props does not return the template: "unverified", go on |
| P1 | kwargs reach the template (refusal calibration, on RE01) | V-a `{enable_thinking:false, reasoning_effort:"low"}`, V-b `{reasoning_effort:"medium"}` and V-c `{enable_thinking:true, reasoning_effort:"off"}` each return an HTTP error (the template raises). OFF-a returns 200 |
| P2 | field routes (RE01, TS, max_tokens 1024) | Recorded, not required: F-a `{reasoning_effort:"low"}` only; F-b `{enable_thinking:true, reasoning_effort:"low"}`; F-c top-level `reasoning_effort:"low"` without kwargs; F-d `{enable_thinking:true}` only (the template makes it high). Expected F-a ~ F-b and F-d ~ HIGH |
| P3 | all arms x 5 prompts | OFF-a, LOW, HIGH, XHIGH, LOW-ns, CAP-64/192/512 (method S first), in blocks with priming, cooled to 75 C (one round of section 7) |
| P4 | the cap holds | For every N and every prompt: thinking tokens <= N + T_msg + 4 (T_msg = QCLOSE token count; for C, N + 8), content non-empty, finish `stop`, no `</think>` in the content. If S fails: C on the same 5 prompts; if C fails: A, whose renderer must first give prompt_n equal to the chat request's prompt_n (cache off) on all 5. All three fail = CAP arms dropped |
| P5 | prompt cache | Inside each block, requests 2-5 hit (prompt_n <= 4,000; q4-1209's rule) at least as often as OFF-a's, minus 1. **Switch test** on RE01, no priming: OFF, LOW, OFF, LOW, OFF. prompt_n and fw are recorded per step. Switch penalty = median fw(switched OFF steps) - median fw(OFF-a block hits) |
| P6 | token accounting | On OFF: |predicted_n - content deltas| <= 2 on >= 95% of records. On thinking arms: |predicted_n - (reasoning deltas + content deltas)| <= 3 on >= 95%. Thinking tokens = predicted_n - content deltas |
| P7 | max_tokens counts thinking | LOW on RE01 with max_tokens 48: finish `length` and content empty (expected) |
| P8 | thinking separated | Every thinking record has reasoning_content > 0 chars and no `<think>`/`</think>` in content; OFF has 0 reasoning chars |
| P9 | effort is monotonic | thinking tokens LOW < HIGH on >= 4 of 5 prompts AND median(HIGH) / median(LOW) >= 1.5. XHIGH vs HIGH is reported |
| P10 | duration | Per arm: mean (request wall + cooling wait). Full-run estimate = sum over the 8 arms x 44 + 32 priming x 3 s + load |
| P11 | resources | VRAM peak <= 15,360 MiB with Broadcast on; commit as section 7 |

Stop / re-plan rules (mechanical):
- P1: any V returns 200 = **STOP.** The kwargs do not reach the template, so no effort result can be believed. An amendment is needed.
- LOW gives 0 thinking tokens on all 5 prompts = **STOP** (thinking cannot be switched on this way).
- P8 fails (thinking text lands in content) = **STOP.** An amendment that adds a server flag must say it departs from the app's flags.
- P9 fails = HIGH is **dropped** from the full run, and the report says "effort levels collapse on b13016". LOW stays.
- HIGH is `runaway` on >= 3 of 5 = HIGH **dropped** (it could serve no class; its graded output would be mostly holes).
- P4: the first passing method is frozen; none passes = the CAP arms are **dropped**. E_cap follows section 4.
- P6 fails = thinking tokens are reported from reasoning deltas, labelled "approximate". Nothing else changes.
- P5 never stops the run: a cache collapse with thinking is a finding (H6), and it goes into the routing simulation.
- An HTTP error on a valid body, a crash or a hang = fix the harness and rerun Phase 0 once. A changed frozen number = amendment first.
- P10 estimate > 5.0 h = apply the cut order (section 10) before starting, until the estimate is <= 5.0 h.
- Phase 0 records are never graded and never enter section 6.

## 6. Decision rules (per level X, per class c in {RH, RE, EF}; written before data)
Counts come from grader g1 (section 9) unless stated: A = acceptable (correctness 2 and on_topic 2), K = weak, W = wrong
(correctness 0 or on_topic 0), H = hole (no spoken text: guard-final, empty after the guard, runaway, infra). A hole is never acceptable.
- **Noise band:** B_c = max(|A_OFFa,c - A_OFFb,c|, F_c), with floors F_RH 3, F_RE 3, F_EF 2, and F_all 4 for all 44.
- **Quality gain Q(X,c), all must hold:**
  - g1: A_X,c - A_OFFa,c >= B_c.
  - g1: A_X,c - A_OFFb,c >= 1.
  - If X was graded twice: g2 A_X,c - g2 A_OFFa,c >= 1.
- **Quality loss:** A_X,c - A_OFFa,c <= -B_c.
- **Zero-new-wrong rule Z(X,c):** every id in c that any grader marked wrong under X is also wrong under the same grader in OFF-a, or
  (g1 only) in OFF-b. And W_X,c <= W_OFFa,c.
- **Speed, hard (c = RH; the user's bar 2026-12-15):**
  - S-H1: fw p90_X,RH <= fw p90_OFFa,RH + 3,000 ms.
  - S-H2: no RH id has fw > 8,333 ms or no first word under X, unless that same id did so in OFF-a.
  - S-H3: runaway = 0 in RH.
- **Speed, easy and follow-up (c = RE, EF):**
  - S-E1: fw p90_X,c <= p90_OFFa,c + 300 ms.
  - S-E2: p50_X,c <= p50_OFFa,c + 150 ms.
  - S-H2 and S-H3 apply as well.
- **Shape guards G(X,c):**
  - 0 records with thinking text in the spoken answer (a `<think>`/`</think>` tag, or a guard trip of the reasoning-head class).
  - Holes (empty + guard-final) <= OFF-a's.
  - Cue items: graded cue-good count >= OFF-a's - 2 (worse of the graders who graded both), and 0 graded-wrong cue blocks beyond OFF-a's.
- **Labels:**
  - **CANDIDATE**: Q and Z and the speed bars of c and G, with two graders.
  - **PROVISIONAL**: the same, with one grader. It needs a second grader (section 9) before any spec.
  - **TOO SLOW**: Q holds but speed fails.
  - **UNSAFE**: Z or G fails (it overrides every other label).
  - **NO GAIN**: neither a gain nor a loss.
  - **WORSE**: a loss.
  - **INCONCLUSIVE**: fewer than 3 of 4 rounds complete, grading incomplete, or g1 and g2 disagree on the sign.
- **Recommendation mapping:**
  - >= 1 CANDIDATE on RH: propose "route hard questions to X". If several qualify, pick the highest A_RH; on a tie, the lower RH p90.
    It must also pass the routing simulation (section 8).
  - Otherwise "keep OFF for live answers". A level that is TOO SLOW but gains on RH is named for the slow paths (deep answer on
    request, post-interview review, coding/screenshot): an exploration only, no decision.
  - Q8: if LOW-ns - LOW >= B_RH on RH (or the reverse), the better sampling is named for any later spec. Otherwise "sampling makes no
    shown difference".
- **Calibration (normal approximation, independent binomial, continuity 0.5):**
  - RH, n 18, p 0.8 (Qwen4 A8 57/69 = 0.83 acceptable): SD of a difference = sqrt(2 x 18 x 0.8 x 0.2) = 2.4.
    - Equal arms pass the g1 gain rule at the floor 3: P(diff >= 3) = P(Z >= 1.04) = 0.15. With "beats OFF-b by 1" and the g2 sign
      added, about 0.08 or less.
    - A true +4 of 18 passes g1 with P(Z >= -0.63) = 0.74.
  - All 44 at p 0.83: SD = sqrt(2 x 44 x 0.83 x 0.17) = 3.5; floor 4 ~ 1.0 SD.
  - Precedent: Qwen3.8 off vs off differed by 3 acceptable / 3 wrong of 43 (local-spike 11-11), and flights show ~±7 of 47 over two
    graders.
  - The floors are therefore 1.0-1.25 SD: a gain at the floor is a lead, not proof. That is why two graders and "beats OFF-b" are required.

## 7. Full run: order, gates, statuses
- **Rounds:**
  - The 44 ids are split into 4 rounds of 11, stratified by class. Within each class the ids are shuffled with seed 12154 and dealt
    round-robin, so each round holds 5 RE, 4-5 RH and 1-2 EF.
  - In each round, the 8 arms run as blocks of the 11 ids, in round order.
  - Base arm order: `OFF-a, LOW, CAP-64, HIGH, OFF-b, CAP-192, LOW-ns, CAP-512`. Round r (0-3) starts at index 2r and wraps around.
    OFF-a and OFF-b are 4 apart in every round; each arm takes 4 different positions.
  - A dropped arm's block is skipped; the rest keep their order.
- **Priming:** before each block, one request in that arm's body with S' and user `Say OK.`, `max_tokens 1`. Its prompt_n and cache_n
  are recorded; it is never measured.
- **Cooling and thermal log:**
  - Before every measured request: wait until GPU <= 75 C (poll every 3 s; cap 180 s; at the cap, go on with `cooled:false` recorded).
  - At >= 90 C: wait up to 300 s; still >= 90 C = the block is void (INFRA, rerun once at the end of the round).
  - Per request, logged at start and end: GPU temperature, SM clock, `sw_thermal_slowdown`, power and VRAM used. The
    `sw_thermal_slowdown` flag must match `Active` EXACTLY: the 11-11 regex matched "Not Active".
  - A 2-s sampler logs the same through the night.
- **Gates (before the load, and before every round unless stated):**
  - G1 quiet PC: WoW absent (WOW_IMAGE), audio quiet (the n4 launcher gates 20 and 25), and no foreign node/tsc/vitest/esbuild work in
    the window (q4-1210 OVERLAP). Fail = wait 10 min, up to 6 times, then STOP. The user's apps are never closed.
  - G2 commit:
    - Before the load: (committed + 18,400 MB) < 90% of the commit limit.
    - Before every BLOCK: (committed - our llama-server's private MB + 18,400) < 90% of the limit (the same rule, net of our own server).
    - Known cases: 12-15 07:58 at 42,354 of 60,117 gives 101% (FAIL); 09:45 at 32,295 gives 84.3% (PASS).
    - Fail = wait 10 min, up to 6 times, then STOP (partial rounds kept).
  - G3 memory stop (continuous; q4-1210 memstop.mjs): commit >= 95% or Available < 1,024 MB in 2 consecutive 2-s samples = llama-server
    stopped at once. The block is void, the server is reloaded, the block is rerun once; a second stop = STOP.
  - G4 Broadcast: process alive and eye contact 'on' before the load and before every round. Restore once (start it, wait <= 60 s);
    still off = STOP. We never stop Broadcast.
  - G5 Ollama: `/api/ps` empty. A resident model is unloaded (keep_alive 0) and recorded; one that reappears during a block voids the
    block (rerun once).
  - G6 llama leftovers:
    - No llama-server except ours, and no listener on 8091 or 8092.
    - A stale one of ours (pid file + our path) is killed.
    - A foreign one (for example the app's on 8092) = wait 10 min, up to 3 times, then STOP. It is never killed.
  - G7 VRAM: baseline recorded before the load. Any block peak > 15,360 MiB = that arm is flagged "fit not held" (a result).
  - G8 code identity: the hashes in section 3, at the start and at the end.
  - G9 no network: the harness makes no Gemini, Groq or Anthropic call. Grading happens after the run (section 9).
- **Statuses per record:** ok | empty | hang | error | runaway. Holes are RESULTS and never void a block.
- **Block void (INFRA, rerun once at the round's end; voided twice = block INCONCLUSIVE):** server crash or health loss (a /health
  probe after any hang; no 200 within 5 s), memory stop, thermal >= 90 C, G5 reappearance, > 2 final hang/error records, or a
  connection-class error (q4-1210 CONN_ERR).
- **Resume:** per-(arm, id) record files `<arm>/<id>.a<n>.json`. A third attempt is never made. Complete rounds are skipped on resume.
- **Deadline:** the controller sets one (default: start + 5 h). The run stops after the current ROUND. The decisions need >= 3
  complete rounds (>= 33 ids); fewer = INCONCLUSIVE for everything.

## 8. Routing simulation (no new calls; the same records and verdicts)
- **Policy pi(X, L):** ids labelled hard by label source L take arm X's record; all others take OFF-a's.
- **Label sources:**
  - (a) roster prefix RH (18 ids).
  - (a') roster `route: HARD` (RH + EF, 24 ids; the roster marks all follow-ups HARD).
  - (b) the Live router's real label: F2's `verbal-diag.log` `[Router] turn=N route=<easy-answer|hard|invalid> ... q_at=T`. Each turn
    is attributed to the timeline item whose play window [playedAt_i, playedAt_{i+1}) holds q_at. If there are several, take the last
    non-superseded one. `invalid` (late) = OFF in the primary reading; a second reading sends invalid to X. F2 holds 20 easy-answer,
    21 hard (3 of them long-question) and 8 invalid of 49 turns.
  - (c) exploratory: the Groq detector's `[QD-timing] difficulty=hard` lines in natively_debug.log, attributed the same way (F2: hard
    5, medium 47, easy 26 of 78 detections).
- **Measures per policy:** total A/K/W/H over 44 and per class; first word p50/p90 per class and overall.
- **Switch penalty:** P5's penalty is added to every record whose predecessor in timeline order ran a different level. The result is
  reported both with and without it.
- **Pass:** the total gain vs OFF-a must be >= B_all, with Z on all 44, and the class speed bars (RH with +3 s, others +300 ms with the
  penalty included).
- **Oracle ceiling:**
  - Per id, the best g1 class over all graded arms (g > k > w > hole; ties go to the lower fw).
  - A speed-limited oracle: the same, among arms whose fw on that id is <= the OFF-a fw + 3,000 ms (RH) or + 300 ms (others).
- **Calibration of the attribution (a known case):** the 3 `reason=long-question` turns must map to RH05, RH07 and RH09 (the q4-1212
  LEDGER). Otherwise (b) is not used and is reported "unattributable".

## 9. Grading (after the run; one grader at a time)
- **Answer grader:**
  - Instrument: the frozen `electron/test/golden/interview60.grader-prompt.md`, sha256 `DFED74D4101469BC3F24351119F2A804457BEC2AA088D182FA747511A4E3BE90`
    (MAIN = wt-integrate).
  - Launched through q4-1210 `grade/run-graders.mjs` with `claude-grader.cjs` (sha256 prefix 624247E96EF8CBD7), unchanged flags:
    `--model claude-opus-5-5 --setting-sources project,local --strict-mcp-config`, plus that script's validation (keys exact, model pin,
    one regrade, usage waits 15/30/60 min with a 6-h cap per file, auth loss = INCOMPLETE).
  - The graded text is the spoken text (after the chain), exactly what the app would speak.
- **Blind and paired:**
  - Random 6-hex tags; KEY (tag -> {id -> arm, round}) lives in `qt-thinking/blind/`, outside `grade/`.
  - g1: all graded answers of all arms in one batch. The files are mixed across arms; one file holds at most one copy of an id.
    Shuffle seed 12151, file assignment as q4-1209 S4 (smallest file without that id), grading order seed 12152.
    Size = 352 answers -> max(ceil(352/40), 8 copies) = 9 files.
  - g2: OFF-a, LOW and the best cap, as a separate batch after g1 (seed 12153): 132 answers -> 4 files.
    - **Best cap** = the CAP arm with the largest N that passes S-H1..S-H3 on RH. If none passes, CAP-64. It is chosen from timing
      alone and written to LEDGER.md BEFORE any verdict is read.
  - Holes are not sent; they are counted from KEY.
- **Adaptive, pre-registered:** an arm that is PROVISIONAL after g1 (for example HIGH) gets a g2 batch if usage allows. Without it, it
  stays PROVISIONAL.
- **Cue grading** (rule: grade a feature's own output):
  - Instrument: the frozen cue rubric `sp/cue-grader/rubric.md`, sha256 `FCE7AC5BB1E3286456D85FAF4630F07F485EA22730AA3D6324E5F1809CBE839B`,
    with the dispatch text in cue-grader-dispatch.txt, Opus pinned as above.
  - Graded: the cue blocks of the 23 cue items, per arm. g1 covers all arms (8 x 23 = 184 blocks -> 5 files); g2 covers the same
    three arms (69 -> 2 files).
  - Labels: good / weak / wrong / empty, as the rubric gives them.
- **Graders run one at a time**, the answer files first.
- **Usage:** before each launch, read the 5-hour usage. Above 85%, launch nothing; wait for the window. Write
  `~/.claude/supervisor/ACTIVE-WORK.json {cwd, ledger}` while grading is open.

## 10. Budgets
- **Time estimate (to be replaced by P10):**
  - Assumptions: Qwen4 cool decode ~70 tok/s (q4-1209 S1: 70.8-71.4); first word OFF ~1.0 s; answer ~110 tokens; LOW thinking mean
    ~600 tokens; HIGH mean ~2,000 tokens (60-s cap); caps bind; cooling = 0.5 x generation + 3 s.
  - Seconds per prompt (generation): OFF 2.6 x 2, LOW 11, LOW-ns 11, HIGH 30, CAP-64 3.5, CAP-192 5.3, CAP-512 9 = **75 s**.
    x 44 = 55 min. Cooling ~45 min. Priming + load ~3 min. Full run **~1.7 h** (plausible range 1.2-3.5 h; heat halves decode speed).
  - Phase 0 ~110 requests, many of them refusals or short: **~30-45 min**.
  - Grading: q4-1210 measured 65-83 s per 40-item answer file. 13 answer files ~17 min; 7 cue files ~15-25 min.
  - **Total ~3-4 h** wall time, of which ~45 min uses Claude.
- **Claude usage:** 20 grader launches in all. The 85% rule (section 9) applies to every launch, and to every agent before the run.
- **Cut order** when the estimate or the deadline does not fit (dropped first -> last):
  1. LOW-ns
  2. HIGH
  3. CAP-512
  4. CAP-64

  Never dropped: OFF-a, OFF-b, LOW, CAP-192.
- **Grading cut order:** cue g2, then answer g2 (the labels become PROVISIONAL), then cue g1 for arms that are UNSAFE or WORSE on
  answers. Answer g1 is never cut.

## 11. Harness changes (copy q4-1210/night to qt-thinking/harness; q4-1210 is never edited). Each change has a calibration run against a known case before it is believed
| # | Change | Calibration (known answer) |
|---|---|---|
| C1 | `config.mjs`: the ARMS table of section 4 (bodies, timeouts, M rule), PROBE table, seeds 12151-12154, bars and floors of section 6, gates of 7. Every frozen number lives only here | `ARMS['OFF-a']` body, canonical JSON, equals the built llamaServer.js LLAMA_SAMPLING + stream/messages byte for byte; a copy with enable_thinking true must FAIL the same compare |
| C2 | `lib/clients.mjs`: `chat({..., arm})` merges the arm's body (replacing the hard-coded sampling); records reasoning chunk times and count, reasoning text (out files only), completion `id`; the `hang` (30 s silence) vs `runaway` (no content by 60 s / 90 s total) split | A fake SSE server (local, scripted) replays: (i) reasoning for 65 s then content -> `runaway`; (ii) silence 31 s -> `hang`; (iii) 3 reasoning + 2 content deltas -> counts 3/2, ttft at the first content |
| C3 | prompt prep: cueRuleToUser from the built llamaLocal.js | F2: 23 moved, 21 unchanged, 1 distinct system after the move (already observed); a prompt without the rule is returned byte-identical |
| C4 | cap method C (control POST at N deltas) | Phase 0 P4; plus a control call with a made-up id returns success false |
| C5 | cap method A (abort + `/completion` re-send, renderer R) | R's prompt_n equals the chat endpoint's prompt_n (cache_prompt false) on the 5 probe prompts; a mutant R without the effort line must MISMATCH |
| C6 | scheduler: rounds, Latin arm order, priming, cooling, resume, deadline | Dry run with a fake client: each (arm, id) exactly once; round r starts at index 2r; a killed-and-resumed run makes no third attempt |
| C7 | thermal parse | A saved nvidia-smi line with "Not Active" -> false, "Active" -> true |
| C8 | router-label attribution (section 8 b, c) | The 3 long-question turns -> RH05, RH07, RH09 |
| C9 | token accounting | P6 / P7 |
| C10 | blind export (answers + cue blocks), KEY | Round trip: every graded answer maps back to exactly one (arm, id); no file holds an id twice; holes are absent from files and present in KEY |
| C11 | tally with section 6 + 8 | Synthetic verdicts: an arm copied from OFF-a -> NO GAIN; OFF-a + 4 acceptable on RH with passing speed -> CANDIDATE (2 graders) / PROVISIONAL (1); one new wrong -> UNSAFE |
| C12 | gates G1-G8 | G2 on the two 12-15 known numbers (101% FAIL, 84.3% PASS); G6 with a fake listener on 8092 -> wait, not kill |
- Every change gets an Opus review before Phase 0 (code is written test-first by a fresh Sonnet subagent, global rules).

## 12. Metrics recorded (per record; reported per arm and class, with p50/p90/max where it makes sense)
- Quality: A/K/W/H per class (g1, and g2 where graded).
- Speed:
  - First word p50/p90/max.
  - Overruns past 8.3 s, 20 s and 30 s.
  - Total time to the end.
  - Time to the first reasoning token.
- Tokens:
  - Thinking tokens p50/p90/max.
  - tok/s while thinking (thinking tokens / (first content - first reasoning)) and while answering (content deltas / (end - first
    content)).
  - prompt_n, cache_n, and the hit share.
- Shape:
  - Spoken words p50/p90.
  - VERBAL_CHECKS: budget, ends_cleanly, offers_wellformed, sentinel_clean, cues_present / wellformed / grounded / clean on the 23
    cue items.
  - Graded cue quality.
- Leaks:
  - Thinking text in the spoken answer.
  - An offers block before the answer.
  - A second `__CUES__`.
  - Guard trips by kind, empties, runaways, hangs.
- Resources and heat: VRAM peak, commit, temperature, SM clock, thermal-slowdown share per arm.

## 13. Not covered
- The live app: the replay leaves out STT, routing, the hedge, the 6-s stall timer before the Qwen leg, and Gemini's competing answer.
  fw here is from the Qwen request start.
- 3 of the 47 ids (EF02, RH15, RH20) and every coding or screenshot prompt (none are captured in live40).
- One sample per (arm, id): the per-id noise is not measured, apart from OFF-a vs OFF-b.
- Grader drift across batches (g1 vs g2 are separate batches); one grader family (Opus).
- Other models, other quantizations, server-level `--reasoning-budget`, `--reasoning-format` other than auto, preserve_thinking false,
  and multi-turn reasoning history.
- Heat beyond the cooled regime: an interview hour runs hot, and the 11-11 probe saw decode fall to ~half at 88 C. Speed here is the
  cooled best case.
- The routing simulation does not cover the app's real cache state after Gemini wins (the Qwen leg is not always the previous request).
- The "Other uses" of PLAN Q7 (deep answer, review, repair) are named only from these data; there are no extra runs.
- The b13016 binary scan proves only that option strings are present, not that they work. (The scan is not even reliable for routes:
  `/health`, which works, is not found as a literal.)
