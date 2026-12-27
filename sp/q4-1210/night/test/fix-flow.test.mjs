// fix round 1 (REVIEW-harness.md): the flows. B1 stop during the load, B2 watched list + app refusal, B3 results are never retried, H2 q2g stop = void + rerun,
// H4c sampler dead, M4 one typeperf reading = one sample, H5 calibration -> unit threshold, L4 latency reference, M8 Broadcast at the end, M3 parser.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runStep1, runUnit, calibrateOverlap } from '../step1.mjs';
import { runUnitAttempt } from '../unit1.mjs';
import { runOne3, attemptFiles } from '../runs3.mjs';
import { judgeStep1, disposition } from '../verdict1.mjs';
import { makeMonitor } from '../monitor.mjs';
import { parseGpuProcMem, makeRow } from '../ram.mjs';
import { soakIds } from '../soak.mjs';
import { natItems } from '../harness.mjs';
import { fakeClock } from './helpers.mjs';
import { makeFakeEnv } from './fake-env.mjs';
import { FLAGS, H, SCHEDULE } from '../config.mjs';

const rosters = JSON.parse(fs.readFileSync(`${H}/data/roster.json`, 'utf8'));
const ITEMS = soakIds(rosters), T0 = 1_000_000_000_000;
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'q4-1210-fix-'));
const REF = (() => { const d = tmp(), f = path.join(d, 'ref.json'); fs.writeFileSync(f, JSON.stringify({ fw: Array(20).fill(1000), fwP50: 1000, fwP90: 1100 })); return f; })();
const unit = async (name, o = {}, outDir = tmp()) => { const clock = fakeClock(), env = makeFakeEnv(clock, o); const r = await clock.run(runUnit({ env, clock, outDir, name, items: ITEMS, flags: name === 'U0' ? FLAGS.L0 : FLAGS.L1 })); return { r, env, outDir }; };
const slot = (id) => SCHEDULE.find((s) => s.id === id);
const q2g = async (id, o = {}, outDir = tmp()) => { const clock = fakeClock(), env = makeFakeEnv(clock, o); await clock.run(runOne3({ env, clock, outDir, slot: slot(id), rosters })); const fin = JSON.parse(fs.readFileSync(path.join(outDir, `${id}.json`), 'utf8')); return { env, outDir, h: fin.header, recs: fin.records }; };
const duringLoad = (extra = {}) => ({ loadStopAware: true, loadMs: 40000, rowAt: (t, S) => (S.loading && S.loaded === 1 && S.lastLoad && t - S.lastLoad.at > 10000 ? { commitPct: 97 } : {}), ...extra });

// ---- B1 -------------------------------------------------------------------------------------------------------------------------------------
test('B1 step 1: a memory stop DURING the load is the stop RESULT: one attempt, one load (never a second load beside WoW), WoW absent = FAIL, WoW present = INCONCLUSIVE', async () => {
  const a = await unit('U1', duringLoad());
  assert.equal(a.r.status, 'DONE'); assert.equal(a.r.attempts, 1); assert.equal(a.env.S.loaded, 1); assert.ok(a.r.facts.memStop); assert.equal(a.r.facts.n, 0);
  const v = judgeStep1({ u1: a.r.facts }); assert.equal(v.verdict, 'FAIL'); assert.match(v.reasons.join(), /memory stop/);
  const w = await unit('U1', duringLoad({ wow: () => ['Wow.exe'] })); assert.equal(w.r.attempts, 1); assert.equal(w.env.S.loaded, 1); assert.equal(judgeStep1({ u1: w.r.facts }).verdict, 'INCONCLUSIVE');
});
test('B1 step 3: a q2g memory stop during the load is a memory stop (void + rerun once), not "void-throw" and not "void-load"', async () => {
  const x = await q2g('q2g-r1', duringLoad());   // the stop is on the first load only: attempt 2 completes
  assert.equal(x.h.status, 'complete'); assert.equal(x.h.attempt, 2); assert.equal(attemptFiles(x.outDir, 'q2g-r1').length, 2);
  assert.equal(JSON.parse(fs.readFileSync(path.join(x.outDir, 'q2g-r1.a1.json'), 'utf8')).header.status, 'void-memstop');
  const y = await q2g('q2g-r1', duringLoad({ rowAt: (t, S) => (S.loading && S.lastLoad && t - S.lastLoad.at > 10000 ? { commitPct: 97 } : {}) })); assert.equal(y.h.status, 'INCONCLUSIVE'); assert.match(y.h.reason, /memory stop/);
});

// ---- B2 -------------------------------------------------------------------------------------------------------------------------------------
test('B2 step 1 refuses to start (nothing run, no model) when the dev app is not among the watched processes; with it, step1-start.json records the watched pids', async () => {
  const d = tmp(), clock = fakeClock(), env = makeFakeEnv(clock, { watched: [{ name: 'chrome.exe', pid: 501 }] });
  await assert.rejects(clock.run(runStep1({ env, clock, outDir: d, items: ITEMS, refFile: REF })), /REFUSED.*dev app/); assert.equal(env.S.loaded, 0); assert.equal(env.S.hogStarted, 0);
  const d2 = tmp(), c2 = fakeClock(), e2 = makeFakeEnv(c2, { wow: () => ['Wow.exe'] }); e2.startRecord = async () => ({ at: 'x' });
  await c2.run(runStep1({ env: e2, clock: c2, outDir: d2, items: ITEMS, refFile: REF }));
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(d2, 'step1-start.json'), 'utf8')).watched.map((w) => w.name), ['electron.exe', 'chrome.exe', 'claude.exe', 'NVIDIA Broadcast.exe']);
  const cal = JSON.parse(fs.readFileSync(path.join(d2, 'step1-overlapcal.json'), 'utf8')); assert.equal(JSON.parse(fs.readFileSync(path.join(d2, 'step1-U1.json'), 'utf8')).overlapThresholdS, cal.thresholdS);   // recorded in the unit file
});
test('B2 unit: the unit awaits watched() (async) and every watched pid is checked: the app dying with a 1000 event naming electron.exe = FAIL', async () => {
  const clock = fakeClock(), env = makeFakeEnv(clock, { deadPids: { 503: T0 + 600000 }, events: { e2004: 0, events: [{ id: 1000, proc: 'electron.exe' }] } });
  const r = await clock.run(runUnitAttempt({ env, clock, name: 'U1', flags: FLAGS.L1, items: ITEMS, attempt: 1 })); assert.deepEqual(r.facts.exits, [{ name: 'electron.exe', code: null }]); assert.equal(judgeStep1({ u1: r.facts }).verdict, 'FAIL');
});

// ---- B3 -------------------------------------------------------------------------------------------------------------------------------------
test('B3 disposition: a memory stop, a host allocation line or a watched exit WITH crash evidence is final even when an INFRA reason is also present', () => {
  const infra = { ram: { valid: false } };
  assert.equal(disposition({ ...infra, hostAlloc: 1 }, { u1: true }), 'final'); assert.equal(disposition({ ...infra, memStop: { why: 'x' } }, { u1: true }), 'final');
  assert.equal(disposition({ ...infra, hostAlloc: 0, exits: [{ name: 'chrome.exe', code: 1 }] }, { u1: true }), 'final'); assert.equal(disposition({ ...infra, hostAlloc: 0, exits: [{ name: 'chrome.exe', code: 0 }], events: [] }, { u1: false }), 'infra');
  assert.equal(disposition({ ...infra, hostAlloc: 0 }, { u1: true }), 'infra');
});
test('B3 step 1: attempt 1 has a host allocation line AND eye contact off at the end (infra): it is NOT rerun and the verdict is FAIL (a clean attempt 2 must not erase it)', async () => {
  const a = await unit('U1', { llamaLog: 'ggml: failed to allocate 14000 MiB\n', effect: (t) => (t > T0 + 600000 ? 'off' : 'on') });
  assert.equal(a.r.status, 'DONE'); assert.equal(a.r.attempts, 1); assert.equal(a.env.S.loaded, 1); assert.equal(judgeStep1({ u1: a.r.facts }).verdict, 'FAIL');
  const b = await unit('U1', { deadPids: { 501: T0 + 600000 }, events: { e2004: 0, events: [{ id: 1000, proc: 'chrome.exe' }] }, effect: (t) => (t > T0 + 600000 ? 'off' : 'on') }); assert.equal(b.r.attempts, 1);
  const c = await unit('U1', { effect: (t) => (t > T0 + 600000 ? 'off' : 'on') }); assert.equal(c.r.attempts, 2); assert.equal(c.r.status, 'INCONCLUSIVE');   // infra alone is still rerun once
});

// ---- H2 / M8 --------------------------------------------------------------------------------------------------------------------------------
const stopAfter = (n) => ({ rowAt: (t, S) => (S.lastLoad && S.loaded <= n && t - S.lastLoad.at > 100000 ? { availMB: 900 } : {}) });
test('H2 q2g: a memory stop with WoW ABSENT voids the run and reruns it once (PREREG 0); one stop then calm = complete on attempt 2; two stops = INCONCLUSIVE', async () => {
  const a = await q2g('q2g-r1', stopAfter(1)); assert.equal(a.h.status, 'complete'); assert.equal(a.h.attempt, 2); assert.equal(a.recs.length, 126); assert.equal(a.env.S.loaded, 2);
  const b = await q2g('q2g-r1', stopAfter(9)); assert.equal(b.h.status, 'INCONCLUSIVE'); assert.match(b.h.reason, /memory stop/); assert.equal(attemptFiles(b.outDir, 'q2g-r1').length, 2);
});
test('M8 q2g: Broadcast not running at the end voids the run (rerun once), not only an "off" effect log', async () => {
  const y = await q2g('q2g-r1', { broadcastAlive: (t) => t < T0 + 200000 }); assert.equal(y.h.status, 'INCONCLUSIVE'); assert.match(y.h.reason, /Broadcast/);
  assert.match(JSON.parse(fs.readFileSync(path.join(y.outDir, 'q2g-r1.a1.json'), 'utf8')).header.status, /^void-.*Broadcast/);
});

// ---- H4c / M4 -------------------------------------------------------------------------------------------------------------------------------
const mon = (env, clock, extra = {}) => { const fired = { stop: 0, dead: 0 }; const m = makeMonitor({ env, clock, ours: () => [], app: () => [], watched: [], onMemStop: async () => { fired.stop++; }, onSamplerDead: async () => { fired.dead++; }, ...extra }); return { m, fired }; };
test('H4c monitor: no new sampler reading for 10 s = the sampler is dead: llama-server is stopped (onSamplerDead) once and the summary says so; a live sampler never trips it', async () => {
  const clock = fakeClock(), env = makeFakeEnv(clock, {}); let dead = false; env.latestRow = () => (dead ? { t: clock.now() - 1, availT: T0 + 20000, availMB: 9000, commitPct: 60 } : { t: clock.now(), availT: clock.now(), availMB: 9000, commitPct: 60 });
  const { m, fired } = mon(env, clock); m.start(); await clock.run(clock.sleep(30000)); assert.equal(fired.dead, 0); dead = true; await clock.run(clock.sleep(30000)); await clock.run(m.stop());
  assert.equal(fired.dead, 1); assert.equal(m.summary().samplerDead, true);
});
test('M4 monitor: the SAME typeperf reading seen on two monitor ticks is one sample (one breach does not fire); two distinct breaching readings fire', async () => {
  const clock = fakeClock(), env = makeFakeEnv(clock, {}); let at = clock.now(); env.latestRow = () => ({ t: clock.now(), availT: at, availMB: 9000, commitPct: 96 });
  const { m, fired } = mon(env, clock); m.start(); await clock.run(clock.sleep(7000)); assert.equal(fired.stop, 0, 'one reading seen on several ticks'); at = clock.now(); await clock.run(clock.sleep(3000)); at = clock.now(); await clock.run(clock.sleep(5000)); await clock.run(m.stop());
  assert.equal(fired.stop, 1);
});
test('R1 the monitor fed by the REAL makeRow: a dead typeperf (stale reading) fires samplerDead; one reading seen on several ticks counts once', async () => {
  const V = { availMB: 9000, commitPct: 96, committedMB: 1, commitLimitMB: 2, pagingPct: 0, pageReads: 0, pagesIn: 0 };
  const clock = fakeClock(), env = makeFakeEnv(clock, {}); let avail = { v: V, t: clock.now() };
  env.latestRow = () => makeRow({ now: clock.now(), avail, proc: null, gpu: null });
  const { m, fired } = mon(env, clock); m.start(); await clock.run(clock.sleep(5000)); assert.equal(fired.stop, 0, 'one reading, reused by several rows, is one sample');
  await clock.run(clock.sleep(30000)); await clock.run(m.stop()); assert.equal(fired.dead, 1); assert.equal(m.summary().samplerDead, true);
  const c2 = fakeClock(), e2 = makeFakeEnv(c2, {}); let a2 = { v: V, t: c2.now() }; e2.latestRow = () => makeRow({ now: c2.now(), avail: a2, proc: null, gpu: null });
  const w = mon(e2, c2); w.m.start(); await c2.run(c2.sleep(3000)); a2 = { v: V, t: c2.now() }; await c2.run(c2.sleep(3000)); await c2.run(w.m.stop()); assert.equal(w.fired.stop, 1, 'two distinct breaching readings fire');
});
test('M3 parseGpuProcMem: bytes summed per pid across its instances, MB; junk and a short output give []', () => {
  const txt = '"(PDH-CSV 4.0)","\\\\H\\GPU Process Memory(pid_1448_luid_0x0_0x1_phys_0)\\Dedicated Usage","\\\\H\\GPU Process Memory(pid_1448_luid_0x0_0x1_phys_1)\\Dedicated Usage","\\\\H\\GPU Process Memory(pid_77_luid_0x0_0x1_phys_0)\\Dedicated Usage"\n"12/10/2026 10:00:00.000","862158848","1048576","2097152"\n';
  assert.deepEqual(parseGpuProcMem(txt), [{ pid: 1448, mb: 823 }, { pid: 77, mb: 2 }]); assert.deepEqual(parseGpuProcMem(''), []); assert.deepEqual(parseGpuProcMem('"x"'), []);
});

// ---- H5 -------------------------------------------------------------------------------------------------------------------------------------
const claudeBurst = (perWindow) => { let c = 100; return (t) => { c += perWindow; return [{ pid: 900, ppid: 1, name: 'claude.exe', cpuS: c, cmd: '' }]; }; };
test('H5 step 1: the 60-s calibration (camera page open, no model, no hog) sets the threshold and records it in step1-overlapcal.json; a p95 over 5 s REFUSES before any model loads', async () => {
  const d = tmp(), clock = fakeClock(), env = makeFakeEnv(clock, { procsAt: claudeBurst(0.9) });
  const cal = await clock.run(calibrateOverlap({ env, clock, outDir: d })); assert.ok(cal.thresholdS > 2.4 && cal.thresholdS < 3.0); assert.equal(env.S.loaded, 0); assert.equal(env.S.hogStarted, 0);
  assert.equal(JSON.parse(fs.readFileSync(path.join(d, 'step1-overlapcal.json'), 'utf8')).thresholdS, cal.thresholdS);
  const d2 = tmp(), c2 = fakeClock(), e2 = makeFakeEnv(c2, { procsAt: claudeBurst(6) });
  await assert.rejects(c2.run(runStep1({ env: e2, clock: c2, outDir: d2, items: ITEMS, refFile: REF })), /REFUSED.*p95/); assert.equal(e2.S.loaded, 0);
  const d3 = tmp(), c3 = fakeClock(), e3 = makeFakeEnv(c3, { noBeats: true });
  await assert.rejects(c3.run(calibrateOverlap({ env: e3, clock: c3, outDir: d3 })), /REFUSED.*page/);
});
test('H5 unit: the unit uses the calibrated threshold: a 2.0 s burst is foreign at the default 1.5 s and not at 2.4 s', async () => {
  let cpu = 0; const o = { procsAt: (t, S) => { cpu += 0.2; return [{ pid: 4242, ppid: 1, name: 'claude.exe', cpuS: S.lastLoad && t - S.lastLoad.at > 60000 ? cpu * 10 : 0 }]; } };
  const run = async (overlapThresholdS) => { const clock = fakeClock(), env = makeFakeEnv(clock, o); cpu = 0; return (await clock.run(runUnitAttempt({ env, clock, name: 'U1', flags: FLAGS.L1, items: ITEMS, attempt: 1, overlapThresholdS }))).facts; };
  assert.equal((await run(undefined)).foreignWork, true); assert.equal((await run(1000)).foreignWork, false);
});

test('H4c unit: a dead sampler (no row ever) halts the unit BEFORE the model is loaded: INFRA twice = INCONCLUSIVE with the reason, nothing loaded', async () => {
  const a = await unit('U1', { noRow: true }); assert.equal(a.r.status, 'INCONCLUSIVE'); assert.equal(a.r.attempts, 2); assert.equal(a.env.S.loaded, 0); assert.match((a.r.reasons ?? []).join(), /sampler dead/);
});
test('H4c q2g: a sampler that dies mid-run stops llama-server and voids the run (rerun once)', async () => {
  const x = await q2g('q2g-r1', { rowAt: () => ({}), noRow: true }); assert.equal(x.h.status, 'INCONCLUSIVE'); assert.match(x.h.reason, /sampler dead/);
});

// ---- L4 -------------------------------------------------------------------------------------------------------------------------------------
test('L4 step 1: U0 ran but was invalid (eye contact off at its end, twice) -> U1 is judged with NO latency reference (INCONCLUSIVE), not with R1', async () => {
  const d = tmp(), clock = fakeClock(), env = makeFakeEnv(clock, { rowAt: (t, S) => (S.hogCalls.some((c) => c[0] === 'start') && !S.hogCalls.some((c) => c[0] === 'stop') ? { committedMB: 38100 } : {}), effect: (t, S) => (S.lastLoad?.name === 'U0' && t - S.lastLoad.at >= 1200000 && t - S.lastLoad.at <= 1290000 ? 'off' : 'on') });
  const r = await clock.run(runStep1({ env, clock, outDir: d, items: ITEMS, refFile: REF })); assert.equal(r.units.U0.status, 'INCONCLUSIVE'); assert.equal(r.units.U1.status, 'DONE');
  assert.match(r.reasons.join(), /no latency reference usable/); assert.equal(r.verdict, 'INCONCLUSIVE');
});
test('L4 latency reference: R1 only when U0 was SKIPPED (WoW); a U0 that ran but was invalid leaves no reference (INCONCLUSIVE), not R1', async () => {
  const a = await unit('U1'); const ref = { fw: a.r.facts.fw.slice(0, 20), p50: 1000, p90: 1100 };
  assert.equal(judgeStep1({ u1: a.r.facts, u0: null, ref, u0Ran: false }).verdict, 'PASS');
  const v = judgeStep1({ u1: a.r.facts, u0: null, ref, u0Ran: true }); assert.equal(v.verdict, 'INCONCLUSIVE'); assert.match(v.reasons.join(), /no latency reference/);
});
