# Resume of night.mjs step S2 after Ollama was found down (run-fu died at fu2 loadModel: ECONNREFUSED 127.0.0.1:11434).
# Same commands, cwd and output files night.mjs uses; fu1 (complete) is skipped by run-fu itself.
$node = 'C:\Program Files\nodejs\node.exe'
$fu = Join-Path $PSScriptRoot '..\fu'
$logs = Join-Path $PSScriptRoot 'logs'
$log = Join-Path $PSScriptRoot 'out\fu-resume.log'
function Step($id, $a, $stdout) {
  $so = if ($stdout) { $stdout } else { Join-Path $logs "$id.resume.out.txt" }
  $p = Start-Process $node -ArgumentList $a -WorkingDirectory $fu -NoNewWindow -Wait -PassThru -RedirectStandardOutput $so -RedirectStandardError (Join-Path $logs "$id.resume.err.txt")
  "$(Get-Date -Format s) $id exit=$($p.ExitCode)" | Out-File -Append -Encoding utf8 $log
  return $p.ExitCode
}
if ((Step 's2-run-fu' @('run-fu.mjs')) -ne 0) { exit 1 }
if ((Step 's2-export-fu' @('export-fu.mjs')) -ne 0) { exit 1 }
$g = Join-Path 'grade' 'run-graders.mjs'
if ((Step 's2-grade-fu' @($g)) -ne 0) { if ((Step 's2-grade-fu-retry' @($g)) -ne 0) { exit 1 } }
Step 's2-tally-fu' @('tally-fu.mjs') (Join-Path $fu 'tally-fu.out.txt') | Out-Null
