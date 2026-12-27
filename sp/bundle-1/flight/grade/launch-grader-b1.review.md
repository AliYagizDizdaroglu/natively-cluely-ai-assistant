# launch-grader-b1.mjs review (Opus, scoped, 2026-10-11)
Verdict: CHANGES (one small, required by the list) — everything else holds.

## Must change
1. **The session count is not printed before the probe launches** (target ~L146–171, probe path). It is printed only on the grader path (L233–234). The registration (§3.5) says "before each launch", and §3.1 counts probes as sessions 1–3 of 8. Fix: print the same SESSION COUNT line in the probe path, after the refusals and before `L.launchAttempt`.

## Checked and correct
- Label: `REGISTERED_RUN_LABEL = 'b1-final'` (L~36). The pattern is anchored on both ends and the label is regex-escaped. The report shows an r1 folder REFUSED.
- Tags: the blind branch is removed. `inapp\.g([12])` is anchored. `blind-1.g1` is REFUSED (report c). `planFor` is exactly the 5 registered tags, in order.
- Pin: the `--model-id` refusal (MUT-pin) and the probe pin/alias rules are unchanged.
- Probe gate: unchanged. Each probe record carries the launcher sha12, so r1's probes cannot open b1's gate, and the probes must be re-run with this file.
- Memory, tools, models and hash binding (`pairsSha12`, `verdictsSha12`): unchanged (outside the diff).
- Dispatch: `DISPATCH` reads r1's `RD\grade\rd-grader-dispatch.txt` in place. Its sha256 is `ad35cdefdd08…`, which matches §3.1. The file is only read.
- Paths: `GRADING`, `VERDICTS`, `LOGS`, `FQ_OUT_DIR` and the `.slots` lock all resolve under `B1\flight\grade`, so nothing writes into r1's folder.
- At most 2 at once: `acquireSlot` runs under `GRADING/.slots` (b1's own folder), the same behaviour as r1.

## Notes (not blocking)
- **The count can be low.** It counts records only. A launcher that is killed after the claude call started, before its record line is written, is not counted. Read the count together with the transcripts and usage.
- **Branch B is not supported.** If §3.3 is not signed off (USER-RULINGS item 9), this launcher cannot grade the blind L/S files, and a separate derived launcher would be needed. It is correct for branch A only.
- **The template sha is not pinned.** The dispatch template's sha is printed (dry run), but nothing refuses a changed file. r1 behaved the same way. Optional: refuse unless the sha12 is `ad35cdefdd08`.
- **Pre-existing in r1, unchanged here.** `parseTag('constructor')` / `'toString'` pass the `ARM_FILES[tag]` check through the prototype. They then crash in `path.join` (a TypeError) and are never accepted silently. Optional: use `Object.hasOwn`.
- **Not exercised (per the report):** the SESSION COUNT line itself, a real launch, the gate-OK path, and probe dry runs.

---
## Controller fix 2026-10-11 22:36
The one required finding fixed in-session: the SESSION COUNT line is now printed before every probe launch too (same formula as the grader path). node --check 0; probe-1 dry run 0; --plan 0 (5 tags, 0 blind; in-app pairs 46 items). Launcher sha12 now ee38b373a6a7. Usage before cwdprobe-1: weekly 93%.
