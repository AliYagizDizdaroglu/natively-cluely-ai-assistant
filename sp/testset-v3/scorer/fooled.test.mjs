// Broken copies of a recorded flight: none may come out green. 01-43 are L1-REVIEW's edited copies (27 Dec), 44+ are further missing or renamed
// inputs. Every copy is made here, in a temp folder, from the recorded flight, and removed; no question or answer text is kept.
//   node --test fooled.test.mjs        (skips itself while the flight folder is in use on 27 Dec, 10:55-14:30)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { PRIV } from './roster.mjs';
import { score } from './score.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FLY = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/whole-turn/.claude/wt-n5/electron/test/golden';
const RUNS = path.join(FLY, 'interview60.runs');
const inUse = (now = new Date()) => now >= new Date(2026, 11, 27, 10, 55) && now < new Date(2026, 11, 27, 14, 30);
const skip = inUse() ? 'the flight folder is in use' : !fs.existsSync(RUNS) ? 'no recorded flights here' : false;
const DIR = { w1: ['2026-12-26T08-56-49-w1-v2', 2], g1: ['2026-12-25T01-41-33-g1-v1', 1], o1: ['2026-12-26T09-52-53-o1-v1', 1] };

const load = (r) => ({ L: fs.readFileSync(path.join(RUNS, DIR[r][0], 'natively_debug.log'), 'utf8').split(/\r?\n/), T: JSON.parse(fs.readFileSync(path.join(RUNS, DIR[r][0], 'interview60.timeline.json'), 'utf8')) });
const base = {};
const st = (l) => Date.parse(l.slice(0, 24));
const item = (T, id) => T.items.find((i) => i.id === id);
const end = (i) => i.playedAt + Math.round(i.clipSecs * 1000);
const turnsOf = (r, id) => base[r].result.items.find((i) => i.id === id).turns;
const q = (T, id) => item(T, id).q;
function block(L, n) {
    const d = L.findIndex((l) => l.includes(`[Router] dispatch turn=${n} `));
    let a = d; while (!/\[Main\] dispatch: answer /.test(L[a])) a--;
    const e = L.findIndex((l) => new RegExp(`\\[Router\\] turn=${n} .*shown=(live|pipeline)`).test(l)), e2 = L.findIndex((l) => l.includes(`answer end turn=${n} `));
    return [a, Math.max(e, e2)];
}
const RX = /\[Main\] dispatch: answer |\[Router\] dispatch turn=|\[Answer\] |\[Main\] answer source|answer end turn=|\[RouterAnswer\]|\[Router\] turn=|verbal hedge: front=/;
const merge = (L, add) => { const i = L.findIndex((l) => st(l) > st(add[0])); return [...L.slice(0, i), ...add, ...L.slice(i)]; };
const drop = (L, n) => { const [a, b] = block(L, n); return L.filter((l, i) => !(i >= a && i <= b && RX.test(l))); };
function copyTurn(L, n, nn, at, { asked, qAt } = {}) {
    const [a, b] = block(L, n), t0 = st(L.find((l) => l.includes(`[Router] dispatch turn=${n} `)));
    return merge(L, L.slice(a, b + 1).filter((l) => RX.test(l)).map((l) => {
        let x = new Date(at + (st(l) - t0)).toISOString() + l.slice(24);
        x = x.replace(`turn=${n} `, `turn=${nn} `).replace(`"turn":${n},`, `"turn":${nn},`).replace(/ at=\d{13}/, ` at=${at}`).replace(/q_at=\d{13}/, `q_at=${qAt ?? at - 1200}`);
        if (asked && /\[Main\] dispatch: answer /.test(x)) x = x.slice(0, x.lastIndexOf(' question="')) + ' question=' + JSON.stringify(asked);
        return x;
    }));
}
function supersede(L, n, at, asked, m) {
    const [a, b] = block(L, m), full = L.slice(a, b + 1).filter((l) => /\[Answer\] full: /.test(l)).at(-1), s = (ms, x) => new Date(at + ms).toISOString() + ' ' + x;
    return merge(L, [s(0, `[LOG] [Main] dispatch: supersede words=9 question=${JSON.stringify(asked)}`), s(1, `[LOG] [Main] turn: sealed turn=${n}`), s(5, '[LOG] [Answer] cue rule: skipped words=9'),
        s(1500, '[LOG] [Answer] cues: []'), s(1501, '[LOG] [Main] answer source: gemini-3.5-flash-lite (hedge)'), new Date(at + 1600).toISOString() + full.slice(24), s(1610, `[LOG] [IntelligenceEngine] answer end turn=${n} kind=completed`)]);
}
const at = (T, ms, s) => `${new Date(T.startedMs + ms).toISOString()} ${s}`;
const ins = (L, T, s) => merge(L, [at(T, 1000, `[LOG] ${s}`)]);
const quota = (T, s) => at(T, 9e5, `[WARN] [LLMHelper] verbal hedge: gemini-3.5-flash-lite failed before its first token: ${s}`);
const rename = (L, a, b) => L.map((l) => l.replace(a, b));
const bodies = (r) => base[r].pairs.turns.filter((t) => t.item && t.completed).map((t, order) => ({ order, text: t.text, size: 14 }));

/** want: exit code (1 red, 3 not scored, 4 void) and what must say so. */
const red = (id, has) => ({ exit: [1], red: id, has });
const notScored = (re = /./) => ({ exit: [3], notScored: re });
const voided = (re) => ({ exit: [4], void: re });
const notGreen = { exit: [1, 3] };
const cases = [];
const C = (name, edit, want, { run = 'w1', args = [], screen } = {}) => cases.push({ name, edit, want, run, args, screen });

C('01 lost: turn removed', (L, T) => [drop(L, turnsOf('w1', 'A12')[0]), T], red('lost', 'A12'));
C('02 lost: answer ended failed', (L, T) => { const n = turnsOf('w1', 'F12').at(-1); return [L.map((l) => (l.includes(`answer end turn=${n} `) ? l.replace('kind=completed', 'kind=failed') : l.replace(new RegExp(`(\\[Router\\] turn=${n} .*shown=)pipeline`), '$1-'))), T]; }, red('lost', 'F12'));
C('03 lost small-gap item, neighbour doubled into its slot', (L, T) => [copyTurn(drop(L, turnsOf('w1', 'D03')[0]), turnsOf('w1', 'D02')[0], 900, item(T, 'D03').playedAt + 1300, { qAt: item(T, 'D03').playedAt + 100 }), T], red('askedOther', 'D03'));
C('04 lost item, its slot filled by an unrelated turn', (L, T) => { const [a] = block(L, turnsOf('w1', 'F12')[0]); L = [...L]; L[a] = L[a].slice(0, L[a].lastIndexOf(' question="')) + ' question=' + JSON.stringify(q(T, 'A12')); return [L, T]; }, red('askedOther', 'F12'));
C('05 doubled: same question again 8 s later', (L, T) => [copyTurn(L, turnsOf('w1', 'A12')[0], 901, end(item(T, 'A12')) + 9000), T], red('doubled', 'A12'));
C('06 doubled: second answer in the first 100 ms of the next item', (L, T) => [copyTurn(L, turnsOf('w1', 'D02')[0], 902, item(T, 'D03').playedAt + 1300, { qAt: item(T, 'D03').playedAt + 100 }), T], red('askedOther', 'D03'));
C('07 replaced by a later item without its own turn', (L, T) => { const n = turnsOf('w1', 'F12').at(-1); let X = L; for (const m of turnsOf('w1', 'F13')) X = drop(X, m); return [supersede(X, n, end(item(T, 'F13')) + 800, `${q(T, 'F12')} ${q(T, 'F13')}`, n), T]; }, red('replaced', 'F12'));
C('08 replaced by a later item that has its own turn', (L, T) => { const n = turnsOf('w1', 'F12').at(-1); return [supersede(L, n, end(item(T, 'F13')) + 300, q(T, 'F13'), n), T]; }, red('replaced', 'F12'));
C('09 replaced by the answer to small talk', (L, T) => { const n = turnsOf('w1', 'E07').at(-1); return [supersede(L, n, end(item(T, 'E08')) + 800, q(T, 'E08'), n), T]; }, [red('replaced', 'E07'), red('smallTalk', 'E08')]);
C('10 small talk answered', (L, T) => [copyTurn(L, turnsOf('w1', 'A12')[0], 903, end(item(T, 'E08')) + 700, { asked: q(T, 'E08'), qAt: end(item(T, 'E08')) - 500 }), T], red('smallTalk', 'E08'));
C('11 cue block emptied on one turn', (L, T) => { let done = 0; return [L.map((l) => (!done && /\[Answer\] cues: \[".*\]$/.test(l) && st(l) > T.startedMs + 6e5 ? (done = 1, l.slice(0, l.indexOf('cues: ')) + 'cues: []') : l)), T]; }, red('cuePresent'));
C('12 cue rule and cue lines gone', (L, T) => [L.filter((l) => !/\[Answer\] cue/.test(l)), T], notScored(/cue/));
C('13 cue rule line renamed, all blocks emptied', (L, T) => [L.map((l) => l.replace('[Answer] cue rule:', '[Answer] cues wanted:').replace(/(\[Answer\] cues: )\[.*\]$/, '$1[]')), T], notScored(/cue rule/));
C('14 writer day limit', (L, T) => [merge(L, [quota(T, '{"error":{"message":"code 429 quotaId GenerateRequestsPerDayPerProjectPerModel-FreeTier model gemini-3.5-flash-lite"}}')]), T], voided(/day limit/));
C('15 writer refused 40 times, no quota name', (L, T) => [merge(L, Array(40).fill(quota(T, '{"error":{"code":429,"status":"RESOURCE_EXHAUSTED","message":"You exceeded your current quota"}}'))), T], voided(/does not know/));
C('16 expected fault never fired', (L, T) => [L, T], voided(/router-drop/), { args: ['--expect-fault', 'router-drop'] });
C('17 armed fault never fired', (L, T) => [ins(L, T, '[Drill] armed router-drop@300'), T], voided(/router-drop/));
C('18 out armed google, nothing fired', (L, T) => [ins(L, T, '[Drill] out armed google'), T], voided(/google/));
C('19 gemini-fail armed, never fired', (L, T) => [ins(L, T, '[Drill] armed gemini-fail both@2'), T], voided(/gemini-fail/));
C('20 must-fire with half fired', (L, T) => [ins(ins(L, T, '[Drill] out armed writers,router'), T, '[Drill] out fired part=router n=1'), T], voided(/writers/), { args: ['--must-fire', 'router,writers'] });
C('21 two neighbours swapped in the timeline', (L, T) => { const a = item(T, 'A12'), b = item(T, 'A13'); for (const k of ['id', 'q', 'level', 'topic', 'kind']) [a[k], b[k]] = [b[k], a[k]]; return [L, T]; }, notGreen);
C('22 ids shifted by one inside section A', (L, T) => { const A = T.items.filter((i) => /^A(0[4-9]|1)/.test(i.id)), c = A.map((i) => ({ ...i })); A.forEach((i, k) => { const s = c[(k + 1) % c.length]; i.id = s.id; i.q = s.q; }); return [L, T]; }, notGreen);
C('23 timeline 30 s late', (L, T) => { for (const i of T.items) i.playedAt += 30000; return [L, T]; }, notGreen);
C('24 whole roster order rotated by one', (L, T) => { const c = T.items.map((i) => ({ ...i })); T.items.forEach((i, k) => { const s = c[(k + 1) % c.length]; i.id = s.id; i.q = s.q; i.clipSecs = c[k].clipSecs; }); return [L, T]; }, notGreen);
C('25 empty log', (L, T) => [[''], T], notScored(/log/));
C('26 log cut in half', (L, T) => [L.slice(0, L.length >> 1), T], notGreen);
C('27 log file missing', (L, T) => [null, T], notScored(/log/));
C('28 timeline has no items', (L, T) => [L, { ...T, items: [] }], notScored(/timeline/));
C('29 timeline lost its last 20 items', (L, T) => [L, { ...T, items: T.items.slice(0, -20) }], notScored(/not played/));
C('30 clipSecs missing everywhere', (L, T) => { for (const i of T.items) delete i.clipSecs; return [L, T]; }, notScored(/clipSecs/));
C('31 [Router] dispatch line renamed', (L, T) => [rename(L, '[Router] dispatch turn', '[Router] sent turn'), T], notScored());
C('32 [Router] turn= summary line reformatted', (L, T) => [L.map((l) => l.replace(/(\[Router\] turn=\d+) route=/, '$1 path=')), T], notScored(/decision line|no data/));
C('33 verbal hedge front line renamed', (L, T) => [rename(L, 'verbal hedge: front=', 'verbal hedge: lead='), T], notScored(/askModel/));
C('34 answer end line renamed', (L, T) => [rename(L, 'answer end turn=', 'answer done turn='), T], notScored(/end/));
C('35 [Answer] full renamed', (L, T) => [rename(L, '[Answer] full:', '[Answer] text:'), T], notScored(/full/));
C('36 uncaught exception', (L, T) => [merge(L, [at(T, 9e5, '[ERROR] [CRITICAL] Uncaught Exception: x')]), T], red('errors'));
C('37 turn asked long after the end of play', (L, T) => [copyTurn([...L, `${new Date(T.endedMs + 4e6).toISOString()} [LOG] x`], turnsOf('w1', 'A12')[0], 905, T.endedMs + 100000), T], notScored(/after the end/));
C('38 clips half as long again', (L, T) => { for (const i of T.items) i.clipSecs *= 1.5; return [L, T]; }, notGreen);
C('39 wrong version flag', (L, T) => [L, T], voided(/wrong version/), { args: ['--version', '1'] });
C('40 second half of a split replaced by a later item', (L, T) => { const n = turnsOf('w1', 'B17').at(-1); return [supersede(L, n, end(item(T, 'B18')) + 300, q(T, 'B18'), n), T]; }, red('replaced', 'B17'));
C('41 screen file is an empty list', (L, T) => [L, T], red('screen'), { screen: () => [] });
C('42 screen file missing the last answer', (L, T) => [L, T], red('screen'), { screen: () => bodies('w1').slice(0, -1) });
C('43 drill switch refused', (L, T) => [ins(L, T, '[Drill] refused reason=parse x'), T], voided(/refused/));
// further missing or renamed inputs
C('44 screen reference line renamed', (L, T) => [rename(L, '[Main] screen reference: captured ', '[Main] screen ref: captured '), T], notScored(/screen/), { run: 'g1' });
C('45 [RouterAnswer] renamed', (L, T) => [rename(L, '[RouterAnswer]', '[RouterText]'), T], notScored(/Live text/));
C('46 answer source line renamed', (L, T) => [rename(L, '[Main] answer source:', '[Main] answered by:'), T], notScored(/writer/));
C('47 answer queue wait line renamed', (L, T) => [rename(L, 'answer queue: wait turn=', 'answer queue: hold turn='), T], notScored(/queue/), { run: 'o1' });
C('48 [Answer] cues line renamed', (L, T) => [rename(L, '[Answer] cues: ', '[Answer] cue lines: '), T], notScored(/cue/));
C('49 timeline playedAt renamed', (L, T) => { for (const i of T.items) { i.startedAt = i.playedAt; delete i.playedAt; } return [L, T]; }, notScored(/playedAt/));
C('50 timeline has no end', (L, T) => { delete T.endedMs; return [L, T]; }, notScored(/endedMs/));
C('51 timeline file missing', (L) => [L, null], notScored(/timeline/));
C('52 roster file missing', (L, T) => [L, T], notScored(/roster/), { args: ['--roster', 'no-such-roster.json'] });

test.before(async () => {
    if (skip) return;
    for (const r of Object.keys(DIR)) base[r] = await score({ runDir: path.join(RUNS, DIR[r][0]), version: DIR[r][1], set: 'stress60', gold: FLY });
});

function cli(c) {
    fs.mkdirSync(path.join(PRIV, 'scorer-tests'), { recursive: true });
    const dir = fs.mkdtempSync(path.join(PRIV, 'scorer-tests', 'f-'));
    try {
        const { L, T } = load(c.run), [log, timeline] = c.edit(L, T);
        if (log) fs.writeFileSync(path.join(dir, 'natively_debug.log'), log.join('\n'));
        if (timeline) fs.writeFileSync(path.join(dir, 'interview60.timeline.json'), JSON.stringify(timeline));
        if (c.screen) fs.writeFileSync(path.join(dir, 'interview60.screen.json'), JSON.stringify(c.screen()));
        const args = c.args.includes('--version') ? c.args : ['--version', String(DIR[c.run][1]), ...c.args];
        const p = spawnSync(process.execPath, [path.join(HERE, 'score.mjs'), dir, '--set', 'stress60', '--gold', FLY, '--out', path.join(dir, 'out'), ...args], { encoding: 'utf8' });
        const f = path.join(dir, 'out', 'score.json');
        return { exit: p.status, line: p.stdout, score: fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null };
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

test('00 the clean copy is scored, green, exit 0', { skip }, () => {
    const r = cli({ edit: (L, T) => [L, T], run: 'w1', args: [] });
    assert.equal(r.exit, 0);
    assert.deepEqual(r.score.notScored, []);
});

for (const c of cases) test(c.name, { skip }, (t) => {
    const r = cli(c);
    t.diagnostic(`CASE ${c.name.slice(0, 2)} exit=${r.exit} red=${(r.score?.marks ?? []).filter((m) => m.status === 'red').map((m) => m.id).join(',')} void=${r.score?.void.length ?? 0} notScored=${r.score?.notScored.length ?? 0}`);
    for (const w of [c.want].flat()) {
        assert.ok(w.exit.includes(r.exit), `exit ${r.exit}, wanted ${w.exit.join(' or ')}`);
        if (w.red) {
            const m = r.score.marks.find((x) => x.id === w.red);
            assert.equal(m?.status, 'red', `${w.red} is ${m?.status}`);
            if (w.has) assert.ok(m.ids.some((id) => id.startsWith(w.has)), `${w.red} does not list ${w.has}: ${m.ids.join(' ')}`);
        }
        if (w.void) assert.match(r.score.void.join('; '), w.void);
        if (w.notScored) { assert.match(r.score.notScored.join('; '), w.notScored); assert.match(r.line, /NOT SCORED/); }
    }
});
