// guard-b1-cal.mjs: calibrates guard-b1.mjs (rule 8: a check that decides something must answer differently when its premise is false). The BASE environment is parsed from the
// launcher's own `set NAME=VALUE` lines (an empty value UNSETS the name, as in cmd), so the launcher bytes and the guard are tested together. Each mutant changes ONE thing and must
// fail with exactly the named tag; the base must print GUARD OK. Run from MAIN (cwd) in the task context or the Claude session; the guard is --dry here (no clock, no precheck).
//   node --import <flight-eq\A8\cal-mut\nonet.mjs> guard-b1-cal.mjs [--out <file>] [--haiku-only]
// NO NETWORK (flight r6): the cal refuses to start unless the no-network preload is loaded; every guard child gets it through NODE_OPTIONS plus stub-fetch-b1-cal.mjs (HTTP 200 without leaving the machine),
// a fake .env (--env-file) and a fixture dist for hs2 (--haiku-dist-root), so hs1-hs3 pass in every ordinary case and the totals of real fetch attempts are asserted at the end.
// --haiku-only: only the Haiku rows hs1-hs3, with git REMOVED from the children's PATH (those rows come before the git rows, so they never need it).
// Real checks that CANNOT be mutated from here and are not calibrated: s1 (the session id of a non-interactive task), h1's other-tasks (needs a second Natively task Running), b1's stale-dist rule
// (would need an edit of a MAIN source file), g5 and g4-clock (the real launcher only: the precheck stamp and the clock window).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync, spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { shadowFlagProblem, shadowDistProblem, haikuKeyStatus } from './haiku-rows-b1.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const GUARD = path.join(HERE, 'guard-b1.mjs');
const NONET = path.resolve(HERE, '..', '..', 'flight-eq', 'A8', 'cal-mut', 'nonet.mjs');
const STUB = path.join(HERE, 'stub-fetch-b1-cal.mjs');
const HAIKU_ONLY = process.argv.includes('--haiku-only');
if (!globalThis[Symbol.for('a8.nonet')]) { console.error(`REFUSED: run this cal as  node --import ${pathToFileURL(NONET).href} guard-b1-cal.mjs  - the no-network preload is not loaded`); process.exit(2); }
const out = [];
const say = (s) => { out.push(s); console.log(s); };

function envFromLauncher(file) {
    const env = { ...process.env };
    const text = fs.readFileSync(file, 'latin1');
    for (const line of text.split(/\r?\n/)) {
        const m = /^set ([A-Za-z0-9_]+)=(.*)$/.exec(line);
        if (!m) continue;
        if (m[2] === '') delete env[m[1]]; else env[m[1]] = m[2];
    }
    env.NATIVELY_B1_T = '2026-10-09 01:00';   // the launcher takes it from %1
    return env;
}
const FAKE_KEY = 'sk-ant-cal-fake-0000';                                  // made up here; the stub reports whether the guard sent exactly this
let nonetLog, stubLog, goodEnv, goodDist;
const noGit = (env) => {                                                   // the Haiku rows precede every git row: a child that reaches git has gone past them, and must not run it
    const pk = Object.keys(env).find((k) => k.toLowerCase() === 'path') ?? 'PATH';
    const keep = (env[pk] ?? '').split(path.delimiter).filter((d) => d && !fs.existsSync(path.join(d, 'git.exe')) && !fs.existsSync(path.join(d, 'git.cmd')));
    return { ...env, [pk]: keep.join(path.delimiter) };
};
function runGuard(kind, env, extra = [], o = {}) {
    fs.writeFileSync(stubLog, ''); fs.writeFileSync(nonetLog, '');
    const imports = [`--import ${pathToFileURL(NONET).href}`, ...(o.noStub ? [] : [`--import ${pathToFileURL(STUB).href}`])].join(' ');
    const base = { ...(o.git === false ? noGit(env) : env) };
    for (const k of Object.keys(base)) if (k.toLowerCase() === 'claude_api_key') delete base[k];
    const childEnv = { ...base, ...(o.keyEnv ? { CLAUDE_API_KEY: 'sk-ant-cal-env-not-the-file' } : {}), NODE_OPTIONS: imports, A8_NONET_LOG: nonetLog, HAIKU_STUB_LOG: o.noStub ? '' : stubLog, HAIKU_STUB_STATUS: String(o.status ?? 200), HAIKU_STUB_EXPECT_KEY: FAKE_KEY };
    const r = spawnSync(process.execPath, [GUARD, '--kind', kind, '--dry', '--env-file', goodEnv, '--haiku-dist-root', goodDist, ...extra, ...(o.only ? ['--only-haiku-key'] : [])], { env: childEnv, cwd: process.cwd(), encoding: 'utf8', timeout: 180000 });
    const firstFail = /GUARD FAILED: \(([^)]+)\)/.exec(r.stderr ?? '');
    const stubCalls = fs.readFileSync(stubLog, 'utf8').split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l));
    const attempts = fs.readFileSync(nonetLog, 'utf8').split(/\r?\n/).filter(Boolean).map((l) => Number(/fetch-attempts (\d+)/.exec(l)?.[1] ?? NaN));
    realAttempts += attempts.reduce((a, b) => a + b, 0);
    return { status: r.status, tag: firstFail ? firstFail[1] : (/^GUARD OK/m.test(r.stdout ?? '') ? 'OK' : `none(${r.status}) ${String(r.stderr).slice(0, 120)}`), stderr: r.stderr ?? '', stdout: r.stdout ?? '', stubCalls, attempts };
}
let realAttempts = 0;                                                      // fetches that reached the no-network blocker, summed over every child; the one deliberate case expects exactly 1
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'guard-b1-cal-'));
const settingsOn = path.join(tmp, 'settings-on.json'); fs.writeFileSync(settingsOn, JSON.stringify({ knowledgeMode: true }));
const settingsOff = path.join(tmp, 'settings-off.json'); fs.writeFileSync(settingsOff, JSON.stringify({ knowledgeMode: false }));
const baseArgs = ['--settings', settingsOn];
nonetLog = path.join(tmp, 'nonet.log'); stubLog = path.join(tmp, 'stub.log');
goodEnv = path.join(tmp, 'good.env'); fs.writeFileSync(goodEnv, `FOO=1\r\nCLAUDE_API_KEY=${FAKE_KEY}\r\nBAR=2\r\n`);
const writeDist = (name, { shadow, helper }) => { const d = path.join(tmp, name); fs.mkdirSync(path.join(d, 'electron', 'llm'), { recursive: true }); if (shadow !== undefined) fs.writeFileSync(path.join(d, 'electron', 'llm', 'haikuShadow.js'), shadow); if (helper !== undefined) fs.writeFileSync(path.join(d, 'electron', 'LLMHelper.js'), helper); return d; };
goodDist = writeDist('dist-good', { shadow: 'exports.M = "claude-haiku-5-5";', helper: 'const s = require("./llm/haikuShadow");' });

let bad = 0;
const check = (name, kind, env, extra, want) => {
    const r = runGuard(kind, env, extra);
    const good = r.tag === want;
    if (!good) bad++;
    say(`${good ? 'ok  ' : 'BAD '} ${kind.padEnd(6)} ${name.padEnd(52)} got ${r.tag} (want ${want})${good ? '' : '   ' + r.stderr.split(/\r?\n/)[0].slice(0, 200)}`);
};

const smokeEnv = envFromLauncher(path.join(HERE, 'launch-b1-smoke-dry.cmd'));
const flightEnv = envFromLauncher(path.join(HERE, '..', 'flight', 'launch-b1-flight-dry.cmd'));
const mut = (env, patch) => { const e = { ...env }; for (const [k, v] of Object.entries(patch)) { if (v === undefined) delete e[k]; else e[k] = v; } return e; };

say(`guard-b1 calibration ${new Date().toISOString()}  cwd ${process.cwd()}`);
if (!HAIKU_ONLY) {
check('base (launcher env as parsed)', 'smoke', smokeEnv, baseArgs, 'OK');
check('drill spec with a space after the comma', 'smoke', mut(smokeEnv, { NATIVELY_FAULT_DRILL: 'router-drop@600, ear-mute@750' }), baseArgs, 'd1');
check('drill spec timing changed (ear-mute@1500)', 'smoke', mut(smokeEnv, { NATIVELY_FAULT_DRILL: 'router-drop@600,ear-mute@1500' }), baseArgs, 'd1');
check('drill unset', 'smoke', mut(smokeEnv, { NATIVELY_FAULT_DRILL: undefined }), baseArgs, 'd1');
check('autostart meeting unset (the parser would refuse not-harness)', 'smoke', mut(smokeEnv, { NATIVELY_AUTOSTART_MEETING: undefined }), baseArgs, 'd1');
check('router flag 0', 'smoke', mut(smokeEnv, { NATIVELY_LIVE_ROUTER: '0' }), baseArgs, 'r2');
check('hedge variable set', 'smoke', mut(smokeEnv, { NATIVELY_VERBAL_HEDGE: '1' }), baseArgs, '6');
check('thinking level override', 'smoke', mut(smokeEnv, { NATIVELY_GEMINI_THINKING_LEVEL: 'HIGH' }), baseArgs, '3');
check('earlier-question variable set', 'smoke', mut(smokeEnv, { NATIVELY_EARLIER_QUESTION: '0' }), baseArgs, 'r4');
check('roster not live40', 'smoke', mut(smokeEnv, { NATIVELY_ROSTER: 'holdout40' }), baseArgs, 'r1');
check('T malformed', 'smoke', mut(smokeEnv, { NATIVELY_B1_T: '01:00' }), baseArgs, 'g4');
check('commit is another hash', 'smoke', mut(smokeEnv, { NATIVELY_FLIGHT_COMMIT: 'dcefca0000000000000000000000000000000000' }), baseArgs, '10b');
check('commit is not 40 hex', 'smoke', mut(smokeEnv, { NATIVELY_FLIGHT_COMMIT: '527e9ee' }), baseArgs, '10b');
check('kind env disagrees with --kind', 'smoke', mut(smokeEnv, { NATIVELY_B1_KIND: 'flight' }), baseArgs, 'k0');
check('script requests so many that headroom is short', 'smoke', mut(smokeEnv, { NATIVELY_B1_EXTRA_REQUESTS: '480' }), baseArgs, 'r7');
check('script request count missing', 'smoke', mut(smokeEnv, { NATIVELY_B1_EXTRA_REQUESTS: undefined }), baseArgs, 'r7');
check('knowledge mode off', 'smoke', smokeEnv, ['--settings', settingsOff], '13');
check('night gates script absent', 'smoke', smokeEnv, [...baseArgs, '--night-gates-script', path.join(tmp, 'nope.ps1')], 'g2');

// host state: a stand-in electron.exe, and an orphaned tail.exe
const fakeEl = path.join(tmp, 'electron.exe'); fs.copyFileSync(process.execPath, fakeEl);
const elProc = spawn(fakeEl, ['-e', 'setTimeout(()=>{},60000)'], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 1500));
check('an electron.exe is running', 'smoke', smokeEnv, baseArgs, 'h1');
elProc.kill();
await new Promise((r) => setTimeout(r, 1000));
const TAIL = 'C:\\Program Files\\Git\\usr\\bin\\tail.exe';
if (fs.existsSync(TAIL)) {
    const f = path.join(tmp, 'x.log'); fs.writeFileSync(f, 'x\n');
    spawnSync('cmd.exe', ['/c', `start "" /b "${TAIL}" -f "${f}"`], { stdio: 'ignore', windowsVerbatimArguments: true });   // the cmd parent exits: the tail is an orphan
    await new Promise((r) => setTimeout(r, 1500));
    check('an orphaned tail.exe', 'smoke', smokeEnv, baseArgs, 'h1');
    spawnSync('taskkill.exe', ['/F', '/IM', 'tail.exe'], { stdio: 'ignore' });
} else say(`SKIP orphaned tail: ${TAIL} not found`);

// flight kind
check('base (launcher env as parsed)', 'flight', flightEnv, baseArgs, 'OK');
check('drill set in the flight', 'flight', mut(flightEnv, { NATIVELY_FAULT_DRILL: 'router-drop@600,ear-mute@750' }), baseArgs, 'd1');
check('arms changed', 'flight', mut(flightEnv, { NATIVELY_FLIGHT_ARMS: 'high,low' }), baseArgs, 'r5');
check('focused arms not off', 'flight', mut(flightEnv, { NATIVELY_FLIGHT_FOCUSED: undefined }), baseArgs, 'r5');
check('smoke env under the flight guard', 'flight', smokeEnv, baseArgs, 'k0');
{
    const envHs = path.join(tmp, 'haikuflag.env'); fs.writeFileSync(envHs, `FOO=1\r\nCLAUDE_API_KEY=${FAKE_KEY}\r\nNATIVELY_HAIKU_SHADOW=1\r\n`);
    for (const [kind, env] of [['smoke', smokeEnv], ['flight', flightEnv]]) {
        const r = runGuard(kind, env, [...baseArgs, '--env-file', envHs]);
        const good = r.tag === '10a' && /NATIVELY_HAIKU_SHADOW/.test(r.stderr);
        if (!good) bad++;
        say(`${good ? 'ok  ' : 'BAD '} ${kind.padEnd(6)} ${'.env declares NATIVELY_HAIKU_SHADOW (C3)'.padEnd(52)} got ${r.tag} (want 10a naming it)`);
    }
}
}

// ---- the Haiku shadow rows (flight r6): hs1 flag, hs2 dist, hs3 key. Each is broken once and must refuse with its own tag; the happy path must pass all three.
const haikuCase = (name, kind, env, extra, want, o = {}, more = () => true) => {
    const r = runGuard(kind, env, [...baseArgs, ...extra], { git: false, ...o });
    const good = r.tag === want && more(r);
    if (!good) bad++;
    say(`${good ? 'ok  ' : 'BAD '} ${kind.padEnd(6)} ${name.padEnd(52)} got ${r.tag} (want ${want}) stub-calls ${r.stubCalls.length} real-attempts ${r.attempts.join(',') || '0'}${good ? '' : '   ' + r.stderr.split(/\r?\n/)[0].slice(0, 200)}`);
};
const expect = (name, got, want) => { const good = JSON.stringify(got) === JSON.stringify(want); if (!good) bad++; say(`${good ? 'ok  ' : 'BAD '} direct  ${name.padEnd(52)} got ${JSON.stringify(got)} (want ${JSON.stringify(want)})`); };
say('--- Haiku shadow rows (no network: preload + stub, git removed from PATH)');
expect('hs1 flag unset', shadowFlagProblem({}) !== null, true);
expect('hs1 flag "true"', shadowFlagProblem({ NATIVELY_HAIKU_SHADOW: 'true' }) !== null, true);
expect('hs1 flag " 1" (the app trims, the flight does not)', shadowFlagProblem({ NATIVELY_HAIKU_SHADOW: ' 1' }) !== null, true);
expect('hs1 flag "1"', shadowFlagProblem({ NATIVELY_HAIKU_SHADOW: '1' }), null);
expect('hs2 good fixture', shadowDistProblem(goodDist), null);
expect('hs2 haikuShadow.js missing', shadowDistProblem(writeDist('dist-nofile', { helper: 'require("./llm/haikuShadow")' })) !== null, true);
expect('hs2 haikuShadow.js without the model', shadowDistProblem(writeDist('dist-nomodel', { shadow: 'exports.M = "claude-haiku-4";', helper: 'require("./llm/haikuShadow")' })) !== null, true);
expect('hs2 LLMHelper.js without the reference', shadowDistProblem(writeDist('dist-noref', { shadow: 'claude-haiku-5-5', helper: 'const x = 1;' })) !== null, true);
expect('hs2 LLMHelper.js missing', shadowDistProblem(writeDist('dist-nohelper', { shadow: 'claude-haiku-5-5' })) !== null, true);
const direct = async (envText, status = 200) => {
    const f = path.join(tmp, 'direct.env'); fs.writeFileSync(f, envText);
    const calls = []; let msg = null, got = null;
    try { got = await haikuKeyStatus(f, async (url, init) => { calls.push({ url, init }); return { status, text: async () => '' }; }); } catch (e) { msg = e.message; }
    return { calls, msg, got };
};
{
    const g = await direct(`CLAUDE_API_KEY=${FAKE_KEY}\n`);
    const c = g.calls[0];
    expect('hs3 good env: one POST, status returned', [g.calls.length, g.got, c?.init.method, c?.url], [1, 200, 'POST', 'https://api.anthropic.com/v1/messages']);
    const body = JSON.parse(c?.init.body ?? '{}');
    expect('hs3 request shape (model, max_tokens, version, key sent)', [body.model, body.max_tokens, c?.init.headers['anthropic-version'], c?.init.headers['x-api-key'] === FAKE_KEY], ['claude-haiku-5-5', 16, '2023-06-01', true]);
    expect('hs3 quoted value is unquoted', (await direct(`CLAUDE_API_KEY="${FAKE_KEY}"\n`)).calls[0]?.init.headers['x-api-key'] === FAKE_KEY, true);
    for (const [n, text] of [['key line missing', 'OTHER=1\n'], ['lookalike name (claude_api_key)', `CLAUDE_API_KEY=${FAKE_KEY}\nclaude_api_key=other\n`], ['declared twice', `CLAUDE_API_KEY=a\nCLAUDE_API_KEY=b\n`], ['empty value', 'CLAUDE_API_KEY=\n']]) {
        const r = await direct(text);
        expect(`hs3 ${n}: refused, no request, no key in the message`, [r.msg !== null, r.calls.length, (r.msg ?? '').includes(FAKE_KEY)], [true, 0, false]);
    }
    const cm = await direct(`CLAUDE_API_KEY=${FAKE_KEY} # a note\n`);
    expect('hs3 unquoted inline comment is cut like dotenv (M3)', cm.calls[0]?.init.headers['x-api-key'] === FAKE_KEY, true);
    const cq = await direct(`CLAUDE_API_KEY="${FAKE_KEY} # kept"\n`);
    expect('hs3 a quoted value keeps its # (M3)', cq.calls[0]?.init.headers['x-api-key'] === `${FAKE_KEY} # kept`, true);
    const r529 = await direct(`CLAUDE_API_KEY=${FAKE_KEY}\n`, 529);
    expect('hs3 HTTP 529 is returned as 529 (the guard refuses non-200)', r529.got, 529);
}
const flightStub = flightEnv, smokeStub = smokeEnv;
const envOf = (name, content) => { const f = path.join(tmp, name); fs.writeFileSync(f, content); return f; };
// User rule 2026-11-10 (no Haiku on the API): flag unset or empty = shadow OFF, hs1-hs3 skipped, NO request (hs3 is a live Haiku call).
for (const [n, v] of [['unset', undefined], ['empty', '']]) {
    const r = runGuard('smoke', mut(smokeStub, { NATIVELY_HAIKU_SHADOW: v }), baseArgs, { git: false });
    const passed = !/^hs[123]$/.test(r.tag) && r.stubCalls.length === 0 && r.attempts.reduce((a, b) => a + b, 0) === 0;
    if (!passed) bad++;
    say(`${passed ? 'ok  ' : 'BAD '} smoke  ${`flag ${n}: hs1-hs3 skipped, no Haiku request`.padEnd(52)} got ${r.tag} stub-calls ${r.stubCalls.length}`);
}
haikuCase('hs1 flag "true"', 'flight', mut(flightStub, { NATIVELY_HAIKU_SHADOW: 'true' }), [], 'hs1');
haikuCase('hs2 haikuShadow.js missing', 'flight', flightStub, ['--haiku-dist-root', path.join(tmp, 'dist-nofile')], 'hs2');
haikuCase('hs2 LLMHelper.js without the reference', 'smoke', smokeStub, ['--haiku-dist-root', path.join(tmp, 'dist-noref')], 'hs2');
haikuCase('hs3 key line missing', 'flight', flightStub, ['--env-file', envOf('nokey.env', 'OTHER=1\r\n')], 'hs3', {}, (r) => r.stubCalls.length === 0);
haikuCase('hs3 lookalike name', 'smoke', smokeStub, ['--env-file', envOf('look.env', `CLAUDE_API_KEY=${FAKE_KEY}\r\nClaude_Api_Key=x\r\n`)], 'hs3', {}, (r) => r.stubCalls.length === 0);
haikuCase('hs3 launcher environment carries CLAUDE_API_KEY (I2)', 'flight', flightStub, [], 'hs3', { keyEnv: true }, (r) => r.stubCalls.length === 0 && /launcher environment carries CLAUDE_API_KEY/.test(r.stderr) && !r.stderr.includes('sk-ant'));
haikuCase('hs3 HTTP 529 (stubbed fetch)', 'flight', flightStub, [], 'hs3', { status: 529 }, (r) => r.stubCalls.length === 1 && /HTTP 529/.test(r.stderr) && !r.stderr.includes(FAKE_KEY));
haikuCase('hs3 HTTP 401 (stubbed fetch)', 'smoke', smokeStub, [], 'hs3', { status: 401 }, (r) => r.stubCalls.length === 1);
haikuCase('hs3 no stub: the blocked fetch fails closed', 'flight', flightStub, [], 'hs3', { noStub: true }, (r) => r.attempts.reduce((a, b) => a + b, 0) === 1 && r.stubCalls.length === 0);
{
    realAttempts -= 1;                                                     // the deliberate blocked attempt just above is expected, not a leak
    for (const [kind, env] of [['flight', flightStub], ['smoke', smokeStub]]) {
        const r = runGuard(kind, env, baseArgs, { git: false });
        const c = r.stubCalls[0];
        const passed = !/^hs[123]$/.test(r.tag) && r.stubCalls.length === 1 && c.url === 'https://api.anthropic.com/v1/messages' && c.method === 'POST' && c.model === 'claude-haiku-5-5' && c.max_tokens === 16 && c.has_key && c.key_is_expected && c.version === '2023-06-01' && c.prompt_words === 1;
        if (!passed) bad++;
        say(`${passed ? 'ok  ' : 'BAD '} ${kind.padEnd(6)} ${'happy path passes hs1-hs3 (stops later, git removed)'.padEnd(52)} got ${r.tag} stub-calls ${r.stubCalls.length} request-shape ${c ? JSON.stringify({ ...c, url: undefined }) : 'none'}`);
    }
    const o = runGuard('flight', flightStub, [], { only: true, git: false });
    const good = o.status === 0 && o.stdout.trim() === 'HAIKU KEY: HTTP 200' && o.stubCalls.length === 1;
    if (!good) bad++;
    say(`${good ? 'ok  ' : 'BAD '} flight --only-haiku-key (stub 200): stdout "${o.stdout.trim()}" exit ${o.status}`);
    const o2 = runGuard('flight', flightStub, [], { only: true, git: false, status: 503 });
    const good2 = o2.status === 1 && o2.tag === 'hs3';
    if (!good2) bad++;
    say(`${good2 ? 'ok  ' : 'BAD '} flight --only-haiku-key (stub 503): refused hs3, exit ${o2.status}`);
}
if (realAttempts !== 0) { bad++; say(`BAD  real fetch attempts outside the one deliberate case: ${realAttempts}`); } else say('ok   zero real fetch attempts across every child (the only blocked attempt is the deliberate no-stub case)');
if (globalThis[Symbol.for('a8.nonet')].attempts !== 0) { bad++; say(`BAD  the cal process itself attempted ${globalThis[Symbol.for('a8.nonet')].attempts} fetches`); }

fs.rmSync(tmp, { recursive: true, force: true });
say(bad ? `CALIBRATION FAILED (${bad})` : 'CALIBRATION PASSED');
const o = process.argv.indexOf('--out');
if (o > 0) fs.writeFileSync(process.argv[o + 1], out.join('\r\n') + '\r\n');
process.exit(bad ? 1 : 0);
