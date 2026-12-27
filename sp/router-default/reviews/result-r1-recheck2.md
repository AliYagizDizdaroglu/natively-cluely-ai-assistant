# Re-check 2: RESULT-flight-r1.md (+ staging result copy, pass record, INDEX row) — PASS

Reviewer: fresh Opus agent, 2026-10-07. Files only; no git, no model calls; ids, counts and hashes only.
Scope: the 8 findings of `result-r1-recheck.md`, new errors or inconsistencies, and the INDEX row.

## Prior findings

| # | finding | where fixed | status |
|---|---|---|---|
| 1 | r2 binding steps (new smoke / quota day, new commit + seal + HEAD + arming, r6/§10 smoke sha, quota cost) | RESULT:113-123 | FIXED |
| 2 | r2 likely a second INCONCLUSIVE | RESULT:124-127, 133 | FIXED |
| 3 | overlap 1.00 "as heard" | RESULT:86-89 | FIXED |
| 4 | name the metric for 24 ≥ 0.8 / RE07 0.75 | RESULT:88 (containment defined), 94-97 | FIXED; reproduced (below) |
| 5 | all five chain heads pipeline-shown | RESULT:141-144; pass record:141-142 | FIXED |
| 6 | harness gate FAILs on two rows; autoExit 1 | RESULT:145-151; pass record:63-67 | FIXED |
| 7 | router/ear counts session-wide | RESULT:53-56; pass record:23, 143 | FIXED |
| 8 | "VOID" for captured-high | RESULT:75, pass record:28, INDEX row: "UNUSABLE — mis-keyed prompts", "no reading" | FIXED; remaining VOID uses (RESULT:9, 53, 136) are the registration's own sense |

## Reproduced now

- Containment probe re-written independently (roster `q` words of 3+ letters found in the capture's last
  `[INTERVIEWER]` line; ids and numbers only): the 25 other keys all best-match their own id; 24 ≥ 0.8 (lowest RH19
  0.81), RE07 0.75. The 17 mis-keyed: each best-matches the next id in the chain at 1.00; RE04 own 0.00; chains exactly
  as RESULT:91-93. The "my probe" figures stand.
- `RESULT-flight-r1.md` and `staging\passes\2026-10-07-router-default-result.md` are byte-identical
  (sha256 71aa15d63b74…).

## Cross-file consistency

- Pass record vs result note: bars, 19/21 vs 21/21, 4/27 misroutes, 17/20 EASY, 44/47 and 28/31, arms 28/0 and 28/1
  with their weak/wrong ids, 17 mis-keyed and 5 keyless ids, scorer/reader/launches/prompts sha12: all agree.
- Per-id table: 21 live, 9 late, 2 no-router-turn, misrouted RH04 RH05 RH07 RH08; weak/wrong ids match both summaries.
- INDEX row: 13 cells in the header's order (pass, record, roster, commit, heard, delivered, doubles, supersedes, long
  whole, TTFT p90, in-app, arms, grader); cells 1-10 identical to line 43; in-app/arms use the existing `x/n` and
  `(k weak, w wrong)` forms. Fit to replace line 43.

## Non-blocking notes (no change required)

- Pass record:20 keeps the harness's "Live reconnects 2" beside line 23's "1 router reconnect, 2 stale ear closes";
  both are labelled (harness vs session-wide), but a reader may see two numbers for "reconnects".
- RESULT:88, 96 say "my probe"; this re-check now reproduces it, so it could cite this file instead of a throwaway.

## Not checked

- `verbal-prompts.log` against dispatches (still open in the note itself).
- The re-check's own word-overlap metric (heard-text ≥ 0.92; roster 0.19–0.33) was not re-run; carried from recheck 1.
