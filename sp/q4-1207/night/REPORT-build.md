# night chain build: report (Sonnet implementer; saved by the controller because the agent's write was refused)

Status: DONE_WITH_CONCERNS. Nothing real was run: no download, GPU, model, Broadcast, scheduled task or grader.

## Tests
- 77 run, 77 pass. Command: `node --test "test/*.test.mjs"` (`node --test test\` fails on Node 22.19).
- Every test file was run once with its module missing and failed.
- 5 mutations were made, each was caught, and each was reverted: the gate0 boundary, the run-g notOk limit, the night gate check,
  the export-g status check, and tally-g condition (d).
- `night.mjs --dry`: all 12 steps ok (its dry outputs were deleted).

## Files
- `env-g.mjs`: differs from env-real only in the GGUF line and the absolute import lines (a test diffs the two).
- `run-g.mjs`: `--gate0`, `--fu` and `--full`.
- `export-g.mjs`, `tally-g.mjs`.
- `night.mjs`.
- `grade/run-graders.mjs`: a byte copy of the fu runner (a test pins this).
- `test/`.

## Behaviour
- **gate0**: passes when onGpu, peak <= 15,360 MiB, exactly 10 records, all ok, and not voided. It starts Broadcast only if it is
  not running, and stops it only if it started it.
- **fu / full**: the void and rerun-once rule from run-fu. Output files: g-fu1..4, g-full1 (repeat 1) and g-full2 (repeat 3).
  Both refuse to run without a passing gate0.json.
- **export-g**: 14 files and one KEY (seed 12072). It refuses as export-fu does.
- **tally-g**:
  - It refuses on any missing verdict or missing id, and on incomplete counts.
  - W38 is parsed from fu/tally-fu.mjs. If that tally refuses, step 5 is INCOMPLETE and step 6 can never be CANDIDATE.
  - Condition (d) is the p90 over the 252 full records; a missing first word or a non-ok first attempt counts as +Infinity.
- **night.mjs**:
  - 12 steps in strict order. A failure skips only the steps that depend on it.
  - S3 polls every 5 minutes until a deadline (default 12:00).
  - Markers make it rerun-safe. DONE.json is written in a finally.

## Not exercised
- The real GSQ load on b13016, Broadcast, the sampler, Enable-ScheduledTask (it may need elevation), real child spawns,
  realJudgeExport, the graders, and the real getW38 spawn.

## Concerns
1. The test command note above.
2. Eye contact is recorded in gate0.json but does not decide.
3. GPU memory without Broadcast and the RAM working set are not measured.
4. Condition (d) needs all 252 records ok: one failed request means NOT A CANDIDATE (d), by design.
5. The batch-noise note is also applied to step 5 and to (b) and (c).
6. A failed gate0.json is final for night.mjs. To retry, delete it or run `run-g --gate0`.
7. The newer-llama.cpp swap is not implemented, so a load failure shows up as a gate0 fail.
8. gsq-dl/status.json still says "downloading" from 7 Dec, so S1 runs and S3 waits.
9. The run-graders header comment is stale; the code is fine.
10. The tests leave small temp dirs in the OS temp folder.
