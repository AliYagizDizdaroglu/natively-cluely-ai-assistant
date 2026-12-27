// fix round 1 (REVIEW-harness.md): the pure pieces. B1 load wait, B2 watched picker, H3 stale llama + watchdog, H4 fail-closed reads, H5 overlap calibration.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { waitHealthy } from '../load.mjs';
import { pickWatched, appPidsOf } from '../watch.mjs';
import { parseTasklist } from '../wow.mjs';
import { hogTick } from '../hog.mjs';
import { makeMemStop } from '../memstop.mjs';
import { staleLlamaPids, runWatchdog } from '../stale.mjs';
import { overlapCalibration, makeOverlap } from '../overlap.mjs';
import { cameraHealthy } from '../env.mjs';
import { HOG, GGUF, LLAMA_EXE, OVERLAP } from '../config.mjs';

// ---- B1 -------------------------------------------------------------------------------------------------------------------------------------
test('B1 waitHealthy: our own stop (the proc is no longer current) returns {ok:false, stopped:true}; it never throws and never asks the dead proc', async () => {
  const proc = { exitCode: null, pid: 1 }; let cur = proc, t = 0;
  const r = await waitHealthy({ proc, isCurrent: () => cur === proc, health: async () => 503, sleep: async (ms) => { t += ms; if (t >= 3000) cur = null; }, now: () => t, maxMs: 300000 });
  assert.equal(r.ok, false); assert.equal(r.stopped, true); assert.match(r.error, /stopped/);
});
test('B1 waitHealthy: 200 = ok; an exited proc = an error naming the code; a never-healthy server ends at maxMs even when each probe takes 2 s (L3: not ~900 s)', async () => {
  let t = 0; const proc = { exitCode: null };
  assert.equal((await waitHealthy({ proc, isCurrent: () => true, health: async () => 200, sleep: async (ms) => { t += ms; }, now: () => t, maxMs: 300000 })).ok, true);
  const dead = { exitCode: 3 }; const d = await waitHealthy({ proc: dead, isCurrent: () => true, health: async () => 200, sleep: async () => {}, now: () => 0, maxMs: 1000 }); assert.equal(d.ok, false); assert.match(d.error, /exited with code 3/);
  t = 0; const slow = await waitHealthy({ proc, isCurrent: () => true, health: async () => { t += 2000; return 503; }, sleep: async (ms) => { t += ms; }, now: () => t, maxMs: 300000 });
  assert.equal(slow.ok, false); assert.match(slow.error, /health timeout/); assert.ok(t <= 300000 + 3000, `waited ${t} ms`);
});

// ---- B2 -------------------------------------------------------------------------------------------------------------------------------------
const P = (pid, ppid, name, cmd = '') => ({ pid, ppid, name, cmd });
const APP = String.raw`C:\Users\sotka\OneDrive\Masa??st??\natively-cluely-ai-assistant\.claude\worktrees\whole-turn\.claude\wt-llama\node_modules\electron\dist\electron.exe .`;   // the non-ASCII part arrives mangled
// decoys come FIRST (a child before its root, another electron, a CLI claude), so a picker that just takes the first match is wrong
const procs = [
  P(200, 5, 'electron.exe', String.raw`C:\Other\node_modules\electron\dist\electron.exe .`), P(101, 100, 'electron.exe', APP + ' --type=renderer'), P(100, 5, 'electron.exe', APP),
  P(301, 300, 'NVIDIA Broadcast.exe'), P(300, 4192, 'NVIDIA Broadcast.exe'),
  P(401, 400, 'chrome.exe', '--type=gpu-process'), P(400, 5, 'chrome.exe'),
  P(600, 5, 'claude.exe', String.raw`C:\Users\sotka\.local\bin\claude.exe`), P(500, 5, 'claude.exe', String.raw`C:\Program Files\WindowsApps\Claude_1.2.3_x64__abc\app\claude.exe`),
];
test('B2 pickWatched: the dev app (electron.exe whose command line holds the wt-llama path), the Broadcast main, the Chrome main, the Claude desktop main; children and other electrons are not watched', () => {
  const w = pickWatched(procs);
  assert.deepEqual(w.map((x) => [x.name, x.pid]), [['electron.exe', 100], ['NVIDIA Broadcast.exe', 300], ['chrome.exe', 400], ['claude.exe', 500]]);
  assert.equal(w[0].role, 'app'); assert.deepEqual(appPidsOf(procs), [100]);
  assert.deepEqual(pickWatched([P(400, 5, 'chrome.exe')]).map((x) => x.name), ['chrome.exe']); assert.deepEqual(appPidsOf([]), []);
});
// 2026-12-11 live: the WT dev app's MAIN process runs MAIN's electron with "." (no wt-llama in its command line); only its renderers carry
// --app-path="...\wt-llama". The decoy is a different electron root whose child has another app-path.
test('B2 live shape: the app root is found through a child electron whose --app-path holds the wt-llama mark', () => {
  const E = String.raw`C:\Users\sotka\OneDrive\Masa??st??\natively-cluely-ai-assistant\node_modules\electron\dist\electron.exe`;
  const live = [
    P(700, 5, 'electron.exe', E + ' .'), P(701, 700, 'electron.exe', `"${E}" --type=renderer --app-path="C:\\Other\\app"`),
    P(33452, 33204, 'electron.exe', E + ' .'), P(36460, 33452, 'electron.exe', `"${E}" --type=gpu-process`),
    P(35368, 33452, 'electron.exe', `"${E}" --type=renderer --app-path="C:\\Users\\sotka\\OneDrive\\Masa??st??\\natively-cluely-ai-assistant\\.claude\\worktrees\\whole-turn\\.claude\\wt-llama"`),
  ];
  assert.deepEqual(appPidsOf(live), [33452]);
  assert.deepEqual(appPidsOf(live.filter((p) => p.pid !== 35368)), []);   // no child with the mark: no app (refuse, as before)
});
test('B2 source pin: env.watched reads the process list ITSELF (it was empty until procs() had run) and the app is found by the picker, not by natively.exe', () => {
  const src = fs.readFileSync(new URL('../env.mjs', import.meta.url), 'utf8');
  assert.match(src, /watched: async \(\) => pickWatched\(await procList\(\)/); assert.equal(/natively\.exe/i.test(src.split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n')), false);
});
test('env.mjs wiring pins (the real env is never run by the build): fail-closed WoW, the load wait, EPERM = alive, the signaler never lists our own pid, the camera mode, the orphan pid file', () => {
  const src = fs.readFileSync(new URL('../env.mjs', import.meta.url), 'utf8');
  assert.match(src, /wowNow: async \(\) => parseTasklist\(await runAsync\('tasklist'/);   // 12-11: async (spawnSync froze the loop); a failed run still resolves {error} = unknown = present assert.match(src, /await waitHealthy\(\{ proc, isCurrent: \(\) => S\.proc === proc/);
  assert.match(src, /return e\?\.code === 'EPERM'/); assert.match(src, /makeSignaler\(\{ ours: killable,/); assert.match(src, /const killable = \(\) => new Set\(\[S\.proc\?\.pid/); assert.equal(/const killable[^\n]*process\.pid/.test(src), false);
  assert.match(src, /cameraAlive: \(\) => cameraHealthy\(camera, \{ reader: !!S\.cam && S\.cam\.exitCode === null/); assert.match(src, /cameraStart: async \(\) => \{ if \(camera === 'page'\) return;/);
  assert.match(src, /writeFileSync\(LLAMA_PIDFILE/); assert.match(src, /spawn\(process\.execPath, \[WATCHDOG, String\(process\.pid\), String\(proc\.pid\)/); assert.match(src, /staleLlamaPids\(\{ listeners: await env\.portListeners\(LLAMA_PORT\)/);
});

// ---- H1 -------------------------------------------------------------------------------------------------------------------------------------
test('H1 cameraHealthy: "both" needs the ffmpeg reader alive AND a fresh page heartbeat; "ffmpeg" the reader; "page" the heartbeat', () => {
  assert.equal(cameraHealthy('both', { reader: true, beat: true }), true); assert.equal(cameraHealthy('both', { reader: false, beat: true }), false); assert.equal(cameraHealthy('both', { reader: true, beat: false }), false);
  assert.equal(cameraHealthy('ffmpeg', { reader: true, beat: false }), true); assert.equal(cameraHealthy('page', { reader: false, beat: true }), true); assert.equal(cameraHealthy('page', { reader: true, beat: false }), false);
});

// ---- H4 -------------------------------------------------------------------------------------------------------------------------------------
test('H4a parseTasklist: a failed or empty tasklist is WoW UNKNOWN = present (fail closed); a real list is judged by image name', () => {
  const ok = parseTasklist({ status: 0, stdout: '"System","4"\r\n"Wow.exe","77"\r\n' }); assert.equal(ok.present, true); assert.deepEqual(ok.names, ['Wow.exe']); assert.equal(ok.unknown, false);
  const none = parseTasklist({ status: 0, stdout: '"System","4"\r\n"chrome.exe","9"\r\n' }); assert.equal(none.present, false); assert.equal(none.unknown, false);
  for (const bad of [{ status: 1, stdout: '' }, { status: 0, stdout: '' }, { status: null, stdout: '"System","4"', error: new Error('ETIMEDOUT') }]) { const r = parseTasklist(bad); assert.equal(r.present, true); assert.equal(r.unknown, true); }
});
const base = { hogMB: 4096, commitPct: 60, availMB: 9000, cFreeGB: 80, wow: false, loadWindow: false };
test('H4b hogTick: a reading older than 5 s holds the hog (no growth); older than 10 s frees it; fresh or unknown age behaves as before', () => {
  assert.deepEqual(hogTick({ ...base, readAgeMs: 6000 }, HOG), { act: 'hold', why: 'stale' }); assert.deepEqual(hogTick({ ...base, readAgeMs: 11000 }, HOG), { act: 'free-all', why: 'stale' });
  assert.deepEqual(hogTick({ ...base, hogMB: 0, readAgeMs: 11000 }, HOG), { act: 'hold', why: 'stale' });
  assert.equal(hogTick({ ...base, readAgeMs: 4000 }, HOG).act, 'grow'); assert.equal(hogTick(base, HOG).act, 'grow');
  assert.deepEqual(hogTick({ ...base, loadWindow: true, readAgeMs: 11000 }, HOG), { act: 'free-all', why: 'stale' });   // inside the load window too: the numbers that protect the machine are blind
});

// ---- H3 -------------------------------------------------------------------------------------------------------------------------------------
const GG = GGUF.split('\\').at(-1);
test('H3 staleLlamaPids: llama-server.exe on the port or in the pid file whose command line holds OUR gguf name; another program, another gguf, or another image is never listed', () => {
  const procs = [P(10, 1, 'llama-server.exe', `${LLAMA_EXE} -m ${GGUF}`), P(11, 1, 'llama-server.exe', 'llama-server.exe -m D:\\other\\model.gguf'), P(12, 1, 'node.exe', `node ${GG}`), P(13, 1, 'llama-server.exe', `x ${GG}`)];
  assert.deepEqual(staleLlamaPids({ listeners: [{ pid: 10 }, { pid: 11 }, { pid: 12 }], procs, pidRec: null }), [10]);
  assert.deepEqual(staleLlamaPids({ listeners: [], procs, pidRec: { pid: 13 } }), [13]); assert.deepEqual(staleLlamaPids({ listeners: [], procs, pidRec: { pid: 12 } }), []);
  assert.deepEqual(staleLlamaPids({ listeners: [{ pid: 10 }], procs, pidRec: { pid: 10 } }), [10]); assert.deepEqual(staleLlamaPids({ listeners: [{ pid: 99 }], procs, pidRec: { pid: 98 } }), []);
});
test('H3 watchdog: when the orchestrator pid dies it kills the llama pid, but only if that pid is still a llama-server.exe; while the parent lives it kills nothing; it ends when the child is gone', async () => {
  const run = async ({ parentDies, image = 'llama-server.exe', childDies = false, cmd = `llama-server.exe -m ${GGUF}` }) => {
    const kills = []; let n = 0;
    await runWatchdog({ parent: 1, child: 2, cmdOf: async () => cmd, alive: (pid) => (pid === 1 ? !(parentDies && n >= 3) : !(childDies && n >= 2)), imageOf: async () => image, kill: (pid) => kills.push(pid), sleep: async () => { n++; if (n > 6) throw new Error('did not end'); }, pollMs: 1 });
    return kills;
  };
  assert.deepEqual(await run({ parentDies: true }), [2]); assert.deepEqual(await run({ parentDies: true, image: 'chrome.exe' }), []); assert.deepEqual(await run({ parentDies: true, cmd: 'llama-server.exe -m D:\\other\\model.gguf' }), []); assert.deepEqual(await run({ parentDies: false, childDies: true }), []);
});

// ---- H4c / M4 -------------------------------------------------------------------------------------------------------------------------------
test('M4 memstop: feeding the SAME typeperf reading twice is one sample, not two (a pure state machine keyed by the caller: see monitor test); the pure machine still needs two feeds', () => {
  const m = makeMemStop(); assert.equal(m.feed({ commitPct: 96 }), null); assert.ok(m.feed({ commitPct: 96 }));
});

// ---- H5 -------------------------------------------------------------------------------------------------------------------------------------
const snap = (t, claudeCpu) => ({ t, procs: [{ pid: 900, ppid: 1, name: 'claude.exe', cpuS: claudeCpu, cmd: '' }, { pid: 901, ppid: 1, name: 'node.exe', cpuS: 5, cmd: '' }] });
const snaps = (perWindow) => { let c = 100; return [snap(0, c), ...perWindow.map((d, i) => snap((i + 1) * 10000, (c += d)))]; };
test('H5 overlapCalibration: threshold = max(1.5, 3 x p95 of the per-window foreign CPU); the floor holds when the neighbours are quiet; p95 > 5 s refuses', () => {
  const quiet = overlapCalibration(snaps([0.2, 0.17, 0.2, 0.19, 0.2, 0.18])); assert.equal(quiet.refuse, false); assert.equal(quiet.thresholdS, OVERLAP.burstCpuSec); assert.ok(quiet.p95S <= 0.2 + 1e-9);
  const busy = overlapCalibration(snaps([0.8, 0.9, 0.7, 1.0, 0.9, 0.8])); assert.equal(busy.refuse, false); assert.ok(Math.abs(busy.thresholdS - 3 * busy.p95S) < 1e-9); assert.ok(busy.thresholdS > OVERLAP.burstCpuSec);
  const over = overlapCalibration(snaps([6, 6, 6, 6, 6, 6])); assert.equal(over.refuse, true); assert.match(over.why, /p95/);
  assert.equal(overlapCalibration(snaps([5.0, 5.0, 5.0, 5.0, 5.0, 5.0])).refuse, false);   // exactly 5 s is not over 5 s
});
test('H5 makeOverlap takes the measured threshold: a 2.0 s burst is foreign at 1.5 s and not at 2.4 s', () => {
  const run = (cfg) => { const o = makeOverlap({ cfg }); o.observe({ t: 0, procs: [{ pid: 9, ppid: 1, name: 'claude.exe', cpuS: 10 }] }); o.observe({ t: 10000, procs: [{ pid: 9, ppid: 1, name: 'claude.exe', cpuS: 12 }] }); return o.foreign(); };
  assert.equal(run(OVERLAP), true); assert.equal(run({ ...OVERLAP, burstCpuSec: 2.4 }), false);
});
