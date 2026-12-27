// gen-launchers.mjs: writes the three q4-1210 launchers (ASCII, CRLF) and reads each back byte by byte. Never edit a launcher by hand or with sed:
// change this file and re-run it (tooling_flight_launchers).
//   launch-step1-app.cmd  step 1 app launch: the WT dev build idle, no meeting, then stopped
//   launch-smoke.cmd      DESIGN smoke: eight observations (smoke-run.mjs, then check-smoke.mjs)
//   (--target guard writes launch-flight-guard.cmd, --target drill writes launch-flight-drill.cmd; each ONLY that file)
//   launch-flight.cmd     the b1 hands-free flight on the WT build, llama flag ON, guard on (UNREGISTERED)
// node gen-launchers.mjs [--commit <40 hex>] [--out <dir>]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const COMMIT = opt('--commit', 'f949112195dc66f4845c9935a25df71862dcd335');
if (!/^[0-9a-f]{40}$/.test(COMMIT)) { console.error('--commit must be 40 lowercase hex'); process.exit(2); }
const OUT = path.resolve(opt('--out', HERE));
// --target guard (G2, 2026-12-13): writes ONLY launch-flight-guard.cmd, for the second worktree (wt-guard, run label f2-guard); the other three launchers are not touched.
const TARGET = opt('--target', 'all');
// --target drill (F3, 2026-12-13): writes ONLY launch-flight-drill.cmd: launch-flight.cmd on the same wt-llama, run label f3-drill, own logs, plus the Gemini-fail drill (NATIVELY_DRILL_GEMINI_FAIL) set after the clear block.
if (!['all', 'guard', 'drill'].includes(TARGET)) { console.error('--target must be all, guard or drill'); process.exit(2); }
// the default variant reproduces the original launchers byte for byte
const VARIANTS = {
    default: { wt: 'wt-n5', run: 'l4-flight', launcher: 'launch-flight.cmd' },   // 12-17: n6 reflight (empty-winner redirect); was n5-flight
    guard: { wt: 'wt-guard', run: 'f2-guard', launcher: 'launch-flight-guard.cmd' },
    drill: { wt: 'wt-n5', run: 'n5-drill', launcher: 'launch-flight-drill.cmd' },
};

const NODE = '"C:\\Program Files\\nodejs\\node.exe"';
const GIT = '"C:\\Program Files\\Git\\cmd\\git.exe"';
const G = 'electron\\test\\golden';
const RUNS = `${G}\\interview60.runs`;

// every name a launcher run must not inherit: the run's own names are set after this list. A `set X=` with no value UNSETS X in cmd.
// NOTE: the wrapper loads MAIN .env with --env-file, which never overrides a set name but WOULD fill an unset one: MAIN .env holds no NATIVELY_* name (checked, names only).
const CLEAR = ['NATIVELY_GEMINI_THINKING_LEVEL', 'NATIVELY_VERBAL_PRIMARY_MODEL', 'NATIVELY_VERBAL_HEDGE', 'NATIVELY_VERBAL_HEDGE_TRIGGER_MS', 'NATIVELY_FOLLOWUP_PARENT',
    'NATIVELY_LIVE_MODEL', 'NATIVELY_LIVE_MODE', 'NATIVELY_CAPTURE_PROMPTS', 'NATIVELY_QUESTION_DETECTION_MODEL', 'NATIVELY_FIRST_TOKEN_TIMEOUT_MS', 'NATIVELY_TURN_GATE_MS',
    'NATIVELY_TURN_SETTLE_MS', 'NATIVELY_TURN_UNFINISHED_HOLD_MS', 'NATIVELY_TURN_CONTINUATION_MS', 'NATIVELY_TURN_MAX_HOLD_MS', 'NATIVELY_TURN_WORDLESS_GRACE_MS',
    'NATIVELY_DETECTOR_CALIBRATE', 'NATIVELY_DETECTOR_CHAIN_TEST', 'NATIVELY_DETECTOR_CHAIN_TEST_QUESTIONS', 'NATIVELY_GEMMA_TTFT_MS', 'NATIVELY_GEMMA_MAX_ATTEMPTS',
    'NATIVELY_GEMMA_VISION_TTFT_MS', 'NATIVELY_GEMMA_VISION_TTFT_BASE_MS', 'NATIVELY_GEMMA_VISION_TTFT_PER_IMAGE_MS', 'NATIVELY_GEMMA_VISION_MAX_ATTEMPTS', 'NATIVELY_API_URL',
    'NATIVELY_BUILD_ALL_MAC_ARCHES', 'NATIVELY_EARLIER_QUESTION', 'NATIVELY_SCENARIOS', 'NATIVELY_HAIKU_SHADOW', 'NATIVELY_ARCHIVE', 'NATIVELY_QWEN_SHADOW', 'NATIVELY_QWEN_BREAKER_MIN',
    'NATIVELY_QWEN_BREAKER_N', 'NATIVELY_QWEN_STALL_MS', 'NATIVELY_QWEN_FALLBACK_MODEL', 'NATIVELY_QWEN_SHADOW_MODEL', 'NATIVELY_FAULT_DRILL', 'NATIVELY_LLAMA_EXE', 'NATIVELY_LLAMA_MODEL',
    'NATIVELY_LLAMA_PORT', 'NATIVELY_ROUTER_CONTEXT_SHA12', 'NATIVELY_DRILL_GUARD', 'NATIVELY_DRILL_GEMINI_FAIL', 'NATIVELY_ANSWER_GUARD', 'NATIVELY_LOCAL_LLAMA', 'NATIVELY_QWEN_FALLBACK',
    'NATIVELY_AUTOSTART_MEETING', 'NATIVELY_FLIGHT_ARMS', 'NATIVELY_FLIGHT_FOCUSED', 'NATIVELY_ROSTER', 'NATIVELY_STT_PROVIDER', 'NATIVELY_LIVE_ROUTER', 'NATIVELY_LIVE_ROUTER_MODEL', 'NATIVELY_TURN_REVIVE', 'I60_PROBE_DEADLINE_MIN'];

// F3: ordinals count answers from meeting start, probe answers included; each at most once (parseGeminiFailDrill, electron/services/faultDrill.ts). both@n = every Gemini leg rejects at once, stall@n = the legs never yield. arm.cjs runs the real parser on this value.
const DRILL_GEMINI_FAIL = 'both@3,stall@4,stall@6,stall@8,stall@10,stall@12,stall@14,stall@16,stall@18,stall@20,both@21,stall@22,stall@24,stall@26,stall@28,stall@30,stall@32,stall@34,stall@36,both@37,stall@38,stall@40';

function build(kind, v = VARIANTS.default, tag = kind) {
    const L = [];
    const rem = (t) => L.push('rem ' + t);
    const ERR = `"%TEMP%\\natively-l4-${tag}-launcher-error.log"`;
    const guard = (cond, msg, code) => { if (/[()]/.test(msg)) throw new Error('no parentheses inside an echo in an if-block: ' + msg); L.push(`if ${cond} (`, `  echo ${msg} >> ${ERR}`, `  exit /b ${code}`, ')'); };
    const logf = `"%OUTD%\\${tag}.launcher.log"`;
    L.push('@echo off');
    if (tag === 'flight-drill') rem('F3 variant of launch-flight.cmd (2026-12-13): the same guards and settings on the same WT wt-llama, run label f3-drill, own logs (flight-drill.launcher.log), and the Gemini-fail drill armed (NATIVELY_DRILL_GEMINI_FAIL) so the local Qwen server answers about half the questions in-app. UNREGISTERED. Task Natively-q4-flight-drill.');
    else if (tag === 'flight-guard') rem('G2 variant of launch-flight.cmd (2026-12-13): the same guards and settings, for the WT wt-guard (branch feat/router-length-guard), run label f2-guard, own logs (flight-guard.launcher.log). UNREGISTERED. Task Natively-q4-flight-guard.');
    else rem({
        step1: 'q4-1210 step 1 app launch: start the WT dev build (branch feat/local-llama-answer-guard) IDLE: no meeting, no llama flag, no model call, no audio; hold; stop it. Task Natively-q4-step1.',
        smoke: 'q4-1210 smoke (DESIGN, eight observations): NATIVELY_LOCAL_LLAMA UNSET (default ON), answer guard default ON, drills armed. Plays a short roster wav (the machine must be quiet and WoW absent). Task Natively-q4-smoke.',
        flight: 'q4-1210 flight: the b1 hands-free live40 hour on the WT build, llama flag UNSET (default ON), guard ON (default). UNREGISTERED until the user picks a time (register-task.ps1). Task Natively-q4-flight.',
    }[kind]);
    rem('Generated by gen-launchers.mjs, which reads the bytes back. Never edit by hand or with sed: change the generator and re-run it.');
    rem('Runs from a Windows scheduled task (interactive user): an app started from a Claude session reads a SHADOW credentials store (project_claude_sandbox_appdata). No key is read or printed here: run-with-main-env.mjs loads MAIN .env in the node process.');
    rem('Exit codes static: 9 WT folder not found, 8 audio or clips missing, 7 roster missing, 6 harness lacks the exit hook, 5 llama exe or model missing, 11 dist lacks the llama or guard markers, 12 HEAD is not the baked commit, 13 tracked files differ from HEAD, 16 a harness file missing, 17 a launch tool missing, 18 MAIN .env missing.');
    rem('Exit codes run: 20-27 machine-gate (WoW 20, electron running 21, no Broadcast 22, VRAM 23, llama present 24, not quiet 25, Ollama loaded 26, reading failed 27), 30 wav:check failed, then the run own exit code. Smoke and flight first wait for an idle PC (wait-idle.mjs, before the gate): 14 WAIT_DEADLINE not set, 28 deadline reached before the PC was idle, 29 NVIDIA Broadcast would not start, 2 bad wait arguments.');
    rem('NOTE ON STYLE: no parentheses inside any echo in an if-block (2026-09-20: a guard message with parentheses closed its own if-block and a flight died with no log).');
    rem('The WT folder sits under a non-ASCII MAIN folder name: found by wildcard so this file stays ASCII. The error log must not exist at arming.');
    L.push('set "WT="');
    L.push(`for /d %%D in ("%USERPROFILE%\\OneDrive\\Masa*") do if exist "%%D\\natively-cluely-ai-assistant\\.claude\\worktrees\\whole-turn\\.claude\\${v.wt}\\.git" set "WT=%%D\\natively-cluely-ai-assistant\\.claude\\worktrees\\whole-turn\\.claude\\${v.wt}"`);
    guard('not defined WT', 'WT folder not found under OneDrive Masa star', 9);
    L.push('cd /d "%WT%"');
    guard(`not exist "${G}\\interview60.flight.mjs"`, 'wrong working directory: %CD%', 9);
    if (kind !== 'step1') {
        // The idle wait comes BEFORE the build, commit and tree guards (11, 12, 13) so they check the tree that actually runs, not the one at T (the wait can last hours).
        // arm.cjs cuts this section out of its guards-only and mangled-guard copies.
        rem('WAIT-SECTION-BEGINS (A2): wait for an idle PC: user idle 10 min, no WoW, quiet audio, on AC; starts NVIDIA Broadcast first when absent (it must be up before any model load). WAIT_DEADLINE comes from register-task.ps1 -Deadline. Exit 28 deadline, 29 Broadcast.');
        L.push('set "OUTD=%~dp0out"');
        L.push('if not exist "%OUTD%" mkdir "%OUTD%"');
        guard('not defined WAIT_DEADLINE', 'WAIT_DEADLINE is not set - register with register-task.ps1 -Deadline', 14);
        guard('not exist "%~dp0wait-idle.mjs"', 'launch tool missing: wait-idle.mjs', 17);
        guard('not exist "%~dp0idle-ms.ps1"', 'launch tool missing: idle-ms.ps1', 17);
        L.push(`${NODE} "%~dp0wait-idle.mjs" --start-broadcast --deadline "%WAIT_DEADLINE%" >> ${logf} 2>&1`);
        L.push('set WAITIDLE=%errorlevel%');
        guard('not "%WAITIDLE%"=="0"', `wait for an idle PC failed - the ${kind} is not run - see ${tag}.launcher.log`, '%WAITIDLE%');
        rem('WAIT-SECTION-ENDS');
    }
    guard(`not exist "${G}\\live40.questions.mjs"`, 'live40 roster missing from the WT', 7);
    if (kind !== 'step1') guard(`not exist "${G}\\live40-tts-local\\EF01.wav"`, 'live40-tts-local clips missing - run copy-assets.mjs', 8);
    if (kind === 'flight') {
        guard(`not exist "${G}\\live40.wav"`, 'live40.wav missing - run copy-assets.mjs', 8);
        guard(`not exist "${G}\\probe-continuous.wav"`, 'probe-continuous.wav missing - run copy-assets.mjs', 8);
        guard(`not exist "${G}\\interview60.cues\\PY2.png"`, 'screenshot cue pngs missing - run copy-assets.mjs', 8);
    }
    rem('Guard: the harness must stop the app when a run ends - 5952b23.');
    L.push(`findstr /C:"process.on('exit', appStop)" "${G}\\interview60.run.mjs" >nul 2>&1`);
    guard('errorlevel 1', 'harness does not stop the app at exit', 6);
    if (kind !== 'step1') {
        guard('not exist "%USERPROFILE%\\natively-models\\llama.cpp\\b13016\\llama-server.exe"', 'llama-server.exe b13016 missing', 5);
        guard('not exist "%USERPROFILE%\\natively-models\\dl-1207gsq\\Qwen4-35B-A3B-GSQ-RCO-Q2_K_XL-00001-of-00002.gguf"', 'GSQ Q2_K_XL model shard 1 missing', 5);
        guard('not exist "%USERPROFILE%\\natively-models\\dl-1207gsq\\Qwen4-35B-A3B-GSQ-RCO-Q2_K_XL-00002-of-00002.gguf"', 'GSQ Q2_K_XL model shard 2 missing', 5);
    }
    rem('Guard: the dist must be the build that holds the llama backend and the answer guard (the markers are the startup log strings).');
    L.push('findstr /C:"on (default)" "dist-electron\\electron\\llm\\llamaServer.js" >nul 2>&1');
    guard('errorlevel 1', 'dist lacks the local llama marker - rebuild the WT', 11);
    L.push('findstr /C:"answer guard: on (default)" "dist-electron\\electron\\llm\\answerGuard.js" >nul 2>&1');
    guard('errorlevel 1', 'dist lacks the answer guard marker - rebuild the WT', 11);
    L.push('findstr /C:"stale killed pid" "dist-electron\\electron\\llm\\llamaServer.js" >nul 2>&1');
    guard('errorlevel 1', 'dist lacks the stale cleanup marker - rebuild the WT', 11);
    rem(`Guard: HEAD is the commit this launcher was generated for, and no tracked file differs from it (git diff compares content, so a stat-dirty index does not trip it). Read only.`);
    L.push(`for /f %%H in ('${GIT} rev-parse HEAD') do set "HEADSHA=%%H"`);
    guard(`not "%HEADSHA%"=="${COMMIT}"`, 'WT HEAD is not the commit this launcher was made for - regenerate with gen-launchers.mjs --commit', 12);
    L.push(`${GIT} diff --quiet HEAD --`);
    guard('errorlevel 1', 'tracked files in the WT differ from HEAD', 13);
    const harnessFiles = kind === 'flight'
        ? ['interview60.run.mjs', 'interview60.live-probe.cjs', 'interview60.prompts.mjs', 'interview60.answers.mjs', 'interview60.chains.mjs', 'interview60.judge.mjs', 'interview60.pass-record.mjs', 'interview60.metrics.mjs', 'roster.mjs', 'live40.clips.mjs', 'probeWait.mjs', 'routerCapture.mjs', 'interview60.cues.mjs']
        : ['interview60.run.mjs', 'interview60.metrics.mjs', 'roster.mjs', 'live40.clips.mjs', 'probeWait.mjs', 'routerCapture.mjs'];
    for (const f of harnessFiles) guard(`not exist "${G}\\${f}"`, `harness file missing: ${f}`, 16);
    const tools = { step1: ['run-with-main-env.mjs', 'machine-gate.mjs', 'app-idle.mjs'], smoke: ['run-with-main-env.mjs', 'machine-gate.mjs', 'audio-peak.ps1', 'wait-idle.mjs', 'idle-ms.ps1', 'probe-run.mjs', 'mk-smoke-wav.mjs', 'check-probe.mjs'], flight: ['run-with-main-env.mjs', 'machine-gate.mjs', 'audio-peak.ps1', 'wait-idle.mjs', 'idle-ms.ps1'] }[kind];
    for (const f of tools) guard(`not exist "%~dp0${f}"`, `launch tool missing: ${f}`, 17);
    guard('not exist "%WT%\\..\\..\\..\\..\\..\\.env"', 'MAIN .env not found five folders above the WT', 18);
    rem('RUN-SECTION-BEGINS (a guards-only copy is cut here and prints GUARDS_ALL_PASSED)');
    if (kind === 'step1') { L.push('set "OUTD=%~dp0out"'); L.push('if not exist "%OUTD%" mkdir "%OUTD%"'); }
    L.push(`if not exist "${RUNS}" mkdir "${RUNS}"`);
    rem('The environment. A set with no value UNSETS the name in cmd. Cleared first: every override a previous task may have left; then this run own names.');
    for (const n of CLEAR) L.push(`set ${n}=`);
    if (kind === 'step1') {
        L.push('set NATIVELY_QWEN_FALLBACK=0');
        L.push(`echo === LAUNCHER q4-step1 start %DATE% %TIME% commit %HEADSHA% === >> ${logf}`);
        L.push(`certutil -hashfile "%~f0" SHA256 >> ${logf} 2>&1`);
        rem('Machine gate for an idle app: electron not already running, nothing of llama. WoW, Broadcast, VRAM, audio and Ollama do not matter here: no meeting, no model.');
        L.push(`${NODE} "%~dp0machine-gate.mjs" --no-audio --allow-ollama-loaded --skip 20,22,23 >> ${logf} 2>&1`);
        L.push('set GATE=%errorlevel%');
        guard('not "%GATE%"=="0"', 'machine gate failed - see step1.launcher.log', '%GATE%');
        rem('Argument "keep" (the task passes it for the PREREG step 1 window): the idle app stays up, this launcher stays alive with it, until out\\step1-app.stop exists or 190 min pass. Without it: 45 s hold, then stop.');
        L.push('set "KEEPARG="');
        L.push('if /i "%~1"=="keep" set "KEEPARG=--keep 190"');
        L.push(`${NODE} "%~dp0run-with-main-env.mjs" "%~dp0app-idle.mjs" 45 "%OUTD%" %KEEPARG% >> ${logf} 2>&1`);
        L.push('set RUN_EXIT=%errorlevel%');
        L.push(`echo === RUN EXIT %RUN_EXIT% %DATE% %TIME% === >> ${logf}`);
        L.push(`${NODE} ${G}\\interview60.run.mjs app:stop >> ${logf} 2>&1`);
        L.push('exit /b %RUN_EXIT%');
    } else if (kind === 'smoke') {
        L.push('set NATIVELY_STT_PROVIDER=deepgram');
        L.push('set NATIVELY_ROSTER=live40');
        L.push('set NATIVELY_AUTOSTART_MEETING=1');
        rem('NATIVELY_QWEN_FALLBACK stays unset (default on): at the value 0 the llama flag throws. NATIVELY_ANSWER_GUARD stays unset (default ON). smoke-run.mjs sets the drills and the control run own env per app launch.');
        L.push(`echo === LAUNCHER q4-smoke start %DATE% %TIME% commit %HEADSHA% === >> ${logf}`);
        L.push(`certutil -hashfile "%~f0" SHA256 >> ${logf} 2>&1`);
        rem('Machine gate (DESIGN smoke): WoW absent, no electron, Broadcast running, VRAM used <= 1950 MiB (15360 - 13410, DESIGN), no llama anywhere, machine quiet, Ollama empty.');
        L.push(`${NODE} "%~dp0machine-gate.mjs" --vram 1950 >> ${logf} 2>&1`);
        L.push('set GATE=%errorlevel%');
        guard('not "%GATE%"=="0"', 'machine gate failed - the smoke is not run - see smoke.launcher.log', '%GATE%');
        L.push(`${NODE} "%~dp0run-with-main-env.mjs" "%~dp0probe-run.mjs" "%OUTD%" >> ${logf} 2>&1`);
        L.push('set RUN_EXIT=%errorlevel%');
        L.push(`echo === RUN EXIT %RUN_EXIT% %DATE% %TIME% === >> ${logf}`);
        L.push(`${NODE} ${G}\\interview60.run.mjs app:stop >> ${logf} 2>&1`);
        L.push(`${NODE} "%~dp0check-probe.mjs" --latest "%OUTD%" >> ${logf} 2>&1`);
        L.push('set CHECK_EXIT=%errorlevel%');
        L.push(`echo === CHECK EXIT %CHECK_EXIT% === >> ${logf}`);
        L.push('if not "%RUN_EXIT%"=="0" exit /b %RUN_EXIT%');
        L.push('exit /b %CHECK_EXIT%');
    } else {
        L.push('set NATIVELY_STT_PROVIDER=deepgram');
        L.push('set NATIVELY_LIVE_ROUTER=1');
        L.push('set NATIVELY_LIVE_ROUTER_MODEL=gemini-4-live');
        L.push('set NATIVELY_ROSTER=live40');
        L.push('set NATIVELY_TURN_REVIVE=1');
        L.push('set I60_PROBE_DEADLINE_MIN=35');
        L.push('set NATIVELY_FLIGHT_ARMS=high,low,captured-high');
        L.push('set NATIVELY_FLIGHT_FOCUSED=off');
        if (tag === 'flight-drill') L.push(`set NATIVELY_DRILL_GEMINI_FAIL=${DRILL_GEMINI_FAIL}`);
        rem('NATIVELY_QWEN_FALLBACK unset (default on; 0 would make the llama flag throw). NATIVELY_ANSWER_GUARD unset (default ON). NATIVELY_ROUTER_CONTEXT_SHA12 unset: the router context sha is printed, not gated (the WT build has not flown it).');
        rem('NATIVELY_HAIKU_SHADOW stays empty: no Haiku on the API (user rule 2026-11-10).');
        L.push(`echo === LAUNCHER q4-${tag} start %DATE% %TIME% commit %HEADSHA% === >> ${logf}`);
        L.push(`certutil -hashfile "%~f0" SHA256 >> ${logf} 2>&1`);
        rem('Machine gate: WoW absent, no electron, Broadcast running, no llama anywhere, machine quiet, Ollama empty. No VRAM limit here: the night harness owns the memory rules.');
        L.push(`${NODE} "%~dp0machine-gate.mjs" >> ${logf} 2>&1`);
        L.push('set GATE=%errorlevel%');
        guard('not "%GATE%"=="0"', `machine gate failed - the flight is not flown - see ${tag}.launcher.log`, '%GATE%');
        rem('Guard: the audio must hold exactly the roster clips and gaps. The wrapper brings the MAIN .env names; wav:check itself refuses without GEMINI_API_KEY (exit 2; F1 2026-12-13 11:3x died on it with exit 30), so it runs through the wrapper too.');
        L.push(`${NODE} "%~dp0run-with-main-env.mjs" ${G}\\interview60.run.mjs wav:check >> ${logf} 2>&1`);
        guard('not "%errorlevel%"=="0"', `live40.wav does not match the live40 roster - see ${tag}.launcher.log`, 30);
        rem('flight.mjs refuses a checkout with no .env beside package.json. The WT has none: a placeholder with NO key is made for the run and removed after it IF this launcher made it. Real keys come from the wrapper (node --env-file never overrides a set name; the placeholder holds none).');
        L.push('set MADE_ENV=0');
        L.push('if not exist ".env" set MADE_ENV=1');
        L.push(`if "%MADE_ENV%"=="1" echo # placeholder made by ${v.launcher}, no key: the keys come from the wrapper> ".env"`);
        L.push(`${NODE} "%~dp0run-with-main-env.mjs" ${G}\\interview60.flight.mjs ${v.run} >> ${logf} 2>&1`);
        L.push('set RUN_EXIT=%errorlevel%');
        L.push(`echo === RUN EXIT %RUN_EXIT% %DATE% %TIME% === >> ${logf}`);
        L.push(`${NODE} ${G}\\interview60.run.mjs app:stop >> ${logf} 2>&1`);
        L.push('if "%MADE_ENV%"=="1" del ".env" >nul 2>&1');
        L.push('exit /b %RUN_EXIT%');
    }
    return L.join('\r\n') + '\r\n';
}

const names = TARGET === 'guard' ? { flight: VARIANTS.guard.launcher } : TARGET === 'drill' ? { flight: VARIANTS.drill.launcher } : { step1: 'launch-step1-app.cmd', smoke: 'launch-smoke.cmd', flight: 'launch-flight.cmd' };
for (const kind of Object.keys(names)) {
    const text = TARGET === 'guard' ? build(kind, VARIANTS.guard, 'flight-guard') : TARGET === 'drill' ? build(kind, VARIANTS.drill, 'flight-drill') : build(kind);
    const file = path.join(OUT, names[kind]);
    fs.writeFileSync(file, text, 'latin1');
    const back = fs.readFileSync(file);
    const bad = [...back].findIndex((b) => b > 126 || (b < 32 && b !== 13 && b !== 10));
    const lf = (back.toString('latin1').match(/\n/g) ?? []).length, crlf = (back.toString('latin1').match(/\r\n/g) ?? []).length;
    if (bad >= 0 || lf !== crlf) { console.error(`${names[kind]}: readback FAILED (non-ASCII at ${bad}, LF ${lf} vs CRLF ${crlf})`); process.exit(1); }
    console.log(`${names[kind]}: ${back.length} bytes, ${lf} lines, ASCII + CRLF ok`);
}
