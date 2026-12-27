# Task: drop an invented section header that the model writes right after the cue block

## Where you work
- **Worktree (git checkout, branch `fix/b1-1122` at 4145c059):** `C:\Users\sotka\OneDrive\Masaüstü\natively-cluely-ai-assistant\.claude\worktrees\agent-a8567cdd42e245818`
- **Files:** `electron/llm/verbalStreamFilter.ts` (functions `extractCues` ~line 440 and `stripCueBlock` ~line 477) and `electron/llm/verbalStreamFilter.test.ts` (cue tests start ~line 785; the fuzz test is ~line 1013).
- **Editing:** the Edit/Write tools may refuse paths in that worktree (an isolation guard). If they do, write a small node script in `C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\fix-1122\` that does exact-anchor string replacement, refusing if the anchor is not found exactly once, and run it with node.
- **Running one test file:** `node C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/fix-1122/vt-one.cjs electron/llm/verbalStreamFilter.test.ts`. It prints the exit code and totals and runs vitest from MAIN's node_modules with `--root` set to the worktree.
- **Do not:** commit, push, stash, or touch any other file or worktree. Do not dispatch subagents.

## The defect (2026-11-22 flight, run 2026-11-22T07-52-57-b1-final)
- The model is asked (CUE_RULE in prompts.ts) to open with `__CUES__`, then `N| phrase` lines, then the spoken answer.
- In 3 of 47 in-app answers it wrote a header line between the block and the answer. The raw text looked like `__CUES__\n1| ...\n2| ...\n__SPOKEN ANSWER__\nI'd ...`. Variants seen were `__SPOKEN ANSWER__` and `__spoken answer__`. Across bench arms, the variants seen are `__SPOKEN__`, `__SMART SPOKEN ANSWER__` and `__AS_SPOKEN__`.
- `stripCueBlock` closes the block on that line and passes it on as prose. `unknownMarkerFilter.ts` only strips `__[A-Z][A-Z0-9_]*__`, which has no spaces and no lowercase. So the header reached the screen and the spoken answer, and the grader gave delivery 0.
- In-app history: 0 in every earlier graded run. This is new model sampling, and the filter has to absorb it.

## Required behaviour
1. In both `extractCues` and `stripCueBlock`: when the cue block closes, if the first non-empty line after it is, as a WHOLE trimmed line, an invented header, that line is consumed (not prose, not a cue) and the prose starts on the next line.
   - **Pattern** (case-insensitive, allows spaces): `^__\s*[A-Za-z][A-Za-z0-9_ ]*?\s*__:?$`.
   - **Excluded:** `__MORE__` and `__CUES__`. `__CUES__` is already consumed as a closing sentinel; keep that.
   - **Scope:** only the line directly after the block, and only when a `__CUES__` block opened the answer. Never mid-prose, never when there is no block. (Python dunders such as `__init__` inside prose must stay untouched, and so must a line like `__init__ is the constructor`, which is not a whole-line header.)
   - Consume at most one header line. A blank line between the header and the prose is fine.
2. **Streaming** (`stripCueBlock`):
   - The early close currently releases a partial line as soon as it can no longer become a cue line or the closing sentinel. Extend the hold: a partial line after the block that can still become a header line, i.e. matches the header-prefix shape, is also held until its newline (or stream end).
   - If the completed line is a header, drop it and continue: the NEXT line is the prose start. Do not reopen cue parsing; treat the next line as prose directly, but still allow blank lines.
   - If it is not a header, release it intact as prose, exactly as today.
   - At stream end, a held partial that is a complete header line with no newline is dropped (the answer was only a header). Anything else is released.
   - Hold only what you must. A line starting with a letter or digit must still early-close exactly as today, so the existing early-close tests stay green unchanged.
3. **Invariant:** `stripCueBlock` over any chunking, joined, equals `extractCues(text).prose`, and the cues are equal. Extend the existing fuzz generator so it sometimes inserts a header line (vary its case and spaces, sometimes `__MORE__`, sometimes a dunder prose line) right after the block, and keep its case count.
4. Comments are short and plain and carry provenance, e.g. `// 2026-11-22 flight: RH06/RH08/RH09 began with "__SPOKEN ANSWER__" after the block (delivery 0)`. Match the file's style. No other refactoring.

## Tests first (watch them fail before the fix)
Add to the cue `describe` blocks:
- `extractCues` drops `__SPOKEN ANSWER__` / `__spoken answer__` / `__SPOKEN__` lines right after the block, with the cues intact.
- `extractCues` keeps the line when there is no block (`__spoken answer__\nI would` is returned unchanged).
- `extractCues` keeps `__init__ is the constructor` after the block as prose.
- `extractCues` keeps a `__MORE__` line after the block, i.e. it is not dropped by this rule. Check what the code does today and preserve it.
- `stripCueBlock` streamed char-by-char and in random chunks: the header is never yielded, the prose is intact, and the cues are reported once.
- `stripCueBlock` with a stream that is block + header only (no prose): yields nothing visible, and the cues are reported.
- The extended fuzz test.

Run the file and confirm the new tests FAIL on the current code. Then implement, then run the whole file green.

## Report
Write the full report to `C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\fix-1122\REPORT-impl.md`. Include:
- the tests added (names);
- the failing output before the fix (the totals line plus the failing test names);
- the passing totals after;
- a short description of the change;
- anything you were unsure about.

Return only: status (DONE / DONE_WITH_CONCERNS / BLOCKED), a one-line test summary, and concerns.
