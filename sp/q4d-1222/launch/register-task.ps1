# register-task.ps1 (q4-1210): registers ONE scheduled task for a launcher as Ready, never runs it. NOT run during preparation: only parse-checked.
#   powershell -NoProfile -ExecutionPolicy Bypass -File register-task.ps1 -Kind step1|smoke|flight -T 'yyyy-MM-dd HH:mm'            (prints the plan, registers NOTHING)
#   powershell -NoProfile -ExecutionPolicy Bypass -File register-task.ps1 -Kind step1|smoke|flight -T 'yyyy-MM-dd HH:mm' -Register  (registers it)
# Why a task: an app started from a Claude session reads a SHADOW credentials store (project_claude_sandbox_appdata). The task runs as the user's interactive logon,
# working directory = the WT, so the dev app sees the real AppData and the desktop the user is looking at.
# smoke and flight also need -Deadline 'yyyy-MM-dd HH:mm' (local, after T): the launcher first runs wait-idle.mjs (PC idle, no WoW, quiet, on AC; starts NVIDIA Broadcast), gives up with exit 28
#   at the deadline, and gets the deadline as the environment variable WAIT_DEADLINE (set by run-hidden.vbs, which the task runs through wscript.exe: no console window, exit code passed through). step1 takes no -Deadline (it does not wait).
# StartWhenAvailable is ON (A2, 2026-12-13: a missed T, e.g. a Windows Update restart at 09:59 for a 10:01 trigger, starts at the next chance; with it OFF the 12-12 smoke never ran), no wake,
# one trigger Once at T. ExecutionTimeLimit = the hours below + the wait window (T to Deadline) rounded up to whole hours. The T must be a full date-time, local, in the future.
param(
    [string]$Kind = '',
    [string]$T = '',
    [string]$Deadline = '',
    [switch]$Register,
    [switch]$Keep   # step1 only: passes the argument keep, so the idle app stays up for the PREREG step 1 window
)
$inv = [System.Globalization.CultureInfo]::InvariantCulture
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
function Exit-Refused([string]$why) { Write-Output ('REFUSED: ' + $why); exit 2 }
if (@('step1', 'smoke', 'flight', 'flight-guard', 'flight-drill') -notcontains $Kind) { Exit-Refused "-Kind must be step1, smoke, flight, flight-guard or flight-drill (got '$Kind')" }
# F3 (2026-12-13): flight-drill = launch-flight-drill.cmd on the first WT (wt-llama) with the Gemini-fail drill armed; task Natively-q4-flight-drill. Everything else is as for flight.
# G2 (2026-12-13): flight-guard = launch-flight-guard.cmd on the second WT (wt-guard); task Natively-q4-flight-guard. Everything else is as for flight.
$wtName = if ($Kind -eq 'flight-guard') { 'wt-guard' } else { 'wt-n5' }
$when = [datetime]::MinValue
if ($T -notmatch '^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$' -or -not [datetime]::TryParseExact($T, 'yyyy-MM-dd HH:mm', $inv, [System.Globalization.DateTimeStyles]::None, [ref]$when)) { Exit-Refused "-T must be a full date-time 'yyyy-MM-dd HH:mm' (got '$T')" }
if ($when -le (Get-Date).AddMinutes(2)) { Exit-Refused "-T $T is not at least 2 minutes in the future: a Once trigger in the past registers a task that never runs" }
$limitAt = [datetime]::MinValue
if ($Kind -eq 'step1') {
    if ($Deadline -ne '') { Exit-Refused '-Deadline is for smoke and flight only: step1 does not wait for an idle PC' }
} else {
    if ($Deadline -eq '') { Exit-Refused "-Deadline 'yyyy-MM-dd HH:mm' is required for $Kind (the launcher waits for an idle PC until then)" }
    if ($Deadline -notmatch '^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$' -or -not [datetime]::TryParseExact($Deadline, 'yyyy-MM-dd HH:mm', $inv, [System.Globalization.DateTimeStyles]::None, [ref]$limitAt)) { Exit-Refused "-Deadline must be a full date-time 'yyyy-MM-dd HH:mm' (got '$Deadline')" }
    if ($limitAt -le $when) { Exit-Refused "-Deadline $Deadline must be after -T $T" }
}
$wtDir = $null
foreach ($d in (Get-ChildItem (Join-Path $env:USERPROFILE 'OneDrive') -Directory -Filter 'Masa*' -ErrorAction SilentlyContinue)) {
    $cand = Join-Path $d.FullName ('natively-cluely-ai-assistant\.claude\worktrees\whole-turn\.claude\' + $wtName)
    if (Test-Path (Join-Path $cand '.git')) { $wtDir = $cand }
}
if (-not $wtDir) { Exit-Refused "the WT (whole-turn\.claude\$wtName with a .git) was not found under OneDrive\Masa*" }
$launcher = Join-Path $here (@{ step1 = 'launch-step1-app.cmd'; smoke = 'launch-smoke.cmd'; flight = 'launch-flight.cmd'; 'flight-guard' = 'launch-flight-guard.cmd'; 'flight-drill' = 'launch-flight-drill.cmd' }[$Kind])
if (-not (Test-Path $launcher)) { Exit-Refused "launcher missing: $launcher" }
$hours = @{ step1 = 4; smoke = 2; flight = 5; 'flight-guard' = 5; 'flight-drill' = 5 }[$Kind]
if ($Keep -and $Kind -ne 'step1') { Exit-Refused '-Keep is for step1 only' }
$vbs = Join-Path $here 'run-hidden.vbs'
if (-not (Test-Path $vbs)) { Exit-Refused "hidden wrapper missing: $vbs" }
# The task runs wscript.exe on run-hidden.vbs: no console window while the launcher waits for an idle PC, and the launcher's exit code is the task's result.
# run-hidden.vbs sets WAIT_DEADLINE (second argument, - = none) and passes the third argument (keep, - = none) to the launcher.
$dlArg = '-'; $extraArg = '-'
$waitHours = 0
if ($Kind -ne 'step1') {
    $dlArg = $Deadline
    $waitHours = [int][math]::Ceiling(($limitAt - $when).TotalHours)
}
if ($Keep) { $extraArg = 'keep' }
$argLine = '//B //nologo "' + $vbs + '" "' + $launcher + '" "' + $dlArg + '" "' + $extraArg + '"'
$limitHours = $hours + $waitHours
$name = 'Natively-q4d-' + $Kind
Write-Output "PLAN task=$name at=$T deadline=$Deadline arguments=$argLine launcher=${launcher} workingDirectory=$wtDir limitHours=$limitHours (run $hours + wait $waitHours) interactive=yes hidden=yes (wscript.exe + run-hidden.vbs) startWhenAvailable=yes"
if (-not $Register) { Write-Output 'PLAN ONLY: nothing registered (add -Register)'; exit 0 }
if (Get-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue) { Exit-Refused "a task named $name already exists: remove it deliberately first" }
$action = New-ScheduledTaskAction -Execute 'wscript.exe' -Argument $argLine -WorkingDirectory $wtDir
$trigger = New-ScheduledTaskTrigger -Once -At $when
$principal = New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -ExecutionTimeLimit (New-TimeSpan -Hours $limitHours) -StartWhenAvailable:$true -Priority 5 -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName $name -Action $action -Trigger $trigger -Principal $principal -Settings $settings | Out-Null
$back = Get-ScheduledTask -TaskName $name
Write-Output ("REGISTERED {0} state={1} execute={2} args={3} wd={4}" -f $back.TaskName, $back.State, $back.Actions[0].Execute, $back.Actions[0].Arguments, $back.Actions[0].WorkingDirectory)
