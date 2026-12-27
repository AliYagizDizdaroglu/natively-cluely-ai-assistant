# TOOLING-review: grade6p vs REGISTER-6paths.md rev 2a (Opus review, 2026-10-16)

**Verdict: APPROVED WITH FIXES** (two low fixes before the real build; nothing blocks the rules or the composition).

Registration sha256 re-hashed: 80fa2266...1c1151fbd (matches). No model called, no .env read, no question/answer text read beyond single-token substring checks.

## What I ran
- `node cal-6p.mjs`: **CAL PASS 96/96**, exit 0 (mutant section present; every guard reported FAIL under its mutant).
- `node build-blind-6p.mjs --dry-without-bare-r2 --out-dir <scratch>\blind --key-dir <scratch>\keyhold` (scratch, not grade6p\dry): exit 0; 187 answers, 38+38+37+37+37; per source bare-r1 16, low-r1 16, medium-r1 16, low-r2 47, medium-r2 47, Aprime 14, Aanchor 31; key sha b828615a... = the report's (deterministic); A' gate HIGH on 3.5-lite at 999b5152; REAL 48 lines = 47 turns, 18/16/13.
- Simulated the REAL 234 shuffle (order depends only on batch order + seed): 6 x 39; every file mixes all sources; anchors 4/4/2/5/7/9, A' 0/2/3/4/2/3.
- Blinding scan of the dry packets: no source/rep/model/file token in any packet (two hits were ordinary words in answers); no markdown or newlines in any source; median length 252-356 chars across sources (A/A' slightly longer, max Live 995); within-file mean position 0.36-0.56 per source (no ordering signal).

## Checked against the requirements
| Requirement | Result |
|---|---|
| Batch = 48 r1 follow-ups + 141 r2 + 14 A' + 31 anchors = 234, files <= 40 | OK (code + simulation); count asserted; compose re-checks graded (source,id) set == registered batch exactly |
| Follow-up question = parent text then own text, labelled; mains unchanged | OK (`loadItems6`), one format for all sources |
| Blinding: file names, ordering, keys, source fields | OK: pairs.6p-N, global seeded shuffle, keys k+6hex not reused from 4s, packet shape asserted, key dir refused inside packet dir |
| Launcher = launch-grader-4s | OK: diff is only header/usage text, `lib6p` import (adds the registration pin), N_FILES 6, tag/file names. argv, model, `--setting-sources project,local`, probe gate, dispatch sha, attempt limit, memory check unchanged |
| Paths P1-P6, both labels, REAL-invalid (P6 -> A/A'; P1-P5 -> ORACLE, flagged, counted) | OK (`slotFam`, `resolveRoute`) |
| EF02/EF07 n/a when routed to A/A' | OK |
| Rescue / both-miss / N2 (rescue n/a wherever the slot is A/A') | OK |
| weak = neither acceptable nor wrong; wrong = either grader 0 | OK |
| Latency N1 (answer outcomes only), error/nonanswer/silent listed; A/A' ttft separate, NOT comparable; routed items carry source latency | OK |
| N3 last window to endedMs; F2 last line per turn, missing superseded= = not superseded | OK |
| Refuses on missing data (grade, Live row, REAL route, grader, A/A' latency, verdict file, key, launches) | OK (throws naming the item); cal exercises each |
| Anchors reported per item and grader, not in tables; A/A' row once; reference row; limits | OK |
| bare-r2 gates (absent, < 120 s, unplayed, no summary entry) | OK, but see F1 |
| Calibration would fail if a rule were wrong | OK: known-answer cells + 7 mutants watched failing |

## Findings
**F1 (low): `--allow-fresh` is accepted on the real build.** It skips the 120 s gate while writing to the default grade6p\blind + keyhold. Compose's sha binding would catch a run file that changes after the build, but only by refusing after all 12 graders have run, which wastes the grading.
Fix: in build-blind-6p.mjs after the option loop: `if (FRESH_OK && (!argOf('--out-dir') || !argOf('--key-dir') || !path.relative(G6, OUT).startsWith('..'))) refuse('--allow-fresh is a calibration seam: only with --out-dir/--key-dir outside grade6p');`

**F2 (low): bare-r2's harness identity is not mechanical.** The run files carry no harness sha; the report hands the "bare-r2 code vs harness" check to the controller. A cheap mechanical proxy exists: `systemSha12` in each run's meta.
Fix: in build-blind-6p.mjs after the Live loop: `for (const f of Object.keys(FAMILIES)) if (meta[`${f}-r1`] && meta[`${f}-r2`] && meta[`${f}-r1`].systemSha12 !== meta[`${f}-r2`].systemSha12) throw new Error(`${f}: r1/r2 system prompt differs`);` and print the six systemSha12 values. The controller still checks the code diff.

**F3 (info): the superseded drop rule is dormant on the real log.** All 343 `[Router]` lines in verbal-diag.log carry `superseded=no` (none `yes`, LF endings, so no `\r` risk); RH09 turn 22 resolves by the last-line rule. The drop rule is proven only by calibration. No change; say so in the result.

**F4 (info): table groups under REAL are I.route groups** (author's reading; denominators stay equal across labels). Fix: one header line in `formatAll`: `groups EASY/HARD = I.route under both labels; REAL changes the slot, not the group`.

**F5 (info): keys are seeded from a constant in the script**, so a party with the script and the run files could rebuild the map. Same as the approved 4s; the grader's fresh cwd and tool rules are the protection. No change.

## Not checked
- The launcher was not run (not even `--plan`); equality rests on the diff above.
- liveRowsAll vs lib4s.liveRows equality on mains is the author's claim (0 mismatch), not re-run here; it's inherited and the r1 run shas are bound.
- `lastOutputTextMs` as "end" is inherited from 4s, not re-checked against the registration's "endMs".
- The real export (bare-r2 absent/in production) and compose on real verdicts: not possible yet.

## Re-review: fix round 1 (Opus, 2026-10-16, scoped)
- F1 CLOSED: build-blind-6p.mjs:22 refuses `--allow-fresh` unless both dirs are given and outside grade6p (checks OUT and KEYDIR); live probe on default dirs -> REFUSED, nothing written; cal covers one dir, inside grade6p (nothing written), both outside.
- F2 CLOSED: build-blind-6p.mjs:65-66 throws on an r1/r2 systemSha12 mismatch and prints all values (5 x 0953e9230613 in dry); cal case with a changed bare-r2 -> refused, nothing written.
- F3 CLOSED (noted in the report; carry it into the result).
- F4 CLOSED: compose-6p.mjs:142 prints the group header line.
- F5 CLOSED (no change, as reviewed).
- Re-ran: `node cal-6p.mjs` CAL PASS 100/100, exit 0; `--dry-without-bare-r2` to scratch: 187 answers, 38+38+37+37+37, key sha b828615a... (unchanged).
- Not checked: the F2 check with the real bare-r2 present; a real launcher run.

**APPROVED**
