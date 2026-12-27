// probe-run.mjs (q4d-1222): helpers from smoke-run.mjs; see the section below.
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
// quit-run: PLAN P6 through the app's OWN paths. The main process inspector is opened (process._debugProcess), then:
//   C  meeting -> renderer electronAPI.endMeeting() -> llama gone; second meeting -> llama ready again; then app.quit() with the meeting on -> llama gone, app gone
//   D  forced Ollama fallback -> app.quit() with the meeting on -> /api/ps empty, read BEFORE the harness stop (which releases Ollama itself)
const alive = (p) => { try { process.kill(p, 0); return true; } catch (e) { return e?.code === 'EPERM'; } };
const until = async (f, ms) => { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) return Date.now() - t; await sleep(100); } return null; };
const countLog = (re) => (logText().match(re) ?? []).length;
async function mainEval(pid, expression) {
    process._debugProcess(pid); let url = null; await until(async () => { try { const l = await (await fetch('http://127.0.0.1:9229/json/list')).json(); url = l[0]?.webSocketDebuggerUrl; return !!url; } catch { return false; } }, 10_000);
    if (!url) throw new Error('main inspector did not open');
    return new Promise((ok, bad) => { const ws = new WebSocket(url); const t = setTimeout(() => ok('no-reply'), 20_000);
        ws.onopen = () => ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true, includeCommandLineAPI: true } }));
        ws.onmessage = (m) => { const j = JSON.parse(m.data); if (j.id !== 1) return; clearTimeout(t); try { ws.close(); } catch { /* closing */ } j.result?.exceptionDetails ? bad(new Error(String(j.result.exceptionDetails.exception?.description ?? j.result.exceptionDetails.text).slice(0, 200))) : ok(j.result?.result?.value); }; ws.onerror = () => { clearTimeout(t); ok('socket-closed'); }; });
}
const E = `require('electron')`;
const api = (call) => `(async () => { const w = ${E}.BrowserWindow.getAllWindows().find((x) => /^http|^file/.test(x.webContents.getURL())); return JSON.stringify(await w.webContents.executeJavaScript(${JSON.stringify('window.electronAPI.' + call)})); })()`;
const QUIT = `(() => { const { app } = ${E}; setTimeout(() => app.quit(), 50); return 'quitting'; })()`;

// crash-run (PLAN-restart section 6): kill OUR llama-server mid-meeting; Qwen4 must come back once, serve a leg, not come back after a second kill, and be gone after the meeting.
const FF = await import(new URL('../../q4-1210/night/config.mjs', import.meta.url).href), HERE2 = path.dirname(fileURLToPath(import.meta.url));
const frames = []; const cam = spawn(FF.FFMPEG, ['-hide_banner', '-loglevel', 'error', '-nostats', '-progress', 'pipe:1', '-f', 'dshow', '-rtbufsize', '64M', '-framerate', '30', '-i', `video=${FF.CAM.device}`, '-f', 'null', '-'], { stdio: ['ignore', 'pipe', 'ignore'] });
cam.stdout.on('data', (d) => { for (const m of String(d).matchAll(/frame=\s*(\d+)/g)) frames.push([Date.now(), Number(m[1])]); });
const fpsOver = (a, b) => { const f = frames.filter(([t]) => t >= a && t <= b); return f.length > 2 ? +(1000 * (f.at(-1)[1] - f[0][1]) / (f.at(-1)[0] - f[0][0])).toFixed(1) : null; };
const wav = path.join(OUT, 'crash.wav'); execFileSync(process.execPath, [path.join(HERE2, 'mk-smoke-wav.mjs'), wav, '3', '12'], { cwd: PROJ, stdio: 'inherit' });
const kill = (pid) => execFileSync('taskkill', ['/F', '/PID', String(pid)], { stdio: 'ignore' }), pidFile = path.join(process.env.USERPROFILE, '.natively', 'llama-server.pid');
const X = facts.runs.X = {}; const chk = (n, g, x) => { console.log(`${g ? 'PASS' : 'FAIL'} ${n}  ${x}`); return g; };
try {
    await sleep(5000); X.ollamaStart = ollamaModels();
    X.started = startApp({ NATIVELY_LOCAL_LLAMA: undefined, NATIVELY_DRILL_GEMINI_FAIL: Array.from({ length: 10 }, (_, i) => `both@${i + 1}`).join(',') }); X.ready = await waitFor(/local backup: llama/, 200_000, 'llama backup');
    if (X.ready) { await sleep(2000); const main = electronMain(), p1 = llamaProcs().map((p) => p.pid); X.p1 = p1; const t0 = Date.now(); kill(p1[0]);
        const played = playWav(wav);   // questions arrive during the reload and after it
        X.backMs = await until(() => /local backup: llama \(restarted after/.test(logText()), 75_000); X.fpsReload = fpsOver(t0, Date.now()); await played; await sleep(X.backMs ? 9000 : 1000);
        const p2 = llamaProcs().map((p) => p.pid); X.p2 = p2; X.pidFileOk = fs.existsSync(pidFile) && JSON.parse(fs.readFileSync(pidFile, 'utf8')).pid === p2[0]; X.crashLog = fs.existsSync(path.join(process.env.USERPROFILE, '.natively', 'llama-server.log.crash')); X.ps = ollamaModels(); X.vramReady = vram();
        const log = logText(), cut = log.indexOf('restarted after'); X.legsAfter = cut < 0 ? 0 : (log.slice(cut).match(/won by qwen-local/g) ?? []).length; X.skips = (log.match(/qwen leg: skipped reason=llama-\w+/g) ?? []).slice(0, 6);
        if (p2.length) { const w0 = playWav(wav); await w0; await sleep(5000); X.legsAfter2 = (logText().slice(cut).match(/won by qwen-local/g) ?? []).length; X.firsts = [...logText().slice(cut).matchAll(/qwen leg: first token at \d+ms \(leg (\d+)ms\)/g)].map((m) => Number(m[1])); kill(p2[0]); await sleep(25_000); X.afterSecond = llamaProcs().length; }
        X.end = await mainEval(main, api('endMeeting()')); await sleep(6000); X.left = llamaProcs().length; X.vramEnd = vram(); await mainEval(main, QUIT); X.appGoneMs = await until(() => !alive(main), 15_000); }
    keepLog('runX'); stopApp('X'); save();
} catch (e) { facts.error = String(e?.message ?? e).slice(0, 300); } finally { cam.kill(); stopApp('end'); save(); }
console.log((logText().match(/^.*local (llama|backup): .*$/gm) ?? []).slice(-24).map((l) => l.slice(11, 170)).join('\n'));
const r = [chk('R1 back within 60 s of the kill', X.backMs !== null && X.backMs !== undefined && X.backMs <= 60_000, `${X.backMs} ms`), chk('R2 one new server, pid file and crash log right, Ollama empty', X.p2?.length === 1 && X.p2[0] !== X.p1?.[0] && X.pidFileOk && X.crashLog && X.ps?.length === 0, `servers ${X.p2?.length} pidfile ${X.pidFileOk} crashlog ${X.crashLog} ps ${JSON.stringify(X.ps)}`),
    chk('R3 a Qwen4 leg answers after the restart', (X.legsAfter2 ?? 0) >= 1, `legs ${X.legsAfter2}, first words ${X.firsts?.join('/')} ms; during the gap: ${X.skips?.join(', ')}`), chk('R4 Broadcast during the reload >= 20 fps', X.fpsReload >= 20, `${X.fpsReload} fps`),
    chk('R5 second crash: no second restart', X.afterSecond === 0, `servers ${X.afterSecond}`), chk('R6 meeting end and quit leave nothing', X.left === 0 && X.appGoneMs !== null && X.appGoneMs !== undefined, `left ${X.left}, VRAM ${X.vramEnd}, app gone ${X.appGoneMs} ms`)];
console.log(facts.error ? `ERROR ${facts.error}` : r.every(Boolean) ? 'CRASH PASS (6/6)' : 'CRASH NOT ALL PASS'); process.exit(r.every(Boolean) && !facts.error ? 0 : 1);
