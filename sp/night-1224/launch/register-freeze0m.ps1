# same task shape as register-task.ps1, for launch-freeze0m.cmd
param([string]$T, [string]$Deadline)
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$smoke = (Get-ScheduledTask -TaskName 'Natively-q4d-smoke')
$a = $smoke.Actions[0]
$action = New-ScheduledTaskAction -Execute 'wscript.exe' -Argument ('//B //nologo "' + (Join-Path $here 'run-hidden.vbs') + '" "' + (Join-Path $here 'launch-freeze0m.cmd') + '" "' + $Deadline + '" "-"') -WorkingDirectory $a.WorkingDirectory
Unregister-ScheduledTask -TaskName 'Natively-n24-freeze0m' -Confirm:$false -ErrorAction SilentlyContinue
$set = New-ScheduledTaskSettingsSet -ExecutionTimeLimit (New-TimeSpan -Hours 2) -StartWhenAvailable:$true -Priority 5
Register-ScheduledTask -TaskName 'Natively-n24-freeze0m' -Action $action -Trigger (New-ScheduledTaskTrigger -Once -At ([datetime]::ParseExact($T, 'yyyy-MM-dd HH:mm', $null))) -Principal $smoke.Principal -Settings $set | Select-Object TaskName, State
