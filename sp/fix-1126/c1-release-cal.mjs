// C1 calibration (review F7), run: node c1-release-cal.mjs <path to interview60.run.mjs>
// Part 1: the curl call appStop makes, against a local HTTP server (ok + body) and a closed port (failed, no throw).
// Part 2 (F2): the source gates the release: appStop(releaseQwen = true), the opening auto() call passes false, the 'exit' listener
// calls appStop() with no argument (the exit code must not reach the parameter), and app:stop calls it bare. Part 2 is also run
// against a deliberately broken copy (opening call back to appStop()) and must report BAD there.
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';

const run = (port) => { try { execFileSync('curl.exe', ['-sS', '-f', '--max-time', '5', '-X', 'POST', '-H', 'Content-Type: application/json', '--data-binary', JSON.stringify({ model: 'm:1', keep_alive: 0 }), `http://127.0.0.1:${port}/api/generate`], { timeout: 5000, stdio: 'pipe' }); return 'ok'; } catch { return 'failed'; } };
if (process.argv[2] === '--child') { console.log('child:', run(process.argv[3])); process.exit(0); }

const gate = (src) => {
    const bad = [];
    if (!/function appStop\(opts\)/.test(src)) bad.push('signature');
    // fix-1130: the fallback is ON unless "0", so the harness releases unless "0"
    if (!/if \(opts\?\.releaseQwen !== false && process\.env\.NATIVELY_QWEN_FALLBACK\?\.trim\(\) !== '0'\)/.test(src)) bad.push('release gate');
    if (!/async function auto\([^)]*\) \{\s*appStop\(\{ releaseQwen: false \}\);/.test(src)) bad.push('opening call does not pass releaseQwen:false');
    if (!src.includes("process.on('exit', appStop);")) bad.push('exit listener (the launchers findstr this exact text)');
    if (!/cmd === 'app:stop'\) appStop\(\);/.test(src)) bad.push('app:stop');
    return bad;
};
const file = process.argv[2];
const src = fs.readFileSync(file, 'utf8');
console.log('source gate (real file):', gate(src).length ? 'BAD ' + gate(src).join(', ') : 'ok');
console.log('source gate (broken copy, opening call appStop()):', gate(src.replace('appStop({ releaseQwen: false });', 'appStop();')).length ? 'BAD (expected) ' + gate(src.replace('appStop({ releaseQwen: false });', 'appStop();')).join(', ') : 'ok (UNEXPECTED)');

let got = '';
const srv = http.createServer((q, r) => { q.on('data', (d) => got += d); q.on('end', () => r.end('{}')); }).listen(0, '127.0.0.1', () => {
    const c = spawn(process.execPath, [process.argv[1], '--child', String(srv.address().port)], { stdio: 'inherit' });
    c.on('exit', () => { console.log('server got:', got); console.log('closed port:', run(1)); srv.close(); });
});
