# fix-1123 spoken-commands bench (REGISTRATION-spoken-commands.md, Revision 3, sha12 3af6c320e1bd)

Run everything from this folder. Node 22. Nothing here edits a repository file. The only file the real runner writes outside this folder is its
answers file in MAIN's golden folder, which `run-bench.mjs` moves into `runs/` after each invocation (as the October bench did).

## Command sequence (cut 1 is the registered plan; use `--design full` only if the call phase starts early enough)

```
cd "C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\fix-1123\bench"

# 0. calibration, no network (re-executes itself under nonet.mjs). Must print "CAL OK: 242 checks". Re-run after ANY edit.
node cal.mjs

# 1. arms + design + registration sha recorded in ledger.jsonl (refuses if the registration changed, an anchor is not found exactly once, ...)
node build-arms.mjs --design cut1

# 2. quota check BEFORE the first call; lower a model's cap (--cap) if it already used more than 70 today (cap = 260 - overshoot, keep >= 170 for the flight)
node ..\..\quota-ledger-today.mjs                       # read-only, no model call

# 3. calls. One process per model, in parallel (two terminals / two background tasks). --plan first calls nothing.
node run-bench.mjs --model m35 --plan
node run-bench.mjs --model m35         # gemini-3.5-flash-lite HIGH   (C1 T1, then RE18 extras C T per rep)   [--cap N]
node run-bench.mjs --model m31         # gemini-3.1-flash-lite LOW
#   exit 3 = VOID.json written (daily quota 429, cap reached, or holes). A VOID by holes / transient errors / cap is resumable ONCE before 14:00 TST:
#   node run-bench.mjs --model m35 --resume       (cap becomes 330 only after a CAP void; any other resume stays at 260)

# 4. heard text (app chain incl. stripUnknownMarkers + cutAtWordBudget) for every stored answer
node refilter.mjs

# 5. blinded adjacent pairs (cut 1: 2 files of 53 pairs = 106 answers; full: 4 files of 48 pairs = 96). Refuses on VOID by holes. Key goes to keyhold\
node export-pairs.mjs

# 6. graders, ONE AT A TIME, each after reading get_usage (pass the 5-hour percentage; above 85 the script refuses and you pause)
node run-graders.mjs --plan
node run-graders.mjs m35-g1.g1 --usage-pct <n>
node run-graders.mjs m35-g1.g2 --usage-pct <n>
node run-graders.mjs m31-g1.g1 --usage-pct <n>
node run-graders.mjs m31-g1.g2 --usage-pct <n>
#   (full design: tags m35-g1, m35-g2, m31-g1, m31-g2, each .g1 and .g2 = 8 sessions.) Exit 1 = session not clean; ONE relaunch of the same tag is allowed (max 6 records under cut 1, 10 under full).
#   After each session the controller still runs check-grader-memory on it and names the grader model in the result note.

# 7. verdict (VOID after 15:30 TST unless --ignore-deadline, which is for rehearsal only)
node score.mjs
```

## Files
- `common.mjs` registered constants (rule text, anchor, ids, designs, caps, deadlines); `detect.mjs` flag detector and marker `m(t)`; `bars.mjs` every bar, hole accounting and the verdict (pure); `join.mjs` verdict-to-answer join (pure).
- `ledger-core.mjs`, `fetch-ledger.mjs` the fetch ledger preload (cap per model, `quotaId` of a 429, daily-quota stop); `nonet.mjs` the no-network preload used by the calibration.
- `grade-lib.mjs` dispatch text, flags, session checks, usage gate, launch gate (pure); `run-graders.mjs` the launcher.
- Outputs: `arms/`, `runs/`, `refiltered/`, `blind/` (what graders read), `keyhold/` (key, never inside a grader's allowed paths), `grade/` (verdicts, launches.jsonl), `ledger.jsonl`, `VOID.json`, `score.result.json`.
