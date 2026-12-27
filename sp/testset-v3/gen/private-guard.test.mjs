import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync, execFileSync } from 'node:child_process';

const GUARD = process.env.GUARD_UNDER_TEST || path.join(import.meta.dirname, 'private-guard.mjs');
const PHRASES = Array.from({ length: 8 }, (_, i) => `invented phrase number ${i} about zebras`);
function fixture() {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'guard-'));
    const repo = path.join(d, 'repo'), lab = path.join(d, 'lab'), guard = path.join(d, 'guard.txt');
    fs.mkdirSync(repo); fs.mkdirSync(path.join(lab, 'sub'), { recursive: true });
    fs.writeFileSync(guard, PHRASES.join('\n'));
    const git = (...a) => execFileSync('git', ['-C', repo, ...a], { stdio: 'pipe' });
    git('init', '-q'); git('config', 'user.email', 't@t'); git('config', 'user.name', 't');
    fs.writeFileSync(path.join(repo, 'a.txt'), 'clean\n'); git('add', 'a.txt'); git('commit', '-qm', 'one'); git('branch', 'lab-backup');
    fs.writeFileSync(path.join(lab, 'clean.md'), 'nothing here\n');
    const run = () => spawnSync(process.execPath, [GUARD, '--guard', guard, '--repo', repo, '--lab', lab, '--branch', 'lab-backup'], { encoding: 'utf8' });
    return { repo, lab, guard, git, run };
}
const clean = (r) => assert.doesNotMatch(r.stdout + r.stderr, /zebras/i);

test('clean is 0', () => {
    const f = fixture(), r = f.run();
    assert.equal(r.status, 0, r.stdout);
    assert.match(r.stdout, /0 found/);
});
test('planted in a tracked file', () => {
    const f = fixture();
    fs.appendFileSync(path.join(f.repo, 'a.txt'), `x ${PHRASES[2].toUpperCase()} y\n`);
    const r = f.run();
    assert.equal(r.status, 1); assert.match(r.stdout, /tracked: .*a\.txt/); clean(r);
});
test('staged but removed from the working copy', () => {
    const f = fixture();
    fs.writeFileSync(path.join(f.repo, 'b.txt'), PHRASES[3]); f.git('add', 'b.txt'); fs.writeFileSync(path.join(f.repo, 'b.txt'), 'clean');
    const r = f.run();
    assert.equal(r.status, 1); assert.match(r.stdout, /staged: .*b\.txt/); clean(r);
});
test('only on the lab-backup branch', () => {
    const f = fixture();
    f.git('checkout', '-q', 'lab-backup'); fs.writeFileSync(path.join(f.repo, 'c.txt'), PHRASES[4]); f.git('add', 'c.txt'); f.git('commit', '-qm', 'two'); f.git('checkout', '-q', '-');
    const r = f.run();
    assert.equal(r.status, 1); assert.match(r.stdout, /branch: .*c\.txt/); clean(r);
});
test('in the lab: across a line break, as JSON text, and in a UTF-16 log', () => {
    const f = fixture(), [a, b] = [PHRASES[0], PHRASES[1]];
    fs.writeFileSync(path.join(f.lab, 'sub', 'wrapped.md'), a.replace(' number ', '\n number '));
    fs.writeFileSync(path.join(f.lab, 'log.json'), JSON.stringify({ x: b.replace(' about ', '\nabout ') }));
    fs.writeFileSync(path.join(f.lab, 'ps.log'), Buffer.from(`﻿${PHRASES[5]}`, 'utf16le'));
    const r = f.run();
    assert.equal(r.status, 1);
    for (const n of ['wrapped.md', 'log.json', 'ps.log']) assert.ok(r.stdout.includes(n), n);
    clean(r);
});
test('a browser profile in the lab is skipped and counted', () => {
    const f = fixture(), p = path.join(f.lab, 'profile');
    fs.mkdirSync(p); fs.writeFileSync(path.join(p, 'Local State'), '{}'); fs.writeFileSync(path.join(p, 'x.ldb'), PHRASES[0]);
    const r = f.run();
    assert.equal(r.status, 0, r.stdout); assert.match(r.stdout, /1 browser profiles skipped/);
});
test('what cannot be checked is 2, not clean', () => {
    const f = fixture();
    fs.writeFileSync(f.guard, PHRASES.slice(0, 7).join('\n'));
    assert.equal(f.run().status, 2);
    fs.rmSync(f.guard);
    assert.equal(f.run().status, 2);
    fs.writeFileSync(f.guard, PHRASES.join('\n')); f.git('branch', '-D', 'lab-backup');
    assert.equal(f.run().status, 2);
});
