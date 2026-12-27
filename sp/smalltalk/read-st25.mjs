// read-st25.mjs: reads the smalltalk25 smoke from the newest run folder ending in -<label> (default st25-smoke) and writes smalltalk\ST25-READ.txt.
// IDS AND COUNTS ONLY: no question or answer text is printed or written (the timeline's `q`, the log's quoted question strings and the roster's `q` are never output).
// Reads logs; no model call; no key; MAIN is only read. cwd = MAIN.
//   node read-st25.mjs [--label st25-smoke] [--observe <observe.log>] [--runs <dir>] [--roster <smalltalk25.questions.mjs>] [--out <file>] [--run-dir <folder>]
//   node read-st25.mjs --self-test       calibration on a synthetic log with known outcomes, then each outcome broken once (must change exactly that figure)
// Attribution is by PLAY WINDOW: item i owns the log lines stamped in [playedAt_i, playedAt_i+1) of the run's interview60.timeline.json (the last item: to endedMs, else +60 s).
// The window start is the item's audio start, so a line can never belong to a later item than the one that was playing; the 20 s gap holds each item's own turn close.
// Per item: classify (the turn machine asked the detector), detector decisions (`[QD-timing] detect returned ... result=detected=true|false|null`), chips emitted, turn closes by
// reason, dispatches (`[Router] dispatch turn=N` and `[Main] dispatch: answer`), and for each dispatched turn its `[Router] turn=N route= shown= superseded=` line.
// ANSWERED = at least one dispatched turn of the window was shown live or via the pipeline (a turn with no `[Router] turn=` line, or shown=-, is dispatched but NOT answered).
// Exit 0 = read, 2 = nothing to read. No verdict row: the figures are the result.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ts = (l) => { const m = /^(\d{4}-\d\d-\d\dT[\d:.]+Z) /.exec(l); return m ? Date.parse(m[1]) : NaN; };
const kv = (l, k) => new RegExp(`(?:^|\\s)${k}=(\\S+)`).exec(l)?.[1];
const hms = (ms) => new Date(ms).toISOString().slice(11, 23) + 'Z';

/**
 * Pure. lines = the log's lines; timeline = { items: [{ id, playedAt }], endedMs? }; roster = [{ id, expect, talk?, role?, parent? }] in play order.
 * Returns { items: [per-item record], table: {...}, outside: { before, after, dispatchesBefore, dispatchesAfter } }.
 */
export function analyze(lines, timeline, roster) {
    const L = lines.map((l) => ({ l, t: ts(l) })).filter((x) => Number.isFinite(x.t));
    const tl = timeline.items;
    if (tl.length !== roster.length || tl.some((x, i) => x.id !== roster[i].id)) {
        throw new Error(`the timeline's items [${tl.map((x) => x.id).join(',')}] are not the roster's [${roster.map((x) => x.id).join(',')}]`);
    }
    // the per-turn decision lines, by turn id (the LAST one wins: a turn is decided once, a restart would reuse ids only across runs)
    const decision = new Map();
    for (const x of L) {
        if (!/\[Router\] turn=\d+ route=/.test(x.l)) continue;
        decision.set(kv(x.l, 'turn'), { route: kv(x.l, 'route'), shown: kv(x.l, 'shown'), superseded: kv(x.l, 'superseded') === 'yes' });
    }
    const winEnd = (i) => (i + 1 < tl.length ? tl[i + 1].playedAt : (timeline.endedMs ?? tl[i].playedAt + 60000));
    const items = roster.map((r, i) => {
        const a = tl[i].playedAt, b = winEnd(i);
        const W = L.filter((x) => x.t >= a && x.t < b);
        const has = (s) => W.filter((x) => x.l.includes(s));
        const detects = W.map((x) => /\[QD-timing\] detect returned \+\d+ms result=(null|detected=(true|false))/.exec(x.l)).filter(Boolean).map((m) => (m[1] === 'null' ? 'null' : m[2]));
        const closes = {};
        for (const x of has('[Main] turn: close reason=')) { const k = kv(x.l, 'reason'); closes[k] = (closes[k] ?? 0) + 1; }
        const routerDisp = has('[Router] dispatch turn=').map((x) => kv(x.l, 'turn'));
        const answerLines = has('[Main] dispatch: answer source=').length;
        const turns = routerDisp.map((id) => ({ id, ...(decision.get(id) ?? { route: 'none', shown: 'none', superseded: false }) }));
        const answered = turns.some((x) => x.shown === 'live' || x.shown === 'pipeline');
        return {
            id: r.id, expect: r.expect, talk: r.talk ?? null, role: r.role ?? null, parent: r.parent ?? null,
            classify: has('[Main] turn: classify').length,
            detectTrue: detects.filter((d) => d === 'true').length, detectFalse: detects.filter((d) => d === 'false').length, detectNull: detects.filter((d) => d === 'null').length,
            chips: has('[QuestionDetector] chip emitted').length,
            closes, notAQuestionCloses: closes['not-a-question'] ?? 0,
            dispatched: routerDisp.length > 0 || answerLines > 0, routerDispatches: routerDisp.length, answerLines,
            turns, answered, routes: [...new Set(turns.map((x) => x.route))],
        };
    });
    const t0 = tl[0].playedAt, tEnd = winEnd(tl.length - 1);
    const before = L.filter((x) => x.t < t0), after = L.filter((x) => x.t >= tEnd);
    const disp = (arr) => arr.filter((x) => x.l.includes('[Router] dispatch turn=')).length;
    const by = (f) => items.filter(f);
    const frac = (arr) => ({ n: arr.filter((x) => x.answered).length, of: arr.length, ids: arr.filter((x) => x.answered).map((x) => x.id) });
    const real = by((x) => x.expect === 'answer');
    const table = {
        smalltalkQuestionAnswered: frac(by((x) => x.talk === 'smalltalk-question')),
        smalltalkStatementAnswered: frac(by((x) => x.talk === 'smalltalk-statement')),
        smalltalkAnswered: frac(by((x) => x.expect === 'ignore')),
        realAnswered: frac(real),
        realMisses: real.filter((x) => !x.answered).map((x) => x.id),
        realNotDispatched: real.filter((x) => !x.dispatched).map((x) => x.id),
        byRole: Object.fromEntries(['behavioral', 'technical', 'followup', 'closing', 'embedded'].map((k) => [k, frac(real.filter((x) => x.role === k))])),
        multiDispatch: items.filter((x) => x.routerDispatches > 1).map((x) => x.id),
        ignoreDispatchedButNotShown: by((x) => x.expect === 'ignore' && x.dispatched && !x.answered).map((x) => x.id),
    };
    return { items, table, outside: { before: before.length, after: after.length, dispatchesBefore: disp(before), dispatchesAfter: disp(after) } };
}

function overlayCount(lines) {
    const L = lines.filter((l) => Number.isFinite(ts(l)));
    const autoIdx = L.findIndex((l) => l.includes('NATIVELY_AUTOSTART_MEETING=1') && l.includes('starting a meeting automatically'));
    return autoIdx < 0 ? 0 : L.slice(autoIdx + 1).filter((l) => l.includes('[WindowHelper] Switching to OVERLAY')).length;
}

export function render(a, header, extra = {}) {
    const out = [header, ''];
    const closesText = (c) => Object.entries(c).map(([k, v]) => `${k}:${v}`).join(',') || '-';
    out.push('PER ITEM, by play window (ids and counts only)');
    out.push('id    expect  shape/role              classify detect(T/F/null) chips closes                    dispatch route(s)            answered');
    for (const x of a.items) {
        const shape = (x.talk ?? x.role ?? '-').padEnd(23);
        out.push(`${x.id.padEnd(5)} ${x.expect.padEnd(7)} ${shape} ${String(x.classify).padStart(8)} ${`${x.detectTrue}/${x.detectFalse}/${x.detectNull}`.padStart(15)} ${String(x.chips).padStart(5)} ${closesText(x.closes).padEnd(26)} ${String(x.routerDispatches).padStart(8)} ${(x.routes.join(',') || '-').padEnd(20)} ${x.answered ? 'YES' : 'no'}`);
    }
    const T = a.table;
    const f = (x) => `${x.n}/${x.of}${x.n ? ` [${x.ids.join(',')}]` : ''}`;
    out.push('');
    out.push('TABLE');
    out.push(`smalltalk-question  answered ${f(T.smalltalkQuestionAnswered)}   (an answer here is wrong; the ignore items are 14: 3 question-shaped, 11 statements)`);
    out.push(`smalltalk-statement answered ${f(T.smalltalkStatementAnswered)}`);
    out.push(`all small talk      answered ${f(T.smalltalkAnswered)}; dispatched but not shown ${T.ignoreDispatchedButNotShown.length ? T.ignoreDispatchedButNotShown.join(',') : 'none'}`);
    out.push(`real questions      answered ${T.realAnswered.n}/${T.realAnswered.of}; misses ${T.realMisses.length ? T.realMisses.join(',') : 'none'}; of which never dispatched ${T.realNotDispatched.length ? T.realNotDispatched.join(',') : 'none'}`);
    out.push(`  behavioral ${T.byRole.behavioral.n}/${T.byRole.behavioral.of}, technical ${T.byRole.technical.n}/${T.byRole.technical.of}, short follow-ups ${T.byRole.followup.n}/${T.byRole.followup.of} (answered ids ${T.byRole.followup.ids.join(',') || 'none'}), closing ${T.byRole.closing.n}/${T.byRole.closing.of}`);
    out.push(`  embedded question (after small talk, same breath) answered: ${T.byRole.embedded.n === 1 ? 'YES' : 'NO'}`);
    out.push(`items with more than one dispatch: ${T.multiDispatch.length ? T.multiDispatch.join(',') : 'none'}`);
    out.push('');
    out.push('PER IGNORE ITEM: how the pipeline said no (not-a-question closes / detector decisions)');
    for (const x of a.items.filter((y) => y.expect === 'ignore')) {
        out.push(`  ${x.id.padEnd(5)} ${(x.talk ?? '').padEnd(19)} classify ${x.classify}, detector not-a-question ${x.detectFalse} (detected=true ${x.detectTrue}, null ${x.detectNull}), close reason=not-a-question ${x.notAQuestionCloses}, all closes ${closesText(x.closes)}, dispatched ${x.routerDispatches}`);
    }
    const tot = (k) => a.items.filter((y) => y.expect === 'ignore').reduce((s, y) => s + y[k], 0);
    out.push(`  totals over the 14 ignore items: detector not-a-question ${tot('detectFalse')}, close reason=not-a-question ${tot('notAQuestionCloses')}, classify ${tot('classify')}, dispatches ${tot('routerDispatches')}`);
    out.push('');
    out.push(`outside the play windows: lines before the first item ${a.outside.before} (router dispatches ${a.outside.dispatchesBefore}: the harness probe clip), lines after the last window ${a.outside.after} (router dispatches ${a.outside.dispatchesAfter})`);
    if (extra.overlay !== undefined) out.push(`overlay shown ([WindowHelper] Switching to OVERLAY after the autostart line): ${extra.overlay} time(s)${extra.overlay === 0 ? ' - the answers went to a window nobody saw' : ''}`);
    return out.join('\r\n') + '\r\n';
}

// ---------------------------------------------------------------------------------------------------------------------------------------------------
// calibration: a synthetic run whose outcomes are known, then each outcome broken once
const SPEC = [   // [id, expect, talk|role, parent] in play order: the shape of items.json
    ['ST01', 'ignore', 'smalltalk-statement'], ['ST02', 'ignore', 'smalltalk-question'], ['ST03', 'ignore', 'smalltalk-question'], ['ST04', 'ignore', 'smalltalk-question'],
    ['ST05', 'ignore', 'smalltalk-statement'], ['ST06', 'ignore', 'smalltalk-statement'], ['ST07', 'ignore', 'smalltalk-statement'], ['ST08', 'ignore', 'smalltalk-statement'],
    ['SQ01', 'answer', 'behavioral'], ['ST09', 'ignore', 'smalltalk-statement'], ['SQ02', 'answer', 'technical'], ['ST10', 'ignore', 'smalltalk-statement'],
    ['SQ03', 'answer', 'technical'], ['SF01', 'answer', 'followup', 'SQ03'], ['SQ04', 'answer', 'technical'], ['SF02', 'answer', 'followup', 'SQ04'],
    ['ST11', 'ignore', 'smalltalk-statement'], ['SQ05', 'answer', 'technical'], ['SF03', 'answer', 'followup', 'SQ05'], ['ST12', 'ignore', 'smalltalk-statement'],
    ['SQ06', 'answer', 'behavioral'], ['ST13', 'ignore', 'smalltalk-statement'], ['SQ07', 'answer', 'embedded'], ['SQ08', 'answer', 'closing'], ['ST14', 'ignore', 'smalltalk-statement'],
].map(([id, expect, x, parent]) => ({ id, expect, ...(expect === 'ignore' ? { talk: x } : { role: x }), ...(parent ? { parent } : {}) }));

function synth(opt = {}) {
    const base = Date.parse('2026-10-12T07:00:00.000Z'), GAP = 25000;                    // 25 s per item in the synthetic run
    const items = SPEC.map((r, i) => ({ id: r.id, playedAt: base + 60000 + i * GAP }));   // 60 s of probe before the first item
    const at = (ms) => new Date(ms).toISOString();
    const lines = [];
    const P = (ms, t) => lines.push(`${at(ms)} [LOG] ${t}`);
    P(base + 5000, '[Router] dispatch turn=1 at=1 q_at=1 q_src=vad router=up ear=3.1');                        // the probe clip's dispatch: before the first window
    P(base + 9000, '[Router] turn=1 route=easy-answer reason=- live_first_ms=1 live_words=1 shown=live shadow=1 ear=3.1 router=up q_src=vad q_at=1 sent=1 superseded=no');
    let turn = 1;
    const shownOf = (id) => opt.shown?.[id] ?? 'pipeline';
    SPEC.forEach((r, i) => {
        const t0 = items[i].playedAt;
        if (r.expect === 'answer') {
            if (opt.missingDispatch?.includes(r.id)) { P(t0 + 4000, '[Main] turn: classify finals=1 question="x"'); P(t0 + 4100, '[QD-timing] detect returned +80ms result=detected=false conf=0.20 q.len=0'); P(t0 + 8000, '[Main] turn: close reason=not-a-question'); return; }
            const n = opt.double?.includes(r.id) ? 2 : 1;
            for (let k = 0; k < n; k++) {
                turn++;
                P(t0 + 4000 + k * 3000, '[Main] turn: classify finals=1 question="x"');
                P(t0 + 4100 + k * 3000, '[QD-timing] detect returned +90ms result=detected=true conf=0.95 q.len=30');
                P(t0 + 4200 + k * 3000, '[QuestionDetector] chip emitted: intent=verbal confidence=0.95 q="x"');
                P(t0 + 4300 + k * 3000, '[Main] dispatch: answer source=whisper anchor="x" verdict=match question="x"');
                P(t0 + 4310 + k * 3000, `[Router] dispatch turn=${turn} at=1 q_at=1 q_src=vad router=up ear=3.1`);
                const sh = shownOf(r.id);
                P(t0 + 7000 + k * 3000, `[Router] turn=${turn} route=${sh === 'live' ? 'easy-answer' : 'hard'} reason=- live_first_ms=1 live_words=1 shown=${sh} shadow=1 ear=3.1 router=up q_src=vad q_at=1 sent=1 superseded=no`);
            }
            P(t0 + 12000, '[Main] turn: close reason=continuation-expired');
        } else if (opt.answerSmall?.includes(r.id)) {
            turn++;
            P(t0 + 4000, '[Main] turn: classify finals=1 question="x"');
            P(t0 + 4100, '[QD-timing] detect returned +90ms result=detected=true conf=0.90 q.len=20');
            P(t0 + 4200, '[QuestionDetector] chip emitted: intent=verbal confidence=0.90 q="x"');
            P(t0 + 4300, '[Main] dispatch: answer source=whisper anchor="x" verdict=match question="x"');
            P(t0 + 4310, `[Router] dispatch turn=${turn} at=1 q_at=1 q_src=vad router=up ear=3.1`);
            P(t0 + 7000, `[Router] turn=${turn} route=hard reason=- live_first_ms=1 live_words=1 shown=${opt.smallShown ?? 'pipeline'} shadow=1 ear=3.1 router=up q_src=vad q_at=1 sent=1 superseded=no`);
            P(t0 + 12000, '[Main] turn: close reason=continuation-expired');
        } else if (r.talk === 'smalltalk-question') {           // the detector is asked and says no
            P(t0 + 4000, '[Main] turn: classify finals=1 question="x"');
            P(t0 + 4100, '[QD-timing] detect returned +85ms result=detected=false conf=0.10 q.len=0');
            P(t0 + 4200, '[Main] turn: close reason=not-a-question');
        } else if (opt.nullDetect?.includes(r.id)) {
            P(t0 + 4000, '[Main] turn: classify finals=1 question="x"');
            P(t0 + 4100, '[QD-timing] detect returned +85ms result=null');
            P(t0 + 12000, '[Main] turn: close reason=nothing-heard');
        } else {                                                 // a statement: no classify at all, the turn just expires
            P(t0 + 3000, '[Main] turn: deepgram speech-started vad=true');
            P(t0 + 9000, '[Main] turn: close reason=continuation-expired');
        }
    });
    P(items.at(-1).playedAt + 40000, '[Main] turn: close reason=continuation-expired');                         // after the last window (endedMs below is playedAt + 30 s)
    lines.sort();
    return { lines, timeline: { items, endedMs: items.at(-1).playedAt + 30000 } };
}

function selfTest() {
    const cases = [];
    const run = (name, opt, expectFn) => {
        const s = synth(opt);
        const a = analyze(s.lines, s.timeline, SPEC);
        const problems = expectFn(a);
        cases.push([name, problems]);
    };
    const eq = (label, got, want) => (JSON.stringify(got) === JSON.stringify(want) ? null : `${label}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
    const all = (...ps) => ps.filter(Boolean);
    // baseline: every real question answered once, no small talk answered
    run('baseline: 11/11 real answered, 0/14 small talk', {}, (a) => all(
        eq('real', [a.table.realAnswered.n, a.table.realAnswered.of], [11, 11]),
        eq('misses', a.table.realMisses, []),
        eq('smalltalk-question', [a.table.smalltalkQuestionAnswered.n, a.table.smalltalkQuestionAnswered.of], [0, 3]),
        eq('smalltalk-statement', [a.table.smalltalkStatementAnswered.n, a.table.smalltalkStatementAnswered.of], [0, 11]),
        eq('roles', Object.values(a.table.byRole).map((x) => `${x.n}/${x.of}`), ['2/2', '4/4', '3/3', '1/1', '1/1']),
        eq('probe dispatch outside the windows', [a.outside.dispatchesBefore, a.outside.dispatchesAfter], [1, 0]),
        eq('question-shaped small talk: detector no / close not-a-question', [a.items.filter((x) => x.talk === 'smalltalk-question').map((x) => `${x.detectFalse}/${x.notAQuestionCloses}`)], [['1/1', '1/1', '1/1']]),
        eq('statements: no classify', a.items.filter((x) => x.talk === 'smalltalk-statement').reduce((s, x) => s + x.classify, 0), 0),
        eq('multi', a.table.multiDispatch, []),
        eq('line after the last window not attributed', a.items.at(-1).closes, { 'continuation-expired': 1 }),
    ));
    run('a question-shaped small talk (ST03) answered', { answerSmall: ['ST03'] }, (a) => all(
        eq('smalltalk-question', [a.table.smalltalkQuestionAnswered.n, a.table.smalltalkQuestionAnswered.ids], [1, ['ST03']]),
        eq('statements untouched', a.table.smalltalkStatementAnswered.n, 0),
        eq('real untouched', a.table.realAnswered.n, 11),
    ));
    run('two statements (ST01, ST07) answered', { answerSmall: ['ST01', 'ST07'] }, (a) => all(
        eq('smalltalk-statement', [a.table.smalltalkStatementAnswered.n, a.table.smalltalkStatementAnswered.ids], [2, ['ST01', 'ST07']]),
        eq('questions untouched', a.table.smalltalkQuestionAnswered.n, 0),
    ));
    run('a small-talk dispatch with shown=- is dispatched, not answered', { answerSmall: ['ST05'], smallShown: '-' }, (a) => all(
        eq('not answered', a.table.smalltalkAnswered.n, 0),
        eq('dispatched but not shown', a.table.ignoreDispatchedButNotShown, ['ST05']),
    ));
    run('real question SF02 never dispatched, SQ08 dispatched but shown=-', { missingDispatch: ['SF02'], shown: { SQ08: '-' } }, (a) => all(
        eq('real', [a.table.realAnswered.n, a.table.realAnswered.of], [9, 11]),
        eq('misses', a.table.realMisses, ['SF02', 'SQ08']),
        eq('never dispatched', a.table.realNotDispatched, ['SF02']),
        eq('followups', [a.table.byRole.followup.n, a.table.byRole.followup.of], [2, 3]),
        eq('closing', [a.table.byRole.closing.n, a.table.byRole.closing.of], [0, 1]),
        eq('the miss shows as a detector no + not-a-question close', [a.items.find((x) => x.id === 'SF02').detectFalse, a.items.find((x) => x.id === 'SF02').notAQuestionCloses], [1, 1]),
    ));
    run('the embedded question (SQ07) missed', { missingDispatch: ['SQ07'] }, (a) => all(
        eq('embedded', [a.table.byRole.embedded.n, a.table.byRole.embedded.of], [0, 1]),
        eq('misses', a.table.realMisses, ['SQ07']),
    ));
    run('a double on SQ04 (two dispatches in one window)', { double: ['SQ04'] }, (a) => all(
        eq('multi', a.table.multiDispatch, ['SQ04']),
        eq('real still 11/11', a.table.realAnswered.n, 11),
    ));
    run('a null detector result on ST09 is counted as null, not as no', { nullDetect: ['ST09'] }, (a) => all(
        eq('ST09 detect T/F/null', [a.items.find((x) => x.id === 'ST09').detectTrue, a.items.find((x) => x.id === 'ST09').detectFalse, a.items.find((x) => x.id === 'ST09').detectNull], [0, 0, 1]),
        eq('ST09 closes', a.items.find((x) => x.id === 'ST09').closes, { 'nothing-heard': 1 }),
        eq('total detector no stays 3', a.items.filter((x) => x.expect === 'ignore').reduce((s, x) => s + x.detectFalse, 0), 3),
    ));
    // the timeline/roster mismatch refuses
    {
        const s = synth({});
        const bad = { ...s.timeline, items: s.timeline.items.slice().reverse() };
        let msg = null;
        try { analyze(s.lines, bad, SPEC); } catch (e) { msg = String(e.message); }
        cases.push(['a timeline whose ids are not the roster refuses', msg && msg.includes('are not the roster') ? [] : [`no refusal (${msg})`]]);
    }
    // the rendered file carries no quoted text and no `q=`
    {
        const s = synth({ answerSmall: ['ST03'] });
        const text = render(analyze(s.lines, s.timeline, SPEC), 'H');
        const leaks = [...text.matchAll(/question="|q="|anchor="/g)].length;
        cases.push(['the rendered text quotes no question or answer text', leaks === 0 ? [] : [`${leaks} quote marker(s) in the output`]]);
    }
    let bad = 0;
    for (const [name, problems] of cases) {
        if (problems.length) bad++;
        console.log(`${problems.length ? 'BAD ' : 'ok  '} ${name}${problems.length ? '\n      ' + problems.join('\n      ') : ''}`);
    }
    console.log(bad ? `SELF-TEST FAILED (${bad})` : `SELF-TEST PASSED (${cases.length} cases)`);
    process.exit(bad ? 1 : 0);
}

if (process.argv.includes('--self-test')) selfTest();
else if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
    const label = arg('--label', 'st25-smoke');
    const runsDir = path.resolve(arg('--runs', path.join(process.cwd(), 'electron', 'test', 'golden', 'interview60.runs')));
    const outFile = path.resolve(arg('--out', path.join(HERE, 'ST25-READ.txt')));
    let dir = arg('--run-dir', null);
    if (dir) dir = path.resolve(dir);
    else {
        const dirs = fs.existsSync(runsDir) ? fs.readdirSync(runsDir).filter((d) => d.endsWith(`-${label}`)).sort() : [];
        if (!dirs.length) { console.log(`no run folder ending in -${label} under ${runsDir}`); process.exit(2); }
        dir = path.join(runsDir, dirs.at(-1));
    }
    const logPath = path.join(dir, 'natively_debug.log'), tlPath = path.join(dir, 'interview60.timeline.json');
    if (!fs.existsSync(logPath)) { console.log(`${dir}: no natively_debug.log`); process.exit(2); }
    if (!fs.existsSync(tlPath)) { console.log(`${dir}: no interview60.timeline.json`); process.exit(2); }
    const rosterFile = path.resolve(arg('--roster', path.join(process.cwd(), 'electron', 'test', 'golden', 'smalltalk25.questions.mjs')));
    const roster = (await import(pathToFileURL(rosterFile).href)).SMALLTALK25.map(({ id, expect, talk, role, parent }) => ({ id, expect, talk, role, parent }));   // `q` is dropped here
    const lines = fs.readFileSync(logPath, 'utf8').split(/\r?\n/);
    const timeline = JSON.parse(fs.readFileSync(tlPath, 'utf8'));
    const tlLite = { items: timeline.items.map((x) => ({ id: x.id, playedAt: x.playedAt })), endedMs: timeline.endedMs };   // `q` is dropped here
    const obsFile = arg('--observe', null);
    let a;
    try { a = analyze(lines, tlLite, roster); } catch (e) { console.log(`cannot attribute: ${e.message}`); process.exit(2); }
    const text = render(a, `ST25 READ  run folder ${path.basename(dir)}  read ${new Date().toISOString()}  (ids and counts only)`, { overlay: overlayCount(lines) });
    fs.writeFileSync(outFile, text, 'utf8');
    process.stdout.write(text);
    if (obsFile && !fs.existsSync(obsFile)) console.log(`(no observe log at ${obsFile}: the sampler did not run)`);
    process.exit(0);
}
