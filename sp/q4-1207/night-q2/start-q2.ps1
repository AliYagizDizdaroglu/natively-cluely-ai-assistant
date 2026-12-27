# q4-1207 fallback arm: waits for gsq-dl2 (Q2_K_XL file 1) to finish, hard-links the already-verified Q8_0 n-gram table as the
# build's file 2 (the card: one table serves every build), then starts night-q2/night.mjs (S1 + S2 skip on markers; S3 passes at once).
$here = $PSScriptRoot
$status = Join-Path $here '..\gsq-dl2\status.json'
$log = Join-Path $here 'start-q2.log'
$dir = 'C:\Users\sotka\natively-models\dl-1207gsq'
function L($m) { "$(Get-Date -Format s) $m" | Out-File -Append -Encoding utf8 $log }
L 'waiting for gsq-dl2'
while ($true) {
  $s = $null; try { $s = Get-Content $status -Raw -Encoding UTF8 | ConvertFrom-Json } catch {}
  if ($s -and $s.done -eq 'OK') { break }
  if ($s -and $s.done -and $s.done -ne 'OK') { L "download ended: $($s.done) -> STOP"; exit 1 }
  Start-Sleep 60
}
$table = Join-Path $dir 'Qwen4-35B-A3B-GSQ-RCO-IQ3_XXS-00002-of-00002.gguf'
$link = Join-Path $dir 'Qwen4-35B-A3B-GSQ-RCO-Q2_K_XL-00002-of-00002.gguf'
if (-not (Test-Path $link)) { New-Item -ItemType HardLink -Path $link -Target $table | Out-Null }
if ((Get-Item $link).Length -ne 21760487616) { L 'hard link size wrong -> STOP'; exit 1 }
L 'download OK, table linked; starting night.mjs'
$p = Start-Process 'C:\Program Files\nodejs\node.exe' -ArgumentList 'night.mjs','--deadline','23:59' -WorkingDirectory $here -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $here 'night.stdout.txt') -RedirectStandardError (Join-Path $here 'night.stderr.txt')
L "night.mjs pid $($p.Id)"
