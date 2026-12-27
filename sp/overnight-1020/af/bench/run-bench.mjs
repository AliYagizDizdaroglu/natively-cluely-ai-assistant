// af (plan rev 2a section 3): the pipeline replay, through MAIN's runner (interview60.answers.mjs --captured ...), derived from bundle-1's run-bench.mjs.
// THIS CALLS THE GEMINI API when run for real. --plan calls nothing. The key reaches the runner through `node --env-file=<MAIN .env>` only (never read or printed here).
//   main leg  : gemini-3.5-flash-lite, thinking HIGH (as the app sends it), 3 reps interleaved C1 T1 C2 T2 C3 T3 (T = P1), 42 calls each = 252
//   back leg  : gemini-3.1-flash-lite, thinking LOW, 1 rep per arm (tags afbc, afbt), 84 calls; reported only
//   node run-bench.mjs --plan | node run-bench.mjs [--tag b1t2] | node run-bench.mjs --back [--plan]
// The runner writes its answers file INTO MAIN's golden folder (a new file name; no source is touched); this wrapper moves it to bench/runs/<tag>.json after each run and refuses to start if a
// stale file of that name sits there (the runner would silently resume it).
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { BENCH, RUNS_DIR, MAIN, GOLDEN_MAIN, readJson, sha12, loadLive40, expectedIds } from './common.mjs';

export const MAIN_MODEL = 'gemini-3.5-flash-lite', BACK_MODEL = 'gemini-3.1-flash-lite';
const armFile = (arm) => path.join(BENCH, 'arms', `captured.${arm}.json`);
export const RUNS = [['C', 1], ['T', 1], ['C', 2], ['T', 2], ['C', 3], ['T', 3]].map(([arm, rep]) => ({ arm, rep, model: MAIN_MODEL, thinking: 'HIGH', tag: `b1${arm.toLowerCase()}${rep}`, captured: armFile(arm) }));
export const BACK = [['C', 'afbc'], ['T', 'afbt']].map(([arm, tag]) => ({ arm, rep: 1, model: BACK_MODEL, thinking: 'LOW', tag, captured: armFile(arm) }));
export const outInGolden = (r) => path.join(GOLDEN_MAIN, `interview60.answers.${r.model}_${r.tag}.json`);
export const outInRuns = (r) => path.join(RUNS_DIR, `${r.tag}.json`);
/** ids without a spoken answer or holding a transient error. [] = complete. Pure. */
export function incomplete(store, ids) { return ids.filter((id) => !store?.[id]?.spoken || store[id].transientError); }

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const argv = process.argv.slice(2);
    const refuse = (m) => { console.log(`REFUSED: ${m}`); process.exit(2); };
    const plan = argv.includes('--plan'), back = argv.includes('--back');
    const only = argv.includes('--tag') ? argv[argv.indexOf('--tag') + 1] : null;
    const script = `${GOLDEN_MAIN}/interview60.answers.mjs`, envFile = `${MAIN}/.env`;
    const ids = expectedIds(await loadLive40());
    const set = back ? BACK : RUNS;
    for (const r of set) if (!fs.existsSync(r.captured)) refuse(`${r.captured} missing: run build-arms.mjs`);
    const manifest = readJson(path.join(BENCH, 'arms', 'manifest.json'));
    if (sha12(fs.readFileSync(armFile('C'))) !== manifest.capturedSha12 || sha12(fs.readFileSync(armFile('T'))) !== manifest.transformedSha12) refuse('an arms file differs from its manifest sha');
    if (!fs.existsSync(script)) refuse(`${script} not found`);
    if (!fs.existsSync(envFile)) refuse(`${envFile} not found (the key file; only its path is used)`);
    for (const r of set) if (fs.existsSync(outInGolden(r))) refuse(`a stale ${path.basename(outInGolden(r))} sits in MAIN's golden folder: the runner would silently resume it; move it away`);
    const todo = set.filter((r) => !only || r.tag === only);
    if (!todo.length) refuse(`no such tag ${only}`);
    const cmd = (r) => ['--env-file=' + envFile, script, '--model', r.model, '--thinking', r.thinking, '--tag', r.tag, '--captured', r.captured, '--only', ids.join(',')];
    console.log(`bench: ${todo.length} run(s) x ${ids.length} calls = ${todo.length * ids.length} requests (${back ? BACK_MODEL + ' LOW' : MAIN_MODEL + ' HIGH'}); runner ${path.basename(script)} in MAIN; key file path only`);
    for (const r of todo) console.log(`  ${r.tag}: arm ${r.arm === 'T' ? 'P1' : 'C'} rep ${r.rep}  ${fs.existsSync(outInRuns(r)) ? `existing file, missing ${incomplete(readJson(outInRuns(r)), ids).length}` : 'new'}`);
    if (plan) { console.log('PLAN only: nothing spawned'); process.exit(0); }
    fs.mkdirSync(RUNS_DIR, { recursive: true });
    for (const r of todo) {
        const have = fs.existsSync(outInRuns(r)) ? readJson(outInRuns(r)) : null;
        if (have && incomplete(have, ids).length === 0) { console.log(`${r.tag}: complete, skipped`); continue; }
        if (have) fs.copyFileSync(outInRuns(r), outInGolden(r));   // resume
        let left = ids;
        for (let pass = 0; pass < 3 && left.length; pass++) {
            const p = spawnSync(process.execPath, cmd(r), { cwd: MAIN, encoding: 'utf8', maxBuffer: 64 << 20, env: { ...process.env, NATIVELY_ROSTER: 'live40' } });
            const store = fs.existsSync(outInGolden(r)) ? readJson(outInGolden(r)) : {};
            left = incomplete(store, ids);
            console.log(`${r.tag}: pass ${pass + 1} exit ${p.status}; ${ids.length - left.length}/${ids.length} answered${left.length ? `; missing ${left.length}` : ''}`);
            if (p.status !== 0 && p.status !== null) { console.log(`${r.tag}: runner exit ${p.status}; stopping (stderr last line: ${(p.stderr || '').trim().split('\n').pop().slice(0, 160)})`); break; }
        }
        if (fs.existsSync(outInGolden(r))) { fs.copyFileSync(outInGolden(r), outInRuns(r)); fs.rmSync(outInGolden(r)); }
        if (left.length) { console.log(`${r.tag}: STILL INCOMPLETE (${left.length}); the chain stops here`); process.exit(1); }
    }
    console.log('bench: all requested runs complete');
}
