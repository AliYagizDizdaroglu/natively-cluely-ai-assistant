// arm.cjs: the arming ritual for the three n4-flight launchers. Starts no app, no model, no llama-server, plays no audio, registers nothing.
//   node arm.cjs            prints every result as a line "OK|BAD <what>"; exit 1 when any BAD
// 1 bytes: ASCII + CRLF, no parentheses inside an echo of an if-block.
// 2 guards-only copy (cut at the RUN-SECTION marker) prints GUARDS_ALL_PASSED, and leaves no error log.
// 3 mutants: each guard block forced to fire (its condition replaced by 1==1) must exit with THAT guard's own code.
// 4 machine-gate fixtures: a passing set exits 0, each failing set exits its own code.
// 5 check-smoke calibration: a synthetic good smoke gives 8 PASS, and each of 8 breakages gives FAIL on exactly its observation.
// 6 harness dry calls through the wrapper (non-app subcommands), syntax checks, and the files the harness opens.
const fs = require('fs'), path = require('path'), os = require('os');
const { spawnSync } = require('child_process');
const HERE = __dirname;
const WT = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/whole-turn/.claude/wt-integrate';
const NODE = process.execPath;
let bad = 0;
const out = (ok, what) => { if (!ok) bad++; console.log(`${ok ? 'OK ' : 'BAD'} ${what}`); };
const runCmd = (file) => spawnSync('cmd.exe', ['/d', '/c', `"${file}"`], { cwd: HERE, encoding: 'latin1', windowsVerbatimArguments: true, timeout: 120000 });
const errLog = (kind) => path.join(os.tmpdir(), `natively-q4-${kind}-launcher-error.log`);
const kinds = { step1: 'launch-step1-app.cmd', smoke: 'launch-smoke.cmd', flight: 'launch-flight.cmd', 'flight-guard': 'launch-flight-guard.cmd', 'flight-drill': 'launch-flight-drill.cmd' }; // G2 (2026-12-13): flight-guard = the second WT
const MARK = 'rem RUN-SECTION-BEGINS';

// 1 + 2 + 3
for (const [kind, file] of Object.entries(kinds)) {
    if (!fs.existsSync(path.join(HERE, file))) { out(false, `${file}: launcher missing`); delete kinds[kind]; continue; }
    const buf = fs.readFileSync(path.join(HERE, file)); const txt = buf.toString('latin1');
    out(![...buf].some((b) => b > 126 || (b < 32 && b !== 13 && b !== 10)) && (txt.match(/\n/g) || []).length === (txt.match(/\r\n/g) || []).length, `${file}: ASCII and CRLF on every line`);
    // the idle wait section (smoke, flight) is cut out of the guard copies: it would wait for the machine; it is tested in 3b
    const rawLines = txt.split('\r\n');
    const wb = rawLines.findIndex((l) => l.startsWith('rem WAIT-SECTION-BEGINS')), we = rawLines.findIndex((l) => l.startsWith('rem WAIT-SECTION-ENDS'));
    const lines = wb >= 0 && we > wb ? rawLines.slice(0, wb).concat(rawLines.slice(we + 1)) : rawLines;
    const cut = lines.findIndex((l) => l.startsWith(MARK));
    out(cut > 0, `${file}: run-section marker at line ${cut + 1}`);
    let parenBad = 0, blocks = [];
    lines.forEach((l, i) => {
        if (/^if .* \($/.test(l) && /^  echo /.test(lines[i + 1] ?? '')) { const m = lines[i + 2].match(/^  exit \/b (\S+)$/); if (/[()]/.test(lines[i + 1].replace(/ >> .*$/, '').slice(7))) parenBad++; if (m && i < cut) blocks.push({ i, code: m[1] }); }
    });
    out(parenBad === 0, `${file}: no parentheses inside an echo of an if-block`);
    const tmp = path.join(HERE, `_arm-${kind}.cmd`);
    try { fs.unlinkSync(errLog(kind)); } catch { /* none */ }
    fs.writeFileSync(tmp, lines.slice(0, cut).concat(['echo GUARDS_ALL_PASSED', '']).join('\r\n'), 'latin1');
    const g = runCmd(tmp);
    out(/GUARDS_ALL_PASSED/.test(g.stdout) && g.status === 0 && !fs.existsSync(errLog(kind)), `${file}: guards-only copy prints GUARDS_ALL_PASSED (exit ${g.status})`);
    if (!/GUARDS_ALL_PASSED/.test(g.stdout)) { console.log('   stdout: ' + g.stdout.slice(0, 300)); if (fs.existsSync(errLog(kind))) console.log('   errlog: ' + fs.readFileSync(errLog(kind), 'utf8').slice(0, 300)); }
    // mutants
    let hit = 0;
    for (const b of blocks) {
        try { fs.unlinkSync(errLog(kind)); } catch { /* none */ }
        const mut = lines.slice(0, cut).slice(); mut[b.i] = 'if 1==1 (';
        fs.writeFileSync(tmp, mut.concat(['echo GUARDS_ALL_PASSED', '']).join('\r\n'), 'latin1');
        const r = runCmd(tmp);
        const good = String(r.status) === b.code && !/GUARDS_ALL_PASSED/.test(r.stdout);
        if (good) hit++; else out(false, `${file}: mutant of guard line ${b.i + 1} expected exit ${b.code}, got ${r.status}`);
    }
    out(hit === blocks.length, `${file}: ${hit}/${blocks.length} mangled-guard copies exit with their own code (${[...new Set(blocks.map((b) => b.code))].join(',')})`);
    fs.unlinkSync(tmp); try { fs.unlinkSync(errLog(kind)); } catch { /* none */ }
}

// 3b the idle wait (A2): smoke and flight run wait-idle.mjs BEFORE the machine gate and end with its exit code; step1 does not wait.
for (const [kind, file] of Object.entries(kinds)) {
    const lines = fs.readFileSync(path.join(HERE, file), 'latin1').split('\r\n');
    const iWait = lines.findIndex((l) => /^"[^"]*node\.exe" "%~dp0wait-idle\.mjs"/.test(l));
    const iGate = lines.findIndex((l) => /^"[^"]*node\.exe" "%~dp0machine-gate\.mjs"/.test(l));
    const iRun = lines.findIndex((l) => l.startsWith(MARK));
    if (kind === 'step1') { out(iWait < 0, `${file}: no idle wait (step 1 unchanged)`); continue; }
    const idx = (re) => lines.findIndex((l) => re.test(l));
    const iHead = idx(/^if not "%HEADSHA%"==/), iDiff = idx(/git\.exe" diff --quiet/), iDist = idx(/^findstr \/C:"local llama: on"/), iLog = idx(/^echo === LAUNCHER/);
    out(iWait > 0 && /--start-broadcast/.test(lines[iWait]) && /--deadline "%WAIT_DEADLINE%"/.test(lines[iWait]) && iWait < iRun && iWait < iGate, `${file}: wait-idle --start-broadcast --deadline "%WAIT_DEADLINE%" runs before the run marker and the machine gate`);
    out(iWait < iDist && iWait < iHead && iWait < iDiff && iHead > 0 && iDiff > 0 && iDist > 0, `${file}: the wait comes BEFORE the dist-marker, HEAD and tree guards (11, 12, 13), so they check the tree that runs`);
    out(iLog > iWait && iLog > iHead, `${file}: the commit log line comes after the wait and the HEAD guard`);
    // the real wait section, run as a copy up to its end, with the log redirected to TEMP: no WAIT_DEADLINE -> 14; a deadline already passed -> wait-idle's 28 ends the launcher with 28
    {
        const we = lines.findIndex((l) => l.startsWith('rem WAIT-SECTION-ENDS'));
        const tmp = path.join(HERE, `_arm-wait-${kind}.cmd`);
        const body = lines.slice(0, we).join('\r\n').replace(/"%OUTD%\\[a-z0-9-]+\.launcher\.log"/g, '"%TEMP%\\_arm-wait.log"') + '\r\necho WAIT_SECTION_PASSED\r\n';
        fs.writeFileSync(tmp, body, 'latin1');
        const noDl = spawnSync('cmd.exe', ['/d', '/c', `"${tmp}"`], { cwd: HERE, encoding: 'latin1', windowsVerbatimArguments: true, timeout: 60000, env: { ...process.env, WAIT_DEADLINE: undefined } });
        out(noDl.status === 14 && !/WAIT_SECTION_PASSED/.test(noDl.stdout), `${file}: real wait section without WAIT_DEADLINE exits 14 (got ${noDl.status})`);
        const past = spawnSync('cmd.exe', ['/d', '/c', `"${tmp}"`], { cwd: HERE, encoding: 'latin1', windowsVerbatimArguments: true, timeout: 60000, env: { ...process.env, WAIT_DEADLINE: '2000-01-01 00:00' } });
        out(past.status === 28 && !/WAIT_SECTION_PASSED/.test(past.stdout), `${file}: real wait section with a passed deadline exits 28 (got ${past.status}), nothing started`);
        fs.unlinkSync(tmp); try { fs.unlinkSync(errLog(kind)); } catch { /* none */ } try { fs.unlinkSync(path.join(os.tmpdir(), '_arm-wait.log')); } catch { /* none */ }
    }
    out(lines[iWait + 1] === 'set WAITIDLE=%errorlevel%' && lines[iWait + 2].startsWith('if not "%WAITIDLE%"=="0" (') && lines[iWait + 4] === '  exit /b %WAITIDLE%', `${file}: a non-zero wait-idle exit ends the launcher with that code`);
    out(lines.slice(iWait - 14, iWait).some((l) => l === 'if not defined WAIT_DEADLINE ('), `${file}: refuses (exit 14) when WAIT_DEADLINE is not set`);
    const codes = lines.find((l) => l.startsWith('rem Exit codes run:')) ?? '';
    out(/\b28 deadline/.test(codes) && /\b29 NVIDIA Broadcast/.test(codes), `${file}: the static exit-code rem line lists 28 and 29`);
    out(lines.some((l) => /"%~dp0wait-idle\.mjs"/.test(l) && l.startsWith('if not exist')) && lines.some((l) => /"%~dp0idle-ms\.ps1"/.test(l) && l.startsWith('if not exist')), `${file}: guard 17 checks wait-idle.mjs and idle-ms.ps1 exist`);
}

// 3e G2 (2026-12-13): launch-flight-guard.cmd is launch-flight.cmd for the second worktree. It must name wt-guard, the HEAD of that WT, the run label f2-guard and its own logs, and be the
// SAME launcher otherwise: after mapping those four names back, every line but the leading description rem equals launch-flight.cmd. launch-flight.cmd must still point at WT-A.
{
    const WTG = WT.replace(/wt-integrate$/, 'wt-guard');
    const flightTxt = fs.readFileSync(path.join(HERE, 'launch-flight.cmd'), 'latin1'), guardTxt = fs.readFileSync(path.join(HERE, 'launch-flight-guard.cmd'), 'latin1');
    const headG = spawnSync('C:\\Program Files\\Git\\cmd\\git.exe', ['rev-parse', 'HEAD'], { cwd: WTG, encoding: 'utf8' }).stdout.trim();
    const headA = spawnSync('C:\\Program Files\\Git\\cmd\\git.exe', ['rev-parse', 'HEAD'], { cwd: WT, encoding: 'utf8' }).stdout.trim();
    const baked = (t) => [...new Set([...t.matchAll(/^if not "%HEADSHA%"=="?([0-9a-f]{40})/gm)].map((m) => m[1]))];
    const bg = baked(guardTxt), bf = baked(flightTxt);
    out(/^[0-9a-f]{40}$/.test(headG) && bg.length === 1 && bg[0] === headG, `launch-flight-guard.cmd bakes the commit ${bg[0]} = HEAD of wt-guard (${headG})`);
    out(/^[0-9a-f]{40}$/.test(headA) && bf.length === 1 && bf[0] === headA, `launch-flight.cmd bakes ${bf[0]} = HEAD of wt-llama (${headA}), unchanged by G2`);
    out(bg[0] !== bf[0], 'the two flight launchers bake different commits');
    out(!/wt-llama|n4-flight|natively-q4-flight-launcher|\\flight\.launcher\.log/.test(guardTxt) && (guardTxt.match(/wt-guard/g) || []).length >= 2 && /interview60\.flight\.mjs f2-guard >> "%OUTD%\\flight-guard\.launcher\.log"/.test(guardTxt), 'launch-flight-guard.cmd: names wt-guard, run label f2-guard, own logs; no wt-llama, no n4-flight, no flight.launcher.log');
    out(!/wt-guard|f2-guard/.test(flightTxt) && /interview60\.flight\.mjs n4-flight /.test(flightTxt), 'launch-flight.cmd: still wt-llama and n4-flight, nothing of the guard variant');
    const norm = guardTxt.replace(/flight-guard/g, 'flight').replace(/wt-guard/g, 'wt-llama').replace(/f2-guard/g, 'n4-flight').replace(new RegExp(headG, 'g'), headA).split('\r\n');
    const ref = flightTxt.split('\r\n');
    const diffs = ref.map((l, i) => (l !== norm[i] ? i + 1 : 0)).filter(Boolean);
    out(ref.length === norm.length && diffs.length === 1 && diffs[0] === 2, `launch-flight-guard.cmd = launch-flight.cmd with the four names mapped back, except the description rem (differing lines: ${JSON.stringify(diffs)} of ${ref.length})`);
    // the guarded build is really the guard build: WT-G dist carries the router length guard, WT-A dist does not (outside test files); both carry the markers guards 11 check
    const has = (wt, rel, s) => { try { return fs.readFileSync(`${wt}/dist-electron/electron/${rel}`, 'utf8').includes(s); } catch { return false; } };
    out(has(WTG, 'services/routerArbiter.js', 'long-question') && !has(WT, 'services/routerArbiter.js', 'long-question'), 'dist: wt-guard routerArbiter.js holds "long-question", wt-llama routerArbiter.js does not');
    out([WTG, WT].every((w) => has(w, 'llm/llamaServer.js', 'local llama: on') && has(w, 'llm/llamaServer.js', 'stale killed pid') && has(w, 'llm/answerGuard.js', 'answer guard: on (default)')), 'dist: both WTs carry the llama, stale-cleanup and answer-guard markers');
    const GG = WTG + '/electron/test/golden';
    out(['live40.wav', 'probe-continuous.wav', 'live40-tts-local/EF01.wav', 'interview60.cues/PY2.png'].every((f) => fs.existsSync(`${GG}/${f}`)), 'wt-guard holds the copied audio and cue assets');
    // 2026-12-13 F2: wt-guard lacked the gitignored native audio module, so the app captured no audio, Live closed for inactivity and
    // preflight gave up after 35 min. Each WT must hold MAIN's exact module.
    const NM = 'native-module/index.win32-x64-msvc.node', sha = (f) => fs.existsSync(f) ? require('crypto').createHash('sha256').update(fs.readFileSync(f)).digest('hex') : 'missing';
    const mainNm = sha(`C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/${NM}`);
    for (const w of [WT, WTG]) out(mainNm !== 'missing' && sha(`${w}/${NM}`) === mainNm, `${w.split('/').pop()} holds MAIN's native audio module (${sha(`${w}/${NM}`).slice(0, 12)} vs MAIN ${mainNm.slice(0, 12)})`);
}

// 3f F3 (2026-12-13): launch-flight-drill.cmd is launch-flight.cmd on the SAME wt-llama with run label n4-drill, own logs and ONE extra line, the Gemini-fail drill. After mapping n4-drill -> n4-flight and
// flight-drill -> flight and removing the description rem and that one line, it equals launch-flight.cmd line for line. The drill value is parsed by the REAL parser from the wt-llama dist (nothing re-implemented).
{
    const DF = 'launch-flight-drill.cmd', DRILL = 'NATIVELY_DRILL_GEMINI_FAIL';
    const has = fs.existsSync(path.join(HERE, DF));
    out(has, `${DF} exists`);
    const flightTxt = fs.readFileSync(path.join(HERE, 'launch-flight.cmd'), 'latin1'), guardTxt = fs.readFileSync(path.join(HERE, 'launch-flight-guard.cmd'), 'latin1');
    out(!new RegExp(DRILL + '=[^\\r\\n ]').test(flightTxt) && !new RegExp(DRILL + '=[^\\r\\n ]').test(guardTxt), `launch-flight.cmd and launch-flight-guard.cmd set no ${DRILL} value`);
    const drillTxt = has ? fs.readFileSync(path.join(HERE, DF), 'latin1') : '';
    const headA = spawnSync('C:\\Program Files\\Git\\cmd\\git.exe', ['rev-parse', 'HEAD'], { cwd: WT, encoding: 'utf8' }).stdout.trim();
    const baked = [...new Set([...drillTxt.matchAll(/^if not "%HEADSHA%"=="?([0-9a-f]{40})/gm)].map((m) => m[1]))];
    out(/^[0-9a-f]{40}$/.test(headA) && baked.length === 1 && baked[0] === headA, `${DF} bakes ${baked[0]} = HEAD of wt-llama (${headA})`);
    out(has && !/wt-guard|f2-guard|n4-flight|natively-q4-flight-launcher|\\flight\.launcher\.log/.test(drillTxt) && /interview60\.flight\.mjs n4-drill >> "%OUTD%\\flight-drill\.launcher\.log"/.test(drillTxt) && /natively-q4-flight-drill-launcher-error\.log/.test(drillTxt) && (drillTxt.match(/wt-llama/g) || []).length >= 2, `${DF}: wt-llama, run label n4-drill, own logs and error log; no wt-guard, f2-guard, n4-flight, flight.launcher.log`);
    const setIdx = drillTxt.split('\r\n').flatMap((l, i) => (l.startsWith('set ' + DRILL + '=') && l.length > ('set ' + DRILL + '=').length ? [i] : []));
    out(setIdx.length === 1, `${DF}: exactly one "set ${DRILL}=<value>" line (${setIdx.length})`);
    const dl = drillTxt.split('\r\n');
    const norm = dl.filter((l, i) => i !== setIdx[0]).join('\r\n').replace(/flight-drill/g, 'flight').replace(/n4-drill/g, 'n4-flight').split('\r\n');
    const ref = flightTxt.split('\r\n');
    const diffs = ref.map((l, i) => (l !== norm[i] ? i + 1 : 0)).filter(Boolean);
    out(has && ref.length === norm.length && diffs.length === 1 && diffs[0] === 2, `${DF} = launch-flight.cmd with the names mapped back, minus the description rem and the one ${DRILL} line (differing lines: ${JSON.stringify(diffs)} of ${ref.length})`);
    const clearIdx = dl.findIndex((l) => l === 'set ' + DRILL + '=');
    out(clearIdx > 0 && setIdx.length === 1 && clearIdx < setIdx[0], `${DF}: the set line (${setIdx[0] + 1}) comes after the clear line (${clearIdx + 1})`);
    // the value must parse with the real parser from the built wt-llama dist: ok with 22 tokens
    let pr = { status: -1, text: 'no drill launcher' };
    if (has && setIdx.length === 1) {
        const spec = dl[setIdx[0]].slice(('set ' + DRILL + '=').length);
        const js = `const m=require(process.argv[1]);const r=m.parseGeminiFailDrill(process.argv[2],{packaged:false,harness:true,qwenOn:true});console.log(JSON.stringify({ok:r.ok,n:r.tokens?r.tokens.length:null,reason:r.reason??null}))`;
        const rr = spawnSync(NODE, ['-e', js, `${WT}/dist-electron/electron/services/faultDrill.js`, spec], { encoding: 'utf8', timeout: 30000 });
        pr = { status: rr.status, text: (rr.stdout + rr.stderr).trim() };
    }
    let parsed = null; try { parsed = JSON.parse(pr.text); } catch { /* not json */ }
    out(!!parsed && parsed.ok === true && parsed.n === 22, `${DF}: ${DRILL} value parses with the real parseGeminiFailDrill (wt-llama dist): ${pr.text.slice(0, 160)}`);
}

// 3d the hidden task wrapper: wscript.exe + run-hidden.vbs passes the launcher's exit code, WAIT_DEADLINE and the extra argument through. Registers and starts nothing.
{
    const vbs = path.join(HERE, 'run-hidden.vbs'), stub = path.join(HERE, 'stub-exit28.cmd'), sink = path.join(os.tmpdir(), '_a2-stub.txt');
    const hid = (dl, extra) => { try { fs.unlinkSync(sink); } catch { /* none */ } const r = spawnSync('wscript.exe', ['//B', '//nologo', vbs, stub, dl, extra], { encoding: 'latin1', timeout: 60000 }); return { status: r.status, seen: fs.existsSync(sink) ? fs.readFileSync(sink, 'latin1').trim() : '' }; };
    let h = hid('2026-12-14 14:30', 'keep'); out(h.status === 28 && h.seen === 'GOT deadline=2026-12-14 14:30 arg1=keep', `run-hidden.vbs (wscript //B): a stub launcher exiting 28 gives exit ${h.status}; it saw "${h.seen}"`);
    h = hid('-', '-'); out(h.status === 28 && h.seen === 'GOT deadline= arg1=', `run-hidden.vbs with "-" "-": exit ${h.status}; deadline unset, no extra argument ("${h.seen}")`);
    try { fs.unlinkSync(sink); } catch { /* none */ }
    const f = (d) => new Date(Date.now() + d * 86400000).toISOString().slice(0, 10);
    const plan = spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(HERE, 'register-task.ps1'), '-Kind', 'smoke', '-T', `${f(3)} 22:00`, '-Deadline', `${f(4)} 06:00`], { encoding: 'utf8', timeout: 60000 });
    out(plan.status === 0 && /arguments=\/\/B \/\/nologo ".*run-hidden\.vbs" ".*launch-smoke\.cmd" "\d{4}-\d{2}-\d{2} 06:00" "-"/.test(plan.stdout) && /limitHours=10 \(run 2 \+ wait 8\)/.test(plan.stdout) && /PLAN ONLY: nothing registered/.test(plan.stdout), 'register-task.ps1 plan: wscript.exe + run-hidden.vbs, WAIT_DEADLINE argument, limit 10 h = 2 + 8, plan only');
}

// 3c wait-idle.mjs, fixture-driven (nothing read from the machine, nothing launched). Calibrated by a mutant with the idle check removed.
const WAIT = path.join(HERE, 'wait-idle.mjs');
const okFx = { idleMs: 700000, procs: ['explorer.exe', 'NVIDIA Broadcast.exe'], peak: 0.001, battery: [2], broadcastAfterStart: true };
const waitRun = (script, fxObj, extra = []) => {
    const f = path.join(os.tmpdir(), `wait-fx-${process.pid}.json`); fs.writeFileSync(f, JSON.stringify(fxObj));
    const r = spawnSync(NODE, [script, '--interval-s', '0.05', '--broadcast-wait-s', '0', '--fixture', f, ...extra], { encoding: 'utf8', timeout: 30000 }); fs.unlinkSync(f);
    return { status: r.status, text: r.stdout + r.stderr };
};
const PAST = ['--deadline', '2000-01-01 00:00'];
const FUT = ['--deadline', '2099-01-01 00:00'];
// blocker cases need the deadline to arrive AFTER at least one check: the fixture clock starts at `now` and advances 60 s per check
const CLK = { now: '2026-01-01 00:00:00' }, DL = ['--deadline', '2026-01-01 00:02'];
const waitCase = (script, name, fxObj, extra, want, re) => { const r = waitRun(script, fxObj, extra); out(r.status === want && (!re || re.test(r.text)), `wait-idle fixture ${name}: exit ${r.status} (want ${want})`); return r; };
waitCase(WAIT, 'ready', okFx, [], 0, /verdict=READY[\s\S]*IDLE_READY/);
waitCase(WAIT, 'deadline already passed + ready -> 28 before any check', okFx, PAST, 28, /deadline passed before start/);
waitCase(WAIT, 'deadline already passed: no check line, no Broadcast start', { ...okFx, procs: ['explorer.exe'] }, ['--start-broadcast', ...PAST], 28, /^(?![\s\S]*(WAIT |BROADCAST))/);
waitCase(WAIT, 'idle short', { ...okFx, ...CLK, idleMs: 120000 }, DL, 28, /idle 120s < 600s[\s\S]*DEADLINE_REACHED/);
waitCase(WAIT, 'wow present', { ...okFx, ...CLK, procs: [...okFx.procs, 'Wow.exe', 'WowVoiceProxy.exe'] }, DL, 28, /WoW running: Wow\.exe, WowVoiceProxy\.exe/);
waitCase(WAIT, 'loud', { ...okFx, ...CLK, peak: 0.3 }, DL, 28, /audio not quiet: peak 0\.3/);
waitCase(WAIT, 'on battery', { ...okFx, ...CLK, battery: [1] }, DL, 28, /on battery/);
for (const st of [2, 3, 6, 7, 8, 9, 11]) waitCase(WAIT, `battery status ${st} = AC`, { ...okFx, battery: [st] }, FUT, 0);
for (const st of [1, 4, 5, 10]) waitCase(WAIT, `battery status ${st} = on battery`, { ...okFx, ...CLK, battery: [st] }, DL, 28, /on battery/);
waitCase(WAIT, 'no battery counts as AC', { ...okFx, battery: [] }, [], 0);
waitCase(WAIT, 'idle exactly --idle-min', { ...okFx, idleMs: 600000 }, [], 0);
waitCase(WAIT, '--idle-min 1 with 90 s idle', { ...okFx, idleMs: 90000 }, ['--idle-min', '1'], 0);
waitCase(WAIT, 'blocked then ready (waits, then exits 0)', [{ ...okFx, idleMs: 1000 }, { ...okFx, idleMs: 1000 }, okFx], ['--deadline', '2099-01-01 00:00'], 0, /BLOCKED[\s\S]*BLOCKED[\s\S]*READY/);
waitCase(WAIT, 'deadline arrives while still blocked (3 checks, 60 s apart on the fixture clock)', { ...okFx, ...CLK, peak: 0.5 }, DL, 28, /(WAIT [^\n]*\n){3}DEADLINE_REACHED[^\n]*audio not quiet/);
waitCase(WAIT, 'bad deadline refused', okFx, ['--deadline', '12/13 10:00'], 2);
waitCase(WAIT, 'Broadcast absent, no --start-broadcast: no start', { ...okFx, procs: ['explorer.exe'] }, [], 0, /^(?![\s\S]*BROADCAST)/);
waitCase(WAIT, 'Broadcast absent + --start-broadcast: starter called, then up', { ...okFx, procs: ['explorer.exe'] }, ['--start-broadcast'], 0, /BROADCAST start requested[\s\S]*BROADCAST_UP[\s\S]*IDLE_READY/);
waitCase(WAIT, 'Broadcast absent + --start-broadcast, never comes up -> 29', { ...okFx, procs: ['explorer.exe'], broadcastAfterStart: false }, ['--start-broadcast'], 29, /BROADCAST_FAILED/);
waitCase(WAIT, 'Broadcast already running + --start-broadcast: starter not called', okFx, ['--start-broadcast'], 0, /^(?![\s\S]*BROADCAST start requested)/);
waitCase(WAIT, 'Broadcast not started while another blocker holds', { ...okFx, ...CLK, procs: ['explorer.exe'], idleMs: 1000 }, ['--start-broadcast', ...DL], 28, /^(?![\s\S]*BROADCAST)/);
// calibration (rule 8): the same idle-short case must NOT block once the idle check is removed from the script
{
    const src = fs.readFileSync(WAIT, 'utf8');
    const needle = "else if (r.idleS < idleMin * 60) why.push(";
    out(src.includes(needle), 'wait-idle mutation target found');
    const mut = path.join(HERE, '_mut-wait-idle.mjs'); fs.writeFileSync(mut, src.replace(needle, "else if (false) why.push("));
    const m = waitRun(mut, { ...okFx, ...CLK, idleMs: 1000 }, DL); fs.unlinkSync(mut);
    out(m.status === 0, `mutant without the idle check: the idle-short case now exits ${m.status} (0 = the real test would FAIL, so it detects the removal)`);
}

// 4 machine-gate fixtures
const GATE = path.join(HERE, 'machine-gate.mjs');
const base = { procs: ['NVIDIA Broadcast.exe', 'explorer.exe'], vramMiB: 1100, listeners: [11434], ollama: [], peak: 0.001, llamaPidFile: false };
const gateCase = (name, patch, want, extra = []) => {
    const f = path.join(os.tmpdir(), `gate-fx-${name}.json`); fs.writeFileSync(f, JSON.stringify({ ...base, ...patch }));
    const r = spawnSync(NODE, [GATE, '--vram', '1950', '--fixture', f, ...extra], { encoding: 'utf8' }); fs.unlinkSync(f);
    out(r.status === want && (want === 0 ? /GATE_ALL_PASSED/.test(r.stdout) : new RegExp(`FAIL ${want}\\b`).test(r.stdout)), `machine-gate fixture ${name}: exit ${r.status} (want ${want})`);
};
gateCase('all-clear', {}, 0);
gateCase('wow', { procs: [...base.procs, 'Wow.exe'] }, 20);
gateCase('electron', { procs: [...base.procs, 'electron.exe'] }, 21);
gateCase('no-broadcast', { procs: ['explorer.exe'] }, 22);
gateCase('vram', { vramMiB: 3500 }, 23);
gateCase('llama-proc', { procs: [...base.procs, 'llama-server.exe'] }, 24);
gateCase('llama-port', { listeners: [8092] }, 24);
gateCase('loud', { peak: 0.3 }, 25);
gateCase('ollama', { ollama: ['qwen3.8-27b'] }, 26);
gateCase('step1-flags', { procs: ['Wow.exe', 'explorer.exe'], vramMiB: 9000, peak: 0.9, ollama: ['x'] }, 0, ['--no-audio', '--allow-ollama-loaded', '--skip', '20,22,23']);

// 5 check-smoke calibration
const CHECK = path.join(HERE, 'check-smoke.mjs');
const T = (m) => `2026-12-10T12:00:00.000Z [LOG] ${m}`;
const goodA = [T('[Main] answer guard: on (default)'), T('[Main] local llama: on model=m.gguf port=8092 args=--port 8092'), T('[LLMHelper] local llama: spawned pid=100'), T('[LLMHelper] local llama: ready 20000ms'), T('[LLMHelper] local llama: warm ok 900ms promptTok=10'),
    T('[LLMHelper] verbal hedge: won by gemini-3.5-flash-lite at 1200ms; other=aborted'), T('[Answer] guard: pass held=0c 0ms'),
    T('[LLMHelper] qwen leg: first token at 2500ms (leg 2400ms)'), T('[LLMHelper] verbal hedge: won by qwen-local at 2600ms; other=aborted'), T('[LLMHelper] qwen leg: done promptTok=5 promptMs=90 evalTok=40 evalMs=600 doneReason=stop'), T('[Answer] guard: pass held=0c 0ms'),
    T('[Answer] guard: trip kind=meta_subject head=30c held=10ms model=gemini-3.5-flash-lite action=retry'), T('[Answer] guard: pass held=0c 0ms')].join('\n');
const goodB = [T('[Main] answer guard: off'), T('[LLMHelper] qwen warm: ok 13000ms vram=13477'), T('[LLMHelper] verbal hedge: won by gemini-3.5-flash-lite at 1300ms; other=aborted')].join('\n');
const goodFacts = () => ({ stamp: 'x', vramBeforeA: 1100, runs: {
    A: { started: true, warm: true, llama: [{ pid: 100, cmd: 'llama-server.exe --port 8092 -m x' }], ollamaPs: [], vramReady: 14500, gracefulExited: true, gracefulMs: 2000, llamaAfter: [], vramAfter: 1150 },
    B: { started: true, warm: true, llamaSeen: 0 }, C: { started: true, warm: true, killed: true, mainPid: 9, llamaBefore: [{ pid: 101, cmd: '--port 8092' }], llamaGoneMs: 1500, llamaLeft: [] }, D: { started: true, llamaAfter: [] } }, stops: [{ tag: 'D', before: [], after5s: [] }] });
const writeSmoke = (name, mut) => {
    const d = path.join(os.tmpdir(), `smoke-cal-${name}`); fs.mkdirSync(d, { recursive: true });
    const s = { A: goodA, B: goodB, C: '', D: T('[Main] answer guard: on (default)'), facts: goodFacts() }; mut(s);
    fs.writeFileSync(path.join(d, 'runA.debug.log'), s.A); fs.writeFileSync(path.join(d, 'runB.debug.log'), s.B); fs.writeFileSync(path.join(d, 'runC.debug.log'), s.C); fs.writeFileSync(path.join(d, 'runD.debug.log'), s.D);
    fs.writeFileSync(path.join(d, 'facts.json'), JSON.stringify(s.facts)); return d;
};
const check = (d) => { const r = spawnSync(NODE, [CHECK, d], { encoding: 'utf8' }); return { status: r.status, fails: [...r.stdout.matchAll(/^FAIL (\d)/gm)].map((m) => Number(m[1])), pass: (r.stdout.match(/^PASS \d/gm) || []).length, text: r.stdout }; };
let r = check(writeSmoke('good', () => {})); out(r.status === 0 && r.pass === 8, `check-smoke on a synthetic good smoke: ${r.pass} PASS, exit ${r.status}`);
const muts = [
    [1, (s) => { s.B = s.B.replace('answer guard: off', 'answer guard: on (default)'); }],
    [2, (s) => { s.facts.runs.A.llama = [{ pid: 100, cmd: 'llama-server.exe --port 8091' }]; }],
    [3, (s) => { s.A = s.A.replace('first token at 2500ms (leg 2400ms)', 'first token at 9900ms (leg 9800ms)'); }],
    [4, (s) => { s.A = s.A.replace('[Answer] guard: pass held=0c 0ms', '[Answer] guard: pass held=40c 0ms'); }],
    [5, (s) => { s.A = s.A.replace('kind=meta_subject', 'kind=other'); }],
    [6, (s) => { s.facts.runs.A.llamaAfter = [{ pid: 100, cmd: '' }]; }],
    [7, (s) => { s.B += '\n' + T('[LLMHelper] local llama: spawned pid=7'); }],
    [8, (s) => { s.facts.runs.C.llamaGoneMs = 9000; }],
    [8, (s) => { s.facts.stops[0].after5s = [{ name: 'llama-server.exe', pid: 5, ppid: 4 }]; }],
];
for (const [n, m] of muts) { r = check(writeSmoke(`m${n}`, m)); out(r.fails.length === 1 && r.fails[0] === n && r.status === 1, `check-smoke breakage ${n} -> FAIL exactly observation ${n} (got ${JSON.stringify(r.fails)})`); }

// 6 syntax + harness files + wrapper dry calls
for (const f of ['run-with-main-env.mjs', 'machine-gate.mjs', 'app-idle.mjs', 'smoke-run.mjs', 'mk-smoke-wav.mjs', 'check-smoke.mjs', 'gen-launchers.mjs', 'copy-assets.mjs', 'wait-idle.mjs']) {
    const c = spawnSync(NODE, ['--check', path.join(HERE, f)], { encoding: 'utf8' }); out(c.status === 0, `node --check ${f}`);
}
const G = WT + '/electron/test/golden';
const flightText = fs.readFileSync(`${G}/interview60.flight.mjs`, 'utf8') + fs.readFileSync(`${G}/interview60.run.mjs`, 'utf8') + fs.readFileSync(`${G}/interview60.answers.mjs`, 'utf8') + fs.readFileSync(`${G}/interview60.pass-record.mjs`, 'utf8');
const opened = [...new Set([...flightText.matchAll(/'(interview60\.[a-z-]+\.(?:mjs|cjs)|interview60\.[a-z]+\.(?:mjs|cjs)|roster\.mjs|live40\.[a-z]+\.mjs|probeWait\.mjs|routerCapture\.mjs|harness\.mjs)'/g)].map((m) => m[1]))];
const missing = opened.filter((f) => !fs.existsSync(`${G}/${f}`));
out(missing.length === 0, `every harness file named in flight/run/answers/pass-record exists in the WT (${opened.length} names${missing.length ? '; MISSING ' + missing.join(',') : ''})`);
const wenv = { ...process.env, NATIVELY_ROSTER: 'live40', NATIVELY_QWEN_FALLBACK: '0' };
const wrap = (args, env = wenv) => spawnSync(NODE, [path.join(HERE, 'run-with-main-env.mjs'), ...args], { cwd: WT, encoding: 'utf8', env, timeout: 120000 });
r = wrap([`${G}/interview60.run.mjs`, 'wav:check']); out(r.status === 0 && /matches/.test(r.stdout), `wrapper + run.mjs wav:check (live40): exit ${r.status}: ${r.stdout.trim().slice(0, 120)}`);
// 2026-12-13: the check above ran wav:check through the wrapper while the launchers called it bare, so F1 died with exit 30. Check the launchers' own lines.
for (const lf of ['launch-flight.cmd', 'launch-flight-guard.cmd', 'launch-flight-drill.cmd']) {
  if (!fs.existsSync(path.join(HERE, lf))) { out(false, `${lf}: launcher missing, wav:check line not checked`); continue; }
  const wl = fs.readFileSync(path.join(HERE, lf), 'utf8').split(/\r?\n/).filter((l) => /wav:check/.test(l) && !/^rem /i.test(l));
  out(wl.length === 1 && /run-with-main-env\.mjs/.test(wl[0]), `${lf}: its wav:check line runs through run-with-main-env.mjs (${wl.length} line(s))`);
}
r = wrap([`${G}/interview60.run.mjs`, 'app:stop']); out(r.status === 0 && !/Error/.test(r.stderr), `wrapper + run.mjs app:stop (nothing running; fallback 0 so no Ollama release): exit ${r.status}: ${r.stdout.trim().split('\n').slice(-1)[0] ?? ''}`);
const envFile = WT + '/.env'; const madeEnv = !fs.existsSync(envFile);
if (madeEnv) fs.writeFileSync(envFile, '# placeholder made by arm.cjs, no key\n');
const fl = wrap([`${G}/interview60.flight.mjs`, 'q4-arm', '--dry-run'], { ...wenv, NATIVELY_FLIGHT_ARMS: 'high,low,captured-high', NATIVELY_FLIGHT_FOCUSED: 'off', NATIVELY_LOCAL_LLAMA: '1', NATIVELY_QWEN_FALLBACK: undefined });
if (madeEnv) fs.unlinkSync(envFile);
out(fl.status === 0 && /run\.mjs/.test(fl.stdout) && !/ABORT/.test(fl.stdout), `wrapper + flight.mjs --dry-run: exit ${fl.status}; ${(fl.stdout.match(/ABORT[^\n]*/) || [''])[0]} (${fl.stdout.split('\n').length} lines)`);
if (fl.status !== 0) console.log('   ' + (fl.stdout + fl.stderr).slice(-500).replace(/\n/g, '\n   '));
console.log(bad ? `ARMING: ${bad} BAD` : 'ARMING: all OK');
process.exit(bad ? 1 : 0);
