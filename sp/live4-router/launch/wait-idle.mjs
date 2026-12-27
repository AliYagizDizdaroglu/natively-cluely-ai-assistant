// wait-idle.mjs: wait until the PC is idle, then exit 0. READS only (idle time, process list, audio peak meter, battery); with --start-broadcast it may START
// NVIDIA Broadcast (never stops it). Plays nothing, starts no app and no model. Async child processes only.
//   node wait-idle.mjs [--idle-min 10] [--peak 0.01] [--deadline "yyyy-MM-dd HH:mm"] [--start-broadcast] [--interval-s 60] [--broadcast-wait-s 20] [--fixture <json>]
// Every check (default every 60 s) needs ALL of: user idle >= --idle-min minutes; no process /^wow.*\.exe$/i (machine-gate code 20 rule); audio peak <= --peak
// (audio-peak.ps1, as machine-gate); on AC power (Win32_Battery BatteryStatus 2, 3, 6, 7, 8, 9 or 11; no battery counts as AC). One log line per check: "WAIT <time> idle=<s>s wow=<n|names> peak=<p> ac=<0|1> verdict=<READY|BLOCKED:...>".
// Exit: 0 ready; 28 --deadline reached first (names the reason that blocked the last check; a deadline already passed at start exits 28 at once, before any check or Broadcast start); 29 --start-broadcast could not get Broadcast running; 2 bad arguments.
// --start-broadcast: once the other conditions hold, if "NVIDIA Broadcast.exe" is absent, start it, wait --broadcast-wait-s (20), confirm it runs (else 29). Broadcast must be up before any model load.
// --fixture <json> replaces every reading (tests, like machine-gate): an object or an array of objects, one per check (the last repeats)
//   {now:"yyyy-MM-dd HH:mm:ss" (fixture clock start, +60 s per check), idleMs, procs:[names], peak, battery:[BatteryStatus,...]|null, broadcastAfterStart:bool}. In fixture mode the Broadcast start is a stub: nothing is launched.
import fs from 'node:fs';
import path from 'node:path';
import { execFile, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BROADCAST_EXE = 'C:\\Program Files\\NVIDIA Corporation\\NVIDIA Broadcast\\NVIDIA Broadcast.exe';
const WOW = /^wow.*\.exe$/i;   // the same rule as machine-gate code 20
const AC_STATUS = new Set([2, 3, 6, 7, 8, 9, 11]);   // Win32_Battery BatteryStatus on AC (on AC, fully charged, charging x4, partially charged): the supervisor's set
const BC = /^nvidia broadcast\.exe$/i;

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const idleMin = Number(opt('--idle-min', '10'));
const maxPeak = Number(opt('--peak', '0.01'));
const intervalS = Number(opt('--interval-s', '60'));
const bcWaitS = Number(opt('--broadcast-wait-s', '20'));
const startBroadcast = args.includes('--start-broadcast');
const fixturePath = opt('--fixture', null);
const fx = fixturePath ? JSON.parse(fs.readFileSync(fixturePath, 'utf8')) : null;
const fxAt = (n) => (Array.isArray(fx) ? fx[Math.min(n, fx.length - 1)] : fx);
for (const [k, v] of [['--idle-min', idleMin], ['--peak', maxPeak], ['--interval-s', intervalS], ['--broadcast-wait-s', bcWaitS]]) {
    if (!Number.isFinite(v) || v < 0) { console.error(`REFUSED: ${k} must be a number >= 0`); process.exit(2); }
}
let deadline = null;
const dl = opt('--deadline', null);
if (dl !== null) {
    const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/.exec(dl);
    deadline = m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) : null;   // local time
    if (!deadline || Number.isNaN(deadline.getTime())) { console.error(`REFUSED: --deadline must be "yyyy-MM-dd HH:mm" local (got "${dl}")`); process.exit(2); }
}

const sh = (cmd, a, timeout = 30_000) => new Promise((resolve, reject) => {
    execFile(cmd, a, { encoding: 'utf8', timeout, windowsHide: true }, (err, stdout) => (err ? reject(err) : resolve(stdout)));
});
const ps = (file, a = [], timeout) => sh('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(HERE, file), ...a], timeout);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const stamp = (d = new Date()) => { const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`; };

async function procNames(n) {
    if (fx) return fxAt(n).procs ?? [];
    return (await sh('tasklist', ['/fo', 'csv', '/nh'])).split(/\r?\n/).filter(Boolean).map((l) => l.split('","')[0].replace(/^"/, ''));
}
async function readAll(n) {
    const r = { idleS: null, procs: null, peak: null, ac: null, err: [] };
    const take = async (key, f) => { try { r[key] = await f(); } catch (e) { r.err.push(`${key} unreadable`); } };
    await Promise.all([
        take('idleS', async () => {
            if (fx) return Number(fxAt(n).idleMs) / 1000;
            const m = /ms=(\d+)/.exec(await ps('idle-ms.ps1'));
            if (!m) throw new Error('no reading');
            return Number(m[1]) / 1000;
        }),
        take('procs', () => procNames(n)),
        take('peak', async () => {
            if (fx) return Number(fxAt(n).peak);
            const m = /max=([\d.]+)/.exec(await ps('audio-peak.ps1', ['-Seconds', '3'], 30_000));
            if (!m) throw new Error('no reading');
            return Number(m[1]);
        }),
        take('ac', async () => {
            // no battery = AC; any battery in AC_STATUS = AC; BatteryStatus per the Win32_Battery docs
            const st = fx ? fxAt(n).battery : (await sh('powershell.exe', ['-NoProfile', '-Command', '@(Get-CimInstance Win32_Battery | ForEach-Object { $_.BatteryStatus }) -join \',\''])).trim().split(',').filter(Boolean).map(Number);
            if (st === null || st === undefined) throw new Error('no reading');
            return st.length === 0 || st.some((s) => AC_STATUS.has(s));
        }),
    ]);
    return r;
}
function judge(r) {
    const why = [];
    if (r.idleS === null || !Number.isFinite(r.idleS)) why.push('idle unreadable');
    else if (r.idleS < idleMin * 60) why.push(`idle ${Math.round(r.idleS)}s < ${idleMin * 60}s (the user is at the PC)`);
    const wow = (r.procs ?? []).filter((x) => WOW.test(x));
    if (r.procs === null) why.push('process list unreadable');
    else if (wow.length) why.push(`WoW running: ${[...new Set(wow)].join(', ')}`);
    if (r.peak === null || !Number.isFinite(r.peak)) why.push('audio peak unreadable');
    else if (r.peak > maxPeak) why.push(`audio not quiet: peak ${r.peak} > ${maxPeak}`);
    if (r.ac === null) why.push('power state unreadable');
    else if (!r.ac) why.push('on battery');
    return { why, wow };
}

// The injectable starter: real launch only outside fixture mode; the fixture stub starts nothing.
async function startBroadcastProc(n) {
    if (fx) { console.log('BROADCAST start requested (fixture stub: nothing launched)'); return; }
    const child = spawn(BROADCAST_EXE, [], { detached: true, stdio: 'ignore', windowsHide: false });
    child.on('error', (e) => console.log(`BROADCAST start failed: ${e.code ?? e.message}`));
    child.unref();
}

// The clock. Fixture mode: starts at fixture[0].now ("yyyy-MM-dd HH:mm:ss" local; else the real time) and advances 60 s per check, so deadline tests need no real waiting.
const clockBase = fx && fxAt(0).now ? new Date(String(fxAt(0).now).replace(' ', 'T')).getTime() : Date.now();
let n = 0, lastWhy = 'no check completed';
const now = () => (fx ? clockBase + n * 60_000 : Date.now());
// A deadline already gone at start (e.g. StartWhenAvailable fired the task the next day) means the window is over: no check, no Broadcast start.
if (deadline && now() >= deadline.getTime()) {
    console.log(`DEADLINE_REACHED ${stamp()} (${dl}) deadline passed before start; nothing checked, nothing started`);
    process.exit(28);
}
for (;;) {
    const r = await readAll(n);
    const { why, wow } = judge(r);
    const names = (r.procs ?? []);
    const verdict = why.length ? `BLOCKED:${why.join('; ')}` : 'READY';
    console.log(`WAIT ${stamp()} idle=${r.idleS === null ? '?' : Math.round(r.idleS)}s wow=${wow.length ? [...new Set(wow)].join(',') : '0'} peak=${r.peak === null ? '?' : r.peak} ac=${r.ac === null ? '?' : r.ac ? 1 : 0} verdict=${verdict}`);
    if (!why.length) {
        if (startBroadcast && !names.some((x) => BC.test(x))) {
            await startBroadcastProc(n);
            await sleep(bcWaitS * 1000);
            const after = fx ? (fxAt(n).broadcastAfterStart ? ['NVIDIA Broadcast.exe'] : []) : await procNames(n).catch(() => []);
            if (!after.some((x) => BC.test(x))) { console.log(`BROADCAST_FAILED ${stamp()} NVIDIA Broadcast.exe not running ${bcWaitS}s after the start`); process.exit(29); }
            console.log(`BROADCAST_UP ${stamp()}`);
        }
        console.log('IDLE_READY');
        process.exit(0);
    }
    lastWhy = why.join('; ');
    if (deadline && now() >=deadline.getTime()) {
        console.log(`DEADLINE_REACHED ${stamp()} (${dl}) not ready; last block: ${lastWhy}`);
        process.exit(28);
    }
    n++;
    await sleep(intervalS * 1000);
}
