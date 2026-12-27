// S5 b: the two new codes of live4-router/launch/machine-gate.ts3.mjs. Fixtures, plus one live read of each new reading.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const LAUNCH = path.resolve(import.meta.dirname, '../../live4-router/launch');
const GATE = process.env.GATE_UNDER_TEST || path.join(LAUNCH, 'machine-gate.ts3.mjs');
const quiet = { procs: ['NVIDIA Broadcast.exe'], vramMiB: 100, listeners: [], ollama: [], peak: 0 };
const fit = { commitUsedMB: 30000, commitLimitMB: 80000 };
function gate(fx, extra = []) {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-')), f = path.join(d, 'fx.json');
    fs.writeFileSync(f, JSON.stringify(fx));
    const r = spawnSync(process.execPath, [GATE, '--fixture', f, ...extra], { encoding: 'utf8' });
    fs.rmSync(d, { recursive: true, force: true });
    return r;
}
test('31: commit the app would refuse Qwen4 on', () => {
    // 90 % of 80000 = 72000; the app refuses when used + 16400 is above it, so 55600 still fits and 55601 does not.
    assert.equal(gate({ ...quiet, commit: { commitUsedMB: 55600, commitLimitMB: 80000 }, priority: 0 }).status, 0);
    const r = gate({ ...quiet, commit: { commitUsedMB: 55601, commitLimitMB: 80000 }, priority: 0 });
    assert.equal(r.status, 31);
    assert.match(r.stdout, /GATE FAIL 31 /);
});
test('31: an unreadable commit reading is 27, not a pass', () => {
    assert.equal(gate({ ...quiet, commit: { commitUsedMB: null, commitLimitMB: 80000 }, priority: 0 }).status, 27);
});
test('32: a task at priority 7 runs below normal', () => {
    assert.equal(gate({ ...quiet, commit: fit, priority: 0 }).status, 0);
    const r = gate({ ...quiet, commit: fit, priority: os.constants.priority.PRIORITY_BELOW_NORMAL });
    assert.equal(r.status, 32);
    assert.match(r.stdout, /GATE FAIL 32 /);
});
test('--skip turns both off; an older fixture without the readings is skipped, not passed', () => {
    const bad = { ...quiet, commit: { commitUsedMB: 79000, commitLimitMB: 80000 }, priority: 10 };
    assert.equal(gate(bad, ['--skip', '31,32']).status, 0);
    const old = gate(quiet);
    assert.equal(old.status, 0);
    assert.match(old.stdout, /GATE SKIP 31 /);
    assert.doesNotMatch(old.stdout, /GATE PASS 3[12] /);
});
test('the numbers are the app\'s own (llamaServer.ts)', () => {
    const app = fs.readFileSync('C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/llm/llamaServer.ts', 'utf8');
    const src = fs.readFileSync(GATE, 'utf8');
    const num = (s, n) => Number(new RegExp(`${n} = ([0-9_.]+)`).exec(s)[1].replaceAll('_', ''));
    for (const n of ['LLAMA_COMMIT_MB', 'LLAMA_COMMIT_CEILING']) assert.equal(num(src, n), num(app, n), n);
    const ps = /COMMIT_PS = '(.+)';/.exec(app)[1];
    assert.ok(src.includes(ps), 'same reading');
});
test('live: the reading is taken, and a real below-normal start gives 32', () => {
    const args = [GATE, '--no-audio', '--allow-ollama-loaded', '--skip', '20,21,22,23,24'];
    const normal = spawnSync(process.execPath, args, { encoding: 'utf8' });
    assert.match(normal.stdout, /GATE (PASS|FAIL) 31 .*used=\d+ limit=\d+/);
    assert.match(normal.stdout, /GATE PASS 32 /);
    const low = spawnSync('cmd.exe', ['/d', '/s', '/c', `"start "" /b /wait /belownormal "${process.execPath}" "${GATE}" ${args.slice(1).join(' ')}"`], { encoding: 'utf8', windowsVerbatimArguments: true });
    assert.match(low.stdout, /GATE FAIL 32 /);
});
