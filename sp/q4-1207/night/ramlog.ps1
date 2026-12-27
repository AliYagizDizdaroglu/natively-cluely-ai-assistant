# Logs RAM headroom and disk paging once a minute while the night chain runs (read-only; no effect on the chain).
# Available MBytes = free + standby; Page Reads/sec = hard faults read from disk (mmap'd n-gram table rows evicted and re-read show up here).
$out = Join-Path $PSScriptRoot 'out\ramlog.csv'
if (-not (Test-Path $out)) { 'time,availMB,pageReadsPerSec,llamaWsMB' | Out-File -Encoding utf8 $out }
while ($true) {
  $c = Get-Counter '\Memory\Available MBytes','\Memory\Page Reads/sec' -ErrorAction SilentlyContinue
  $v = $c.CounterSamples | ForEach-Object { [math]::Round($_.CookedValue, 1) }
  $l = Get-Process llama-server -ErrorAction SilentlyContinue | Measure-Object WorkingSet64 -Sum
  $ws = if ($l.Count) { [int]($l.Sum / 1MB) } else { 0 }
  "{0},{1},{2},{3}" -f (Get-Date -Format s), $v[0], $v[1], $ws | Out-File -Append -Encoding utf8 $out
  if (Test-Path (Join-Path $PSScriptRoot 'out\DONE.json')) { break }
  Start-Sleep 60
}
