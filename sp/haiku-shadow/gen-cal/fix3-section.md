
---

# Fix round 3 (commit re-pin c8cf7c1b to b3cd1b9f)

Status: DONE. Only the build commit changed: `c8cf7c1baeb9e4490621014cee60f249b35ddc16` to `b3cd1b9fcdc9415bffc5b8879626d22da279206a`; T stays 2026-11-04 10:30. Backups `*.pre-r6-B3.bak` for the generator, the four launchers and the four grade files; diffs in `haiku-shadow\B3-commit-repin.diff.txt` (each launcher differs by exactly its commit line). No git, no MAIN write, no app run, no full guard cal, no network (nonet preload), no key printed.

## Changes
- `smoke\gen-launchers-b1.mjs`: default `--commit` is `b3cd1b9f...`; launchers regenerated with `--turn-revive 1 --waive-updates` (the generator read the bytes back; 171/120/160/121 lines, CR count = lines).
- `score-b1.mjs`, `launch-grader-b1.mjs` (also the comment `(b3cd1b9f / 2026-11-04 10:30)`), `cal-score-b1.mjs` (SIT r6), `mutants-score-b1-r6.mjs` (S27 and L11 keep r4's commit as the mutation target): r6's commit only. The r4 values are untouched; the r4 cal output is byte-identical to the previous round's.

## Other `c8cf7c1b` pins (grep over bundle-1 and haiku-shadow, backups excluded)
- Changed: the five tool files above, the four launchers (via the generator).
- Left as history: all `AMENDMENT-r6*` and `CHECK*` files (the controller's), `task1/2/3` reports and reviews, `BRIEF-task*`, round-0/1/2 diff and out files, `gen-cal\new\` fixtures and `edit-t1104.mjs` (earlier fixtures and records), `land-haiku-shadow.sh`, `land-haiku-shadow-key.sh` and `live-probe.cjs` (the landing scripts and probe for the earlier build, not r6 tooling pins).

## Results (tails)
- r6 cal `CAL PASSED: 142 checks, 0 bad`; r4 cal `CAL PASSED: 142 checks, 0 bad`, identical to the previous r4 output (`cal-score-b1.r6.B3.out.txt`, `cal-score-b1.r4.B3.out.txt`).
- Mutants: r4 `MUTANTS: 36 mutations, 0 survived, 0 bad controls; no-network preload: 993 processes, 0 fetch attempts`; r6 `MUTANTS: 45 mutations, 0 survived, 0 bad controls; no-network preload: 1189 processes, 0 fetch attempts`.
- Reader cal `CAL PASSED (68 ok)`. Launcher-moves cal on the new launchers: `SHADOW MOVES PASSED` (flight and smoke, 16 ok).
- Dry run: `REFUSED: the launcher log holds 0 start lines for r6 (commit b3cd1b9f T 2026-11-04 10:30); exactly 1 is needed`.

## New sha256
| file | sha256 |
|---|---|
| smoke\gen-launchers-b1.mjs | 75f11b55fa1c8a390218dd41634419475696d0835570241fa1694e6e1df6c26d |
| flight\launch-b1-flight.cmd | 84b08c69994e1de033c05cf9ff1dc8c5ea160578c279ddc58a39f4e7fc3cfd36 |
| flight\launch-b1-flight-dry.cmd | 35519ae7260a9b784985185ae7769b896d540b029ca77e0d2ef6c8d3e2a8b35a |
| smoke\launch-b1-smoke.cmd | 9c3633bad9f14848ca7c208098107aed465b6e06b83f209a7e792dfc9ee43c11 |
| smoke\launch-b1-smoke-dry.cmd | cf4587763bffeb1f087e2a4e7b9b55201e6d8f611be78b6c510be646fe5f0a26 |
| flight\grade\score-b1.mjs | 90ba6eb79f63b5e188f202a21f756d2e452222a1ada9a55cae866f0bb8f1b9e9 |
| flight\grade\launch-grader-b1.mjs | 99e3659af609e18dc8dcb818a3e75d0518be949aa2d4228ad41128fa2f7e89e8 |
| flight\grade\cal-score-b1.mjs | f363f51ab1a268adddb09cbf67612f328489aaf9e5fe40e89835044a91a2b966 |
| flight\grade\mutants-score-b1-r6.mjs | 313b3f12690b196336c204dbbda35191af09eef907a5e0a2bd9b8e98fea91707 |

## Concerns
1. The guard pins HEAD through `NATIVELY_FLIGHT_COMMIT` (now `b3cd1b9f`) and `b1-proofs`/hs2 read the dist: both only pass once MAIN is at that commit and the dist is rebuilt; I did not run the guard.
2. Launcher shas changed, so the dry twin's `certutil` line and the arming record need the new values above. The guard's own sha is unchanged this round.
3. The Opus review of the re-pin is still to be done.
