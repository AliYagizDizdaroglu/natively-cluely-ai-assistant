// arm.cjs: the arming ritual for the three q4-1210 launchers. Starts no app, no model, no llama-server, plays no audio, registers nothing.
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
const WT = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/whole-turn/.claude/wt-llama';
const NODE = process.execPath;
let bad = 0;
const out = (ok, what) => { if (!ok) bad++; console.log(`${ok ? 'OK ' : 'BAD'} ${what}`); };
const runCmd = (file) => spawnSync('cmd.exe', ['/d', '/c', `"${file}"`], { cwd: HERE, encoding: 'latin1', windowsVerbatimArguments: true, timeout: 120000 });
const errLog = (kind) => path.join(os.tmpdir(), `natively-q4-${kind}-launcher-error.log`);
const kinds = { step1: 'launch-step1-app.cmd', smoke: 'launch-smoke.cmd', flight: 'launch-flight.cmd' };
const MARK = 'rem RUN-SECTION-BEGINS';

// 1 + 2 + 3
for (const [kind, file] of Object.entries(kinds)) {
    const buf = fs.readFileSync(path.join(HERE, file)); const txt = buf.toString('latin1');
    out(![...buf].some((b) => b > 126 || (b < 32 && b !== 13 && b !== 10)) && (txt.match(/\n/g) || []).length === (txt.match(/\r\n/g) || []).length, `${file}: ASCII and CRLF on every line`);
    const lines = txt.split('\r\n');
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
for (const f of ['run-with-main-env.mjs', 'machine-gate.mjs', 'app-idle.mjs', 'smoke-run.mjs', 'mk-smoke-wav.mjs', 'check-smoke.mjs', 'gen-launchers.mjs', 'copy-assets.mjs']) {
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
r = wrap([`${G}/interview60.run.mjs`, 'app:stop']); out(r.status === 0 && !/Error/.test(r.stderr), `wrapper + run.mjs app:stop (nothing running; fallback 0 so no Ollama release): exit ${r.status}: ${r.stdout.trim().split('\n').slice(-1)[0] ?? ''}`);
const envFile = WT + '/.env'; const madeEnv = !fs.existsSync(envFile);
if (madeEnv) fs.writeFileSync(envFile, '# placeholder made by arm.cjs, no key\n');
const fl = wrap([`${G}/interview60.flight.mjs`, 'q4-arm', '--dry-run'], { ...wenv, NATIVELY_FLIGHT_ARMS: 'high,low,captured-high', NATIVELY_FLIGHT_FOCUSED: 'off', NATIVELY_LOCAL_LLAMA: '1', NATIVELY_QWEN_FALLBACK: undefined });
if (madeEnv) fs.unlinkSync(envFile);
out(fl.status === 0 && /run\.mjs/.test(fl.stdout) && !/ABORT/.test(fl.stdout), `wrapper + flight.mjs --dry-run: exit ${fl.status}; ${(fl.stdout.match(/ABORT[^\n]*/) || [''])[0]} (${fl.stdout.split('\n').length} lines)`);
if (fl.status !== 0) console.log('   ' + (fl.stdout + fl.stderr).slice(-500).replace(/\n/g, '\n   '));
console.log(bad ? `ARMING: ${bad} BAD` : 'ARMING: all OK');
process.exit(bad ? 1 : 0);
