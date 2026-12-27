# qt-thinking PREREG amendment A1 (to rev2, sha256 fb1d94ddb8feb508...)

Written 2026-12-15 after probe try 2 STOPPED at P0. PREREG.md stays frozen and unedited; where they differ, A1 wins.

## Why
P0 (rev2 line 127) compares the sha256 of `/props` chat_template with the sha of the raw GGUF template. b13016's `/props` returns a
re-serialized template (sha 32F281FE), so the check compares unlike strings and fails on an identical template. Evidence (LEDGER
14:20): the re-extracted GGUF template is 11,670 chars, FA5C7FB06AB489F8; the server's own errors for V-a/V-b/V-c cite lines 111/100/106,
which are the GGUF template's matching `raise_exception` calls. P0 is miscalibrated. What A1's rule proves: the served template has the
GGUF's three raise lines (100/106/111) with the same text at the same line and column. **Residual:** a template differing only outside
those lines would pass; covered by the frozen flags (no `--chat-template`, the server parses the GGUF's own string) and by P9.

## A1.1 P0, new rule (supersedes rev2 line 127, and "P0 checks it" on line 58)
Input: the error bodies of P1's V-a, V-b, V-c requests (no new request) and `gguf-template.txt`.
- **Which attempt:** P0 is decided on the V bodies of the P1 attempt that P1 is decided on (attempt 2 if P1 reran); P0 is not
  evaluated on an attempt P1 sends to rerun. The harness calls p0 after P1's final attempt (today probe.mjs calls it before P1) and
  keeps the joint early stop.
- **P1 held open:** when P1 is held open (rev2 lines 143-147), criterion (a) is not applied: a V's (a) failure is P1's held-open
  question, decided on P9; P0 decides on (b) and (c) for every V with a line:col, and on the reference hash.
- **Reference check first:** P0 hashes `gguf-template.txt` (its bytes as read); sha256 prefix != FA5C7FB06AB489F8 = FAIL (harness
  error, STOP).
- **Error text:** the client keeps each V's decoded error text in memory (never printed; today it keeps only `errMatch` booleans).
  HTTP body: `JSON.parse(body).error.message`; SSE `error:` line or `data:` with `j.error`: `j.error.message`. Probe try 3 also saves
  the three raw V bodies under records/ so P0 can be replayed.
- **Line numbering:** read `gguf-template.txt` as UTF-8, split on `\n` (no `\r`; trailing `\n`, so 228 split elements, 227 text
  lines), line L = element L-1 (1-based). Column C is 1-based: character C-1 of the line.
- **Parse** (on the decoded error message): `at line L, column C in source:` then the next line is the snippet. Strip one leading
  and one trailing `...`; split on `↵` (U+21B5, the server's newline mark); S = the last segment.
- **Per V, all three must hold:** (a) line L contains the V's trigger text: V-b `Unexpected reasoning effort` (PROBE.p1Text);
  V-a `Conflicting thinking settings: enable_thinking=false`, V-c `Conflicting thinking settings: enable_thinking=true` (p1Text plus the
  branch it was designed to hit; p1Text alone lets a V-a/V-c swap pass); (b) S is non-empty and a substring of line L; (c) character C
  of line L is `(` and the text before it ends with `raise_exception`.
- **PASS** = all three V hold. **FAIL** = any V carries a line:col and fails (a), (b) or (c) = STOP (as the harness does today).
  **unverified** = no V error carries a line:col; then rev2's fallback applies unchanged (go on; P1 held-open path, decided on P9).
  One V with line:col and others without: the ones with it decide (PASS only if every parsed V holds).
- `/props` chat_template sha256 is **recorded only** (prefix in PROBE-RESULT), never decides. Only line, column and pass/fail are
  printed; the snippet is never printed.

**Calibration (run 2026-12-15 on the real files, `a1-calib.cjs`; error fixtures = the three V lines of out/llama.err.log, not bodies
the harness received; the implementer repeats it as a C-row test, known-pass + known-fail, and adds the saved try-3 bodies):**

| Case | Cited | Result |
|---|---|---|
| Real errors (try 2) | V-a L111 C28, V-b L100 C24, V-c L106 C28 | PASS, PASS, PASS |
| Line shifted +1 / -1 | V-a 112/110, V-b 101/99, V-c 107/105 | FAIL x6 (a, b, c all false) |
| Column +1 | V-b L100 C25 | FAIL (c) |
| V-a's error read as V-b | L111 | FAIL (a) |
| V-a/V-c errors swapped | L106 / L111 | FAIL (a) both |
| Template with a different raise text (line 100 `Unsupported reasoning effort`) | V-b L100 C24 | FAIL (a, b) |
| Error text without line:col | - | unverified |
| Reference file: real `gguf-template.txt` | sha FA5C7FB0... | hash ok |
| Reference file: one-byte-edited copy (1 byte differs) | - | FAIL (STOP) |
| Fixture: V-b refused by a different raise (line 96), snippet from line 96, `(` at column 24; P1 held open | V-b L96 C24 | P0 PASS (b, c hold; (a) not applied), P1 held open (P9) |
| Same fixture, held-open flag off (unit contrast: shows (a) is the only switch) | V-b L96 C24 | FAIL (a) |

## A1.2 Run condition: reasoning preserve
llama-server b13016 logs `chat template supports preserving reasoning, it is enabled by default` (out/llama.err.log line 37):
`--reasoning-preserve` is on by default, the same as the app, which sets no `--reasoning-*` flag. No flag is added; rev2 lines 55-56
stand. The run report states this condition.

## A1.3 Environment: camera reader
NVIDIA Broadcast turns eye contact off with no camera reader, failing G4 (probe try 1). During the probe and the full run an ffmpeg
dshow reader of `Camera (NVIDIA Broadcast)` runs in the background, the same command as q4-1210 night/env.mjs `cameraStart`
(`-f dshow -rtbufsize 64M -framerate 30 -i "video=Camera (NVIDIA Broadcast)" -f null - ...`; the full argument list is the one in env.mjs), started by hand before the harness and
stopped after it. Harness code unchanged; G4 stays as written (rev2 lines 345-346).

## A1.4 Scope and data
- Nothing else in rev2 changes. Superseded: line 127 (P0 row) and the words "P0 checks it" on line 58 (now: "P0 checks it by A1.1").
  Added: the A1.1 calibration as a C-row beside C14 (line 471). Not superseded: line 58's size/sha facts, lines 55-56, 128 (P1), 136
  (P9), 143-147 (P1 stop/held-open rules, incl. the rerun, which P0 no longer pre-empts), 345-346 (G4).
- Harness work A1 needs (test-first): p0() per A1.1, the client keeping the decoded V error text, p0 moved after P1's final attempt,
  the raw V bodies saved. Nothing else in the harness changes.
- No measured data exists. Try 2 ran only Phase-0 requests before the STOP (PROBE-RESULT.json): the P13 first request (RE01, OFF-a
  body), P2 F-a..F-d, P1 V-a/b/c and the OFF-a calibration (records/: one file, P13-first/RE01.a1.json). No P3 arm block, no switch test,
  no section-6 run. Probe try 3 reruns Phase 0 from the start; try-2 records are not pooled.
