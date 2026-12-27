// hog.mjs: the S1-P memory hog's control loop (PREREG rev1.1), driven by fake counters. No memory is allocated here.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const NIGHT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const H = await import(pathToFileURL(path.join(NIGHT, 'hog.mjs')).href);
const C = await import(pathToFileURL(path.join(NIGHT, 'config.mjs')).href);

// a simulated machine: Available = base - hogMB (+ drift); alloc/free change it
function sim({ base = 8000, commit = 50, parent = () => true, drift = () => 0 } = {}) {
  const m = { hog: 0, t: 0, ticks: [], allocs: 0, frees: 0, base, commit, status: [] };
  const deps = {
    cfg: C.S1P, readAvail: () => m.base - m.hog + drift(m.t), readCommitPct: () => (typeof m.commit === 'function' ? m.commit(m) : m.commit),
    alloc: (mb) => { m.hog += mb; m.allocs++; return { mb }; }, free: (b) => { m.hog -= b.mb; m.frees++; },
    now: () => m.t, sleep: async (ms) => { m.t += ms; }, parentAlive: () => parent(m), writeStatus: (s) => m.status.push(s),
  };
  return { m, deps };
}

test('tick policy: grow above 3,584 only, hold in the band, free one block below 2,560, free ALL below 1,024', () => {
  const cfg = C.S1P, s = { blocks: 5 };
  assert.equal(H.hogTick({ blocks: 5, avail: 3585, commitPct: 50 }, cfg), 'grow');
  assert.equal(H.hogTick({ blocks: 5, avail: 3584, commitPct: 50 }, cfg), 'hold');
  assert.equal(H.hogTick({ blocks: 5, avail: 2560, commitPct: 50 }, cfg), 'hold');
  assert.equal(H.hogTick({ blocks: 5, avail: 2559, commitPct: 50 }, cfg), 'free-one');
  assert.equal(H.hogTick({ blocks: 5, avail: 1024, commitPct: 50 }, cfg), 'free-one');
  assert.equal(H.hogTick({ blocks: 5, avail: 1023, commitPct: 50 }, cfg), 'free-all');
  assert.equal(H.hogTick({ blocks: 0, avail: 1023, commitPct: 50 }, cfg), 'hold');   // nothing to free
  assert.ok(s);
});
test('commit limit: no growth while % Committed Bytes In Use >= 85 (84.9 grows, 85 does not, unreadable does not)', () => {
  assert.equal(H.hogTick({ blocks: 0, avail: 9000, commitPct: 84.9 }, C.S1P), 'grow');
  assert.equal(H.hogTick({ blocks: 0, avail: 9000, commitPct: 85 }, C.S1P), 'hold');
  assert.equal(H.hogTick({ blocks: 0, avail: 9000, commitPct: null }, C.S1P), 'hold');
});
test('cap: never above 12,288 MB (48 blocks of 256)', () => {
  assert.equal(H.hogTick({ blocks: 47, avail: 90000, commitPct: 10 }, C.S1P), 'grow'); assert.equal(H.hogTick({ blocks: 48, avail: 90000, commitPct: 10 }, C.S1P), 'hold');
});
test('hog loop: at most ONE 256 MB block per 1 s tick; it settles in the band (Available 2,560..3,584) and holds', async () => {
  const { m, deps } = sim({ base: 8000 });
  const sizes = []; let last = 0;
  await H.runHog({ ...deps, maxTicks: 40, onTick: () => { sizes.push(m.hog); } });
  for (const x of sizes) { assert.ok(x - last <= 256, `grew ${x - last} MB in one tick`); last = x; }
  const avail = 8000 - sizes.at(-1); assert.ok(avail <= 3584 && avail >= 2560, `settled at ${avail}`);
  assert.equal(m.t / 40, 1000);
});
test('hog loop: Available < 1,024 MB frees ALL blocks at once (another process ate the memory)', async () => {
  const { m, deps } = sim({ base: 8000, drift: (t) => (t >= 15000 ? -6000 : 0) });   // at t=15 s the user's apps take 6 GB
  let sawAll = false, before = 0;
  await H.runHog({ ...deps, maxTicks: 30, onTick: () => { if (m.t === 14000) before = m.hog; if (m.t === 15000 && m.hog === 0) sawAll = true; } });
  assert.ok(before > 1000); assert.equal(sawAll, true);
});
test('hog loop: commit >= 85% stops growth (it holds what it has)', async () => {
  const { m, deps } = sim({ base: 30000, commit: (mm) => (mm.hog >= 1024 ? 85 : 40) });
  let peak = 0; await H.runHog({ ...deps, maxTicks: 40, onTick: () => { peak = m.hog; } }); assert.equal(peak, 1024); assert.equal(m.hog, 0);
});
test('hog loop: never grows while Available < 2,048 even if it were asked to (it frees instead)', async () => {
  const { m, deps } = sim({ base: 2000 }); await H.runHog({ ...deps, maxTicks: 5 }); assert.equal(m.allocs, 0);
});
test('hog loop: own lifetime (20 min) and a dead parent both end it, and every block is freed on exit', async () => {
  const a = sim({ base: 8000 }); await H.runHog({ ...a.deps, maxTicks: 100000 }); assert.ok(a.m.t >= C.S1P.lifetimeMs && a.m.t <= C.S1P.lifetimeMs + 2000); assert.equal(a.m.hog, 0);
  const b = sim({ base: 8000, parent: (mm) => mm.t < 7000 }); await H.runHog({ ...b.deps, maxTicks: 100000 }); assert.ok(b.m.t < 9000); assert.equal(b.m.hog, 0);
});
test('hog status is written each tick (size, Available, commit%) for the harness to read', async () => {
  const { m, deps } = sim({}); await H.runHog({ ...deps, maxTicks: 3 }); assert.equal(m.status.length, 3); assert.deepEqual(Object.keys(m.status[0]).sort(), ['availMB', 'commitPct', 'heldMB', 'sizeMB', 't']);
});
test('fillRandom fills with random bytes, not zeros or a constant (defeats memory compression)', () => {
  const b = Buffer.alloc(1 << 20); H.fillRandom(b);
  const seen = new Set(b.subarray(0, 65536)); assert.ok(seen.size > 250); assert.ok(b.subarray(0, 4096).some((x) => x !== 0)); assert.ok(b.subarray(b.length - 4096).some((x) => x !== 0));
});
test('stale hog: only a pid whose command line carries OUR hog script path is killed', async () => {
  const kills = [];
  const run = (rec, cmdline) => H.killStaleHog({ readPidFile: () => rec, cmdlineOf: () => cmdline, kill: (p) => kills.push(p), removePidFile: () => kills.push('rm'), script: 'X\\hog-child.mjs' });
  assert.equal(await run({ pid: 7 }, 'node X\\hog-child.mjs --parent 1'), true); assert.deepEqual(kills, [7, 'rm']);
  kills.length = 0; assert.equal(await run({ pid: 8 }, 'chrome.exe --foo'), false); assert.deepEqual(kills, ['rm']);   // a recycled pid is never killed
  kills.length = 0; assert.equal(await run(null, null), false); assert.deepEqual(kills, []);
});
