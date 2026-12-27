import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { bonsaiOnGpu } from '../lib/real-helpers.mjs';
const HERE = path.dirname(fileURLToPath(import.meta.url));
// The REAL llama-server b12854 log from the 2026-12-05 01:37 night (default verbosity: no "offloaded N/N layers" line).
const realLog = fs.readFileSync(path.join(HERE, '..', 'abort1', 'out', 'llama-2.log'), 'utf8');
test('real b12854 log has no offload line, so a memory rise of ~the model size must count as on-GPU', () => {
  assert.equal(bonsaiOnGpu({ logText: realLog, memBeforeMB: 710, memAfterMB: 9400, fileMB: 7273 }).ok, true);
});
test('a small memory rise (model mostly on CPU) is NOT on-GPU', () => {
  assert.equal(bonsaiOnGpu({ logText: realLog, memBeforeMB: 710, memAfterMB: 2900, fileMB: 7273 }).ok, false);
});
test('an explicit offload line still decides when present', () => {
  assert.equal(bonsaiOnGpu({ logText: 'offloaded 65/65 layers to GPU', memBeforeMB: 0, memAfterMB: 0, fileMB: 7273 }).ok, true);
  assert.equal(bonsaiOnGpu({ logText: 'offloaded 40/65 layers to GPU', memBeforeMB: 710, memAfterMB: 9400, fileMB: 7273 }).ok, false);
});
test('unreadable memory is NOT on-GPU', () => {
  assert.equal(bonsaiOnGpu({ logText: realLog, memBeforeMB: NaN, memAfterMB: 9400, fileMB: 7273 }).ok, false);
});
