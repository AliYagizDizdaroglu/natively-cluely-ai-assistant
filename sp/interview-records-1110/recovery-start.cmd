@echo off
rem 2026-11-10 interview-records live check: start the app once (outside the Claude sandbox, via a scheduled task) so its startup
rem recoverUnprocessedMeetings finishes the meeting the killed smoke left unprocessed; then stop it. Haiku stays off (user rule).
rem app:start also auto-starts a short meeting; after ~150 s it is killed, which exercises the autosave-on-kill path a second time.
set NATIVELY_HAIKU_SHADOW=
set NATIVELY_ARCHIVE=
cd /d "%~dp0..\..\..\natively-cluely-ai-assistant"
if not exist "electron\test\golden\interview60.run.mjs" (echo === RECOVERY REFUSED: repo not found from %~dp0 === > "%~dp0recovery-start.log" & exit /b 2)
echo === RECOVERY START %date% %time% === > "%~dp0recovery-start.log"
"C:\Program Files\nodejs\node.exe" electron\test\golden\interview60.run.mjs app:start >> "%~dp0recovery-start.log" 2>&1
"%SystemRoot%\System32\timeout.exe" /t 150 /nobreak >nul
"C:\Program Files\nodejs\node.exe" electron\test\golden\interview60.run.mjs app:stop >> "%~dp0recovery-start.log" 2>&1
echo === RECOVERY DONE %date% %time% === >> "%~dp0recovery-start.log"
