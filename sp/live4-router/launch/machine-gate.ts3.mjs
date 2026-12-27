// machine-gate.mjs: the live-machine pre-checks (RUNBOOK). READS only: processes, nvidia-smi, listening ports, Ollama /api/ps, the default render
// endpoint's peak meter. Starts nothing, plays nothing.
//   node machine-gate.mjs [--vram <maxMiB>] [--peak <0..1>=0.01] [--no-audio] [--allow-ollama-loaded] [--fixture <json>]
// Prints one line per check "GATE PASS|FAIL <code> <label> - <detail>" then GATE_ALL_PASSED or GATE_FAILED; exit = the LOWEST failing code, else 0.
// Codes: 20 WoW running (never closed by us: the run waits, /^wow.*\.exe$/i as the night harness), 21 an electron already running,
//        22 NVIDIA Broadcast not running (eye contact itself is read by the night harness, not here), 23 VRAM used above --vram,
//        24 llama-server running / pid file / port 8091 or 8092 listening, 25 machine not quiet (peak above --peak), 26 Ollama has a model loaded,
//        27 a reading could not be taken, 31 too little free commit memory for Qwen4 (the app's own check, llamaServer.ts),
//        32 not at normal priority (a scheduled task left at priority 7 runs below normal; register it with -Priority 5). --fixture <json> {procs:[names],vramMiB,listeners:[ports],ollama:[names],peak,llamaPidFile,commit:{commitUsedMB,commitLimitMB},priority} replaces every reading (tests; without commit or priority that check is skipped).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const maxVram = opt('--vram', null) === null ? null : Number(opt('--vram'));
const maxPeak = Number(opt('--peak', '0.01'));
const noAudio = args.includes('--no-audio');
const allowOllama = args.includes('--allow-ollama-loaded');
const fixturePath = opt('--fixture', null);
const fx = fixturePath ? JSON.parse(fs.readFileSync(fixturePath, 'utf8')) : null;
const HERE = path.dirname(fileURLToPath(import.meta.url));
const WOW = /^wow.*\.exe$/i;   // the night harness's own rule (night\wow.mjs)

const run = (cmd, a) => execFileSync(cmd, a, { encoding: 'utf8', timeout: 30_000 });
const skip = new Set((opt('--skip', '') || '').split(',').filter(Boolean).map(Number));   // codes not applicable to this launcher (printed as SKIP, never as PASS)
const rows = [];
const row = (code, label, good, detail = '') => {
    if (skip.has(code)) { console.log(`GATE SKIP ${code} ${label}${detail ? ' - ' + detail : ''}`); return; }
    rows.push({ code, good }); console.log(`GATE ${good ? 'PASS' : 'FAIL'} ${code} ${label}${detail ? ' - ' + detail : ''}`);
};

let procs;
try { procs = fx ? fx.procs : run('tasklist', ['/fo', 'csv', '/nh']).split(/\r?\n/).filter(Boolean).map((l) => l.split('","')[0].replace(/^"/, '')); } catch (e) { row(27, 'process list', false, e.message); procs = []; }
const wow = procs.filter((n) => WOW.test(n));
row(20, 'WoW absent', wow.length === 0, wow.length ? `running: ${[...new Set(wow)].join(', ')}` : '');
const electrons = procs.filter((n) => /^electron\.exe$/i.test(n) || /^natively\.exe$/i.test(n));
row(21, 'no electron/natively running', electrons.length === 0, `count=${electrons.length}`);
const bc = procs.filter((n) => /^nvidia broadcast\.exe$/i.test(n));
row(22, 'NVIDIA Broadcast running', bc.length > 0, bc.length ? '' : 'process "NVIDIA Broadcast.exe" not found');

let vram = null;
try { vram = fx ? fx.vramMiB : Number(run('nvidia-smi', ['--query-gpu=memory.used', '--format=csv,noheader,nounits']).trim().split(/\r?\n/)[0]); } catch (e) { row(27, 'nvidia-smi', false, e.message); }
if (maxVram !== null) row(23, `VRAM used <= ${maxVram} MiB`, vram !== null && vram <= maxVram, `used=${vram} MiB`);
else console.log(`GATE INFO VRAM used=${vram} MiB (no --vram limit given)`);

let ports = [];
try { ports = fx ? fx.listeners : run('netstat', ['-ano', '-p', 'TCP']).split(/\r?\n/).filter((l) => /LISTENING/.test(l)).map((l) => Number(l.trim().split(/\s+/)[1].split(':').pop())); } catch (e) { row(27, 'netstat', false, e.message); }
const llamaProcs = procs.filter((n) => /^llama-server\.exe$/i.test(n));
// The pid file counts only while its pid is alive. A smoke ends with a forced kill that leaves the file behind (2026-12-13: smoke 1's run D
// wrote it at 09:13:57, both pids dead, and it refused smoke 2); the app's own startup cleanup removes such a file, so a dead one is noted, not refused.
const pidPath = path.join(os.homedir(), '.natively', 'llama-server.pid');
const pidAlive = (p) => { try { process.kill(p, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
let pidFile = false;
if (fx) { pidFile = !!fx.llamaPidFile; if (fx.llamaPidFileStale) console.log('GATE INFO llama pid file present, pid dead (stale): not counted'); }
else if (fs.existsSync(pidPath)) {
  let j = null; try { j = JSON.parse(fs.readFileSync(pidPath, 'utf8')); } catch (e) { /* unreadable: counted below */ }
  if (j && Number.isInteger(j.pid) && !pidAlive(j.pid)) console.log(`GATE INFO llama pid file present, pid ${j.pid} dead (stale): not counted`);
  else pidFile = true;   // live pid, or a file we cannot read: refuse
}
const llamaBad = [llamaProcs.length ? `llama-server.exe x${llamaProcs.length}` : '', pidFile ? 'pid file present (live or unreadable)' : '', ...[8091, 8092].filter((p) => ports.includes(p)).map((p) => `port ${p} listening`)].filter(Boolean);
row(24, 'no llama-server (process, pid file, ports 8091/8092)', llamaBad.length === 0, llamaBad.join('; '));

if (!noAudio) {
    let peak = null;
    try { peak = fx ? fx.peak : Number((run('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(HERE, 'audio-peak.ps1'), '-Seconds', '5']).match(/max=([\d.]+)/) ?? [])[1]); } catch (e) { row(27, 'audio peak meter', false, e.message); }
    row(25, `machine quiet (peak <= ${maxPeak})`, Number.isFinite(peak) && peak <= maxPeak, `peak=${peak}`);
}

if (!allowOllama) {
    let loaded = null;
    try {
        loaded = fx ? fx.ollama : (JSON.parse(run('curl.exe', ['-s', '--max-time', '5', 'http://127.0.0.1:11434/api/ps'])).models ?? []).map((m) => m.name);
    } catch { loaded = null; }
    // Ollama down is not a failure of this check (nothing loaded); a loaded model is.
    row(26, 'Ollama has no model loaded', !loaded || loaded.length === 0, loaded === null ? 'Ollama not answering (counts as nothing loaded)' : `loaded=${loaded.join(',') || 'none'}`);
}

// 31: the app's own reading and numbers (llamaServer.ts), so the gate refuses what the app would refuse.
const LLAMA_COMMIT_MB = 16_400, LLAMA_COMMIT_CEILING = 0.90;
const COMMIT_PS = '(Get-CimInstance Win32_PerfRawData_PerfOS_Memory | Select-Object CommittedBytes,CommitLimit | ConvertTo-Json -Compress)';
if (fx && !fx.commit) console.log('GATE SKIP 31 commit memory fits Qwen4 - not in the fixture');
else {
    let c = null;
    try {
        if (fx) c = fx.commit;
        else {
            const j = JSON.parse(run('powershell.exe', ['-NoProfile', '-Command', COMMIT_PS]));
            c = { commitUsedMB: Math.round(j.CommittedBytes / 1048576), commitLimitMB: Math.round(j.CommitLimit / 1048576) };
        }
        if (![c.commitUsedMB, c.commitLimitMB].every((n) => Number.isFinite(n) && n > 0)) throw new Error('commit reading is not two positive numbers');
    } catch (e) { row(27, 'commit memory', false, e.message); c = null; }
    if (c) row(31, 'commit memory fits Qwen4', c.commitUsedMB + LLAMA_COMMIT_MB <= LLAMA_COMMIT_CEILING * c.commitLimitMB,
        `used=${c.commitUsedMB} limit=${c.commitLimitMB} MB, needs used + ${LLAMA_COMMIT_MB} <= ${Math.round(LLAMA_COMMIT_CEILING * 100)}%`);
}

// 32: Task Scheduler's default priority 7 starts its processes below normal (Qwen4 loaded 4x slower, 2026-12-22); 4-6 are normal.
if (fx && fx.priority === undefined) console.log('GATE SKIP 32 normal priority - not in the fixture');
else {
    const nice = fx ? fx.priority : os.getPriority();
    row(32, 'normal priority (task priority 5)', nice === os.constants.priority.PRIORITY_NORMAL, `nice=${nice}`);
}

const failing = rows.filter((r) => !r.good).map((r) => r.code);
console.log(failing.length ? `GATE_FAILED codes=${[...new Set(failing)].sort().join(',')}` : 'GATE_ALL_PASSED');
process.exit(failing.length ? Math.min(...failing) : 0);
