# launch-grader-b1.mjs report
Derived from SP\router-default\grade\launch-grader-rd.mjs (sha256 edfef2aa8a98...). Lines: SOURCE 252, TARGET 252. git numstat (added/removed): 26	26	"C:\\Users\\sotka\\OneDrive\\Masa\303\274st\303\274\\natively-lab\\sp\\router-default\\grade\\launch-grader-rd.mjs" => "C:\\Users\\sotka\\OneDrive\\Masa\303\274st\303\274\\natively-lab\\sp\\bundle-1\\flight\\grade\\launch-grader-b1.mjs"
sha256 of launch-grader-b1.mjs: 77beed81cfa97546d27013812bfafd04d8d855361cd0a1a0a032a53b6dd7a36c  (launcher sha12 77beed81cfa9 as printed by --plan, before nothing else changed)

## Changes (only)
- Header rewritten (derived-from note, tags, label, refusal text).
- Label b1-final defined locally (runFolderPattern copied in form; build-blind-rd.mjs no longer imported, N_FILES gone).
- Tags: blind-N branch removed from parseTag; planFor = inapp.g1, inapp.g2, high, low, captured-high; "no blind pairs file" blocker removed; messages updated.
- Dispatch default points to SP\router-default\grade\rd-grader-dispatch.txt (b1 grade folder holds no copy; template used in place, byte-identical; sha12 ad35cdef printed by dry run).
- Message prefix launch-grader-rd -> launch-grader-b1.
- Added (registration 3.5 "prints the session count"; SOURCE had no such line): before each real launch prints SESSION COUNT n launched so far (launches.jsonl + grader-cwd.launches.jsonl records), this is n+1, plan 8, gating 5.
- Outputs (grading/, verdicts/, launches.jsonl, probe logs) resolve from this file's folder (bundle-1\flight\grade), so they cannot collide with r1's files. Probe records carry the launcher sha12, so r1's probes cannot satisfy the gate.

## Calibration (dry/plan/refusal only; no model called)
RUN = ...\interview60.runs\2026-10-11T18-43-32-b1-final
a. --plan --run-dir RUN -> exit 0: exactly inapp.g1, inapp.g2, high, low, captured-high; items 46/46/31/31/42; 0 blind; "PLAN OK"; probe gate BLOCKED (no probe records, expected).
b. --plan --run-dir <scratch>\2026-10-11T18-43-32-router-default-r1 -> exit 2 REFUSED (only <stamp>-b1-final graded). Same with 'high ... --model-id' -> exit 2 REFUSED.
c. blind-1.g1 --run-dir RUN --model-id claude-opus-5-5 -> exit 2 REFUSED (not a tag).
d. high --run-dir RUN (no --model-id) -> exit 2 REFUSED (needs --model-id claude-opus-5-5).
e. high --dry-run --model-id -> exit 0; dispatch sha12 ad35cdefdd08; --setting-sources project,local present; gate BLOCKED.

## Not exercised
- The SESSION COUNT line (real-launch path only), real launch, probe gate OK path, memory-ABSENT/model/hash-binding re-reads (unchanged code, only reachable via a real claude run).
- --model-id with a non-pin value, cwdprobe dry runs, RD_CAL_FAKE stand-in run (not run; no cal file for b1).
- Not mutation-tested beyond the case flips above: the label check was shown to refuse r1's label and accept b1-final.
