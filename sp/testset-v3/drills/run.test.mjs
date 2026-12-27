// Runner: switches, fault seconds, limits. No app, no sound, no network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { TABLE, drill, build, envFor, faultSeconds } from './lib.mjs';
import { envProblems } from './drill-run.mjs';
import { ORDER, fits, groqWaitMin, parseGroq, countRequests } from './monday.mjs';

test('every drill starts on both versions, and every fault lies in the middle of its item', () => {
    for (const id of Object.keys(TABLE.drills)) {
        const d = drill(id), w = build(d);
        for (const v of [1, 2]) {
            assert.ok(envFor(id, v, w.items));
            for (const f of faultSeconds(d, v, w.items)) {
                const it = w.items.find((i) => i.id === f.item), at = f.sec - TABLE.leadSec;
                assert.ok(at > it.start && at < it.end, `${id} ${f.kind}`);
                assert.ok(!(v === 1 && f.kind === 'router-mute'), 'router-mute is Version 2 only');
            }
        }
    }
    assert.match(envFor('2', 1).NATIVELY_FAULT_DRILL, /ear-mute@/);
    assert.match(envFor('2', 2).NATIVELY_FAULT_DRILL, /router-mute@/);
});
test('the out parts and must-fire lists are the ones of the spec', () => {
    const want = { 4: ['router'], 5: ['writers'], 6: ['router'], 7: ['router', 'groq'], 9: ['router', 'ear', 'writers'], 10: ['writers'], 11: ['shots'] };
    for (const [id, parts] of Object.entries(want)) assert.deepEqual(drill(id).mustFire, parts, `drill ${id}`);
    for (const id of ['1', '2', '3', '8']) assert.equal(drill(id).mustFire, null);
});
test('a launcher made for another drill or version is refused', () => {
    const w = build(drill('6')), env = envFor('6', 2, w.items);
    assert.deepEqual(envProblems('6', 2, env, w.items), []);
    assert.deepEqual(envProblems('6', 2, { ...env, NATIVELY_QUESTION_DETECTION_MODEL: 'openai/gpt-oss-20b' }, w.items), []);
    for (const bad of [{ NATIVELY_QUESTION_DETECTION_MODEL: 'none' }, { NATIVELY_DRILL_OUT: '' }, { NATIVELY_PIPELINE: '' }, { NATIVELY_FAULT_DRILL: 'stt-mute@1' }])
        assert.equal(envProblems('6', 2, { ...env, ...bad }, w.items).length, 1, JSON.stringify(bad));
});
test('limits: 15% spare on Google, 15 of Groq with 14.4 minutes a request', () => {
    assert.equal(fits(90, 396), true);
    assert.equal(fits(90, 397), false);
    assert.equal(groqWaitMin(15), 0);
    assert.equal(groqWaitMin(14), 15);
    assert.equal(groqWaitMin(5), 144);
    assert.equal(parseGroq('openai/gpt-oss-20b 200\n  x-ratelimit-limit-requests 100\n  x-ratelimit-remaining-requests 42\n'), 42);
    assert.equal(parseGroq('openai/gpt-oss-20b 429\n  retry-after 800\n'), 0);
    assert.equal(parseGroq('fetch failed'), null);
    assert.deepEqual(countRequests('verbal hedge: front=gemini-3.5-flash-lite\nverbal hedge: back started at 2500ms\n[Main] answer source: gemini-3.5-flash-lite'), { r35: 9, r31: 1 });
});
test('Monday: drills 4, 6 and 9 come before the V1 flight, and every drill but the known-bad one is flown', () => {
    const at = (p) => ORDER.findIndex(p);
    const v1 = at((r) => r.kind === 'flight' && r.set === 'testset3' && r.version === 1);
    for (const id of ['4', '6', '9']) assert.ok(at((r) => r.id === id) < v1);
    for (const id of Object.keys(TABLE.drills).filter((x) => x !== '5k')) assert.ok(at((r) => r.id === id && r.version === 2) >= 0, id);
});

// 27 Dec: a "dry" run really started the video call (`exec` goes past a shell stub). Fake programs on PATH record any call.
test('run-drill.sh --dry prints its steps and starts no program', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ts3dry-'));
    for (const p of ['node', 'powershell', 'curl', 'tasklist', 'taskkill']) fs.writeFileSync(path.join(dir, p), `#!/bin/sh\necho ${p} >> "$(dirname "$0")/ran"\n`, { mode: 0o755 });
    const r = spawnSync('C:/Program Files/Git/bin/bash.exe', ['-c', 'PATH="$(cygpath -u "$1"):$PATH" bash run-drill.sh --dry t1 4; sleep 2', '_', dir], { cwd: import.meta.dirname, encoding: 'utf8', timeout: 60_000 });
    assert.equal(fs.existsSync(path.join(dir, 'ran')) ? fs.readFileSync(path.join(dir, 'ran'), 'utf8') : '', '');
    for (const step of ['server.mjs', 'sampler.ps1', 'register-t1.ps1', 'Start-ScheduledTask', 'drill-check.mjs']) assert.ok(r.stdout.includes(step), step);
    fs.rmSync(dir, { recursive: true, force: true });
});
