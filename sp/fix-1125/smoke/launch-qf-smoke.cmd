@echo off
rem Bundle-1 app smoke with the fault drill, task Natively-smoke-b1: the whole live40.wav hour, router flag ON, NATIVELY_FAULT_DRILL armed (SPEC-bundle-1 7.4, AMENDMENT-A1 section 3), run label b1-smoke. App hour only, no flight.mjs.
rem Derived from launch-b1-smoke.cmd by make-launcher-qf.mjs (SPEC-qwen-fallback section 7, Task 7). Never edit this file by hand and never with sed: change that script and re-run it.
rem This is the Qwen fallback drill smoke: the b1 smoke plus NATIVELY_QWEN_FALLBACK=1, the breaker window of 3 min and the Gemini-fail drill. It reads with read-smoke-qf.mjs (b1 rows plus QF rows).
rem Derived from router-default launch-rd.cmd and launch-router-smoke.cmd: same guard chain, same exit codes. No key wrapper: the app reads its own credentials; no key is read or printed here.
rem T arrives as the FIRST ARGUMENT from the task action, as yyyy-MM-dd HH:mm local +03:00: the guard checks the clock against it, the night gates read it.
rem Exit codes: 9 wrong folder, 8 audio missing, 7 roster missing, 6 harness does not stop the app, 12 commit not a full hash, 13 T argument missing, 11 a b1 tool missing, 14 a stale haiku-shadow.jsonl could not be moved aside, 5 wav:check failed, 3 dist proofs failed before or after the run, 4 guard failed, then the run own exit code, then the smoke read verdict.
rem NOTE ON STYLE: no parentheses inside any echo in an if-block. On 2026-09-20 a guard message citing a commit in parentheses closed its own if-block early and a flight died before takeoff with no log.
rem MAIN sits under a non-ASCII folder name: found by wildcard so this file stays ASCII. The error log must not exist at arming.
for /d %%D in ("%USERPROFILE%\OneDrive\Masa*") do if exist "%%D\natively-cluely-ai-assistant\.git" cd /d "%%D\natively-cluely-ai-assistant"
set B1T=
for /d %%D in ("%USERPROFILE%\OneDrive\Masa*") do if exist "%%D\natively-lab\sp\bundle-1\smoke\guard-b1.mjs" set B1T=%%D\natively-lab\sp\bundle-1\smoke
if "%B1T%"=="" (
  echo the bundle-1 smoke tools were not found under the OneDrive Masa folder >> "%TEMP%\natively-b1-smoke-launcher-error.log"
  exit /b 11
)
if not exist "electron\test\golden\interview60.flight.mjs" (
  echo wrong working directory: %CD% >> "%TEMP%\natively-b1-smoke-launcher-error.log"
  exit /b 9
)
if not exist "electron\test\golden\live40.wav" (
  echo live40.wav missing - build the audio first >> "%TEMP%\natively-b1-smoke-launcher-error.log"
  exit /b 8
)
if not exist "electron\test\golden\live40.questions.mjs" (
  echo live40 roster missing from this checkout >> "%TEMP%\natively-b1-smoke-launcher-error.log"
  exit /b 7
)
rem Guard: the harness must stop the app when a run ends - 5952b23.
findstr /C:"process.on('exit', appStop)" "electron\test\golden\interview60.run.mjs" >nul 2>&1
if not "%errorlevel%"=="0" (
  echo the harness does not stop the app when a run ends - pick 5952b23 into this checkout >> "%TEMP%\natively-b1-smoke-launcher-error.log"
  exit /b 6
)
if not exist "%~dp0guard-qf.mjs" (
  echo a qf tool is missing: guard-qf.mjs >> "%TEMP%\natively-b1-smoke-launcher-error.log"
  exit /b 11
)
if not exist "%B1T%\b1-proofs.mjs" (
  echo a b1 tool is missing: b1-proofs.mjs >> "%TEMP%\natively-b1-smoke-launcher-error.log"
  exit /b 11
)
if not exist "%B1T%\observe-session.ps1" (
  echo a b1 tool is missing: observe-session.ps1 >> "%TEMP%\natively-b1-smoke-launcher-error.log"
  exit /b 11
)
if not exist "%~dp0read-smoke-qf.mjs" (
  echo a qf tool is missing: read-smoke-qf.mjs >> "%TEMP%\natively-b1-smoke-launcher-error.log"
  exit /b 11
)
if not exist "%B1T%\..\check-smoke-cues.mjs" (
  echo a b1 tool is missing: check-smoke-cues.mjs >> "%TEMP%\natively-b1-smoke-launcher-error.log"
  exit /b 11
)
rem T: the first argument. An empty one refuses before anything runs.
set NATIVELY_B1_T=%~1
if "%NATIVELY_B1_T%"=="" (
  echo no T argument - the task passes T as yyyy-MM-dd HH:mm >> "%TEMP%\natively-b1-smoke-launcher-error.log"
  exit /b 13
)
rem The environment. A set with no value UNSETS the name in cmd. Cleared: every model, level, hedge, earlier-question, follow-up, turn, Gemma and test-chain override. Set: this run own names.
set NATIVELY_STT_PROVIDER=deepgram
set NATIVELY_LIVE_ROUTER=1
set NATIVELY_ROSTER=live40
set NATIVELY_TURN_REVIVE=1
set NATIVELY_B1_KIND=smoke
set NATIVELY_B1_TASK=Natively-smoke-b1
set NATIVELY_B1_EXTRA_REQUESTS=150
rem User rule 2026-11-10: no Haiku on the API until the user says so. Empty = unset = shadow off; the guard then skips hs1-hs3.
set NATIVELY_HAIKU_SHADOW=
set NATIVELY_ARCHIVE=
set NATIVELY_QWEN_SHADOW=
rem Section 7 arm: the fallback ON (the shadow stays empty and is disabled by the flag), breaker window 3 min, the other overrides UNSET, the Gemini-fail drill. NATIVELY_FAULT_DRILL below is unchanged: guard-b1 pins it.
set NATIVELY_B1_QF=1
set NATIVELY_QWEN_FALLBACK=1
set NATIVELY_QWEN_BREAKER_MIN=3
set NATIVELY_QWEN_BREAKER_N=
set NATIVELY_QWEN_STALL_MS=
set NATIVELY_QWEN_FALLBACK_MODEL=
set NATIVELY_DRILL_GEMINI_FAIL=both@4,both@8,stall@6,stall@10,b31@32-34
set I60_PROBE_DEADLINE_MIN=35
rem The drill: seconds after meeting start, NO space after the comma (faultDrill.ts splits on the comma and does not trim). router-drop at 600 s, ear-mute at 750 s: the wav plays about 1140 s of questions, about 110 s after the meeting starts, so the spec 1500 s would fall after the last question.
set NATIVELY_FAULT_DRILL=router-drop@600,ear-mute@750
rem NATIVELY_AUTOSTART_MEETING is the harness-only start; run.mjs app:start sets it to 1 for the app, and the drill is honoured only with it. Set here so the guard parses the drill exactly as the app will.
set NATIVELY_AUTOSTART_MEETING=1
set NATIVELY_FLIGHT_ARMS=
set NATIVELY_GEMINI_THINKING_LEVEL=
set NATIVELY_VERBAL_PRIMARY_MODEL=
set NATIVELY_VERBAL_HEDGE=
set NATIVELY_VERBAL_HEDGE_TRIGGER_MS=
set NATIVELY_FOLLOWUP_PARENT=
set NATIVELY_LIVE_MODEL=
set NATIVELY_LIVE_MODE=
set NATIVELY_CAPTURE_PROMPTS=
set NATIVELY_QUESTION_DETECTION_MODEL=
set NATIVELY_FIRST_TOKEN_TIMEOUT_MS=
set NATIVELY_TURN_GATE_MS=
set NATIVELY_TURN_SETTLE_MS=
set NATIVELY_TURN_UNFINISHED_HOLD_MS=
set NATIVELY_TURN_CONTINUATION_MS=
set NATIVELY_TURN_MAX_HOLD_MS=
set NATIVELY_TURN_WORDLESS_GRACE_MS=
set NATIVELY_DETECTOR_CALIBRATE=
set NATIVELY_DETECTOR_CHAIN_TEST=
set NATIVELY_DETECTOR_CHAIN_TEST_QUESTIONS=
set NATIVELY_GEMMA_TTFT_MS=
set NATIVELY_GEMMA_MAX_ATTEMPTS=
set NATIVELY_GEMMA_VISION_TTFT_MS=
set NATIVELY_GEMMA_VISION_TTFT_BASE_MS=
set NATIVELY_GEMMA_VISION_TTFT_PER_IMAGE_MS=
set NATIVELY_GEMMA_VISION_MAX_ATTEMPTS=
set NATIVELY_API_URL=
set NATIVELY_BUILD_ALL_MAC_ARCHES=
set NATIVELY_EARLIER_QUESTION=
set NATIVELY_SCENARIOS=
set NATIVELY_FLIGHT_COMMIT=fba180aa68cd555b7179a7f4213d21e2052a3fb4
rem The commit check: 40 lowercase hex characters, nothing else; the length is tested by substring because findstr cannot count to 40.
set COMMIT_OK=1
echo %NATIVELY_FLIGHT_COMMIT%| findstr /R /X "[0-9a-f][0-9a-f]*" >nul 2>&1
if errorlevel 1 set COMMIT_OK=0
if "%NATIVELY_FLIGHT_COMMIT:~39,1%"=="" set COMMIT_OK=0
if not "%NATIVELY_FLIGHT_COMMIT:~40,1%"=="" set COMMIT_OK=0
if "%COMMIT_OK%"=="0" (
  echo NATIVELY_FLIGHT_COMMIT is not a full 40 character hash - run gen-launchers-b1.mjs with the commit >> "%TEMP%\natively-b1-smoke-launcher-error.log"
  exit /b 12
)
echo === LAUNCHER b1-smoke start %DATE% %TIME% commit %NATIVELY_FLIGHT_COMMIT% T %NATIVELY_B1_T% === >> electron\test\golden\interview60.runs\b1-smoke.launcher.log
echo === TURN REVIVE %NATIVELY_TURN_REVIVE% === >> electron\test\golden\interview60.runs\b1-smoke.launcher.log
echo === QWEN SHADOW %NATIVELY_QWEN_SHADOW% === >> electron\test\golden\interview60.runs\b1-smoke.launcher.log
echo === QWEN FALLBACK %NATIVELY_QWEN_FALLBACK% BREAKER_MIN %NATIVELY_QWEN_BREAKER_MIN% DRILL %NATIVELY_DRILL_GEMINI_FAIL% === >> electron\test\golden\interview60.runs\b1-smoke.launcher.log
certutil -hashfile "%~f0" SHA256 >> electron\test\golden\interview60.runs\b1-smoke.launcher.log 2>&1
rem Guard: the audio must hold exactly the roster clips and gaps. NATIVELY_ROSTER=live40 was set above.
"C:\Program Files\nodejs\node.exe" electron\test\golden\interview60.run.mjs wav:check >> electron\test\golden\interview60.runs\b1-smoke.launcher.log 2>&1
if not "%errorlevel%"=="0" (
  echo live40.wav does not match the live40 roster - see b1-smoke.launcher.log >> "%TEMP%\natively-b1-smoke-launcher-error.log"
  exit /b 5
)
rem Dist proofs 1: the reduced bundle markers and shas, and the sha256 of the proof files, printed into the log. The root is passed in full: a relative root fails.
echo === DIST BEFORE THE RUN === >> electron\test\golden\interview60.runs\b1-smoke.launcher.log
"C:\Program Files\nodejs\node.exe" "%B1T%\b1-proofs.mjs" --root "%CD%" >> electron\test\golden\interview60.runs\b1-smoke.launcher.log 2>&1
if not "%errorlevel%"=="0" (
  echo dist proofs 1 failed - see b1-smoke.launcher.log >> "%TEMP%\natively-b1-smoke-launcher-error.log"
  exit /b 3
)
rem BEHAVIOURAL guard: with the precheck stamp and the clock window. Calibrated by breaking each premise once, see guard-b1-cal.txt.
"C:\Program Files\nodejs\node.exe" "%~dp0guard-qf.mjs" --kind smoke --require-precheck >> electron\test\golden\interview60.runs\b1-smoke.launcher.log 2>&1
if not "%errorlevel%"=="0" (
  echo behavioural guard failed - see b1-smoke.launcher.log >> "%TEMP%\natively-b1-smoke-launcher-error.log"
  exit /b 4
)
rem The Haiku shadow writes haiku-shadow.jsonl in the MAIN root: a file left there by an earlier run is moved aside BEFORE the run, so what is there afterwards is this run only. A move that fails refuses.
set HAIKU_PRE=0
if exist "haiku-shadow.jsonl" set HAIKU_PRE=1
if "%HAIKU_PRE%"=="1" move /y "haiku-shadow.jsonl" "electron\test\golden\interview60.runs\haiku-shadow.before-smoke.jsonl" >nul 2>&1
if exist "haiku-shadow.jsonl" (
  echo a stale haiku-shadow.jsonl could not be moved aside >> "%TEMP%\natively-b1-smoke-launcher-error.log"
  exit /b 14
)
if "%HAIKU_PRE%"=="1" echo === HAIKU SHADOW stale file moved to haiku-shadow.before-smoke.jsonl === >> electron\test\golden\interview60.runs\b1-smoke.launcher.log
rem Observability: a read-only sampler records the console session, the electron session ids and the visible electron windows every 20 s. It stops on the stop file or after 120 min, and is stopped below.
del "electron\test\golden\interview60.runs\b1-smoke.observe.stop" >nul 2>&1
start "" /b powershell -NoProfile -ExecutionPolicy Bypass -File "%B1T%\observe-session.ps1" -Out "electron\test\golden\interview60.runs\b1-smoke.observe.log" -Stop "electron\test\golden\interview60.runs\b1-smoke.observe.stop" -EverySec 20 -MaxMin 120 >nul 2>&1
rem The smoke itself: build, start, probe, preflight, the hour, snapshot, gate, stop. It stops the app by itself when it ends: process.on exit appStop, 5952b23.
"C:\Program Files\nodejs\node.exe" electron\test\golden\interview60.run.mjs auto b1-smoke >> electron\test\golden\interview60.runs\b1-smoke.launcher.log 2>&1
set RUN_EXIT=%errorlevel%
echo === RUN EXIT %RUN_EXIT% %DATE% %TIME% === >> electron\test\golden\interview60.runs\b1-smoke.launcher.log
"C:\Program Files\nodejs\node.exe" electron\test\golden\interview60.run.mjs app:stop >> electron\test\golden\interview60.runs\b1-smoke.launcher.log 2>&1
echo stop > "electron\test\golden\interview60.runs\b1-smoke.observe.stop"
rem The shadow file of THIS run: moved next to the run files, its line count logged; absent is logged too. HAIKU_HAS keeps an older file in the target from being reported as this run.
set HAIKU_HAS=0
if exist "haiku-shadow.jsonl" set HAIKU_HAS=1
if "%HAIKU_HAS%"=="1" move /y "haiku-shadow.jsonl" "electron\test\golden\interview60.runs\b1-smoke.haiku-shadow.jsonl" >nul 2>&1
if "%HAIKU_HAS%"=="1" if exist "haiku-shadow.jsonl" set HAIKU_HAS=2
set HAIKU_N=unreadable
if "%HAIKU_HAS%"=="1" for /f %%N in ('%SystemRoot%\System32\find.exe /c /v "" ^< "electron\test\golden\interview60.runs\b1-smoke.haiku-shadow.jsonl"') do set HAIKU_N=%%N
if "%HAIKU_HAS%"=="1" echo === HAIKU SHADOW file lines %HAIKU_N% in b1-smoke.haiku-shadow.jsonl === >> electron\test\golden\interview60.runs\b1-smoke.launcher.log
if "%HAIKU_HAS%"=="0" echo === HAIKU SHADOW no shadow file === >> electron\test\golden\interview60.runs\b1-smoke.launcher.log
if "%HAIKU_HAS%"=="2" echo === HAIKU SHADOW move failed - the file is still in the MAIN root === >> electron\test\golden\interview60.runs\b1-smoke.launcher.log
rem Dist proofs 2: the run rebuilds the dist when any electron source is newer than the oldest output, so THIS is the dist that ran. Each proof file sha256 must equal the one printed before the run, else the run is VOID.
echo === DIST AFTER THE RUN === >> electron\test\golden\interview60.runs\b1-smoke.launcher.log
"C:\Program Files\nodejs\node.exe" "%B1T%\b1-proofs.mjs" --root "%CD%" --same-as-log electron\test\golden\interview60.runs\b1-smoke.launcher.log >> electron\test\golden\interview60.runs\b1-smoke.launcher.log 2>&1
if not "%errorlevel%"=="0" (
  echo dist proofs 2 failed - the dist that ran is not the proven build - see b1-smoke.launcher.log >> "%TEMP%\natively-b1-smoke-launcher-error.log"
  exit /b 3
)
rem The smoke read: check-smoke-cues v5, the 7.4 bars, the drill evidence and the observability row, into bundle-1\smoke\SMOKE-READ.txt. Ids, counts and log-line names only. No model call.
"C:\Program Files\nodejs\node.exe" "%~dp0read-smoke-qf.mjs" --label b1-smoke --observe "electron\test\golden\interview60.runs\b1-smoke.observe.log" >> electron\test\golden\interview60.runs\b1-smoke.launcher.log 2>&1
set READ_EXIT=%errorlevel%
echo === SMOKE READ EXIT %READ_EXIT% %DATE% %TIME% === >> electron\test\golden\interview60.runs\b1-smoke.launcher.log
if not "%RUN_EXIT%"=="0" exit /b %RUN_EXIT%
exit /b %READ_EXIT%
