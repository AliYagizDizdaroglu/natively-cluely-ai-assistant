// cal-live.mjs: known-answer calibration of the af Live scorer (rule 8): (1) event reconstruction and routing classification on a SYNTHETIC run file in the run-app format (HARD, EASY, LATE, NONE, garbled,
// text slicing with early output), (2) bars-live.mjs bars/guards/verdict, each broken one by one. NO network, NO model; writes only a temp folder. Prints ids and counts only.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { armRows, itemEvents } from './score-live.mjs';
import { liveBars, verdictOf, scoredSet } from './bars-live.mjs';

const results = [];
const ck = (name, cond, extra = '') => { results.push({ name, ok: !!cond }); console.log(`${cond ? 'OK  ' : 'FAIL'} ${name}${extra ? `  [${extra}]` : ''}`); };
const throws = (f) => { try { f(); return false; } catch { return true; } };

// ---- (1) a synthetic run: item -> [{atAfterClipEnd, text}] ; the real items.json ids are used for the route
const SP = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp';
const items = JSON.parse(fs.readFileSync(`${SP}/live40/items.json`, 'utf8')).items;
const plan = {}; // id -> { turns: [[ms, text], ...], early?: text }
items.forEach((it, i) => { plan[it.id] = { turns: [[600 + i, 'Use a queue, because it keeps order and is simple to reason about under load.']] }; });
plan[items[0].id] = { turns: [[700, 'Hard. ']] };                                    // HARD
plan[items[1].id] = { turns: [[2600, 'Use a queue here and it just works fine for this.']] };   // LATE
plan[items[2].id] = { turns: [] };                                                    // NONE
plan[items[3].id] = { turns: [[800, 'hard.hard ']] };                                 // garbled
plan[items[4].id] = { early: 'Okay. ', turns: [[900, 'Use a cache.']] };              // early output before the clip ended, then an answer
function fake() {
    const events = [], answers = {};
    let t = 0;
    for (const it of items) {
        const p = plan[it.id];
        events.push({ t, item: it.id, kind: 'clipStart' });
        if (p.early) { events.push({ t: t + 10, item: it.id, kind: 'outputTx', chars: p.early.length }); }
        t += 5000;
        const ce = t; events.push({ t, item: it.id, kind: 'clipEnd' });
        let full = '';
        for (const [ms, txt] of p.turns) { events.push({ t: ce + ms, item: it.id, kind: 'outputTx', chars: txt.length }); full += txt; }
        if (p.turns.length) { events.push({ t: ce + 3000, item: it.id, kind: 'generationComplete' }); events.push({ t: ce + 3100, item: it.id, kind: 'turnComplete' }); }
        events.push({ t: ce + 9000, item: it.id, kind: 'itemDone' });
        answers[it.id] = { text: full, textBeforeClipEnd: p.early ?? '', chain: it.chain, route: it.route };
        t = ce + 12000;
    }
    const metrics = Object.fromEntries(items.map((it) => [it.id, { lastOutputTextMs: plan[it.id].turns.length ? plan[it.id].turns.at(-1)[0] : null }]));
    return { run: { events, metrics, sessions: [], chains: [], dry: false }, answers: { answers } };
}
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'af-cal-live-'));
const f = fake();
fs.writeFileSync(`${dir}/x.json`, JSON.stringify(f.run)); fs.writeFileSync(`${dir}/x.answers.json`, JSON.stringify(f.answers));
const { rows } = await armRows('x', dir);
ck('classify: a first word "Hard" on time is HARD', rows[items[0].id].cls === 'HARD' && !rows[items[0].id].garbled);
ck('classify: an answer whose first word arrives after the 2000 ms deadline is LATE', rows[items[1].id].cls === 'LATE');
ck('classify: no output is NONE', rows[items[2].id].cls === 'NONE');
ck('classify: "hard.hard" is HARD and garbled', rows[items[3].id].cls === 'HARD' && rows[items[3].id].garbled === true);
ck('classify: an ordinary on-time answer is EASY with its words counted and its start/end times', rows[items[5].id].cls === 'EASY' && rows[items[5].id].words === 15 && rows[items[5].id].startMs === 605 && rows[items[5].id].endMs === 605, `${rows[items[5].id].words}w ${rows[items[5].id].startMs}/${rows[items[5].id].endMs}`);
ck('slicing: early output before the clip ended does not leak into the answer text or the start time', rows[items[4].id].text.endsWith('Use a cache.') && rows[items[4].id].startMs === 900);
ck('slicing can fail: a text whose length disagrees with its events throws', throws(() => itemEvents(f.run, { text: 'x', textBeforeClipEnd: '' }, items[5].id)));
ck('a not-played item is NOTPLAYED, not scored', itemEvents({ events: [{ t: 0, item: 'Z', kind: 'clipStart' }] }, {}, 'Z') === null);

// ---- (2) bars
const ids = items.map((i) => i.id);
const EASYIDS = items.filter((i) => i.route === 'EASY').map((i) => i.id), HARDIDS = items.filter((i) => i.route === 'HARD').map((i) => i.id);
const G = (c, o) => ({ correctness: c, on_topic: o, delivery: 2 });
function base() {
    const r = { B0: {}, L1: {} }, g = { B0: {}, L1: {} };
    for (const a of ['B0', 'L1']) for (const it of items) {
        const easy = it.route === 'EASY';
        r[a][it.id] = { route: it.route, cls: easy ? 'EASY' : 'HARD', garbled: false, words: easy ? (a === 'B0' ? 40 : 33) : 0, startMs: easy ? 700 : 600, endMs: 3000, text: 'x' };
        if (easy) g[a][it.id] = [G(2, 2), G(2, 2)];
    }
    return { r, g };
}
const b0 = base(), out0 = liveBars(b0.r, b0.g);
ck('synthetic pass: S is the 20 roster-EASY items, all 6 bars/guards pass, verdict PASS', out0.S.length === 20 && out0.bars.length === 6 && out0.bars.every((b) => b.pass) && verdictOf(out0.bars).verdict === 'PASS', out0.bars.filter((b) => !b.pass).map((b) => b.id).join(','));
const brk = (name, mut, expectFail, expectVerdict) => {
    const d = base(); mut(d);
    const o = liveBars(d.r, d.g), failed = o.bars.filter((x) => !x.pass).map((x) => x.id), v = verdictOf(o.bars).verdict;
    ck(`break ${name}: fails exactly [${expectFail}] -> ${expectVerdict}`, JSON.stringify(failed) === JSON.stringify(expectFail) && v === expectVerdict, `got [${failed}] ${v}`);
};
brk('LB1 (a new wrong on an S item)', (d) => { d.g.L1[EASYIDS[0]] = [G(0, 2), G(2, 2)]; }, ['LB1', 'LB2'].filter((x) => x === 'LB1'), 'FAIL');
brk('LB1 (a new wrong on an L1-only EASY-routed HARD item)', (d) => { d.r.L1[HARDIDS[0]].cls = 'EASY'; d.r.L1[HARDIDS[0]].words = 30; d.g.L1[HARDIDS[0]] = [G(0, 2), G(2, 2)]; }, ['LB1'], 'FAIL');
brk('LB1 (an EASY-routed answer left ungraded)', (d) => { delete d.g.L1[EASYIDS[0]]; }, ['LB1'], 'FAIL');
brk('LB2 (acceptable 3 below B0)', (d) => { for (const id of EASYIDS.slice(0, 3)) d.g.L1[id] = [G(2, 1), G(2, 2)]; }, ['LB2'], 'FAIL');
brk('LB3 (words 35 > 0.85 x 40 = 34: words only)', (d) => { for (const id of EASYIDS) d.r.L1[id].words = 35; }, ['LB3'], 'INCONCLUSIVE');
brk('LB4 (start +301 ms)', (d) => { for (const id of EASYIDS) d.r.L1[id].startMs += 301; }, ['LB4'], 'FAIL');
brk('LG5 (one garbled token in L1)', (d) => { d.r.L1[HARDIDS[0]].garbled = true; }, ['LG5'], 'FAIL');
brk('LG6 (7 HARD items routed EASY in L1)', (d) => { for (const id of HARDIDS.slice(0, 7)) { d.r.L1[id].cls = 'EASY'; d.r.L1[id].words = 30; d.g.L1[id] = [G(2, 2), G(2, 2)]; } }, ['LG6'], 'FAIL');
{
    const d = base(); for (const id of EASYIDS) d.r.L1[id].startMs += 300;
    ck('boundary: start exactly +300 ms passes LB4', liveBars(d.r, d.g).bars.find((b) => b.id === 'LB4').pass);
    const e = base(); for (const id of EASYIDS) e.r.L1[id].words = 34; for (const id of EASYIDS.slice(0, 2)) e.g.L1[id] = [G(2, 1), G(2, 2)];
    const o = liveBars(e.r, e.g).bars;
    ck('boundary: acceptable exactly B0 - 2 passes LB2 and words exactly 0.85 x B0 passes LB3', o.find((b) => b.id === 'LB2').pass && o.find((b) => b.id === 'LB3').pass);
    const h = base(); for (const id of HARDIDS.slice(0, 6)) { h.r.L1[id].cls = 'EASY'; h.r.L1[id].words = 30; h.g.L1[id] = [G(2, 2), G(2, 2)]; }
    ck('boundary: exactly 6 HARD routed EASY passes LG6', liveBars(h.r, h.g).bars.find((b) => b.id === 'LG6').pass);
    const s = base(); s.r.B0[EASYIDS[0]].cls = 'HARD'; delete s.g.B0[EASYIDS[0]];
    ck('S excludes an item that is EASY in only one arm', scoredSet(s.r).length === 19 && !scoredSet(s.r).includes(EASYIDS[0]));
}
ck('verdict: FAIL beats INCONCLUSIVE; words alone is INCONCLUSIVE', verdictOf([{ id: 'LB3', pass: false }, { id: 'LG6', pass: false }]).verdict === 'FAIL' && verdictOf([{ id: 'LB3', pass: false }]).verdict === 'INCONCLUSIVE' && verdictOf([{ id: 'LB1', pass: true }]).verdict === 'PASS');
fs.rmSync(dir, { recursive: true, force: true });
const bad = results.filter((r) => !r.ok);
console.log(bad.length ? `CAL-LIVE FAIL: ${bad.length} of ${results.length}: ${bad.map((b) => b.name).join(' | ')}` : `CAL-LIVE PASS: ${results.length} checks`);
process.exit(bad.length ? 1 : 0);
