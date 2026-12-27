// THIS CALLS THE GEMINI API when run for real. --plan calls nothing. One model per process (both models run in parallel, in two processes).
// The key reaches the runner through `node --env-file=<MAIN .env>` only (never read or printed here). Every fetch goes through fetch-ledger.mjs
// (cap per model, daily-quota stop). Resumable per id from disk. Derived from af/bench/run-bench.mjs.
//   node run-bench.mjs --model m35|m31 [--plan] [--cap N] [--resume]
// Daily-quota stop (a 429 whose recorded quotaId contains PerDay) or a model reaching its cap: writes VOID.json and stops. Pass finish != STOP counts as a hole and is re-asked (passes 2 and 3).
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { D, MAIN, GOLDEN, MODELS, MKS, TARGET, readJson, sha12, loadLive40, expectedIds, readDesign, runsFor, incomplete, REG_SHA12, registrationSha12, distShas } from './common.mjs';
import { readLedger, attemptsOf, dailyHit } from './ledger-core.mjs';
import { holeProblems } from './bars.mjs';
import { voidFile, resumeFile, activeVoids, voidOf, resumeProblem, capFor, otherStops } from './void-state.mjs';

const armFile = (arm) => path.join(D.arms, `captured.${arm}.json`);
export const outInGolden = (r) => path.join(GOLDEN, `interview60.answers.${MODELS[r.mk].id}_${r.tag}.json`);
export const outInRuns = (r) => path.join(D.runs, `${r.tag}.json`);
/** The ids a runner invocation answers. */
export const idsOfRun = (r, ids) => (r.only === 'ALL' ? ids : [r.only]);
/** drops stored answers that are holes by finish (not STOP) so the runner asks them again; returns how many. Pure on the store object. An empty STOP answer is kept (review I4). */
export function stripUnfinished(store) {
    let n = 0;
    for (const id of Object.keys(store)) if (store[id] && !store[id].transientError && store[id].finish !== 'STOP') { delete store[id]; n++; }
    return n;
}
/** The runner's argv for one invocation: --only is exactly the ids still missing or unfinished (an empty STOP answer is not re-asked, I4). */
export const runnerArgv = ({ preload, envFile, script, mk, r, armPath, left }) => ['--import', preload, '--env-file=' + envFile, script, '--model', MODELS[mk].id, '--thinking', MODELS[mk].thinking, '--tag', r.tag, '--captured', armPath, '--only', left.join(',')];
/** Decides whether a launch may happen. Pure on the ledger records. */
export function mayLaunch(recs, model, cap) {
    const d = dailyHit(recs);
    if (d) return { ok: false, why: 'daily', detail: `a daily-quota 429 is on record (${d.model})` };
    const used = attemptsOf(recs, model);
    if (used >= cap) return { ok: false, why: 'cap', detail: `${model} used ${used} of its cap ${cap}` };
    return { ok: true, used };
}
export const effectiveCap = ({ argCap, resumed, voidReason }) => capFor({ argCap: argCap ?? null, resumed, voidReason }).cap;

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const argv = process.argv.slice(2);
    const refuse = (m) => { console.log(`REFUSED: ${m}`); process.exit(2); };
    const arg = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
    const mk = arg('--model');
    if (!MODELS[mk]) refuse(`--model ${MKS.join('|')} is required`);
    const plan = argv.includes('--plan'), resume = argv.includes('--resume');
    const argCap = arg('--cap') ? Number(arg('--cap')) : null;
    const design = readDesign();
    const manifest = readJson(path.join(D.arms, 'manifest.json'));
    if (registrationSha12() !== REG_SHA12 || manifest.registrationSha12 !== REG_SHA12) refuse('the registration changed after the arms were built');
    if (manifest.design !== design.name) refuse('manifest design differs from design.json');
    if (JSON.stringify(distShas()) !== JSON.stringify(manifest.distSha16)) refuse('the dist filters differ from the ones recorded at build-arms (registration section 4, Dist)');
    for (const a of ['C', 'T']) if (sha12(fs.readFileSync(armFile(a))) !== manifest[a === 'C' ? 'capturedSha12' : 'transformedSha12']) refuse(`arms file ${a} differs from its manifest sha`);
    const script = `${GOLDEN}/interview60.answers.mjs`, envFile = `${MAIN}/.env`;
    if (!fs.existsSync(script)) refuse(`${script} not found`);
    if (!fs.existsSync(envFile)) refuse(`${envFile} not found (the key file; only its path is used)`);
    const ids = expectedIds(await loadLive40(), JSON.parse(fs.readFileSync(armFile('C'), 'utf8')));
    const runs = runsFor(design, mk);
    const voids = activeVoids();
    const voidInfo = voidOf(voids, mk);
    const resumeRec = fs.existsSync(resumeFile) ? readJson(resumeFile) : null;
    let resumed = false;
    if (voidInfo && !resume) refuse(`${voidInfo.file} exists (${voidInfo.reason}): this model stopped. A resume is allowed once per model, before 14:00 TST, only for a VOID by holes, transient errors or a cap (--resume)`);
    if (resume) { const rp = resumeProblem({ voidInfo, resumeRec, mk, nowMs: Date.now() }); if (rp) refuse(rp); resumed = true; }
    const capR = capFor({ argCap, resumed, voidReason: voidInfo?.reason });
    if (capR.problem) refuse(capR.problem);
    const cap = capR.cap;
    const model = MODELS[mk].id;
    const recs0 = readLedger(D.ledger);
    console.log(`bench ${design.name}: ${model} ${MODELS[mk].thinking}; ${runs.length} runner invocations; cap ${cap} attempts (used so far ${attemptsOf(recs0, model)})${resumed ? '; RESUME' : ''}; key file path only`);
    for (const r of runs) {
        const have = fs.existsSync(outInRuns(r)) ? readJson(outInRuns(r)) : null;
        console.log(`  ${r.tag}: arm ${r.arm} rep ${r.rep} ${r.only === 'ALL' ? `${ids.length} ids` : r.only}; ${have ? `existing file, missing ${incomplete(have, idsOfRun(r, ids)).length}` : 'new'}`);
    }
    if (plan) { console.log('PLAN only: nothing spawned'); process.exit(0); }
    for (const r of runs) if (fs.existsSync(outInGolden(r))) refuse(`a stale ${path.basename(outInGolden(r))} sits in MAIN's golden folder: the runner would silently resume it; move it away`);
    const stop = (reason, resumable, detail) => { fs.writeFileSync(voidFile(mk), JSON.stringify({ reason, resumable, model, detail, at: new Date().toISOString() })); console.log(`VOID (${reason}): ${detail}. ${path.basename(voidFile(mk))} written; this model stops.`); process.exit(3); };
    if (resumed) { fs.renameSync(path.join(path.dirname(D.void), voidInfo.file), path.join(path.dirname(D.void), `VOID.${mk}.prev.json`)); fs.writeFileSync(resumeFile, JSON.stringify({ at: new Date().toISOString(), models: { ...(resumeRec?.models ?? {}), [mk]: cap } })); }
    fs.mkdirSync(D.runs, { recursive: true });
    const preload = pathToFileURL(path.join(path.dirname(fileURLToPath(import.meta.url)), 'fetch-ledger.mjs')).href;
    const cmd = (r, left) => runnerArgv({ preload, envFile, script, mk, r, armPath: armFile(r.arm), left });
    for (const r of runs) {
        const want = idsOfRun(r, ids);
        let have = fs.existsSync(outInRuns(r)) ? readJson(outInRuns(r)) : null;
        if (have && stripUnfinished(have) >= 0 && incomplete(have, want).length === 0) { console.log(`${r.tag}: complete, skipped`); continue; }
        if (have) fs.copyFileSync(outInRuns(r), outInGolden(r));
        let left = incomplete(have ?? {}, want);
        for (let pass = 0; pass < 3 && left.length; pass++) {
            if (fs.existsSync(outInGolden(r))) { const s = readJson(outInGolden(r)); if (stripUnfinished(s)) fs.writeFileSync(outInGolden(r), JSON.stringify(s, null, 1)); }
            const os = otherStops(activeVoids(), mk); if (os) { if (fs.existsSync(outInGolden(r))) { fs.copyFileSync(outInGolden(r), outInRuns(r)); fs.rmSync(outInGolden(r)); } refuse(os); }
            const may = mayLaunch(readLedger(D.ledger), model, cap);
            if (!may.ok) { if (fs.existsSync(outInGolden(r))) { fs.copyFileSync(outInGolden(r), outInRuns(r)); fs.rmSync(outInGolden(r)); } stop(may.why === 'daily' ? 'daily' : 'cap', may.why === 'cap', may.detail); }
            const p = spawnSync(process.execPath, cmd(r, left), { cwd: MAIN, encoding: 'utf8', maxBuffer: 64 << 20, env: { ...process.env, NATIVELY_ROSTER: 'live40', LEDGER_FILE: D.ledger, LEDGER_MODEL: model, LEDGER_CAP: String(cap) } });
            const store = fs.existsSync(outInGolden(r)) ? readJson(outInGolden(r)) : {};
            left = incomplete(store, want);
            console.log(`${r.tag}: pass ${pass + 1} exit ${p.status}; ${want.length - left.length}/${want.length} complete${left.length ? `; missing ${left.length}` : ''}`);
            if (p.status === 87) { if (fs.existsSync(outInGolden(r))) { fs.copyFileSync(outInGolden(r), outInRuns(r)); fs.rmSync(outInGolden(r)); } const why = dailyHit(readLedger(D.ledger)) ? 'daily' : 'cap'; stop(why, why === 'cap', `the ledger preload stopped the runner (${why})`); }
            if (p.status !== 0 && p.status !== null) { console.log(`${r.tag}: runner exit ${p.status}; stopping (stderr last line: ${(p.stderr || '').trim().split('\n').pop().slice(0, 160)})`); break; }
        }
        if (fs.existsSync(outInGolden(r))) { fs.copyFileSync(outInGolden(r), outInRuns(r)); fs.rmSync(outInGolden(r)); }
        if (left.length) console.log(`${r.tag}: ${left.length} hole(s) after 3 passes (ids: ${left.join(',')})`);
    }
    // hole accounting for this model only (the other model's process does its own); VOID by holes is resumable
    const A = { [mk]: Object.fromEntries(['C', 'T'].map((arm) => [arm, {}])) };
    for (const r of runs) { const f = outInRuns(r); const s = fs.existsSync(f) ? readJson(f) : {}; (A[mk][r.arm][r.rep] ??= {}); for (const id of idsOfRun(r, ids)) A[mk][r.arm][r.rep][id] = { hole: incomplete(s, [id]).length > 0 }; }
    const probs = holeProblems(design, ids, A, [mk]);
    console.log(`ledger attempts for ${model}: ${attemptsOf(readLedger(D.ledger), model)} of cap ${cap}`);
    if (probs.length) stop('holes', true, probs.join('; '));
    console.log(`bench ${mk}: all runs finished; holes within the registered limits`);
}
