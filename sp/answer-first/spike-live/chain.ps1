Set-Location -LiteralPath 'C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\answer-first\spike-live'
foreach ($st in @(@('B0','1'),@('T','1'),@('B0','2'),@('T','2'))) {
  node run-spike.mjs --arm $st[0] --rep $st[1]
  "STEP $($st[0]) r$($st[1]) exit $LASTEXITCODE"
  if ($LASTEXITCODE -ne 0) { 'CHAIN STOPPED'; exit 1 }
}