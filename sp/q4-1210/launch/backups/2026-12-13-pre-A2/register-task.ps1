# register-task.ps1 (q4-1210): registers ONE scheduled task for a launcher as Ready, never runs it. NOT run during preparation: only parse-checked.
#   powershell -NoProfile -ExecutionPolicy Bypass -File register-task.ps1 -Kind step1|smoke|flight -T 'yyyy-MM-dd HH:mm'            (prints the plan, registers NOTHING)
#   powershell -NoProfile -ExecutionPolicy Bypass -File register-task.ps1 -Kind step1|smoke|flight -T 'yyyy-MM-dd HH:mm' -Register  (registers it)
# Why a task: an app started from a Claude session reads a SHADOW credentials store (project_claude_sandbox_appdata). The task runs as the user's interactive logon,
# working directory = the WT, so the dev app sees the real AppData and the desktop the user is looking at.
# StartWhenAvailable is OFF (a missed start never fires late), no wake, one trigger Once at T, limit as set below. The T must be a full date-time, local, in the future.
param(
    [string]$Kind = '',
    [string]$T = '',
    [switch]$Register,
    [switch]$Keep   # step1 only: passes the argument keep, so the idle app stays up for the PREREG step 1 window
)
$inv = [System.Globalization.CultureInfo]::InvariantCulture
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
function Exit-Refused([string]$why) { Write-Output ('REFUSED: ' + $why); exit 2 }
if (@('step1', 'smoke', 'flight') -notcontains $Kind) { Exit-Refused "-Kind must be step1, smoke or flight (got '$Kind')" }
$when = [datetime]::MinValue
if ($T -notmatch '^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$' -or -not [datetime]::TryParseExact($T, 'yyyy-MM-dd HH:mm', $inv, [System.Globalization.DateTimeStyles]::None, [ref]$when)) { Exit-Refused "-T must be a full date-time 'yyyy-MM-dd HH:mm' (got '$T')" }
if ($when -le (Get-Date).AddMinutes(2)) { Exit-Refused "-T $T is not at least 2 minutes in the future: a Once trigger in the past registers a task that never runs" }
$wtDir = $null
foreach ($d in (Get-ChildItem (Join-Path $env:USERPROFILE 'OneDrive') -Directory -Filter 'Masa*' -ErrorAction SilentlyContinue)) {
    $cand = Join-Path $d.FullName 'natively-cluely-ai-assistant\.claude\worktrees\whole-turn\.claude\wt-llama'
    if (Test-Path (Join-Path $cand '.git')) { $wtDir = $cand }
}
if (-not $wtDir) { Exit-Refused 'the WT (whole-turn\.claude\wt-llama with a .git) was not found under OneDrive\Masa*' }
$launcher = Join-Path $here (@{ step1 = 'launch-step1-app.cmd'; smoke = 'launch-smoke.cmd'; flight = 'launch-flight.cmd' }[$Kind])
if (-not (Test-Path $launcher)) { Exit-Refused "launcher missing: $launcher" }
$hours = @{ step1 = 4; smoke = 2; flight = 5 }[$Kind]
$argLine = '/c ""' + $launcher + '""'
if ($Keep) {
    if ($Kind -ne 'step1') { Exit-Refused '-Keep is for step1 only' }
    $argLine = '/c ""' + $launcher + '" keep"'
}
$name = 'Natively-q4-' + $Kind
Write-Output "PLAN task=$name at=$T arguments=$argLine launcher=${launcher} workingDirectory=$wtDir limitHours=$hours interactive=yes startWhenAvailable=no"
if (-not $Register) { Write-Output 'PLAN ONLY: nothing registered (add -Register)'; exit 0 }
if (Get-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue) { Exit-Refused "a task named $name already exists: remove it deliberately first" }
$action = New-ScheduledTaskAction -Execute 'cmd.exe' -Argument $argLine -WorkingDirectory $wtDir
$trigger = New-ScheduledTaskTrigger -Once -At $when
$principal = New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -ExecutionTimeLimit (New-TimeSpan -Hours $hours) -StartWhenAvailable:$false -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName $name -Action $action -Trigger $trigger -Principal $principal -Settings $settings | Out-Null
$back = Get-ScheduledTask -TaskName $name
Write-Output ("REGISTERED {0} state={1} execute={2} args={3} wd={4}" -f $back.TaskName, $back.State, $back.Actions[0].Execute, $back.Actions[0].Arguments, $back.Actions[0].WorkingDirectory)
