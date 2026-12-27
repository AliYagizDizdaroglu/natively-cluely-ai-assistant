# Review of PREREG-A1 (fresh Opus, 2026-12-15)

**Verdict: REVISE** (two one-sentence fixes; the rule itself is sound and calibrated).

Checked: `node a1-calib.cjs .` rerun here: real V-a L111 C28, V-b L100 C24, V-c L106 C28 PASS x3; L+-1 FAIL x6; col+1 FAIL (c);
V-a read as V-b FAIL (a); V-a/V-c swap FAIL (a) x2; tplB FAIL (a, b); no line:col -> unverified. Matches the A1 table.
gguf-template.txt: 11,670 chars, no `\r`, ends in `\n` (split gives 228 elements, 227 text lines; indexing is still right).
Column math: line 111 = 8 spaces + `{{- raise_exception(`, `(` at char 28. PROBE-RESULT.json try 2: P1 pass (all `match`, HTTP), P0 fail 32F281FE.

## Blocking
1. **P0 vs P1's rerun rule (rev2 lines 143-145).** A1 says P0 uses "P1's own V-a, V-b, V-c" bodies but not which attempt. A V refused at a
   DIFFERENT raise line (e.g. line 96, `Unexpected enable_thinking`) is P1 "other-text" -> harness fix + one rerun under rev2, but under
   A1 it carries a line:col, fails (a), and STOPs on attempt 1, pre-empting the rerun A1.4 says is "not superseded". Fix, add to A1.1:
   "P0 is decided on the V bodies of the P1 attempt that P1 is decided on (attempt 2 if P1 reran); P0 is not evaluated on an attempt
   P1 sends to rerun."
2. **The reference file is not tied to FA5C7FB0.** P0's purpose (rev2 line 58) is identity with the FA5C7FB06AB489F8 template; A1 reads
   `gguf-template.txt` with no check that it IS that template. Fix, add to A1.1: "Before parsing, P0 hashes `gguf-template.txt`
   (UTF-8 bytes as read); sha256 prefix != FA5C7FB06AB489F8 = FAIL (harness error, STOP)." Add the case to the C-row
   (a one-byte-edited copy -> FAIL).

## Minor
3. **Overclaim / residual.** "the template is not different" is more than the evidence: the rule proves the served template has the
   GGUF's three raise lines at the same line and column. A template that differs only elsewhere (e.g. how effort is rendered after
   line 113) would pass. Acceptable for P0's job: frozen flags carry no `--chat-template`, the server parses the GGUF's own string, and
   P9 tests effort behaviour independently. Say so in A1 "Why": "proves positions and text of lines 100/106/111; differences elsewhere
   are a residual covered by the frozen flags and P9".
4. **Implementability.** The client keeps only `errMatch` booleans (clients.mjs:58/62/81); it must also keep the error text in memory
   (not printed). Name the decode per path: HTTP body -> `JSON.parse(text).error.message`; SSE `error:` line or `data:` with `j.error` ->
   `j.error.message`. `↵` arrives as raw UTF-8 (res.text() decodes it) or `↵` (JSON.parse decodes it); both work. Calibration used
   llama.err.log lines, not bodies the harness received; the C-row test should take its fixtures from those log lines AND probe try 3
   should save the three raw V bodies to records/ so the check can be replayed.
5. "228 lines" -> "227 lines (228 split elements; trailing `\n`)".
6. probe.mjs calls p0 at line 48 (before P1); the implementer moves it after P1's final attempt (fix 1) and keeps the joint early
   stop at line 65.

## Scope (no finding)
- Nothing beyond P0 changes the measurement; A1.2 adds no flag (log line 37 confirmed by the ledger), A1.3 is environment only, G4
  unchanged. No measured data exists (records/: one P13-first file); try 2 not pooled. No contradiction with rev2 lines 55-58, 127
  ("unverified" fallback kept), 128, 136, 345-346, or C14, once fix 1 is in.

## Re-check (revision 1) (fresh Opus, 2026-12-15)

**Verdict: REVISE** (one blocking finding, a one-sentence fix; every earlier finding is addressed).

Calibration rerun here (`node a1-calib.cjs <folder>`): real V-a L111 C28, V-b L100 C24, V-c L106 C28 PASS x3; L+-1 FAIL x6; col+1 FAIL (c);
V-a as V-b FAIL (a); V-a/V-c swap FAIL (a) x2; tplB FAIL (a, b); no line:col -> unverified; hash real ok; one-byte copy FAIL (1 byte
differs). Matches the A1 table row for row.

Earlier findings:
1. Which attempt (A1.1 "Which attempt"): addressed for the attempt-1 rerun case. See new finding R1 for the attempt-2 held-open case.
2. Reference hash (A1.1 "Reference check first" + two C-rows): addressed; calibrated.
3. Overclaim/residual (A1 "Why"): addressed.
4. Implementability (decode per path, text kept in memory unprinted, try-3 raw bodies saved, fixture provenance stated): addressed.
5. 227 lines / 228 split elements: addressed.
6. p0 after P1's final attempt, joint early stop kept: addressed.

### Blocking
R1. **P0 still pre-empts rev2's held-open path (rev2 lines 143-147), which A1.4 says is "not superseded".** Under rev2, P1 attempt 2
   refused again with other text, all three Vs HTTP errors, OFF-a and F-b 200 -> P1 is held open and decided on P9. If one of those
   Vs is refused by a DIFFERENT template raise (e.g. line 96) its error carries a line:col, P0 (a) fails on attempt 2's bodies, and A1
   says FAIL = STOP. So A1 STOPs where rev2 holds open, contradicting A1.4. That V's (b) and (c) can still hold, i.e. the evidence
   supports template identity while P0 stops the run on a P1 question. Fix, add to A1.1 after "Which attempt": "When P1 is held open
   (rev2 lines 143-147), criterion (a) is not applied: a V's (a) failure is P1's held-open question, decided on P9; P0 decides on (b)
   and (c) for every V with a line:col, and on the reference hash." Add the case to the C-row: a fixture citing a different raise line
   with a matching snippet and `(` column, P1 held open -> P0 PASS, P1 held open.

### Minor
- None new. No other contradiction with rev2 lines 55-60 (58 superseded only in "P0 checks it"), 120-150 (P0 row 127 superseded;
  P1 128, P9 136, stop rules 143-147 intact once R1 is in), or ~471 (C14 unchanged; A1 calibration added beside it).

## Re-check (revision 2) (fresh Opus, 2026-12-15)

**Verdict: FREEZE** (R1 addressed; no blocking finding; three notes for the implementer).

Calibration rerun here (`node a1-calib.cjs <folder>`, exit 0): real V-a L111 C28, V-b L100 C24, V-c L106 C28 PASS x3; L+-1 FAIL x6;
col+1 FAIL (c); V-a as V-b FAIL (a); V-a/V-c swap FAIL (a) x2; tplB FAIL (a, b); no line:col -> unverified; hash real ok; one-byte
copy FAIL (1 byte differs); held96 (V-b L96 C24, P1 held open) PASS, P1 held open; same fixture, held-open off FAIL (a). Matches the
A1 table row for row (11 rows). Template line 96 is `raise_exception('Unexpected enable_thinking ' ...`, so the fixture is a real
different raise, not a synthetic one.

R1: addressed. A1.1 "P1 held open" (A1 lines 18-19) drops (a) only when rev2 lines 143-147 hold P1 open; (b), (c) and the reference
hash still decide, so a held-open run still gets a real identity check, and a P1 question no longer STOPs at P0. A1.4 line 70
("incl. the rerun, which P0 no longer pre-empts") is now true for both the rerun and the held-open path. C-row case added and
calibrated with its contrast.

New contradictions: none. Checked against rev2 lines 55-60 (58 superseded only in "P0 checks it"; size/sha facts kept), 120-150
(127 superseded; 128 P1, 136 P9, 143-147 stop/held-open intact: P0 is evaluated only on the attempt P1 is decided on and never
decides a P1 question), ~471 (C14 unchanged; A1 calibration is a separate C-row). Within A1: "Which attempt", "P1 held open",
PASS/FAIL/unverified and A1.4 are consistent.

### Notes for the implementer (not blocking)
- A1 line 33 states FAIL as "fails (a), (b) or (c)" without the held-open qualifier; read it with line 18 (in held-open, only (b)
  and (c) count). Code it as one flag, as a1-calib.cjs does.
- A1 line 34, "unverified ... (go on; P1 held-open path, decided on P9)": P1 is held open only when rev2 lines 143-147 say so. A
  P0 "unverified" with P1 passing on text match leaves P1 PASS; it does not put P1 on the held-open path (A1.4 keeps 128/143-147).
- a1-calib.cjs prints `text=true` for the held-open case because heldOpen short-circuits (a); the C-row test should report (a) as
  "not applied" there, so a log reader does not take it as a text match.
