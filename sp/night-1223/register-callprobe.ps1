# same task shape as register-task.ps1, for launch-callprobe.cmd
param([string]$T, [string]$Deadline)
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$smoke = (Get-ScheduledTask -TaskName 'Natively-l4-flight')
$a = $smoke.Actions[0]
$action = New-ScheduledTaskAction -Execute 'wscript.exe' -Argument ('//B //nologo "' + (Join-Path $here '..\live4-router\launch\run-hidden.vbs') + '" "' + (Join-Path $here 'launch-callprobe.cmd') + '" "' + $Deadline + '" "-"') -WorkingDirectory $a.WorkingDirectory
Unregister-ScheduledTask -TaskName 'Natively-l4-callprobe' -Confirm:$false -ErrorAction SilentlyContinue
$set = New-ScheduledTaskSettingsSet -ExecutionTimeLimit (New-TimeSpan -Hours 3) -StartWhenAvailable:$true -Priority 5
Register-ScheduledTask -TaskName 'Natively-l4-callprobe' -Action $action -Trigger (New-ScheduledTaskTrigger -Once -At ([datetime]::ParseExact($T, 'yyyy-MM-dd HH:mm', $null))) -Principal $smoke.Principal -Settings $set | Select-Object TaskName, State
