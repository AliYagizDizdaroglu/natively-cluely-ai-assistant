**Verdict: READY WITH FIXES.** F1-F14 of A8-RECHECK are resolved. Both user rulings are applied as written (MAIN `20e43a8c`, 8 reps). Two fixes are needed before any replay call: N1 (R2/R3 thresholds as formulas on the complete-pair count) and N2 (the router pin needs the user's own ruling). The other fixes are text edits.

# A8.rev1 re-check (fresh Opus, read-only, 2026-10-27)

Inputs: AMENDMENT-A8.rev1.md, AMENDMENT-A8.md, A8-RECHECK.md, USER-RULING-A8.txt, S2Q05F-DIAGNOSIS-2026-10-26.md, PREREGISTER-flight-eq.md (§1, §2, §4 rules 3–4, §5, §6). I also ran read-only `git` on MAIN's branch ref and one throwaway exact-binomial script (in /tmp). No model calls, no app, no captured text read. No existing file was edited.

## Verified as stated

- Every hash in rev1's "Hashes as read" matches on disk: A8 `d32ca341…`, A8-RECHECK `b4e93c43…`, the ruling `b7a8376a…`, the diagnosis with its CORRECTION `423ccfe1…`, the registration `9ca3149b…`. RESULT is `e71fc8a0…`.
- MAIN `fix/coding-style-suffix-all-gemini` HEAD = `20e43a8c0eee632f20978ecc29d020db12a7cf4b` (committed 2026-10-26 19:46 +0300; no newer commit). `56bda9eb` is an ancestor of it: 66 commits and 183 files apart. `git diff --stat` is empty for `earlierQuestion.ts`, `earlierQuestionGate.ts`, `earlierQuestionArm.mjs` and `interview60.answers.mjs`.
- The router facts check out. `eb720081` turns the router on by default; `main.ts:949` reads `routerEnabled = process.env.NATIVELY_LIVE_ROUTER !== '0'`; `main.ts:2652` logs `[Router] flag NATIVELY_LIVE_ROUTER=on|off`. So the guard's "exactly `0`" and the log line both exist.
- Counts are correct:
  - Front: 18 entries × 3 arms × 8 reps = 432.
  - Back: 12 × 3 × 3 = 108. Total 540.
  - Pairs: S′ 13 × 8 = 104, T 5 × 8 = 40, S 9 × 8 = 72, D (D1 + D3) 32, eq 32. Back: S′ 27, T 9.
  - Grading: blind files 12 × 33 + 6 × 24 = 540; 18 files × 2 graders = 36 graders.
- Every price figure reproduces exactly (binomial, iid per answer, no effect):
  - R1, 8 reps: 15.4 / 26.8 / 47.5 %. R1, 5 reps: 11.4 / 20.6 / 39.9 %.
  - R2 at +4 of 144: 2.0 / 6.8 / 17.0 %. At +3 of 144: 6.5 / 14.1 / 24.8 %. At +3 of 90: 3.0 / 8.7 / 19.3 %.
  - Combined: 23.3 / 36.9 / 59.7 % (8 reps) against 24.3 / 36.1 / 57.3 % (5 reps).
  - 95 % upper bound for 0 wrong in 252 answers: 1.18 %.
  R3 (7.5 %) and R4 were taken as stated; their per-entry rates were not re-derived here.
- Quota: 432 + 48 = 480 and 108 + 22 = 130 within 500 per model; 48 retries = 16 three-call fills.

## 1. A8-RECHECK findings

| finding | resolved? | where in rev1 |
|---|---|---|
| F1 ladder order | Yes. FAIL ranks above VOID. VOID is limited to conditions that invalidate the arms; grader problems are re-grades. k7 pins it | A8r.4 ladder 1–2, k7 |
| F2 bounded remedies | Yes: (a) re-grade only, never re-call; (b) at most one re-run of any kind, and only before any verdict is opened; (c) a second VOID or INCOMPLETE parks. It adds remedies for a missing verdicts file and a non-Opus grader, plus the pre-grading check and k8–k10 | A8r.4 |
| F3 re-fly tree | Yes in form: option (b), `20e43a8c` + the build, a tree-delta guard, every changed default named and pinned. **But the router value chosen (OFF) has no ruling from the user; see N2** | A8r.5 |
| F4 3a without S2Q05F | Yes, reported, plus the "tuned evidence" wording and the holdout40 statement | A8r.5 last paragraph |
| F5 independence | Yes: 11 distinct prompts over 3 questions; D1 and D3 pooled; the item-level spread is computed | A8r.2, A8r.3 R3, A8r.8 |
| F6 combined park | Yes: table and reading | A8r.3, A8r.8 |
| F7 verbatim ruling | Yes: file saved, sha quoted, licensing sentence present | A8r.0 |
| F8 diagnosis correction | Yes: dated CORRECTION in the note (hash matches); 0/5, 3/5, 0/5 cited | A8r.0 |
| F9 wording | Kept, with one line on why; D's F − B reported | A8r.1 |
| F10 F − N against the re-fly lines | Yes: put to the user before the build | A8r.3 |
| F11 calibration | Yes: −30 at 5 reps, −48 at 8 reps | A8r.3 R3 |
| F12 parity fixtures | Yes: `E\A8\parity\`; R and its MANIFEST re-hashed | A8r.1 |
| F13 ledger | Partly: every caller counted, 20-call margin. Calls by others DURING the sitting are not covered (N4) | A8r.6 |
| F14 a–d | Yes | A8r.7, A8r.1, A8r.2 |

## 2. User rulings

- **Re-fly code = "Today's MAIN, pinned": implemented.** Commit named: **`20e43a8c0eee`** (full sha in the hashes list). It was HEAD at 03:36 and is still HEAD. A fallback branch at that commit is used if MAIN moves; the tree-delta guard is calibrated on a stub `main.ts` commit.
- **Replay repeats = 8: implemented** on the front leg. The back leg stays at 3, and rev1 says why (the ruling names "the replay's repeats"; the front leg carries every gating bar except R1's back cells). That is a reasonable reading but an interpretation. One line is enough: "back leg 3 reps: the author's reading of ruling 2, user may override".
- "Wait until the user is back": implemented (A8r.6 When).

## 3(a). Do 8 reps lower the false-park rate? No. The reasoning is right.

- The figures reproduce exactly (above). Why it happens: for a zero-margin "F ≤ B" test, P(F > B | no effect) rises with n toward (1 − P(tie))/2. Four cells × more answers per cell gives more chances to see one extra wrong. R2/R3 gain about 10 points but R1 loses 4–8, so the total is flat.
- **Missing from rev1's reading (Minor, N6):** the extra reps are not wasted. They buy power against a real harm on R1 and R3, which is the purpose of a safety bar. Say so in one line, so the flat park rate does not read as "8 reps bought nothing".
- **No bar design keeps 8 reps, lowers the false-park rate and gives up no safety.** With a zero-margin comparison and fixed cells, any rule that parks a harmless framing less often must PASS some F > B outcome that rev1 FAILs. The levers, each with its cost:
  - Pool R1's four cells into one per leg: 24.7 % at 0.2 %, against 26.8 %. Tiny gain, and it allows netting T against S′, which A8 forbade on purpose.
  - Add a margin (F ≤ B + 1): loosens the bar by definition, against "a wrong under the block stops the flag".
  - Gate R1 on reps 1–5 only (named now, by rep index) and report reps 6–8: combined 19.7 / 31.5 / 53.9 %. Exactly as strict as the A8 bar that was reviewed, looser than rev1. A wrong in reps 6–8 would then be seen and not gate, which conflicts with registration §5 item 1's spirit.
- **Conclusion:** keep rev1's R1. If the user wants a lower park rate, the only honest knob is the R1 reps-1–5 option above, stated as a loosening relative to rev1. That is the user's call, not the author's.
- The dominant unknown is the wrong rate itself; 0 of 252 bounds it only at about 1.2 %.

## 3(b). Router pinned OFF vs "Today's MAIN"

**The case for the pin (rev1's reading):**
- §2 defines the configuration as "the shipped default plus the ONE variable".
- With the router ON, 3.8 Live answers "easy" routes, so a G follow-up routed easy gets no block. Then:
  - 3b and 4a would read Live's answer, not the block's;
  - rule 1(c) can read NOT EXERCISED, which is VOID;
  - the in-app hour stops being a test of the block alone.
- The twins (3a, 4b, 4c, 2b–2d) exist only where the pipeline captured a prompt. A Live-routed G item may leave no captured block prompt; this is not verified here.
- router-default-r1 also recorded HARD misroutes of 4/27. So router ON adds a second random variable to which G items carry the block.
- OFF keeps the flown answer path, which makes the hour comparable with the first one (3a's +3 and the per-item rows, reported only).

**The case against (the user's plausible intent):**
- "Today's MAIN" most likely means "test what I actually use": router ON since 10-18 (rev1 A8r.8 admits this).
- The literal §2 clause, applied to today's tree, also says ON: the shipped default IS on. OFF is itself a departure from "shipped default", not a neutral pin.
- **Cost of OFF:** the re-fly validates the block on a path the daily app takes only for hard, invalid or late routes. The block's real-world exposure under the router stays unmeasured until holdout40 or the default-ON step. A re-fly PASS would then be read as "the app works" when it means "the pipeline works".
- **Cost of ON:** G coverage risk (VOID or INCOMPLETE through 1(c) or 3b), and a confound in the in-app clauses.

**Verdict on 3(b):** the pin is defensible on comparability and on the "ONE variable" principle. But it is the author's choice on a point that changes what the ruling means, so it needs the user's own word (N2).

## Findings

**N1. IMPORTANT, blocking (an after-the-fact argument). R2 and R3 are stated as fixed numbers, but rev1 also says "bars are formulas on the complete-pair counts".**
- Where: A8r.3 R2 "+4", R3 "−8 / −16"; A8r.4 "bars are formulas on the complete-pair counts".
- Effect: with excluded pairs (for example S′ = 98), it is undefined whether R3 stays −8/−16 or scales, and whether R2's +4 scales. That ambiguity can be argued either way once the data is seen.
- Fix, text: "**R2: +4 FAIL at any complete-pair count (n ≤ 144 only makes it stricter). R3 on n complete S′ pairs: PASS ≥ −ceil(5n/65), FAIL ≤ −ceil(10n/65)** (n = 104: −8 / −16). R4 as written (formula). `a8-decide` prints n and the computed lines." Add a known answer: k11, n = 98 → −8 / −16 by the formula (ceil(7.54) = 8, ceil(15.08) = 16).

**N2. IMPORTANT, blocking (for the re-fly; settle it before replay calls so it cannot become a post-data choice). The router value is not ruled.**
- Where: A8r.5 table row 1 and A8r.0's "this ruling … is the written ruling F3's option (b) requires".
- Problem: the 03:10 dialog chose the tree, not the router value. F3 asked that the user rule the changed configuration in writing.
- Fix:
  - Put both readings of 3(b) to the user and save the answer verbatim in USER-RULING-A8.txt (new sha).
  - If ON: add a clause for G items routed to Live. Is a G item without a block NOT EXERCISED (VOID), INCOMPLETE, or reported? Also say which in-app answer 3b and 4a read.
  - Until the ruling: rev1 says "router pin pending the user's ruling; default OFF if no answer before the build".

**N3. MINOR. The Live-mode pin can turn into a post-data choice.**
- Where: A8r.5 row 2: "if the log does not name it, the user rules".
- Fix: read the flown hour's log now (before replay calls). If it does not name the mode, pin today's default `auto` now and report it.

**N4. IMPORTANT. There is no rule against other 3.5-lite callers DURING the sitting, and a quota close is not classified.**
- The margin is 20 calls. Since `9d5571eb`, the app's default model is 3.5-lite, so a short practice session by the user while "back" spends that margin.
- The runner caps its OWN count at 480. Calls by others can exhaust the server's 500 first, which gives 429s mid-leg.
- What rev1 says happens on a quota close: the runner stops at its own cap, and "the rest is a hole". Holes get a same-day fill within the retry budget. If they cannot be filled, the result is INCOMPLETE, then the one re-run on the next free quota day, allowed only if no verdict has been opened. A second one parks the framing.
- Gaps: rev1 does not say whether a quota-exhausted 429 counts as `transientError` (a hole) or as a model-stage invalidity. Nor does it bar others from using the quota during the sitting.
- Fix, text:
  - "From the start read to the last call, no other caller uses `gemini-3.5-flash-lite` or `gemini-3.1-flash-lite` on this key (the app is not run; the user is told). A 429/RESOURCE_EXHAUSTED is a hole. The runner re-reads the ledger before the back leg and after the front leg's last call, and prints both reads."
  - Keep A8.5's "the user confirms no other lite run" explicitly. rev1 "replaces A8.5's figures" and that clause sits in a figures bullet, so whether it still stands is ambiguous.

**N5. MINOR. Clarify how k7 and the precheck interact.**
- A precheck VOID stops the sitting before any blind file exists (k8). So k7 (an R1 breach plus a VOID in the other leg gives FAIL) can only arise when the VOID condition is found after grading.
- Fix: one line: "k7 models a VOID condition found after grading; a precheck VOID never reaches grading."
- Also say whether a precheck VOID in one leg re-runs the whole sitting or only that leg. Recommended: the whole sitting, since it is one quota day and one builder run.

**N6. MINOR. A8r.3's "Read" should state what 8 reps buy:** more power to catch a real harm on R1 and R3, at a flat false-park rate (3(a) above).

**N7. MINOR. The back leg keeps 3 reps on the author's reading.** Add the one-line note in section 2 above.

**N8. MINOR. The combined-park table assumes the bars are independent.** R1's "wrong" and R2's "off-topic" share on_topic = 0, so they are positively correlated. The true combined figure is slightly lower; say "approximately, bars treated as independent (R1/R2 overlap makes this an upper estimate)".

## 5. Can a result still be argued after the fact?

- The ladder order, the bounded remedies, re-grade-only, PARKED on a second VOID or INCOMPLETE, INCONCLUSIVE = park, the refusal to print a bar while a slot is invalid, and every clause printed: all closed.
- The remaining openings are N1 (fixed thresholds vs formulas), N2 (router value), N3 (Live mode) and N4 (the classification of a 429).

## Not shown

- R3's 7.5 % and R4's prices were not re-derived; they need per-entry rates from RESULT-front-back.txt, which I did not open.
- I did not verify whether a Live-routed G item leaves a captured prompt with the block.
- MAIN's working-tree cleanliness was not checked.
- None of the new guard calibrations was run.
