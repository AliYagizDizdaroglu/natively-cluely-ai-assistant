# A8 replay lab tools — brief for the implementer (Sonnet, test-first). NO model calls.

## Where this fits
Natively interview assistant. Flight-eq's amendment A8 registers a replay that tests one added "framing" line in the
earlier-question block: three arms (N no block, B block as flown, F block + framing) on captured prompts, front leg
3.5-lite HIGH x 8 reps, back leg 3.1-lite LOW x 3 reps, blind Opus grading, bars R1–R4. You build the lab tools the
sitting needs and calibrate every one on known answers. The sitting itself (real Gemini calls, real graders) is NOT
yours: you never call Gemini or launch a grader.

## Requirements — read first, in this precedence (later files override earlier ones where they say so)
All under `L = C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp`, `E = L\flight-eq`:
1. `E\PREREGISTER-flight-eq.md` — definitions (consensus-acceptable/wrong/off-topic, holes, graders) only as A8 cites them.
2. `E\AMENDMENT-A8.md` — A8.1 (FRAMING text + sha pin), A8.2 (material, arms, builder checks, runner, grading, T/S′/S),
   A8.3 (bars, ladder, k1–k6), A8.5 (quota, hard stop).
3. `E\AMENDMENT-A8.rev1.md` — 8 front reps (432 + 48 retries = cap 480 on 3.5-lite; back 108 + 22 = cap 130), R1 per
   cell, prices, F6, k7–k10, same-day fill, ladder changes.
4. `E\AMENDMENT-A8.rev2.md` — R1–R4 as formulas on each bar's own complete-pair n, k11–k14, quota start read / re-reads /
   429 = hole / back-leg start condition, guard calibrations.
5. `E\A8-REV2-CHECK.md` findings 2 and 3, which the next revision adopts and you build in now:
   (a) the runner makes no call later than 120 s before the next 10:00 local reset (06:58 UTC); a call it cannot start
   in time is a hole; (b) the start guard reads `used31 <= 370` from LEDGER-SUMMARY (its `used31` already includes
   `extra`; do not add extra twice).

## Tools to build (all in `E\A8\`, Node ESM `.mjs`, matching the style of `L\followup-turn\R\scripts\*.mjs`)
- `a8-build.mjs` — A8.2's builder: all 18 entries, N/B/F user turns, every refusal A8.2 lists, its known answers
  (18 real entries pass; one-char FRAMING mutation refused; FRAMING twice refused; eq entry with block removed refused);
  writes `MANIFEST.txt` (per entry N/B/F user sha256, F-block sha256 and chars). Prints counts and shas only.
  Reuse `splitEarlierQuestion`/`insertBlock` from MAIN's `electron/test/golden/earlierQuestionArm.mjs` (read-only import).
- `a8-run.mjs` — `followup-turn-run.mjs` with the third arm, permutation rotation by (entryIndex + rep) mod 6, equal
  pauses, filter chain from MAIN's built dist (print its sha; identical for all arms), record fields per A8.2; caps
  480/130; quota start guard (rev2 A8r2.5 list, refuses with `GUARD FAILED: quota`; reads
  `L\quota-ledger-today.mjs --extra-requests <n>` output); mid-sitting re-reads after the front leg's last call and
  before the back leg's first call; back-leg start condition; 429/RESOURCE_EXHAUSTED = hole + stop that model for the
  day; hard stop 06:58 UTC; the user's go string and its time recorded in the run log (`--go "<text>"` required, else
  refuse). A `--dry` mode with an injected stub model (no network) for all tests. Never print prompt or answer text.
- `a8-blind.mjs` — `followup-turn-blind.mjs` adapted: seed `blind:a8:<source>:<id>`, file grouping per A8.2 (12 roster
  files of 24 = front-8-rep share + back-3-rep share as the arms/reps now count — recompute from rev1's 8 reps and state
  the counts; D entries grouped as A8.2 says, recomputed), questionForGrader = follow-up WITH parent.
- `a8-decide.mjs` — ladder + R1–R4 exactly as rev2 formulas; prints every clause, each n and each computed line; known
  answers k1–k14 printed to `a8-decide.cal.txt`. Where a k-case needs real verdicts (k1 uses the flight's G-sitting
  verdicts), locate them under `E` (RESULT-flight-eq / G-sitting files); if one cannot be found, say so — do not invent.
- `falsefail-a8.mjs` — recomputes R1's / R3's / R4's false-fail prices exactly from `L\followup-turn\...\RESULT-front-back.txt`
  (find it) as rev1 states, prints them beside the registered figures.
- `instruments.sha256.txt` — sha256 of every tool above, written last.

## Process
1. Each tool: write its known-answer / calibration cases first, run them against a stub that must fail, quote the
   failure line; then implement; then pass. Mutation-check the guard and a8-decide: break one clause, watch a known
   case fail, restore.
2. Guard calibrations from rev2, all on stub ledgers / stub trees: `used35=1` FAILED; `extra=unset` FAILED;
   `complete=no` FAILED; `used31=371` FAILED; clean day OK; a hard-stop case (now = 06:57:30 UTC) refuses the call.
3. `a8-build.mjs` runs for real (reads captured prompt files, writes MANIFEST.txt — no model call). `a8-run.mjs --dry`
   runs end-to-end with the stub model over all 18 entries x arms x reps and shows counts 432 / 108, permutation
   coverage, and that a stubbed 429 turns the rest of that leg into holes.
4. Write `E\A8\REPORT-tools.md`: DONE / DONE_WITH_CONCERNS / BLOCKED; each tool, its cases, fail-before lines,
   mutation results; any place A8/rev1/rev2 was ambiguous and how you read it; anything not built.

## Rules
- Write only under `E\A8\`. Read MAIN (`C:\Users\sotka\OneDrive\Masaüstü\natively-cluely-ai-assistant`) and `L` freely;
  never modify them. No git operations in MAIN.
- NEVER call Gemini or any model API; never launch `claude`; never read `.env` or credentials; never pass a key.
- Never print, copy into reports, or log captured prompt/question/answer text: ids, counts, shas only.
- No subagents. Paths contain `Masaüstü`: on PowerShell save scripts with a BOM; prefer Node for file work.
- Reply with only: status, one-line test summary, concerns.
