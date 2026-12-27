// et-relcheck analyzer. Console prints ids and numbers only (no answer text).
//   node analyze.mjs --calib            : run the detector on the 2026-09-27 et10 transcripts (known errors) and print the check
//   node analyze.mjs low-r1 medium-r1 ...: per-run metrics for runs/<name>.json (+ .answers.json); writes summary.json
import fs from 'node:fs';
const SP = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp';
const HERE = `${SP}/et-relcheck`;
const ANSWER_WORDS = 25;
const ERR_RE = /(sorry|apolog\w+)[^.]{0,40}\berror\b/i; // the canned "I'm sorry, but a system error occurred..." family
const words = (s) => s.trim().split(/\s+/).filter(Boolean).length;
const pct = (a, p) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const i = (s.length - 1) * p; const lo = Math.floor(i), hi = Math.ceil(i); return Math.round(s[lo] + (s[hi] - s[lo]) * (i - lo)); };

// turns of ONE item from its events (all after clipEnd). textOf(e) gives an outputTx event's text.
export function itemTurns(evs, textOf) {
    const ce = evs.find((e) => e.kind === 'clipEnd');
    if (!ce) return { played: false, turns: [] };
    const turns = []; let cur = null, last = null;
    for (const e of evs) {
        if (e.t < ce.t) continue;
        if (e.kind === 'outputTx') { if (!cur) cur = { text: '', first: e.t - ce.t, last: e.t - ce.t, thoughts: null, end: 'open' }; cur.text += textOf(e); cur.last = e.t - ce.t; }
        else if (e.kind === 'turnComplete' || e.kind === 'interrupted') { if (cur) { cur.end = e.kind; turns.push(cur); last = cur; cur = null; } }
        else if (e.kind === 'usage') { const tgt = cur ?? last; if (tgt) tgt.thoughts = Math.max(tgt.thoughts ?? 0, e.thoughts ?? 0); }
    }
    if (cur) turns.push(cur);
    for (const t of turns) { t.words = words(t.text); t.err = ERR_RE.test(t.text); }
    return { played: true, turns, clipEnd: ce.t };
}
export function classify(turns) {
    const out = turns.find((t) => t.err || t.words >= ANSWER_WORDS);
    const iOut = out ? turns.indexOf(out) : -1;
    const holding = turns.some((t, i) => !t.err && t.words < ANSWER_WORDS && t.words > 0 && (iOut < 0 || i < iOut));
    const outcome = !turns.length ? 'silent' : !out ? 'nonanswer' : out.err ? 'error' : 'answered';
    const errAfterAnswer = outcome === 'answered' && turns.some((t, i) => t.err && i > iOut);
    return { outcome, out, holding, errAfterAnswer };
}

if (process.argv.includes('--calib')) {
    const known = { 'et10-low': [], 'et10-medium': ['S1Q02F', 'S1Q04', 'S1Q05', 'S1Q07F', 'S2Q02F'], 'et10-high': ['S1Q04F', 'S1Q07'], 'et10-live38': [] };
    let ok = true;
    for (const [name, want] of Object.entries(known)) {
        const R = JSON.parse(fs.readFileSync(`${SP}/et10/runs/${name}.json`, 'utf8'));
        const got = [], nonans = [], thErr = [], thOk = [];
        for (const id of R.pairs.flat()) {
            const { turns } = itemTurns(R.events.filter((e) => e.item === id), (e) => e.text ?? '');
            const c = classify(turns);
            if (c.outcome === 'error') { got.push(id); thErr.push(c.out.thoughts ?? 0); }
            if (c.outcome === 'nonanswer') nonans.push(id);
            if (c.outcome === 'answered') thOk.push(c.out.thoughts ?? 0);
        }
        const match = JSON.stringify([...got].sort()) === JSON.stringify([...want].sort());
        ok &&= match;
        console.log(`${name}: detected [${got}] known [${want}] ${match ? 'MATCH' : 'MISMATCH'}; nonanswers [${nonans}]; thoughts on error p50 ${pct(thErr, 0.5)} vs success p50 ${pct(thOk, 0.5)}`);
    }
    // morning spike (low, 10 items): memory says 2/10 errors
    for (const f of fs.readdirSync(`${SP}/live-et`).filter((x) => x.endsWith('AUDIO.json'))) {
        const R = JSON.parse(fs.readFileSync(`${SP}/live-et/${f}`, 'utf8'));
        const got = [], nz = [];
        for (const id of R.items) { const { turns } = itemTurns(R.events.filter((e) => e.item === id), (e) => e.text ?? ''); const c = classify(turns); if (c.outcome === 'error') { got.push(id); nz.push(c.out.thoughts ?? 0); } }
        console.log(`spike ${f.slice(0, 19)}: detected [${got}] (memory: 2 of 10 at low in the full spike); thoughts on error ${nz}`);
    }
    // negative control: strip the canned sentence from every et10-medium turn text -> detector must find nothing
    const R = JSON.parse(fs.readFileSync(`${SP}/et10/runs/et10-medium.json`, 'utf8'));
    let neg = 0;
    for (const id of R.pairs.flat()) { const { turns } = itemTurns(R.events.filter((e) => e.item === id), (e) => (e.text ?? '').replace(/err/gi, 'xxx')); if (classify(turns).outcome === 'error') neg++; }
    console.log(`negative control (the word error broken): ${neg} detected (must be 0) -> ${neg === 0 ? 'OK' : 'BAD'}`);
    console.log(ok && neg === 0 ? 'CALIBRATION PASS' : 'CALIBRATION FAIL');
    process.exit(ok && neg === 0 ? 0 : 1);
}

const ITEMS = JSON.parse(fs.readFileSync(`${SP}/live40/items.json`, 'utf8')).items;
const ROUTE = Object.fromEntries(ITEMS.map((i) => [i.id, i.route]));
const names = process.argv.slice(2);
const summary = {};
for (const name of names) {
    const R = JSON.parse(fs.readFileSync(`${HERE}/runs/${name}.json`, 'utf8'));
    const A = JSON.parse(fs.readFileSync(`${HERE}/runs/${name}.answers.json`, 'utf8')).answers;
    const rows = [];
    for (const id of Object.keys(ROUTE)) {
        const evs = R.events.filter((e) => e.item === id);
        if (!evs.length) { rows.push({ id, route: ROUTE[id], outcome: 'notplayed' }); continue; }
        // slice the joined answer text back into the outputTx events by their char counts (the events file carries no text)
        let pos = 0; const full = A[id]?.text ?? '';
        const ce = evs.find((e) => e.kind === 'clipEnd');
        const pre = A[id]?.textBeforeClipEnd ?? '';
        const textOf = (e) => { if (!ce || e.t < ce.t) return ''; const s = full.slice(pos, pos + e.chars); pos += e.chars; return s; };
        const { played, turns } = itemTurns(evs, textOf);
        if (!played) { rows.push({ id, route: ROUTE[id], outcome: 'notplayed' }); continue; }
        if (pos !== full.length) throw new Error(`${name} ${id}: char slicing mismatch ${pos} vs ${full.length}`);
        const c = classify(turns), m = R.metrics[id];
        rows.push({ id, route: ROUTE[id], outcome: c.outcome, holding: c.holding, errAfterAnswer: c.errAfterAnswer, startMs: c.out ? c.out.first : null,
            endMs: m.lastOutputTextMs, thoughts: c.out?.thoughts ?? null, nTurns: turns.length, interrupted: m.interrupted, earlyTx: m.earlyOutputTx, endReason: m.endReason, closes: m.closes.length, errors: m.errors.length, preTx: pre.length });
    }
    // cut-off: the item's output was cut by the next clip (interrupted) or the NEXT item's question saw output during it
    for (const ch of R.chains) for (let i = 0; i < ch.items.length; i++) {
        const r = rows.find((x) => x.id === ch.items[i]); if (!r || r.outcome === 'notplayed') continue;
        const nxt = rows.find((x) => x.id === ch.items[i + 1]);
        r.cut = r.interrupted > 0 || !!(nxt && nxt.earlyTx > 0) || r.endReason === 'cap';
    }
    const sess = R.sessions;
    const grp = (sel) => {
        const g = rows.filter((r) => r.outcome !== 'notplayed' && sel(r));
        const ans = g.filter((r) => r.outcome === 'answered'), er = g.filter((r) => r.outcome === 'error');
        return { n: g.length, answered: ans.length, error: er.length, nonanswer: g.filter((r) => r.outcome === 'nonanswer').length, silent: g.filter((r) => r.outcome === 'silent').length,
            holding: g.filter((r) => r.holding).length, cut: g.filter((r) => r.cut).length,
            startP50: pct(ans.map((r) => r.startMs), 0.5), startP90: pct(ans.map((r) => r.startMs), 0.9), endP50: pct(ans.map((r) => r.endMs), 0.5), endP90: pct(ans.map((r) => r.endMs), 0.9),
            thoughtsOk: pct(ans.map((r) => r.thoughts ?? 0), 0.5), thoughtsErr: pct(er.map((r) => r.thoughts ?? 0), 0.5) };
    };
    summary[name] = { level: R.level, all: grp(() => true), EASY: grp((r) => r.route === 'EASY'), HARD: grp((r) => r.route === 'HARD'),
        sessions: sess.length, retries: sess.filter((s) => s.attempt === 2).length, abnormalCloses: sess.filter((s) => s.closed && s.closed.code !== 1000).length, apiErrors: rows.reduce((a, r) => a + (r.errors || 0), 0),
        errorIds: rows.filter((r) => r.outcome === 'error').map((r) => r.id), nonanswerIds: rows.filter((r) => r.outcome === 'nonanswer' || r.outcome === 'silent').map((r) => r.id), cutIds: rows.filter((r) => r.cut).map((r) => r.id),
        notPlayed: rows.filter((r) => r.outcome === 'notplayed').map((r) => r.id), rows };
    const s = summary[name];
    console.log(`${name} (${s.level}): played ${s.all.n}/47; answered ${s.all.answered}; error ${s.all.error} [${s.errorIds}]; nonanswer/silent [${s.nonanswerIds}]; holding ${s.all.holding}; cut [${s.cutIds}]; retries ${s.retries}; abnormal closes ${s.abnormalCloses}; api errors ${s.apiErrors}`);
    console.log(`   start p50/p90 ${s.all.startP50}/${s.all.startP90} ms; end p50/p90 ${s.all.endP50}/${s.all.endP90}; thoughts ok ${s.all.thoughtsOk} err ${s.all.thoughtsErr}; EASY ans ${s.EASY.answered}/${s.EASY.n} err ${s.EASY.error}; HARD ans ${s.HARD.answered}/${s.HARD.n} err ${s.HARD.error}`);
}
fs.writeFileSync(`${HERE}/summary.json`, JSON.stringify(summary, null, 1));
