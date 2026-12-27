@echo off
rem wait for an idle PC (10 min), start Broadcast if absent, then both call checks one after the other. ASCII only.
cd /d "%~dp0"
set "LOG=%~dp0callprobe.log"
"C:\Program Files\nodejs\node.exe" "%~dp0..\live4-router\launch\wait-idle.mjs" --start-broadcast --deadline "%WAIT_DEADLINE%" > "%LOG%" 2>&1
if errorlevel 1 goto end
"C:\Program Files\nodejs\node.exe" callprobe.mjs call-first >> "%LOG%" 2>&1
"C:\Windows\System32\ping.exe" -n 16 127.0.0.1 > nul
"C:\Program Files\nodejs\node.exe" callprobe.mjs qwen-first >> "%LOG%" 2>&1
:end
echo PROBE-FINISHED >> "%LOG%"
