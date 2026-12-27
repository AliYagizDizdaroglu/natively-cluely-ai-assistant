param([string]$k)
Start-ScheduledTask "Natively-l4-$k"; Start-Sleep 2
$n=0; while ((Get-ScheduledTask "Natively-l4-$k").State -eq 'Running' -and $n -lt 30) { Start-Sleep 1; $n++ }
"$k exit $((Get-ScheduledTaskInfo "Natively-l4-$k").LastTaskResult)"
Unregister-ScheduledTask "Natively-l4-$k" -Confirm:$false
