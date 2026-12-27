// Fix round 1, group B: B4 (memory stop stops the server), B5 (stale kill, owner check, watchdog), B7 (the n4 gate tools are CALLED), S1 (R), S2 (GPU sampler). Fake machine; the n4 scripts run on their own --fixture mode (read nothing).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { ensureBroadcast, ensureCleanStart, loadServerChecked, watchdogPs, parseListeners, makeMemWatch, parseGateOutput, gateArgs, gateWithUnload, idleVerdict, commitGate, makeGpuLog, parseSmiMem } from '../lib/serverctl.mjs';
import { makeMemStop } from '../lib/memstop.mjs';
import { SP } from '../config.mjs';

const LAUNCH = `${SP}/n4-1215/launch`, KEEP = `${SP}/q4-1210/night/keepawake.mjs`;
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'qtb-'));
const sh = (args) => new Promise((res) => execFile(process.execPath, args, { encoding: 'utf8', timeout: 60000 }, (e, stdout) => res([stdout, e?.code ?? 0])));
const fx = (o) => { const f = path.join(tmp(), 'fx.json'); fs.writeFileSync(f, JSON.stringify({ procs: ['NVIDIA Broadcast.exe', 'node.exe'], vramMiB: 800, listeners: [], ollama: [], peak: 0.001, llamaPidFile: false, ...o })); return f; };
const gate = (o, extra = []) => sh([`${LAUNCH}/machine-gate.mjs`, '--fixture', fx(o), ...extra]);

test('B4: two breached samples stop the server once and void the block; a dead sampler (3 unreadable counters) voids; one gap does not', async () => {
  let stops = 0; const hot = { commitPct: 96, availMB: 5000 }, calm = { commitPct: 50, availMB: 20000 }; let seq = [calm, hot, hot, hot];
  const w = makeMemWatch({ counters: async () => seq.shift() ?? hot, mem: makeMemStop(), stopServer: async () => { stops++; } });
  await w.tick(); assert.equal(w.voidReason(), null); await w.tick(); assert.equal(stops, 0, 'one breached sample is not enough'); await w.tick(); assert.equal(stops, 1); await w.tick(); assert.equal(stops, 1, 'stopped once'); assert.match(w.voidReason(), /memory stop/);
  const n = [{ commitPct: NaN, availMB: NaN }, null, { commitPct: NaN }]; const d = makeMemWatch({ counters: async () => n.shift(), mem: makeMemStop(), stopServer: async () => {} });
  await d.tick(); await d.tick(); assert.equal(d.voidReason(), null, 'two gaps'); await d.tick(); assert.equal(d.voidReason(), 'RAM sampler dead');
  const g = [calm, null, calm, null, calm]; const e = makeMemWatch({ counters: async () => g.shift(), mem: makeMemStop(), stopServer: async () => {} }); for (let i = 0; i < 5; i++) await e.tick(); assert.equal(e.voidReason(), null, 'gaps that do not run together');
});
test('B4: an Ollama model that reappears during a block voids it', async () => {
  const w = makeMemWatch({ counters: async () => ({ commitPct: 40, availMB: 20000 }), mem: makeMemStop(), stopServer: async () => {}, ollamaLoaded: async () => ['m1'], ollamaEvery: 2 });
  await w.tick(); assert.equal(w.voidReason(), null); await w.tick(); assert.match(w.voidReason(), /ollama reappeared/);
});
test('B5: a stale server of ours is killed and awaited; a foreign one is never killed; an unkillable one refuses', async () => {
  const killed = []; let alive = new Set([111]); const sleep = async () => {}, kill = async (p) => { killed.push(p); alive.delete(p); }, isAlive = (p) => alive.has(p);
  const pidFile = { pid: 111, path: 'C:\\x\\llama-server.exe' };
  const r = await ensureCleanStart({ procs: [{ pid: 111, name: 'llama-server.exe', path: pidFile.path }], listeners: [{ port: 8091, pid: 111 }], pidFile, kill, sleep, isAlive }); assert.deepEqual([r.ok, killed], [true, [111]]);
  killed.length = 0; const f = await ensureCleanStart({ procs: [{ pid: 222, name: 'llama-server.exe', path: 'C:\\app\\llama-server.exe' }], listeners: [{ port: 8092, pid: 222 }], pidFile, kill, sleep, isAlive }); assert.equal(f.ok, false); assert.deepEqual(killed, []);
  const stuck = await ensureCleanStart({ procs: [{ pid: 111, name: 'llama-server.exe', path: pidFile.path }], listeners: [], pidFile, kill: async () => {}, sleep, isAlive: () => true }); assert.equal(stuck.ok, false); assert.match(stuck.why, /did not exit/);
  assert.equal((await ensureCleanStart({ procs: [], listeners: [], pidFile: null, kill, sleep, isAlive })).ok, true);
});
test('B5: /health from an ORPHAN is not accepted (listener owner must be our pid); a server that exits while loading throws; a healthy own server returns loadMs', async () => {
  const sleep = async () => {}; let t = 0; const base = { spawnServer: async () => ({ pid: 500 }), health: async () => true, sleep, now: () => (t += 1000), healthMaxS: 5 };
  await assert.rejects(loadServerChecked({ ...base, listenerPid: async () => 999, exited: () => false }), /held by pid 999/);
  await assert.rejects(loadServerChecked({ ...base, listenerPid: async () => 500, exited: () => true }), /exited while loading/);
  const ok = await loadServerChecked({ ...base, listenerPid: async () => 500, exited: () => false }); assert.ok(ok.loadMs > 0);
  await assert.rejects(loadServerChecked({ ...base, health: async () => false, listenerPid: async () => 500, exited: () => false }), /never became healthy/);
});
test('B5: watchdog script names both pids; listeners parse from Get-NetTCPConnection JSON, garbage is null', () => {
  const s = watchdogPs(10, 20); assert.match(s, /Get-Process -Id 10/); assert.match(s, /Stop-Process -Id 20/);
  assert.deepEqual(parseListeners('[{"LocalPort":8091,"OwningProcess":5},{"LocalPort":80,"OwningProcess":4}]'), [{ port: 8091, pid: 5 }, { port: 80, pid: 4 }]); assert.deepEqual(parseListeners('{"LocalPort":1,"OwningProcess":2}'), [{ port: 1, pid: 2 }]); assert.equal(parseListeners('not json'), null);
});

test('B7: machine-gate (the real n4 script, fixture mode) passes a quiet machine and names each failing code', async () => {
  const [ok, st] = await gate({}); assert.equal(st, 0); assert.equal(parseGateOutput(ok, st).ok, true);
  for (const [o, code] of [[{ procs: ['NVIDIA Broadcast.exe', 'Wow.exe'] }, 20], [{ procs: ['node.exe'] }, 22], [{ peak: 0.5 }, 25], [{ ollama: ['m'] }, 26], [{ listeners: [8091] }, 24]]) {
    const [out, s] = await gate(o); const r = parseGateOutput(out, s); assert.equal(r.ok, false, `code ${code}`); assert.ok(r.failing.includes(code), `${code} in ${r.failing}`);
  }
  const [out2, s2] = await gate({ listeners: [8091], vramMiB: 15000 }, gateArgs({ serverUp: true })); assert.equal(parseGateOutput(out2, s2).ok, true, 'our own server up: codes 23 and 24 are skipped');
  assert.deepEqual(gateArgs({ serverUp: false, vramMaxMiB: 2000 }), ['--peak', '0.01', '--vram', '2000']);
});
test('B7: code 26 alone is unloaded once and re-read (G5); 26 with another failure is not unloaded; still 26 after the unload fails', async () => {
  const calls = []; const mk = (seq) => async () => seq.shift();
  const f26 = ['GATE FAIL 26 Ollama - loaded=m\nGATE_FAILED codes=26', 26], pass = ['GATE_ALL_PASSED', 0];
  const a = await gateWithUnload({ run: mk([f26, pass]), unload: async () => { calls.push('u'); return ['m']; } }); assert.deepEqual([a.ok, a.unloaded, calls], [true, ['m'], ['u']]);
  calls.length = 0; const b = await gateWithUnload({ run: mk([['GATE FAIL 20 w\nGATE FAIL 26 o\nGATE_FAILED codes=20,26', 20]]), unload: async () => { calls.push('u'); } }); assert.deepEqual([b.ok, calls], [false, []]);
  const c = await gateWithUnload({ run: mk([f26, f26]), unload: async () => ['m'] }); assert.equal(c.ok, false); assert.match(c.why, /26/);
});
test('B7: wait-idle (the real n4 script, fixture mode) is ready on an idle quiet machine; the exit codes map to reasons', async () => {
  const f = path.join(tmp(), 'w.json'); fs.writeFileSync(f, JSON.stringify({ now: '2026-12-15 03:00:00', idleMs: 20 * 60000, procs: ['NVIDIA Broadcast.exe'], peak: 0.001, battery: [2] }));
  const [, st] = await sh([`${LAUNCH}/wait-idle.mjs`, '--fixture', f, '--idle-min', '10', '--interval-s', '0', '--deadline', '2026-12-15 03:05']); assert.equal(st, 0); assert.equal(idleVerdict(0).ok, true);
  assert.match(idleVerdict(28).why, /deadline/); assert.match(idleVerdict(29).why, /Broadcast/); assert.equal(idleVerdict(2).ok, false);
  const busy = path.join(tmp(), 'b.json'); fs.writeFileSync(busy, JSON.stringify({ now: '2026-12-15 03:00:00', idleMs: 1000, procs: [], peak: 0.001, battery: [2] }));
  const [, s2] = await sh([`${LAUNCH}/wait-idle.mjs`, '--fixture', busy, '--idle-min', '10', '--interval-s', '0', '--deadline', '2026-12-15 03:02']); assert.equal(s2, 28, 'not idle: the deadline fires');
});
test('B7: keep-awake is the q4-1210 module (imported, not copied)', async () => {
  const m = await import(`file:///${KEEP}`); assert.equal(typeof m.startKeepAwake, 'function'); assert.match(m.KEEPAWAKE_PS(7), /SetThreadExecutionState/);
});
test('S1: the probe\'s replacement reserve R changes the per-block commit decision', () => {
  const counters = { committedMB: 52000, limitMB: 100000 };   // 52,000 - 20,000 + max(21,024, R)
  assert.equal(commitGate({ counters, serverUp: true, privateOursMB: 20000, R: 18400 }).ok, true); assert.equal(commitGate({ counters, serverUp: true, privateOursMB: 20000, R: 60000 }).ok, false);
  assert.match(commitGate({ counters: { committedMB: NaN, limitMB: 1 }, serverUp: true }).why, /unreadable/);
});
test('S2: the GPU peak is the max of the samples since t0; no sample since t0 is null (never an idle reading)', () => {
  const g = makeGpuLog(); g.feed(1, 5000); g.feed(5, 15000); g.feed(9, 12000); assert.equal(g.maxSince(4), 15000); assert.equal(g.maxSince(6), 12000); assert.equal(g.maxSince(10), null); g.feed(11, NaN); assert.equal(g.n, 3);
  assert.equal(parseSmiMem('2026/12/15 03:00:00.1, 14123'), 14123); assert.equal(parseSmiMem('garbage'), null);
});

test('B7/G4: Broadcast on = ok without restore; off then on after one restore = ok; still off = not ok after one restore only; not running counts as off', async () => {
  let restores = 0, t = 0; const sleep = async () => { t += 2000; }, now = () => t;
  assert.deepEqual(await ensureBroadcast({ alive: async () => true, effectState: async () => 'on', restore: async () => { restores++; }, sleep, now }), { ok: true, restored: false }); assert.equal(restores, 0);
  let s = 'off'; const r = await ensureBroadcast({ alive: async () => true, effectState: async () => s, restore: async () => { restores++; s = 'on'; }, sleep, now }); assert.deepEqual([r.ok, r.restored, restores], [true, true, 1]);
  restores = 0; t = 0; const bad = await ensureBroadcast({ alive: async () => false, effectState: async () => 'on', restore: async () => { restores++; }, sleep, now, waitMs: 10000 }); assert.equal(bad.ok, false); assert.equal(restores, 1); assert.match(bad.why, /not running/);
});
