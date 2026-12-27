// q4-1209 night S0: keep the machine awake for the life of the night process. One hidden PowerShell holds SetThreadExecutionState
// (ES_CONTINUOUS | ES_SYSTEM_REQUIRED) and exits itself when the parent process is gone, so nothing is left behind (not a power-plan change).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

export const KEEPAWAKE_PS = (parentPid) => `$ErrorActionPreference='SilentlyContinue'
Add-Type -Namespace Q -Name P -MemberDefinition '[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint f);'
while (Get-Process -Id ${Number(parentPid)}) { [void][Q.P]::SetThreadExecutionState(0x80000001); Start-Sleep -Seconds 30 }
[void][Q.P]::SetThreadExecutionState(0x80000000)
`;

export function startKeepAwake(parentPid = process.pid) {
  const f = path.join(os.tmpdir(), 'q4-1209-keepawake.ps1');
  fs.writeFileSync(f, KEEPAWAKE_PS(parentPid));   // ASCII, in the temp dir: no non-ASCII path reaches PowerShell
  const p = spawn('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', f], { windowsHide: true, stdio: 'ignore', detached: false });
  p.on('error', () => {}); p.unref();
  return { pid: p.pid, stop: () => { try { p.kill(); } catch { /* gone */ } } };
}
