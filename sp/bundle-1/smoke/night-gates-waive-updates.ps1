# night-gates-waive-updates.ps1: runs flight-eq's night-gates.ps1 unchanged and waives ONE gate for ONE flight day.
# User direction, chat, 2026-11-01 ~02:29 TST: "do it regardless of windows update". Named in AMENDMENT-r4-rev3-2026-11-01.md.
# It waives only a sole FAIL of 'updates', only with no policy override values, and only for -At on $WaiverDate, so it expires by itself.
# Every other result passes through untouched. Calibrated by night-gates-waive-updates.cal.ps1.
param(
    [string]$At = '',
    [string]$Gates = (Join-Path $PSScriptRoot '..\..\flight-eq\night-gates.ps1')
)
$WaiverDate = '2026-11-04'
$lines = @(& $Gates -At $At)
$code = $LASTEXITCODE
foreach ($l in $lines) { Write-Output $l }
if ($code -eq 0) { exit 0 }
$soleUpdates = ($code -eq 1) -and ($lines[-1] -eq 'NIGHT GATES FAILED (1): updates')
$noOverride = @($lines | Where-Object { $_ -like 'NIGHT updates: FAIL*' -and $_ -like '*policy override values: none' }).Count -eq 1
if ($soleUpdates -and $noOverride -and $At.StartsWith($WaiverDate)) {
    Write-Output ('NIGHT updates: WAIVED by the user for ' + $WaiverDate + ' (AMENDMENT-r4-rev3); a Windows restart during the run would be a VOID')
    Write-Output 'NIGHT GATES OK'
    exit 0
}
exit $code
