param([int]$TargetPid,[switch]$Resume)
$p=Get-CimInstance Win32_Process -Filter "ProcessId=$TargetPid"
if(-not $p -or $p.Name -ne 'llama-server.exe' -or $p.CommandLine -notmatch 'natively-models'){Write-Output 'REFUSED not our llama-server';exit 3}
Add-Type -Namespace N -Name T -MemberDefinition '[DllImport("ntdll.dll")] public static extern int NtSuspendProcess(System.IntPtr h);[DllImport("ntdll.dll")] public static extern int NtResumeProcess(System.IntPtr h);'
$h=(Get-Process -Id $TargetPid).Handle
if($Resume){$r=[N.T]::NtResumeProcess($h)}else{$r=[N.T]::NtSuspendProcess($h)}
Write-Output "ntstatus $r"
