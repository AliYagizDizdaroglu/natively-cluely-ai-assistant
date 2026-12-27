# qt-thinking harness

Offline experiment of `../PREREG.md` (rev2). All commands run from this folder. Nothing here has been run against the real server.
Output folder (`OUT`) defaults to `../out` (stable, outside Temp and the repo). Stdout carries ids, counts and labels only.

## Tests (stub servers only, no GPU, no network)
    npm test                          # all node:test files, a few minutes
    node --test --test-force-exit test/tally.test.mjs     # one file

## 1. Phase 0 probe (starts llama-server on 8091)
    node run-probe.mjs [--out <OUT>] [--replacement <prompts.json> <sha256>]
Starts keep-awake (q4-1210), calls the n4 `wait-idle.mjs` and `machine-gate.mjs`, checks every frozen hash (including llama-server.exe) and the GGUF sizes before the load.
Writes `<OUT>/probe/PROBE-RESULT.json` and `.md`. Any STOP in it blocks everything below (read it, write LEDGER.md, then go on).
P1 "harness fix, then one rerun" is an immediate rerun; after a deterministic refusal, fix the harness and start the probe again by hand.

## 2. Full run (resumable)
    node run-full.mjs [--out <OUT>] [--replacement <prompts.json> <sha256>]
Run it again with the same `--out` after any stop: it continues from `<OUT>/ledger.jsonl` (no third attempt of a block, no duplicate record; the 12 h deadline counts from the FIRST start).
Uses the probe's `commitR` for the per-block commit gate. Writes `<OUT>/records/<arm>/<id>.a<n>.json` (the only place answer text lives), `decisions.json`, `prompts-ids.json`.

## 3. Blind export
There is no CLI file for this step on purpose: the best cap must be chosen from timing alone and written to LEDGER.md first.
A short script (or REPL) per batch calls, from `export.mjs` (seeds in `SEED`; use the SAME order seed for a batch's grading order as listed):

    bestCap(data, ['CAP-64','CAP-192','CAP-512'])            # timing only -> { arm, passes }  (null when every CAP arm was dropped)
    itemsOf(recs, arms)                                       # { items, holes }
    exportBatch({ root: '<OUT>/g1', items, holes, questions, seed: SEED.g1, orderSeed: SEED.g1Order, minFiles: 8, judgeExport })
    exportBatch({ root: '<OUT>/g2', items: itemsOf(recs, ['OFF-a','LOW',bestCapArm]).items, ..., seed: SEED.g2, orderSeed: SEED.g2, minFiles: 4 })
    exportBatch({ root: '<OUT>/cue-g1', kind: 'cues', items: itemsOf(recs, arms, { cue: CUE_IDS }).items, ..., seed: SEED.cueG1, orderSeed: SEED.cueG1Order, minFiles: 8 })
    exportBatch({ root: '<OUT>/cue-g2', kind: 'cues', ..., seed: SEED.cueG2, orderSeed: SEED.cueG2, minFiles: 3 })

`judgeExport` is `realJudgeExport` from `../../q4-1207/grade-kit/export-lean.mjs` (answers only). Cue files are the cue kit's pairs shape `{key, question, cues, answer}`.
KEY goes to `<root>/blind/`, outside `grade/` (one KEY per batch root, not the single `qt-thinking/blind/` of the PREREG: a recorded deviation).

## 4. Grade (one grader at a time, answers first)
The controller writes `<OUT>/usage.json` = `{ "pct": <5-hour usage>, "at": "<ISO time>" }` from get_usage before each batch (the gate fails closed on a missing or stale file or above 85 percent).

    node -e "import('./grade/run-graders.mjs').then(async m => { const { usageGate } = await import('./lib/usage-gate.mjs'); const f = '<OUT>/usage.json'; return m.gradeAll({ root: '<OUT>/g1', usageOk: async () => usageGate({ file: f }), activeFile: process.env.USERPROFILE + '/.claude/supervisor/ACTIVE-WORK.json' }); })"

then the same for `g2`, and with `kind: 'cues'` for `cue-g1` / `cue-g2` (frozen cue rubric + dispatch text of `sp/cue-grader`, Opus pinned). The answer grader reads the frozen wt-integrate prompt.

## 5. Tally
    node tally.mjs --out <OUT> --g1 <OUT>/g1 --cue-g1 <OUT>/cue-g1 [--g2 <OUT>/g2] [--cue-g2 <OUT>/cue-g2] [--router-log <file> --timeline <interview60.timeline.json>] [--write]
`--cue-g1` is required (cue-wrong is a deciding G input); `--allow-partial` makes every label INCONCLUSIVE instead of refusing. Label (b) is used only when the 3 long-question turns calibrate to RH05/RH07/RH09; label (c) is not run (no parser).
The report ends with the section 12 metrics. `--write` puts `TALLY.md` in `<OUT>`.

## Layout
- `config.mjs` every frozen number. `lib/body.mjs` request bodies. `lib/clients.mjs` the llama client (S/C/A caps). `ask.mjs` one record.
- `probe.mjs`, `lib/probe-checks.mjs` Phase 0. `run.mjs`, `lib/block.mjs`, `lib/schedule.mjs` the run. `lib/gates.mjs` pure gates; `lib/serverctl.mjs` server control, memory watch, gate-tool wrappers (tested with a fake machine); `env.mjs` the real machine (never run in tests).
- `export.mjs`, `lib/tally-core.mjs`, `lib/routing.mjs`, `lib/router-labels.mjs`, `lib/tally-load.mjs`, `lib/metrics.mjs`, `lib/cue-score.mjs`, `lib/usage-gate.mjs`, `tally.mjs`.
