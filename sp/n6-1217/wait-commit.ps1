# Polls committed memory every 120 s until commit + 18400 MB < 90% of 60117 MB, or MaxMinutes pass. Prints one line at the end.
param([int]$MaxMinutes = 300)
$limit = [math]::Round(60117 * 0.9)
$t0 = Get-Date
while ($true) {
    $c = [math]::Round((Get-Counter '\Memory\Committed Bytes').CounterSamples[0].CookedValue / 1MB)
    if (($c + 18400) -lt $limit) { "COMMIT_OK commit=$c need<$($limit - 18400) at $(Get-Date -Format HH:mm)"; exit 0 }
    if (((Get-Date) - $t0).TotalMinutes -ge $MaxMinutes) { "COMMIT_TIMEOUT commit=$c need<$($limit - 18400) at $(Get-Date -Format HH:mm)"; exit 1 }
    Start-Sleep -Seconds 120
}
