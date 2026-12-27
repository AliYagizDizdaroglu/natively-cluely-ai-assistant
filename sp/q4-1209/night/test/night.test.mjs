// night.mjs: the dependency graph, markers, retry, deadline and DONE.json with fake step functions (no env, no model, no clock).
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const NIGHT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const N = await import(pathToFileURL(path.join(NIGHT, 'night.mjs')).href);

function rig(over = {}, { markers = {}, deadline } = {}) {
  let t = 1_000_000; const calls = [], events = [], logs = []; let done = null;
  const ok = (name) => async () => { calls.push(name); return { ok: true }; };
  const api = { s0: ok('s0'), s1: ok('s1'), gate: (a) => ok(`gate-${a}`)(), runs: ok('s3'), exportAll: ok('export'), grade: ok('grade'), tally: async () => { calls.push('tally'); return { ok: true, outcome: 'KEEP' }; }, markers, ...over };
  const deps = { now: () => t, log: (l) => logs.push(l), event: (e) => events.push(e), writeDone: (d) => { done = d; }, tick: (ms) => { t += ms; } };
  return { api, deps, calls, events, logs, get done() { return done; }, run: () => N.runNight({ steps: N.makeSteps(api), deps, deadlineMs: deadline ?? Infinity }) };
}
const st = (r) => Object.fromEntries(r.done.steps.map((s) => [s.id, s.status]));

test('night: the order is s0, s1, g2, g3, s3, export, grade, tally; allOk and the tally outcome are in DONE.json', async () => {
  const r = rig(); const d = await r.run();
  assert.deepEqual(r.calls, ['s0', 's1', 'gate-g2', 'gate-g3', 's3', 'export', 'grade', 'tally']); assert.equal(d.allOk, true); assert.equal(d.outcome, 'KEEP'); assert.equal(r.done.allOk, true); assert.equal(r.done.deadline, null);
});
test('night: every step writes one event (id, status) and one log line', async () => {
  const r = rig(); await r.run(); assert.equal(r.events.filter((e) => e.type === 'step').length, 8); assert.equal(r.logs.length, 8);
});
test('night: S0 STOP = no GPU step runs (s1, gates, s3, export, grade skipped-dep) but the tally still runs and prints', async () => {
  const r = rig({ s0: async () => ({ ok: false, note: 'STOP: disk' }) }); await r.run();
  assert.deepEqual(r.calls, ['tally']); assert.equal(st(r).s0, 'failed'); assert.equal(st(r).s1, 'skipped-dep'); assert.equal(st(r)['s2-g2'], 'skipped-dep'); assert.equal(st(r)['s5-tally'], 'ok');
});
test('night: S1 failing never stops the night (gates and runs still run; only s1 is not ok)', async () => {
  const r = rig({ s1: async () => { throw new Error('boom'); } }); const d = await r.run();
  assert.equal(st(r).s1, 'error'); assert.equal(st(r)['s2-g2'], 'ok'); assert.equal(st(r).s3, 'ok'); assert.equal(d.allOk, false);
});
test('night: a thrown step is an infra failure and is retried ONCE; success on the retry = ok with tries 2', async () => {
  let n = 0; const r = rig({ runs: async () => { if (n++ === 0) throw new Error('llama-server exited'); return { ok: true }; } }); await r.run();
  assert.equal(n, 2); assert.equal(st(r).s3, 'ok'); assert.equal(r.done.steps.find((s) => s.id === 's3').tries, 2); assert.ok(r.events.some((e) => e.type === 'step-retry' && e.id === 's3'));
});
test('night: a second throw = error and its dependents are skipped-dep (export, grade), the tally still runs', async () => {
  let n = 0; const r = rig({ runs: async () => { n++; throw new Error('x'); } }); await r.run();
  assert.equal(n, 2); assert.equal(st(r).s3, 'error'); assert.equal(st(r)['s4-export'], 'skipped-dep'); assert.equal(st(r)['s4-grade'], 'skipped-dep'); assert.equal(st(r)['s5-tally'], 'ok');
});
test('night: a returned { ok: false } is a final answer (NOT retried) unless it sets infra: true', async () => {
  let a = 0, b = 0; const r = rig({ runs: async () => { a++; return { ok: false, note: 'void' }; } }); await r.run(); assert.equal(a, 1); assert.equal(st(r).s3, 'failed');
  const r2 = rig({ runs: async () => { b++; return { ok: false, infra: true }; } }); await r2.run(); assert.equal(b, 2);
});
test('night: a marker skips the step (rerun-safe); a second night over finished markers runs only the tally', async () => {
  const marks = Object.fromEntries(['s0', 's1', 's2-g2', 's2-g3', 's3', 's4-export', 's4-grade'].map((k) => [k, () => true]));
  const r = rig({}, { markers: marks }); await r.run(); assert.deepEqual(r.calls, ['tally']); assert.equal(st(r).s0, 'skipped-marker'); assert.equal(r.done.allOk, true);
});
test('night: no deadline tonight = no step is ever skipped for time; a deadline in the past skips every step not yet started', async () => {
  const r = rig({}, { deadline: 1_000_000 }); await r.run(); assert.deepEqual(r.calls, []); assert.equal(st(r).s0, 'skipped-deadline'); assert.equal(st(r)['s5-tally'], 'skipped-deadline'); assert.ok(r.done.steps.every((s) => s.status !== 'ok')); assert.ok(r.done.deadline);
  const r2 = rig({ s0: async function () { r2.deps.tick(5000); return { ok: true }; } }, { deadline: 1_000_000 + 1000 }); await r2.run(); assert.deepEqual(r2.calls, []); assert.equal(st(r2).s0, 'ok'); assert.equal(st(r2).s1, 'skipped-deadline');
});
test('night: the tally step sees the status of every earlier step (it refuses partial grading itself)', async () => {
  let seen; const r = rig({ grade: async () => ({ ok: false, note: 'INCOMPLETE' }), tally: async (c) => { seen = c.status; return { ok: false, note: 'grading INCOMPLETE' }; } }); await r.run();
  assert.equal(seen['s4-grade'], 'failed'); assert.equal(st(r)['s5-tally'], 'failed');
});
test('night: DONE.json is written even when the loop throws (try/finally)', async () => {
  const r = rig(); r.deps.event = () => { throw new Error('disk full'); }; await assert.rejects(r.run(), /disk full/); assert.ok(r.done);
});
test('night: --deadline parsing: absent = Infinity; HH:MM is the next occurrence; garbage refuses', () => {
  assert.equal(N.parseDeadline(undefined), Infinity);
  const now = new Date(2026, 11, 9, 10, 0, 0); assert.equal(new Date(N.parseDeadline('11:30', now)).getDate(), 9); assert.equal(new Date(N.parseDeadline('09:00', now)).getDate(), 10);
  assert.throws(() => N.parseDeadline('25:00', now), /bad --deadline/); assert.throws(() => N.parseDeadline('noon', now), /bad --deadline/);
  assert.throws(() => N.parseArgs(['--dry']), /usage/); assert.deepEqual(N.parseArgs([]), { deadline: undefined, out: undefined });
});
