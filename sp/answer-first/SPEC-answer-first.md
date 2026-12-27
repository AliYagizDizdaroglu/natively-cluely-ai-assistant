# SPEC: answer-first openings (pipeline + Live), rev 2a, for re-review

- Rev 1 written 2026-10-12 by Opus; rev 2 2026-10-12 by Opus per SPEC-REVIEW-1 (CHANGES). Design only: no code, no model calls. Ids and counts only, no interview text.
- Request: on the user's own git-undo question, the Live answer opened by restating the question. The user wants the answer first, on both paths, **only if nothing regresses and latency does not grow**.
- Baseline bytes: SPOKEN_LENGTH_AND_DEPTH `2cad431fde0c`, VERBAL_TYPED_PROMPT `4495445db0c2`, verbal `1e93a9d987ff`, CUE_RULE `8e15e4e7dd41`, router INSTRUCTION `e29bf3810128`, BLOCK_B `e11c240063ea`. Last flight b1-final: 46/47 acceptable, 0 wrong, TTFT p50 3363 / p90 4509.

## Rev 2 changelog (SPEC-REVIEW-1)
| Finding | Fix |
|---|---|
| R1 cue conflict | §1.1: the rule governs the first sentence **of the spoken answer**; any cue block still comes first. New bar **C3** (cue position + non-empty spoken answer after the built chain). C2 no longer claims to guard d83fdfe. |
| R2 class words | The list "command/choice/number/name/yes or no" and "key reason" are dropped; pipeline and Live use one neutral sentence (§1). New bar **L1c** on SH ids (tolerances of L1b, bundle-1 §8). |
| R3 metric | §3.1 pins text, splitter, tokeniser, stopword list, threshold, two mutant templates, and a false-positive ceiling (≤ 2 of 126) measured on the current b1t baseline before any T data. |
| R4 gates | One gate for both paths: baseline RL ≥ 10 (derived in §3.1), else VOID (no defect), that path does not ship. Replaces the unsourced "< 3". Live gate measured on B0 before B1 is scored. |
| R5 latency | Step 1 re-runs C interleaved with T (same window, same 3 reps); 10-08 b1t files used only for calibration and the gate. |
| R6 Q-L | Graded on the intersection of items EASY in both arms; one-arm items reported; a new wrong on a B1-only EASY item counts. |
| R7 bars | Routing bars restored to bundle-1 §1.3 verbatim (R1 ≤ 1/27 per rep, R2 ≥ 15/20 and ≥ B0 − 3, R2t + 300 ms, R3 ≤ 2/40). Verdict table §3.4: VOID → FAIL → INCONCLUSIVE → PASS, with what ships. |
| M1 typed chat | **Not followed:** the user directive (2026-10-12) is EXCLUDE typed chat unless measured. §1.1 keeps typed bytes unchanged and pins them. |
| M2 | §0 notes the pipeline's existing opener rules (left untouched). |
| M3 | "above and below". |
| M4 | test pin notes the structure rule stays last. |
| M5 | user's question added as an unscored probe in both steps. |
| M6 | 3.1-lite LOW named in the smoke's per-leg RL report (§5). |
| M7 | §4: reset today 16:00, 95%; implementation + orchestration sessions added; pre-reset work = zero-Claude only. |
| M8 | The 10-07 record has one B0 rep (no rep spread). R1 is now absolute (bundle-1), so the paired ±1 false-fail no longer applies; B0's own R1 is a VOID condition (§3.3). |
| Re-check 1 (rev 2a) | R1/R3 become R1′/R3′, relative to the interleaved B0 (supersedes R7/M8’s absolute R1); the pre-data B0 null-fail VOID is removed, VOID kept only for a broken run; AF-L compares RL rates on the both-EASY item set; AF-P gets a C′ RL < 10 gate. |

## 0. Why this is not the failed short-answer rule (#6)
| | #6 (failed twice, reverted by ruling 8) | answer-first |
|---|---|---|
| Trigger | a question class (one-or-two-word answers, enumerated) | none; no question type is named anywhere in the wording |
| Length | a word budget | no cap, no number, no budget |
| Changes | how long the answer is | only what the spoken answer's first sentence contains |
| Many-part / short answers | bled in (L1b FAIL; S2 FAIL) | guarded by L1b **and** L1c |
| Live routing | class words competed with BLOCK_B (HARD→EASY 10 and 7 of 27; scenario50 8/40) | BLOCK_B byte-identical; routing replay with bundle-1's bars |

- General prohibitions already exist and did not work: Live INSTRUCTION "Open with substance…", VERBAL_TYPED_PROMPT rule 6 (L2417) and SPOKEN L300 "still open with substance". The new wording names the failure shape ("To <do what was asked>, you can…"). Existing rules stay (one variable).

## 1. Rule wording (one sentence, both paths)

### 1.1 Pipeline, spoken path only
New paragraph, inserted immediately before `[ANSWER THE QUESTION'S STRUCTURE …]` (structure rule keeps the last word; its position was measured, L270–278):

> `[ANSWER FIRST]`
> `The first sentence of your spoken answer is the answer itself; never restate or paraphrase the question first, and never open with "To <do what was asked>, you can". Any cue block that another rule requires still comes first, unchanged. When the question has several parts, the first sentence answers the first part. This rule decides only how the spoken answer opens: it sets no length, and every rule about length and structure, above and below, still applies.`

- **Typed chat EXCLUDED** (user directive): SPOKEN_LENGTH_AND_DEPTH sits inside VERBAL_TYPED_PROMPT, so the paragraph cannot go there. Implementation step 0: list every call site of VERBAL_TYPED_PROMPT / VERBAL_WHAT_TO_ANSWER_PROMPT and classify spoken vs typed (incl. the gemini-chat-stream Flash route). Spoken sites get a spoken-only composition carrying the paragraph; typed sites keep VERBAL_TYPED_PROMPT at `4495445db0c2`.
- Tests first (`prompts.test.ts`): typed bytes sha unchanged; paragraph present exactly once in the spoken composition, absent from the typed one; before the structure header, which stays the last rule; spoken-with-cues = spoken + CUE_RULE (invariant restated for the new constant); CUE_RULE and INTERVIEW_COPILOT_PROMPT unchanged.
- Residual: typed chat keeps restating if it does today; including it needs its own measurement.

### 1.2 Live (`ROUTER_INSTRUCTION` via `gen-router-instruction.mjs`)
Replace "Open with substance, not with a restatement of the question." with:
> `Your first sentence is the answer itself; never restate or paraphrase the question first, and never open with "To <do what was asked>, you can". This decides only how the answer opens, not its length.`
- BLOCK_B untouched (incl. "at most 80 words"). Placement cannot guarantee isolation (one system prompt, and #6 sat in INSTRUCTION too); §3.3 is the guarantee. No second variant pre-built; no re-tuning on the same data.

## 2. Scope
- Live answers only EASY-routed turns; HARD turns say "hard" and the pipeline answers.

## 3. Measurement (one variable at a time; frozen before the first T/B1 call; Opus author, separate fresh Opus reviewer)

### 3.1 The RL metric (deterministic, `rl.mjs`)
- **Text.** Pipeline: the spoken answer **after the built filter chain** (stripCueBlock, the `__MORE__` strip, verbalStreamFilter, spoken notation), i.e. what is spoken. Live: the shown Live text. Question: the item's roster text.
- **First sentence.** Scan the text for the first index i where: `text[i]` ∈ `.?!` and i is the last index or `text[i+1]` is whitespace, unless the whitespace-delimited token ending at i, lowercased, is one of `e.g.` `i.e.` `etc.` `vs.`; or `text[i]` ∈ `;:` and `text[i+1]` is whitespace; or `text[i..i+2]` is space + one of `-` `–` `—` + space. First sentence = text up to i, then capped at the first 25 whitespace tokens. (`v1.2` never splits; `HEAD~1.` + space splits, as intended.)
- **Tokens.** Lowercase; every char not `[a-z0-9]` → space; split on whitespace.
- **Stopwords (pinned here; rl.mjs copies the list and a test compares it to this line):** a an the to of in on for with and or but is are was were be been it its this that these those i you we they he she me us my your our do does did can could would should will how what why when where which who if so as at by from about into not have has had
- **RL** if (a) the longest contiguous token run shared by the question and the first sentence has ≥ 4 tokens of which ≥ 2 are non-stopwords; or (b) the first sentence's first token is `to` and its second token is a non-stopword of the question.
- **Calibration (free, before any T/B1 data; all must hold, else the metric is VOID and a grader axis "opens with the answer 0/1/2" is registered instead, by a spec revision):**
  1. Known cases: the user's git-undo pair (restating opener → RL; direct opener → not RL).
  2. Mutant recall ≥ 95% on **each** template over the 126 b1t answers: (A) "To " + the question minus its leading wh-word/auxiliary run + ", you can " + answer; (B) "So, " + a 4-token question run with ≥ 2 non-stopwords + ": " + answer.
  3. False-positive ceiling: RL on the 126 current-baseline b1t answers, every flag hand-checked (Claude, ids only): hand-confirmed false flags **≤ 2 of 126**.
- **Defect gate N = 10 (source: derivation).** The effect bars require baseline ÷ 2. If baseline RL is λ and the change does nothing, P(T ≤ λ/2) under Poisson(10) = P(T ≤ 5) = 0.067; at λ = 4 it is 0.24 (noise). N = 10 keeps a no-effect false pass ≤ 7%. The FP ceiling (2) is ≤ 20% of N.

### 3.2 Step 1: pipeline bench (Live unchanged)
- Kit `SP\bundle-1\bench\` (build-arms, run-bench, export-blind, score-bench, cal-grader-b1, grade\launch-grader-b1), frozen 42 ids, gemini-3.5-flash-lite HIGH (hedge front).
- **Gate first (free):** RL on b1t{1,2,3} (shipped b1-final bytes). < 10 of 126 → VOID (no defect), no Gemini, no grading.
- **Arms:** C' = b1-final bytes re-run; T = C' + §1.1 paragraph only (builder refuses unless old SPOKEN = `2cad431fde0c` and T − C' = exactly the paragraph per capture). Interleaved per item (C', T alternating, order flipped each rep), 3 reps: 252 calls. Probe: the user's question, 1 × each arm, unscored.
- Grading: 2 Opus graders (`claude-opus-5-5` pinned, `--setting-sources project,local`) × 3 blind files of 84 (C' rep + T rep).

| Bar | Rule (tolerances = bundle-1 §8 verbatim unless stated) |
|---|---|
| **AF-P** effect | pooled RL T ≤ ½ × C′ (§3.1), and T ≤ C′ in every rep. **C′ gate (same rule as L73/L94):** pooled C′ RL < 10 of 126 → VOID (no defect), checked before grading; no grading, AF-P not scored |
| **Q1** | T acceptable band overlaps/exceeds C''s AND mean T ≥ mean C' − 2 (of 42) |
| **Q2** | 0 new wrong; total wrong T ≤ C' |
| **Q3** | ≤ 1 id acceptable 3/3 C' and 0/3 T; MP ids named |
| **L1a** words | per NS id T median ≤ 1.25 × C' (≤ 2 ids over); pooled NS T ≤ 1.05 × C' |
| **L1b** many-part | MP (RH03, RH04, RH05, RH07, RH08, RH11, RH12, RH17, RH19): pooled T ≥ 0.9 × C', every MP id ≥ 0.75 × C' |
| **L1c** short | SH ids (score-bench.mjs's set, listed in the record at freeze): pooled T ≥ 0.9 × C', every SH id ≥ 0.75 × C' (L1b's tolerances; #6 shortened answers) |
| **L2** thinking | pooled median T ≤ C' + max(50, C' rep-median spread) |
| **L3** TTFT | pooled p50 T ≤ C' + max(200 ms, C' rep-p50 spread), interleaved C'; p90 reported |
| **C2** cue count | 0 cue blocks on the 22 no-cue ids per rep; ≥ 18 of 20 cue ids with a block per rep |
| **C3** cue position | every T reply: cue block (when present) before the spoken answer, and spoken answer non-empty after the built chain; 0 failures per rep |
| reported | per-set word change (all, NS, MP, SH); RL per rep; the 22 no-cue ids' RL and words; probe |

### 3.3 Step 2: Live routing replay (only if step 1 is PASS or VOID-no-defect)
- Kit `SP\bundle-1\routing\` (run, engine, classify, score-routing, common pins); substitute context (ruling 7, marked SUBSTITUTE); live40 (27 HARD / 20 EASY) + V = scenario50 S1+S2 (40). holdout40 never used.
- **Gate first:** RL on B0's EASY answers: the 10-07 B0 texts if `routing\runs` holds them (free), else one B0 live40 rep (47 turns). < 10 → VOID (no defect), stop.
- Arms: **B0** = r1 INSTRUCTION; **B1** = §1.2. live40 × 2 reps each, interleaved in one window; V × 1 each. Probe: the user's question (if a clip exists), reported only.

| Bar | Rule (bundle-1 SPEC §1.3 verbatim unless stated) |
|---|---|
| **R1′** | pooled over the 2 interleaved live40 reps, B1 HARD routed EASY ≤ B0 + 1 of 54, and in no rep B1 > B0 + 1 of 27. Provenance of the +1: bundle-1 §1.3 R1, quoted: "HARD routed EASY ≤ 1 of 27, in each rep". Relative, not absolute, because the 10-07 B0 recorded 4/27: an absolute bar would VOID or FAIL a neutral change. Absolute B0/B1 values reported against 1/27; exceeding it is a router defect noted for the user, not this change’s FAIL or VOID. |
| **R2** | B1 EASY within deadline ≥ 15 of 20 in each rep, and ≥ B0's − 3 |
| **R2t** | B1 first-word p50 ≤ B0's + 300 ms; p90 reported |
| **R3′** | V (1 rep each, interleaved): B1 routed EASY ≤ B0 + 1 of 40 (R1′’s +1). Bundle-1’s absolute bar, quoted: "V routed EASY ≤ 2 of 40"; reported against, not scored. |
| **R4** | 0 garbled routing tokens shown (first word normalises to `hard` but is not exactly `hard`) |
| **AF-L** effect | RL **rate** over the same item set in both arms (items EASY in both B0 and B1, pooled over reps): B1 rate ≤ ½ × B0 rate (source §3.1). Counts over each arm’s own EASY set reported, not scored. |
| **Q-L** | 2 Opus graders, blind, on items EASY in **both** arms (rep 1): 0 new wrong; acceptable B1 ≥ B0 − 1 (bundle-1 Q1's −2 of 42 scaled to ≤ 21 items, rounded up). One-arm items reported; a new wrong on a B1-only item counts as new wrong. |

- **Broken run:** step 2 is VOID only for a broken run: an arm or rep missing or with no routing data, or B0’s routing tokens garbled so the control cannot be scored (B1 garbled tokens stay an R4 FAIL). A B0 above bundle-1’s absolute bars is not VOID (R1′).

### 3.4 Verdicts (per step, evaluated in this order; the first match wins)
| # | Verdict | When | Ships |
|---|---|---|---|
| 1 | **VOID** | calibration (§3.1) fails; a byte pin/sha mismatch; a run incomplete; the defect gate < 10 (no defect, incl. the C′ gate); step 2 only: a broken run (§3.3) | nothing from that path; reason reported; user decides |
| 2 | **FAIL** | any guard bar fails (Q1–Q3, L1a–c, L2, L3, C2, C3 / R1′, R2, R3′, R4, R2t, Q-L) | nothing from that path; cause reported |
| 3 | **INCONCLUSIVE** | all guards pass, the effect bar (AF-P / AF-L) misses | nothing from that path |
| 4 | **PASS** | every bar passes | that path's change goes to step 3 |

- Combined: step 1 PASS + step 2 PASS → both; step 1 PASS + step 2 not PASS → pipeline only; step 1 VOID-no-defect + step 2 PASS → Live only; else nothing. Nothing re-tolerated after data.
- Step 3 (not in this spec): smoke + attended flight registration (S-H dist proof gets the new shas).

## 4. Cost
- Usage 95%; weekly reset **today, Mon 2026-10-12 16:00**. `get_usage` before each grading block (user rule).
- **Before the reset (zero Claude):** rl.mjs + calibration + both gates on existing files only if already written; Gemini runs only from an unattended script.
- **After the reset (Claude):** spec re-review (1 Opus) + Sonnet implementation + Opus code review + orchestration (≈ 3–4 sessions, ≈ 1–2%); step 1 grading 6 sessions ≈ 1.2–3%; step 2 grading 2 ≈ 0.4–1%; hand-check of RL flags in-session. Total ≈ **2.6–6%**. A VOID gate cuts that step's grading to 0.
- **Gemini:** step 1 = 254 × 3.5-flash-lite (500/model/day; shares the quota with other use that day). Step 2 = 188 + 80 (+ 47 if the gate needs a B0 rep) ≈ **268–315** 3.8 Live turns (10-07 scale ≈ 181, completed). No full-Flash calls.

## 5. Not covered (residual risks)
- Typed chat excluded: it keeps today's openings; not measured.
- 3.1-lite LOW (hedge back leg) carries the same spoken bytes but is not benched; the smoke reports RL per leg (3.5-lite HIGH and 3.1-lite LOW) separately.
- In-app TTFT and Live first-word latency with the real profile: only the smoke/flight shows them (substitute context here).
- RL is lexical: a paraphrase with < 2 shared non-stopwords in a 4-run is missed; whether the first sentence holds the RIGHT answer is left to grader correctness.
- Behavioural/STAR answers may put the outcome before the story; covered only by aggregate bars.
- R1′/R3′ are low-power: at 27 × 2 and 40 items they detect only a large routing shift (a +1 or +2 change is invisible); passing them does not prove routing unchanged.
- The user's own question is a probe, not scored; the symptom on it is observed but not a bar.
- n = 42 × 3 and ≤ 20 EASY × 2 cannot detect small quality effects (noise floor ~4 of 39).
