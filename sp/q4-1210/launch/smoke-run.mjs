// smoke-run.mjs: the live part of the DESIGN smoke. Four app launches from the WT, one short wav (mk-smoke-wav.mjs), facts + log copies written to
// <out>\smoke-<stamp>\ for check-smoke.mjs. Run only by launch-smoke.cmd (a scheduled task, real AppData), through run-with-main-env.mjs, cwd = the WT.
//   A  llama ON, guard default, drills both@2 + meta@3: observations 1 2 3 4 5, then a graceful close (6)
//   B  llama OFF, NATIVELY_ANSWER_GUARD=0 (control for 1 and the flag-off run for 7)
//   C  llama ON, no drill: observation 8, hard kill of the electron main (no /T), llama must be gone within 5 s
//   D  llama ON again: the next start after the kill logs nothing stale (or `stale killed`), then closed
// It never prints keys, prompts or answers. Cleanup at the end only kills a llama-server.exe whose command line carries `--port 8092` (ours).
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const PROJ = process.cwd();
const HARNESS = path.join(PROJ, 'electron', 'test', 'golden', 'interview60.run.mjs');
const DEBUG_LOG = path.join(PROJ, 'natively_debug.log');
const OUTROOT = path.resolve(process.argv[2] ?? 'launch-out');
const STAMP = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const OUT = path.join(OUTROOT, `smoke-${STAMP}`);
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUTROOT, 'LATEST-SMOKE.txt'), OUT);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const say = (s) => console.log(`SMOKE  ${new Date().toISOString()}  ${s}`);
const facts = { stamp: STAMP, runs: {} };
const save = () => fs.writeFileSync(path.join(OUT, 'facts.json'), JSON.stringify(facts, null, 1));
const ps = (cmd) => execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', cmd], { encoding: 'utf8', timeout: 60_000 }).trim();
const vram = () => Number(execFileSync('nvidia-smi', ['--query-gpu=memory.used', '--format=csv,noheader,nounits'], { encoding: 'utf8' }).trim().split(/\r?\n/)[0]);
const logText = () => { try { return fs.readFileSync(DEBUG_LOG, 'utf8'); } catch { return ''; } };
const procs = (names) => {
    const out = ps(`Get-CimInstance Win32_Process | Where-Object { $_.Name -in ${names.map((n) => `'${n}'`).join(',')} } | Select-Object Name,ProcessId,ParentProcessId,CommandLine | ConvertTo-Json -Compress`);
    if (!out) return [];
    const j = JSON.parse(out);
    return Array.isArray(j) ? j : [j];
};
const llamaProcs = () => procs(['llama-server.exe']).map((p) => ({ pid: p.ProcessId, cmd: String(p.CommandLine ?? '') })).filter((p) => /natively-models[\\/]llama\.cpp/i.test(p.cmd));   // 12-11: OUR server only (Ollama ships its own llama-server.exe)
const electronMain = () => procs(['electron.exe']).find((p) => !/--type=/.test(String(p.CommandLine ?? '')))?.ProcessId ?? null;
const ollamaModels = () => { try { return (JSON.parse(execFileSync('curl.exe', ['-s', '--max-time', '5', 'http://127.0.0.1:11434/api/ps'], { encoding: 'utf8' })).models ?? []).map((m) => m.name); } catch { return null; } };
async function waitFor(re, ms, label) {
    const end = Date.now() + ms;
    while (Date.now() < end) { if (re.test(logText())) return true; await sleep(1000); }
    say(`timeout waiting for ${label}`); return false;
}
function startApp(extraEnv) {
    const env = { ...process.env, ...extraEnv };
    for (const [k, v] of Object.entries(extraEnv)) if (v === undefined) delete env[k];
    const r = execFileSync(process.execPath, [HARNESS, 'app:start'], { cwd: PROJ, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], timeout: 400_000 });
    return /listening in Auto/.test(r);
}
// 12-11 instrumentation: what app:stop printed, and the electron / llama-server / watchdog processes (pid, parent) just before and 5 s after it
const tree = () => procs(['electron.exe', 'llama-server.exe']).map((p) => ({ name: p.Name, pid: p.ProcessId, ppid: p.ParentProcessId, wd: /ELECTRON_RUN_AS_NODE|-e /.test(String(p.CommandLine ?? '')) && !/--type=/.test(String(p.CommandLine ?? '')) ? 'maybe' : undefined, type: (/--type=(\w+)/.exec(String(p.CommandLine ?? '')) ?? [])[1] }));
const stopApp = (tag = 'stop') => {
    const rec = { tag, at: new Date().toISOString(), before: tree(), out: '' };
    try { rec.out = execFileSync(process.execPath, [HARNESS, 'app:stop'], { cwd: PROJ, encoding: 'utf8' }); } catch (e) { rec.out = String(e?.stdout ?? '') + ' [exit ' + (e?.status ?? '?') + ']'; }
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5000);
    rec.after5s = tree(); (facts.stops ??= []).push(rec);
};
function playWav(wav) {
    const script = `$p = New-Object Media.SoundPlayer ${JSON.stringify(wav)}; $p.Load(); $p.PlaySync()`;
    return new Promise((resolve, reject) => { const c = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { stdio: 'ignore' }); c.on('error', reject); c.on('close', resolve); });
}
const keepLog = (name) => fs.copyFileSync(DEBUG_LOG, path.join(OUT, `${name}.debug.log`));

// the short wav, built from the WT's own clips
const WAV = path.join(OUT, 'smoke-short.wav');
execFileSync(process.execPath, [path.join(path.dirname(fileURLToPath(import.meta.url)), 'mk-smoke-wav.mjs'), WAV, '6', '7'], { cwd: PROJ, stdio: 'inherit' });
const wavSec = JSON.parse(fs.readFileSync(`${WAV}.json`, 'utf8')).seconds;

try {
    // ---- RUN A
    say('RUN A: llama ON, guard default, drills both@2 and meta@3');
    facts.vramBeforeA = vram();
    const okA = startApp({ NATIVELY_LOCAL_LLAMA: '1', NATIVELY_ANSWER_GUARD: undefined, NATIVELY_DRILL_GEMINI_FAIL: 'both@2', NATIVELY_DRILL_GUARD: 'meta@3' });
    const A = facts.runs.A = { started: okA };
    A.warm = okA && await waitFor(/local llama: warm ok/, 300_000, 'llama warm ok');
    if (A.warm) {
        await sleep(3000);
        A.vramReady = vram(); A.llama = llamaProcs(); A.ollamaPs = ollamaModels();
        say(`A ready: vram ${facts.vramBeforeA} -> ${A.vramReady} MiB, llama procs ${A.llama.length}`);
        const t0 = Date.now();
        await playWav(WAV);
        A.playedMs = Date.now() - t0; A.wavSec = wavSec;
        await sleep(75_000);   // answers stream, the last guard line lands
    }
    keepLog('runA-before-close');
    // observation 6: a graceful close of the electron main (no /F): the window-close -> quit path. Meeting end itself has no env or IPC hook for a harness.
    const main = electronMain(); A.mainPid = main;
    if (main) {
        const tc = Date.now();
        try { execFileSync('taskkill', ['/PID', String(main)], { stdio: 'ignore' }); } catch { /* maybe already closing */ }
        const end = Date.now() + 30_000;
        while (Date.now() < end && electronMain()) await sleep(500);
        A.gracefulExited = !electronMain(); A.gracefulMs = Date.now() - tc;
    }
    await sleep(8000);
    A.llamaAfter = llamaProcs(); A.vramAfter = vram();
    say(`A closed: graceful=${A.gracefulExited} in ${A.gracefulMs} ms, llama procs left ${A.llamaAfter.length}, vram ${A.vramAfter} MiB`);
    keepLog('runA'); stopApp('A'); await sleep(3000); save();

    // ---- RUN B
    say('RUN B: llama OFF, NATIVELY_ANSWER_GUARD=0');
    const okB = startApp({ NATIVELY_LOCAL_LLAMA: undefined, NATIVELY_ANSWER_GUARD: '0', NATIVELY_DRILL_GEMINI_FAIL: undefined, NATIVELY_DRILL_GUARD: undefined });
    const B = facts.runs.B = { started: okB, llamaSeen: 0 };
    B.warm = okB && await waitFor(/qwen warm: ok/, 180_000, 'qwen warm ok (Ollama)');
    if (B.warm) {
        const p = playWav(WAV);
        const poll = setInterval(() => { try { B.llamaSeen += llamaProcs().length; } catch { /* sampler only */ } }, 5000);
        await p; await sleep(45_000); clearInterval(poll);
    }
    keepLog('runB'); stopApp('B'); await sleep(3000);
    try { execFileSync('curl.exe', ['-s', '--max-time', '5', '-X', 'POST', '-H', 'Content-Type: application/json', '--data-binary', JSON.stringify({ model: 'qwen3.8-27b:ud-q3_k_xl', keep_alive: 0 }), 'http://127.0.0.1:11434/api/generate'], { stdio: 'ignore' }); } catch { /* Ollama down */ }
    save();

    // ---- RUN C (orphan)
    say('RUN C: llama ON, then taskkill /F on the electron main, no /T');
    const okC = startApp({ NATIVELY_LOCAL_LLAMA: '1', NATIVELY_ANSWER_GUARD: undefined, NATIVELY_DRILL_GEMINI_FAIL: undefined, NATIVELY_DRILL_GUARD: undefined, NATIVELY_QWEN_FALLBACK: undefined });
    const C = facts.runs.C = { started: okC };
    C.warm = okC && await waitFor(/local llama: warm ok/, 300_000, 'llama warm ok');
    if (C.warm) {
        await sleep(3000);
        C.llamaBefore = llamaProcs(); C.mainPid = electronMain();
        if (C.mainPid) {
            const tk = Date.now();
            try { execFileSync('taskkill', ['/F', '/PID', String(C.mainPid)], { stdio: 'ignore' }); C.killed = true; } catch { C.killed = false; }
            const end = Date.now() + 30_000, pids = C.llamaBefore.map((p) => p.pid), alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e?.code === 'EPERM'; } };   // pin-ok: signal 0 = existence check
            let goneAt = null; while (Date.now() < end) { if (!pids.some(alive)) { goneAt = Date.now(); break; } await sleep(100); }   // 12-11: no extra CIM call inside the timing
            C.llamaGoneMs = goneAt === null ? null : goneAt - tk;
            C.llamaLeft = llamaProcs();
        }
    }
    keepLog('runC');
    for (const l of (C.llamaLeft ?? [])) { try { execFileSync('taskkill', ['/F', '/PID', String(l.pid)], { stdio: 'ignore' }); } catch { /* gone */ } }
    stopApp('C'); await sleep(5000); save();

    // ---- RUN D (the next start)
    say('RUN D: next start after the kill');
    const okD = startApp({ NATIVELY_LOCAL_LLAMA: '1', NATIVELY_ANSWER_GUARD: undefined, NATIVELY_DRILL_GEMINI_FAIL: undefined, NATIVELY_DRILL_GUARD: undefined });
    const D = facts.runs.D = { started: okD };
    await sleep(20_000);
    keepLog('runD');
    const mainD = electronMain();
    if (mainD) { try { execFileSync('taskkill', ['/PID', String(mainD)], { stdio: 'ignore' }); } catch { /* closing */ } const e = Date.now() + 30_000; while (Date.now() < e && electronMain()) await sleep(500); }
    await sleep(5000);
    D.llamaAfter = llamaProcs();
} catch (e) {
    facts.error = String(e?.message ?? e).slice(0, 300);
    say(`ERROR ${facts.error}`);
} finally {
    // cleanup: only our own llama (port 8092) and the harness's app tree
    for (const l of llamaProcs()) if (/--port\s+8092/.test(l.cmd)) { try { execFileSync('taskkill', ['/F', '/PID', String(l.pid)], { stdio: 'ignore' }); facts.cleanupKilledLlama = (facts.cleanupKilledLlama ?? 0) + 1; } catch { /* gone */ } }
    stopApp('D');
    facts.vramEnd = (() => { try { return vram(); } catch { return null; } })();
    save();
    say(`facts written ${path.join(OUT, 'facts.json')}`);
}
process.exit(facts.error ? 1 : 0);
