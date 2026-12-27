// 2026-12-11 live step 1 defects (LEDGER): (1) the 60-s heartbeat check took its clock BEFORE seconds of probes, so a beat received meanwhile had a
// NEGATIVE age and read as stale (4 of 4 checks stale while the page beat every 5 s); (2) the env probes ran through spawnSync and froze the event
// loop 1.5-2.1 s each (10.7 s stacked under the hog), so the RAM sampler's timer starved and the harness declared its own sampler dead.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { makeMonitor } from '../monitor.mjs';
import { fakeClock } from './helpers.mjs';
import { makeFakeEnv } from './fake-env.mjs';

test('heartbeat check: a beat received while the minute probes run is fresh, never stale by a negative age', async () => {
  const clock = fakeClock(), env = makeFakeEnv(clock, {}); const beats = [];
  env.latestRow = () => ({ t: clock.now(), availT: clock.now(), availMB: 9000, commitPct: 50 });
  env.procs = async () => { await clock.sleep(6000); beats.push({ frames: beats.length * 150, t: clock.now(), rx: clock.now() }); return []; };   // slow probe; the page beats meanwhile
  env.readHeartbeats = () => beats.map((b) => JSON.stringify(b)).join('\n');
  const m = makeMonitor({ env, clock, withHeartbeat: true, ours: () => [], app: () => [], watched: [] });
  m.start(); await clock.run(clock.sleep(130000)); await clock.run(m.stop());
  const hb = m.summary().heartbeatChecks; assert.ok(hb.length >= 2);
  assert.deepEqual(hb.filter((c) => !c.fresh), [], JSON.stringify(hb));
});

test('LIVE (read-only): the env probes do not block the event loop (each was 1.5-2.1 s of spawnSync)', { timeout: 120000 }, async () => {
  const { makeRealEnv } = await import('../env.mjs');
  const env = makeRealEnv({ outDir: fs.mkdtempSync(path.join(os.tmpdir(), 'q4-live-')) });
  let last = Date.now(), maxGap = 0; const iv = setInterval(() => { const n = Date.now(); maxGap = Math.max(maxGap, n - last); last = n; }, 50);
  const [procs, wow, pf, vram, ports] = await Promise.all([env.procs(), env.wowNow(), env.pagefile(), env.vramApps(), env.portListeners(8091)]);
  clearInterval(iv); maxGap = Math.max(maxGap, Date.now() - last);   // the gap still open at the end counts (a fully blocked call never lets the timer fire)
  assert.ok(procs.length > 50, 'procs'); assert.equal(wow.unknown, false); assert.ok(pf && pf.allocMB > 0, 'pagefile'); assert.ok(Array.isArray(vram) && vram.length > 0, 'vram'); assert.ok(Array.isArray(ports));
  assert.ok(maxGap < 2000, `event loop blocked ${maxGap} ms`);
});
