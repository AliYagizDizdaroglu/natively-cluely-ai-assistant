# Task 2 fix round and Task 3 minors — report

Status: DONE. Test-only; no production code changed. Two commits on build/earlier-question (WT eq-build):

| Commit | Message | Files |
|---|---|---|
| e3d660a | test(earlier-question): pin the label text, the stored line-break parent and the parent-in-pinned edges | electron/llm/earlierQuestion.test.ts (+13/-2) |
| 9d4bf6e | test(earlier-question): the parity runner reads stdin as UTF-8, never quotes non-JSON output, and times out | electron/llm/earlierQuestion.parity.test.ts (+9/-3) |

Both carry `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. The session could not Edit/Write inside WT, so the edits were staged in `eq-tmp\stage\` and copied with Copy-Item (sha256 of stage = WT, checked); git was run from PowerShell with `git -C`.

## Part 1 — Task 2 review findings 1–3 (e3d660a)

- F1: `expect(LABEL).toBe('EARLIER QUESTION (asked earlier; ...INTERVIEWER JUST SAID):')` in the label test (string equals the plan's and the reference's, 125 chars; verified in node).
- F2: both "parent with a line break" rows carry a `ledgerWrite` whose text holds `\n` and whose `after` keeps it byte for byte.
- F3: 5 new rows (case only; whitespace only; case and whitespace; 3-char parent counts; 2-char parent does not count, so a block is built). Every expectation was run through `earlierQuestion.ref.mjs` in node first (`why`, `cue`, block, ledger: all as asserted).
- Counts: earlierQuestion.test.ts 52 -> 57 passed (57/57), exit 0 (task-2-fix-green.txt).
- Mutants, run on a scratch tree (`eq-tmp\scratch`, WT's production file untouched; task-2-fix-mutants.txt). Control 57/57.

| Mutant | Result | Failing tests |
|---|---|---|
| M1 label "JUST SAID" -> "JUST HEAR" (same length) | 1 failed | label test |
| M2 recordAsked stores whitespace-collapsed text | 2 failed | both line-break rows |
| M3 norm without toLowerCase | 2 failed | case-only, case+whitespace |
| M4 norm without whitespace collapse | 2 failed | whitespace-only, case+whitespace |
| M5 `np.length >= 3` -> `>= 0` | 1 failed | 2-char row |
| M6 `np.length >= 3` -> `> 3` (extra, boundary) | 1 failed | 3-char row |

- tsc: root `tsc --noEmit -p tsconfig.json` = 0 lines (exit 0); `electron/tsconfig.json` = the six baseline errors, 0 diffs vs tsc-electron-baseline.txt after stripping the path prefix, 0 mentions of earlierQuestion (task-2-fix-tsc-*.txt).

## Part 2 — Task 3 review M1–M3 (9d4bf6e)

- M1: `process.stdin.setEncoding("utf8");` in the child runner before the read loop.
- M2: the parent's `JSON.parse` is wrapped; a failure throws `reference output is not JSON (<n> bytes)`, never the text.
- M3: `timeout: 120_000` on `execFileSync` (the whole parity file runs in about 0.3 s).
- Parity run, `NATIVELY_EQ_PARITY_DIR` = followup-turn\R and `NATIVELY_EQ_RUNS_DIR` = MAIN's electron\test\golden\interview60.runs: 7 passed (7), exit 0 (task-3-fix-green.txt).
- `NATIVELY_EQ_PARITY_BREAK=1`: 3 failed, 4 passed, exit 1; 17 failure rows, all keys / cue names / lengths / hashes, longest 89 chars, no block text (task-3-fix-break.txt).
- Calibration (task-3-fix-mutants.txt, scripts in the scratchpad):
  - M1: the real runner string on a 3.5 MB multibyte payload: 42/42 entries survive with setEncoding, 19/42 without.
  - M2: a fake reference printing "SECRET-FIX": HEAD (before) throws `Unexpected token 'S', "SECRET-FIX"... is not valid JSON` (quotes the output); fixed throws `reference output is not JSON (1313 bytes)`.
  - M3: a hanging fake reference with the timeout lowered to 2 s in a scratch copy: throws `spawnSync ... ETIMEDOUT` after 3 s instead of hanging. The committed 120 s value was not waited out.
- tsc after the change: root 0 lines; electron = baseline (0 diffs) (task-3-fix-tsc-*.txt).

## Not shown

- The review's real fixtures do not hold non-ASCII, so M1 is exercised only on synthetic payloads, not on a captured hour.
- M3's committed 120 s is untested end to end (only the mechanism, at 2 s).
- Code review of these two diffs was not requested here; no subagent used.
