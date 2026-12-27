// Step 1 app launch: start the WT dev build IDLE (no meeting, no llama flag, no model call, no audio), prove it came up, hold, stop it.
// Run by launch-step1-app.cmd from the WT folder, through run-with-main-env.mjs (the .env keys reach the app; none is printed here).
//   node run-with-main-env.mjs app-idle.mjs [holdSeconds=45] [outDir]
// Why not `run.mjs app:start`: that sets NATIVELY_AUTOSTART_MEETING=1 (a meeting = mic, STT, Gemini warm-ups, Qwen). This spawns the harness's own
// keeper (`run.mjs app:keep`, which runs `npm start`) WITHOUT it. NATIVELY_QWEN_FALLBACK=0 keeps Ollama/Qwen untouched at quit.
// Exit: 0 PASS, 1 FAIL (the line says which check), 2 usage.
import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const PROJ = process.cwd();
const HARNESS = path.join(PROJ, 'electron', 'test', 'golden', 'interview60.run.mjs');
const DEBUG_LOG = path.join(PROJ, 'natively_debug.log');
// --keep <minutes>: PREREG step 1 needs the idle app UP for the whole ~75 min window. After the checks this launcher then stays alive (a scheduled task
// kills its children when its action exits) until out\step1-app.stop exists, the app exits, or <minutes> pass; then it stops the app. Without --keep it stops after the hold.
const ki = process.argv.indexOf('--keep');
const KEEP_MIN = ki >= 0 ? Number(process.argv[ki + 1]) : 0;
if (ki >= 0) process.argv.splice(ki, 2);
const hold = Number(process.argv[2] ?? 45);
const OUT = path.resolve(process.argv[3] ?? path.join(path.dirname(fileURLToPath(import.meta.url)), 'out'));
if (!Number.isFinite(hold) || hold < 5 || !fs.existsSync(HARNESS)) { console.log(`usage: app-idle.mjs [holdSeconds>=5] [outDir]; run from the WT folder (harness: ${HARNESS})`); process.exit(2); }
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const say = (s) => console.log(`STEP1  ${new Date().toISOString()}  ${s}`);
const logText = () => { try { return fs.readFileSync(DEBUG_LOG, 'utf8'); } catch { return ''; } };
const electronCount = () => Number(execFileSync('powershell.exe', ['-NoProfile', '-Command', '(Get-Process electron -ErrorAction SilentlyContinue | Measure-Object).Count'], { encoding: 'utf8' }).trim());
const fails = [];
const check = (label, good, detail = '') => { say(`${good ? 'PASS' : 'FAIL'} ${label}${detail ? ' - ' + detail : ''}`); if (!good) fails.push(label); };

// the app must start from a clean slate: nothing of ours running
check('no electron running before the start', electronCount() === 0, `count=${electronCount()}`);
if (fails.length) process.exit(1);

const startLog = path.join(OUT, 'step1-app-start.log');
fs.writeFileSync(startLog, '');
const fd = fs.openSync(startLog, 'a');
const env = { ...process.env, NATIVELY_QWEN_FALLBACK: '0' };
for (const k of ['NATIVELY_AUTOSTART_MEETING', 'NATIVELY_LOCAL_LLAMA', 'NATIVELY_DRILL_GUARD', 'NATIVELY_DRILL_GEMINI_FAIL']) delete env[k];
const preSize = fs.existsSync(DEBUG_LOG) ? fs.statSync(DEBUG_LOG).size : 0;
const keeper = spawn(process.execPath, [HARNESS, 'app:keep', startLog], { cwd: PROJ, env, stdio: ['ignore', fd, fd], windowsHide: false });
fs.closeSync(fd);
fs.writeFileSync(path.join(PROJ, 'electron', 'test', 'golden', 'interview60.runs', 'app.pid'), String(keeper.pid));   // appStop kills this tree
say(`keeper pid=${keeper.pid}; waiting up to 180 s for the startup lines`);

let up = false, reset = false;
const deadline = Date.now() + 180_000;
while (Date.now() < deadline) {
    const t = logText();
    // main.ts resets natively_debug.log at whenReady (the harness waits for the size to drop below its pre-spawn size): only a reset file counts,
    // so a guard line left by an earlier run cannot pass this. Ceiling: a pre-spawn log of 0 bytes accepts any file.
    if (!reset && (preSize === 0 || t.length < preSize)) reset = true;
    if (reset && /\[Main\] answer guard: on/.test(t)) { up = true; break; }
    await sleep(1000);
}
check('app up: the startup lines are in natively_debug.log', up);
let text = '';
if (up) {
    await sleep(hold * 1000);
    text = logText();
    check('answer guard line', /\[Main\] answer guard: on \(default\)/.test(text));
    check('qwen fallback off (PREREG 1.1 startup line)', /\[Main\] qwen fallback: off/.test(text));
    check('no meeting started', !/\[Main\] Starting Meeting/.test(text));
    check('no llama-server spawned', !/local llama: (spawned|ready|warm)/.test(text));
    check('no qwen warm line', !/qwen warm:/.test(text));
    check('electron is running', electronCount() > 0, `count=${electronCount()}`);
}
fs.writeFileSync(path.join(OUT, 'step1-app.debug-log.txt'), text);
if (KEEP_MIN > 0 && up && !fails.length) {
    const stopFile = path.join(OUT, 'step1-app.stop');
    try { fs.unlinkSync(stopFile); } catch { /* none */ }
    say(`KEEP: the idle app stays up for the step 1 window; create ${stopFile} to end it (max ${KEEP_MIN} min)`);
    const keepEnd = Date.now() + KEEP_MIN * 60_000;
    while (Date.now() < keepEnd && !fs.existsSync(stopFile) && electronCount() > 0) await sleep(10_000);
    say(`KEEP ended: stop file ${fs.existsSync(stopFile)}, electron running ${electronCount() > 0}`);
}
say('stopping the app (run.mjs app:stop)');
try { execFileSync(process.execPath, [HARNESS, 'app:stop'], { cwd: PROJ, env, stdio: 'inherit' }); } catch (e) { say(`app:stop exit ${e.status}`); }
await sleep(3000);
check('electron gone after the stop', electronCount() === 0, `count=${electronCount()}`);
say(fails.length ? `FAIL: ${fails.join('; ')}` : 'STEP1 APP IDLE PASS');
process.exit(fails.length ? 1 : 0);
