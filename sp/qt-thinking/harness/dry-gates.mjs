// node dry-gates.mjs  (run from harness/): the machine gates against the REAL machine, once, READ-ONLY.
// Runs n4 machine-gate.mjs (reads only), the llama-leftover check, the G1 foreign-work check (two process snapshots 10 s apart) and the commit gate.
// Prints gate names, pass/fail, counts and the names of foreign watched processes. Starts nothing, kills nothing, unloads nothing (no such function is wired in).
// Not covered: wait-idle (user idle time), Broadcast eye contact, the per-block gates. Exit 0 = every gate passed, 1 = any failed.
import { execFile } from 'node:child_process';
import { SP } from './config.mjs';
import { dryGates } from './lib/drygates.mjs';
import { parseGateOutput, gateArgs, parseListeners } from './lib/serverctl.mjs';

const run = (exe, args, timeout = 60000) => new Promise((res) => execFile(exe, args, { encoding: 'utf8', timeout, windowsHide: true }, (error, stdout) => res({ stdout: stdout ?? '', status: error ? (typeof error.code === 'number' ? error.code : 1) : 0 })));
const ps = async (cmd) => (await run('powershell.exe', ['-NoProfile', '-Command', cmd])).stdout.trim();

const r = await dryGates({
  machineGate: async () => { const g = await run(process.execPath, [`${SP}/n4-1215/launch/machine-gate.mjs`, ...gateArgs({ serverUp: false })]); return parseGateOutput(g.stdout, g.status); },
  snapshot: async () => { try { return [].concat(JSON.parse(await ps('Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name,CommandLine,KernelModeTime,UserModeTime,ExecutablePath | ConvertTo-Json -Compress'))).map((p) => ({ pid: p.ProcessId, ppid: p.ParentProcessId, name: p.Name, path: p.ExecutablePath, cmd: p.CommandLine ?? '', cpuS: ((p.KernelModeTime ?? 0) + (p.UserModeTime ?? 0)) / 1e7 })); } catch { return null; } },
  sleep: (ms) => new Promise((x) => setTimeout(x, ms)),
  listeners: async () => parseListeners(await ps('Get-NetTCPConnection -State Listen | Select-Object LocalPort,OwningProcess | ConvertTo-Json -Compress')),
  counters: async () => { const o = await ps("$c=Get-Counter '\\Memory\\Committed Bytes','\\Memory\\Commit Limit'; ($c.CounterSamples|%{$_.CookedValue}) -join ','"); const [cb, lim] = o.split(',').map(Number); return { committedMB: cb / 1048576, limitMB: lim / 1048576 }; },
  pidFile: () => null,   // no server of ours is expected: any llama-server or 8091/8092 listener is reported as foreign
  ours: () => [process.pid],
});
console.log(r.lines.join('\n')); console.log(r.ok ? 'DRY_GATES_ALL_PASSED' : 'DRY_GATES_FAILED');
process.exit(r.ok ? 0 : 1);
