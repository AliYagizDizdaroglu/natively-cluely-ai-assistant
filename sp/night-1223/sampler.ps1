param([string]$Out,[int]$Every=10)
# one CSV row per $Every s. shared = GPU memory that Windows moved to normal RAM (llama-server); callMB = the test call's Chrome. Stop by killing it.
'time,gpuMiB,gpuPct,ramFreeMB,commitMB,limitMB,llama,electron,sharedMB,callMB' | Out-File $Out -Encoding ascii
while($true){ $g=(& nvidia-smi --query-gpu=memory.used,utilization.gpu --format=csv,noheader,nounits) -split ', *'; $o=Get-CimInstance Win32_OperatingSystem; $lp=@(Get-Process llama-server -EA SilentlyContinue); $e=@(Get-Process electron -EA SilentlyContinue).Count
 $sh=''; if($lp.Count){ try{ $sh=[int](((Get-Counter "\GPU Process Memory(pid_$($lp[0].Id)_*)\Shared Usage" -EA Stop).CounterSamples|Measure-Object CookedValue -Sum).Sum/1MB) }catch{ $sh='?' } }
 $c=[int]((Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" | Where-Object { $_.CommandLine -match 'night-1223' } | Measure-Object PrivatePageCount -Sum).Sum/1MB)
 "$(Get-Date -Format s),$($g[0]),$($g[1]),$([int]($o.FreePhysicalMemory/1KB)),$([int](($o.TotalVirtualMemorySize-$o.FreeVirtualMemory)/1KB)),$([int]($o.TotalVirtualMemorySize/1KB)),$($lp.Count),$e,$sh,$c" | Out-File $Out -Append -Encoding ascii; Start-Sleep -Seconds $Every }
