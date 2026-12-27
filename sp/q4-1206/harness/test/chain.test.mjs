import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { runChain } from '../chain.mjs';

const mk = (ready, exits = {}) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bqch-')); fs.mkdirSync(path.join(root, 'vision'), { recursive: true }); if (ready) fs.writeFileSync(path.join(root, 'vision', 'READY'), '');
  const calls = []; const runStep = (script, args, o) => { calls.push({ script, args, timeoutMs: o.timeoutMs }); const e = exits[script]; if (e === 'throw') throw new Error('spawn failed'); return e ?? 0; };
  return { root, calls, runStep };
};
const log = (root) => fs.readFileSync(path.join(root, 'chain.log'), 'utf8');

test('q4-1206: night.mjs only, --stop-at from Q4_STOP (default 17:30), bound = stop + 30 min; chain.done records it', async () => {
  const { root, calls, runStep } = mk(true); process.env.Q4_STOP = '17:45';
  await runChain({ root, runStep, cleanup: async () => {}, now: () => new Date(2026, 11, 6, 12, 0) }); delete process.env.Q4_STOP;
  assert.deepEqual(calls.map((c) => c.script), ['night.mjs']); assert.deepEqual(calls[0].args, ['--stop-at', '17:45']);
  assert.equal(calls[0].timeoutMs, (5 * 60 + 45 + 30) * 60000);
  assert.ok(/step=night\.mjs exit=0/.test(log(root))); assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'chain.done'), 'utf8')).steps.length, 1);
  const d = mk(true); await runChain({ root: d.root, runStep: d.runStep, cleanup: async () => {}, now: () => new Date(2026, 11, 6, 12, 0) });
  assert.deepEqual(d.calls[0].args, ['--stop-at', '17:30']);
});

test('cleanup runs after the steps even when a step throws (REVIEW2-vision a)', async () => {
  const { root, runStep } = mk(true, { 'night.mjs': 1 }); const order = [];
  const rs = async (n, a, o) => { order.push(n); if (n === 'night.mjs') throw new Error('boom'); return runStep(n, a, o); };
  await runChain({ root, runStep: rs, cleanup: async () => { order.push('cleanup'); }, now: () => new Date(2026, 11, 5, 3, 0) });
  assert.equal(order.at(-1), 'cleanup'); assert.ok(order.includes('night.mjs'));
  assert.ok(fs.readFileSync(path.join(root, 'chain.log'), 'utf8').includes('chain done'));
});
