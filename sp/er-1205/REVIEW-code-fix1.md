# REVIEW-code-fix1: feat/qwen-early-read fix round (8a002fae..d92263f9, 3 commits)

Reviewer: Opus, 2026-12-05. Scope: F1-F3 of REVIEW-code.md only. Read: the fix diff, LLMHelper.ts 3665-3755 / 3810-3906,
main.ts 2118-2130 / 2618-2626, hedgeTestKit.ts (done:false). No edits to the worktree (git status clean after).
Method: copied the worktree's electron/ + configs to a scratch tree (node_modules junction, removed after), ran vitest from a temp cwd,
then mutated the scratch copy one change at a time.

## Verdict: APPROVE

## Runs

| Run | Result |
|---|---|
| Baseline, 11 qwen/hedge files (incl. hedgeBaseline T1 flag-off) | 11 files, **185/185 pass** |
| M1 delete `roundOutcome = 'won'` (LLMHelper.ts:3903) | **RED**: new (g) race-winner test, `expected [] to deeply equal ['won']` |
| M2 drop the `ok && !figures` check | **RED**: (c2), `done ms=0 ok=false err=no done line` absent |
| M3 status ignores the epoch | **RED**: (a2), `expected 'hit' to be 'none'` |
| M4 epoch bumped at end only (not at start) | **RED**: (a2) second half |
| M5 `finally` stamps the current epoch instead of the send-time one | **survives** (62/62 green) - see N1 |

## Per finding

- **F1: real.** The test fails at 100 (503) and wins the back at 500, before the 1000 ms timer; it also asserts `won by ... at 500ms`, so
  it exercises the post-race line, not the early-front line 3821.
- **F2: real.** Check sits after the final `line(buf)` inside the body branch only; an earlier error line (ok already false) keeps its own
  err. Status `none`, busy cleared, promise resolves (all asserted).
- **F3: real.** Epoch captured at send, stored with the result in `finally`, compared in `qwenEarlyReadStatus`.
  - Real leg timing: none. `qwenEarlyReadStatus` is read only in the leg's log line (LLMHelper.ts:3750); the epoch gates nothing, adds
    no await, touches no request body (sig unchanged: the epoch is not hashed).
  - Read sent just before a boundary: a read can only be sent while `qwenMeetingOpen()` (fire-time gate), so the case is a read in flight
    across an end (or a repeated start). It keeps its send-time epoch, so the next meeting's leg logs `early=none`: the conservative
    reading (the model was released, or re-warmed). `busy` still carries across the boundary (pre-existing, unchanged).
  - Flag off: fallback '0' returns before the bump (nothing changes; hedgeBaseline T1 green). Fallback on + early-read off: the bump is
    inert; the leg logs `early=off` without calling the status.

## Notes (non-blocking)

| # | Sev | Note |
|---|---|---|
| N1 | LOW (test gap) | M5 survives: no test sends a read, crosses `qwenMeetingEnd`/`qwenMeetingStart` while it is in flight, then reads the status. The code is right today; a one-line refactor to `epoch: qwenMeetingEpoch()` would go unnoticed and would mark a pre-release read `hit` in the next meeting. Optional test: `neverEnds`-free plan with `delay`, `send()` not awaited, `await qwenMeetingEnd(ON, F)`, finish the read, expect `none`. |
| N2 | INFO | A second `qwenMeetingStart` without an end (if main.ts ever allows it) also flips an in-meeting `hit` to `none` though the model stays held. Descriptive only, errs toward `none`. |

## Not shown
- No full suite, no tsc, no build in this round.
- Nothing against real Ollama (KV hit, cross-meeting read, release race remain V1/P3 items, unchanged by this round).
