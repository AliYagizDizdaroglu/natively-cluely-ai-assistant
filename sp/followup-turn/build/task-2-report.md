# Task 2 report — the pure core (earlierQuestion.ts)

Status: DONE. Commit: d32cc75 on build/earlier-question in eq-build (parent 5c6394b). Trailer "Co-Authored-By: Claude Opus 5.5" included.

## What was done
- `electron/llm/earlierQuestion.ts` and `electron/llm/earlierQuestion.test.ts` created verbatim from the plan's Task 2 (Steps 1 and 3). Written to `<SP>\eq-tmp\stage\` then copied to WT with Copy-Item; sha256 equal after copy; the three U+2026 ellipses in the module survive; the commit subject keeps its em dash.
- Logic spot-checked against `earlierQuestion.ref.mjs`: clip, LABEL, norm and the parent-in-pinned line are string-identical (TS type annotations aside).

## Red (Step 2)
Test alone: `Failed to resolve import "./earlierQuestion"`, 0 tests. File `task-2-red.txt`.

## Green (Step 4)
`earlierQuestion.test.ts`: 52 passed (52). With the Task 1 gate test: 2 files, 59 passed. File `task-2-green.txt`.

## Mutants (Step 5), each restored (hash equals stage)
1. `turnId == null` -> `!turnId`: 1 failed ("turnId 0 is a valid turn").
2. remove-and-push -> replace in place: 2 failed ("answer-now re-ran the head", "8 s supersede").
3. `CLIP_TAIL` 299 -> 300: 2 failed ("parent over 450 chars", "clip: exactly 450 ... 451").
4. `if (m && m[1])` -> `if (m)`: 1 failed ("[INTERVIEWER] line with no text").
File `task-2-mutants.txt` (+ `task-2-mutant-N.txt`).

## Type-check gates
- Root tsc (MAIN's compiler): 0 output lines.
- Electron tsc: the same six errors; after stripping the cwd-relative path prefix, `Compare-Object` against `tsc-electron-baseline.txt` = 0 differences; 0 mentions of `earlierQuestion`. Files `task-2-tsc-*.txt`.

## Concerns / not exercised
- The plan text says 52 tests "(32 rows + 9 ledger + 5 format + 4 lines + 2 flag)"; the actual file has 32 + 9 + 5 + 4 + 2 = 52 — consistent.
- Mutant script used a BOM-saved .ps1 (non-ASCII path); stage\mutants.ps1 is throwaway.
- Nothing consumes the module yet (Tasks 3–7); byte-equivalence on the captured fixtures is Task 3's job, not exercised here.
