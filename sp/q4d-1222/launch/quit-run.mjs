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
try {
    facts.vramIdle = vram(); facts.ollamaStart = ollamaModels();
    say('RUN C: end meeting, second meeting, quit inside a meeting (Qwen4)');
    const C = facts.runs.C = { started: startApp({ NATIVELY_LOCAL_LLAMA: undefined }) }; C.ready = await waitFor(/local backup: llama/, 200_000, 'llama backup');
    if (C.ready) { const main = electronMain(), p1 = llamaProcs().map((p) => p.pid); C.p1 = p1.length;
        C.end = await mainEval(main, api('endMeeting()')); C.goneMs = await until(() => !p1.some(alive), 20_000); await sleep(4000); C.vramAfterEnd = vram(); C.appAlive = alive(main);
        C.start2 = await mainEval(main, api('startMeeting()')); C.ready2Ms = await until(() => countLog(/local backup: llama/g) >= 2, 200_000); const p2 = llamaProcs().map((p) => p.pid); C.p2 = p2.length;
        C.quit = await mainEval(main, QUIT); C.quitGoneMs = await until(() => !p2.some(alive), 20_000); C.appGoneMs = await until(() => !alive(main), 20_000); await sleep(1000); C.llamaLeft = llamaProcs().length; C.vramAfterQuit = vram(); C.pidFileLeft = fs.existsSync(path.join(process.env.USERPROFILE, '.natively', 'llama-server.pid')); }
    keepLog('runC'); stopApp('C'); save(); await sleep(4000);
    say('RUN D: Ollama fallback, quit inside the meeting');
    const D = facts.runs.D = { started: startApp({ NATIVELY_LOCAL_LLAMA: undefined, NATIVELY_LLAMA_MODEL: 'C:\\missing\\none.gguf' }) }; D.ready = await waitFor(/local backup: ollama/, 300_000, 'ollama backup');
    if (D.ready) { const main = electronMain(); D.psBefore = ollamaModels(); D.quit = await mainEval(main, QUIT); D.appGoneMs = await until(() => !alive(main), 20_000); D.psEmptyMs = await until(() => ollamaModels()?.length === 0, 15_000); D.psAfter = ollamaModels(); await sleep(2000); D.vramAfter = vram(); }
    keepLog('runD'); stopApp('D'); save();
} catch (e) { facts.error = String(e?.message ?? e).slice(0, 300); say(`ERROR ${facts.error}`); } finally { stopApp('end'); save(); }
const C = facts.runs.C ?? {}, D = facts.runs.D ?? {}, chk = (n, g, x) => { console.log(`${g ? 'PASS' : 'FAIL'} ${n}  ${x}`); return g; };
const res = [chk('P6a end meeting -> llama gone <=5 s, app stays', C.p1 === 1 && C.goneMs !== null && C.goneMs <= 5000 && C.appAlive === true, `gone ${C.goneMs} ms, VRAM ${facts.vramIdle} -> ${C.vramAfterEnd}, reply ${C.end}`),
    chk('P6b second meeting loads Qwen4 again', C.ready2Ms !== null && C.p2 === 1, `ready again ${C.ready2Ms} ms, servers ${C.p2}, reply ${C.start2}`),
    chk('P6c quit inside a meeting -> llama gone <=5 s, app gone', C.quitGoneMs !== null && C.quitGoneMs <= 5000 && C.appGoneMs !== null && C.llamaLeft === 0, `llama ${C.quitGoneMs} ms, app +${C.appGoneMs} ms, left ${C.llamaLeft}, VRAM ${C.vramAfterQuit}`),
    chk('P6d fallback quit -> Ollama empty', D.psBefore?.length === 1 && D.psAfter?.length === 0 && D.appGoneMs !== null, `before ${JSON.stringify(D.psBefore)} empty +${D.psEmptyMs} ms after, app gone ${D.appGoneMs} ms, VRAM ${D.vramAfter}`)];
console.log(facts.error ? `ERROR ${facts.error}` : res.every(Boolean) ? 'QUIT PASS (4/4)' : 'QUIT NOT ALL PASS'); process.exit(res.every(Boolean) && !facts.error ? 0 : 1);
