# resident: waits for "<pid>" on stdin, checks it is OUR llama-server (checked before arming), suspends at once
param([int]$TargetPid)
$p=Get-CimInstance Win32_Process -Filter "ProcessId=$TargetPid"
if(-not $p -or $p.Name -ne 'llama-server.exe' -or $p.CommandLine -notmatch 'natively-models'){Write-Output 'REFUSED';exit 3}
Add-Type -Namespace N -Name T -MemberDefinition '[DllImport("ntdll.dll")] public static extern int NtSuspendProcess(System.IntPtr h);'
$h=(Get-Process -Id $TargetPid).Handle
Write-Output 'ARMED'; $null=[Console]::In.ReadLine(); Write-Output "ntstatus $([N.T]::NtSuspendProcess($h))"
