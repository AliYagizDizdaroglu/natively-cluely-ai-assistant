# AMENDMENT S5-live-r2: Live A/B re-run (B0 vs L1), registered 2026-10-21 BEFORE any new data

**rev 2** (2026-10-21, before any new data; after a fresh Opus re-check, READY WITH FIXES; rev 1 sha256 d0c9067070684cc4…). Each change was verified against the cited code first.
- RC1: C4 also removes RLall, RLS and spikeRestateS from `tally` (score-live L91 still emits them).
- RC2: chain-r2.mjs is specified as chain.mjs (1f5801361b71) plus four changes, not a byte copy; it joins the Opus review with cal-to.mjs and cal-live-r2.mjs.
- RC3: controller ruling: LG8 = L1 TO ≤ B0 TO + 1; §7 notes the different denominators and the chance-fail rate of the strict form (computed here as ~20-35% for λ 0.3-1, not the reviewer's 25-35%). KA7's synthetic counts change to fit the +1 (0/2 FAIL, 0/1 PASS).
- RC4: disclosure that LG7's +1 was set knowing the VOID pair differed by exactly 1.
- RC5: §7: an EARLY-END is never wrong, so LB1 cannot see it; its ids are printed beside LB1.
- RC6: VOID wording = a chain whose last session is abnormal AND incomplete (run-app L271).
- RC7: EARLY-END counts a pre-clipEnd turnComplete with or without text; new case KA10.
- RC8: on the VOID pair, cal-live-r2 prints only refusals, early ids and export ids.
- RC9: check-grader-memory.mjs named by path and sha12.
- RC10: K6 is hand-checked by a fresh Opus session, not the author; ids only.
- RC11: §6: what a PASS does and does not show.
- RC12: L1 is dry-run too (af-dryr2L), and both dry runs' systemSha12 are checked.
- Added: §9 Implementation tasks.

Verdict first: the Live run of plan rev 2a (sha256 5e149d73…) stays VOID and is not reused. This amendment registers ONE fresh run of both arms (af-B0r2, af-L1r2). It changes three things. (1) A turn that the model ends before the clip ends (EARLY-END) is scored as model behaviour; it no longer VOIDs the arm. (2) The restating opener is measured by a newly calibrated metric (TO). (3) Two guards are added. Bars LB1-LB4 and guards LG5-LG6 are unchanged. Design only: no model call, no key read.
- Mandate: user 2026-10-21, "handle the live answer-first first". Pipeline S5 stays FAIL and is untouched. holdout40 is never used.
- Why VOID (facts, counts only): af-L1 chain C18, item RH14 (2.2 s clip, roster HARD, a follow-up). It produced 1 outputTx of 11 chars (2 words) and a generationComplete + turnComplete, all 767 ms BEFORE clipEnd. After clipEnd it produced 0 words; `noOutput` came at 60 s and the session closed normally (code 1000). run-app (L261-262) marked the session `complete:false`; score-live.mjs L77-79 refused the arm. af-B0: 31/31 sessions complete.
- Design input from the VOID data, disclosed: the existing classifier reads RH14-L1 as EASY with its first word at −767 ms. No bar quantity of either VOID run was computed.

## 1. The run (exact)
| Step | Command / rule | Refuses unless |
|---|---|---|
| Inputs | `OV\af\live\app-system.B0.txt` sha256 a4fa029cb80e…, `app-system.L1.txt` 50bc75ba3718… (GATES §2), live40 (47 items, 31 chains), `et-relcheck\run-app.mjs` sha12 4359bb7e8824 UNCHANGED | shas equal |
| Dry run | `node run-app.mjs --dry --level bare --system-file <B0> --name af-dryr2`, then the same with `<L1>` and `--name af-dryr2L` | each: exit 0; 31 sessions, 47 played; `systemSha12` = a4fa029cb80e (af-dryr2) and 50bc75ba3718 (af-dryr2L) |
| Live | `OV\af\live-r2\chain-r2.mjs` = `af\live\chain.mjs` (sha12 1f5801361b71) plus: (a) names af-B0r2 / af-L1r2; (b) its logs, pids and consoles go to `live-r2\`; (c) the system files stay `af\live\app-system.{B0,L1}.txt`; (d) it refuses before spawning if any `et-relcheck\runs\af-*r2.*` exists. Back to back; L1 starts only if B0 exits 0. Its sha12 is recorded and it joins the Opus review (§4) | `et-relcheck\runs\af-*r2.*` do not exist (run-app overwrites silently) |
| Copy | byte copies to `OV\af\live-r2\runs\`; sha12 of all 4 files recorded | copies byte-identical |
- Run conditions: a quiet machine (no other audio), and no other Live session running.
- Retries. run-app keeps its one existing retry: a chain whose session closes abnormally (code ≠ 1000, a connect error, or no setup within 10 s) before it is complete is re-asked once. The failed attempt stays in the file as `<id>~a1`, and every retried chain is reported. An EARLY-END or a silent turn closes normally, so it is never retried. No arm is re-run to replace a model silence.

## 2. EARLY-END and integrity
- **EARLY-END (model behaviour):** an item with ≥ 1 turnComplete before its clipEnd (with or without pre-clipEnd text) and 0 outputTx after its clipEnd.
- **Routing:** the item keeps the registered classifier's class (bundle-1 `classify.mjs`, which already reads pre-clipEnd text at negative t). So an EARLY-END on a HARD item that the classifier reads as EASY counts in LG6. That is why it is not reclassified NONE: NONE would have removed RH14 from LG6, in the arm's favour.
- **Quality:** an EARLY-END whose class is EASY or NONE is "not answered". It is not sent to the graders. It counts as not acceptable and not wrong.
  - It enters S when the other arm's row qualifies, so it costs LB2.
  - LB3 excludes it pairwise (it has no answer length).
  - LB4 uses start = +∞ for it, the slowest value.
- **EARLY-END with class HARD:** a routing outcome (the pipeline answers). It is outside S, like any HARD row. It still counts in LG7.
- **A silent turn (NONE, no early turn):** the registered rule is unchanged. It is reported and outside S.
- **Still VOID (infrastructure / integrity):**
  - dry run; model ≠ gemini-3.8-live; level ≠ bare;
  - run `systemSha12` ≠ a4fa029cb80e (B0) or 50bc75ba3718 (L1);
  - chains ≠ 31; any of the 47 items not played;
  - a chain whose LAST session is abnormal AND incomplete (`abnormal: true` and `complete: false`), i.e. still so after the one retry (the run-app L271 retry condition): code ≠ 1000, connect failed, or setup timeout;
  - a calibration or known-answer failure;
  - an unclean grader launch record.
- **If VOID:** stop and report. A third run needs the user's go.
- **Base rate, for reading LG7:** 1 EARLY-END in 94 turns of the VOID pair (L1 1, B0 0).

## 3. Restating metric TO (replaces RL, which failed calibration: mutant A 88.1%)
- **Definition:** TO(q, text) = `restating(q, text).b` of `af\bench\rl.mjs` (sha12 b682850c731e), unchanged code. It is true when the first sentence's first token is "to", the second token is not a stopword, and that second token occurs in the question. This is the user's shape ("To undo …, you can …").
  - Text = the decider text of an EASY-routed answer.
  - q = the live40 roster text.
- **Why rule (a) is dropped:** RL's misses came from ungrammatical mutant-A strings ("To a mutex, you can …"). Rule (a) also flags definitional openers (spike reading). TO targets only the complaint.
- **Gate G-TO** (`OV\af\live-r2\cal-to.mjs`, stored files only; prints ids and counts). All must hold BEFORE the dry run:
| # | Case | Pass |
|---|---|---|
| K1/K2 | git pair from cal-rl (restating / direct) | TO true / false |
| K3 | user's real case: b1-final `interview60.answers.router-live.json` (sha12 59485e1b45cb) entry [17] = RE18 | TO true |
| K4 | spike-live runs B0-r1 (67f8e293ad6d), T-r1, B0-r2, T-r2 (shas recorded), every EASY-routed decider text | flags = exactly {B0-r1:RE18} (to-count.mjs saw 1 literal opener in 4 passes) |
| K5 | mutant T on the 126 b1t answers: strip the leading wh/aux run (rl.mjs LEAD) and then one pronoun in {i, you, we}; text = "To " + rest + ", you can " + answer. Eligible when the mutant's token 2 is not a stopword | eligible ≥ 30 rows; recall ≥ 95% |
| K6 | false-positive scan, 126 unmutated b1t answers | ≤ 2 flags, each hand-checked as a real "To <verb>" restatement by a fresh Opus session, not the author (the script prints ids only); 1 hand-rejected flag = FAIL |
| K7 | break test: the `f[0] === 'to'` test forced false | K1, K3 and K4 print FAIL |
- K5 is a near-mechanical check of the tokenizer and first-sentence path. K3, K4 and K6 are the discriminating cases.
- If G-TO fails, no Live call is made, and the change needs a new amendment.
- **Bar or reported:**
  - TO counts are REPORTED for both arms, over S and over all EASY-routed answers.
  - **Guard LG8 (controller ruling, rev 2, before any data):** L1 TO count ≤ B0 TO count + 1 over each arm's graded EASY-routed answers (the same tolerance as LG7). A miss is FAIL. It adds a way to fail and loosens nothing.
  - TO is not a PASS bar. Its base rate (below) cannot show a reduction.
- **Continuity (never read for the verdict):** the literal `/^to\s+[a-z]+/` count is reported. The spike-share metric and RL are not reported (uncalibrated; ruling 2026-10-20 23:10).

## 4. Scorer changes (copies in `OV\af\live-r2\`; originals af\live\score-live.mjs 7e350c40ecc1, bars-live.mjs 4acfb62fc4b8 untouched)
| Id | File · function | Change |
|---|---|---|
| C1 | score-live.mjs · new `integrityProblems(run, arm)` (replaces L73-81) | §2 VOID list. A normal-close incomplete session is NOT a problem; its ids are listed. |
| C2 | score-live.mjs · new `earlyEnd(run, id)`; `armRows` row gains `early` | §2 definition; start = +∞ for early rows of class EASY or NONE |
| C3 | bars-live.mjs · `scoredSet`, `liveBars` | qualify(row) = class EASY and not early, OR (early and class ≠ HARD). S = roster-EASY ids that qualify in both arms. Early rows are not acceptable, not wrong and not "missing" (LB1). LB3 is taken over S minus early pairs. LB4 gives +∞ to early rows. **LG7:** L1 EARLY-END (all 47) ≤ B0 EARLY-END + 1. **LG8:** as §3. |
| C4 | score-live.mjs · `--export`, `tally`, names | export skips early rows; tally adds TO, EARLY-END ids and retried chains, and removes RLall, RLS, spikeRestateS from `tally`; names af-B0r2/af-L1r2 |
- Known-answer tests: `cal-live-r2.mjs`, a copy of cal-live.mjs. Its 15 existing checks must still pass.
- On the VOID pair (KA1, KA4, KA9 and any other check reading it), cal-live-r2 prints only refusals, early ids and export ids; never `liveBars`, `tally` or `--rows` output.
- Each test labelled F→P must FAIL on the old copies and PASS on the new ones:
| Test | Input | Old → New |
|---|---|---|
| KA1 F→P | VOID af-L1 (0e15857ace6b) | refuses "C18" → 0 problems |
| KA2 R | KA1 with C18's last session `abnormal: true` | refuses → refuses |
| KA3 F→P | VOID af-B0 with its systemSha12 replaced by L1's | accepted → refuses |
| KA4 F→P | VOID pair (94 rows) | no `early` field → early = exactly {L1:RH14} |
| KA5 F→P | synthetic: roster-EASY id early in L1, B0 EASY acceptable | id outside S → in S, L1 not acceptable |
| KA6 F→P | synthetic early rows with EARLY-END count B0 0 / L1 2, then L1 1 | no LG7 → FAIL, then PASS |
| KA7 F→P | synthetic TO counts B0 0 / L1 2, then 0 / 1 | no LG8 → FAIL, then PASS |
| KA8 F→P | synthetic S with an early row: LB4 median and LB3 n | start null → NaN → +∞ ranked last; LB3 n excludes the pair |
| KA9 F→P | VOID af-L1 `--export` dry (temp dir) | RH14 exported → not exported |
| KA10 F→P | synthetic item: 1 turnComplete before clipEnd with NO outputTx at all, 0 outputTx after | no `early` field → early true |
- Order before any Live call: G-TO PASS → cal-live-r2 PASS → Opus review of the C1-C4 diff, chain-r2.mjs (its sha12), cal-to.mjs and cal-live-r2.mjs against this amendment → both dry runs.

## 5. Grading (unchanged pair)
- Graders: 2 graders pinned to `claude-opus-5-5` with `--setting-sources project,local`, blind. One file `pairs.blind-1.json` (≤ 40 answers, both arms, seeded shuffle) = 2 sessions.
- Launcher: a byte copy of `OV\af\live\grade\launch-grader-b1.mjs` (be54e05428c9) plus `b1-grader-dispatch.txt` (adf1458dd947), in `live-r2\grade\`, so ROOT = live-r2. N_FILES 1, cap 2, `BENCH_MAX_SESSIONS` unset.
- "Probes first": this launcher has no probe sessions (the cap is 2). Its gate is the first-launch gate: blind-1.g1 runs alone, its record must be clean, and only then g2. `C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\followup-turn\R\check-grader-memory.mjs` (sha12 119ea78a433b) must report memory ABSENT for both sessions.
- `get_usage` runs before grading.

## 6. Verdict (plan §5, first match wins)
- **VOID:** §2's list.
- **FAIL:** LB1, LB2 or LB4 misses, or any guard misses (LG5, LG6, LG7 or LG8).
- **INCONCLUSIVE:** only LB3 misses.
- **PASS:** L1 goes to the smoke test, then a watched flight. A PASS means no loss in quality or latency; it does not show that the restating opener is fixed (TO cannot show a reduction at this n).
- How EARLY-END enters: through LB2 (not acceptable inside S), LB4 (+∞), LG6 (by its class) and LG7. It never VOIDs.
- No re-tolerance after data and no second wording on this data. Pass record + INDEX name `claude-opus-5-5` and `--setting-sources project,local`.

## 7. Power and caveats
- n(S) ≤ 20, 1 rep per arm, run in order, not interleaved: window drift is a confound. LB2's −2 is a 10% loss allowance.
- LG6 catches only gross shifts: B0 alone drifted 2 → 6 of 27 HARD→EASY in the spike.
- TO base rate: 1 literal opener in 73 Live EASY answers (spike, 4 passes) and 1 in 19 (b1-final). So B0 should show about 0.3-1 over ≤ 20 answers.
  - LG8 can falsify L1 (more openers) but cannot show a reduction.
  - LG8's two counts use different denominators (each arm's own EASY-routed set). At equal rates (Poisson λ 0.3-1 per arm) the strict form L1 ≤ B0 would fail L1 by chance about 20-35%; the +1 form about 3-13%.
  - Demonstrating the effect needs a how-to item set: a separate future registration, not live40.
- LG7's +1 allows a single noise event. Disclosed: it was set knowing the VOID pair differed by exactly 1; a guard only adds ways to fail.
- An EARLY-END is never wrong, so LB1 cannot see it; its ids are printed beside LB1.
- The words bar may FAIL: the spike measured Live at 27-33 words in every run.

## 8. Cost
- Gemini: 3.8 Live, 94 turns, about 1 h wall (the VOID pair took 58 min). The dry run makes no network call. 0 Flash or lite calls.
- Claude:
  - 2 grader sessions: about 0.4-1% weekly.
  - Opus review plus Sonnet tooling: about 0.5-1%.

Not shown:
- Whether the app's arbiter attaches a pre-question Live turn to the next question is not verified: routerArbiter.ts:226 can take a first word that comes before dispatch.
- The cause of EARLY-END is unknown: VAD on a 2.2 s clip, or the instruction.
- TO misses purpose clauses whose verb is not in the question.
- Context is a stand-in, the audio is TTS clips, and there is 1 rep.
- Typed chat and the pipeline path are not measured.

## 9. Implementation tasks (Sonnet implementer, test first)
Rules: work only in `OV\af\live-r2\`; the originals in `af\live\` and `et-relcheck\` stay untouched (record their sha12 before and after). No Live call, no key read, no grader. Print ids and counts only: never question or answer text. Each task writes its failing test first, runs it against the OLD copy and records the FAIL, then changes the code and records the PASS.

| # | File in `OV\af\live-r2\` | Made from | Change |
|---|---|---|---|
| T1 | `score-live.mjs` | byte copy of `af\live\score-live.mjs` (7e350c40ecc1) | C1, C2, C4; reads af-B0r2/af-L1r2; `SP`-relative imports still resolve from the new folder |
| T2 | `bars-live.mjs` | byte copy of `af\live\bars-live.mjs` (4acfb62fc4b8) | C3: `scoredSet` qualify rule, LB1 "missing" excludes early, LB3 over S minus early pairs, LB4 +∞, LG7, LG8 (+1) |
| T3 | `cal-live-r2.mjs` | byte copy of `af\live\cal-live.mjs` (9491c73c39a0) | imports the T1/T2 copies (switchable to the old copies by a flag, for the fail-before runs); adds KA1-KA10; VOID-pair output limited per §4 |
| T4 | `cal-to.mjs` | new | gate G-TO, K1-K7 (§3); imports `af\bench\rl.mjs` (b682850c731e) unchanged; prints ids and counts |
| T5 | `chain-r2.mjs` | `af\live\chain.mjs` (1f5801361b71) | (a)-(d) of §1; a test runs its refuse-if-exists check against a temp dummy `af-dummyr2.json` file via an injectable runs dir, and spawns nothing |
| T6 | `grade\launch-grader-b1.mjs`, `grade\b1-grader-dispatch.txt` | byte copies (be54e05428c9, adf1458dd947) | none (ROOT resolves to live-r2); sha12 equality checked |

KA expectations (old = the `af\live` copies, new = T1/T2):
| Test | Old copies | New copies |
|---|---|---|
| KA1 | FAIL: refuses "C18" | PASS: 0 problems, C18 listed as normal-close incomplete |
| KA2 (R) | refuses | refuses (abnormal + incomplete last session) |
| KA3 | FAIL: accepted | PASS: refuses on systemSha12 |
| KA4 | FAIL: no `early` field | PASS: early = exactly {L1:RH14}, B0 none |
| KA5 | FAIL: id outside S | PASS: id in S, L1 not acceptable, not wrong |
| KA6 | FAIL: no LG7 | PASS: 0/2 → LG7 FAIL; 0/1 → LG7 PASS |
| KA7 | FAIL: no LG8 | PASS: 0/2 → LG8 FAIL; 0/1 → LG8 PASS |
| KA8 | FAIL: start null → NaN median, LB3 n includes the pair | PASS: +∞ ranked last; LB3 n excludes the pair |
| KA9 | FAIL: RH14 exported | PASS: RH14 not exported (temp dir, then deleted) |
| KA10 | FAIL: no `early` field | PASS: early true |
| 15 existing | PASS | PASS |
| `tally` keys | RLall, RLS, spikeRestateS present | absent; TO, EARLY-END ids, retried chains present (checked on synthetic rows only) |

G-TO (T4) has no old version: K1-K6 must PASS; K7 (the `f[0] === 'to'` test forced false, via a patched temp copy of rl.mjs) must print FAIL on K1, K3 and K4. K6's flags go to the fresh Opus session as ids.

Done when: T1-T6 exist with recorded sha12; cal-to.mjs and cal-live-r2.mjs exit 0 with every line above as stated; the fail-before outputs are saved beside them; then the Opus review of §4 runs.
