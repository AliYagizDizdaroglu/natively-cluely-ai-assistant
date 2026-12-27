// The commit hog (PREREG 1.3): growth rule, free rules, the load-window exception, WoW, the cap, no-reading, lifetime, parent death, gc, stale pid.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hogTick, runHog, killStaleHog, HOG_NODE_ARGS, HOG_SCRIPT, fillNothing } from '../hog.mjs';
import { HOG } from '../config.mjs';

const NIGHT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const base = { hogMB: 0, commitPct: 60, availMB: 9000, cFreeGB: 80, wow: false, loadWindow: false };
const t = (o) => hogTick({ ...base, ...o });

test('hog tick: grows when commit < 92, hog < cap and C: free >= 15 GB (the three boundaries)', () => {
  assert.deepEqual(t({}), { act: 'grow', why: 'grow' });
  assert.equal(t({ commitPct: 91.9 }).act, 'grow'); assert.deepEqual(t({ commitPct: 92 }), { act: 'hold', why: 'band' });
  assert.equal(t({ cFreeGB: 15 }).act, 'grow'); assert.deepEqual(t({ cFreeGB: 14.9 }), { act: 'hold', why: 'disk-grow' });
  assert.equal(t({ hogMB: 23552 }).act, 'grow'); assert.deepEqual(t({ hogMB: 24576 }), { act: 'hold', why: 'cap' });   // 23,552 + 1,024 = 24,576 = the cap: still allowed; beyond it not
  assert.deepEqual(t({ hogMB: 23553 }), { act: 'hold', why: 'cap' });
});
test('hog tick: frees ALL at commit >= 95, at Available < 1,024, at C: free < 10 GB (each edge); holds with nothing to free', () => {
  assert.deepEqual(t({ hogMB: 8192, commitPct: 95 }), { act: 'free-all', why: 'commit' }); assert.notEqual(t({ hogMB: 8192, commitPct: 94.9 }).act, 'free-all');
  assert.deepEqual(t({ hogMB: 8192, availMB: 1023 }), { act: 'free-all', why: 'avail' }); assert.notEqual(t({ hogMB: 8192, availMB: 1024 }).act, 'free-all');
  assert.deepEqual(t({ hogMB: 8192, cFreeGB: 9.9 }), { act: 'free-all', why: 'disk' }); assert.notEqual(t({ hogMB: 8192, cFreeGB: 10 }).act, 'free-all');
  assert.deepEqual(t({ hogMB: 0, commitPct: 99 }), { act: 'hold', why: 'commit' });
});
test('hog tick: in the load window only Available < 1,024 or the disk floor frees it (commit 97 % inside the window does NOT); outside it commit frees it', () => {
  assert.equal(t({ hogMB: 8192, commitPct: 97, loadWindow: true }).act, 'hold'); assert.equal(t({ hogMB: 8192, commitPct: 97, loadWindow: false }).act, 'free-all');
  assert.equal(t({ hogMB: 8192, commitPct: 97, loadWindow: true, availMB: 900 }).act, 'free-all'); assert.equal(t({ hogMB: 8192, commitPct: 97, loadWindow: true, cFreeGB: 9 }).act, 'free-all');
  assert.equal(t({ hogMB: 8192, commitPct: 97, loadWindow: true }).why, 'band');
});
test('hog tick: WoW present frees everything at once whatever else is true, and a hog with nothing held only holds', () => {
  assert.deepEqual(t({ hogMB: 4096, wow: true, loadWindow: true }), { act: 'free-all', why: 'wow' }); assert.deepEqual(t({ hogMB: 0, wow: true }), { act: 'hold', why: 'wow' });
});
test('hog tick: a missing commit or disk reading never grows the hog', () => {
  assert.deepEqual(t({ commitPct: null }), { act: 'hold', why: 'no-reading' }); assert.deepEqual(t({ cFreeGB: undefined }), { act: 'hold', why: 'no-reading' });
});

function rig(over = {}) {
  let now = 0; const st = [], ticks = []; let allocs = 0, gcs = 0;
  const d = { cfg: HOG, readCommitPct: () => 60, readAvail: () => 9000, readCFreeGB: () => 80, readWow: () => false, readCtl: () => ({ loadWindow: false }), alloc: () => { allocs++; return {}; }, gc: () => { gcs++; }, now: () => now, sleep: async (ms) => { now += ms; }, parentAlive: () => true, writeStatus: (s) => st.push(s), onTick: (r) => ticks.push(r.why), ...over };
  return { d, st, ticks, get allocs() { return allocs; }, get gcs() { return gcs; } };
}
test('runHog: +1,024 MB per 2-s tick until the commit band (92 %); growth ends and is reported once; status carries the held MB', async () => {
  let pct = 80; const r = rig({ readCommitPct: () => pct, onTick: (x) => { if (x.act === 'grow') pct += 4; } });
  await runHog({ ...r.d, maxTicks: 6 });
  assert.equal(r.allocs, 3); assert.deepEqual(r.st.map((s) => s.hogMB), [1024, 2048, 3072, 3072, 3072, 3072]); assert.equal(r.st.at(-1).growthEnded, 'band'); assert.equal(r.st[0].growthEnded, null);
});
test('runHog: at commit 95 outside the load window it frees all and calls gc; the load-window flag is re-read every tick (set by the parent)', async () => {
  let pct = 50, ctl = { loadWindow: false }; const r = rig({ readCommitPct: () => pct, readCtl: () => ctl, onTick: (x, d) => { if (d.hogMB === 3072) { pct = 96; ctl = { loadWindow: true }; } } });
  await runHog({ ...r.d, maxTicks: 6 });
  assert.equal(r.st.some((s) => s.freed), false, 'inside the load window 96 % does not free');
  ctl = { loadWindow: false }; const r2 = rig({ readCommitPct: () => pct }); pct = 96; r2.d.alloc = () => ({}); await runHog({ ...r2.d, maxTicks: 1 }); assert.equal(r2.st[0].hogMB, 0);
  let pc = 60; const r3 = rig({ readCommitPct: () => pc, onTick: (x, d) => { if (d.hogMB === 2048) pc = 96; } }); await runHog({ ...r3.d, maxTicks: 5 });
  assert.equal(r3.st.at(-1).hogMB, 0); assert.equal(r3.st.at(-1).freed, 'commit'); assert.ok(r3.gcs >= 5);
});
test('runHog: WoW appearing frees all at once; the hog then holds at 0 MB (it never regrows while WoW is up)', async () => {
  let wow = false; const r = rig({ readWow: () => wow, onTick: (x, d) => { if (d.hogMB === 2048) wow = true; } });
  await runHog({ ...r.d, maxTicks: 6 });
  assert.equal(r.st.find((s) => s.freed === 'wow').hogMB, 0); assert.equal(r.st.at(-1).hogMB, 0); assert.equal(r.allocs, 3);
});
test('runHog: ends on its 20-min lifetime and on the parent dying; every block is dropped and gc ran on the way out', async () => {
  const r = rig({ cfg: HOG }); await runHog({ ...r.d, cfg: { ...HOG, lifetimeMs: 10000 } }); assert.equal(r.st.length, 5);
  let alive = true; const p = rig({ parentAlive: () => alive, onTick: () => { if (p.st.length === 2) alive = false; } }); await runHog({ ...p.d, maxTicks: 50 }); assert.equal(p.st.length, 2);
  const g = rig(); await runHog({ ...g.d, maxTicks: 2 }); assert.ok(g.gcs >= 3);
});
test('runHog: the hog tolerates a throw from the status writer? No: a throw ends it with every block dropped (finally)', async () => {
  const r = rig({ writeStatus: () => { throw new Error('disk'); } }); await assert.rejects(runHog({ ...r.d, maxTicks: 3 }), /disk/); assert.ok(r.gcs >= 1);
});
test('stale hog: killed only when the pid\'s command line is OUR hog script; a recycled pid is left alone; the pid file is removed either way', async () => {
  const run = async (cmd, rec) => { const k = []; let removed = false; const killed = await killStaleHog({ readPidFile: () => rec, cmdlineOf: async () => cmd, kill: (p) => k.push(p), removePidFile: () => { removed = true; } }); return { killed, k, removed }; };
  assert.deepEqual(await run(`node --expose-gc ${HOG_SCRIPT} --parent 1`, { pid: 9 }), { killed: true, k: [9], removed: true });
  assert.deepEqual(await run('chrome.exe --type=gpu', { pid: 9 }), { killed: false, k: [], removed: true });
  assert.deepEqual(await run(null, { pid: 9 }), { killed: false, k: [], removed: true });
  assert.deepEqual(await run('x', null), { killed: false, k: [], removed: false });
});
test('hog child: started with --expose-gc; commits without writing (allocUnsafeSlow, never fill/randomFill/alloc); the source never touches another process', () => {
  assert.equal(HOG_NODE_ARGS[0], '--expose-gc'); assert.equal(typeof fillNothing, 'function');
  const src = fs.readFileSync(path.join(NIGHT, 'hog.mjs'), 'utf8'), code = src.split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');
  assert.ok(/allocUnsafeSlow/.test(code)); assert.equal(/\.fill\(|randomFill|Buffer\.alloc\(/.test(code), false);
  assert.equal(/taskkill/.test(code), false, 'the hog kills only through the signaler passed in');
  assert.ok(/parseTasklist/.test(code));
});
