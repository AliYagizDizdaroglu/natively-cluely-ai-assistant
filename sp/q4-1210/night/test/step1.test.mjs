// step 1 sequencing (PREREG 1): calibration, U0 skip, U1 always, U1-P gates, attempts, resume, result file.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runStep1, runUnit } from '../step1.mjs';
import { soakIds } from '../soak.mjs';
import { fakeClock } from './helpers.mjs';
import { makeFakeEnv } from './fake-env.mjs';
import { H } from '../config.mjs';

const rosters = JSON.parse(fs.readFileSync(`${H}/data/roster.json`, 'utf8'));
const ITEMS = soakIds(rosters);
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'q4-1210-s1-'));
const REF = (() => { const d = tmp(), f = path.join(d, 'ref.json'); fs.writeFileSync(f, JSON.stringify({ fw: Array(20).fill(1000), fwP50: 1000, fwP90: 1100 })); return f; })();
// commit rises 2,048 MB while the hog holds (calibration reading); the fake's rows are flat unless told
const calRows = (t, S) => (S.hogCalls.some((c) => c[0] === 'start') && !S.hogCalls.some((c) => c[0] === 'stop') ? { committedMB: 38100 } : {});
const run = async (o = {}, outDir = tmp()) => {
  const clock = fakeClock(), env = makeFakeEnv(clock, { rowAt: calRows, ...o });
  const r = await clock.run(runStep1({ env, clock, outDir, items: ITEMS, refFile: REF }));
  return { r, env, outDir };
};

test('WoW absent: calibration, then U0, U1, U1-P in order; hog calibration recorded; result file + STEP1-RESULT.txt written', async () => {
  const { r, env, outDir } = await run({ rowAt: (t, S) => ({ ...calRows(t, S), headroomMB: S.lastLoad ? 6000 : 24000, commitPct: S.lastLoad ? 90 : 60 }) });
  assert.ok(r.verdict); assert.equal(r.hogCalibration.valid, true);
  assert.deepEqual(Object.keys(r.units), ['U0', 'U1', 'U1-P']); assert.equal(r.units.U0.status, 'DONE'); assert.equal(r.units.U1.status, 'DONE');
  assert.ok(fs.existsSync(path.join(outDir, 'step1.json'))); assert.ok(fs.existsSync(path.join(outDir, '..', 'STEP1-RESULT.txt')));
  assert.ok(env.S.hogStarted >= 2);
});
test('WoW present from the start: U0 SKIPPED, U1 runs, U1-P NOT-RUN, the hog is never started, verdict is PASS or INCONCLUSIVE, never a foreign-load FAIL', async () => {
  const { r, env } = await run({ wow: () => ['Wow.exe'] });
  assert.equal(r.units.U0.status, 'SKIPPED'); assert.equal(r.units.U1.status, 'DONE'); assert.equal(r.units['U1-P'].status, 'NOT-RUN'); assert.equal(env.S.hogStarted, 0);
  assert.notEqual(r.verdict, 'FAIL'); assert.equal(r.wow, true);
});
test('invalid hog calibration (commit does not rise): U1-P NOT-RUN with the cause, label says commit pressure untested', async () => {
  const { r } = await run({ rowAt: () => ({}) });
  assert.equal(r.hogCalibration.valid, false); assert.equal(r.units['U1-P'].status, 'NOT-RUN'); assert.match(r.units['U1-P'].cause, /commit pressure untested/);
  if (r.verdict === 'PASS') assert.match(r.label, /untested/);
});
test('an INFRA attempt is rerun once; a second INFRA makes the unit INCONCLUSIVE; a third attempt is never made', async () => {
  const outDir = tmp(), clock = fakeClock(), env = makeFakeEnv(clock, { ollama: ['x'] });
  const u = await clock.run(runUnit({ env, clock, outDir, name: 'U1', items: ITEMS, flags: [] }));
  assert.equal(u.status, 'INCONCLUSIVE'); assert.equal(u.attempts, 2); assert.equal(env.S.loaded, 0);
  assert.deepEqual(fs.readdirSync(outDir).filter((x) => /\.a\d+\.json$/.test(x)).sort(), ['step1-U1.a1.json', 'step1-U1.a2.json']);
});
test('an INFRA first attempt then a clean second attempt = DONE with 2 attempts', async () => {
  const outDir = tmp(), clock = fakeClock(); let calls = 0;
  const env = makeFakeEnv(clock, { ollama: [] }); const real = env.ollamaResident; env.ollamaResident = async () => (++calls === 1 ? ['x'] : real());
  const u = await clock.run(runUnit({ env, clock, outDir, name: 'U1', items: ITEMS, flags: [] }));
  assert.equal(u.status, 'DONE'); assert.equal(u.attempts, 2);
});
test('an attempt that RUNS but carries INFRA facts (foreign work in the window) is rerun once; the clean second attempt is the unit', async () => {
  const outDir = tmp(), clock = fakeClock(); let cpu = 0;
  const env = makeFakeEnv(clock, { procsAt: (t, S) => { cpu += 0.2; return [{ pid: 4242, ppid: 1, name: 'node.exe', cpuS: S.stopped >= 1 ? 0 : cpu * 20 }]; } });
  const u = await clock.run(runUnit({ env, clock, outDir, name: 'U1', items: ITEMS, flags: [] }));
  assert.equal(u.attempts, 2); assert.equal(u.status, 'DONE'); assert.equal(u.facts.foreignWork, false); assert.equal(env.S.loaded, 2); assert.equal(u.history[0].status, 'DONE');
});
test('a RESULT is never rerun: a memory stop is final after one attempt', async () => {
  const outDir = tmp(), clock = fakeClock(), env = makeFakeEnv(clock, { rowAt: (t, S) => (S.lastLoad && t - S.lastLoad.at > 200000 ? { availMB: 900 } : {}) });
  const u = await clock.run(runUnit({ env, clock, outDir, name: 'U1', items: ITEMS, flags: [] }));
  assert.equal(u.attempts, 1); assert.ok(u.facts.memStop);
});
test('resume: a final unit file is not rerun; a finished step 1 returns its stored result', async () => {
  const { r, outDir } = await run();
  const clock = fakeClock(), env = makeFakeEnv(clock, {}); const again = await clock.run(runStep1({ env, clock, outDir, items: ITEMS, refFile: REF }));
  assert.equal(again.verdict, r.verdict); assert.equal(env.S.loaded, 0);
});
test('a crash after the attempt stub counts as an attempt (the stub is written before the run)', async () => {
  const outDir = tmp(); fs.writeFileSync(path.join(outDir, 'step1-U1.a1.json'), JSON.stringify({ status: 'started' }));
  const clock = fakeClock(), env = makeFakeEnv(clock, { ollama: ['x'] });
  const u = await clock.run(runUnit({ env, clock, outDir, name: 'U1', items: ITEMS, flags: [] }));
  assert.equal(u.attempts, 2);
});
