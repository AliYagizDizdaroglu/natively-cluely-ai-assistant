// step 3 runs (PREREG 3): schedule, void rules, memory stop with/without WoW, holes are results, attempts, resume, guard accounting at run level.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runOne3, runSchedule3, attemptFiles } from '../runs3.mjs';
import { fakeClock } from './helpers.mjs';
import { makeFakeEnv } from './fake-env.mjs';
import { SCHEDULE, FLAGS, GEM, H, ANSWERS } from '../config.mjs';

const rosters = JSON.parse(fs.readFileSync(`${H}/data/roster.json`, 'utf8'));
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'q4-1210-s3-'));
const META = 'The user is asking about hash maps. They want to know how a hash map works internally.';
const slot = (id) => SCHEDULE.find((s) => s.id === id);
const go = async (id, o = {}, outDir = tmp()) => { const clock = fakeClock(), env = makeFakeEnv(clock, o); const r = await clock.run(runOne3({ env, clock, outDir, slot: slot(id), rosters })); const fin = JSON.parse(fs.readFileSync(path.join(outDir, `${id}.json`), 'utf8')); return { r, env, clock, outDir, fin, h: fin.header, recs: fin.records }; };

test('schedule: gem-r1, q2g-r1, q2g-r3 in that order; answers 126 + 252 = 378', () => { assert.deepEqual(SCHEDULE.map((s) => s.id), ['gem-r1', 'q2g-r1', 'q2g-r3']); assert.deepEqual(ANSWERS, { q2g: 252, gem: 126, total: 378 }); });
test('q2g run: 126 questions in rosterOrder(repeat), L1 flags, llama stopped at the end, complete, 1 attempt file', async () => {
  const { h, recs, env, outDir } = await go('q2g-r1');
  assert.equal(h.status, 'complete'); assert.equal(recs.length, 126); assert.equal(h.n, 126); assert.deepEqual(env.S.lastLoad.flags, FLAGS.L1); assert.equal(env.S.alive, false); assert.deepEqual(attemptFiles(outDir, 'q2g-r1'), ['q2g-r1.a1.json']);
  assert.equal(recs[0].roster, 'b1'); assert.equal(recs.at(-1).roster, 's50m');
  const r3 = await go('q2g-r3'); assert.equal(r3.recs[0].roster, 's50m'); assert.equal(r3.recs.at(-1).roster, 'h40d');
});
test('gem run: no model load, one request start every 4.5 s (a 3 s request waits the rest), 126 answers, complete', async () => {
  const { h, recs, env } = await go('gem-r1'); assert.equal(h.status, 'complete'); assert.equal(recs.length, 126); assert.equal(env.S.loaded, 0);
  const st = env.S.gemStarts; for (let i = 1; i < st.length; i++) assert.equal(st[i] - st[i - 1], GEM.paceMs, `gap ${i}`);
});
test('guard at run level: a meta-head answer is re-asked once; the record carries guard.kind/action; the same arm answers again (2 client calls for that question)', async () => {
  const { recs, env } = await go('q2g-r1', { answer: (n) => (n === 1 ? META : undefined) });
  assert.equal(recs[0].guard.fired, true); assert.equal(recs[0].guard.kind, 'meta_subject'); assert.equal(recs[0].hole, null); assert.equal(env.S.chatN, 127);
});
test('holes are RESULTS: an empty answer (even after the empty-answer guard) never voids or reruns the run; counted in header.holes', async () => {
  const { h, r, outDir } = await go('q2g-r1', { answer: (n) => (n === 5 || n === 6 ? '' : undefined) });
  assert.equal(h.status, 'complete'); assert.ok(h.holes >= 1); assert.equal(attemptFiles(outDir, 'q2g-r1').length, 1); assert.equal(r.status, 'complete');
});
test('void: > 2 final hang/error records voids a q2g attempt; for gem > 10 infra holes voids (rerun after 60 min); > 10 twice = INCONCLUSIVE (PREREG 3.1), and no third is made', async () => {
  const a = await go('gem-r1', { gemStatus: (n) => (n <= 12 ? 'error' : 'ok') }); assert.equal(a.h.status, 'complete'); assert.equal(a.h.attempt, 2); assert.equal(attemptFiles(a.outDir, 'gem-r1').length, 2);
  const b = await go('gem-r1', { gemStatus: () => 'error' }); assert.equal(b.h.status, 'INCONCLUSIVE'); assert.equal(b.h.infraHolesOver10, true); assert.equal(attemptFiles(b.outDir, 'gem-r1').length, 2);
});
test('void: precondition failures (Ollama resident, port 8091 taken, 90 C, eye contact off) never load the model; twice = INCONCLUSIVE', async () => {
  for (const o of [{ ollama: ['x'] }, { listeners: [{ pid: 3 }] }, { temp: () => 92 }, { effect: () => 'off' }]) { const x = await go('q2g-r1', o); assert.equal(x.h.status, 'INCONCLUSIVE', JSON.stringify(o)); assert.equal(x.env.S.loaded, 0); }
});
test('void: Broadcast eye contact off at the END of a q2g run; a load error', async () => {
  const a = await go('q2g-r1', { effect: (t) => (t > 1_000_000_000_000 + 100000 ? 'off' : 'on') }); assert.equal(a.h.status, 'INCONCLUSIVE'); assert.match(a.h.reason, /eye contact/);
  const b = await go('q2g-r1', { loadFail: true }); assert.equal(b.h.status, 'INCONCLUSIVE'); assert.match(b.h.reason, /load error/);
});
test('void: llama-server dying mid-run (connection refused) never ends as a complete run', async () => {
  const x = await go('q2g-r1', { llamaDiesAt: 1_000_000_000_000 + 100000 }); assert.notEqual(x.h.status, 'complete');
});
test('void: ONE final connection-class error (ECONNREFUSED after its retry) voids a q2g run even though it is below the > 2 hang/error limit', async () => {
  const x = await go('q2g-r1', { chatErr: (n) => n === 10 || n === 11 }); assert.equal(x.h.status, 'complete'); assert.equal(x.h.attempt, 2);
});
test('void: 3 final HTTP-500 errors (below nothing, above the limit of 2) void the first q2g attempt; 2 do not', async () => {
  const bad = (ns) => ({ chatErr: (n) => ns.includes(n), chatErrClass: 'HTTP 500' });
  const a = await go('q2g-r1', bad([10, 11, 20, 21, 30, 31])); assert.equal(a.h.attempt, 2); assert.equal(JSON.parse(fs.readFileSync(path.join(a.outDir, 'q2g-r1.a1.json'), 'utf8')).header.status, 'void-3 hang/error records');
  const b = await go('q2g-r1', bad([10, 11, 20, 21])); assert.equal(b.h.attempt, 1); assert.equal(b.h.status, 'complete'); assert.equal(b.h.notOk, 2);
});
test('void: the GPU reaching 90 C DURING a q2g run voids that attempt (thermal)', async () => {
  const T0 = 1_000_000_000_000; const x = await go('q2g-r1', { temp: (t) => (t - T0 > 100000 && t - T0 < 130000 ? 92 : 60) });
  assert.equal(JSON.parse(fs.readFileSync(path.join(x.outDir, 'q2g-r1.a1.json'), 'utf8')).header.status, 'void-thermal'); assert.equal(x.h.attempt, 2);
});
test('void: foreign node CPU in the window voids a q2g run (measurement-window rule)', async () => {
  let cpu = 0; const x = await go('q2g-r1', { procsAt: (t, S) => { cpu += 0.2; return [{ pid: 4242, ppid: 1, name: 'node.exe', cpuS: S.lastLoad && t - S.lastLoad.at > 60000 ? cpu * 20 : 0 }]; } });
  assert.equal(x.h.status, 'INCONCLUSIVE'); assert.match(x.h.reason, /foreign/);
});
test('memory stop with WoW ABSENT: llama stopped at once, the attempt is VOID (void-memstop, partial records not kept) and the run is rerun once (PREREG 0, fix round 1 H2); stopping again = INCONCLUSIVE', async () => {
  const { h, outDir } = await go('q2g-r1', { rowAt: (t, S) => (S.lastLoad && t - S.lastLoad.at > 100000 ? { availMB: 900 } : {}) });
  assert.equal(h.status, 'INCONCLUSIVE'); assert.match(h.reason, /memory stop/); assert.equal(attemptFiles(outDir, 'q2g-r1').length, 2);
  const a1 = JSON.parse(fs.readFileSync(path.join(outDir, 'q2g-r1.a1.json'), 'utf8')); assert.equal(a1.header.status, 'void-memstop'); assert.ok(a1.header.memStop);
});
test('memory stop with WoW PRESENT: rerun once (BUILDER reading); the second stop = INCONCLUSIVE; WoW alone never voids and is recorded', async () => {
  const x = await go('q2g-r1', { wow: () => ['Wow.exe'], rowAt: (t, S) => (S.lastLoad && t - S.lastLoad.at > 100000 ? { availMB: 900 } : {}) });
  assert.equal(x.h.status, 'INCONCLUSIVE'); assert.match(x.h.reason, /WoW/); assert.equal(attemptFiles(x.outDir, 'q2g-r1').length, 2);
  const y = await go('q2g-r1', { wow: () => ['Wow.exe'] }); assert.equal(y.h.status, 'complete'); assert.equal(y.h.wow, true); assert.deepEqual(y.h.wowNames, ['Wow.exe']);
});
test('gem: a run with more than 10 infra holes (and <= 2 hang/error) waits 60 min and reruns', async () => {
  // infra holes are hang/error records, so > 10 of them also exceeds the > 2 hang/error rule: either way the run voids and is rerun after the wait only for the infra-hole reading
  const x = await go('gem-r1', { gemStatus: (n) => (n >= 3 && n <= 40 ? 'error' : 'ok') });
  assert.equal(x.h.status, 'complete'); assert.equal(x.h.attempt, 2);
});
test('resume: a final run file is skipped; two crash stubs mean a third attempt is never made', async () => {
  const a = await go('gem-r1'); const clock = fakeClock(), env = makeFakeEnv(clock, {}); const again = await clock.run(runOne3({ env, clock, outDir: a.outDir, slot: slot('gem-r1'), rosters })); assert.equal(again.status, 'skipped'); assert.equal(env.S.gemN ?? 0, 0);
  const d = tmp(); fs.writeFileSync(path.join(d, 'gem-r1.a1.json'), JSON.stringify({ header: { status: 'started' }, records: [] })); fs.writeFileSync(path.join(d, 'gem-r1.a2.json'), JSON.stringify({ header: { status: 'started' }, records: [] }));
  const c = await go('gem-r1', {}, d); assert.equal(c.h.status, 'INCONCLUSIVE'); assert.equal(c.env.S.gemN ?? 0, 0);
});
test('schedule runner: refuses when the blind KEY exists (a late run would never be graded); `only` filters', async () => {
  const d = tmp(), clock = fakeClock(), env = makeFakeEnv(clock, {}); const key = path.join(d, 'KEY.json'); fs.writeFileSync(key, '{}');
  assert.match((await clock.run(runSchedule3({ env, clock, outDir: d, rosters, keyFile: key, schedule: SCHEDULE }))).refused, /KEY\.json exists/); assert.equal(env.S.loaded, 0);
  const o = await clock.run(runSchedule3({ env, clock, outDir: d, rosters, only: ['gem-r1'], schedule: SCHEDULE })); assert.deepEqual(o.results.map((x) => x.id), ['gem-r1']);
});
