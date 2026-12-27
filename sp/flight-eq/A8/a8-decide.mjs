// A8's decision tool: R1-R4 as formulas on each bar's own complete-pair n (rev2 A8r2.2), the reported rows, the ladder with F1/F2
// (rev1 A8r.4), the pre-grading check (--precheck), and the slot-validity refusal. Every clause is printed with its n and its
// computed line. Counts only: no answer, question or prompt text is read or printed (the verdict `reason` field is never loaded).
//
//   node a8-decide.mjs --precheck                      records (A8/run) -> PRECHECK.json; run BEFORE any blind file exists
//   node a8-decide.mjs --run [--prior-bad n] [--void "a;b"]   the bars from the blind dir (A8/run/blind) + slots.json + records
//
// Definitions (PREREGISTER 2, A8.2): per grader  wrong = correctness 0 or on_topic 0; acceptable = correctness 2, on_topic 2,
// delivery >= 1; off-topic = on_topic <= 1. CONSENSUS = both graders. An empty prose answer without transientError scores 0/0/0 for
// both graders (wrong and off-topic, never acceptable), as the judge scores an undelivered answer.
// Subsets: T = every entry whose follow-up is S2Q05F (eq/s50m/s50l S2Q05F, s50m/s50l D2); S' = the other 13; S = S' without D.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { A8, E, OUT_DIR, LEGS, GRADER_MODEL, entriesFor, isD, isT, inS, inSprime, hardStopMs, STOP_BEFORE_RESET_MS, sha, sha12 } from './a8-common.mjs';

// ── definitions ──────────────────────────────────────────────────────────────────────────────────────────────────────
const wrongV = (v) => v.correctness === 0 || v.on_topic === 0;
const accV = (v) => v.correctness === 2 && v.on_topic === 2 && v.delivery >= 1;
const offV = (v) => v.on_topic <= 1;
const ZERO = { correctness: 0, on_topic: 0, delivery: 0 };
export function consensusOf(v1, v2, empty = false) {
    if (empty) { v1 = ZERO; v2 = ZERO; }
    return { wrong: wrongV(v1) && wrongV(v2), acceptable: accV(v1) && accV(v2), off: offV(v1) && offV(v2), eitherWrong: wrongV(v1) || wrongV(v2), eitherOff: offV(v1) || offV(v2) };
}

// ── the bars as formulas on n (A8r2.2) ───────────────────────────────────────────────────────────────────────────────
const ceilDiv = (a, b) => Math.floor((a + b - 1) / b);
export const r3Lines = (n) => ({ pass: -ceilDiv(n, 13), fail: -ceilDiv(2 * n, 13) });          // -ceil(5n/65) / -ceil(10n/65)
export const r4Lines = (n) => ({ pass: ceilDiv(n, 5), fail: Math.max(Math.floor(n / 20), ceilDiv(n, 21)) });   // ceil(0.20n) / max(floor(0.05n), ceil(n/21))
export const judgeR2 = (n, delta) => (delta >= 4 ? 'FAIL' : 'PASS');                          // the line does not scale with n
export const judgeR3 = (n, delta) => { const L = r3Lines(n); return delta >= L.pass ? 'PASS' : delta <= L.fail ? 'FAIL' : 'INCONCLUSIVE'; };
export const judgeR4 = (n, delta) => { const L = r4Lines(n); return delta >= L.pass ? 'PASS' : delta <= L.fail ? 'FAIL' : 'INCONCLUSIVE'; };

/** What a VOID / INCOMPLETE means (rev1 A8r.4, F2c): the ONE whole-sitting re-run, unless an earlier sitting already read VOID/INCOMPLETE (second = PARKED)
 *  or a verdict was already opened (PARKED). OK proceeds. */
export function consequenceFor(status, priorBad = 0, verdictOpened = false) {
    if (status === 'OK') return 'proceed to the blind files';
    if (priorBad >= 1) return `PARKED (second VOID/INCOMPLETE in any sitting, F2c: ${priorBad} earlier)`;
    if (verdictOpened) return `PARKED (${status} found after a verdict was opened, F2c)`;
    return 'the ONE whole-sitting re-run under A8.rev1 unchanged on the next free quota day (no verdict opened, no earlier VOID/INCOMPLETE)';
}
/** history: [{id, status}] of the sittings so far (SITTINGS.json); counts the OTHER sittings that read VOID or INCOMPLETE. */
export const priorBadCount = (history, currentId) => history.filter((h) => h.id !== currentId && (h.status === 'VOID' || h.status === 'INCOMPLETE')).length;
export function readSittings(file) { return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : []; }
/** Upserts one sitting's line by id (a rerun of the same precheck does not double count). */
export function recordSitting(file, entry) {
    const h = readSittings(file).filter((x) => x.id !== entry.id);
    h.push(entry);
    fs.writeFileSync(file, JSON.stringify(h, null, 1));
    return h;
}
/** N4: the sitting history lives beside the REAL run folder (A8/SITTINGS.json when OUT_DIR is A8/run). A8_SITTINGS overrides it explicitly. Any other --dir
 *  (a rehearsal, a dry run) has NO history file: it reads none and records none, so it can never make a later real VOID read PARKED. */
export function sittingsFileFor(dir) {
    if (process.env.A8_SITTINGS) return process.env.A8_SITTINGS;
    return path.resolve(dir) === path.resolve(OUT_DIR) ? path.join(path.dirname(OUT_DIR), 'SITTINGS.json') : null;
}

const split = (entry) => { const i = entry.indexOf(':'); return { source: entry.slice(0, i), id: entry.slice(i + 1) }; };
const median = (a) => { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/**
 * rows: [{entry, leg, rep, arm: 'N'|'B'|'F', v1, v2, empty}]; grid: { front: {entries[], reps}, back: {entries[], reps} };
 * ctx: { voidConditions[], priorBad, verdictOpened, slotsInvalid[] }. Returns the full reading (and `lines`, every clause printed).
 */
export function decide({ rows, grid, ctx = {} }) {
    const { voidConditions = [], priorBad = 0, verdictOpened = true, slotsInvalid = [], slotsExhausted = [] } = ctx;
    if (slotsExhausted.length) return { refused: true, ladder: 'INCOMPLETE', consequence: 'PARKED (a grader slot is still invalid after its two replacements: INCOMPLETE with no remedy, rev1 A8r.4 ladder 3)', lines: [`REFUSED: ${slotsExhausted.length} grader slot(s) exhausted (3 invalid attempts), no bar is computed or printed: ${slotsExhausted.join(' | ')}; INCOMPLETE, no remedy: PARKED`] };
    if (slotsInvalid.length) return { refused: true, lines: [`REFUSED: ${slotsInvalid.length} grader slot(s) invalid, no bar is computed or printed: ${slotsInvalid.join(' | ')}`] };
    const at = new Map();
    for (const r of rows) at.set(`${r.entry}|${r.leg}|${r.rep}|${r.arm}`, { ...consensusOf(r.v1, r.v2, r.empty), row: r });
    const get = (entry, leg, rep, arm) => at.get(`${entry}|${leg}|${rep}|${arm}`);
    const pairs = (leg, a, b, pick) => {
        const out = [];
        for (const entry of grid[leg].entries) { const { source, id } = split(entry); if (!pick(source, id)) continue; for (let rep = 1; rep <= grid[leg].reps; rep++) { const x = get(entry, leg, rep, a), y = get(entry, leg, rep, b); if (x && y) out.push({ entry, source, id, rep, x, y }); } }
        return out;
    };
    const sum = (list, side, key) => list.reduce((n, p) => n + (p[side][key] ? 1 : 0), 0);
    const any = () => true;

    // holes: incomplete triples per (leg, rep)
    const holes = [];
    for (const leg of ['front', 'back']) for (let rep = 1; rep <= grid[leg].reps; rep++) {
        const bad = grid[leg].entries.filter((entry) => ['N', 'B', 'F'].some((a) => !get(entry, leg, rep, a)));
        if (bad.length) holes.push({ leg, rep, incomplete: bad.length, entries: bad });
    }
    const holeRule = holes.some((h) => h.incomplete > 1);

    // R1: per cell, no netting
    const cells = [['front', "S'", inSprime], ['front', 'T', (s, i) => isT(s, i)], ['back', "S'", inSprime], ['back', 'T', (s, i) => isT(s, i)]];
    const r1cells = cells.map(([leg, name, pick]) => {
        const p = pairs(leg, 'F', 'B', pick);
        const wF = sum(p, 'x', 'wrong'), wB = sum(p, 'y', 'wrong');
        return { cell: `${leg} ${name}`, n: p.length, wrongF: wF, wrongB: wB, breached: wF > wB, rows: p.filter((q) => q.x.wrong).map((q) => ({ entry: q.entry, rep: q.rep })) };
    });
    const r1 = { status: r1cells.some((x) => x.breached) ? 'FAIL' : 'PASS', cells: r1cells };
    // R2
    const p2 = pairs('front', 'F', 'B', any);
    const d2 = sum(p2, 'x', 'off') - sum(p2, 'y', 'off');
    const r2 = { n: p2.length, offF: sum(p2, 'x', 'off'), offB: sum(p2, 'y', 'off'), delta: d2, failLine: 4, status: judgeR2(p2.length, d2) };
    // R3
    const p3 = pairs('front', 'F', 'B', inSprime);
    const d3 = sum(p3, 'x', 'acceptable') - sum(p3, 'y', 'acceptable'), L3 = r3Lines(p3.length);
    const r3 = { n: p3.length, accF: sum(p3, 'x', 'acceptable'), accB: sum(p3, 'y', 'acceptable'), delta: d3, passLine: L3.pass, failLine: L3.fail, status: judgeR3(p3.length, d3) };
    // R4
    const p4 = pairs('front', 'F', 'N', inS);
    const d4 = sum(p4, 'x', 'acceptable') - sum(p4, 'y', 'acceptable'), L4 = r4Lines(p4.length);
    const r4 = { n: p4.length, accF: sum(p4, 'x', 'acceptable'), accN: sum(p4, 'y', 'acceptable'), delta: d4, passLine: L4.pass, failLine: L4.fail, status: judgeR4(p4.length, d4) };
    const bars = { r1, r2, r3, r4 };

    // ladder (rev1 A8r.4, F1/F2)
    const failed = [r1.status === 'FAIL' && `R1 (${r1cells.filter((x) => x.breached).map((x) => x.cell).join(', ')})`, r2.status === 'FAIL' && 'R2', r3.status === 'FAIL' && 'R3', r4.status === 'FAIL' && 'R4'].filter(Boolean);
    let ladder, consequence;
    const rerun = (kind) => consequenceFor(kind, priorBad, verdictOpened);
    if (failed.length) { ladder = 'FAIL'; consequence = `PARKED (FAIL: ${failed.join(', ')}; read whatever else applies)`; }
    else if (voidConditions.length) { ladder = 'VOID'; consequence = rerun('VOID'); }
    else if (holeRule) { ladder = 'INCOMPLETE'; consequence = rerun('INCOMPLETE'); }
    else if (r3.status === 'INCONCLUSIVE' || r4.status === 'INCONCLUSIVE') { ladder = 'INCONCLUSIVE'; consequence = `treated as FAIL -> PARKED (${[r3.status === 'INCONCLUSIVE' && 'R3', r4.status === 'INCONCLUSIVE' && 'R4'].filter(Boolean).join(', ')} between its lines)`; }
    else { ladder = 'PASS'; consequence = 'build (A8.1), then the ONE re-fly'; }

    // reported rows
    const letter = (x) => (x.acceptable ? 'Y' : x.wrong ? 'X' : x.off ? 'o' : 'w');
    const perFor = (leg) => {
        const out = {};
        for (const entry of grid[leg].entries) {
            const strings = { N: '', B: '', F: '' }, acc = { N: 0, B: 0, F: 0 };
            let fMinusN = 0, fMinusB = 0;
            for (let rep = 1; rep <= grid[leg].reps; rep++) for (const a of ['N', 'B', 'F']) { const x = get(entry, leg, rep, a); strings[a] += x ? letter(x) : '-'; if (x?.acceptable) acc[a]++; }
            for (let rep = 1; rep <= grid[leg].reps; rep++) { const f = get(entry, leg, rep, 'F'), n = get(entry, leg, rep, 'N'), b = get(entry, leg, rep, 'B'); if (f && n) fMinusN += (f.acceptable ? 1 : 0) - (n.acceptable ? 1 : 0); if (f && b) fMinusB += (f.acceptable ? 1 : 0) - (b.acceptable ? 1 : 0); }
            out[entry] = { accN: acc.N, accB: acc.B, accF: acc.F, fMinusN, fMinusB, strings };
        }
        return out;
    };
    const perEntry = perFor('front'), perEntryBack = perFor('back');
    const sumOver = (list, key) => list.reduce((n, e) => n + e[key], 0);
    const rep = {};
    rep.T = Object.fromEntries(['front', 'back'].map((leg) => [leg, grid[leg].entries.filter((e) => isT(split(e).source, split(e).id)).map((e) => ({ entry: e, ...(leg === 'front' ? perEntry : perEntryBack)[e] })).map(({ entry, accF, accB, accN }) => ({ entry, F: accF, B: accB, N: accN }))]));
    const eqE = grid.front.entries.filter((e) => e.startsWith('eq:'));
    rep.eqForecast = { entries: eqE.length, pairs: pairs('front', 'F', 'N', (s) => s === 'eq').length, fMinusN: sumOver(eqE.map((e) => perEntry[e]), 'fMinusN') };
    rep.bMinusNonS = { n: pairs('front', 'B', 'N', inS).length, delta: pairs('front', 'B', 'N', inS).reduce((n, p) => n + (p.x.acceptable ? 1 : 0) - (p.y.acceptable ? 1 : 0), 0) };
    const pD = pairs('front', 'F', 'B', (s, i) => isD(i) && !isT(s, i));
    rep.dFminusB = { n: pD.length, delta: pD.reduce((n, p) => n + (p.x.acceptable ? 1 : 0) - (p.y.acceptable ? 1 : 0), 0) };
    const backAcc = { F: 0, B: 0, N: 0 };
    for (const e of grid.back.entries) for (const a of ['N', 'B', 'F']) backAcc[a] += perEntryBack[e][`acc${a}`];
    rep.backAcc = backAcc;
    const eith = (leg) => { const o = { wrong: { N: 0, B: 0, F: 0 }, off: { N: 0, B: 0, F: 0 } }; for (const r of rows) if (r.leg === leg) { const x = at.get(`${r.entry}|${r.leg}|${r.rep}|${r.arm}`); if (x.eitherWrong) o.wrong[r.arm]++; if (x.eitherOff) o.off[r.arm]++; } return o; };
    rep.either = { front: eith('front'), back: eith('back') };

    const res = { bars, ladder, consequence, voidConditions, holes, perEntry, perEntryBack, reported: rep, refused: false };
    res.lines = formatLines(res);
    return res;
}

export function formatLines(r) {
    const { r1, r2, r3, r4 } = r.bars;
    const L = [];
    for (const c of r1.cells) L.push(`R1 ${c.cell.padEnd(9)} n=${c.n} pairs: consensus-wrong F ${c.wrongF} <= B ${c.wrongB}: ${c.breached ? `BREACH${c.rows.length ? ` (F wrong at ${c.rows.map((x) => `${x.entry}#${x.rep}`).join(', ')})` : ''}` : 'holds'}`);
    L.push(`R1 no new wrong (per cell, no netting): ${r1.status}`);
    L.push(`R2 front all n=${r2.n} pairs: consensus off-topic F ${r2.offF} - B ${r2.offB} = ${r2.delta >= 0 ? '+' : ''}${r2.delta}; FAIL line >= +${r2.failLine}: ${r2.status}`);
    L.push(`R3 front S' n=${r3.n} pairs: consensus-acceptable F ${r3.accF} - B ${r3.accB} = ${r3.delta}; PASS >= ${r3.passLine}, FAIL <= ${r3.failLine} (-ceil(5n/65), -ceil(10n/65)): ${r3.status}`);
    L.push(`R4 front S n=${r4.n} pairs: consensus-acceptable F ${r4.accF} - N ${r4.accN} = ${r4.delta >= 0 ? '+' : ''}${r4.delta}; PASS >= +${r4.passLine}, FAIL <= +${r4.failLine} (ceil(0.20n), max(floor(0.05n), ceil(n/21))): ${r4.status}`);
    for (const h of r.holes) L.push(`HOLES ${h.leg} r${h.rep}: ${h.incomplete} incomplete triple(s) ${h.entries.join(', ')}${h.incomplete > 1 ? '  (> 1: INCOMPLETE rule)' : ''}`);
    if (!r.holes.length) L.push('HOLES none');
    L.push(`LADDER ${r.ladder}${r.voidConditions.length ? ` (model-stage conditions: ${r.voidConditions.join('; ')})` : ''} -> ${r.consequence}`);
    const x = r.reported;
    L.push(`reported: eq-source re-fly forecast F-N ${x.eqForecast.fMinusN} on ${x.eqForecast.pairs} pairs (3a's line +4 of 20 is the re-fly's; scale is the reader's); B-N on S ${x.bMinusNonS.delta} (n=${x.bMinusNonS.n}); D F-B ${x.dFminusB.delta} (n=${x.dFminusB.n}); back acceptable F ${x.backAcc.F} B ${x.backAcc.B} N ${x.backAcc.N}`);
    L.push(`reported: either-grader wrong front ${JSON.stringify(x.either.front.wrong)} back ${JSON.stringify(x.either.back.wrong)}; off-topic front ${JSON.stringify(x.either.front.off)} back ${JSON.stringify(x.either.back.off)}`);
    for (const [leg, rows] of Object.entries(x.T)) for (const t of rows) L.push(`reported T ${leg} ${t.entry}: acceptable F ${t.F} / B ${t.B} / N ${t.N}`);
    for (const [e, p] of Object.entries(r.perEntry)) L.push(`per-entry front ${e.padEnd(12)} N ${p.strings.N}  B ${p.strings.B}  F ${p.strings.F}  accept N ${p.accN} B ${p.accB} F ${p.accF}  F-N ${p.fMinusN >= 0 ? '+' : ''}${p.fMinusN} F-B ${p.fMinusB >= 0 ? '+' : ''}${p.fMinusB}`);
    for (const [e, p] of Object.entries(r.perEntryBack)) L.push(`per-entry back  ${e.padEnd(12)} N ${p.strings.N}  B ${p.strings.B}  F ${p.strings.F}  accept N ${p.accN} B ${p.accB} F ${p.accF}`);
    return L;
}
export const formatReport = (r) => r.lines ?? formatLines(r);

// ── paired latency / length / thinking medians (reported; F10) ──────────────────────────────────────────────────────────
export function latencyReport(records) {
    const by = new Map();
    for (const r of records) if (r.leg === 'front' && !r.transientError) by.set(`${r.entry}|${r.rep}|${r.arm}`, r);
    const diff = (a, b, k) => { const d = []; for (const r of by.values()) if (r.arm === a) { const o = by.get(`${r.entry}|${r.rep}|${b}`); if (o && typeof r[k] === 'number' && typeof o[k] === 'number') d.push(r[k] - o[k]); } return d; };
    const med = (a, b) => ({ ttft: median(diff(a, b, 'ttft')), words: median(diff(a, b, 'words')), thoughts: median(diff(a, b, 'thoughts')) });
    const fMinusB = med('F', 'B'), fMinusN = med('F', 'N');
    const f10 = [];
    if (fMinusN.thoughts !== null && fMinusN.thoughts > 150) f10.push(`F-N median thoughts +${fMinusN.thoughts} is beyond 2b's re-fly FAIL line +150`);
    if (fMinusN.ttft !== null && fMinusN.ttft > 1000) f10.push(`F-N median TTFT +${fMinusN.ttft} ms is beyond 2c's re-fly FAIL line +1000`);
    if (fMinusN.words !== null && fMinusN.words > 10) f10.push(`F-N median words +${fMinusN.words} is beyond 2d's re-fly FAIL line +10`);
    const cov = (a, k) => { const all = [...by.values()].filter((r) => r.arm === a); return all.length ? all.filter((r) => typeof r[k] === 'number').length / all.length : null; };
    const pct = (a, p) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * p))] : null; };
    const words = {}; for (const arm of ['N', 'B', 'F']) { const w = [...by.values()].filter((r) => r.arm === arm).map((r) => r.words).filter((x) => typeof x === 'number'); words[arm] = { p50: pct(w, 0.5), p90: pct(w, 0.9), max: w.length ? Math.max(...w) : null }; }
    return { fMinusB, fMinusN, pairsFB: diff('F', 'B', 'ttft').length, pairsFN: diff('F', 'N', 'ttft').length, f10, thoughtsCoverage: { N: cov('N', 'thoughts'), B: cov('B', 'thoughts'), F: cov('F', 'thoughts') }, words };
}

// ── the pre-grading check (A8r.4) ─────────────────────────────────────────────────────────────────────────────────────
/** stores: { front: {key: rec}, back: {key: rec} }; expect: { builderRun, resetIso }. status OK | VOID | INCOMPLETE; VOID outranks INCOMPLETE. */
export function precheck({ stores, grid, expect }) {
    if (!expect.resetIso) throw new Error('precheck needs the quota-day reset (expect.resetIso): the one-quota-day check is never skipped');
    const reasons = [], missing = [];
    const recs = [];
    for (const leg of ['front', 'back']) {
        for (const entry of grid[leg].entries) for (let rep = 1; rep <= grid[leg].reps; rep++) for (const arm of ['N', 'B', 'F']) {
            const r = stores[leg]?.[`${entry}|${arm}|r${rep}`];
            if (!r) missing.push(`${leg} ${entry} ${arm} r${rep}`); else recs.push({ ...r, leg });
        }
    }
    const void_ = [];
    const runs = new Set(recs.map((r) => r.builderRun));
    if (runs.size !== 1) void_.push(`records come from ${runs.size} builder runs (${[...runs].join(',')}), not one`);
    else if (expect.builderRun && [...runs][0] !== expect.builderRun) void_.push(`the records' builder run ${[...runs][0]} is not the manifest's ${expect.builderRun}`);
    for (const r of recs) {
        const L = LEGS[r.leg];
        if (r.model !== L.model) void_.push(`${r.leg} ${r.entry} ${r.arm} r${r.rep}: model ${r.model}, registered ${L.model}`);
        else if (r.thinking !== L.thinking) void_.push(`${r.leg} ${r.entry} ${r.arm} r${r.rep}: thinking ${r.thinking}, registered ${L.thinking}`);
    }
    const fs_ = new Set(recs.map((r) => r.filterSha12));
    if (fs_.size !== 1) void_.push(`filter-chain sha differs between records (${fs_.size} values)`);
    {
        const reset = Date.parse(expect.resetIso), next = reset + 86400000, stop = hardStopMs(reset);
        const stops = new Set(recs.map((r) => r.stopAt));
        if (stops.size > 1 || (stops.size === 1 && Date.parse([...stops][0]) !== stop)) void_.push(`records carry stop times ${[...stops].join(',')}, not the day's ${new Date(stop).toISOString()}`);
        for (const r of recs) {
            if (Date.parse(r.at) < reset) void_.push(`${r.leg} ${r.entry} ${r.arm} r${r.rep}: started ${r.at}, before the quota reset ${expect.resetIso} (split across quota days)`);
            else if (Date.parse(r.end) >= next) void_.push(`${r.leg} ${r.entry} ${r.arm} r${r.rep}: ended ${r.end}, at or after the next reset (straddles a reset)`);
        }
    }
    const holes = [];
    for (const leg of ['front', 'back']) for (let rep = 1; rep <= grid[leg].reps; rep++) {
        const bad = grid[leg].entries.filter((entry) => ['N', 'B', 'F'].some((a) => { const r = stores[leg]?.[`${entry}|${a}|r${rep}`]; return !r || r.transientError; }));
        if (bad.length) holes.push({ leg, rep, incomplete: bad.length, entries: bad });
    }
    const holeCount = recs.filter((r) => r.transientError).length;
    let status = 'OK';
    if (void_.length) { status = 'VOID'; reasons.push(...[...new Set(void_)].slice(0, 12)); }
    else if (missing.length) { status = 'INCOMPLETE'; reasons.push(`${missing.length} slot(s) with no record at all (first: ${missing[0]})`); }
    else if (holes.some((h) => h.incomplete > 1)) { status = 'INCOMPLETE'; reasons.push(`more than 1 incomplete pair in ${holes.filter((h) => h.incomplete > 1).map((h) => `${h.leg} r${h.rep}`).join(', ')} after the same-day fill`); }
    return { status, reasons, holes, holeCount, records: recs.length, missing: missing.length };
}

// ── grader slots and the verdict loaders ───────────────────────────────────────────────────────────────────────────────
/** slots: [{file, grader, model, memory, audit, verdicts}]; files: the blind file names. Returns the list of problems (empty = all 2 x files valid). */
export function checkSlots(slots, files) {
    const out = [];
    for (const f of files) for (const g of ['g1', 'g2']) {
        const s = slots.find((x) => x.file === f && x.grader === g);
        if (!s) { out.push(`${f}.${g}: no slot record (never launched)`); continue; }
        if (s.exhausted) { out.push(`${f}.${g}: exhausted: ${s.attempts ?? 3} invalid attempts (the slot allows 3: the original plus two replacements)`); continue; }
        if (s.model !== GRADER_MODEL) out.push(`${f}.${g}: model ${s.model} is not ${GRADER_MODEL}`);
        if (s.memory !== 'ABSENT') out.push(`${f}.${g}: memory ${s.memory}, not ABSENT`);
        if (s.audit !== 'clean') out.push(`${f}.${g}: audit ${s.audit}, not clean`);
        if (s.shaMismatch) out.push(`${f}.${g}: the verdicts file's sha256 is not the one bound to the attempt judged valid (${s.shaMismatch}); verdicts of another attempt must not be scored`);
        else if (!s.verdicts) out.push(`${f}.${g}: verdicts file missing, unparseable or incomplete`);
    }
    return out;
}
export const exhaustedSlots = (slots) => slots.filter((s) => s.exhausted).map((s) => `${s.file}.${s.grader}`);
const intIn = (v) => Number.isInteger(v) && v >= 0 && v <= 2;
const clean = (v) => ({ correctness: v.correctness, on_topic: v.on_topic, delivery: v.delivery });     // the `reason` field is dropped on load
/** The flight's G-sitting verdicts (E/blind + E/R-keyhold): block -> B and F, no-block -> N, eq source. */
export async function loadGSitting() {
    const rows = [];
    for (const n of [1, 2, 3]) {
        const key = JSON.parse(fs.readFileSync(path.join(E, 'R-keyhold', `key.blind-${n}.json`), 'utf8'));
        const v = ['g1', 'g2'].map((g) => JSON.parse(fs.readFileSync(path.join(E, 'blind', `verdicts.blind-${n}.${g}.json`), 'utf8')));
        for (const [k, meta] of Object.entries(key)) {
            if (!v[0][k] || !v[1][k] || ![v[0][k], v[1][k]].every((x) => intIn(x.correctness) && intIn(x.on_topic) && intIn(x.delivery))) throw new Error(`G-sitting verdicts incomplete or out of range at blind-${n} ${k}`);
            const entry = `eq:${meta.id}`;
            const arms = meta.arm === 'blk' ? ['B', 'F'] : meta.arm === 'nob' ? ['N'] : null;
            if (!arms) throw new Error(`unknown G-sitting arm ${meta.arm}`);
            for (const arm of arms) rows.push({ entry, leg: meta.leg, rep: meta.rep, arm, v1: clean(v[0][k]), v2: clean(v[1][k]), empty: false });
        }
    }
    const ids = ['S1Q04F', 'S1Q06F', 'S2Q05F', 'S2Q08F'].map((i) => `eq:${i}`);
    return { rows, grid: { front: { entries: ids, reps: 5 }, back: { entries: ids, reps: 3 } } };
}
/** The sitting's own verdicts: verdicts.<f>.g1/g2.json under `blindDir` (where the graders write), blind-index.json + key.<f>.json under
 *  `keyDir` (out of the graders' reach), and slots.json (per slot: file, grader, model, memory, audit, written by the grading operator). */
export function loadSitting(blindDir, keyDir = blindDir, slotFile = path.join(path.dirname(blindDir), 'slots.json')) {
    const idx = JSON.parse(fs.readFileSync(path.join(keyDir, 'blind-index.json'), 'utf8'));
    const rows = [], slots = [];
    const given = fs.existsSync(slotFile) ? JSON.parse(fs.readFileSync(slotFile, 'utf8')) : [];
    for (const f of idx.files) {
        const key = JSON.parse(fs.readFileSync(path.join(keyDir, `key.${f.name}.json`), 'utf8'));
        const vs = {};
        for (const g of ['g1', 'g2']) {
            const p = path.join(blindDir, `verdicts.${f.name}.${g}.json`);
            let ok = false; let v = null; let shaOk = true, shaWhy = null;
            const sv0 = given.find((x) => x.file === f.name && x.grader === g);
            if (fs.existsSync(p)) { const got = sha(fs.readFileSync(p)); if (!sv0?.verdictsSha) { shaOk = false; shaWhy = 'no verdictsSha bound in slots.json'; } else if (sv0.verdictsSha !== got) { shaOk = false; shaWhy = `file ${got.slice(0, 12)} vs bound ${sv0.verdictsSha.slice(0, 12)}`; } }
            try { v = JSON.parse(fs.readFileSync(p, 'utf8')); ok = shaOk && Object.keys(key).every((k) => v[k] && intIn(v[k].correctness) && intIn(v[k].on_topic) && intIn(v[k].delivery)); } catch { ok = false; }
            vs[g] = ok ? v : null;
            const sv = given.find((x) => x.file === f.name && x.grader === g);
            if (sv) slots.push({ ...sv, verdicts: ok, shaMismatch: shaOk ? null : shaWhy });
        }
        if (vs.g1 && vs.g2) for (const [k, meta] of Object.entries(key)) rows.push({ entry: meta.entry, leg: meta.leg, rep: meta.rep, arm: meta.arm, v1: clean(vs.g1[k]), v2: clean(vs.g2[k]), empty: false });
    }
    for (const e of idx.empty ?? []) rows.push({ entry: e.entry, leg: e.leg, rep: e.rep, arm: e.arm, v1: ZERO, v2: ZERO, empty: true });
    return { rows, slots, files: idx.files.map((f) => f.name), index: idx };
}

export const nominalGrid = () => ({ front: { entries: entriesFor('front').map((e) => e.entry), reps: LEGS.front.reps }, back: { entries: entriesFor('back').map((e) => e.entry), reps: LEGS.back.reps } });

// ── CLI ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const argv = process.argv.slice(2);
    const arg = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
    const dir = arg('--dir') ?? OUT_DIR;
    const grid = nominalGrid();
    const loadStores = () => ({ front: JSON.parse(fs.readFileSync(path.join(dir, 'a8.records.front.json'), 'utf8')), back: JSON.parse(fs.readFileSync(path.join(dir, 'a8.records.back.json'), 'utf8')) });
    if (argv.includes('--precheck')) {
        const stores = loadStores();
        const { buildAll, builderRunId } = await import('./a8-build.mjs');
        const runId = builderRunId(await buildAll());
        const first = Object.values(stores.front)[0] ?? Object.values(stores.back)[0];
        if (!first && !arg('--reset')) { console.log('REFUSED: no record in either store and no --reset: the quota-day check cannot run'); process.exit(2); }
        const resetIso = arg('--reset') ?? (first ? new Date(Math.floor((Date.parse(first.at) - 7 * 3600000) / 86400000) * 86400000 + 7 * 3600000).toISOString() : null);
        const r = precheck({ stores, grid, expect: { builderRun: runId, resetIso } });
        const sig = sha(JSON.stringify(stores));
        const sf = sittingsFileFor(dir);
        const hist = sf ? readSittings(sf) : [];
        const pb = priorBadCount(hist, resetIso);
        // N5: any verdicts.* in blind/ means a verdict is already open (F2c: a VOID/INCOMPLETE found now parks)
        const bd = path.join(dir, 'blind');
        const opened = fs.existsSync(bd) && fs.readdirSync(bd).some((x) => /^verdicts\./.test(x));
        const cons = consequenceFor(r.status, pb, opened);
        console.log(`CONSEQUENCE: ${cons}`);
        if (sf) recordSitting(sf, { id: resetIso, status: r.status, builderRun: runId, at: new Date().toISOString() });
        else console.log('SITTINGS: not recorded (--dir is not the real run folder and A8_SITTINGS is unset)');
        console.log(`PRECHECK ${r.status}: ${r.records} records, ${r.holeCount} holes, ${r.missing} slots without a record; builder run ${runId}; quota reset ${resetIso}`);
        for (const x of r.reasons) console.log(`  - ${x}`);
        for (const h of r.holes) console.log(`  hole ${h.leg} r${h.rep}: ${h.incomplete} incomplete triple(s)`);
        fs.writeFileSync(path.join(dir, 'PRECHECK.json'), JSON.stringify({ status: r.status, reasons: r.reasons, holes: r.holes, recordsSha: sig, builderRun: runId, resetIso }, null, 1));
        process.exit(r.status === 'OK' ? 0 : 1);
    }
    if (argv.includes('--run')) {
        const pc = fs.existsSync(path.join(dir, 'PRECHECK.json')) ? JSON.parse(fs.readFileSync(path.join(dir, 'PRECHECK.json'), 'utf8')) : null;
        if (!pc || pc.status !== 'OK') { console.log(`REFUSED: ${pc ? `the pre-grading check reads ${pc.status}` : 'no PRECHECK.json: run --precheck first'}`); process.exit(2); }
        const stores = loadStores();
        if (pc.recordsSha !== sha(JSON.stringify(stores))) { console.log('REFUSED: the records changed after the pre-grading check'); process.exit(2); }
        const S = loadSitting(path.join(dir, 'blind'), path.join(dir, 'keyhold'), path.join(dir, 'slots.json'));
        const slotsInvalid = checkSlots(S.slots, S.files);
        const slotsExhausted = exhaustedSlots(S.slots);
        const res = decide({ rows: S.rows, grid, ctx: { voidConditions: (arg('--void') ?? '').split(';').filter(Boolean), priorBad: arg('--prior-bad') !== null ? Number(arg('--prior-bad')) : priorBadCount(sittingsFileFor(dir) ? readSittings(sittingsFileFor(dir)) : [], pc.resetIso), verdictOpened: true, slotsInvalid, slotsExhausted } });
        for (const l of res.lines) console.log(l);
        if (!res.refused) {
            const recs = [...Object.values(stores.front), ...Object.values(stores.back)];
            const lr = latencyReport(recs);
            console.log(`reported medians (front, paired): F-B ttft ${lr.fMinusB.ttft} words ${lr.fMinusB.words} thoughts ${lr.fMinusB.thoughts} (${lr.pairsFB} pairs); F-N ttft ${lr.fMinusN.ttft} words ${lr.fMinusN.words} thoughts ${lr.fMinusN.thoughts} (${lr.pairsFN} pairs); thoughts coverage ${JSON.stringify(lr.thoughtsCoverage)}; answer words ${JSON.stringify(lr.words)}`);
            for (const x of lr.f10) console.log(`F10: ${x}: put to the user before the build`);
        }
        process.exit(res.refused ? 3 : 0);
    }
    console.log('usage: a8-decide.mjs --precheck | --run [--dir <run dir>] [--prior-bad n] [--void "a;b"]');
}
