import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { load, same, compare, hashOf, normal } from './overlap.mjs';

const item = (id, q, hash) => ({ set: 't', id, q, hash });

test('equal clip, equal text, content words at 0.6, one changed word', () => {
    assert.equal(same(item('a', 'one thing entirely', 'h'), item('b', 'another topic altogether', 'h')).why, 'clip');
    assert.equal(same(item('a', 'How would you shard a database?'), item('b', 'how would you SHARD a database')).why, 'text');
    assert.equal(same(item('a', 'shard replica quorum leader election'), item('b', 'replica quorum leader caching gateway')).why, 'words');   // 3 of 5
    assert.equal(same(item('a', 'shard replica quorum leader election'), item('b', 'replica quorum tracing caching gateway')), null);   // 2 of 5
    assert.equal(same(item('a', 'How would you tell that a deadlock happened?'), item('b', 'How would you tell that a livelock happened?')).why, 'text');
    assert.equal(same(item('a', 'What is a mutex?'), item('b', 'What is a semaphore?')), null);
});
test('the strongest match is reported, once per item', () => {
    const hits = compare([item('x', 'shard replica quorum leader')], [item('w', 'shard replica quorum gateway'), item('t', 'shard replica quorum leader')]);
    assert.deepEqual(hits.map((h) => [h.id, h.with, h.why]), [['x', 't:t', 'text']]);
});
test('the clip hash is of the samples, not of the header', () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ov-'));
    const wav = (fmtLen) => { const b = Buffer.alloc(20 + fmtLen + 8 + 4); b.write('RIFF', 0); b.write('WAVEfmt ', 8); b.writeUInt32LE(fmtLen, 16); b.write('data', 20 + fmtLen); b.writeUInt32LE(4, 24 + fmtLen); b.writeUInt32LE(0x01020304, 28 + fmtLen); return b; };
    fs.writeFileSync(path.join(d, 'a.wav'), wav(16)); fs.writeFileSync(path.join(d, 'b.wav'), wav(18));
    assert.equal(hashOf(path.join(d, 'a.wav')), hashOf(path.join(d, 'b.wav')));
});
test('known-bad: holdout40 against stress60 is exactly 30 of 45', () => {
    const r = spawnSync(process.execPath, [path.join(import.meta.dirname, 'overlap.mjs'), 'holdout40', '--against', 'stress60'], { encoding: 'utf8' });
    assert.equal(r.status, 1);
    assert.match(r.stdout, /^30 of 45 items overlap/m);
});
test('known-bad: one word changed in each copied question is still refused', async () => {
    const h = await load('holdout40'), s = await load('stress60');
    const copies = h.filter((a) => s.some((b) => normal(a.q) === normal(b.q)));
    assert.equal(copies.length, 30);
    // A copy under 6 words is left out: with its one subject word changed, "What is X?" is another question.
    const long = copies.filter((a) => normal(a.q).split(' ').length >= 6);
    assert.equal(long.length, 27);   // of the 30
    for (const a of long) {
        const words = a.q.split(' ');
        const k = words.reduce((best, w, i) => (w.length > words[best].length ? i : best), 0);   // the longest word, a content word
        words[k] = 'zebra';
        assert.ok(s.some((b) => same({ q: words.join(' ') }, b)), a.id);
    }
});
test('prints ids and numbers only; a new question passes', () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ov-'));
    fs.writeFileSync(path.join(d, 'roster.json'), JSON.stringify([{ id: 'N1', q: 'Which zebra telescopes juggle marmalade?' }]));
    const ok = spawnSync(process.execPath, [path.join(import.meta.dirname, 'overlap.mjs'), d], { encoding: 'utf8' });
    assert.equal(ok.status, 0, ok.stdout);
    assert.doesNotMatch(ok.stdout, /zebra|marmalade/i);
    fs.writeFileSync(path.join(d, 'roster.json'), '[{"id":"N1","q":"zebra');
    const bad = spawnSync(process.execPath, [path.join(import.meta.dirname, 'overlap.mjs'), d], { encoding: 'utf8' });
    assert.equal(bad.status, 2);
    assert.doesNotMatch(bad.stdout + bad.stderr, /zebra/);
});
