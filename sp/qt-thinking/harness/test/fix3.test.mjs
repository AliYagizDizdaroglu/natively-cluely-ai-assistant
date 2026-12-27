// Fix round 3: Ollama unloaded before its flag is cleared; every label-(c) routing cell prints "not run"; the read-only dry-gates report.
import test from 'node:test';
import assert from 'node:assert/strict';
import { clearOllamaAfterGate } from '../lib/serverctl.mjs';
import { routingCell } from '../lib/tally-core.mjs';
import { dryGates } from '../lib/drygates.mjs';

test('block gate: Ollama is unloaded BEFORE its flag is cleared; still loaded after the unload keeps the flag; a failed gate touches nothing', async () => {
  const calls = []; const mk = (loadedAfter, ok = true) => clearOllamaAfterGate({ ok, unload: async () => { calls.push('unload'); }, loaded: async () => (calls.push('loaded'), loadedAfter), clear: () => calls.push('clear') });
  assert.deepEqual(await mk([]), { cleared: true }); assert.deepEqual(calls, ['unload', 'loaded', 'clear']);
  calls.length = 0; const r = await mk(['m1']); assert.equal(r.cleared, false); assert.ok(!calls.includes('clear'));
  calls.length = 0; assert.equal((await mk([], false)).cleared, false); assert.deepEqual(calls, []);
});

test('S10: every label-(c) cell prints "not run (no parser)", including c.noPenalty and c.invalidToX; label (b) cells keep their status', () => {
  for (const k of ['c', 'c.noPenalty', 'c.invalidToX']) assert.equal(routingCell(k, { status: 'unattributable' }), 'not run (no parser)', k);
  for (const k of ['b', 'b.noPenalty', 'b.invalidToX']) assert.equal(routingCell(k, { status: 'unattributable' }), 'unattributable', k);
  assert.equal(routingCell('a.noPenalty', { status: 'ok', pass: true }), 'PASS');
});

const P = (pid, ppid, name, cpuS) => ({ pid, ppid, name, cpuS, cmd: 'SECRET-COMMAND-LINE' });
const deps = (o = {}) => { const s = o.snaps ?? [[P(1, 0, 'node.exe', 1)], [P(1, 0, 'node.exe', 1)]]; return { machineGate: async () => o.gate ?? { ok: true, failing: [], rows: [{ verdict: 'PASS', code: 20, text: 'WoW not running - detail with C:\\secret\\path' }] }, snapshot: async () => s.shift(), sleep: async () => {}, counters: async () => o.counters ?? { committedMB: 40000, limitMB: 100000 }, listeners: async () => [], pidFile: () => null, ours: () => [], ...o.extra }; };
test('dry-gates: prints gate labels, counts and foreign process names only; no command lines, no details; passes on a quiet machine', async () => {
  const q = await dryGates(deps()); assert.equal(q.ok, true); const text = q.lines.join('\n');
  assert.match(text, /machine-gate: PASS/); assert.match(text, /foreign-work: PASS/); assert.doesNotMatch(text, /SECRET|secret|detail/);
  const hot = await dryGates(deps({ snaps: [[P(1, 0, 'node.exe', 1), P(7, 0, 'tsc.exe', 1)], [P(1, 0, 'node.exe', 1), P(7, 0, 'tsc.exe', 9)]] })); assert.equal(hot.ok, false);
  const t = hot.lines.join('\n'); assert.match(t, /foreign-work: FAIL/); assert.match(t, /tsc\.exe/); assert.doesNotMatch(t, /SECRET/);
  const g = await dryGates(deps({ gate: { ok: false, failing: [26, 22], rows: [{ verdict: 'FAIL', code: 26, text: 'Ollama model loaded - llama3:private' }, { verdict: 'FAIL', code: 22, text: 'Broadcast not running - x' }] } })); const gt = g.lines.join('\n');
  assert.equal(g.ok, false); assert.match(gt, /machine-gate: FAIL \(codes 22, 26\)/); assert.match(gt, /26 Ollama model loaded/); assert.doesNotMatch(gt, /llama3|private/);
});
test('dry-gates: it is read-only by construction (it accepts no kill/unload/start/restore dependency) and a failing reader is a FAIL, not a crash', async () => {
  const bad = await dryGates(deps({ snaps: [null, null] })); assert.equal(bad.ok, false); assert.match(bad.lines.join('\n'), /foreign-work: FAIL/);
  const boom = await dryGates(deps({ extra: { counters: async () => { throw new Error('ps failed'); } } })); assert.equal(boom.ok, false); assert.match(boom.lines.join('\n'), /commit: FAIL/);
  const called = []; await dryGates(deps({ extra: { kill: () => called.push('kill'), unload: () => called.push('unload'), start: () => called.push('start'), restore: () => called.push('restore') } })); assert.deepEqual(called, []);
});
