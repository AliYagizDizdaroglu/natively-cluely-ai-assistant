# A8 lab tools — independent review (Opus, fresh), 2026-10-29

**Verdict: READY WITH FIXES.** No finding makes the tools compute a bar wrongly or call a model outside the registered
model/level. Three IMPORTANT gaps sit between the code and the registration: quota accounting after a crash-resume, a
filter chain that is not pinned, and the "second VOID/INCOMPLETE parks" rule, which no tool enforces or tests. All three
should be closed before the sitting's first call. Counts: **0 BLOCKING, 5 IMPORTANT, 8 MINOR.**

Reviewed against: PREREGISTER §2 (definitions), A8, A8.rev1, A8.rev2, A8.rev3, BRIEF-tools.md, REPORT-tools.md.
Tool shas as reviewed = `instruments.sha256.txt` (all 14 tool/cal files and MANIFEST.txt re-hashed: identical).
`a8-build.mjs --check` → MANIFEST MATCHES (`4aa52947d941`).

Re-run by the reviewer. The cal files and the mutation harness were read first: they make no network call (the stub fetch is the only fetch, and the ledger runs on stub trees):
- a8-build.cal 16 ok / 0 FAIL; a8-run.cal 47 ok / 0 FAIL; a8-decide.cal 68 ok / 0 FAIL; a8-blind.cal 22 ok / 0 FAIL;
  falsefail-a8.cal 15 ok / 0 FAIL; falsefail-a8.out.txt: 25/25 registered figures MATCH.
- a8-mutate.mjs: `SUMMARY 37 killed, 1 redundant-by-design, 0 survived, 0 not restored, of 38 mutants`. Every tool file
  hashes the same afterwards. No mutant targets the priorBad clause (I3).

## What is right (verified, so it is not re-checked)

- Models and levels: front `gemini-3.5-flash-lite` / `HIGH`, back `gemini-3.1-flash-lite` / `LOW` (a8-common.mjs:56–57),
  sent as `thinkingConfig.thinkingLevel` by the registered `gemini.mjs` (l. 36). Temperature 0.4, the same as the
  registered runner.
- The key is read in-process after every guard (a8-run.mjs:150–156). It goes only in the `x-goog-api-key` header
  (gemini.mjs:55) and never in the URL (gemini.mjs:35). No log line prints it. Dry mode never reads the key (cal case).
- Caps 480/130 count every attempt, retries and drop-retries included (a8-run.mjs:187–188); the always-503 cal stops at
  exactly 480/130.
- The start guard follows rev2 + rev3 exactly (a8-run.mjs:46–57): used35=0, extra='0', complete=yes,
  used31 ≤ 370 (extra not added twice), and no foreign file in section 2. It is calibrated through the REAL
  quota-ledger-today.mjs on stub trees (run.cal 199–210). Its section-2 regex matches the ledger's print format
  (quota-ledger-today.mjs:131). The ledger is read 3 times (start, after front, before back). A rise is logged and
  does not void. The back-leg condition is `500 − used31 − own 3.1 calls ≥ 130` (a8-run.mjs:259–267).
- A 429 makes a hole and stops that model for the day (a8-run.mjs:185, 192). After a 429 the fill does not run (l. 227).
- The hard stop is 06:58Z, and a call is refused when now + 120 s ≥ it (a8-common.mjs:82, a8-run.mjs:30). It is checked
  before every attempt, and unstarted slots become holes.
- `--go` is required (l. 115). The rotation is PERMS[(i + rep) mod 6], with 6 orders once and 2 twice per entry, and
  first position 48/48/48. Every call is followed by the same pause. The filter chain is one instance whose sha is on
  every record, with stripCueBlock innermost as interview60.answers.mjs:201.
- Records carry the registered fields, the builder run id and the filter sha. The raw stream and the prompt are not
  stored, and nothing prints prompt or answer text.
- a8-decide formulas: r3 = −ceil(n/13) / −ceil(2n/13), r4 = ceil(n/5) / max(floor(n/20), ceil(n/21)), R2 ≥ +4 FAIL at
  any n (a8-decide.mjs:28–33). R1 is per cell with no netting; nominal cells are 104/40/27/9. The ladder runs FAIL > VOID
  > INCOMPLETE > INCONCLUSIVE > PASS (l. 90–94). Consensus means both graders, and empty prose without transientError
  is 0/0/0 (l. 18–25). These match PREREGISTER §2 l. 102–104 and §4 l. 284–285. k1 reproduces RESULT's per-item
  table (+2/+3/+2, −4).
- a8-build performs every A8.2 refusal and all 4 registered known answers, plus 3 more refusals.
- a8-blind matches A8.2/rev1:
  - 18 files: 12 of 33 and 6 of 24, 540 answers.
  - The seed is `blind:a8:<source>:<id>`.
  - Each file holds all arms and reps of one entry.
  - A D entry is graded against its TRUE parent.
  - F14c chain check (mutated chain refused).
  - It refuses without an OK precheck on these exact records.

## IMPORTANT

**I1. A crash-resume resets the quota caps, which can break "the runner stops calling a model at its cap (480/130)".**
`attempts` is re-initialised to 0 on every invocation (a8-run.mjs:170), and no record stores the attempts it took.
Suppose a crash comes after ~400 front attempts. `--crash-resume` then gets a fresh 480, so the day's total can pass
500 and hit a 429, or eat the 20-call margin that rev2 A8r2.5 keeps for invisible requests. The back-leg condition
undercounts in the same way (l. 261 uses only this process's 3.1 attempts).
*Fix:* persist per-model attempt counts (e.g. `attempts.json` written after each attempt, or an `attempts` field on each
record including the retry count), and seed `attempts` from it on `--crash-resume`. Add a cal case: resume after N
attempts → the cap leaves exactly 480 − N.

**I2. The filter chain is not pinned. A8.2 says "loaded from MAIN's dist at the A8 commit"; the tool loads whatever the
live dist holds.**
`FILTER_JS` is MAIN's live `dist-electron/.../verbalStreamFilter.js` (a8-common.mjs:15). The runner prints its sha but
checks it against nothing (a8-run.mjs:131–132). The registered runner it adapts refused unless the snapshot sha was a
pinned value (`followup-turn-run.mjs` l. 55–57, `FILTER_SHA12`), so this is a regression. Other sessions rebuild MAIN's
dist (memory: "Build captures concurrent edits"). The implementer could not tie `eea487cc…` to a commit (REPORT concern
3). `DIST_LABEL` (a8-build.mjs:24) reads the same live dist.
*Fix:* copy the dist's `verbalStreamFilter.js` and `earlierQuestion.js` into a dated snapshot folder, as the
`dist-snapshots/` pattern does. Pin both shas in a8-common. Make the runner and builder refuse on a mismatch. Record
which commit built the snapshot: verify read-only that `verbalStreamFilter.ts` is byte-equal at 347fcd42 / 8e82d225 and
in the working tree that produced the dist, and add the snapshot to instruments.sha256.txt.

**I3. "A second VOID or INCOMPLETE, of any kind, in any sitting = PARKED" (rev1 A8r.4 F2c) is enforced by no tool, and
k9's "second VOID" case is not a real test.**
- `--precheck` prints VOID/INCOMPLETE but never the consequence: one whole-sitting re-run, or PARKED (a8-decide.mjs:276–288).
- The only code holding the rule is `decide()`'s `priorBad` (l. 89), which the CLI always reaches with
  `verdictOpened: true` (l. 297). In practice `priorBad` is dead: the CLI path parks every VOID/INCOMPLETE anyway.
- k9b (a8-decide.cal.mjs:105–107) runs with `verdictOpened: true` (CTX l. 26). It would read PARKED even with the
  priorBad clause deleted, and no mutant targets it.

So the place where the rule actually bites (a second precheck VOID, before any verdict) depends on the operator's memory.
*Fix:* have `--precheck` read a sitting history file (e.g. `E\A8\SITTINGS.json`: one line per sitting with its
precheck status). When a prior VOID/INCOMPLETE exists, print "PARKED (second VOID/INCOMPLETE, F2c)"; otherwise print
"the ONE whole-sitting re-run". Change k9b to `verdictOpened:false, priorBad:1 → PARKED`, add a mutant that drops
`priorBad >= 1`, and watch it die.

**I4. The runner does not print the amendment shas that rev1 F14d requires.**
Rev1 A8r.7 F14d says A8.md, A8-RECHECK.md, A8.rev1 and USER-RULING-A8.txt are committed before any replay call, "their
shas are printed by the runner". By extension this covers rev2, rev3 and their checks. a8-run.mjs prints none of them,
and nothing checks the commit (grep: no AMENDMENT/RULING in a8-run.mjs).
*Fix:* at launch, before the quota read, hash and log every A8 document (A8, A8-RECHECK, rev1–rev3, their RECHECK/CHECK
files, USER-RULING-A8.txt). Optionally refuse unless `git -C MAIN cat-file -e <branch>:electron/test/golden/passes/<name>`
finds each one (read-only).

**I5. Grader-slot validity rests on a hand-written `slots.json` that no tool produces (REPORT ambiguity 7).**
`checkSlots` (a8-decide.mjs:213–223) trusts `model`, `memory` and `audit` fields that an operator types. The registration
requires the transcript model to be `claude-opus-5-5`, memory ABSENT per `check-grader-memory.mjs`, and an audit clean
under `audit-graders.mjs`. Those three facts would be copied by hand into the file that gates every bar. The slot format
also cannot express replacements: `find` takes the first record per slot (l. 216), and the "at most two replacements per
slot → INCOMPLETE, no remedy" rule (rev1 A8r.4, ladder 3) is not computable.
*Fix:* add a small `a8-slots.mjs` that builds `slots.json` from the outputs of h40d-grader-models / check-grader-memory /
audit-graders, with an attempt number per slot. Have decide use the latest valid attempt, and read INCOMPLETE when a slot
has 3 invalid attempts. Calibrate it on one known-bad transcript.

## MINOR

- **M1. Hard stop double margin.** The registration says "no call later than 120 s before the reset (06:58 UTC)". The
  tool stops starting calls at 06:56:00 (now + 120 s ≥ 06:58; a8-run.mjs:30). The reading is conservative and disclosed
  (REPORT ambiguity 1). It costs ≤ 2 min of holes and matters only for a sitting that runs past ~06:56Z. No change is
  needed; name it in the result note.
- **M2. The back leg still runs after the front leg is already INCOMPLETE** (a 429 on 3.5-lite, or holes beyond the fill).
  The sitting will be re-run whole, so its 108 calls on 3.1-lite are wasted. The registration allows this. Consider
  skipping the back leg when the front's precheck-style hole count already exceeds the rule.
- **M3. A non-retryable HTTP error (400/403/404) burns all 5 attempts of every slot,** up to the cap (gemini.mjs:57 throws;
  a8-run.mjs:196 retries). A wrong model id would make 480 refused requests. Stop the leg on the first non-429 4xx.
- **M4. `--go-at` is optional** (a8-run.mjs:117), but rev2/rev3 want the go "quoted with its time". Require it on a real
  (non-dry) run.
- **M5. Separate `--leg front` / `--leg back` invocations are allowed.** They skip the "re-read after the front leg", and
  the back leg can run with no front records; the registered runner refused that (followup-turn-run.mjs, back-leg
  check). The precheck catches a cross-day split, but not a same-day back-before-front. Refuse `--leg back` unless the
  front file is complete.
- **M6. eq `heard` is the scripted question while s50m/s50l use the captured `current`** (a8-blind.mjs:47–48, REPORT
  ambiguity 5). Every arm of an entry shares it, so the paired bars are unaffected. Note it in the result note.
- **M7. The pairs files and the index carry `model: 'claude-opus-5'` (`J.JUDGE_MODEL`, interview60.judge.mjs:67)**, not
  the pinned `claude-opus-5-5` (a8-blind.mjs:71, 95). It is informational, because `launch-grader-eq.mjs --model-id` sets
  the real model. Write the pin, or drop the field, so that no merge reads the wrong id.
- **M8. Smaller points:**
  - `--precheck` skips every quota-day check when the front store is empty (`resetIso` null, a8-decide.mjs:281, 189).
  - `ownFiles` matches by basename (a8-run.mjs:55); compare full paths.
  - Line 277 of a8-run.mjs is dead (`stores.back` always exists).
  - The STOPPED-marker refusal in a8-blind (l. 61) is stricter than the registration, where a hard stop with ≤ 1 hole
    per (leg, rep) is not INCOMPLETE. State which governs.
  - The eq source's CUE_RULE presence (A8.2 table) is not asserted by the builder.

## Not shown

- No real network path was exercised: the real fetch and SSE, the real `.env` read, real pauses, and the Gemini
  free-tier **per-minute** limit. A per-minute 429 is treated as a day stop (rev2 rule). At ~1 call per ~3–6 s it may
  fire and make the sitting INCOMPLETE; that is a registration risk, not a tool defect.
- The grading seam was not exercised: launch-grader-eq.mjs `--pairs/--verdicts` against `A8/run/blind/pairs.blind-NN.json`
  and its verdict names, and `a8-decide --run` on real verdicts.
- The dist's provenance (I2) was not verified, and git in MAIN was not run.
- The record's `model` field is the requested id; the response's `modelVersion` is not captured, so a silent alias swap
  cannot be seen (as in the registered runner).
- The guard calibrations on the re-fly tree (rev2 A8r2.3/2.4) are out of these tools' scope.
- falsefail-a8 was checked for plausibility only (25/25 MATCH; the exact convolution code was not re-derived).
