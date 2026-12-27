// cal-shadow-moves.mjs: runs the shadow-file lines of a GENERATED launcher (extracted from the .cmd bytes, not re-typed) in a temp folder under cmd.exe.
//   node cal-shadow-moves.mjs <launch-b1-flight.cmd|launch-b1-smoke.cmd> <kind>
// Scenarios: A stale file before + a new one after; B nothing before, a new one after; C nothing at all; D stale target from an OLDER run and no new file (must say "no shadow file");
// E no runs folder, stale file present (the move cannot succeed: exit 14 and the stale file stays); F mutant: the post block without its HAIKU_HAS guards reports the older target as this run.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const [, , cmdFile, kind] = process.argv;
const lines = fs.readFileSync(cmdFile, 'latin1').split(/\r?\n/);
const slice = (from, to) => { const a = lines.findIndex((l) => l.startsWith(from)); const b = lines.findIndex((l, i) => i >= a && l.startsWith(to)); if (a < 0 || b < 0) throw new Error(`missing ${from} / ${to}`); return lines.slice(a, b + 1); };
const pre = slice('set HAIKU_PRE=0', 'if "%HAIKU_PRE%"=="1" echo');
const post = slice('set HAIKU_HAS=0', 'if "%HAIKU_HAS%"=="2" echo');
const RUNS = 'electron\\test\\golden\\interview60.runs';
let bad = 0;
function scenario(name, { before, after, olderTarget, noRuns, mutate, readonlyTarget }, want) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shadow-moves-'));
    if (!noRuns) fs.mkdirSync(path.join(dir, RUNS), { recursive: true });
    const log = path.join(dir, RUNS, `b1-${kind}.launcher.log`);
    if (olderTarget) fs.writeFileSync(path.join(dir, RUNS, `b1-${kind}.haiku-shadow.jsonl`), '{"old":1}\n{"old":2}\n{"old":3}\n');
    if (readonlyTarget) fs.chmodSync(path.join(dir, RUNS, `b1-${kind}.haiku-shadow.jsonl`), 0o444);   // the post-run move cannot overwrite it
    if (before) fs.writeFileSync(path.join(dir, 'haiku-shadow.jsonl'), '{"stale":1}\n');
    const body = ['@echo off', ...pre, 'echo === RUN ===', ...(after ? [`echo {"n":1}> haiku-shadow.jsonl`, `echo {"n":2}>> haiku-shadow.jsonl`] : []), ...(mutate ? mutate(post) : post), 'exit /b 0'];
    const f = path.join(dir, 't.cmd');
    fs.writeFileSync(f, body.join('\r\n') + '\r\n', 'latin1');
    const r = spawnSync('cmd.exe', ['/c', f], { cwd: dir, env: { ...process.env, TEMP: dir, TMP: dir }, encoding: 'utf8' });
    const logText = fs.existsSync(log) ? fs.readFileSync(log, 'latin1').split(/\r?\n/).filter((l) => l.startsWith('=== HAIKU')).join(' | ') : '(no log)';
    const got = `exit ${r.status}; ${logText}; left-in-root=${fs.existsSync(path.join(dir, 'haiku-shadow.jsonl'))}; before-file=${fs.existsSync(path.join(dir, RUNS, `haiku-shadow.before-${kind}.jsonl`))}`;
    const ok = want(got);
    if (!ok) bad++;
    console.log(`${ok ? 'ok  ' : 'BAD '} ${name.padEnd(44)} ${got}`);
    fs.rmSync(dir, { recursive: true, force: true });
}
scenario('A stale before, new after', { before: true, after: true }, (g) => /exit 0;.*stale file moved to haiku-shadow\.before-\w+\.jsonl.*file lines 2 in/.test(g) && /left-in-root=false; before-file=true/.test(g));
scenario('B nothing before, new after', { after: true }, (g) => /exit 0; === HAIKU SHADOW file lines 2 in/.test(g) && /before-file=false/.test(g));
scenario('C nothing at all', {}, (g) => /exit 0; === HAIKU SHADOW no shadow file === ; /.test(g.replace(/ \| /g, ' ; ') + ' ') || /exit 0; === HAIKU SHADOW no shadow file ===;/.test(g));
scenario('D older target, no new file', { olderTarget: true }, (g) => /no shadow file/.test(g) && !/file lines/.test(g));
scenario('E no runs folder, stale file', { before: true, noRuns: true }, (g) => /^exit 14;/.test(g) && /left-in-root=true/.test(g));
scenario('F MUTANT: no HAIKU_HAS guard, older target', { olderTarget: true, mutate: (p) => p.map((l) => l.replace('if "%HAIKU_HAS%"=="1" ', '')) }, (g) => /file lines 3 in/.test(g));
scenario('G older target read-only + new file: the move fails', { olderTarget: true, after: true, readonlyTarget: true }, (g) => /move failed/.test(g) && !/file lines/.test(g) && /left-in-root=true/.test(g));
scenario('H MUTANT: no HAIKU_HAS=2 line, same case (reports the older 3 lines)', { olderTarget: true, after: true, readonlyTarget: true, mutate: (p) => p.filter((l) => !l.includes('set HAIKU_HAS=2')) }, (g) => /file lines 3 in/.test(g));
console.log(bad ? `SHADOW MOVES FAILED (${bad})` : 'SHADOW MOVES PASSED');
process.exit(bad ? 1 : 0);
