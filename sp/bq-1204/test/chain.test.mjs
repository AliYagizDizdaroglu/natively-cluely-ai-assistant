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

test('order: ollama check (15 min cap) -> night --stop-at 08:00 -> vision --stop-at 08:40 (READY present) -> chain.done', async () => {
  const { root, calls, runStep } = mk(true); await runChain({ root, runStep, cleanup: async () => {}, now: () => new Date(2026, 11, 5, 3, 0) });
  assert.deepEqual(calls.map((c) => c.script), ['ollama-bonsai-check.mjs', 'night.mjs', 'vision.mjs']);
  assert.deepEqual(calls[1].args, ['--stop-at', '08:00']); assert.deepEqual(calls[2].args, ['--stop-at', '08:40']); assert.ok(calls[0].timeoutMs <= 20 * 60000 && calls[0].timeoutMs >= 15 * 60000);
  assert.ok(fs.existsSync(path.join(root, 'chain.done')));
  for (const s of ['ollama-bonsai-check.mjs', 'night.mjs', 'vision.mjs']) assert.ok(new RegExp(`step=${s.replace('.', '\\.')} exit=0`).test(log(root)));
});
test('vision only with the READY marker (the controller creates it after review); the skip is logged', async () => {
  const { root, calls, runStep } = mk(false); await runChain({ root, runStep, cleanup: async () => {}, now: () => new Date(2026, 11, 5, 3, 0) });
  assert.deepEqual(calls.map((c) => c.script), ['ollama-bonsai-check.mjs', 'night.mjs']); assert.ok(/step=vision\.mjs skipped=no-READY/.test(log(root))); assert.ok(fs.existsSync(path.join(root, 'chain.done')));
});
test('a failing step never prevents the next: the check failing or throwing still lets the night run; the night stopping early still lets vision run', async () => {
  for (const bad of [1, 'throw']) {
    const { root, calls, runStep } = mk(true, { 'ollama-bonsai-check.mjs': bad, 'night.mjs': 1 }); await runChain({ root, runStep, cleanup: async () => {}, now: () => new Date(2026, 11, 5, 3, 0) });
    assert.deepEqual(calls.map((c) => c.script), ['ollama-bonsai-check.mjs', 'night.mjs', 'vision.mjs']);
    assert.ok(/step=ollama-bonsai-check\.mjs exit=(1|-1)/.test(log(root))); assert.ok(/step=night\.mjs exit=1/.test(log(root))); assert.ok(fs.existsSync(path.join(root, 'chain.done')));
  }
});
test('chain.done records every step\'s exit code', async () => {
  const { root, runStep } = mk(true, { 'night.mjs': 2 }); await runChain({ root, runStep, cleanup: async () => {}, now: () => new Date(2026, 11, 5, 3, 0) });
  const d = JSON.parse(fs.readFileSync(path.join(root, 'chain.done'), 'utf8')); assert.equal(d.steps.find((s) => s.name === 'night.mjs').exit, 2); assert.equal(d.steps.length, 3);
});

test('cleanup runs after the steps even when a step throws (REVIEW2-vision a)', async () => {
  const { root, runStep } = mk(true, { 'night.mjs': 1 }); const order = [];
  const rs = async (n, a, o) => { order.push(n); if (n === 'night.mjs') throw new Error('boom'); return runStep(n, a, o); };
  await runChain({ root, runStep: rs, cleanup: async () => { order.push('cleanup'); }, now: () => new Date(2026, 11, 5, 3, 0) });
  assert.equal(order.at(-1), 'cleanup'); assert.ok(order.includes('night.mjs'));
  assert.ok(fs.readFileSync(path.join(root, 'chain.log'), 'utf8').includes('chain done'));
});
