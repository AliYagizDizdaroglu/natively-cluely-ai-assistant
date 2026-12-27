// Vision fix round (REVIEW-vision.md B1-B7 + should-fix): every test here was run on the pre-fix code first and failed there.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { toAppJpeg, loadSharp, convertAll } from '../lib/vision-image.mjs';
import { namesProblem, summarizeVision, NAME_DECOYS, calibrateNames, visionWindow, msUntilLocal } from '../lib/vision-core.mjs';
import { runVision } from '../lib/vision-run.mjs';
import { fakeEnv } from '../lib/vision-fake.mjs';
import { runProblem } from '../lib/coding.mjs';
import { runOllamaCheck } from '../ollama-bonsai-check.mjs';
import { runChain, runStepTree } from '../chain.mjs';

const P = JSON.parse(fs.readFileSync(new URL('../coding/problems.json', import.meta.url), 'utf8')).problems;
const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'bqvf-'));

// ---- B1 ----------------------------------------------------------------------------------------------------------------
test('B1: the app\'s transform (LLMHelper.ts:958-965): fit inside 1280x1280, no enlargement, JPEG q80, data:image/jpeg', async () => {
  const sharp = loadSharp(MAIN);
  const png = (w, h) => sharp({ create: { width: w, height: h, channels: 3, background: '#1e1e1e' } }).png().toBuffer();
  for (const [w, h, ew, eh] of [[2560, 1440, 1280, 720], [1920, 1080, 1280, 720], [800, 600, 800, 600]]) {
    const r = await toAppJpeg(await png(w, h), sharp);
    assert.ok(r.dataUri.startsWith('data:image/jpeg;base64,')); assert.deepEqual([r.width, r.height], [ew, eh], `${w}x${h}`);
    const buf = Buffer.from(r.dataUri.split(',')[1], 'base64'); assert.equal(buf[0], 0xff); assert.equal(buf[1], 0xd8);
    const meta = await sharp(buf).metadata(); assert.equal(meta.format, 'jpeg'); assert.deepEqual([meta.width, meta.height], [ew, eh]);
  }
});
test('B1: convertAll writes vision/img-app/<id>.jpg for every PNG and records the sizes', async () => {
  const sharp = loadSharp(MAIN), d = tmp(); fs.mkdirSync(path.join(d, 'img'));
  for (const [id, w, h] of [['a', 1920, 1080], ['b', 2560, 1440]]) fs.writeFileSync(path.join(d, 'img', `${id}.png`), await sharp({ create: { width: w, height: h, channels: 3, background: '#222' } }).png().toBuffer());
  const rows = await convertAll({ imgDir: path.join(d, 'img'), outDir: path.join(d, 'img-app'), sharp, ids: ['a', 'b'] });
  assert.deepEqual(rows.map((r) => [r.id, r.width, r.height]), [['a', 1280, 720], ['b', 1280, 720]]); assert.ok(rows.every((r) => r.bytes > 0 && r.srcBytes > 0)); assert.ok(fs.existsSync(path.join(d, 'img-app', 'sizes.json')));
});

// ---- B2 / B3 / S1 / S2 / S5 ------------------------------------------------------------------------------------------------
test('B2: a Qwen load failure does not end the run: Bonsai still gets its 20 rows, the failed model is listed', async () => {
  const env = fakeEnv({ failLoad: (m, proj) => m === 'Q' && proj }); const r = await runVision({ env, problems: P, stopAt: env.S.t + 6 * 3600000 });
  assert.equal(r.results.filter((x) => x.model === 'B').length, 20); assert.equal(r.results.filter((x) => x.model === 'Q').length, 0);
  assert.equal(env.S.summary.status, 'DONE'); assert.deepEqual(env.S.summary.failedModels, ['Q']); assert.equal(env.S.server, null);
  assert.equal(env.S.calls.filter((c) => c === 'start-Q+mmproj').length, 1, 'no second attempt for the failed model');
});
test('B3: summary.status reflects an early stop (WoW, unverified unload), not DONE', async () => {
  const w = fakeEnv(); w.S.wow = true; await runVision({ env: w, problems: P, stopAt: w.S.t + 10 * 60000 }); assert.equal(w.S.summary.status, 'STOPPED-WOW');
  const u = fakeEnv(); let n = 0; u.gpuMemMB = () => (++n === 1 ? 600 : 20000); await runVision({ env: u, problems: P, stopAt: u.S.t + 3 * 3600000 }); assert.equal(u.S.summary.status, 'STOPPED-UNLOAD');
});
test('S1: a baseline above 3000 MB (an unloaded runner still holding VRAM) is refused, not trusted', async () => {
  const env = fakeEnv(); env.gpuMemMB = () => 9000; const r = await runVision({ env, problems: P, stopAt: env.S.t + 3 * 3600000 }); assert.equal(r.status, 'STOPPED-UNLOAD'); assert.equal(env.S.summary.status, 'STOPPED-UNLOAD');
});
test('S2: cooling that runs past stop-at never lets a request start after it', async () => {
  const env = fakeEnv(); env.gpuTempC = () => 80; const stopAt = env.S.t + 6 * 60000; await runVision({ env, problems: P, stopAt });
  assert.ok(env.S.reqAt.every((t) => t < stopAt), JSON.stringify(env.S.reqAt.map((t) => t - stopAt)));
});
test('S5: a server that dies mid-block ends that block (one error row, not ten) and counts as a load failure for the model', async () => {
  const env = fakeEnv({ chatFn: (o, S) => { if (S.server.m === 'Q') { S.server = null; return { status: 'error', errClass: 'ECONNREFUSED', ttft: null, raw: '' }; } return { status: 'ok', ttft: 500, total: 3000, raw: '```python\ngood\n```', promptTokens: 1800 }; } });
  const r = await runVision({ env, problems: P, stopAt: env.S.t + 6 * 3600000 });
  assert.equal(r.results.filter((x) => x.model === 'Q').length, 1); assert.deepEqual(env.S.summary.failedModels, ['Q']); assert.equal(r.results.filter((x) => x.model === 'B').length, 20);
});

// ---- a WRONG answer is counted incorrect, through the run, with the real assertion runner -------------------------------------
test('wrong vision answers go through the vision run and are counted INCORRECT (real runProblem, real fence handling)', async () => {
  const two = P.find((p) => p.id === 'two-sum'), kth = P.find((p) => p.id === 'kth-largest');
  const answers = {
    Q: { 'two-sum': '```python\ndef two_sum(nums, target):\n    seen = {}\n    for i, x in enumerate(nums):\n        if target - x in seen: return sorted([seen[target - x], i])\n        seen[x] = i\n```', 'kth-largest': '```py\nimport heapq\ndef find_kth_largest(nums, k):\n    return heapq.nlargest(k, nums)[-1]\n```' },
    B: { 'two-sum': '```python\ndef two_sum(nums, target):\n    return [0, 0]\n```', 'kth-largest': 'def find_kth_largest(nums, k):\n    return max(nums)   # no fence at all' },
  };
  const env = fakeEnv({ chatFn: (o, S) => ({ status: 'ok', ttft: 500, total: 3000, raw: answers[S.server.m][S.cur], finish: 'stop', thinkChars: 0, promptTokens: 1800 }) });
  env.runProblem = (x) => runProblem(x);                       // the real assertion runner
  const r = await runVision({ env, problems: [two, kth], stopAt: env.S.t + 6 * 3600000 });
  const by = (m, id) => r.results.filter((x) => x.model === m && x.problemId === id);
  assert.ok(by('Q', 'two-sum').every((x) => x.pass === true)); assert.ok(by('Q', 'kth-largest').every((x) => x.pass === true), 'a ```py fence is re-tagged and run');
  assert.ok(by('B', 'two-sum').every((x) => x.pass === false && x.reason === 'assert')); assert.ok(by('B', 'kth-largest').every((x) => x.pass === false && x.hasCode === false && x.reason === 'nofence'));
  assert.equal(env.S.summary.Q.correct, 4); assert.equal(env.S.summary.B.correct, 0);
});

// ---- B4 ----------------------------------------------------------------------------------------------------------------------
test('B4: names-the-problem is calibrated: decoys (ordinary words, another problem\'s answer) do not count; the stub name or a multi-word title does', () => {
  assert.ok(NAME_DECOYS.length >= 3);
  for (const d of NAME_DECOYS) assert.equal(namesProblem(d.text, d.id), false, `${d.id}: ${d.text.slice(0, 40)}`);
  assert.equal(namesProblem('Of course. I will use a min-heap.', 'course-schedule'), false);
  assert.equal(namesProblem('The sum of the array and the largest value matter.', 'two-sum'), false);
  assert.equal(namesProblem('Updates are frequent, so keep it simple.', 'top-k-frequent'), false);
  assert.equal(namesProblem('I will reuse the stub name.\n```python\ndef find_kth_largest(nums, k):\n    pass\n```', 'kth-largest'), true);
  assert.equal(namesProblem('This is the Course Schedule problem: detect a cycle.', 'course-schedule'), true);
  assert.equal(namesProblem('Each course may have prerequisites.', 'course-schedule'), true);
  assert.equal(namesProblem('class LRUCache:\n    pass', 'lru-cache'), true);
  const c = calibrateNames(P); assert.equal(c.decoyFalsePositives, 0); assert.equal(c.positiveHits, c.positives); assert.ok(c.decoys >= 3);
});

// ---- B5 ----------------------------------------------------------------------------------------------------------------------
function chk(over = {}) {
  const S = { t: 0, calls: [], loaded: false, createTimeout: null, wowUntil: over.wowUntil ?? 0 };
  return { S, now: () => S.t, sleep: async (ms) => { S.t += ms; }, log: () => {}, wowRunning: () => S.t < S.wowUntil, gpuMemMB: () => 800, ollamaPsEmpty: async () => !S.loaded,
    create: async (timeoutMs) => { S.calls.push('create'); S.createTimeout = timeoutMs; S.t += over.createMs ?? 60000; return over.create ?? { ok: true }; },
    chat: async () => { S.calls.push('chat'); S.loaded = true; S.t += 10000; return { ok: true, evalCount: 10, evalMs: 1000, text: 'fine words here' }; },
    ps: async () => ({ size: 1, sizeVram: 1 }), unload: async () => { S.calls.push('unload'); S.loaded = false; }, rm: async () => { S.calls.push('rm'); }, write: () => {} };
}
const MIN = 60000;
test('B5: WoW ending later than 10 min after the start SKIPS the create entirely', async () => {
  const env = chk({ wowUntil: 14.5 * MIN }); const r = await runOllamaCheck({ env, stopAt: 5 * 3600000, capMs: 15 * MIN });
  assert.equal(r.status, 'SKIPPED-LATE'); assert.ok(!env.S.calls.includes('create'));
});
test('B5: create gets its own timeout min(10 min, cap - elapsed - 3 min)', async () => {
  const early = chk(); await runOllamaCheck({ env: early, stopAt: 5 * 3600000, capMs: 15 * MIN }); assert.equal(early.S.createTimeout, 10 * MIN);
  const later = chk({ wowUntil: 8 * MIN }); await runOllamaCheck({ env: later, stopAt: 5 * 3600000, capMs: 15 * MIN }); assert.equal(later.S.createTimeout, 4 * MIN);
});
test('B5/S4: a create that timed out or failed still runs `ollama rm`; the failure status is CREATE-FAILED, not DONE', async () => {
  const t = chk({ create: { ok: false, timedOut: true, errText: 'timeout' } }); const r = await runOllamaCheck({ env: t, stopAt: 5 * 3600000, capMs: 15 * MIN });
  assert.ok(t.S.calls.includes('rm')); assert.equal(r.status, 'CREATE-FAILED'); assert.equal(r.create.timedOut, true);
  const f = chk({ create: { ok: false, errText: 'bad' } }); await runOllamaCheck({ env: f, stopAt: 5 * 3600000, capMs: 15 * MIN }); assert.ok(f.S.calls.includes('rm'));
});
test('B5: the chain kills the whole process TREE on timeout (a grandchild does not outlive the step)', async () => {
  const d = tmp(), pidFile = path.join(d, 'gc.pid');
  fs.writeFileSync(path.join(d, 'child.mjs'), `import { spawn } from 'node:child_process'; import fs from 'node:fs'; const g = spawn(process.execPath, ['-e', 'setInterval(()=>{},1000)'], { stdio: 'ignore' }); fs.writeFileSync(${JSON.stringify(pidFile)}, String(g.pid)); setInterval(()=>{},1000);`);
  const t0 = Date.now(); const exit = await runStepTree(path.join(d, 'child.mjs'), [], { timeoutMs: 2500, cwd: d });
  assert.equal(exit, -1); assert.ok(Date.now() - t0 < 15000);
  const pid = Number(fs.readFileSync(pidFile, 'utf8')); await new Promise((r) => setTimeout(r, 800));
  const alive = spawnSync('tasklist', ['/FI', `PID eq ${pid}`, '/fo', 'csv', '/nh'], { encoding: 'utf8' }).stdout.includes(`"${pid}"`);
  assert.equal(alive, false, 'grandchild still running');
});

// ---- B6 ----------------------------------------------------------------------------------------------------------------------
const rows = (model, n, ttft = 800) => Array.from({ length: n }, (_, i) => ({ model, repeat: 1 + (i >= 10), problemId: `p${i % 10}`, status: 'ok', pass: true, names: true, hasCode: true, refused: false, garbled: false, ttft, total: 4000, imageTokens: 900 }));
test('B6: a short run is marked INCOMPLETE (n of 20), never judged against the /20 bars; per-repeat numbers are reported', () => {
  const s = summarizeVision([...rows('Q', 10), ...rows('B', 10)], {}, {});
  for (const m of ['Q', 'B']) { assert.equal(s[m].complete, false); assert.equal(s[m].viable, null); assert.ok(s[m].reasons[0].startsWith('INCOMPLETE n=10/20')); assert.equal(s[m].correctRate, 1); assert.equal(s[m].perRepeat.length, 1); }
  assert.equal(s.comparison.incomplete, true); assert.equal(s.comparison.tie, undefined);
  const mixed = summarizeVision([...rows('Q', 20), ...rows('B', 12)], {}, {}); assert.equal(mixed.Q.viable, true); assert.equal(mixed.B.viable, null); assert.equal(mixed.comparison.incomplete, true);
  const full = summarizeVision([...rows('Q', 20), ...rows('B', 20)], {}, {}); assert.equal(full.Q.complete, true); assert.equal(full.comparison.tie, true); assert.equal(full.Q.perRepeat.length, 2);
});

// ---- B7 ----------------------------------------------------------------------------------------------------------------------
const at = (h, m) => new Date(2026, 11, 5, h, m);
test('B7: vision never STARTS after 08:30 local, stops at 08:40 of the SAME morning (no rollover)', () => {
  assert.equal(visionWindow(at(8, 31)).ok, false); assert.equal(visionWindow(at(9, 0)).ok, false); assert.equal(visionWindow(at(20, 0)).ok, false);
  const w = visionWindow(at(8, 0)); assert.equal(w.ok, true); assert.equal(w.stopAt.getTime(), at(8, 40).getTime()); assert.equal(visionWindow(at(3, 0)).stopAt.getTime(), at(8, 40).getTime());
});
test('B7: the night step times out at the next 08:30 (absolute), vision is skipped when the chain reaches it late', async () => {
  assert.equal(msUntilLocal(at(23, 0), 8, 30), 9.5 * 3600000); assert.equal(msUntilLocal(at(8, 29), 8, 30), 60000);
  const root = tmp(); fs.mkdirSync(path.join(root, 'vision')); fs.writeFileSync(path.join(root, 'vision', 'READY'), ''); const calls = [];
  await runChain({ root, now: () => at(8, 45), runStep: (s, a, o) => { calls.push({ s, o }); return 0; } });
  assert.deepEqual(calls.map((c) => c.s), ['ollama-bonsai-check.mjs', 'night.mjs']); assert.ok(/step=vision\.mjs skipped=late/.test(fs.readFileSync(path.join(root, 'chain.log'), 'utf8')));
  const c2 = []; const root2 = tmp(); fs.mkdirSync(path.join(root2, 'vision')); fs.writeFileSync(path.join(root2, 'vision', 'READY'), '');
  await runChain({ root: root2, now: () => at(23, 0), runStep: (s, a, o) => { c2.push({ s, o }); return 0; } }); assert.equal(c2.find((c) => c.s === 'night.mjs').o.timeoutMs, 9.5 * 3600000);
});
