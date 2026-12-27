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

// freeze-run (night-1224 B): SUSPEND our llama-server mid-meeting (alive, port open, never answers). F = frozen between questions; M = frozen right after a first token.
// Observation run: prints what happened per question; no pass rule here. Order of questions = 3 per wav, 12 s apart.
const wav = path.join(OUT, 'freeze.wav'), here = path.dirname(fileURLToPath(import.meta.url)); execFileSync(process.execPath, [path.join(here, 'mk-smoke-wav.mjs'), wav, '3', '14'], { cwd: PROJ, stdio: 'inherit' });
const susp = (pid) => ps(`& '${path.join(here, 'suspend.ps1')}' -TargetPid ${pid}`);
const DR = Array.from({ length: 24 }, (_, i) => `both@${i + 1}`).join(',');
const ev = (from) => logText().slice(from).split(/\r?\n/).filter((l) => /qwen leg:|local backup:|local llama:|won by|re-ask|stall|both legs|\[llama|froz|health|no answer|ended the answer/i.test(l)).map((l) => l.replace(/^\[?/, '').slice(0, 210));
const count = (from, re) => (logText().slice(from).match(re) ?? []).length;
const health = async () => { try { const t = Date.now(); const r = await fetch('http://127.0.0.1:8092/health', { signal: AbortSignal.timeout(3000) }); return `${r.status} ${Date.now() - t}ms`; } catch (e) { return 'FAIL ' + (e?.name ?? e); } };
const only = process.argv[3] ?? process.env.FREEZE_ONLY ?? 'FMN';
async function meeting(name, f) { const X = facts.runs[name] = {}; try { X.started = startApp({ NATIVELY_LOCAL_LLAMA: undefined, NATIVELY_DRILL_GEMINI_FAIL: DR }); X.ready = await waitFor(/local backup: llama/, 200_000, 'llama backup'); if (X.ready) { await sleep(2000); X.p1 = llamaProcs().map((p) => p.pid); await f(X); } X.p2 = llamaProcs().map((p) => p.pid); } catch (e) { X.error = String(e?.message ?? e).slice(0, 300); }
    X.events = ev(0); keepLog('run' + name); stopApp(name); X.left = llamaProcs().map((p) => p.pid); for (const pid of X.left) try { execFileSync('taskkill', ['/F', '/PID', String(pid)], { stdio: 'ignore' }); } catch { /* gone */ } save(); console.log(`== ${name} ` + JSON.stringify({ ...X, events: undefined })); console.log(X.events.join('\n')); await sleep(6000); }
if (only.includes('N')) await meeting('N', async (X) => { X.h = await health(); await playWav(wav); await sleep(14_000); X.wins = count(0, /won by qwen-local/g); X.hAfter = await health(); X.wins2from = logText().length; await playWav(wav); await sleep(14_000); X.wins2 = count(X.wins2from, /won by qwen-local/g); });
if (only.includes('F')) await meeting('F', async (X) => { X.susp = susp(X.p1[0]); X.h = await health(); const c = logText().length, t0 = Date.now(); const pl = playWav(wav); X.backMs = await until(() => /restarted after/.test(logText()), 90_000); await pl; await sleep(14_000); X.wins1 = count(c, /won by qwen-local/g); X.dead1 = count(c, /reason=deadline/g); const c2 = logText().length; await playWav(wav); await sleep(16_000); X.wins2 = count(c2, /won by qwen-local/g); X.dead2 = count(c2, /reason=deadline/g);
    const p2 = llamaProcs().map((p) => p.pid); if (X.backMs !== null && p2.length) { X.susp2 = susp(p2[0]); const c3 = logText().length; await playWav(wav); await sleep(16_000); X.dead3 = count(c3, /reason=deadline/g); X.skipped3 = count(c3, /skipped reason=llama-down/g); X.wins3 = count(c3, /won by qwen-local/g); X.serversAfter2ndFreeze = llamaProcs().length; X.noneLine = /local backup: NONE/.test(logText().slice(c3)); } });
if (only.includes('M')) await meeting('M', async (X) => { const c = logText().length; const sp = spawn('powershell.exe', ['-NoProfile', '-File', path.join(here, 'suspender.ps1'), '-TargetPid', String(X.p1[0])], { stdio: ['pipe', 'pipe', 'ignore'] }); let so = ''; sp.stdout.on('data', (d) => { so += d; }); X.armed = await until(() => /ARMED|REFUSED/.test(so), 20_000);
    const pl = playWav(wav); let hit = null; const end = Date.now() + 60_000; while (Date.now() < end && hit === null) { if (/qwen leg: first token at/.test(logText().slice(c))) hit = Date.now(); else await sleep(15); } sp.stdin.write('go\n'); X.goAt = hit; await until(() => /ntstatus/.test(so), 5000); X.susp = so.replace(/\s+/g, ' '); X.suspLagMs = Date.now() - (hit ?? 0); X.doneBeforeFreeze = /qwen leg: done/.test(logText().slice(c));
    X.backMs = await until(() => /restarted after/.test(logText()), 100_000); await pl; await sleep(20_000); X.wins1 = count(c, /won by qwen-local/g); const c2 = logText().length; await playWav(wav); await sleep(16_000); X.wins2 = count(c2, /won by qwen-local/g); X.dead2 = count(c2, /reason=deadline/g); });
stopApp('end'); save(); console.log('FREEZE-RUN DONE'); process.exit(0);
