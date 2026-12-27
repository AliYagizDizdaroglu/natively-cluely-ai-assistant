# Known answers for night-gates-waive-updates.ps1, on stub gate scripts. Prints CAL OK n/n or exits 1. No system read.
$w = Join-Path $PSScriptRoot 'night-gates-waive-updates.ps1'
$dir = Join-Path $env:TEMP ('ngw-cal-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $dir | Out-Null
$fail = 0; $n = 0
function Case($name, $stubBody, $at, $wantCode, $wantLast) {
    $script:n++
    $stub = Join-Path $dir ('stub' + $script:n + '.ps1')
    Set-Content -Path $stub -Value ("param([string]`$At='')`r`n" + $stubBody) -Encoding ASCII
    $out = @(& powershell -NoProfile -ExecutionPolicy Bypass -File $w -At $at -Gates $stub)
    $code = $LASTEXITCODE
    $ok = ($code -eq $wantCode) -and ($out[-1] -eq $wantLast)
    Write-Output (($(if ($ok) { 'ok   ' } else { 'FAIL ' })) + $name + ' -> exit ' + $code + ', last: ' + $out[-1])
    if (-not $ok) { $script:fail++ }
}
$uFail = "'NIGHT updates: FAIL [x] active hours 15->6 do NOT cover; pause to y <= z; policy override values: none'"
$uOver = "'NIGHT updates: FAIL [x] active hours 15->6 do NOT cover; pause to y <= z; policy override values: NoAutoRebootWithLoggedOnUsers'"
Case 'all gates OK passes through' "'NIGHT GATES OK'; exit 0" '2026-11-04 07:00' 0 'NIGHT GATES OK'
Case 'sole updates FAIL on the waiver date is waived' "$uFail; 'NIGHT GATES FAILED (1): updates'; exit 1" '2026-11-04 07:00' 0 'NIGHT GATES OK'
Case 'sole updates FAIL on another date is refused' "$uFail; 'NIGHT GATES FAILED (1): updates'; exit 1" '2026-11-03 07:00' 1 'NIGHT GATES FAILED (1): updates'
Case 'updates FAIL with a policy override is refused' "$uOver; 'NIGHT GATES FAILED (1): updates'; exit 1" '2026-11-04 07:00' 1 'NIGHT GATES FAILED (1): updates'
Case 'updates plus power FAIL is refused' "$uFail; 'NIGHT GATES FAILED (2): power, updates'; exit 1" '2026-11-04 07:00' 1 'NIGHT GATES FAILED (2): power, updates'
Case 'sole power FAIL is refused' "'NIGHT GATES FAILED (1): power'; exit 1" '2026-11-04 07:00' 1 'NIGHT GATES FAILED (1): power'
Case 'a usage exit 2 passes through' "'usage'; exit 2" '2026-11-04 07:00' 2 'usage'
Remove-Item -Recurse -Force $dir
if ($fail -gt 0) { Write-Output ("CAL FAILED $fail of $n"); exit 1 }
Write-Output "CAL OK $n/$n"
