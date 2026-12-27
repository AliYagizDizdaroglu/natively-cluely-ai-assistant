# 10:35 safety: end only what tonight's Qwen4 screenshot bench started (command line names its folder or the projector file). Never Broadcast, never the user's apps.
param([switch]$List)
$me=$PID
$p=Get-CimInstance Win32_Process | Where-Object { $_.ProcessId -ne $me -and (($_.Name -eq 'llama-server.exe' -and $_.CommandLine -match 'natively-models') -or ($_.Name -eq 'node.exe' -and $_.CommandLine -match 'qwen-vision') -or ($_.Name -eq 'chrome.exe' -and $_.CommandLine -match 'qwen-vision')) }
foreach($x in $p){ "$($x.ProcessId) $($x.Name)"; if(-not $List){ Stop-Process -Id $x.ProcessId -Force -ErrorAction SilentlyContinue } }
"count $(@($p).Count)"
