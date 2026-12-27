// probe-run.mjs (live4-router): helpers from smoke-run.mjs; see the section below.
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

// ---------------------------------------------------------------- q4-default real-setup probe (PLAN section 6, P1-P6), flag UNSET.
// Head (helpers) copied from n5-1216/launch/smoke-run.mjs. Run A = P1-P4 + P6 (Qwen4), run B = P5 + P6 (forced Ollama fallback).
const FFMPEG_CFG = await import(new URL('../../q4-1210/night/config.mjs', import.meta.url).href);
const EYE = await import(new URL('../../q4-1210/night/harness.mjs', import.meta.url).href);
const HERE2 = path.dirname(fileURLToPath(import.meta.url));
const eye = () => { const f = EYE.newestLog(FFMPEG_CFG.BC_LOGS); return f ? EYE.effectStateFromLog(fs.readFileSync(f, 'utf8')) : 'unknown'; };
const pagefile = () => Number(ps('(Get-CimInstance Win32_PageFileUsage | Measure-Object CurrentUsage -Sum).Sum'));
const pagefileAlloc = () => Number(ps('(Get-CimInstance Win32_PageFileUsage | Measure-Object AllocatedBaseSize -Sum).Sum'));
const frames = [];
const cam = spawn(FFMPEG_CFG.FFMPEG, ['-hide_banner', '-loglevel', 'error', '-nostats', '-progress', 'pipe:1', '-f', 'dshow', '-rtbufsize', '64M', '-framerate', '30', '-i', `video=${FFMPEG_CFG.CAM.device}`, '-f', 'null', '-'], { stdio: ['ignore', 'pipe', 'ignore'] });
cam.stdout.on('data', (d) => { for (const m of String(d).matchAll(/frame=\s*(\d+)/g)) frames.push([Date.now(), Number(m[1])]); });
const fpsOver = (a, b) => { const f = frames.filter(([t]) => t >= a && t <= b); return f.length > 2 ? +(1000 * (f.at(-1)[1] - f[0][1]) / (f.at(-1)[0] - f[0][0])).toFixed(1) : null; };
const sampler = (tag) => { const f = path.join(OUT, `${tag}.rows.jsonl`); fs.writeFileSync(f, ''); const c = spawn(process.execPath, [path.join(HERE2, '..', '..', 'muse-1221', 'sampler.mjs'), '0', f], { stdio: 'ignore' });
    return () => { c.kill(); const r = fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); if (!r.length) return { n: 0 }; return { n: r.length, commitPeak: Math.max(...r.map((x) => x.commit)), limitStart: r[0].limit, limitEnd: r.at(-1).limit, pctPeak: +Math.max(...r.map((x) => 100 * x.commit / x.limit)).toFixed(1), availLow: Math.min(...r.map((x) => x.availMB)), vramFreeLow: Math.min(...r.map((x) => x.vf)) }; }; };
const mkWav = (name, n, gap) => { const w = path.join(OUT, name); execFileSync(process.execPath, [path.join(HERE2, 'mk-smoke-wav.mjs'), w, String(n), String(gap)], { cwd: PROJ, stdio: 'inherit' }); return w; };
const tasks = (img) => execFileSync('tasklist', ['/fi', `imagename eq ${img}`, '/fo', 'csv', '/nh'], { encoding: 'utf8' }).split(/\r?\n/).filter((l) => l.toLowerCase().includes(img)).length;
async function closeApp(R) {   // P6: graceful close (tray-quit path); llama gone within 5 s of the electron main going
    const pids = llamaProcs().map((p) => p.pid), main = electronMain(), alive = (p) => { try { process.kill(p, 0); return true; } catch (e) { return e?.code === 'EPERM'; } };
    R.llamaPids = pids.length; const t = Date.now();
    if (main) { try { execFileSync('taskkill', ['/PID', String(main)], { stdio: 'ignore' }); } catch { /* closing */ } const end = t + 30_000; while (Date.now() < end && alive(main)) await sleep(100); R.gracefulExited = !alive(main); R.exitMs = Date.now() - t; }
    if (!R.gracefulExited) stopApp('forced');
    const t2 = Date.now(); while (Date.now() < t2 + 15_000 && pids.some(alive)) await sleep(100);
    R.llamaGoneAfterExitMs = pids.some(alive) ? null : Date.now() - t2; await sleep(3000); R.llamaLeft = llamaProcs().length; R.ollamaPsAfter = ollamaModels(); R.vramAfter = vram();
}
const both = (n) => Array.from({ length: n }, (_, i) => `both@${i + 1}`).join(',');
try {
    await sleep(8000);
    const wavA = mkWav('probeA.wav', 10, 11), wavB = mkWav('probeB.wav', 3, 11);
    facts.flagInParentEnv = 'NATIVELY_LOCAL_LLAMA' in process.env; facts.eyeStart = eye(); facts.vramIdle = vram(); facts.ollamaStart = ollamaModels();
    say('RUN A: flag UNSET, every Gemini leg fails (both@1..12): P1-P4, P6');
    const A = facts.runs.A = { pageBefore: pagefile(), pageAllocBefore: pagefileAlloc() }; const stopA = sampler('A');
    const tA = Date.now(); A.started = startApp({ NATIVELY_LOCAL_LLAMA: undefined, NATIVELY_DRILL_GEMINI_FAIL: both(12) }); A.startMs = Date.now() - tA;
    A.settled = A.started && await waitFor(/local backup: /, 300_000, 'local backup line');
    if (A.settled) { await sleep(3000); A.eye = eye(); A.llama = llamaProcs(); A.ollamaPs = ollamaModels(); const t0 = Date.now(); await playWav(wavA); await sleep(20_000); A.fps = fpsOver(t0, Date.now()); A.eyeEnd = eye(); }
    A.pageAfter = pagefile(); A.pageAllocAfter = pagefileAlloc(); A.res = stopA(); keepLog('runA-before-close'); await closeApp(A); keepLog('runA'); stopApp('A'); save(); await sleep(5000);
    say('RUN B: flag UNSET, model path missing -> forced Ollama fallback: P5, P6');
    const B = facts.runs.B = { pageBefore: pagefile(), pageAllocBefore: pagefileAlloc(), commitBefore: Number(ps("[math]::Round((Get-Counter '\\Memory\\Committed Bytes').CounterSamples[0].CookedValue/1MB)")) }; const stopB = sampler('B');
    B.started = startApp({ NATIVELY_LOCAL_LLAMA: undefined, NATIVELY_LLAMA_MODEL: 'C:\\missing\\none.gguf', NATIVELY_DRILL_GEMINI_FAIL: both(5) });
    B.settled = B.started && await waitFor(/local backup: /, 300_000, 'local backup line');
    if (B.settled) { await sleep(3000); B.ownLlama = llamaProcs().length; B.ollamaPs = ollamaModels(); await playWav(wavB); await sleep(20_000); }
    B.pageAfter = pagefile(); B.pageAllocAfter = pagefileAlloc(); B.res = stopB(); keepLog('runB-before-close'); await closeApp(B); keepLog('runB'); stopApp('B'); save();
} catch (e) { facts.error = String(e?.message ?? e).slice(0, 300); say(`ERROR ${facts.error}`); } finally {
    for (const l of llamaProcs()) if (/--port\s+8092/.test(l.cmd)) { try { execFileSync('taskkill', ['/F', '/PID', String(l.pid)], { stdio: 'ignore' }); facts.cleanupKilledLlama = (facts.cleanupKilledLlama ?? 0) + 1; } catch { /* gone */ } }
    stopApp('end'); cam.kill(); save(); say(`facts written ${path.join(OUT, 'facts.json')}`);
}
process.exit(facts.error ? 1 : 0);
