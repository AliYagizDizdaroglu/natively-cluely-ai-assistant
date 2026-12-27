// cal-live-r2.mjs (copy of cal-live.mjs 9491c73c39a0 + KA1-KA10 of amendment S5-live-r2; --old runs it against the original af\live copies): known-answer calibration of the af Live scorer (rule 8): (1) event reconstruction and routing classification on a SYNTHETIC run file in the run-app format (HARD, EASY, LATE, NONE, garbled,
// text slicing with early output), (2) bars-live.mjs bars/guards/verdict, each broken one by one. NO network, NO model; writes only a temp folder. Prints ids and counts only.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

// ---- r2: --old runs the whole file against the ORIGINAL aflive copies (the fail-before runs of amendment S5-live-r2 section 9); default = the T1/T2 copies next to this file.
const OLD = process.argv.includes('--old');
const HERE = path.dirname(fileURLToPath(import.meta.url));
const AFL = path.resolve(HERE, '..', 'live');
const SL = await import(pathToFileURL(OLD ? path.join(AFL, 'score-live.mjs') : path.join(HERE, 'score-live.mjs')).href);
const BL = await import(pathToFileURL(OLD ? path.join(AFL, 'bars-live.mjs') : path.join(HERE, 'bars-live.mjs')).href);
const { armRows, itemEvents } = SL;
const { liveBars, verdictOf, scoredSet } = BL;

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
ck('synthetic pass: S is the 20 roster-EASY items, all 8 bars/guards pass, verdict PASS', out0.S.length === 20 && out0.bars.length === (OLD ? 6 : 8) && out0.bars.every((b) => b.pass) && verdictOf(out0.bars).verdict === 'PASS', out0.bars.filter((b) => !b.pass).map((b) => b.id).join(','));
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

// =====================================================================================================================
// r2: known-answer tests KA1-KA10 + tally keys (amendment S5-live-r2 section 4 / 9). On the VOID pair (af\live\runs) ONLY refusals, early ids and export ids are printed (RC8): never liveBars, tally or --rows output.
// =====================================================================================================================
const VOIDDIR = path.join(AFL, 'runs');
const readJ = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const lines = (txt) => String(txt ?? '').split('\n');
const voidRun = (n) => readJ(`${VOIDDIR}/af-${n}.json`);
/** child runner: returns the REFUSED lines only (ids), the exit code and the first stderr line (truncated); stdout is otherwise discarded (RC8). */
function child(script, args) {
    const r = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
    return { code: r.status, refused: lines(r.stdout).filter((l) => l.startsWith('REFUSED:')), err: lines(r.stderr).find((l) => l.trim())?.slice(0, 160) ?? '' };
}
/** OLD mode only: the ORIGINAL score-live/bars-live with nothing changed but the import paths made absolute (the originals read ${HERE}/runs, so HERE = a temp dir). */
function oldCopy(tmp) {
    const benchAbs = path.resolve(AFL, '..', 'bench'), benchUrl = pathToFileURL(benchAbs).href, benchDir = benchAbs.replaceAll('\\', '/');
    for (const f of ['score-live.mjs', 'bars-live.mjs']) {
        let s = fs.readFileSync(path.join(AFL, f), 'utf8');
        s = s.replaceAll("'../bench/", `'${benchUrl}/`).replaceAll('${HERE}/../bench/', `${benchDir}/`);
        fs.writeFileSync(path.join(tmp, f), s);
    }
    return path.join(tmp, 'score-live.mjs');
}
/** runs/ under tmp = the VOID pair (one mutation applied in memory) */
function stage(tmp, mutate) {
    fs.mkdirSync(`${tmp}/runs`, { recursive: true });
    const runs = { B0: voidRun('B0'), L1: voidRun('L1') };
    mutate?.(runs);
    for (const a of ['B0', 'L1']) { fs.writeFileSync(`${tmp}/runs/af-${a}.json`, JSON.stringify(runs[a])); fs.copyFileSync(`${VOIDDIR}/af-${a}.answers.json`, `${tmp}/runs/af-${a}.answers.json`); }
}
/** integrity of one arm of the (mutated) VOID pair -> { problems, incompleteNormal } in both modes (old: derived from the original CLI's REFUSED lines naming that arm). */
function integ(arm, mutate) {
    const runs = { B0: voidRun('B0'), L1: voidRun('L1') };
    mutate?.(runs);
    if (!OLD) { const r = SL.integrityProblems(runs[arm], arm); return { problems: r.problems, incompleteNormal: r.incompleteNormal }; }
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'af-ka-old-'));
    try { stage(tmp, mutate); const c = child(oldCopy(tmp), ['--rows']); return { problems: c.refused.filter((l) => l.startsWith(`REFUSED: ${arm}`)), incompleteNormal: [] }; }
    finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}
const c18 = (run) => run.sessions.find((s) => s.chain === 'C18');
const idsIn = (p) => (String(p).match(/\[[^\]]*\]/) ?? ['(refused)'])[0];

{   // KA1
    const r = integ('L1');
    ck('KA1 VOID af-L1: 0 integrity problems, C18 listed as a normal-close incomplete session (old: refuses C18)', r.problems.length === 0 && r.incompleteNormal.includes('C18'), `problems ${r.problems.length} ${r.problems.map(idsIn).join('')}; normal-close incomplete [${r.incompleteNormal}]`);
}
{   // KA2 (R)
    const r = integ('L1', (runs) => { c18(runs.L1).abnormal = true; });
    ck('KA2 (R) VOID af-L1 with C18 abnormal: still refuses (abnormal AND incomplete)', r.problems.length > 0, `problems ${r.problems.length} ${r.problems.map(idsIn).join('')}`);
}
{   // KA3
    const r = integ('B0', (runs) => { runs.B0.systemSha12 = runs.L1.systemSha12; });
    ck('KA3 VOID af-B0 carrying L1\'s systemSha12: refuses on systemSha12 (old: accepted)', r.problems.length > 0 && r.problems.some((p) => /systemSha12/.test(p)), `problems ${r.problems.length}`);
}

// ---- synthetic runs through the REAL armRows (so `early` and startMs come from the code under test)
function synth(overrides) {   // id -> { early?: pre-clipEnd text, earlyTurn?: true (a turnComplete before clipEnd), turns: [[ms, text]] }
    const events = [], answers = {};
    let t = 0;
    for (const it of items) {
        const p = overrides[it.id] ?? { turns: [[600, 'Use a queue, because it keeps order and is simple to reason about under load.']] };
        events.push({ t, item: it.id, kind: 'clipStart' });
        if (p.early) events.push({ t: t + 10, item: it.id, kind: 'outputTx', chars: p.early.length });
        if (p.earlyTurn) { events.push({ t: t + 700, item: it.id, kind: 'generationComplete' }); events.push({ t: t + 710, item: it.id, kind: 'turnComplete' }); }
        t += 5000;
        const ce = t; events.push({ t, item: it.id, kind: 'clipEnd' });
        let full = '';
        for (const [ms, txt] of p.turns) { events.push({ t: ce + ms, item: it.id, kind: 'outputTx', chars: txt.length }); full += txt; }
        if (p.turns.length) { events.push({ t: ce + 3000, item: it.id, kind: 'generationComplete' }); events.push({ t: ce + 3100, item: it.id, kind: 'turnComplete' }); }
        events.push({ t: ce + 9000, item: it.id, kind: 'itemDone' });
        answers[it.id] = { text: full, textBeforeClipEnd: p.early ?? '', chain: it.chain, route: it.route };
        t = ce + 12000;
    }
    const metrics = Object.fromEntries(items.map((it) => [it.id, { lastOutputTextMs: overrides[it.id] ? (overrides[it.id].turns.at(-1)?.[0] ?? null) : 600 }]));
    return { run: { events, metrics, sessions: [], chains: [], dry: false }, answers: { answers } };
}
async function synthRows(overrides) {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'af-ka-syn-'));
    try { const f2 = synth(overrides); fs.writeFileSync(`${d}/y.json`, JSON.stringify(f2.run)); fs.writeFileSync(`${d}/y.answers.json`, JSON.stringify(f2.answers)); return (await armRows('y', d)).rows; }
    finally { fs.rmSync(d, { recursive: true, force: true }); }
}
const earlyIds = (rs) => Object.keys(rs).filter((id) => rs[id].early);

{   // KA4
    const e = {};
    for (const a of ['B0', 'L1']) e[a] = earlyIds((await armRows(`af-${a}`, VOIDDIR)).rows);
    ck('KA4 VOID pair (94 rows): early = exactly {L1:RH14}, B0 none (old: no early field)', JSON.stringify(e) === JSON.stringify({ B0: [], L1: ['RH14'] }), `early ids B0 [${e.B0}] L1 [${e.L1}]`);
}

// ---- synthetic bar inputs (base() as above); EP = a row the way armRows gives an EARLY-END with no text (class NONE)
const ROUTEOF = Object.fromEntries(items.map((i) => [i.id, i.route]));
const EP = (id) => ({ route: ROUTEOF[id], cls: 'NONE', garbled: false, words: 0, startMs: Infinity, endMs: null, text: '', early: true });
{   // KA5
    const d = base(), e = EASYIDS[0];
    d.r.L1[e] = EP(e); delete d.g.L1[e];
    const o = liveBars(d.r, d.g), lb2 = o.bars.find((b) => b.id === 'LB2'), lb1 = o.bars.find((b) => b.id === 'LB1');
    ck('KA5 roster-EASY id early in L1 (B0 EASY acceptable): id in S, L1 not acceptable, not wrong (old: id outside S)', o.S.includes(e) && /B0 20 L1 19/.test(lb2.detail) && lb1.pass, `in S ${o.S.includes(e)}; ${lb2.detail.slice(0, 60)}; LB1 ${lb1.pass}`);
}
{   // KA6
    const mk = (n) => { const d = base(); for (const id of HARDIDS.slice(0, n)) d.r.L1[id] = EP(id); return liveBars(d.r, d.g); };
    const two = mk(2), one = mk(1), g2 = two.bars?.find((b) => b.id === 'LG7'), g1 = one.bars?.find((b) => b.id === 'LG7');
    ck('KA6 EARLY-END B0 0 / L1 2: LG7 FAIL (verdict FAIL); L1 1: LG7 PASS (verdict PASS) (old: no LG7)', !!g2 && !!g1 && g2.pass === false && g1.pass === true && verdictOf(two.bars).verdict === 'FAIL' && verdictOf(one.bars).verdict === 'PASS', `LG7 present ${!!g2}`);
}
{   // KA7
    const mk = (n) => { const d = base(); for (const id of EASYIDS.slice(0, n)) d.r.L1[id].to = true; return liveBars(d.r, d.g); };
    const two = mk(2), one = mk(1), g2 = two.bars.find((b) => b.id === 'LG8'), g1 = one.bars.find((b) => b.id === 'LG8');
    ck('KA7 TO counts B0 0 / L1 2: LG8 FAIL (verdict FAIL); 0 / 1: LG8 PASS (verdict PASS) (old: no LG8)', !!g2 && !!g1 && g2.pass === false && g1.pass === true && verdictOf(two.bars).verdict === 'FAIL' && verdictOf(one.bars).verdict === 'PASS', `LG8 present ${!!g2}`);
}
{   // KA8: the early EASY-class row comes out of the real armRows (startMs is what the code under test produces: old null, new +Infinity)
    const e = EASYIDS[0];
    const row = (await synthRows({ [e]: { early: 'Use caching.', earlyTurn: true, turns: [] } }))[e];
    const a = base(); a.r.L1[e] = { ...a.r.L1[e], ...row, route: 'EASY' }; delete a.g.L1[e];
    const oa = liveBars(a.r, a.g), lb4a = oa.bars.find((b) => b.id === 'LB4');
    const b = base(); for (const id of EASYIDS.slice(0, 11)) { b.r.L1[id] = { ...b.r.L1[id], ...row, route: 'EASY' }; delete b.g.L1[id]; }
    const ob = liveBars(b.r, b.g), lb4b = ob.bars.find((x) => x.id === 'LB4');
    ck('KA8 an early EASY-class row: start +Infinity ranked last (1 of 20 early: p50 unchanged, no NaN; 11 of 20: LB4 FAIL), LB3 n excludes the pair (old: null start, pair counted)',
        row.cls === 'EASY' && row.early === true && row.startMs === Infinity && oa.S3?.length === 19 && lb4a.pass && !/NaN|null/.test(lb4a.detail) && lb4b.pass === false && /L1 Infinity/.test(lb4b.detail),
        `row cls ${row.cls} early ${row.early} startMs ${row.startMs}; LB3 n ${oa.S3?.length}; LB4(1 early) ${lb4a.pass}; LB4(11 early) ${lb4b.pass}`);
}
{   // KA9: --export on the VOID af-L1 in a temp dir (old: C18 patched complete so that the original reaches its export)
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'af-ka-exp-'));
    try {
        let script, args;
        if (OLD) { stage(tmp, (runs) => { c18(runs.L1).complete = true; }); script = oldCopy(tmp); args = ['--export']; }
        else { stage(tmp); script = path.join(HERE, 'score-live.mjs'); args = ['--export', '--dir', tmp, '--names', 'af-B0,af-L1']; }
        const c = child(script, args);
        const kp = `${tmp}/keyhold/key-live.json`;
        const key = fs.existsSync(kp) ? readJ(kp) : null;
        const ex = key ? { B0: Object.values(key).filter((v) => v.arm === 'B0').length, L1: Object.values(key).filter((v) => v.arm === 'L1').length, rh14L1: Object.values(key).some((v) => v.arm === 'L1' && v.id === 'RH14') } : null;
        ck('KA9 VOID af-L1 --export (temp dir, deleted): RH14 not exported (old: RH14 exported)', !!ex && ex.rh14L1 === false, ex ? `export ids B0 ${ex.B0} L1 ${ex.L1}; RH14 in L1 export ${ex.rh14L1}` : `no export written; exit ${c.code}; refusals [${c.refused.map((l) => l.slice(0, 120))}] ${c.err}`);
    } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}
{   // KA10
    const e = EASYIDS[1];
    const row = (await synthRows({ [e]: { earlyTurn: true, turns: [] } }))[e];
    ck('KA10 a turnComplete before clipEnd, NO outputTx at all and none after: early true (old: no early field)', row.early === true, `early ${row.early} cls ${row.cls}`);
}
{   // row.to comes from rl.mjs restating().b via armRows (extra check, not in the amendment's KA list)
    const e = EASYIDS[2], q = items.find((i) => i.id === e).text, w = (q.toLowerCase().match(/[a-z]+/g) ?? []).find((x) => x.length > 4 && !['which', 'would', 'should', 'could', 'about'].includes(x));
    const rs = await synthRows({ [e]: { turns: [[600, `To ${w} this, you can use a queue.`]] }, [EASYIDS[3]]: { turns: [[600, 'Use a queue, because it keeps order.']] } });
    ck('extra: armRows row.to is true for a "To <question word>, ..." answer and false for a direct one (old: no to field)', rs[e].to === true && rs[EASYIDS[3]].to === false, `to ${rs[e].to} / ${rs[EASYIDS[3]].to}`);
}
{   // tally keys, synthetic rows only
    const d = base(); d.r.L1[EASYIDS[0]].to = true; d.r.L1[HARDIDS[0]] = EP(HARDIDS[0]);
    const run = { sessions: [{ chain: 'C01', attempt: 1 }, { chain: 'C01', attempt: 2 }, { chain: 'C02', attempt: 1 }] };
    let keys = null, t = null;
    if (SL.tallyArm) { t = SL.tallyArm({ rows: d.r, run, arm: 'L1', S: scoredSet(d.r) }); keys = Object.keys(t); }
    const srcKeys = OLD ? ['RLall', 'RLS', 'spikeRestateS'].filter((k) => fs.readFileSync(path.join(AFL, 'score-live.mjs'), 'utf8').includes(k)) : [];
    ck('tally keys (synthetic): RLall, RLS, spikeRestateS absent; TO counts, EARLY-END ids and retried chains present (old: the three RL keys are in the source)',
        !!keys && !keys.some((k) => ['RLall', 'RLS', 'spikeRestateS'].includes(k)) && t.TOS === 1 && t.TOall === 1 && JSON.stringify(t.earlyEnd) === JSON.stringify([HARDIDS[0]]) && JSON.stringify(t.retriedChains) === JSON.stringify(['C01']),
        keys ? `keys ${keys.length}` : `no tallyArm export; RL keys in old source [${srcKeys}]`);
}

fs.rmSync(dir, { recursive: true, force: true });
const bad = results.filter((r) => !r.ok);
console.log(bad.length ? `CAL-LIVE FAIL: ${bad.length} of ${results.length}: ${bad.map((b) => b.name).join(' | ')}` : `CAL-LIVE PASS: ${results.length} checks`);
process.exit(bad.length ? 1 : 0);
