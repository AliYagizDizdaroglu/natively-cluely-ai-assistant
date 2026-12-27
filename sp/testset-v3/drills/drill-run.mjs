// node drill-run.mjs <outRoot> <label>   one drill in the real app; run by the launcher (scheduled task), cwd = the checkout. TS3_DRILL names the drill.
// node drill-run.mjs --plan <drill> <version> <dir>   writes the wav and prints offsets and switches. No app, no sound.
// node drill-run.mjs --env <drill> <version>          the NAME=VALUE switches of the launcher, one per line.
// From night-1224/rec/v2-run.mjs, for both versions. Numbers only; page text is never read (the screen probe returns counts).
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFile, execFileSync, spawn } from 'node:child_process';
import { LAB, TABLE, drill, build, writeWav, envFor, privateRun, keepPrivate, commitSample, COMMIT_QUERY } from './lib.mjs';

const PORT = 9333, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SWITCHES = ['NATIVELY_PIPELINE', 'NATIVELY_FAULT_DRILL', 'NATIVELY_DRILL_OUT', 'NATIVELY_DRILL_GEMINI_FAIL', 'NATIVELY_QUESTION_DETECTION_MODEL', 'NATIVELY_QWEN_FALLBACK', 'NATIVELY_DEBUG_PORT'];

/** The launcher must have been made for this drill, these clips and this version: any switch that differs refuses. */
export function envProblems(id, version, env, items) {
    const want = envFor(id, version, items);
    // the MAIN .env fills a name the launcher unsets: a detector model named there is fine, only 'none' (Groq off) is not
    const got = { ...env, NATIVELY_QUESTION_DETECTION_MODEL: env.NATIVELY_QUESTION_DETECTION_MODEL === 'none' ? 'none' : '' };
    return SWITCHES.filter((k) => (got[k] ?? '') !== (want[k] ?? '')).map((k) => `${k} is "${got[k] ?? ''}", drill ${id} on version ${version} needs "${want[k] ?? ''}"`);
}

function plan(id, version, dir) {
    const d = drill(id), w = build(d);
    fs.mkdirSync(dir, { recursive: true });
    writeWav(path.join(dir, `drill-${id}.wav`), w.data);
    console.log(`drill ${id} version ${version}: ${w.sec} s; ${w.items.map((i) => `${i.id}[${i.start}-${i.end}]`).join(' ')}`);
    for (const [k, v] of Object.entries(envFor(id, version, w.items))) console.log(`  ${k}=${v}`);
}

async function run(outRoot, label) {
    const PROJ = process.cwd(), LOG = path.join(PROJ, 'natively_debug.log'), G = path.join(PROJ, 'electron/test/golden');
    // the lab folder holds facts.json only (ids, counts, times); the app log, the app's output and the audio go to the private folder
    const OUT = path.join(path.resolve(outRoot), label), SECRET = privateRun(label);
    fs.mkdirSync(OUT, { recursive: true });
    fs.mkdirSync(SECRET, { recursive: true });
    const say = (s) => console.log(`DRILL ${new Date().toISOString()} ${s}`);
    const id = process.env.TS3_DRILL, version = process.env.NATIVELY_PIPELINE === '2' ? 2 : 1;
    const F = { drill: id, variant: 'drill', version, label, logDir: SECRET, plays: [], gpu: [], commit: [] };
    const save = () => fs.writeFileSync(path.join(OUT, 'facts.json'), JSON.stringify(F, null, 1));
    const text = () => { try { return fs.readFileSync(LOG, 'utf8'); } catch { return ''; } };
    const until = async (f, ms) => { const e = Date.now() + ms; while (Date.now() < e) { const v = await f(); if (v) return v; await sleep(500); } return null; };
    const targets = async () => { try { return (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).filter((t) => t.type === 'page'); } catch { return []; } };
    const evalIn = (t, expression) => new Promise((res, rej) => {
        const ws = new WebSocket(t.webSocketDebuggerUrl), to = setTimeout(() => { ws.close(); rej(new Error('cdp timeout')); }, 30_000);
        ws.onopen = () => ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }));
        ws.onmessage = (m) => { const j = JSON.parse(m.data); if (j.id !== 1) return; clearTimeout(to); ws.close(); j.error || j.result?.exceptionDetails ? rej(new Error('page error')) : res(j.result?.result?.value); };
        ws.onerror = () => rej(new Error('cdp ws'));
    });
    const overlay = async () => { const t = (await targets()).find((x) => x.url.includes('window=overlay')); if (!t) throw new Error('no overlay page'); return t; };
    const apiPage = async () => { for (const t of await targets()) { try { if (await evalIn(t, '!!(window.electronAPI&&window.electronAPI.endMeeting)')) return t; } catch { /* next */ } } throw new Error('no page with electronAPI'); };
    const llamaPid = () => { try { return JSON.parse(fs.readFileSync(path.join(os.homedir(), '.natively', 'llama-server.pid'), 'utf8')).pid; } catch { return null; } };
    // suspend.ps1 refuses any process that is not llama-server.exe from natively-models: only our own can be stopped
    const suspender = (pid, more = []) => execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(LAB, 'night-1224/launch/suspend.ps1'), '-TargetPid', String(pid), ...more], { encoding: 'utf8', timeout: 60_000 }).trim();

    const kids = [];
    let gpu = null, commit = null;
    try {
        const d = drill(id), w = build(d), wav = path.join(SECRET, `drill-${id}.wav`);
        writeWav(wav, w.data);
        const bad = envProblems(id, version, process.env, w.items);
        if (bad.length) throw new Error(`launcher does not match the drill: ${bad.join('; ')}`);
        const before = text().slice(0, 200);
        const env = { ...process.env, NATIVELY_AUTOSTART_MEETING: '1', NATIVELY_LIVE_MODE: 'auto', NATIVELY_CAPTURE_PROMPTS: '1', NODE_ENV: 'development' };
        const lf = fs.openSync(path.join(SECRET, 'app-start.log'), 'a');
        kids.push(spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', '5180', '--strictPort'], { cwd: PROJ, env, stdio: ['ignore', lf, lf] }));
        if (!await until(async () => { try { return (await fetch('http://localhost:5180')).ok; } catch { return false; } }, 60_000)) throw new Error('vite');
        kids.push(spawn(path.join(PROJ, 'node_modules/electron/dist/electron.exe'), ['.', `--remote-debugging-port=${PORT}`, '--remote-debugging-address=127.0.0.1'], { cwd: PROJ, env, stdio: ['ignore', lf, lf] }));
        if (!await until(() => { const t = text(); return t.slice(0, 200) !== before && /\[Main\] Live Mode (restored )?→ auto/.test(t) && /\[Main\] Starting Meeting/.test(t); }, 120_000)) throw new Error('app not up');

        // Every switch must be seen armed before a sound is played: a build without it would otherwise "pass".
        let startAt = 0;
        if (d.out && !await until(() => /\[Drill\] out armed /.test(text()), 30_000)) throw new Error('out switch not armed (does the build have NATIVELY_DRILL_OUT?)');
        if (d.gemini && !await until(() => /\[Drill\] armed gemini-fail/.test(text()), 30_000)) throw new Error('gemini drill not armed');
        if (d.faults.length) {
            const m = await until(() => /^(\S+Z) .*\[Drill\] armed (?!gemini)/m.exec(text()), 30_000);
            if (!m) throw new Error('drill not armed');
            startAt = Date.parse(m[1]) + TABLE.leadSec * 1000;
        }
        if (d.qwen && !await until(() => /local backup: llama/.test(text()), 200_000)) throw new Error('Qwen4 did not become ready');
        await sleep(5000);

        const k = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `$p=New-Object Media.SoundPlayer '${wav.replace(/'/g, "''")}';$p.Load();[Console]::Out.WriteLine('go');[Console]::In.ReadLine()|Out-Null;$p.PlaySync()`], { stdio: ['pipe', 'pipe', 'ignore'] });
        const done = new Promise((ok) => k.on('close', ok));
        await new Promise((ok, no) => { k.stdout.once('data', ok); k.on('close', () => no(new Error('player'))); });
        if (startAt) { if (Date.now() > startAt) throw new Error('player ready too late for the drill timing'); await sleep(startAt - Date.now()); }
        const P = { name: path.basename(wav), at: Date.now(), items: w.items };
        k.stdin.end('\n');
        F.plays.push(P); save(); say(`play drill ${id} ${w.sec}s`);

        gpu = setInterval(() => execFile('nvidia-smi', ['--query-gpu=memory.free', '--format=csv,noheader,nounits'], { timeout: 4000 }, (e, out) => { if (!e) F.gpu.push({ at: Date.now(), freeMiB: Number(String(out).trim().split(/\r?\n/)[0]) }); }), 5000);
        commit = setInterval(() => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', COMMIT_QUERY], { timeout: 15_000 }, (e, out) => { F.commit.push(commitSample(e, out)); }), 5000);
        const later = [];
        const at = (sec, fn) => later.push(sleep(Math.max(0, P.at + sec * 1000 - Date.now())).then(fn).catch((e) => say(`side step failed: ${String(e.message).slice(0, 120)}`)));
        for (const [n, it] of w.items.entries()) {
            const s = TABLE.screens[it.id];
            // the page goes up as the screen question starts, as the flight harness does it
            if (s) at(it.start - 0.5, () => { const c = spawn(process.execPath, [path.join(G, 'interview60.cues.mjs'), 'show', s.page, String(Math.round((it.end - it.start + d.items[n][1] - 5) * 1000))], { cwd: PROJ, stdio: 'ignore' }); kids.push(c); });
            if (d.suspendAfter === it.id) at(it.end + 16, () => {
                const pid = llamaPid();
                if (!pid) { F.suspend = { ok: false, why: 'no llama pid' }; return; }
                const when = Date.now(), out = suspender(pid);
                F.suspend = { ok: /ntstatus 0\b/.test(out), at: when, pid, out: out.slice(0, 80) };
                say(`suspend ${F.suspend.out}`); save();
            });
            if (d.banner && d.faults.some((f) => f.kind === d.banner && f.item === it.id)) at((it.start + it.end) / 2 + 8, async () => { F.banner = await evalIn(await overlay(), "!!document.querySelector('.stt-line-red')"); });
        }
        await done;
        await Promise.all(later);
        try { F.screen = JSON.parse(await evalIn(await overlay(), "JSON.stringify((()=>{const b=[...document.querySelectorAll('[data-answer-body]')].map(x=>x.textContent.trim());return{answers:b.length,noAnswer:b.filter(t=>t.startsWith('[No answer')).length,empty:b.filter(t=>!t).length}})())")); } catch (e) { say(`screen not read: ${String(e.message).slice(0, 80)}`); }
        say('stop');
        F.stop = await evalIn(await apiPage(), 'window.electronAPI.endMeeting().then(r=>!!(r&&r.success))');
        F.archived = !!await until(() => /\[Archive\] archived/.test(text()), 180_000);
        await sleep(3000);
    } catch (e) { F.error = String(e.message).slice(0, 300); say('ERROR ' + F.error); process.exitCode = 1; }
    finally {
        if (gpu) clearInterval(gpu);
        if (commit) clearInterval(commit);
        if (F.suspend?.ok) { try { suspender(F.suspend.pid, ['-Resume']); } catch { /* the app has already replaced it */ } }
        for (const k of kids.reverse()) { try { execFileSync('taskkill', ['/PID', String(k.pid), '/T', '/F'], { stdio: 'ignore' }); } catch { /* gone */ } }
        try { fs.copyFileSync(LOG, path.join(SECRET, 'm1.debug.log')); } catch { say('no app log to copy'); }
        // without TS3_DRILL it was typed by hand, maybe beside an app somebody is using: nothing of that checkout is moved
        const left = id ? keepPrivate(PROJ, SECRET) : { failed: [] };
        if (left.failed.length) say(`NOT MOVED, still in the checkout: ${left.failed.join(' ')}`);
        save(); say('DONE');
    }
}

if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
    // exactly one of the three forms; a word too many or an unknown option starts nothing
    const argv = process.argv.slice(2), [a, b, c, e] = argv, plain = argv.filter((x) => x.startsWith('-')).length;
    if (a === '--plan' && argv.length === 4 && plain === 1) plan(b, Number(c), path.resolve(e));
    else if (a === '--env' && argv.length === 3 && plain === 1) for (const [k, v] of Object.entries(envFor(b, Number(c)))) console.log(`${k}=${v}`);
    else if (argv.length === 2 && !plain) await run(a, b);
    else { console.error('refused. usage: drill-run.mjs <outRoot> <label> | --plan <drill> <version> <dir> | --env <drill> <version>'); process.exitCode = 2; }
}
