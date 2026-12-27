# A8 lab tools — implementer report (Sonnet), transcribed by the controller 2026-10-29 22:46

The implementer's Write of this file was blocked by the harness; the text below is its reply, verbatim in substance.

**Status: DONE_WITH_CONCERNS.** 168 known-answer cases pass (k1–k14 all). Mutation run: 37 of 38 mutants killed, the
38th redundant by design. `falsefail-a8` reproduces all 25 registered figures. All 5 cal files failed against a stub
before the tools were written. `--dry` sitting: 432 front + 108 back records; a stubbed 429 turns the rest of that
leg into holes. No model/API call, no grader, no .env, no key, no subagent; everything under `E\A8\`.

## Results by tool
| tool | cal cases | fail-before (stub) | mutants |
|---|---|---|---|
| a8-build.mjs | 16 ok | `Error: a8-build stub: not implemented` | 4 killed, 1 redundant by design |
| a8-run.mjs | 47 ok | `Error: a8-run stub: not implemented` | 15 killed |
| a8-decide.mjs | 68 ok (k1–k14 in a8-decide.cal.txt) | `TypeError: D.consensusOf is not a function` | 11 killed |
| a8-blind.mjs | 22 ok | `Error: a8-blind stub: not implemented` | 5 killed |
| falsefail-a8.mjs | 15 ok | `Error: falsefail stub: not implemented` | 2 killed |

- Mutation record `a8-mutate.txt`: 37 killed, 1 redundant (the "remove FRAMING from F gives B" check, implied by the two
  insertBlock checks), 0 survived, 0 not restored.
- Early cal bugs: three a8-run.cal cases returned a truthy string on both branches; the mutation run exposed them
  ("cap off by one", "fill threshold > 5" survived); fixed, now killed.
- `instruments.sha256.txt`: 16 lines, written last, each marked Opus review pending.

## What each tool does
- **a8-build**: 18 entries (eq 4, s50m 7, s50l 7); source shas match A8.2 pins; builder run id `4aa52947d941`;
  MANIFEST.txt matches a fresh run; each F block = old block + 134 chars. Refusals proven: one-char FRAMING change,
  FRAMING twice, FRAMING before the parent line, eq entry with block removed, LABEL twice, bad userB.
- **a8-run**: front 432, back 108; caps 480/130 attempts (every retry counts); order `PERMS[(entryIndex+rep) mod 6]`,
  equal pauses. Guards before the first call: `--go`, MANIFEST freshness, filter chain (sha256 `eea487cc…8d68`), quota
  start read (refuses on used35>0, extra not 0 or unset, complete=no, used31>370, foreign file in ledger section 2; 7
  cases through the real quota-ledger-today.mjs on stub trees). Ledger read 3 times (start, after front, before back);
  a rise is printed and named, not void. Back leg needs `500 − used31 − own 3.1 calls ≥ 130`, else INCOMPLETE. 429 =
  hole + stop that model for the day; no same-day fill after a 429. At the hard stop every unstarted slot becomes a hole.
  `--dry` = stub fetch + stub ledger. 429 rehearsal: 3.5-lite called exactly 100 times, 333 front holes, back clean.
- **a8-blind**: 18 files: 12 roster files of 33 (front 24 + back 9) and 6 D files of 24 = 540 answers, 36 grader slots
  (rev1's 8 reps; the brief's "12 of 24" was the 5-rep figure). Seed `blind:a8:<source>:<id>`; keys in a separate
  `keyhold` folder; D entries use their true parent; F14c chain check on all three sources (mutated chain refused);
  refuses without an OK precheck on these exact records, and when verdicts or a STOPPED marker exist.
- **a8-decide**: R1–R4 as formulas on each bar's own n; ladder FAIL, VOID, INCOMPLETE, INCONCLUSIVE, PASS; `--precheck`
  built; refuses to print any bar while a grader slot is invalid. k1 on the real G-sitting verdicts: R3 Δ0 PASS, per-item
  F−N +2/+3/+2 in S and −4 in T = RESULT's table. Two integration chains pass (blind → synthetic verdicts → decide;
  both rehearsal record sets → `--precheck`: OK and INCOMPLETE).
- **falsefail-a8**: exact convolution on RESULT-front-back.txt and RESULT-flight-eq.md, D1/D3 pooled, rates clamped
  0.001/0.999; all 25 registered figures reproduce (incl. two rev1 said did not); two rounding gaps (87.4 vs 87.5,
  83.1 vs 83.2) within the 0.6-point tolerance.

## Ambiguities and readings
1. Hard stop: refuse when `now + 120 s ≥ 06:58:00Z` → last start 06:55:59Z (the brief's 06:57:30 case refuses). Costs ~2 min.
2. MAIN's earlierQuestionArm.mjs exports `withEarlierQuestion`, not `insertBlock`; used the pinned design-2 ref's
   `insertBlock` (`0459f578…`) and cross-checked every F against `withEarlierQuestion`.
3. Filter chain: all five filters from MAIN's dist, `stripCueBlock` innermost, as interview60.answers.mjs; eq carries
   the shipped cue prompt; `answerStreamed` imported unchanged.
4. entryIndex = index within the leg's own list; reps 1-based; a hole pair = (entry, rep) triple with any arm missing;
   same-day fill re-calls the whole triple.
5. eq chain = id minus `F`, checked against the timeline; eq `heard` = the scripted question (the G sitting's 80-char
   string could not be reconstructed); grader `question` the same.
6. `--run` always has a verdict open, so VOID/INCOMPLETE there parks; a first VOID at precheck time gets the one
   whole-sitting re-run.
7. `slots.json` is the implementer's format; no existing tool writes it — the grading operator must.

## Concerns
1. No Opus review yet.
2. Never exercised: real fetch / API stream (stub SSE only); real .env key read; real ledger on the live tree; real
   pauses (fake clock); real grader verdicts beyond the G-sitting files; a8-decide `--run`/`--precheck` CLIs on real output.
3. Dist commit 8e82d225 unverified by the implementer (no git in MAIN): verbalStreamFilter.js sha256
   `eea487cccef5b64859de388028cd71575162066be303f3bde4b7a6fcf2400d68` mtime 2026-10-28 20:53; earlierQuestion.js
   sha256/16 `56bfb8b11c522dd4` = the flown hour's (unframed). Controller: branch head still 8e82d225 at 22:45.
4. Slip disclosed: while inspecting the G-sitting verdict file the implementer printed ~600 chars incl. one verdict
   `reason` line (a paraphrase of an answer) into its own session only; no file or tool output; tools never load `reason`.
5. Ledger blind spots: non-hedge streams and script calls invisible; `--extra-requests 0` is operator attestation.
6. Records added after a precheck → a8-decide and a8-blind refuse until the precheck is rerun.
7. Scratch `cal-tmp-*`, `run-dry`, `run-dry429` deletable; `cal-mut/` must stay.
