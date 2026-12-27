// Every known-bad case red and every known-good green, on the recorded flights (read only). Ids, counts and times only.
//   node --test proofs.test.mjs     (skips itself while the flight folder is in use on 27 Dec, 10:55-14:30)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { PRIV } from './roster.mjs';
import { score, exportPairs } from './score.mjs';
import { voidRules } from './void.mjs';
import { LAB } from './roster.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FLY = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/whole-turn/.claude/wt-n5/electron/test/golden';
const RUNS = path.join(FLY, 'interview60.runs');
const inUse = (now = new Date()) => now >= new Date(2026, 11, 27, 10, 55) && now < new Date(2026, 11, 27, 14, 30);
const skip = inUse() ? 'the flight folder is in use' : !fs.existsSync(RUNS) ? 'no recorded flights here' : false;
const DIR = {
    's38': '2026-12-23T00-45-40-stress-38', s4l: '2026-12-23T01-42-02-stress-4l', g1: '2026-12-25T01-41-33-g1-v1', v2f2: '2026-12-25T04-06-33-v2f2-v2',
    v2p1: '2026-12-25T14-51-45-v2p1-v2', g1p1: '2026-12-25T15-48-31-g1p1-v1', w1: '2026-12-26T08-56-49-w1-v2', o1: '2026-12-26T09-52-53-o1-v1', h1: '2026-12-26T20-15-36-h1-v2',
};
const VERSION = { s38: 1, s4l: 1, g1: 1, v2f2: 2, v2p1: 2, g1p1: 1, w1: 2, o1: 1, h1: 2 };
const run = (k) => path.join(RUNS, DIR[k]);
const cache = new Map();
async function flight(k, version = VERSION[k]) {
    const id = `${k}:${version}`;
    if (!cache.has(id)) cache.set(id, await score({ runDir: run(k), version, set: k === 'h1' ? 'holdout40' : 'stress60', gold: FLY }));
    return cache.get(id);
}
const mark = async (k, id, version) => (await flight(k, version)).result.marks.find((m) => m.id === id);
const item = async (k, id) => (await flight(k)).pairs.items.find((i) => i.id === id);
const answered = async (k, id) => (await item(k, id)).answers.length;

test('every recorded flight is fully placed', { skip }, async () => {
    for (const k of Object.keys(DIR)) assert.deepEqual((await flight(k)).result.notScored, [], k);
});

test('pairing: o1 and w1, the answer filed under E06 goes to E07; w1 E13 to E14', { skip }, async () => {
    for (const k of ['o1', 'w1']) { assert.equal(await answered(k, 'E06'), 0, k); assert.equal(await answered(k, 'E07'), 1, k); }
    assert.equal(await answered('w1', 'E13'), 0);
    assert.equal(await answered('w1', 'E14'), 1);
});

test('pairing: g1, E05 E07 E14 found, D06 and D08 credited', { skip }, async () => {
    for (const id of ['E05', 'E07', 'E14']) assert.ok(await answered('g1', id), id);
    for (const id of ['E04', 'E06', 'E13']) assert.equal(await answered('g1', id), 0, id);
    assert.deepEqual((await flight('g1')).result.credits.map((c) => `${c.item}<${c.from}:${c.via}`), ['D06<D05:supersede', 'D08<D07:supersede']);
});

test('pairing: w1 B17 has both pieces; h1 R05 answered and R04 one joined pair', { skip }, async () => {
    assert.equal(await answered('w1', 'B17'), 2);
    assert.equal(await answered('h1', 'R05'), 1);
    assert.equal(await answered('h1', 'R04'), 2);
    const { answers } = await exportPairs(await flight('w1'), { gold: FLY });
    const b17 = (await item('w1', 'B17')).answers;
    assert.equal(answers.items.find((a) => a.key === 'B17').answer, b17.map((a) => a.text).join('\n\n'), 'joined in screen order, graded once');
});

// Read by hand on 27 Dec: in E13's window the Live ear replayed E12's question ("replaced by transcript") and the app answered it again.
// It is a second answer to E12, not an answer to the small talk.
test('late turn: o1 turn 83 goes to E12 and makes it doubled; E13 does not count as answered', { skip }, async () => {
    const r = (await flight('o1')).result;
    assert.deepEqual(r.lateTurns, [{ turn: 83, playing: 'E13', item: 'E12', doubled: true }]);
    assert.deepEqual((await mark('o1', 'doubled')).ids, ['E12']);
    assert.equal(await answered('o1', 'E13'), 0);
    assert.equal((await mark('o1', 'smallTalk')).status, 'green');
});

test('late turn: stress-4l turn 65 is an extra answer, inside no item', { skip }, async () => {
    const r = (await flight('s4l')).result;
    assert.ok(r.extraTurns.some((x) => x.turn === 65 && x.playing === 'C16'));
    assert.ok((await mark('s4l', 'doubled')).ids.includes('extra(t65,C16)'));
    assert.ok(!(await item('s4l', 'C16')).answers.some((a) => a.turn === 65));
});

// Turn 61 is the tail of C14 itself, heard late: all its words are C14's and C14 has no other answer, so it stays there.
test('late turn: stress-4l turn 61 stays with C14; 65 stays extra', { skip }, async () => {
    const r = (await flight('s4l')).result;
    assert.deepEqual(r.lateStayed.filter((x) => x.turn === 61), [{ turn: 61, playing: 'C14', item: 'C14', share: 1 }]);
    assert.deepEqual(r.extraTurns.map((x) => x.turn), [65]);
    assert.equal(await answered('s4l', 'C14'), 1);
    assert.deepEqual((await mark('s4l', 'lost')).ids, ['A10']);
});

test('lost: o1 A10 only, known for Version 1 and red as Version 2', { skip }, async () => {
    assert.deepEqual(await mark('o1', 'lost'), { id: 'lost', status: 'known', value: 1, ids: ['A10'] });
    assert.equal((await mark('o1', 'lost', 2)).status, 'red');
    for (const k of ['w1', 'h1']) assert.equal((await mark(k, 'lost')).status, 'green', k);
});

test('replaced: g1 D05 and D07; o1 and w1 none', { skip }, async () => {
    assert.deepEqual((await mark('g1', 'replaced')).ids, ['D05', 'D07']);
    for (const k of ['o1', 'w1']) assert.equal((await mark(k, 'replaced')).status, 'green', k);
});

test('noise time: stress-38 and stress-4l red; v2p1, g1p1, w1, o1 green', { skip }, async () => {
    for (const [k, ms] of [['s38', 3742], ['s4l', 3973]]) { const m = await mark(k, 'decisionNoise'); assert.equal(m.status, 'red', k); assert.equal(m.value, ms, k); }
    for (const k of ['v2p1', 'g1p1', 'w1', 'o1']) assert.equal((await mark(k, 'decisionNoise')).status, 'green', k);
});

// g1 is not a known-good case for noise (w1 is): the user waited until the shown answer, so its dispatch counts.
test('noise time: g1 red, its aborted first attempt on C13 listed; w1 the known-good at 580 ms', { skip }, async () => {
    const m = await mark('g1', 'decisionNoise');
    assert.deepEqual([m.status, m.value], ['red', 2792]);
    const a = await mark('g1', 'abortedFirstAttempts');
    assert.ok(a.ids.includes('C13(t57)'));
    assert.match(a.note, /C13 first 1370 ms, counted 4304 ms/);
    const good = await mark('w1', 'decisionNoise');
    assert.deepEqual([good.status, good.value], ['green', 580]);
});

test('quiet decision: the kept S60 items reproduce the reviewed slowest 10%, inside their marks', { skip }, async () => {
    for (const k of ['g1', 'g1p1', 'o1', 'w1', 'v2p1', 'v2f2']) assert.equal((await mark(k, 'decisionQuiet')).status, 'green', k);
    assert.match((await mark('o1', 'decisionQuiet')).note, /slowest10=3274/);
});

test('lookup time: g1p1 red, w1 and o1 green', { skip }, async () => {
    assert.equal((await mark('g1p1', 'askModel')).status, 'red');
    for (const k of ['w1', 'o1']) assert.equal((await mark(k, 'askModel')).status, 'green', k);
});

test('wrong screenshot: g1, g1p1, o1 show 1 (known in V1); w1 shows 0', { skip }, async () => {
    for (const k of ['g1', 'g1p1', 'o1']) { const m = await mark(k, 'wrongScreenshot'); assert.equal(m.value, 1, k); assert.equal(m.status, 'known', k); }
    assert.equal((await mark('w1', 'wrongScreenshot')).value, 0);
});

test('every part: B02 red in stress-38 and stress-4l; o1 and w1 section B none, with B06, B17 and B18 green', { skip }, async () => {
    for (const k of ['s38', 's4l']) { const m = await mark(k, 'parts'); assert.equal(m.status, 'red', k); assert.deepEqual(m.ids, ['B02.2'], k); }
    for (const k of ['o1', 'w1']) assert.deepEqual((await mark(k, 'parts')).ids, [], k);
});

test('void: v2f2 at 38 writer refusals; o1 not void although Groq ran out', { skip }, async () => {
    assert.match((await flight('v2f2')).result.void.join(), /day limit of a writer .*38 refusals/);
    const o1 = (await flight('o1')).result;
    assert.deepEqual(o1.void, []);
    assert.equal(typeof o1.groqOutMinute, 'number');
});

test('void: v2e4 and v2e5 (the fault never fired) void; v2e6 not', { skip: !fs.existsSync(path.join(LAB, 'night-1224/rec/out/v2e6')) && 'no drill logs' }, () => {
    const log = (k) => { const f = path.join(LAB, 'night-1224/rec/out', k, 'm1.debug.log'); return fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : ''; };
    for (const k of ['v2e4', 'v2e5']) assert.match(voidRules({ log: log(k), expected: ['router-out'] }).reasons.join(), /fault did not fire: router-out/, k);
    assert.deepEqual(voidRules({ log: log('v2e6'), expected: ['router-out'] }).reasons, []);
});

test('cue missing: g1p1 red; o1, w1, h1 green with the on-screen and hidden counts of the 27 Dec cue report', { skip }, async () => {
    const bad = await mark('g1p1', 'cuePresent');
    assert.equal(bad.status, 'red');
    assert.deepEqual(bad.ids, ['C14(t58)']);
    for (const [k, on, hidden] of [['o1', 33, 8], ['w1', 33, 8], ['h1', 29, 1]]) {
        const m = await mark(k, 'cuePresent');
        assert.equal(m.status, 'green', k);
        assert.match(m.note, new RegExp(`on screen ${on}, hidden behind 4 Live ${hidden}, refused 0`), k);
    }
});

// ---- doctored copies of w1, made here, one per kind ----
const tmp = () => { fs.mkdirSync(path.join(PRIV, 'scorer-tests'), { recursive: true }); return fs.mkdtempSync(path.join(PRIV, 'scorer-tests', 'p-')); };
async function doctored(edit, screen) {
    const dir = tmp();
    try {
        fs.copyFileSync(path.join(run('w1'), 'interview60.timeline.json'), path.join(dir, 'interview60.timeline.json'));
        const lines = fs.readFileSync(path.join(run('w1'), 'natively_debug.log'), 'utf8').split('\n');
        fs.writeFileSync(path.join(dir, 'natively_debug.log'), edit(lines).join('\n'));
        if (screen) fs.writeFileSync(path.join(dir, 'interview60.screen.json'), JSON.stringify(screen));
        const s = await score({ runDir: dir, version: 2, set: 'stress60', gold: FLY });
        return Object.fromEntries(s.result.marks.map((m) => [m.id, m]));
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
/** A pipeline-shown, single-turn item of w1 and the line numbers of its turn. */
async function target(lines) {
    const s = await flight('w1');
    const i = s.pairs.items.find((x) => x.id[0] === 'A' && x.own.length === 1 && !x.own[0].hidden && x.own[0].completed && x.meta.route === 'HARD');
    const turn = i.own[0].turn, at = (re) => lines.findIndex((l) => re.test(l));
    const dispatch = at(new RegExp(`\\[Router\\] dispatch turn=${turn} `)), end = at(new RegExp(`answer end turn=${turn} kind=completed`));
    let full = end; while (!/\[Answer\] full: /.test(lines[full])) full--;
    let asked = dispatch; while (!/\[Main\] dispatch: answer /.test(lines[asked])) asked--;
    return { id: i.id, turn, dispatch, end, full, asked, t: i.own[0] };
}

test('doctored w1: untouched copy is green on doubled, empty, stray', { skip }, async () => {
    const m = await doctored((l) => l);
    for (const id of ['doubled', 'empty', 'stray']) assert.equal(m[id].status, 'green', id);
});

test('doctored w1: the same question answered twice is doubled', { skip }, async () => {
    let id;
    const m = await doctored((lines) => {
        const s = cacheT; id = s.id;
        const later = (l) => l.replace(`dispatch turn=${s.turn} `, 'dispatch turn=999 ').replace(`end turn=${s.turn} `, 'end turn=999 ');
        lines.splice(s.end + 1, 0, ...[s.asked, s.dispatch, s.full, s.end].map((n) => later(lines[n])));
        return lines;
    });
    assert.equal(m.doubled.status, 'red');
    assert.deepEqual(m.doubled.ids, [id]);
});

test('doctored w1: an empty answer and a stray mark are red', { skip }, async () => {
    const s = cacheT;
    const empty = await doctored((lines) => { lines.splice(s.full, 1); return lines; });
    assert.equal(empty.empty.status, 'red');
    assert.deepEqual(empty.empty.ids, [`${s.id}(t${s.turn})`]);
    const stray = await doctored((lines) => { lines[s.full] = lines[s.full].replace(/\[Answer\] full: "/, '[Answer] full: "__CUES__ '); return lines; });
    assert.equal(stray.stray.status, 'red');
    assert.deepEqual(stray.stray.ids, [`${s.id}(t${s.turn})`]);
});

test('doctored w1: screen against log, all there is green, one answer gone is red', { skip }, async () => {
    const s = await flight('w1');
    const bodies = s.pairs.turns.filter((t) => t.item && t.completed).map((t, order) => ({ order, text: t.text, size: 14 }));
    assert.equal((await doctored((l) => l, bodies)).screen.status, 'green');
    const gone = await doctored((l) => l, bodies.filter((b) => b.text !== cacheT.t.text));
    assert.equal(gone.screen.status, 'red');
    assert.deepEqual(gone.screen.ids, [`${cacheT.id}(t${cacheT.turn})`]);
});

test('doctored g1: D06\'s words missing from the supersede shows D06 as lost (REVIEW-2 M5)', { skip }, async () => {
    const dir = tmp();
    try {
        const d06 = (await item('g1', 'D06')).answers[0].asked;
        fs.copyFileSync(path.join(run('g1'), 'interview60.timeline.json'), path.join(dir, 'interview60.timeline.json'));
        const log = fs.readFileSync(path.join(run('g1'), 'natively_debug.log'), 'utf8').split('\n')
            .map((l) => (/dispatch: supersede /.test(l) && l.includes(` question=${JSON.stringify(d06)}`) ? l.slice(0, l.lastIndexOf(' question=')) + ' question="something else entirely"' : l));
        fs.writeFileSync(path.join(dir, 'natively_debug.log'), log.join('\n'));
        const s = await score({ runDir: dir, version: 1, set: 'stress60', gold: FLY });
        assert.ok(s.result.marks.find((m) => m.id === 'lost').ids.includes('D06'));
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

let cacheT;
test.before(async () => { if (!skip) cacheT = await target(fs.readFileSync(path.join(run('w1'), 'natively_debug.log'), 'utf8').split('\n')); });

test('one command each scores o1, w1, v2p1 and g1p1, and score.json holds no text', { skip }, () => {
    for (const k of ['o1', 'w1', 'v2p1', 'g1p1']) {
        const out = tmp();
        try {
            const p = spawnSync(process.execPath, [path.join(HERE, 'score.mjs'), run(k), '--version', String(VERSION[k]), '--set', 'stress60', '--out', out, '--gold', FLY], { encoding: 'utf8' });
            // red and void runs end non-zero (w1 is the only clean one of the four)
            assert.equal(p.status, { o1: 1, w1: 0, v2p1: 1, g1p1: 1 }[k], `${k} exit ${p.status}: ${p.stderr}`);
            for (const f of ['score.json', 'SCORE.md', 'pairs.answers.json', 'pairs.cues.json']) assert.ok(fs.existsSync(path.join(out, f)), `${k} ${f}`);
            const answers = JSON.parse(fs.readFileSync(path.join(out, 'pairs.answers.json'), 'utf8')).items;
            const plain = fs.readFileSync(path.join(out, 'score.json'), 'utf8') + fs.readFileSync(path.join(out, 'SCORE.md'), 'utf8');
            for (const a of answers) for (const text of [a.question, a.heard, a.answer]) if (text.length > 20) assert.ok(!plain.includes(text.slice(0, 20)), `${k} ${a.key}: text in a plain file`);
        } finally { fs.rmSync(out, { recursive: true, force: true }); }
    }
});

test('the recorded flights ran with Context on: private, refused outside the private folder', { skip }, async () => {
    for (const k of Object.keys(DIR)) assert.equal((await flight(k)).result.private, true, k);
    const out = fs.mkdtempSync(path.join(os.tmpdir(), 'ts3-open-'));
    try {
        const p = spawnSync(process.execPath, [path.join(HERE, 'score.mjs'), run('w1'), '--version', '2', '--set', 'stress60', '--out', path.join(out, 'o'), '--gold', FLY], { encoding: 'utf8' });
        assert.equal(p.status, 2);
        assert.match(p.stderr, /REFUSED/);
        assert.ok(!fs.existsSync(path.join(out, 'o')));
    } finally { fs.rmSync(out, { recursive: true, force: true }); }
});
