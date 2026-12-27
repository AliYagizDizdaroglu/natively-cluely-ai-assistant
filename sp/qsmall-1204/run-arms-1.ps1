# qsmall-1204 arms, part 1: Bonsai Q2_0 (llama-server already up on 8091) then the Q3 control on Ollama. Same prompts (12-04 flight's
# captured prompts), app sampling 0.7/0.8/20/presence 1.5, cooled to 75 C before each question. Numbers only in the outputs.
$L = 'C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\qsmall-1204'
Set-Location $L -ErrorAction Stop
$RUN = '2026-12-04T03-22-53-b1-final'
$common = @('--run', $RUN, '--temp', '0.7', '--top-p', '0.8', '--top-k', '20', '--presence', '1.5', '--batch', '2048', '--cool-to', '75')
"$(Get-Date -Format o) bonsai arm start" | Add-Content arms.log
& node qsmall.mjs bonsai-q2_0 bonsai-q2 @common --llamacpp 8091 *> out-bonsai-q2.txt
"$(Get-Date -Format o) bonsai arm exit $LASTEXITCODE" | Add-Content arms.log
Stop-Process -Name llama-server -Force -ErrorAction SilentlyContinue; Start-Sleep 5
"$(Get-Date -Format o) llama-server stopped; GPU $(nvidia-smi --query-gpu=memory.used --format=csv,noheader)" | Add-Content arms.log
& node qsmall.mjs qwen3.8-27b:ud-q3_k_xl q3-control @common *> out-q3-control.txt
"$(Get-Date -Format o) q3 arm exit $LASTEXITCODE" | Add-Content arms.log
Invoke-RestMethod -Method Post http://127.0.0.1:11434/api/generate -Body '{"model":"qwen3.8-27b:ud-q3_k_xl","keep_alive":0}' | Out-Null
"$(Get-Date -Format o) ARMS-1 DONE; ollama unloaded" | Add-Content arms.log
