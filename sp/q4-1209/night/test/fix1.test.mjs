// Fix round 1 (REVIEW-code.md): one failing test per testable finding. Numbers refer to the review's findings.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { fakeEnv } from './fake-env.mjs';

const NIGHT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const imp = (f) => import(pathToFileURL(path.join(NIGHT, f)).href);
const [SM, HG, RU, FG, S0, FL, RM, GR, GD, C] = await Promise.all(['sampler.mjs', 'hog.mjs', 'runs.mjs', 'fitgate.mjs', 's0.mjs', 'flags.mjs', 'ram.mjs', 'grade/run-graders.mjs', 'guard.mjs', 'config.mjs'].map(imp));
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'q4-1209-fix1-'));
const J = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const mkRoster = () => ({
  b1: { ids: Array.from({ length: 43 }, (_, i) => `B${String(i).padStart(2, '0')}`), meta: {} },
  h40d: { ids: Array.from({ length: 44 }, (_, i) => (i < 20 ? `H${String(i).padStart(2, '0')}F` : `H${String(i).padStart(2, '0')}`)), meta: {} },
  s50m: { ids: Array.from({ length: 39 }, (_, i) => (i < 11 ? `S${String(i).padStart(2, '0')}F` : `S${String(i).padStart(2, '0')}`)), meta: {} },
});

// ---- 1 CRITICAL: the GPU sampler survives a stop (a killed child still has exitCode null on Windows) ---------------------------------------
function fakeSmi() {
  const children = [];
  const spawn = () => { const c = new EventEmitter(); c.stdout = new EventEmitter(); c.exitCode = null; c.signalCode = null; c.kill = () => { c.signalCode = 'SIGTERM'; }; children.push(c); return c; };
  return { children, spawn };
}
test('1 sampler: start, stop (child killed: exitCode stays null, signalCode set), start again = a NEW child that produces readings', () => {
  const f = fakeSmi(); let t = 100; const s = SM.makeGpuSampler({ spawn: f.spawn, now: () => t, parseLine: (l) => ({ memMB: Number(l) }) });
  s.start(); s.start(); assert.equal(f.children.length, 1);   // idempotent while alive
  f.children[0].stdout.emit('data', '12000\n'); assert.equal(s.peak(0), 12000);
  s.stop(); assert.equal(f.children[0].exitCode, null);
  s.start(); assert.equal(f.children.length, 2);
  t = 200; f.children[1].stdout.emit('data', '14000\n'); assert.equal(s.peak(150), 14000);
});
test('1 sampler: peak is null (never 0) when nothing was sampled since', () => {
  const f = fakeSmi(); const s = SM.makeGpuSampler({ spawn: f.spawn, now: () => 5, parseLine: (l) => ({ memMB: Number(l) }) }); s.start(); assert.equal(s.peak(0), null);
});
test('1 gates and S3 runs never stop the sampler: gate g2, gate g3 and a g2 run all get a peak even when a stop would leave it dead', async () => {
  const env = fakeEnv({ zombieSampler: true }), d = tmp(), ros = mkRoster();
  const a = await FG.runGate({ env, outDir: d, arm: 'g2', rosters: ros, star: C.S1_CONFIGS.R0 }), b = await FG.runGate({ env, outDir: d, arm: 'g3', rosters: ros, star: C.S1_CONFIGS.R0 });
  assert.equal(a.verdict, 'PASS'); assert.equal(b.verdict, 'PASS');
  const r = await RU.runOne({ env, outDir: d, arm: 'g2', run: 'fu1', rosters: ros, star: C.S1_CONFIGS.R0 }); assert.equal(r.status, 'complete');
  assert.ok(!env.calls.includes('stopSampler'));
});
test('1 every G run (re)starts the sampler before its load (idempotent in the real env)', async () => {
  const env = fakeEnv({}); await RU.runOne({ env, outDir: tmp(), arm: 'g2', run: 'fu1', rosters: mkRoster(), star: C.S1_CONFIGS.R0 });
  assert.ok(env.calls.indexOf('startSampler') >= 0 && env.calls.indexOf('startSampler') < env.calls.indexOf('load:B:G2'));
});

// ---- 2 HIGH: the hog really frees --------------------------------------------------------------------------------------------------------
test('2 hog loop: gc() after free-one, after free-ALL and in the exit path; status reports the real held MB', async () => {
  let avail = 5000, gcs = 0, held = 0; const st = [];
  const deps = { cfg: { ...C.S1P, blockMB: 256 }, readAvail: () => avail, readCommitPct: () => 10, alloc: () => { held += 256; return {}; }, free: () => { held -= 256; }, gc: () => { gcs++; }, heldMB: () => held,
    now: () => 0, sleep: async () => {}, parentAlive: () => true, writeStatus: (s) => st.push(s) };
  await HG.runHog({ ...deps, maxTicks: 3 }); assert.equal(st.at(-1).heldMB, 768); const g0 = gcs;
  avail = 2000; await HG.runHog({ ...deps, maxTicks: 1 }); assert.ok(gcs > g0);   // below 2,560 with 0 blocks of this call: exit path still collects
  let g1 = gcs; held = 0; avail = 5000; const d2 = { ...deps, readAvail: () => avail }; const run = HG.runHog({ ...d2, maxTicks: 2 }); await run; assert.ok(gcs > g1);
});
test('2 hog loop: free-all below 1,024 MB calls gc once after the frees', async () => {
  let avail = 5000, gcs = 0, freed = 0, tick = 0; const order = [];
  const deps = { cfg: C.S1P, readAvail: () => (tick++ < 3 ? 5000 : 500), readCommitPct: () => 10, alloc: () => ({}), free: () => { freed++; order.push('f'); }, gc: () => { gcs++; order.push('g'); }, heldMB: () => 0, now: () => 0, sleep: async () => {}, parentAlive: () => true, writeStatus: () => {} };
  await HG.runHog({ ...deps, maxTicks: 4 }); assert.equal(freed >= 3, true); assert.ok(order.join('').includes('fffg') || order.join('').includes('ffffg') || /f+g/.test(order.join('')));
});
// gc is counted AT the action tick (onTick runs after the action), so the exit-path gc cannot hide a missing one
function gcAtAction(seq) {
  let tick = 0, gcs = 0, held = 0; const at = {};
  const deps = { cfg: C.S1P, readAvail: () => seq[Math.min(tick, seq.length - 1)], readCommitPct: () => 10, alloc: () => { held++; return {}; }, free: () => { held--; }, gc: () => { gcs++; }, heldMB: () => held,
    now: () => 0, sleep: async () => {}, parentAlive: () => true, writeStatus: () => {}, onTick: (act) => { (at[act] ??= []).push({ gcs, held }); tick++; } };
  return { run: () => HG.runHog({ ...deps, maxTicks: seq.length }), at };
}
// every tick has its start gc; a free adds ONE more in the same tick (so the tick of a free shows +2 over a tick that only holds)
test('2 free-one calls gc() in the SAME tick as the free (start gc + post-free gc)', async () => {
  const g = gcAtAction([5000, 5000, 2000]); await g.run(); assert.deepEqual(g.at['free-one'], [{ gcs: 4, held: 1 }]);   // ticks 1,2: 1 each; tick 3: 1 + 1 after the free = 4 total
});
test('2 free-ALL calls gc() in the same tick, after every block is released', async () => {
  const g = gcAtAction([5000, 5000, 500]); await g.run(); assert.deepEqual(g.at['free-all'], [{ gcs: 4, held: 0 }]);
});
test('R2-A gc() also fires at the START of every tick: the tick right after a free-all, even though it does nothing', async () => {
  const g = gcAtAction([5000, 500, 3000]); await g.run();
  assert.equal(g.at['hold'].length, 1); assert.ok(g.at['hold'][0].gcs >= g.at['free-all'][0].gcs + 1, JSON.stringify(g.at));
  const first = gcAtAction([3000]); await first.run(); assert.equal(first.at['hold'][0].gcs, 1);   // even the very first (idle) tick collects
});
test('R2-A LIVE-SAFE through runHog: 4 x 32 MB, free-all, two idle ticks -> heldMB reads 0', () => {
  const probe = path.join(NIGHT, 'test', 'hog-gc-probe.mjs');
  const r = spawnSync(process.execPath, ['--expose-gc', probe, 'runhog'], { encoding: 'utf8', timeout: 60000 }); assert.equal(r.status, 0, r.stderr);
  const held = JSON.parse(r.stdout.trim().split('\n').at(-1)).held; assert.ok(Math.max(...held) >= 96, JSON.stringify(held)); assert.equal(held.at(-1), 0, JSON.stringify(held)); assert.equal(held.at(-2), 0, JSON.stringify(held));
});
test('2 the hog child runs with --expose-gc and refuses to run without gc', () => {
  assert.ok(HG.HOG_NODE_ARGS.includes('--expose-gc')); assert.equal(HG.HOG_NODE_ARGS.at(-1), HG.HOG_SCRIPT);
  const probe = path.join(NIGHT, 'test', 'hog-gc-probe.mjs');
  const bad = spawnSync(process.execPath, [probe], { encoding: 'utf8' }); assert.notEqual(bad.status, 0); assert.match(bad.stderr, /expose-gc/);
});
test('2 LIVE-SAFE: 4 x 16 MB random blocks - arrayBuffers rises to >= 64 MB, and after free + gc drops by >= 48 MB', () => {
  const probe = path.join(NIGHT, 'test', 'hog-gc-probe.mjs');
  const r = spawnSync(process.execPath, ['--expose-gc', probe], { encoding: 'utf8', timeout: 60000 }); assert.equal(r.status, 0, r.stderr);
  const o = JSON.parse(r.stdout.trim().split('\n').at(-1)); assert.ok(o.before >= 64, `before ${o.before}`); assert.ok(o.before - o.after >= 48, `before ${o.before} after ${o.after}`);
});

// ---- 3 HIGH: nothing is left resident ------------------------------------------------------------------------------------------------------
test('3 a G run stops llama-server after it (even a complete one); a q38 run unloads Ollama after it', async () => {
  const e1 = fakeEnv({}); await RU.runOne({ env: e1, outDir: tmp(), arm: 'g2', run: 'fu1', rosters: mkRoster(), star: C.S1_CONFIGS.R0 });
  const lastRun = e1.calls.findLastIndex((c) => c.startsWith('run:B')); assert.ok(e1.calls.slice(lastRun).includes('stopBonsai'));
  const e2 = fakeEnv({}); await RU.runOne({ env: e2, outDir: tmp(), arm: 'q38', run: 'fu1', rosters: mkRoster(), star: C.S1_CONFIGS.R0 });
  const lq = e2.calls.findLastIndex((c) => c.startsWith('run:Q')); assert.ok(e2.calls.slice(lq).includes('unloadOllama'));
});
test('3 a G run that THROWS also stops llama-server', async () => {
  const env = fakeEnv({}); env.runItems = async () => { throw new Error('boom'); };
  await RU.runOne({ env, outDir: tmp(), arm: 'g2', run: 'fu1', rosters: mkRoster(), star: C.S1_CONFIGS.R0 });
  assert.ok(env.calls.lastIndexOf('stopBonsai') > env.calls.lastIndexOf('load:B:G2'));
});
test('3 exit-safety module: killTree uses taskkill /T /F by pid; cleanup is idempotent and never throws', async () => {
  const X = await imp('cleanup.mjs'); const calls = [];
  const c = X.makeCleanup({ spawnSync: (...a) => { calls.push(a); return {}; }, pids: () => [11, 22] });
  c.syncKill(); c.syncKill(); assert.deepEqual(calls.map((a) => a[1].join(' ')), ['/F /T /PID 11', '/F /T /PID 22']);
  assert.doesNotThrow(() => X.makeCleanup({ spawnSync: () => { throw new Error('x'); }, pids: () => [1] }).syncKill());
});

// ---- round 2 B / C / D ------------------------------------------------------------------------------------------------------------------------
test('R2-B the GPU sampler exposes the nvidia-smi pid while it runs (null once stopped)', () => {
  const f = fakeSmi(); const s = SM.makeGpuSampler({ spawn: () => { const c = f.spawn(); c.pid = 777; return c; }, parseLine: () => null });
  assert.equal(s.pid(), null); s.start(); assert.equal(s.pid(), 777); s.stop(); assert.equal(s.pid(), null);
});
test('R2-B the RAM sampler exposes its typeperf and PowerShell pids (live-safe: 1 s of the real sampler)', async () => {
  const s = RM.startRamSampler({}); try { await new Promise((r) => setTimeout(r, 1000)); const p = s.pids(); assert.equal(p.length, 2); assert.ok(p.every((x) => Number.isInteger(x) && x > 0), JSON.stringify(p)); } finally { s.stop(); }
});
test('R2-B ourPids: proc, camera, GPU sampler, RAM sampler pids and our llama-server pids; empty / null entries dropped', async () => {
  const X = await imp('cleanup.mjs');
  assert.deepEqual(X.ourPids({ proc: 1, cam: null, gpu: 3, ram: [4, 5], bonsai: [6, 6] }), [1, 3, 4, 5, 6]); assert.deepEqual(X.ourPids({}), []);
});
test('R2-D an in-progress q38 run: the exit handler sends Ollama keep_alive 0 for qwen3.8 synchronously (spawnSync of node + fetch); nothing when no q38 run', async () => {
  const X = await imp('cleanup.mjs'); const calls = [];
  const sp = (...a) => { calls.push(a); return {}; };
  X.makeCleanup({ spawnSync: sp, pids: () => [], qwenActive: () => true }).syncKill();
  const u = calls.find((a) => a[0] === process.execPath); assert.ok(u, 'no unload call'); assert.equal(u[1][0], '-e'); assert.match(u[1][2], /\/api\/generate$/); const body = JSON.parse(u[1][3]); assert.deepEqual(body, { model: C.QWEN, keep_alive: 0 });
  const none = []; X.makeCleanup({ spawnSync: (...a) => { none.push(a); return {}; }, pids: () => [], qwenActive: () => false }).syncKill(); assert.equal(none.length, 0);
  const twice = []; const c2 = X.makeCleanup({ spawnSync: (...a) => { twice.push(a); return {}; }, pids: () => [], qwenActive: () => true }); c2.syncKill(); c2.syncKill(); assert.equal(twice.length, 1);
});
test('R2-C the s3 step note carries the refusal reason when KEY.json exists', async () => {
  const R = await imp('run-q4.mjs'); const note = R.runsNote({ arms: [], results: [], refused: 'X/KEY.json exists: no new run may start' });
  assert.match(note, /refused/); assert.match(note, /KEY\.json exists/); assert.match(R.runsNote({ arms: ['q38'], results: [{ id: 'q38-fu1', status: 'complete' }] }), /q38-fu1=complete/);
});

// ---- 4 HIGH: gate INCONCLUSIVE twice is final; S3 refuses once KEY exists ----------------------------------------------------------------------
test('4 gateFinal: PASS, FAIL and INCONCLUSIVE after 2 attempts are final; INCONCLUSIVE after 1 is not', () => {
  assert.equal(FG.gateFinal({ verdict: 'PASS' }), true); assert.equal(FG.gateFinal({ verdict: 'FAIL' }), true);
  assert.equal(FG.gateFinal({ verdict: 'INCONCLUSIVE', attempts: [{}, {}] }), true); assert.equal(FG.gateFinal({ verdict: 'INCONCLUSIVE', attempts: [{}] }), false); assert.equal(FG.gateFinal(null), false);
});
test('4 a persisted INCONCLUSIVE-twice gate is NOT re-gated on resume (no load)', async () => {
  const d = tmp(); fs.writeFileSync(FG.gateFile(d, 'g3'), JSON.stringify({ verdict: 'INCONCLUSIVE', attempts: [{ verdict: 'INCONCLUSIVE' }, { verdict: 'INCONCLUSIVE' }] }));
  const env = fakeEnv({}); const g = await FG.runGate({ env, outDir: d, arm: 'g3', rosters: mkRoster(), star: C.S1_CONFIGS.R0 }); assert.equal(g.skipped, true); assert.equal(env.loads, undefined);
});
test('4 S3 starts no run once blind/KEY.json exists', async () => {
  const d = tmp(), key = path.join(d, 'KEY.json'); fs.writeFileSync(key, '{}'); fs.writeFileSync(FG.gateFile(d, 'g2'), JSON.stringify({ verdict: 'PASS' }));
  const env = fakeEnv({}); const r = await RU.runSchedule({ env, outDir: d, rosters: mkRoster(), star: C.S1_CONFIGS.R0, keyFile: key });
  assert.equal(env.loads, undefined); assert.deepEqual(r.arms, []); assert.match(String(r.refused), /KEY/);
});
test('9 the camera reader is stopped at the very end of S3 (Broadcast itself is never stopped)', async () => {
  const d = tmp(); fs.writeFileSync(FG.gateFile(d, 'g2'), JSON.stringify({ verdict: 'PASS' }));
  const env = fakeEnv({}); await RU.runSchedule({ env, outDir: d, rosters: mkRoster(), star: C.S1_CONFIGS.R0, only: ['fu1'] });
  assert.equal(env.calls.at(-1) === 'cameraStop' || env.calls.slice(-3).includes('cameraStop'), true); assert.ok(!env.calls.includes('stopBroadcast'));
});

// ---- 6 MED: F* is decided once and reused verbatim ---------------------------------------------------------------------------------------------
test('6 persistStar writes F* once; a second call never overwrites it; loadStar returns the flags verbatim', () => {
  const d = tmp(); assert.equal(FL.loadStar(d), null);
  FL.persistStar(d, { chosen: 'R1', reason: 'S1 chose R1' }); FL.persistStar(d, { chosen: 'R0', reason: 'later' });
  const s = FL.loadStar(d); assert.equal(s.chosen, 'R1'); assert.deepEqual(s.flags, C.S1_CONFIGS.R1); assert.equal(s.reason, 'S1 chose R1');
});
test('6 starFromS1 persists the decision of an existing s1.json (a crash between S1 and its persist), reuses an existing F* untouched, and R0 + reason when S1 never produced one', () => {
  const d = tmp(); fs.writeFileSync(path.join(d, 's1.json'), JSON.stringify({ chosen: 'R2' })); assert.equal(FL.starFromS1(d, { reason: 'x' }).chosen, 'R2'); assert.equal(FL.loadStar(d).chosen, 'R2');
  const e = tmp(); const s = FL.starFromS1(e, { reason: 'S1 failed twice: boom' }); assert.equal(s.chosen, 'R0'); assert.match(FL.loadStar(e).reason, /S1 failed twice/);
  fs.writeFileSync(path.join(e, 's1.json'), JSON.stringify({ chosen: 'R1' })); assert.equal(FL.starFromS1(e, { reason: 'again' }).chosen, 'R0');   // already persisted: S1 is never re-decided
});

// ---- 8 MED: Broadcast comes up with nothing resident ---------------------------------------------------------------------------------------------
test('8 S0 unloads Ollama BEFORE the Broadcast / eye check', async () => {
  const env = fakeEnv({ broadcast: false, camera: false, effectAfterStart: 'on', effectAfterCamera: 'on' }); await S0.runS0({ env, outFile: path.join(tmp(), 's0.json') });
  const u = env.calls.indexOf('unloadOllama'), b = env.calls.indexOf('startBroadcast'); assert.ok(u >= 0 && b >= 0 && u < b, `unload ${u} broadcast ${b}`);
});

// ---- 9/10 LOW: ram sampler script, absolute caps ------------------------------------------------------------------------------------------------
test('9 the RAM sampler PowerShell loop ends when its parent is gone', () => {
  const s = RM.procPs(4242); assert.match(s, /Get-Process -Id 4242/); assert.doesNotMatch(s, /while \(\$true\)/);
});
test('10 absoluteCaps reports a max-first-word failure and a not-ok unit', () => {
  const ok = RM.absoluteCaps({ allOk: true, fw: [500, 8333] }); assert.equal(ok.pass, true);
  const bad = RM.absoluteCaps({ allOk: true, fw: [500, 8334] }); assert.equal(bad.pass, false); assert.match(bad.fails.join(), /first word/);
  assert.equal(RM.absoluteCaps({ allOk: false, fw: [1] }).pass, false);
});

// ---- 12 LOW: graders ------------------------------------------------------------------------------------------------------------------------
const IDS = ['X1', 'X2'];
function rig(behave) {
  const root = tmp(); fs.mkdirSync(path.join(root, 'grade'), { recursive: true }); fs.mkdirSync(path.join(root, 'blind'), { recursive: true });
  fs.writeFileSync(path.join(root, 'grade', 'order.json'), JSON.stringify(['aaaaaa'])); fs.writeFileSync(path.join(root, 'blind', 'KEY.json'), JSON.stringify({ aaaaaa: Object.fromEntries(IDS.map((i) => [i, {}])) }));
  const calls = [], sleeps = [];
  const spawn = async (exe, args) => {
    calls.push(1); const b = behave(calls.length); const v = path.join(root, 'grade', 'verdicts', 'aaaaaa.json'); fs.mkdirSync(path.dirname(v), { recursive: true });
    if (b.write) fs.writeFileSync(v, JSON.stringify(Object.fromEntries(b.write.map((k) => [k, { correctness: 2, on_topic: 2 }]))));
    return { status: b.usage ? 1 : 0, stdout: b.usage ? '' : JSON.stringify({ modelUsage: b.usageObj ?? { [C.S4.graderModel]: { outputTokens: 100 } } }), stderr: b.usage ? 'usage limit reached' : '' };
  };
  return { root, calls, sleeps, run: () => GR.gradeAll({ root, spawn, sleep: async (ms) => { sleeps.push(ms); }, log: () => {}, exe: 'node', wrapper: 'W', grader: 'G.md' }) };
}
test('12 a usage limit hit after a PARTIAL verdict write does not burn the one regrade', async () => {
  const r = rig((n) => (n === 1 ? { write: ['X1'], usage: true } : n === 2 ? { write: ['X1'] } : { write: IDS }));
  const out = await r.run(); assert.equal(out.status, 'DONE'); assert.equal(r.calls.length, 3); assert.equal(r.sleeps.length, 1);
});
test('12 helper models are accepted only when the pin is present AND produced the most output tokens; otherwise the file is invalid', () => {
  const P = C.S4.graderModel;
  assert.equal(GR.modelOk([P], { [P]: 100 }), true);
  assert.equal(GR.modelOk([P, 'claude-haiku-5'], { [P]: 900, 'claude-haiku-5': 12 }), true);
  assert.equal(GR.modelOk([P, 'claude-haiku-5'], { [P]: 12, 'claude-haiku-5': 900 }), false);
  assert.equal(GR.modelOk(['claude-haiku-5'], { 'claude-haiku-5': 5 }), false);
  assert.equal(GR.modelOk([P, 'other'], undefined), false); assert.equal(GR.modelOk([], {}), false);
});
test('12 spawnTree: a timeout kills the whole tree (a surviving grandchild never writes its file)', async () => {
  const d = tmp(), marker = path.join(d, 'late.txt'), gc = path.join(d, 'gc.mjs'), parent = path.join(d, 'p.mjs');
  fs.writeFileSync(gc, `import fs from 'node:fs'; setTimeout(() => fs.writeFileSync(${JSON.stringify(marker)}, 'x'), 2500);`);
  fs.writeFileSync(parent, `import { spawn } from 'node:child_process'; spawn(process.execPath, [${JSON.stringify(gc)}], { stdio: 'ignore', detached: true }); setInterval(() => {}, 1000);`);
  const r = await GR.spawnTree(process.execPath, [parent], { cwd: d, timeout: 700 });
  assert.equal(r.error?.code, 'ETIMEDOUT'); await new Promise((x) => setTimeout(x, 3500)); assert.equal(fs.existsSync(marker), false);
});

// ---- 4/6 markers (run-q4.mjs wiring) -----------------------------------------------------------------------------------------------------
test('4/6 markers: s1 is done once F* is persisted; a gate INCONCLUSIVE twice is a done marker', async () => {
  const R = await imp('run-q4.mjs'); const root = tmp(), out = path.join(root, 'out'); fs.mkdirSync(out);
  const m = R.makeMarkers({ root, outDir: out }); assert.equal(m.s1(), false); assert.equal(m['s2-g3'](), false);
  FL.persistStar(out, { chosen: 'R0', reason: 't' }); assert.equal(m.s1(), true);
  fs.writeFileSync(FG.gateFile(out, 'g3'), JSON.stringify({ verdict: 'INCONCLUSIVE', attempts: [{}, {}] })); assert.equal(m['s2-g3'](), true);
});

// ---- 13 LOW: a second model loaded during the last question is caught -------------------------------------------------------------------------
test('13 the guard is checked once more after the LAST question of a unit', async () => {
  let asked = 0; const rp = { runQuestion: async (item) => { asked++; return { id: item.id, roster: 'b1', mode: 'NAT', status: 'ok', ttft: 300, words: 40, spoken: 'x', offers: null, cues: [] }; } };
  const ctx = { guard: () => (asked >= 2 ? { kind: 'external', cause: 'second-model' } : null), timeUp: () => false, beforeQuestion: async () => ({ startTemp: 50, waitedMs: 0 }), cpu: () => 1 };
  const r = await GD.runItemsGuarded({ replayer: rp, items: [{ id: 'A' }, { id: 'B' }], ctx, clock: { now: () => 0, sleep: async () => {} } });
  assert.equal(r.records.length, 2); assert.equal(r.voided?.cause, 'second-model');
});
