// One attempt of one step-1 unit (PREREG 1.1-1.3) against a fake env on a fake clock: timeline, WoW rules, hog rules, memory stop, preconditions, facts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runUnitAttempt } from '../unit1.mjs';
import { judgeStep1 } from '../verdict1.mjs';
import { soakIds, u1pItems } from '../soak.mjs';
import { fakeClock } from './helpers.mjs';
import { makeFakeEnv } from './fake-env.mjs';
import { FLAGS, H } from '../config.mjs';
import fs from 'node:fs';

const rosters = JSON.parse(fs.readFileSync(`${H}/data/roster.json`, 'utf8'));
const ITEMS = soakIds(rosters);
const go = async (name, o = {}, items = name === 'U1-P' ? u1pItems(ITEMS) : ITEMS) => {
  const clock = fakeClock(), env = makeFakeEnv(clock, o);
  const r = await clock.run(runUnitAttempt({ env, clock, name, flags: name === 'U0' ? FLAGS.L0 : FLAGS.L1, items, attempt: 1 }));
  return { r, env, clock, f: r.facts };
};

test('U1 timeline: 120 s baseline -> spawn -> 60 requests one start every 20 s -> 60 s tail; every request ok; 0 delayed; heartbeat live; llama alive to the end', async () => {
  const { r, f, env } = await go('U1');
  assert.equal(r.status, 'DONE'); assert.equal(f.n, 60); assert.equal(f.ok, 60); assert.equal(f.delayed, 0); assert.equal(f.fw.length, 60); assert.ok(f.fw.every((x) => x > 0));
  const starts = r.records.map((x) => x.startedAt); for (let i = 1; i < 60; i++) assert.equal(starts[i] - starts[i - 1], 20000, `slot ${i}`);
  assert.equal(env.S.lastLoad.at - env.S.rows[0].t >= 120000 - 3000, true); assert.deepEqual(env.S.lastLoad.flags, FLAGS.L1);
  assert.equal(f.llamaAliveEnd, true); assert.equal(f.heartbeat.live, true); assert.equal(f.memStop, null); assert.equal(f.wow, false); assert.equal(f.eyeEnd, 'on'); assert.equal(f.foreignWork, false); assert.equal(f.ram.valid, true);
  const last = r.records.at(-1).startedAt, end = env.S.rows.at(-1).t; assert.ok(end - last >= 60000, 'a 60 s tail after the last request');
  assert.equal(judgeStep1({ u1: f, u0: null, ref: { fw: f.fw.slice(0, 20), p50: 1000, p90: 1100 } }).verdict, 'PASS');
});
test('U0 uses L0 flags; with WoW present it is SKIPPED: no load, no model, the reason names the image', async () => {
  const a = await go('U0'); assert.deepEqual(a.env.S.lastLoad.flags, FLAGS.L0); assert.equal(a.r.status, 'DONE');
  const b = await go('U0', { wow: () => ['WowClassic.exe'] }); assert.equal(b.r.status, 'SKIPPED'); assert.match(b.r.cause, /WowClassic\.exe/); assert.equal(b.env.S.loaded, 0);
});
test('U1 with WoW present RUNS and says so: wow true, the image names, a WoW record every 60 s with private bytes and per-process VRAM', async () => {
  const { f } = await go('U1', { wow: () => ['Wow.exe', 'WowVoiceProxy.exe'] });
  assert.equal(f.wow, true); assert.deepEqual(f.wowNames, ['Wow.exe', 'WowVoiceProxy.exe']); assert.ok(f.wowRecords.length >= 20); assert.equal(f.wowRecords[1].procs[0].privMB, 9000); assert.equal(f.wowRecords[1].procs[0].vramMB, 3000);
});
test('WoW appearing mid-unit counts as "WoW present" for the unit', async () => {
  const { f } = await go('U1', { wow: (t, S) => (S.lastLoad && t - S.lastLoad.at > 400000 ? ['Wow.exe'] : []) }); assert.equal(f.wow, true);
});
test('U1-P with WoW present is NOT RUN and the hog is never started (not even calibrated)', async () => {
  const { r, env } = await go('U1-P', { wow: () => ['Wow.exe'] }); assert.equal(r.status, 'NOT-RUN'); assert.equal(env.S.hogStarted, 0); assert.equal(env.S.loaded, 0);
});
test('a request still running delays the next start and is flagged (delayed counted); starts never overlap two requests', async () => {
  const { f, r } = await go('U1', { reqMs: (n) => (n === 5 ? 27000 : 1500) }); assert.equal(f.delayed >= 1, true); assert.equal(f.n, 60);
  const s = r.records.map((x) => x.startedAt); assert.ok(s[4] - s[3] === 20000 && s[5] - s[4] >= 27000);
});
test('memory stop: Available < 1,024 in 2 consecutive samples stops llama-server AT ONCE, ends the soak (no tail), and is recorded; the unit is final', async () => {
  const { f, env, r } = await go('U1', { rowAt: (t, S) => (S.lastLoad && t - S.lastLoad.at > 200000 ? { availMB: 900 } : {}) });
  assert.ok(f.memStop); assert.match(f.memStop.why, /Available/); assert.ok(env.S.stopAt - f.memStop.t < 5000, 'llama-server is stopped within one loop tick of the stop'); assert.ok(f.n < 60); assert.equal(f.llamaAliveEnd, false); assert.ok(env.S.stopped >= 1);
  assert.ok(env.S.rows.at(-1).t - f.memStop.t < 25000, "no 60 s tail after a stop");
  assert.equal(judgeStep1({ u1: f }).verdict, 'FAIL'); assert.equal(judgeStep1({ u1: { ...f, wow: true } }).verdict, 'INCONCLUSIVE');
});
test('memory stop on commit: % committed >= 95 in 2 consecutive samples stops it too; a single 95 % sample does not', async () => {
  const a = await go('U1', { rowAt: (t, S) => (S.lastLoad && t - S.lastLoad.at > 200000 ? { commitPct: 96 } : {}) }); assert.ok(a.f.memStop); assert.match(a.f.memStop.why, /commit/);
  const b = await go('U1', { rowAt: (t, S) => (S.lastLoad && Math.abs(t - S.lastLoad.at - 200000) < 1500 ? { commitPct: 97 } : {}) }); assert.equal(b.f.memStop, null);
});
test('measurement-window rule: a foreign node CPU burst inside the window voids the unit (foreignWork true -> INFRA); our own pid and the app\'s are not foreign', async () => {
  let cpu = 0; const mk = (pid, name, ppid = 1) => ({ pid, ppid, name, cpuS: cpu, cmd: '' });
  const bad = await go('U1', { procsAt: (t, S) => { cpu += 0.2; return [mk(4242, 'node.exe'), mk(7001, 'node.exe'), mk(801, 'node.exe', 800)].map((p, i) => ({ ...p, cpuS: p.pid === 4242 ? (S.lastLoad && t - S.lastLoad.at > 300000 ? cpu * 20 : 0) : cpu * 20 })); } });
  assert.equal(bad.f.foreignWork, true); assert.deepEqual([...new Set(bad.f.foreignHits.map((h) => h.name))], ['node.exe']);
  const fine = await go('U1', { procsAt: () => { cpu += 0.5; return [{ pid: 7001, ppid: 1, name: 'node.exe', cpuS: cpu * 40 }, { pid: 801, ppid: 800, name: 'node.exe', cpuS: cpu * 40 }, { pid: 3, ppid: 1, name: 'claude.exe', cpuS: 5 }]; } });
  assert.equal(fine.f.foreignWork, false);
});
test('heartbeat: a page that stops posting mid-unit (stale at a 60-s check) makes the load not live -> INFRA reasons; fps below 20 too', async () => {
  const a = await go('U1', { hbStopAt: 1_000_000_000_000 + 400000 }); assert.equal(a.f.heartbeat.live, false); assert.match(a.f.heartbeat.reasons.join(), /checks found the newest heartbeat/);
  const b = await go('U1', { fps: 12 }); assert.equal(b.f.heartbeat.live, false); assert.match(b.f.heartbeat.reasons.join(), /fps/);
  assert.equal(judgeStep1({ u1: a.f }).verdict, 'INCONCLUSIVE');
});
test('preconditions: a resident Ollama model, a foreign listener on 8091, a hot GPU, a failing eye check, no heartbeat before the load = INFRA and the model is NEVER loaded', async () => {
  for (const o of [{ ollama: ['qwen3.8'] }, { listeners: [{ pid: 4, path: 'x' }] }, { temp: () => 95 }, { effect: () => 'off' }, { broadcastAlive: () => false }, { noBeats: true }]) {
    const { r, env } = await go('U1', o); assert.equal(r.status, 'INFRA', JSON.stringify(o)); assert.equal(env.S.loaded, 0, JSON.stringify(o)); assert.ok(r.reasons.length >= 1);
  }
});
test('thermal: 80 C that cools inside 3 min waits and proceeds; 90 C voids', async () => {
  const cool = await go('U1', { temp: (t) => (t < 1_000_000_000_000 + 30000 ? 80 : 60) }); assert.equal(cool.r.status, 'DONE'); assert.equal(cool.f.thermalHot, false);
  const hot = await go('U1', { temp: () => 90 }); assert.equal(hot.r.status, 'INFRA');
});
test('watched exit: a Chrome main pid dying with a 1000 event naming it = crash evidence (FAIL); dying with no event = INFRA ("closed by user?")', async () => {
  const dead = { deadPids: { 501: 1_000_000_000_000 + 600000 } };
  const withEv = await go('U1', { ...dead, events: { e2004: 0, events: [{ id: 1000, proc: 'chrome.exe' }] } }); assert.deepEqual(withEv.f.exits, [{ name: 'chrome.exe', code: null }]); assert.equal(judgeStep1({ u1: withEv.f }).verdict, 'FAIL');
  const none = await go('U1', dead); assert.equal(judgeStep1({ u1: none.f }).verdict, 'INCONCLUSIVE');
});
test('load failure with a host allocation line = facts say so (FAIL material); without it = a load error (INFRA)', async () => {
  const a = await go('U1', { loadFail: true, llamaLog: 'ggml: failed to allocate 14000 MiB\n' }); assert.equal(a.f.hostAlloc, 1); assert.equal(a.f.n, 0); assert.equal(judgeStep1({ u1: a.f }).verdict, 'FAIL');
  const b = await go('U1', { loadFail: true }); assert.equal(b.f.hostAlloc, 0); assert.match(b.f.loadError, /exit 1/); assert.equal(judgeStep1({ u1: b.f }).verdict, 'INCONCLUSIVE');
});
test('llama-server dying on its own (no log line, not stopped by us) = INFRA reason; the page loading VRAM lines = VRAM fit failure (INFRA)', async () => {
  const a = await go('U1', { llamaDiesAt: 1_000_000_000_000 + 900000 }); assert.equal(a.f.llamaAliveEnd, false); assert.equal(judgeStep1({ u1: a.f }).verdict, 'INCONCLUSIVE');
  const b = await go('U1', { llamaLog: 'CUDA error: out of memory\n' }); assert.equal(b.f.vramLines, 1); assert.equal(judgeStep1({ u1: b.f }).verdict, 'INCONCLUSIVE');
});
test('event 2004 inside the window is counted into the facts (names only)', async () => { const { f } = await go('U1', { events: { e2004: 2, events: [] } }); assert.equal(f.e2004, 2); });

test('U1-P: the hog starts and reaches the band BEFORE the spawn; the load window is on at spawn and off 30 s after health; 24 requests in the hold; pressure created -> facts', async () => {
  const { r, f, env } = await go('U1-P', { rowAt: (t, S) => ({ headroomMB: 6000, commitPct: S.lastLoad ? 90 : 88, availMB: 7000 }) });
  assert.equal(r.status, 'DONE'); assert.equal(env.S.hogStarted, 1); assert.equal(env.S.hogCalls[0][0], 'start');
  const calls = env.S.hogCalls.map((c) => c[0]); assert.equal(calls.indexOf('start') < calls.indexOf('loadWindow'), true);
  const lw = env.S.loadWindow; assert.equal(lw[0][1], true); assert.equal(lw[1][1], false); assert.ok(lw[1][0] - lw[0][0] >= 30000 + 20000, 'off >= health + 30 s');
  assert.equal(f.n, 24); assert.equal(f.pressure.pressure.created, true); assert.equal(f.pressure.loadOk, true); assert.equal(f.pressure.ok, 24); assert.ok(f.pressure.headroomAtSpawnMB < 16384);
  assert.equal(env.S.hogCalls.at(-1)[0], 'stop', 'the hog is stopped at the end');
});
test('U1-P: pressure NOT created when the headroom at spawn is >= 16,384 MB or % committed < 85 in the hold: untested, with the cause', async () => {
  const a = await go('U1-P'); assert.equal(a.f.pressure.pressure.created, false); assert.match(a.f.pressure.pressure.why, /headroom/);
  const b = await go('U1-P', { rowAt: () => ({ headroomMB: 6000, commitPct: 60 }) }); assert.equal(b.f.pressure.pressure.created, false); assert.match(b.f.pressure.pressure.why, /% committed/);
});
test('U1-P: WoW appearing while the hog grows = abort "WoW started": the hog is stopped, the model is never loaded, untested', async () => {
  const { f, env } = await go('U1-P', { hogStatus: () => ({ hogMB: 4096, growthEnded: null, freed: null }), wow: (t, S) => (S.hogCalls.some((c) => c[0] === 'start') ? ['Wow.exe'] : []) });
  assert.equal(env.S.loaded, 0); assert.equal(env.S.hogCalls.at(-1)[0], 'stop'); assert.equal(f.pressure.pressure.created, false); assert.match(f.pressure.cause, /WoW started/); assert.equal(f.n, 0);
});
test('U1-P: a memory stop inside the hold = "safety stop": untested, llama stopped, hog stopped', async () => {
  const { f, env } = await go('U1-P', { rowAt: (t, S) => ({ headroomMB: 6000, commitPct: S.lastLoad && t - S.lastLoad.at > 100000 ? 96 : 90 }) });
  assert.ok(f.memStop); assert.equal(f.pressure.pressure.created, false); assert.match(f.pressure.cause, /safety stop/); assert.equal(env.S.hogCalls.at(-1)[0], 'stop');
});
