import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { gradeAll, buildArgs } from '../grade/run-graders.mjs';

const OK = { correctness: 2, on_topic: 2, delivery: 2, reason: 'r' };
function setup(tags) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lv1205-grade-'));
  fs.mkdirSync(path.join(root, 'grade', 'export'), { recursive: true });
  fs.writeFileSync(path.join(root, 'grade', 'order.json'), JSON.stringify(tags));
  for (const t of tags) fs.writeFileSync(path.join(root, 'grade', 'export', `interview60.judge.pairs.${t}.json`), JSON.stringify({ model: 'blind', rubric: 'R', items: [{ key: `${t}1#1` }, { key: `${t}1#2` }] }));
  return root;
}
// scripts[tag] = list of behaviours per call: 'good' | 'partial' | 'none' | 'usage' | 'token'
function fakeSpawn(scripts) {
  const calls = {};
  const fn = (exe, args) => {
    const prompt = args.find((a) => a.includes('<VERDICTS_FILE> = '));
    const verd = /<VERDICTS_FILE> = (.+)\r?\n/.exec(prompt)[1].trim(), tag = path.basename(verd, '.json');
    const n = (calls[tag] = (calls[tag] ?? 0) + 1), b = scripts[tag]?.[n - 1] ?? 'good';
    if (b === 'token') return { status: 3, stdout: '', stderr: 'REFUSED' };
    if (b === 'usage') return { status: 1, stdout: '', stderr: 'usage limit reached' };
    if (b === 'good') fs.writeFileSync(verd, JSON.stringify({ [`${tag}1#1`]: OK, [`${tag}1#2`]: OK }));
    if (b === 'partial') fs.writeFileSync(verd, JSON.stringify({ [`${tag}1#1`]: OK }));
    return { status: 0, stdout: '{}', stderr: '' };
  };
  fn.calls = calls;
  return fn;
}
const run = (root, scripts, extra = {}) => { const spawn = fakeSpawn(scripts); const log = []; return gradeAll({ root, spawn, sleep: async () => {}, log: (m) => log.push(m), ...extra }).then((r) => ({ r, spawn, log })); };

test('graders run one at a time in order; valid verdicts are kept; a rerun skips them', async () => {
  const root = setup(['a1', 'b2', 'c3']);
  const { r, spawn } = await run(root, {});
  assert.equal(r.status, 'DONE'); assert.deepEqual(spawn.calls, { a1: 1, b2: 1, c3: 1 });
  const again = await run(root, {});
  assert.deepEqual(again.r.skipped, ['a1', 'b2', 'c3']); assert.deepEqual(again.spawn.calls, {});
});
test('a malformed / partial verdicts file is moved aside and the packet is re-run ONCE with a fresh grader', async () => {
  const root = setup(['a1', 'b2']);
  const { r, spawn } = await run(root, { a1: ['partial', 'good'] });
  assert.equal(spawn.calls.a1, 2); assert.deepEqual(r.failed, []);
  assert.ok(fs.existsSync(path.join(root, 'grade', 'verdicts-bad', 'a1.a1.json')));
  assert.ok(fs.existsSync(path.join(root, 'grade', 'grading', 'a1-a2')));      // a fresh cwd per attempt
});
test('a second bad output = packet FAILED, listed in grade/failed.json, and never a third try', async () => {
  const root = setup(['a1']);
  const { r, spawn } = await run(root, { a1: ['partial', 'none', 'good'] });
  assert.equal(spawn.calls.a1, 2); assert.deepEqual(r.failed.map((f) => f.tag), ['a1']);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, 'grade', 'failed.json'), 'utf8')).map((f) => f.tag), ['a1']);
});
test('a usage-limit error waits and retries the same packet (not counted as bad output); more than 3 stops grading', async () => {
  const root = setup(['a1', 'b2']);
  const ok = await run(root, { a1: ['usage', 'good'] });
  assert.equal(ok.r.status, 'DONE'); assert.equal(ok.spawn.calls.a1, 2);
  const root2 = setup(['a1', 'b2']);
  const stop = await run(root2, { a1: ['usage', 'usage', 'usage', 'usage'] });
  assert.equal(stop.r.status, 'STOPPED'); assert.equal(stop.r.reason, 'usage-limit'); assert.ok(fs.existsSync(path.join(root2, 'grade', 'stopped.json')));
});
test('a missing grader token stops everything (no fallback to the interactive login)', async () => {
  const root = setup(['a1', 'b2']);
  const { r } = await run(root, { a1: ['token'] });
  assert.equal(r.status, 'STOPPED'); assert.equal(r.reason, 'token-missing');
});
test('buildArgs: frozen flags; the grader may read only the frozen prompt and its own packet, write only its own verdicts', () => {
  const a = buildArgs({ tag: 'abc123', exportDir: 'C:\\x\\export', verdictsDir: 'C:\\x\\verdicts' });
  assert.ok(a.includes('claude-opus-5-5')); assert.equal(a[a.indexOf('--setting-sources') + 1], 'project,local'); assert.ok(a.includes('--strict-mcp-config'));
  const allowed = a.slice(a.indexOf('--allowed-tools') + 1);
  assert.equal(allowed.length, 4); assert.ok(allowed.some((x) => /pairs\.abc123\.json/.test(x))); assert.ok(!a.join(' ').includes('lv-1205-key'));
  assert.match(a[1], /do NOT dispatch subagents/);
});
