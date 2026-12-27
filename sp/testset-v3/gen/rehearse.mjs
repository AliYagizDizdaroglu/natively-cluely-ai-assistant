// node rehearse.mjs <recorded run dir of a stress60 flight> <its version 1|2>
// Monday without app and sound. 1: every launcher's guard chain on a made-up checkout (USERPROFILE points there, so the real
// flight checkout is never opened), with two broken cases. 1b: the REAL fly3.sh on that git checkout, its programs faked, a fake
// flight that rewrites the tracked report: the guards must still pass afterwards. 2: monday.mjs --dry, first row to last. 3: monday.mjs
// for real with every program faked except the scorer, which scores a copy of the recording "as if it had just landed": once as it
// is (the quick check is not clean, the chain must stop) and once with the quick check passed. Temporary folders only.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync, execFileSync } from 'node:child_process';
import { FLIGHTS, generate } from './gen-flights.mjs';

const HERE = import.meta.dirname, TS3 = path.resolve(HERE, '..'), LAB = path.resolve(TS3, '..');
const [recorded, version] = process.argv.slice(2);
if (!recorded || !version) throw new Error('usage: rehearse.mjs <recorded run dir> <version>');
const now = new Date();
if (now >= new Date(2026, 11, 27, 10, 55) && now < new Date(2026, 11, 27, 14, 30)) throw new Error('not while the pair flies');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ts3reh-')), home = path.join(root, 'home'), priv = path.join(root, 'priv');
const main = path.join(home, 'OneDrive', 'Masa', 'natively-cluely-ai-assistant');
const wt = path.join(main, '.claude', 'worktrees', 'whole-turn', '.claude', 'wt-n5');
const rehOut = path.join(TS3, 'launch-rehearsal');   // same depth as launch/, so the tools' relative path holds
const put = (f, s = '') => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.appendFileSync(f, s); };
let failures = 0;
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failures++; };

try {
    // ---- the made-up checkout: exactly the files and markers the launchers ask for
    generate({ shas: { 1: '0'.repeat(40), 2: '0'.repeat(40) }, out: rehOut });
    const texts = [path.join(LAB, 'live4-router/launch/launch-n24c.cmd'), ...Object.keys(FLIGHTS).map((k) => path.join(rehOut, `launch-${k}.cmd`))].map((f) => fs.readFileSync(f, 'latin1'));
    const at = (p) => (p.startsWith('%USERPROFILE%') ? path.join(home, p.slice(13)) : /^([A-Za-z]:|%)/.test(p) ? null : path.join(wt, p));
    const wanted = new Map();
    for (const t of texts) {
        for (const m of t.matchAll(/^if not exist "([^"]+)" \(/gm)) { const f = at(m[1]); if (f && !wanted.has(f)) wanted.set(f, new Set()); }
        for (const m of t.matchAll(/^findstr \/C:"(.+?)" "([^"]+)"/gm)) { const f = at(m[2]); if (!wanted.has(f)) wanted.set(f, new Set()); wanted.get(f).add(m[1]); }
    }
    for (const [f, marks] of wanted) put(f, [...marks].join('\n') + '\n');
    // both Monday builds hold the screenshot backup: drill 11's own guard (gen-drill.sh) must find it
    put(path.join(wt, 'dist-electron/electron/llm/llamaServer.js'), 'screenshot reader on\n');
    put(path.join(main, '.env'));
    const REPORT = 'electron/test/golden/interview60.report.md';
    put(path.join(wt, REPORT), 'committed\n');
    const git = (...a) => execFileSync('git', ['-C', wt, '-c', 'user.email=r@r', '-c', 'user.name=r', '-c', 'core.autocrlf=false', ...a], { encoding: 'utf8' });
    git('init', '-q'); git('add', '-A', '-f'); git('commit', '-qm', 'made-up checkout');
    const F = git('rev-parse', 'HEAD').trim();
    const env = { ...process.env, USERPROFILE: home };

    // ---- 1: the five flight launchers
    console.log('\n-- 1. flight guard chains on the made-up checkout');
    generate({ shas: { 1: F, 2: F }, out: rehOut });
    const guards = (k) => spawnSync(process.execPath, [`guards-${k}.mjs`], { cwd: rehOut, env, encoding: 'utf8' }).stdout.trim();
    for (const k of Object.keys(FLIGHTS)) { const g = guards(k); check(/real: 0 GUARDS_ALL_PASSED \| wrong commit: 12\b/.test(g), g); }
    const dist = path.join(wt, 'dist-electron/electron/services/ModesManager.js'), kept = fs.readFileSync(dist);
    fs.writeFileSync(dist, 'an older build\n');
    check(/real: 11 /.test(guards('ts3v2')), 'a build without the mode context line is refused (11)');
    fs.writeFileSync(dist, kept);
    fs.appendFileSync(dist, 'edited\n');
    check(/real: 13 /.test(guards('cvv1')), 'a changed tracked file is refused (13)');
    fs.writeFileSync(dist, kept);

    // ---- 1b: the put-away step of the real fly3.sh, after a flight that rewrote the tracked report
    console.log('\n-- 1b. fly3.sh on the made-up checkout: the real script, fake programs, a fake flight');
    // k = reh9: no launcher or task of that name exists, so even a fake that failed to take hold could start nothing
    const lab = path.join(root, 'lab'), bin = path.join(root, 'bin'), fp = path.join(root, 'flypriv'), slash = (p) => p.replace(/\\/g, '/');
    put(path.join(lab, 'testset-v3/launch/launch-reh9.cmd'), 'rem fake\r\nrem RUN-SECTION-BEGINS x\r\n');
    put(path.join(lab, 'testset-v3/launch/register-reh9.ps1'), '# fake');
    fs.mkdirSync(path.join(lab, 'testset-v3/launch/out'), { recursive: true });
    fs.mkdirSync(path.join(lab, 'night-1223/call'), { recursive: true });
    fs.mkdirSync(bin);
    const fake = (name, body = ':') => fs.writeFileSync(path.join(bin, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
    fake('powershell', `case "$*" in *Start-ScheduledTask*)
  echo rewritten > "$REH_WT/${REPORT}"; echo app > "$REH_WT/natively_debug.log"
  if [ "$REH_LANDS" = 1 ]; then d="$NATIVELY_PRIVATE_DIR/runs/$(date -u +%Y-%m-%dT%H-%M-%S)-reh9"; mkdir -p "$d"; cp "$REH_WT/${REPORT}" "$d/"; echo "=== RUN EXIT 1" > "$TS3_LAB/testset-v3/launch/out/reh9.launcher.log"; fi;;
*electron*) echo 0;; esac`);
    fake('node', `[ "$1" = -e ] && exec "${slash(process.execPath)}" "$@"`);
    fake('curl', `case "$*" in *11434*) echo '{"models":[]}';; *) exit 7;; esac`);
    fake('tasklist'); fake('taskkill'); fake('sleep');
    const only = 'PATH="$(cygpath -u "$1"):$PATH"; export PATH; for p in powershell node curl tasklist taskkill sleep; do case "$(command -v $p)" in "$(cygpath -u "$1")"/*) ;; *) echo "NOT FAKE $p"; exit 99;; esac; done; shift; exec bash "$@"';
    const fly = (lands) => spawnSync('C:/Program Files/Git/bin/bash.exe', ['-c', only, '_', bin, slash(path.join(HERE, 'fly3.sh')), 'reh9', '2026-12-28 12:00', slash(wt)],
        { encoding: 'utf8', timeout: 200_000, env: { ...env, TS3_LAB: slash(lab), NATIVELY_PRIVATE_DIR: slash(fp), REH_WT: slash(wt), REH_LANDS: lands, TS3_WAIT_TICKS: '2', TEMP: root } });
    fs.writeFileSync(path.join(wt, REPORT), 'rewritten\n');
    check(/real: 13 /.test(guards('ts3v2')), 'control: with the report rewritten and not put back, the next launcher refuses (13)');
    git('checkout', '-q', '--', REPORT);
    for (const [lands, code, what] of [['1', 0, 'a flight that landed'], ['0', 13, 'a flight fly3 gave up on']]) {
        const r = fly(lands);
        check(r.status === code, `${what}: fly3 exit ${r.status}${r.status === code ? '' : `: ${r.stdout}${r.stderr}`}`);
        const g = guards('ts3v2');
        check(/real: 0 GUARDS_ALL_PASSED/.test(g), `${what}: the next launcher passes its guards (${g})`);
    }
    const reports = fs.readdirSync(fp, { recursive: true }).filter((f) => String(f).endsWith('interview60.report.md'));
    check(reports.length === 2 && reports.every((f) => fs.readFileSync(path.join(fp, String(f)), 'utf8').trim() === 'rewritten'), `both flights' reports are kept in the private folder (${reports.length})`);

    // ---- 2: Monday, dry
    console.log('\n-- 2. monday.mjs --dry, first row to last (drill guard chains really run, on the made-up checkout)');
    const d = spawnSync(process.execPath, [path.join(TS3, 'drills/monday.mjs'), '--dry', '--v1', F, '--v2', F], { env, encoding: 'utf8', timeout: 600_000 });
    const rows = [...d.stdout.matchAll(/^== (.+)$/gm)].map((m) => m[1]);
    check(d.status === 0 && !/MISSING|GUARDS FAILED|SKIPPED: drill/.test(d.stdout), `exit ${d.status}, ${rows.length} rows, ${(d.stdout.match(/GUARDS_ALL_PASSED/g) ?? []).length} drill guard chains passed`);
    fs.writeFileSync(path.join(TS3, 'reports/monday-dry.txt'), d.stdout);

    // ---- 3: Monday with fake programs and the real scorer
    console.log('\n-- 3. monday.mjs, every program faked but the scorer');
    process.env.NATIVELY_PRIVATE_DIR = priv;
    const { main: monday, ORDER } = await import('../drills/monday.mjs');
    const { scoreFlight } = await import('../scorer/score-flight.mjs');
    const V1 = '1'.repeat(40), V2 = '2'.repeat(40);
    const w = { head: V1, built: '', ledger: [], calls: [], log: [], scores: [], quickPasses: false };
    let landed;
    const plant = (k) => {
        // named as the harness names it, so that it counts as made by this flight
        landed = `${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}-${k}`;
        const to = path.join(priv, 'runs', landed);
        fs.mkdirSync(to, { recursive: true });
        for (const f of ['natively_debug.log', 'interview60.timeline.json', 'interview60.screen.json', 'verbal-prompts.log']) {
            if (fs.existsSync(path.join(recorded, f))) fs.copyFileSync(path.join(recorded, f), path.join(to, f));
        }
        fs.writeFileSync(path.join(to, 'machine-gate.json'), '{"code":0}');
    };
    const io = {
        head: () => w.head,
        read: (f) => (f.endsWith('monday-ledger.json') ? JSON.stringify(w.ledger) : f.endsWith('built.txt') ? w.built : ''),
        write: (f, s) => { if (f.endsWith('monday-ledger.json')) w.ledger = JSON.parse(s); else w.built = s; },
        exists: (f) => (f.endsWith('m1.debug.log') || f.endsWith('facts.json') ? false : true),
        wait: () => {},
        log: (s) => w.log.push(s),
        sh: (c) => {
            const s = [c.cmd, ...c.args].join(' ');
            if (/groq-limits/.test(s)) return { status: 0, stdout: 'x-ratelimit-remaining-requests 80' };
            if (/quota\.mjs/.test(s)) return { status: 0, stdout: 'ok 200' };
            if (c.args.includes('checkout')) w.head = c.args.at(-1);
            if (/guards-/.test(s)) return { status: 0, stdout: 'k real: 0 GUARDS_ALL_PASSED | wrong commit: 12' };
            if (/fly3/.test(s)) plant(c.args[1]);
            if (/score-flight/.test(s)) {
                if (w.quickPasses && c.args[1] === 'q3v2') return { status: 0 };
                // the runner's own command, run for real in a child of this process
                const r = spawnSync(process.execPath, c.args, { env: { ...process.env, NATIVELY_PRIVATE_DIR: priv }, encoding: 'utf8', timeout: 300_000 });
                w.scores.push(`${c.args[1]} --set ${c.args[2]} V${c.args[3]}: exit ${r.status} ${r.stdout.trim().split('\n').at(-1).replace(priv, '<private>')}`);
                return { status: r.status };
            }
            w.calls.push(s);
            return { status: 0, stdout: '' };
        },
    };
    monday(['--v1', V1, '--v2', V2], io);
    check(/STOPPED/.test(w.log.join('\n')) && !w.calls.some((c) => /run-drill|testset3/.test(c)) && w.scores.length === 1, `a quick check that is not clean stops the chain: ${w.scores.join()}`);
    Object.assign(w, { head: V1, built: '', ledger: [], calls: [], log: [], scores: [], quickPasses: true });
    const code = monday(['--v1', V1, '--v2', V2], io);
    const results = w.log.at(-1).trim().split('\n');
    check(results.length >= ORDER.length, `${results.length} result lines for ${ORDER.length} rows, exit ${code}`);
    for (const l of results) console.log(`     ${l}`);
    console.log('   what the scorer said to Monday\'s own command (the recording is a stress60 flight, so the new sets must not accept it):');
    for (const l of w.scores) console.log(`     ${l}`);
    check(w.scores.length === 4 && w.scores.every((l) => /: exit [34] /.test(l)), 'no new set takes the recording as its own');

    console.log('\n-- the recording scored as a flight that has just landed (--set stress60)');
    const k = 'reh1';
    plant(k);
    const gold = 'C:/Users/sotka/natively-wt/n26-v1/electron/test/golden';
    const status = await scoreFlight([k, 'stress60', version, '--gold', gold], priv);
    check([0, 1].includes(status), `score-flight exit ${status}`);
    const out = path.join(priv, 'scores', landed);
    check(['score.json', 'SCORE.md', 'pairs.answers.json', 'pairs.cues.json'].every((f) => fs.existsSync(path.join(out, f))), 'score.json, SCORE.md and both grading files written under the private folder');
    const marks = JSON.parse(fs.readFileSync(path.join(out, 'score.json'), 'utf8')).marks;
    console.log(`     ${marks.map((m) => `${m.id}=${m.status}`).join(' ')}`);
} finally {
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(rehOut, { recursive: true, force: true });
}
console.log(failures ? `\n${failures} FAILED` : '\nrehearsal passed');
process.exitCode = failures ? 1 : 0;
