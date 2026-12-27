// Point the registered Natively-smoke-b1 task at the QF launcher (same T argument and workdir), via PowerShell -EncodedCommand so the
// non-ASCII path survives (a plain PowerShell call mangled Masaüstü on 2026-11-25). Reads the action back. node set-qf-action.cjs "yyyy-MM-dd HH:mm"
const { spawnSync } = require('child_process'), path = require('path');
const T = process.argv[2]; if (!/^\d{4}-\d\d-\d\d \d\d:\d\d$/.test(T || '')) { console.log('usage'); process.exit(2); }
const KIND = process.argv[3] === 'flight' ? 'flight' : 'smoke', TASK = `Natively-${KIND}-b1`;   // optional 2nd arg: flight
const qf = path.join(__dirname, `launch-qf-${KIND}.cmd`).replace(/\//g, '\\');
const ps = `$a = New-ScheduledTaskAction -Execute 'cmd.exe' -Argument '/c ""${qf}" "${T}""' -WorkingDirectory 'C:\\Users\\sotka\\OneDrive\\Masaüstü\\natively-cluely-ai-assistant'; Set-ScheduledTask -TaskName '${TASK}' -Action $a | Out-Null; $t = Get-ScheduledTask -TaskName '${TASK}'; [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($t.Actions[0].Arguments)); [string]$t.State + ' next=' + (Get-ScheduledTaskInfo -TaskName '${TASK}').NextRunTime`;
const r = spawnSync('powershell.exe', ['-NoProfile', '-EncodedCommand', Buffer.from(ps, 'utf16le').toString('base64')], { encoding: 'utf8' });
const lines = (r.stdout || '').trim().split(/\r?\n/); const arg = Buffer.from(lines[0] || '', 'base64').toString('utf8');
console.log(TASK, lines[1] || ''); console.log(arg.includes(qf) && arg.includes(T) ? 'ACTION OK (path and T exact, read back as UTF-8)' : 'ACTION MISMATCH: ' + arg);
