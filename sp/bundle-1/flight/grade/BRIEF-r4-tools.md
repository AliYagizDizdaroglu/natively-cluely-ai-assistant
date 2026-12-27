# Brief: extend the b1 grading tools for the r4 sitting (label b1-final-r4)

Written 2026-11-02 21:15 TST by the controller. You are the implementer. Read this whole brief first; it is your requirements.

## Where this fits
A pre-registered checkpoint flight (b1-final, 4th sitting = "r4") flew on 2026-11-02 20:15 TST. Its grading and scoring tools only accept the labels of the first three sittings. You extend them for r4, calibrate every new rule by breaking it once, and report. You do NOT grade, score, or launch any grader.

## Authority (read these, in this order)
1. `C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\bundle-1\flight\AMENDMENT-r4-2026-10-30.md` (rev 2) — §1 "Label", "Grading tools must be extended", "Obligations before the first r4 grader" G1–G5; §2 revive-flag rule and the wrong-model VOID rule; §5 deadline.
2. `...\flight\AMENDMENT-r4-rev3-2026-11-01.md` and `...\flight\AMENDMENT-r4-rev4-2026-11-02.md` — date notes. **The dates in r4 rev 2 that name 2026-10-30 07:00 are replaced by the actual sitting: T 2026-11-02 20:15.** rev3 also names the regenerated flight launcher (its sha256 replaces the `a30d3e99…` pin if rev3 says so; otherwise take the sha the launcher block's own certutil line prints in the shared launcher log, and state which source you used).
If a tool and these files disagree, the files govern.

## Files
- Tools to extend (back each up first as `<name>.pre-r4.bak`, like the existing `.pre-r3.bak`): `...\flight\grade\launch-grader-b1.mjs`, `...\flight\grade\score-b1.mjs`.
- Calibration: `...\flight\grade\cal-score-b1.mjs` on the ASCII fixture `C:\Users\sotka\natively-fixtures\b1score-cal`. Add cases there (or in a sibling cal file if that is how the r3 changes were calibrated — follow precedent: read `launch-grader-b1.report.md`, `score-b1.report.md`, `score-b1.diff.txt`).
- The r4 run folder: `C:\Users\sotka\OneDrive\Masaüstü\natively-cluely-ai-assistant\electron\test\golden\interview60.runs\2026-11-02T17-46-22-b1-final` (the only `<stamp>-b1-final` folder stamped 2026-11-02).
- The shared launcher log: `...\interview60.runs\b1-flight.launcher.log`. r4's block starts at the line `=== LAUNCHER b1-flight start Mon 11/02/2026 20:15:01.34 commit 8e82d2251646b2e3dd2fbf22bb1831b8bfac9232 T 2026-11-02 20:15 ===` (followed by `=== TURN REVIVE 1 ===`). A VOIDed 11-01 07:00 block with the same commit precedes it — your block selection must key on `T 2026-11-02 20:15`, not on the commit alone.

## Requirements
1. **Label `b1-final-r4`** in both tools (`--label b1-final-r4`), alongside the existing three, which must behave byte-identically to today.
   - (a) accepts exactly the folder from the mapping: a `<stamp>-b1-final` folder whose stamp is on 2026-11-02 and which was created between r4's launcher start line and the next start line / end of file; zero or two candidates → refuse with a message naming the count.
   - (b) writes everything (grading dirs, verdicts, launches.jsonl, logs) under `...\flight\grade-r4\`, never `grade\`, `grade-r2\`, `grade-r3\`.
   - (c) deadline = `2026-11-03T20:59:00Z` (2026-11-03 23:59 TST) for r4 (G2), replacing the run-end+24h / reset+6h rule for r4 only.
2. **G1:** for r4, re-pin `TOOLS.cues` → `...\sp\bundle-1\check-smoke-cues.mjs` sha256 `4e741581e8a1481f74cabd0af7ea6b51cf560620e0095faaa7525637260212c5`, and `TOOLS.smoke` → `...\sp\bundle-1\smoke\read-smoke-b1.mjs` sha256 `569df7a85cd5874e1255089c19c167bc1efe7b08043037e2cb08fa23591c0f0d`. Verify the files on disk hash to these; if not, STOP and report (do not re-pin to whatever is on disk).
3. **G2:** cal case: a wrong answer graded before the deadline → FAIL; the same graded after it → INCONCLUSIVE.
4. **G3:** slice r4's launcher-log block as above; refuse on zero or two matching start lines. Cal: zero, one, two.
5. **G4:** call check-smoke-cues with `b1-final` and assert the folder it reads equals the mapped folder; mismatch → refuse. Cal: a fixture where they differ.
6. **G5:** a scorer row for the revive flag: launcher block has `TURN REVIVE 1` AND the run's `natively_debug.log` has `turn revive: on` → met; anything else (app logs `off`; no `turn revive:` line; block lacks `TURN REVIVE 1`) → VOID. Calibrate all three VOID cases plus the met case. Report counts of `turn: declined`, `turn: revived`, `turn: close reason=not-a-question` (counts only).
7. **Wrong answering model (§2 K1):** any in-hour answer-source or `won by` line naming a model other than `gemini-3.5-flash-lite` / `gemini-3.1-flash-lite` → VOID. If score-b1 does not already check this, add it as a row and calibrate (one bad-model case, one clean case).
8. Everything not named here stays unchanged. Diff against the `.pre-r4.bak` must touch only these rules.

## Proof you must produce
- `cal-score-b1.mjs` (and any cal you add) → `CAL PASSED … 0 bad` on the ASCII fixture, with the new cases listed. Each new rule broken once and seen to fail.
- A dry, read-only invocation of `score-b1.mjs --label b1-final-r4` against the real r4 folder **only if** it makes no network call and launches no grader; it should report grading as pending. If you are not certain it is read-only, skip it and say so.
- `launch-grader-b1.mjs --label b1-final-r4` must NOT be run for real. Prove its label/folder/dir logic with a refusal-path or a dry flag if one exists; otherwise by the cal fixture.
- sha256 of both tools before and after, and of every cal file.

## Hard constraints
- No model or API calls of any kind; never run `claude -p`; never launch a grader. Any cal that could reach a model runs under a no-network preload (`C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\flight-eq\cal-mut\nonet.mjs` exists; use `node --import <it>` and confirm 0 fetches).
- Never read `.env`, `credentials.enc`, or any key. Never print question, answer, prompt or cue text from the real run folder; counts, ids and log-line names only.
- No git operations in MAIN. Do not edit anything under MAIN.
- Paths contain `Masaüstü`: use Node or the Read/Write/Edit tools; avoid PowerShell Join-Path and bash `sed -i`.
- Do not dispatch subagents.

## Report
Write the full report to `...\flight\grade\r4-tools.report.md` (what changed, per rule; cal output tails; shas; anything you could not do; any place where the amendment and the tool disagreed and how you resolved it). Return only: status (DONE / DONE_WITH_CONCERNS / BLOCKED), a one-line cal summary, and concerns.
