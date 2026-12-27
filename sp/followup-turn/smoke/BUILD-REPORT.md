# Smoke tooling build report (plan Task 10 Steps 0-3, 6 + AMENDMENT-A3 smoke-rundir)

Built 2026-10-05. MAIN read-only (dist at the earlier-question build: `dist-electron\electron\llm\earlierQuestion.js` 17:12). No app started, no task registered, no model call, no prompt printed. `smoke-eq.mjs` was never executed (only `node --check`).

## Files (sha256/12)

| file | bytes | sha12 |
|---|---|---|
| render-clip.ps1 (UTF-8 BOM, CRLF) | 860 | 9bf46e7df30e |
| clips\WHY.wav | 78262 | 02e934457a2b |
| clips\WHY.txt (`Why that one?`, no BOM, no newline) | 13 | 029e9fbf54cf |
| smoke-eq.mjs | 5275 | ae1bbd6d3ea9 |
| check-smoke-eq.mjs | 6066 | 064a80e7e6cd |
| launch-smoke-eq.cmd (ASCII, CRLF) | 2724 | 15abe536ae38 |
| verify-smoke-prompts.mjs | 7542 | 02026487a9d3 |
| smoke-rundir.mjs (throwaway) | 3774 | a1b585c95f24 |
| cal-check-smoke-eq.mjs (calibration, throwaway) | 7462 | f6568840d991 |
| cal-verify-smoke-prompts.mjs (calibration, throwaway) | 9925 | abfa4e8851f4 |
| cal-smoke-rundir.mjs (calibration, throwaway) | 5381 | b8bba9deedd8 |

Reused unmodified: `SP\smoke-turn.mjs` (copied from), `SP\register-smoke-hedge.ps1` (not touched; the controller registers).

## Step 0: WHY clip — PASS (by size), NOT checked by ear

`render-clip.ps1 -Id WHY -Text "Why that one?"` -> `WHY.wav 78262 bytes` (required 60-90 KB; about 1.6 s at 48 KB/s). I cannot listen: the by-ear check ("it says the three words") is NOT done and is the controller's/user's. `WHY.txt` bytes = `Why that one?` (13).

## Step 1: smoke-eq.mjs — PASS (syntax + abort-free review only; never run)

The four specified changes: (a) `id` / `id:+<seconds>` parse exactly as written, `waitMs` used in the loop; (b) OUT = `interview60.runs/smoke-eq.json`; (c) writes `{ ranAt, played }` only; (d) `OWN_CLIPS`/`clipOf` for the ABORT check and `playWav`. Kept: whole-turn ABORT, `app:stop` -> `app:start` -> play -> `app:stop`, the scheduled-task header. Small additions: usage/bad-item abort (exit 2, before any app action); the FINAL wait uses the last item's `waitMs` (identical to smoke-turn's `GAP_MS` for the planned arguments, none of which put `+N` on the last item).

## Step 2: check-smoke-eq.mjs — calibrated, PASS 21/21 (`cal-check-smoke-eq.mjs`, synthetic logs)

Script verbatim from the plan; the only addition is a usage guard (missing args or mode not on/off -> exit 2).

| case | expected | actual |
|---|---|---|
| clean: 5 pinned (clip .txt texts, WHY.txt included) + 5 diag + 5 answers | `CHECK CLEAN: 5/5`, exit 0 | `CHECK CLEAN: 5/5 exercised, 5 answers, mode on`, exit 0 |
| S1Q04F `gate=block` -> `gate=no-cue` | FAILED naming S1Q04F | FAILED (3): `S1Q04F: gate=no-cue, want block` (+ cue, chars follow-ons), exit 1 |
| S1Q06F pinned line dropped | `NOT EXERCISED` | `S1Q06F: NOT EXERCISED (no pinned question line in its play window)`, exit 1 |
| WHY `gate=block cue=short chars=132` | FAILED naming WHY | `WHY: gate=block, want parent-in-prompt` (+ `chars=132 on a parent-in-prompt`), exit 1 |
| WHY pinned line dropped | `WHY: NOT EXERCISED` | `WHY: NOT EXERCISED ...`, exit 1 |
| mode off with one diag line | FAILED | `S1Q04: a diag line with the flag unset` + `flag off: an earlier-question diag line exists`, exit 1 |
| extra: mode off, clean | CLEAN 2/2 | `CHECK CLEAN: 2/2 ... mode off`, exit 0 |
| extra: on-mode run reading an `off` startup line / no startup line | FAILED | `startup line is ...` / `no [Main] earlier question startup line`, exit 1 |
| extra: chars 100 / 579 | FAILED | `outside 200..578`, exit 1 (both) |
| extra: chars 578 (the max) | CLEAN | CLEAN |
| extra: S1Q06F cue=constraint | FAILED | `cue=constraint, want pronoun` |
| extra: turn ids 1,2,9,4,5 | FAILED | `turn ids not increasing: 1,2,9,4,5` |
| extra: `turn=none` on a main | FAILED | `S1Q04: turn=none is not a turn id` |
| extra: WHY chars=5 | FAILED | `WHY: chars=5 on a parent-in-prompt` |
| extra: pinned line without its diag line | FAILED | `S1Q04F: pinned but no earlier-question diag line` |
| extra: 4 answers for 5 clips | FAILED | `4 answers for 5 clips` |
| extra: CRITICAL unhandled rejection line | FAILED | `a CRITICAL unhandled rejection ...` |
| extra: ms=120 | CLEAN + note | note `ms=120 (slow build)`, CLEAN |
| extra: no arguments | usage, exit 2 | usage, exit 2 |

## Step 6: verify-smoke-prompts.mjs — calibrated on a SYNTHETIC segment, PASS 12/12 (`cal-verify-smoke-prompts.mjs`)

Synthetic prompts are built with MAIN's DIST `buildEarlierQuestion` / `withEarlierQuestion` / `LABEL` and the roster clip texts; the debug log uses the app's `dispatch:`/`pinned question`/`earlier question:` formats; WHY's transcript holds S1Q06F's line (so its gate is `parent-in-prompt`), the others' parents are evicted. Synthetic gates: `no-cue, block, no-cue, block, parent-in-prompt`.

| case | expected | actual |
|---|---|---|
| clean segment 1 | exit 0; `OK S1Q04F block`, `OK S1Q06F block`, three `OK ... no block` | exactly that; `VERIFY: 2 with a block, 3 without, 0 FAIL of 5 clips` |
| clean segment 2 (flag off, 2 clips, no diag lines) | exit 0, two `no block` | `VERIFY: 0 with a block, 2 without, 0 FAIL of 2 clips` |
| **segment-swap**: segment 2 log against segment 1 prompts | FAIL, exit 1 | `FAIL S1Q04: no captured prompt paired to its dispatch`, same for S1Q04F; exit 1 |
| mirror swap (segment 1 log, segment 2 prompts) | FAIL | 5 FAIL, exit 1 |
| captured block differs by one character | FAIL S1Q04F | `FAIL S1Q04F: reference block sha12=<h> != captured block sha12=<h>` |
| `gate=block` logged, capture holds no block | FAIL S1Q06F | `splitEarlierQuestion refused` |
| no-cue call whose capture carries a block | FAIL S1Q04 | `diag gate=no-cue but the captured prompt carries the EARLIER QUESTION label` |
| block with a second parent line | FAIL | `splitEarlierQuestion refused` |
| last clip has no capture | FAIL WHY | `no captured prompt paired` |
| block built although the parent line is in the captured transcript | FAIL (reference builds none) | `reference block sha12 != captured block sha12` |
| no arguments | usage, exit 2 | usage, exit 2 |
| output leak check (synthetic context line, 30 chars of S1Q04F) | none | none |

Method follows the plan: `pairCapturesToDispatches` + `readDispatches`/`idsForDispatches` imported from MAIN (`interview60.prompts.mjs` entry-guarded, dist `promptCapture.js`); ledger rebuilt with the reference `recordAsked` from the pinned lines' `turn=`; for `gate=block`: `splitEarlierQuestion`, reference `buildEarlierQuestion` (promptLines from the replay's `interviewerLines`), `withEarlierQuestion` and reference `insertBlock` both `=== user`, `dist.interviewerLinesBefore` deep-equals the replay's; else no block (`splitEarlierQuestion === null` AND no LABEL anywhere in the turn). Prints only `OK`/`FAIL` + sha12s.

## smoke-rundir.mjs — calibrated, PASS 7/7 (`cal-smoke-rundir.mjs`, synthetic segment, temp dir)

Builds `L\flight-eq\smoke-run-tmp\` (default; `--out` overrides; refuses an existing dir without `--force`, "built once"): copies the two logs, writes the timeline from `played.json` with WHY kept, runs MAIN's `interview60.prompts.mjs` (cwd MAIN; it writes only into the out dir), prints keys and counts, FAILs unless keys == the played ids.

| case | expected | actual |
|---|---|---|
| clean | exit 0, 5 keys, each key holds its own capture, timeline 5 items | `S1Q04,S1Q04F,S1Q06,S1Q06F,WHY`, `yyyyy`, 5 items |
| WHY removed from the timeline | S1Q06F's window swallows WHY's capture (why WHY is kept) | S1Q06F user sha == WHY's (332511356083), != S1Q06F's (3c468633ac55) |
| one capture missing | FAIL, exit 1 | keys 4 of 5, `not exactly the played ids`, exit 1 |
| out dir exists | refuse, exit 2 | exit 2 |
| `--force` | rebuild | exit 0 |
| missing input | refuse, exit 2 | exit 2 |
| output leak | none | none |

Defaults point at the launcher's segment-1 files (`smoke-eq-on.played.json`, `.natively_debug.log`, `.verbal-prompts.log`). Not run on a real segment.

## Step 3: launch-smoke-eq.cmd guard chain — PASS

Written verbatim from the plan (minus nothing; `set NATIVELY_FLIGHT_FOCUSED=` left out, it was never in the plan text). ASCII (0 non-ASCII bytes), CRLF (0 bare LF) via node. Guard chain run from the launcher's real location `...\Masaüstü\natively-lab\sp\followup-turn\smoke\`, cwd MAIN, `cmd.exe /c`:

| copy | expected | actual |
|---|---|---|
| guards-only (`launch-smoke-eq.guards.cmd`, cut after `set LOG2`, + `echo GUARDS_ALL_PASSED`, `exit /b 0`) | `GUARDS_ALL_PASSED` | `GUARDS_ALL_PASSED`, exit 0 |
| dist marker mangled (`...context onlyX`) | exit 7 + error-log line | exit 7; log line `dist-electron does not carry the earlier-question module - rebuild MAIN` |
| header + `%NODE% "%~dp0check-smoke-eq.mjs"` with no arguments | node reached the script (usage error, not cmd "file not found") | `usage: node check-smoke-eq.mjs <segment natively_debug.log> <played json> --mode on\|off`, exit 2 |

All three copies deleted; the `%TEMP%\natively-smoke-eq-launcher-error.log` my mangled run created (it did not exist before) deleted too. The two later launcher lines (`dirty-lines=` and the dist mtime) use the exact M5 forms of `SP\launch-smoke-hedge.cmd` lines 83-84; not exercised here (they run after the app).

## Concerns

1. **Plan inconsistency, segment 2 count.** Step 6 says segment 2 expects "four `OK ... no block`"; the plan's launcher plays only TWO clips on segment 2 (`S1Q04:+150 S1Q04F`), so the expected output is two (the synthetic segment 2 gives two). Nothing was changed to fit the "four".
2. **verify-smoke-prompts.mjs takes an optional third argument** (`<played json>`): the plan's two-argument form needs the clip ids, which only `played.json` carries; it defaults to the debug log's sibling `<prefix>.played.json` (the launcher's file names, `smoke-eq-on.*` / `smoke-eq-off.*`), so the plan's two-argument call works as written. For the segment-swap calibration run: `verify-smoke-prompts.mjs smoke-eq-off.natively_debug.log smoke-eq-on.verbal-prompts.log` (its sibling is `smoke-eq-off.played.json`).
3. **Not covered by synthetic calibration:** the real `verbal-prompts.log` entry shape beyond `{at, system, user, model}` (read from `LLMHelper.ts:2728`), real STT pinned texts, a supersede in a clip's window (the verifier then checks the LAST pinned line in the window against the last capture, the pairing `interview60.prompts.mjs` makes; the checker uses the FIRST pinned line), real `PREVIOUS RESPONSES`/end-marker prompt anatomy (the end markers are the replay's own, as in `parity-dist.mjs`). The first real segment is the first run of these on real bytes.
3b. `verbal-prompts.log` is copied whole by the launcher; if MAIN's file already holds earlier sessions' captures they ride along (harmless: pairing is by time within 30 s), but the file is the user's profile content (gitignored, never printed, never committed).
4. Logs are assumed LF-terminated (the checker's `$`-anchored PINNED regex); the existing natively_debug.log is LF (checked on MAIN's file).
5. A `gate=error` diag line carries a trailing ` error="..."` (IntelligenceEngine.ts:385); the DIAG regex matches it, so the checker reports `gate=error, want ...` rather than "no diag line".
6. WHY by-ear check not done (cannot listen); the 78262-byte size is the only evidence it is a 1.5 s utterance, and the SAPI text is exactly `Why that one?`.
7. The three `cal-*.mjs` files are extra, throwaway, and live in `smoke\` beside the tools; they write only to temp dirs they delete.
