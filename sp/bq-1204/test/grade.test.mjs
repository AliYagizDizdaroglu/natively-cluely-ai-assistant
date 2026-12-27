import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { gradeAll, buildArgs, isUsageError } from '../grade/run-graders.mjs';

const tmp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'bqg-')); fs.mkdirSync(path.join(d, 'grade', 'export'), { recursive: true }); fs.mkdirSync(path.join(d, 'grade', 'verdicts'), { recursive: true }); return d; };
const mkSpawn = (script, calls) => (exe, args, opts) => {
  calls.push({ args, cwd: opts.cwd, active: calls.active = (calls.active ?? 0) + 1 }); const tag = args[args.indexOf('-p') + 1].match(/pairs\.([0-9a-f]{6})\.json/)[1];
  const r = script(tag, calls.filter((c) => c.tag === tag || true).length, args); calls.active--; calls.at(-1).tag = tag; return r;
};
const ok = (d, tag) => { fs.writeFileSync(path.join(d, 'grade', 'verdicts', `${tag}.json`), '{}'); return { status: 0, stdout: JSON.stringify({ is_error: false, result: 'ok' }), stderr: '' }; };

test('grader args are the frozen flags of qsmall-1204 run-graders.cjs; prompt names only this tag', () => {
  const a = buildArgs({ tag: 'abc123', exportDir: 'E:\\x\\export', verdictsDir: 'E:\\x\\verdicts', grader: 'G:\\p.md' });
  const s = a.join('\u0001');
  for (const f of ['--model', 'claude-opus-5-5', '--output-format', 'json', '--permission-mode', 'dontAsk', '--tools', 'Read,Write,Edit', '--strict-mcp-config', '--setting-sources', 'project,local', '--allowed-tools']) assert.ok(a.includes(f), f);
  assert.ok(a[a.indexOf('-p') + 1].includes('interview60.judge.pairs.abc123.json')); assert.ok(a[a.indexOf('-p') + 1].includes('Do NOT dispatch subagents') || a[a.indexOf('-p') + 1].includes('do NOT dispatch subagents'));
  assert.ok(!/bonsai|qwen/i.test(s));
});
test('one grader at a time, in order.json order, fresh cwd per attempt, skip tags that already have verdicts', async () => {
  const d = tmp(); fs.writeFileSync(path.join(d, 'grade', 'order.json'), JSON.stringify(['aaaaaa', 'bbbbbb', 'cccccc']));
  fs.writeFileSync(path.join(d, 'grade', 'verdicts', 'bbbbbb.json'), '{}');
  const calls = []; const spawn = mkSpawn((tag) => ok(d, tag), calls);
  const r = await gradeAll({ root: d, spawn, sleep: async () => {}, exe: 'node', wrapper: 'w.cjs', grader: 'g.md' });
  assert.deepEqual(calls.map((c) => c.tag), ['aaaaaa', 'cccccc']); assert.ok(calls.every((c) => c.active === 1)); assert.equal(new Set(calls.map((c) => c.cwd)).size, 2);
  assert.equal(r.status, 'DONE'); assert.deepEqual(r.skipped, ['bbbbbb']);
});
test('usage / rate-limit error: wait 30 min and retry, at most 3 retries per file, then stop and leave the rest', async () => {
  const d = tmp(); fs.writeFileSync(path.join(d, 'grade', 'order.json'), JSON.stringify(['aaaaaa', 'bbbbbb']));
  const calls = [], waits = []; const spawn = mkSpawn(() => ({ status: 1, stdout: JSON.stringify({ is_error: true, result: 'Claude usage limit reached' }), stderr: '' }), calls);
  const r = await gradeAll({ root: d, spawn, sleep: async (ms) => { waits.push(ms); }, exe: 'node', wrapper: 'w.cjs', grader: 'g.md' });
  assert.equal(calls.length, 4); assert.deepEqual(waits, [30 * 60000, 30 * 60000, 30 * 60000]);
  assert.equal(r.status, 'STOPPED'); assert.deepEqual(r.left, ['aaaaaa', 'bbbbbb']);
  assert.ok(fs.existsSync(path.join(d, 'grade', 'stopped.json'))); assert.equal(new Set(calls.map((c) => c.cwd)).size, 4);
});
test('a rate limit that clears on retry continues with the next file', async () => {
  const d = tmp(); fs.writeFileSync(path.join(d, 'grade', 'order.json'), JSON.stringify(['aaaaaa', 'bbbbbb']));
  const calls = []; let n = 0; const spawn = mkSpawn((tag) => (n++ === 0 ? { status: 1, stdout: '', stderr: '429 rate limit' } : ok(d, tag)), calls);
  const r = await gradeAll({ root: d, spawn, sleep: async () => {}, exe: 'node', wrapper: 'w.cjs', grader: 'g.md' });
  assert.equal(r.status, 'DONE'); assert.equal(calls.length, 3);
});
test('missing grader token (exit 3) stops at once; an ordinary failure is recorded and the next file proceeds', async () => {
  const d = tmp(); fs.writeFileSync(path.join(d, 'grade', 'order.json'), JSON.stringify(['aaaaaa', 'bbbbbb']));
  const c1 = []; const r1 = await gradeAll({ root: d, spawn: mkSpawn(() => ({ status: 3, stdout: '', stderr: 'REFUSED' }), c1), sleep: async () => {}, exe: 'node', wrapper: 'w', grader: 'g' });
  assert.equal(r1.status, 'STOPPED'); assert.equal(r1.reason, 'token-missing'); assert.equal(c1.length, 1);
  const d2 = tmp(); fs.writeFileSync(path.join(d2, 'grade', 'order.json'), JSON.stringify(['aaaaaa', 'bbbbbb']));
  const c2 = []; const r2 = await gradeAll({ root: d2, spawn: mkSpawn((tag) => (tag === 'aaaaaa' ? { status: 1, stdout: 'boom', stderr: '' } : ok(d2, tag)), c2), sleep: async () => {}, exe: 'node', wrapper: 'w', grader: 'g' });
  assert.equal(r2.status, 'DONE'); assert.deepEqual(r2.failed, ['aaaaaa']); assert.equal(c2.length, 2);
});
test('usage-error classifier', () => {
  for (const s of ['usage limit reached', '429 Too Many Requests', 'rate_limit_error', 'Overloaded', '5-hour limit']) assert.equal(isUsageError(s), true, s);
  assert.equal(isUsageError('ok done'), false);
});
