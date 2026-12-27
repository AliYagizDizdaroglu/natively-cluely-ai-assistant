// soak id list and schedule (PREREG 1.2), llama-server log counts (1.2).
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { soakIds, u1pItems, nextStart, plannedStart, shuffle } from '../soak.mjs';
import { countLog } from '../logcount.mjs';
import { STEP1, H } from '../config.mjs';

const rosters = JSON.parse(fs.readFileSync(`${H}/data/roster.json`, 'utf8'));
test('soak: 60 distinct ids; the first 20 are the q4-1209 S1 ids in S1 order; the other 40 come from the remaining 106; NAT items carry their roster', () => {
  const it = soakIds(rosters); assert.equal(it.length, 60); assert.equal(new Set(it.map((x) => x.id)).size, 60);
  assert.deepEqual(it.slice(0, 20).map((x) => x.id), 'EF04 RH19 R15 S1Q01F RE02 RH11 R02F R02 S1Q08F S2Q09F RE18 RE13 R28F R01 S2Q06F S2Q01 RE07 RE12 S2Q08F R26'.split(' '));
  for (const x of it) { assert.equal(x.mode, 'NAT'); assert.ok(rosters[x.roster].ids.includes(x.id)); }
  assert.equal(it.slice(20).some((x) => STEP1.soakTop20.includes(x.id)), false);
});
test('soak: the shuffle is seeded (12103) and deterministic: the same call gives the same 40; pinned by hash so a changed algorithm or seed is noticed', () => {
  const a = soakIds(rosters).slice(20).map((x) => x.id), b = soakIds(rosters).slice(20).map((x) => x.id); assert.deepEqual(a, b);
  const h = crypto.createHash('sha256').update(a.join(',')).digest('hex').slice(0, 16); assert.equal(h, SOAK_HASH);
  assert.notDeepEqual(shuffle([1, 2, 3, 4, 5, 6, 7, 8], 12103), shuffle([1, 2, 3, 4, 5, 6, 7, 8], 12104)); assert.equal(STEP1.extraSeed, 12103);
});
const SOAK_HASH = 'd919876ca0ad6c3d';
test('soak: U1-P is the same list from the top, 24 requests', () => { const it = soakIds(rosters); assert.deepEqual(u1pItems(it), it.slice(0, 24)); assert.equal(u1pItems(it).length, STEP1.holdN); });
test('soak: refuses when the roster does not have 106 remaining ids or an S1 id is missing', () => {
  const bad = structuredClone(rosters); bad.b1.ids = bad.b1.ids.filter((x) => x !== 'EF04'); assert.throws(() => soakIds(bad), /REFUSED/);
  const short = structuredClone(rosters); short.s50m.ids.pop(); assert.throws(() => soakIds(short), /remaining roster ids/);
  const dup = structuredClone(rosters); dup.s50m.ids.push(dup.b1.ids[0]); assert.throws(() => soakIds(dup), /two rosters/);
});
test('schedule: one request START every 20 s from t0; a request that is still running delays the next one, and that is flagged', () => {
  assert.equal(plannedStart(1000, 3), 1000 + 60000);
  assert.deepEqual(nextStart({ t0: 0, i: 1, now: 5000 }), { at: 20000, delayed: false }); assert.deepEqual(nextStart({ t0: 0, i: 1, now: 20000 }), { at: 20000, delayed: false }); assert.deepEqual(nextStart({ t0: 0, i: 1, now: 26500 }), { at: 26500, delayed: true });
});
test('log counts: host allocation lines = failed to allocate / out of memory NOT mentioning CUDA, cuda, VRAM or device; VRAM lines = cudaMalloc, CUDA error, and the same phrases WITH CUDA/VRAM/device', () => {
  const log = ['llama_model_load: failed to allocate 14000 MiB buffer', 'ggml: out of memory', 'alloc: failed to allocate CUDA0 buffer of size 123', 'CUDA error: out of memory', 'cudaMalloc failed: out of memory', 'ggml_backend_cuda: device 0 out of memory', 'srv ready', 'VRAM out of memory'].join('\n');
  assert.deepEqual(countLog(log), { hostAlloc: 2, vramLines: 5 });
  assert.deepEqual(countLog(''), { hostAlloc: 0, vramLines: 0 }); assert.deepEqual(countLog(undefined), { hostAlloc: 0, vramLines: 0 });
  assert.deepEqual(countLog('Out Of Memory in the host heap'), { hostAlloc: 1, vramLines: 0 });
  assert.deepEqual(countLog('load_tensors: offloaded 49/49 layers to GPU\nslot launch_slot_: id 0'), { hostAlloc: 0, vramLines: 0 });
});
