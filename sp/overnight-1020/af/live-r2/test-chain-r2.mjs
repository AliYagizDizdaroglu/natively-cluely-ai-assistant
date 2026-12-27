// test-chain-r2.mjs: offline test of chain-r2.mjs (amendment S5-live-r2 section 9, T5). Spawns NOTHING real: the spawn function and the runs dir are injected (temp dirs, a dummy af-dummyr2.json).
// Fail-before: the unchanged byte copy of af\live\chain.mjs runs its whole chain at import time (it would start the real run-app), so this test refuses to import any chain-r2.mjs that lacks the ENTRY GUARD marker.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const results = [];
const ck = (name, cond, extra = '') => { results.push(!!cond); console.log(`${cond ? 'OK  ' : 'FAIL'} ${name}${extra ? `  [${extra}]` : ''}`); };
const src = fs.readFileSync(path.join(HERE, 'chain-r2.mjs'), 'utf8');
const guarded = src.includes('ENTRY GUARD');
ck('chain-r2.mjs has an entry guard (importing it must not start run-app)', guarded);
if (!guarded) { console.log('TEST-CHAIN-R2 FAIL: not importing an unguarded chain-r2.mjs'); process.exit(1); }
const M = await import(pathToFileURL(path.join(HERE, 'chain-r2.mjs')).href);

const mk = () => fs.mkdtempSync(path.join(os.tmpdir(), 'chain-r2-t-'));
function fakeSpawn(codes) {
    const calls = [];
    const fn = (cmd, args, opts) => { const p = new EventEmitter(); p.pid = 40000 + calls.length; calls.push({ cmd, args, opts }); setImmediate(() => p.emit('close', codes[calls.length - 1] ?? 0)); return p; };
    fn.calls = calls; return fn;
}
const cases = [];
const run = async (files, codes = [0, 0]) => {
    const runsDir = mk(), outDir = mk();
    for (const f of files) fs.writeFileSync(path.join(runsDir, f), '{}');
    const sp = fakeSpawn(codes);
    const code = await M.main({ runsDir, outDir, spawnFn: sp });
    const out = { code, calls: sp.calls, outFiles: fs.readdirSync(outDir).sort() };
    fs.rmSync(runsDir, { recursive: true, force: true }); fs.rmSync(outDir, { recursive: true, force: true });
    return out;
};

{   // (d) refuse before spawning if any af-*r2.* exists in the runs dir
    const r = await run(['af-dummyr2.json']);
    ck('af-dummyr2.json in the runs dir: refuses, spawns nothing, writes no pid', r.code !== 0 && r.calls.length === 0 && !r.outFiles.some((f) => f.endsWith('.pid')), `exit ${r.code}, spawns ${r.calls.length}, out files [${r.outFiles}]`);
    const b = await run(['af-B0r2.json']);
    ck('af-B0r2.json in the runs dir: refuses, spawns nothing', b.code !== 0 && b.calls.length === 0);
    const a = await run(['af-L1r2.answers.json']);
    ck('af-L1r2.answers.json in the runs dir: refuses, spawns nothing', a.code !== 0 && a.calls.length === 0);
    const d = await run(['af-dryr2.json', 'af-dryr2.answers.json', 'af-dryr2L.json', 'af-B0.json', 'bare-r2.json']);
    ck('the registered dry-run files (af-dryr2.*, af-dryr2L.*), the VOID pair (af-B0, af-L1) and other r2 runs do not block', d.code === 0 && d.calls.length === 2, `exit ${d.code}, spawns ${d.calls.length}`);
}
{   // (a)-(c) names, logs, system files; B0 then L1
    const r = await run([]);
    const [c1, c2] = r.calls;
    const arg = (c, k) => c.args[c.args.indexOf(k) + 1];
    ck('spawns exactly B0 then L1 with the r2 names, --level bare, run-app.mjs, cwd et-relcheck', r.calls.length === 2 && arg(c1, '--name') === 'af-B0r2' && arg(c2, '--name') === 'af-L1r2' && c1.args[0] === 'run-app.mjs' && arg(c1, '--level') === 'bare' && /et-relcheck$/.test(c1.opts.cwd.replaceAll('\\', '/')), `names ${r.calls.map((c) => arg(c, '--name'))}`);
    const sys = (c) => arg(c, '--system-file').replaceAll('\\', '/');
    ck('the system files stay af/live/app-system.B0.txt and L1.txt', /\/af\/live\/app-system\.B0\.txt$/.test(sys(c1)) && /\/af\/live\/app-system\.L1\.txt$/.test(sys(c2)), `${path.basename(sys(c1))} ${path.basename(sys(c2))}`);
    ck('its log, pids and consoles go to the injected out dir (live-r2 by default)', ['chain.log', 'chain.pid', 'af-B0r2.console.txt', 'af-B0r2.pid', 'af-L1r2.console.txt', 'af-L1r2.pid'].every((f) => r.outFiles.includes(f)), `out files [${r.outFiles}]`);
    ck('default out dir is live-r2 (this folder)', path.resolve(M.OUT_DIR) === path.resolve(HERE));
}
{   // L1 starts only if B0 exits 0
    const r = await run([], [3, 0]);
    ck('B0 exits non-zero: L1 is not started, exit non-zero', r.calls.length === 1 && r.code !== 0 && r.outFiles.includes('chain.log'), `spawns ${r.calls.length}, exit ${r.code}`);
}
const bad = results.filter((x) => !x).length;
console.log(bad ? `TEST-CHAIN-R2 FAIL: ${bad} of ${results.length}` : `TEST-CHAIN-R2 PASS: ${results.length} checks`);
process.exit(bad ? 1 : 0);
