# Brief: build the bq-1204 overnight harness (Bonsai 2 vs Qwen)

Requirements = C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\bq-1204\PREREG.md (revision 2). Read it first, fully: it is the spec, with the exact values to use verbatim. A re-check is running in parallel; if it changes a rule, you will be told. Context: LEDGER.md (same folder).

Reuse, do not rewrite:
- C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\qsmall-1204\qsmall.mjs: replays a run's captured prompts through Ollama or llama.cpp (--llamacpp <port>) with the app filter chain + golden checks; flags --run, --cool-to, --temp, --top-p, --top-k, --presence, --batch, --num-predict, --stop-at. Copy it into bq-1204 and extend the COPY (never edit the qsmall-1204 original).
- qsmall-1204\run-arms-1.ps1 (how llama-server was started/stopped last night), export-arms.cjs (judge export), make-graders.cjs + grade\run-graders.cjs (Opus graders via claude-grader.cjs, one at a time), tally.cjs.
- warm-1204\spike-warm.mjs (early read, Broadcast + ffmpeg camera fps sampler, GPU sampler).
- llama-server: C:\Users\sotka\natively-models\llama.cpp\b12854\llama-server.exe; Bonsai GGUF C:\Users\sotka\natively-models\dl-1204\Ternary-Bonsai-2-27B-Q2_0.gguf; flags in LEDGER/PREREG.
- Qwen: Ollama tag qwen3.8-27b:ud-q3_k_xl (app options in PREREG).

Build (in C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\bq-1204\):
1. The extended replay script (early-read mode for BOTH runtimes as PREREG defines it; per-question timing fields PREREG needs; blind output naming per PREREG; missing/error answers recorded explicitly, never silently dropped).
2. The overnight runner (one Node script preferred; if PowerShell, save .ps1 with a UTF-8 BOM and use Set-Location -ErrorAction Stop — non-ASCII path "Masaüstü" breaks BOM-less PS 5.1): waits for Wow.exe to exit; pre-flight checks PREREG lists; blocks in PREREG order with model load/unload + VERIFIED unload between blocks (Ollama /api/ps empty, llama-server process gone, nvidia-smi memory back near idle); void/abort rules; stop time; a run.log with one line per block/event; never prints prompt/answer text.
3. Export + grading + tally scripts per PREREG (blind tags, one Opus grader at a time through claude-grader.cjs with the same flags as qsmall-1204\grade\run-graders.cjs; tally implements every gate exactly as PREREG writes it, refuses on wrong roster counts, prints numbers/ids only). Reuse sim-gates.mjs's gate code where possible so the tally and the simulation cannot disagree.
4. The informational coding check and Broadcast block only as PREREG specifies (they are cut first if time is short).

Tests first where testable: the tally/gate code (feed synthetic verdict sets with known answers: an equal pair, a clearly-worse Bonsai, a missing answer, a voided block) and the runner's block-order/void/stop logic (dry mode with a fake model client). Watch each test fail before the code passes it. A DRY mode that runs the whole runner against a fake client end to end (no GPU) must exist and pass.

Hard limits: do NOT start Ollama models, llama-server, Broadcast, the camera, or the app, and do not run any grader — the controller starts the real night after review. Never print captured prompts or answers; never read .env/credential/token files. Do not dispatch subagents. Do not touch the MAIN repo or qsmall-1204/warm-1204 originals.

Report: write C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\bq-1204\REPORT-harness.md (files, how to start the night, what each test covers, dry-run output summary, anything in PREREG you could not implement exactly). Reply with status (DONE / DONE_WITH_CONCERNS / BLOCKED), the file list, and a one-line test summary.
