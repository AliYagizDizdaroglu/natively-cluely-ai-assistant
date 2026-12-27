import test from 'node:test';
import assert from 'node:assert/strict';
import { runOllamaCheck, GENERIC_PROMPTS } from '../ollama-bonsai-check.mjs';

function mk(over = {}) {
  const S = { t: 0, calls: [], loaded: false, wow: false, written: null, lines: [] };
  const env = { S, now: () => S.t, sleep: async (ms) => { S.t += ms; }, log: (l) => S.lines.push(l), wowRunning: () => S.wow, gpuMemMB: () => over.mem ?? 800,
    ollamaPsEmpty: async () => !S.loaded,
    create: async () => { S.calls.push('create'); S.t += (over.createMs ?? 60000); return over.createFail ? { ok: false, errText: 'Error: unsupported architecture ternary' } : { ok: true }; },
    chat: async (prompt) => { S.calls.push('chat'); S.loaded = true; S.t += (over.chatMs ?? 20000); if (over.chatThrows) throw new Error('timeout'); return { ok: true, evalCount: 40, evalMs: 2000, text: over.garbage ? '#### 12 ## 34 @@ 56 !!' : 'A hash map stores key value pairs and finds them quickly.', sizeVram: 9e9, size: 9e9 }; },
    ps: async () => ({ size: 9e9, sizeVram: 9e9 }),
    unload: async () => { S.calls.push('unload'); S.loaded = false; },
    rm: async () => { S.calls.push('rm'); },
    write: (j) => { S.written = j; } };
  return env;
}
const run = (env, over = {}) => runOllamaCheck({ env, stopAt: over.stopAt ?? 3600000 * 5, capMs: 15 * 60000 });

test('three own generic prompts (not captured prompts); success path: create, 3 chats, unload verified, rm, numbers recorded', async () => {
  assert.equal(GENERIC_PROMPTS.length, 3);
  const env = mk(); const r = await run(env);
  assert.deepEqual(env.S.calls, ['create', 'chat', 'chat', 'chat', 'unload', 'rm']);
  assert.equal(r.create.ok, true); assert.equal(r.prompts.length, 3); assert.equal(r.prompts[0].tokPerS, 20); assert.equal(r.prompts[0].garbage, false); assert.equal(r.sizeVramMB, Math.round(9e9 / 1048576));
  assert.equal(env.S.loaded, false); assert.equal(r.unloadVerified, true); assert.equal(r.removed, true); assert.ok(env.S.written);
  assert.ok(!JSON.stringify(r).includes('hash map stores'));                      // answers are not stored, only numbers
});
test('create failure: the error text is recorded, no chat, nothing to remove, nothing loaded', async () => {
  const env = mk({ createFail: true }); const r = await run(env);
  assert.deepEqual(env.S.calls, ['create', 'rm']); assert.equal(r.create.ok, false); assert.match(r.create.errText, /unsupported architecture/); assert.equal(r.prompts.length, 0);
});
test('garbage (letter share < 0.70) is flagged per prompt', async () => { const r = await run(mk({ garbage: true })); assert.ok(r.prompts.every((p) => p.garbage === true)); });
test('a chat timeout/exception is recorded, and the model is still unloaded and the copy removed (never ends loaded)', async () => {
  const env = mk({ chatThrows: true }); const r = await run(env);
  assert.ok(env.S.calls.includes('unload') && env.S.calls.includes('rm')); assert.equal(env.S.loaded, false); assert.equal(r.prompts[0].ok, false);
});
test('WoW: waits until stop-at then exits without creating anything; GPU busy refuses', async () => {
  const w = mk(); w.S.wow = true; const r = await run(w, { stopAt: 10 * 60000 }); assert.equal(r.status, 'STOPPED-WOW'); assert.deepEqual(w.S.calls, []);
  const b = mk({ mem: 12000 }); const rb = await run(b); assert.equal(rb.status, 'STOPPED-GPU-BUSY'); assert.deepEqual(b.S.calls, []);
});
test('15 minute cap: prompts that would start after the cap are skipped; cleanup still runs', async () => {
  const env = mk({ createMs: 10 * 60000, chatMs: 3 * 60000 }); const r = await run(env);
  assert.ok(r.prompts.length < 3); assert.ok(env.S.calls.includes('rm') && env.S.calls.includes('unload')); assert.equal(r.capHit, true);
});
