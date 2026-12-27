// WoW detection (PREREG 0, B1/L-a), the memory stop (N3), the signaler (only our own pids) and the measurement-window overlap rule (N7).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isWowImage, wowProcs, wowPresent, wowRecord, wowSeen, wowNames, makeSignaler } from '../wow.mjs';
import { makeMemStop, breached } from '../memstop.mjs';
import { makeOverlap } from '../overlap.mjs';
import { ourPids, makeCleanup } from '../cleanup.mjs';

const NIGHT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('wow: image-name match, case-insensitive: Wow.exe, WowClassic.exe, Wow-64.exe, WowVoiceProxy.exe, wow.EXE all count', () => {
  for (const n of ['Wow.exe', 'WowClassic.exe', 'Wow-64.exe', 'WowVoiceProxy.exe', 'wow.EXE', 'WOWB.exe', ' Wow.exe ']) assert.equal(isWowImage(n), true, n);
});
test('wow: other images do not match (a substring, a different extension, a prefix, empty)', () => {
  for (const n of ['Chrome.exe', 'showow.exe', 'wow.dll', 'wow', 'Wow.exe.bak', 'Snow.exe', '', null, undefined, 'NVIDIA Broadcast.exe', 'node.exe']) assert.equal(isWowImage(n), false, String(n));
});
test('wow: wowProcs / wowPresent over a process list', () => {
  const ps = [{ pid: 1, name: 'chrome.exe' }, { pid: 2, name: 'WowClassic.exe' }, { pid: 3, name: 'WowVoiceProxy.exe' }];
  assert.deepEqual(wowProcs(ps).map((p) => p.pid), [2, 3]); assert.equal(wowPresent(ps), true); assert.equal(wowPresent([{ pid: 1, name: 'chrome.exe' }]), false); assert.equal(wowPresent([]), false); assert.equal(wowPresent(undefined), false);
});
test('wow: the 60-s record carries the matched image name, private bytes, working set and per-process VRAM (and nothing else)', () => {
  const r = wowRecord({ t: 5, procs: [{ pid: 2, name: 'Wow.exe', privMB: 9000, wsMB: 8000, cmd: 'SECRET' }, { pid: 9, name: 'x.exe' }], vram: [{ pid: 2, mb: 3100 }] });
  assert.deepEqual(r, { t: 5, present: true, procs: [{ name: 'Wow.exe', pid: 2, privMB: 9000, wsMB: 8000, vramMB: 3100 }] });
  assert.equal(JSON.stringify(r).includes('SECRET'), false);
  assert.deepEqual(wowRecord({ t: 6, procs: [] }), { t: 6, present: false, procs: [] });
});
test('wow: a unit is "WoW present" when ANY record saw it (appearing mid-window counts), and the names are listed', () => {
  const recs = [{ present: false, procs: [] }, { present: true, procs: [{ name: 'Wow.exe' }] }, { present: true, procs: [{ name: 'WowVoiceProxy.exe' }, { name: 'Wow.exe' }] }];
  assert.equal(wowSeen(recs), true); assert.deepEqual(wowNames(recs), ['Wow.exe', 'WowVoiceProxy.exe']); assert.equal(wowSeen([{ present: false, procs: [] }]), false); assert.equal(wowSeen([]), false);
});

test('signaler: refuses every pid that is not in the harness list (WoW, Chrome, the app) and kills only listed pids', () => {
  const killed = []; const sig = makeSignaler({ ours: () => new Set([10, 11]), kill: (p) => killed.push(p) });
  sig(10); sig(11);
  for (const bad of [12, 0, undefined, null, 4242]) assert.throws(() => sig(bad), /REFUSED/);
  assert.deepEqual(killed, [10, 11]);
});
test('cleanup: the exit-time kill list is exactly the pids given (llama-server, hog, sampler pids); a dead/zero pid is dropped; each is killed once', () => {
  assert.deepEqual(ourPids({ proc: 5, cam: null, gpu: 7, hog: 8, ram: [9, 10] }), [5, 7, 8, 9, 10]);
  const calls = []; const c = makeCleanup({ spawnSync: (exe, a) => calls.push([exe, ...a]), pids: () => [5, 0, 5, 8] });
  c.syncKill(); c.syncKill();
  assert.deepEqual(calls, [['taskkill', '/F', '/T', '/PID', '5'], ['taskkill', '/F', '/T', '/PID', '8']]);
});
test('source pin: env.mjs signals processes ONLY through the signaler (no bare taskkill / process.kill outside it) and never names WoW to kill', () => {
  const src = fs.readFileSync(path.join(NIGHT, 'env.mjs'), 'utf8');
  assert.ok(/makeSignaler/.test(src));
  const lines = src.split('\n').filter((l) => /taskkill|process\.kill\(|\.kill\(/.test(l) && !/^\s*\/\//.test(l));
  for (const l of lines) assert.ok(/signal\(|signaler|killOurs|\/\/ pin-ok/.test(l), `unguarded kill: ${l.trim().slice(0, 120)}`);
  assert.equal(/wow[^\n]*taskkill|taskkill[^\n]*wow/i.test(src), false);
});

test('memstop: commit >= 95 in 2 consecutive samples fires; one sample does not', () => {
  const m = makeMemStop(); assert.equal(m.feed({ commitPct: 95, availMB: 5000 }, 1), null); const f = m.feed({ commitPct: 95.2, availMB: 5000 }, 2);
  assert.ok(f); assert.match(f.why, /commit/); assert.equal(f.t, 2);
});
test('memstop: Available < 1,024 in 2 consecutive samples fires; exactly 1,024 does not breach', () => {
  const m = makeMemStop(); m.feed({ commitPct: 50, availMB: 1000 }); assert.ok(m.feed({ commitPct: 50, availMB: 900 })); assert.match(m.fired.why, /Available/);
  assert.equal(breached({ availMB: 1024, commitPct: 94.9 }), false); assert.equal(breached({ availMB: 1023.9 }), true); assert.equal(breached({ commitPct: 95 }), true); assert.equal(breached({ commitPct: 94.99 }), false);
});
test('memstop: a good sample (or a silent counter) between two breaches resets the streak; the first fire is kept', () => {
  const m = makeMemStop(); m.feed({ commitPct: 96 }); m.feed({ commitPct: 50, availMB: 9000 }); assert.equal(m.feed({ commitPct: 96 }), null);
  const n = makeMemStop(); n.feed({ commitPct: 96 }); n.feed({ commitPct: null, availMB: null }); assert.equal(n.feed({ commitPct: 96 }), null);
  const k = makeMemStop(); k.feed({ commitPct: 96 }, 1); const f = k.feed({ commitPct: 97 }, 2); assert.equal(k.feed({ commitPct: 99 }, 3), f);
});

const P = (pid, name, cpuS, extra = {}) => ({ pid, ppid: 0, name, cpuS, ...extra });
test('overlap: a foreign node CPU burst inside the window = foreign work; the same burst by OUR pid or a descendant of ours / the app is not', () => {
  const o = makeOverlap({ ours: () => [100], app: () => [200] });
  o.observe({ t: 0, procs: [P(100, 'node.exe', 0), P(101, 'node.exe', 0, { ppid: 100 }), P(200, 'electron.exe', 0), P(201, 'node.exe', 0, { ppid: 200 }), P(300, 'node.exe', 0), P(400, 'claude.exe', 0)] });
  o.observe({ t: 10000, procs: [P(100, 'node.exe', 9), P(101, 'node.exe', 9, { ppid: 100 }), P(200, 'electron.exe', 9), P(201, 'node.exe', 9, { ppid: 200 }), P(300, 'node.exe', 0.2), P(400, 'claude.exe', 0.1)] });
  assert.equal(o.foreign(), false);
  o.observe({ t: 20000, procs: [P(100, 'node.exe', 18), P(101, 'node.exe', 18, { ppid: 100 }), P(200, 'electron.exe', 18), P(201, 'node.exe', 18, { ppid: 200 }), P(300, 'node.exe', 4), P(400, 'claude.exe', 0.1)] });
  assert.equal(o.foreign(), true); assert.deepEqual(o.hits.map((h) => [h.pid, h.name, h.why]), [[300, 'node.exe', 'cpu']]);
});
test('overlap: every watched name counts (node, tsc, vitest, esbuild, claude); an unwatched busy process (chrome, WoW) does not', () => {
  for (const n of ['node.exe', 'tsc.exe', 'vitest.exe', 'esbuild.exe', 'claude.exe', 'Node.EXE']) { const o = makeOverlap(); o.observe({ t: 0, procs: [] }); o.observe({ t: 1, procs: [P(7, n, 5)] }); assert.equal(o.foreign(), true, n); }
  for (const n of ['chrome.exe', 'Wow.exe', 'Natively.exe', 'NVIDIA Broadcast.exe', 'ffmpeg.exe']) { const o = makeOverlap(); o.observe({ t: 0, procs: [P(7, n, 0)] }); o.observe({ t: 1, procs: [P(7, n, 50)] }); assert.equal(o.foreign(), false, n); }
});
test('overlap: a process already running at the window start with no burst (the controller\'s idle claude, an MCP node) is not work; below the burst threshold is not work', () => {
  const o = makeOverlap(); o.observe({ t: 0, procs: [P(7, 'claude.exe', 100), P(8, 'node.exe', 50)] }); o.observe({ t: 10000, procs: [P(7, 'claude.exe', 101), P(8, 'node.exe', 51.4)] });
  assert.equal(o.foreign(), false); o.observe({ t: 20000, procs: [P(7, 'claude.exe', 101), P(8, 'node.exe', 52.9)] }); assert.equal(o.foreign(), true);
});
test('overlap: a NEW process that appears mid-window with CPU already used counts its whole CPU time; a new idle one does not', () => {
  const o = makeOverlap(); o.observe({ t: 0, procs: [] }); o.observe({ t: 10000, procs: [P(9, 'node.exe', 0.3)] }); assert.equal(o.foreign(), false);
  o.observe({ t: 20000, procs: [P(9, 'node.exe', 0.3), P(10, 'tsc.exe', 12)] }); assert.deepEqual(o.hits.map((h) => h.pid), [10]);
});
test('overlap: a NEW node/tsc/vitest/esbuild whose command line names the app worktree voids at once, even with ~0 CPU; one already running at the start does not', () => {
  const cmd = String.raw`node C:\Users\sotka\OneDrive\Masaüstü\natively-cluely-ai-assistant\.claude\worktrees\whole-turn\node_modules\.bin\vitest run`;
  const o = makeOverlap(); o.observe({ t: 0, procs: [P(5, 'node.exe', 0, { cmd })] }); o.observe({ t: 10000, procs: [P(5, 'node.exe', 0, { cmd })] }); assert.equal(o.foreign(), false);
  o.observe({ t: 20000, procs: [P(5, 'node.exe', 0, { cmd }), P(6, 'node.exe', 0.1, { cmd })] }); assert.deepEqual(o.hits.map((h) => [h.pid, h.why]), [[6, 'app-worktree-tool']]);
  const c = makeOverlap(); c.observe({ t: 0, procs: [] }); c.observe({ t: 1, procs: [P(6, 'claude.exe', 0.1, { cmd })] }); assert.equal(c.foreign(), false);   // claude is not a worktree tool by this rule
});
test('overlap: the 60-s top-10 record lists at most 10 processes by CPU used, with ours/app flags, no command lines', () => {
  const o = makeOverlap({ ours: () => [1] }); const procs = (k) => Array.from({ length: 15 }, (_, i) => P(i + 1, i === 0 ? 'node.exe' : `p${i}.exe`, i * k, { cmd: 'SECRET' }));
  o.observe({ t: 0, procs: procs(0) }); o.observe({ t: 60000, procs: procs(1) });
  assert.equal(o.top.length, 2); assert.equal(o.top[1].top.length, 10); assert.equal(o.top[1].top[0].pid, 15); assert.equal(JSON.stringify(o.top).includes('SECRET'), false);
  assert.equal(o.top[1].top.find((x) => x.pid === 1) ?? null, null);
});
