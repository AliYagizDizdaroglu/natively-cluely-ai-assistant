// compose-rm.mjs: composes P3app, P6-REAL, P6-ORACLE, the two -cont rows and the P3 reference from the graded rematch batch and prints every table + the DECISION RULE of REGISTER-rematch.md rev 3a. Calls NO model.
//   node compose-rm.mjs [--round 1|2] [--dry] [--dir <grade dir>] [--runs-dir <dir>] [--skip-launch-audit]
// Order: pins -> A, A' -> older sets (grade4s, grade6p: launch audits) -> the rematch verdict set (all files, launch audit, key) -> app pins unchanged -> the graded (source,id) set must equal the registered batch
// -> Live rows of ans-r1/ans-r2 and bare-r1/bare-r2 (sha-bound to the build records) -> REAL routes -> marker / no-answer lists re-derived and equal to the build's -> tables, drift gate, rule.
// Descriptive tables + ONE rule (per rep, P6-REAL, common item set, new-batch verdicts). A dry export is marked NOT A RESULT. Refuses loudly (exit 2) on anything missing. Ids and numbers only.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GRM, APP_RUNS, REPS, GRADERS, baseDir, verifyPinsRm, loadItems6, loadA, loadAprime, loadGradeSet, loadGradeSetRm, liveRowsRm, realChecked, appPinsProblem, batchEntries, expectedBatchKeys, markerStrings, pct, refuse, shaFile, sha256, G4DIR, G6, ET } from './librm.mjs';
import { anchorAgreement, flagsOf } from '../grade6p/compose-6p.mjs';

export const GROUPS = ['EASY', 'HARD', 'FOLLOW-UP', 'ALL'];
export const ROW_IDS = ['P3app', 'P6-REAL', 'P6-ORACLE', 'P6-REAL-cont', 'P6-ORACLE-cont', 'P3'];
export const ROW_DESC = {
    P3app: 'plain 3.8 Live with the APP prompt for every item (the CANDIDATE)', 'P6-REAL': 'ans-rK on router-easy items, A (mains) / A\' (follow-ups) on the rest; REAL-invalid -> A/A\' (the DECISIVE comparator, a PROXY of today\'s path)',
    'P6-ORACLE': 'ans-rK on I-EASY items, A/A\' on I-HARD', 'P6-REAL-cont': 'P6-REAL with the bare-rK EASY slot (6-path continuity, not decisive)', 'P6-ORACLE-cont': 'P6-ORACLE with the bare-rK EASY slot (continuity)', P3: 'bare Live (harness prompt) for every item: reference row, grade6p verdicts',
};
// every field is a registered rule; calibration flips each one to watch a test fail (a mutant)
export const DEFAULT_RULES = { invalidToAA: true, excludeNA: true, clauseA: true, clauseB: true, clauseC: true, bothReps: true, decideOnPooled: false, marginA: 2, marginC: 2, ties: 'pass', driftMax: 4 };
const isAcc = (v) => v.correctness === 2 && v.on_topic === 2;
const isWrong = (v) => v.correctness === 0;
const jointAcc = (g) => GRADERS.every((k) => isAcc(g[k]));
const jointWrong = (g) => GRADERS.some((k) => isWrong(g[k]));
const gradeOf = (ctx, src, id) => { const g = ctx.grades[src]?.[id]; if (!g || !GRADERS.every((k) => g[k] && [g[k].correctness, g[k].on_topic].every((x) => [0, 1, 2].includes(x)))) throw new Error(`no complete grade (both graders) for ${src} ${id}`); return g; };
const aaSrc = (id, ctx) => (ctx.group[id] === 'FOLLOW-UP' ? (ctx.aprimeNa.includes(id) ? null : 'Aprime') : 'A');

/** { kind: 'live'|'aa'|'na', src } of an item for a row and rep. REAL: easy-answer -> EASY slot, hard -> A/A', invalid -> A/A' (never the ORACLE route). */
export function slotOf(row, id, rep, ctx, rules = DEFAULT_RULES) {
    if (row === 'P3app') return { kind: 'live', src: `ans-${rep}` };
    if (row === 'P3') return { kind: 'live', src: `bare-${rep}` };
    const m = /^P6-(REAL|ORACLE)(-cont)?$/.exec(row);
    if (!m) throw new Error(`unknown row ${row}`);
    const easySrc = m[2] ? `bare-${rep}` : `ans-${rep}`;
    let r;
    if (m[1] === 'ORACLE') r = ctx.oracle[id];
    else {
        r = ctx.real[id]?.route;
        if (!r) throw new Error(`no REAL route for ${id}`);
        if (r === 'INVALID') r = rules.invalidToAA ? 'HARD' : ctx.oracle[id];
    }
    if (r === 'EASY') return { kind: 'live', src: easySrc };
    if (r !== 'HARD') throw new Error(`${id}: route ${r}`);
    const s = aaSrc(id, ctx);
    return s ? { kind: 'aa', src: s } : { kind: 'na', src: null };
}
/** The common item set: items whose P6 slot is n/a are excluded from BOTH sides. REAL and ORACLE must agree on which (registration: EF02, EF07 route hard under both). */
export function commonSet(ctx, rep, rules = DEFAULT_RULES) {
    const na = (row) => ctx.ids.filter((id) => slotOf(row, id, rep, ctx, rules).kind === 'na');
    const nr = na('P6-REAL'), no = na('P6-ORACLE');
    if (JSON.stringify(nr) !== JSON.stringify(no)) throw new Error(`the n/a items differ between P6-REAL [${nr}] and P6-ORACLE [${no}]: the registration's single common item set does not exist; STOP`);
    return { ids: rules.excludeNA ? ctx.ids.filter((id) => !nr.includes(id)) : ctx.ids.slice(), excluded: nr };
}
const emptyCell = () => ({ n: 0, correct: 0, weak: 0, wrong: 0, g1acc: 0, g1wrong: 0, g2acc: 0, g2wrong: 0, naIds: [] });
/** Cells per group over `ids`: n, correct (both graders correctness 2 and on_topic 2), weak, wrong (either grader correctness 0), per-grader acceptable/wrong. */
export function cellsOf(row, rep, ctx, rules, ids) {
    const out = {};
    for (const G of GROUPS) {
        const t = emptyCell();
        for (const id of ids.filter((x) => G === 'ALL' || ctx.group[x] === G)) {
            const s = slotOf(row, id, rep, ctx, rules);
            if (s.kind === 'na') { t.naIds.push(id); continue; }
            const g = gradeOf(ctx, s.src, id);
            t.n++;
            if (jointAcc(g)) t.correct++; else if (jointWrong(g)) t.wrong++; else t.weak++;
            for (const k of GRADERS) { if (isAcc(g[k])) t[`${k}acc`]++; if (isWrong(g[k])) t[`${k}wrong`]++; }
        }
        out[G] = t;
    }
    return out;
}
const sumCells = (a, b) => Object.fromEntries(GROUPS.map((G) => [G, Object.fromEntries(Object.keys(emptyCell()).map((k) => [k, k === 'naIds' ? [...a[G].naIds, ...b[G].naIds] : a[G][k] + b[G][k]]))]));

/** The decision rule (per rep, P6-REAL, common set). Returns every table cell and the verdict 'CANDIDATE' | 'NOT'. */
export function decide(ctx, rules = DEFAULT_RULES) {
    const rows = {}, common = {};
    for (const rep of REPS) common[rep] = commonSet(ctx, rep, rules);
    for (const row of ROW_IDS) { rows[row] = {}; for (const rep of REPS) rows[row][rep] = cellsOf(row, rep, ctx, rules, common[rep].ids); rows[row].pooled = sumCells(rows[row].r1, rows[row].r2); }
    const full = { P3app: {}, P3: {} };
    for (const row of ['P3app', 'P3']) for (const rep of REPS) full[row][rep] = cellsOf(row, rep, ctx, rules, ctx.ids);
    const ge = (x, y) => (rules.ties === 'pass' ? x >= y : x > y), le = (x, y) => (rules.ties === 'pass' ? x <= y : x < y);
    const evalOn = (p, q) => {
        const a = !rules.clauseA || ge(p.ALL.correct, q.ALL.correct - rules.marginA), b = !rules.clauseB || le(p.ALL.wrong, q.ALL.wrong), c = !rules.clauseC || ge(p['FOLLOW-UP'].correct, q['FOLLOW-UP'].correct - rules.marginC);
        return { a, b, c, ok: a && b && c, v: { allCorrect: [p.ALL.correct, q.ALL.correct], allWrong: [p.ALL.wrong, q.ALL.wrong], fuCorrect: [p['FOLLOW-UP'].correct, q['FOLLOW-UP'].correct] } };
    };
    const reps = Object.fromEntries(REPS.map((rep) => [rep, evalOn(rows.P3app[rep], rows['P6-REAL'][rep])]));
    const pooled = evalOn(rows.P3app.pooled, rows['P6-REAL'].pooled);
    const ok = rules.decideOnPooled ? pooled.ok : rules.bothReps ? REPS.every((r) => reps[r].ok) : REPS.some((r) => reps[r].ok);
    return { rows, full, common, reps, pooled, verdict: ok ? 'CANDIDATE' : 'NOT' };
}
/** Drift gate over the 45 anchors (A 31 + A' 14), new batch vs grade6p: > driftMax joint-class changes = INCONCLUSIVE (round 1: one re-grade allowed); round 2 > driftMax = STOP. */
export function driftGate({ oldA6, oldAp6, newA, newAp, mainIds, apIds, round, rules = DEFAULT_RULES }) {
    const a = anchorAgreement(oldA6, newA, mainIds), b = anchorAgreement(oldAp6, newAp, apIds);
    const n = a.n + b.n, changes = n - (a.sameClass + b.sameClass);
    return { n, changes, status: changes > rules.driftMax ? (round === 2 ? 'STOP' : 'INCONCLUSIVE') : 'OK', mainsAgreement: a, followupsAgreement: b };
}

// ---------------------------------------------------------------- latency (clip-end instrument) over `answer` outcomes; failures listed by id
export function latencyOf(rows, ids) {
    const sel = ids.map((id) => { const r = rows[id]; if (!r) throw new Error(`no Live row for ${id}`); return r; });
    const ans = sel.filter((r) => r.outcome === 'answered'), st = ans.map((r) => r.startMs), en = ans.map((r) => r.endMs);
    return { n: ans.length, of: sel.length, start: [pct(st, 0.5), pct(st, 0.9)], end: [pct(en, 0.5), pct(en, 0.9)] };
}
export const failuresOf = (rows) => ({ error: Object.values(rows).filter((r) => r.outcome === 'apology').map((r) => r.id), nonanswer: Object.values(rows).filter((r) => r.outcome === 'nonanswer' && r.rawOutcome !== 'silent').map((r) => r.id), silent: Object.values(rows).filter((r) => r.rawOutcome === 'silent').map((r) => r.id) });
export function latencyReport(ctx) {
    const idsBy = { all: ctx.ids, 'REAL-invalid': ctx.ids.filter((id) => ctx.real[id].raw === 'invalid'), 'REAL-hard': ctx.ids.filter((id) => ctx.real[id].raw === 'hard'), 'REAL-easy-answer': ctx.ids.filter((id) => ctx.real[id].raw === 'easy-answer') };
    const out = {};
    for (const rep of REPS) for (const [lab, src] of [['P3app', `ans-${rep}`], ['P3', `bare-${rep}`]]) {
        const rows = ctx.live[src]; if (!rows) throw new Error(`no Live rows for ${src}`);
        out[`${lab} ${rep}`] = { src, sets: Object.fromEntries(Object.entries(idsBy).map(([k, ids]) => [k, { ids: ids.length, ...latencyOf(rows, ids) }])), failures: failuresOf(rows) };
    }
    return out;
}

// ---------------------------------------------------------------- printing
const cellS = (t) => `n ${t.n} c ${t.correct} w ${t.weak} x ${t.wrong} (g1 ${t.g1acc}/${t.g1wrong} g2 ${t.g2acc}/${t.g2wrong})`;
const list = (a) => (a.length ? `[${a.join(',')}]` : '-');
const latS = (l) => `n ${l.n}/${l.of} start ${l.start[0]}/${l.start[1]} end ${l.end[0]}/${l.end[1]}`;
const clauseLine = (rep, name, e) => `${rep} ${name} (a) correct(P3app,ALL) ${e.v.allCorrect[0]} >= correct(P6-REAL,ALL) ${e.v.allCorrect[1]} - 2: ${e.a ? 'PASS' : 'FAIL'}; (b) wrong(P3app,ALL) ${e.v.allWrong[0]} <= wrong(P6-REAL,ALL) ${e.v.allWrong[1]}: ${e.b ? 'PASS' : 'FAIL'}; (c) correct(P3app,FOLLOW-UP) ${e.v.fuCorrect[0]} >= correct(P6-REAL,FOLLOW-UP) ${e.v.fuCorrect[1]} - 2: ${e.c ? 'PASS' : 'FAIL'} => ${e.ok ? 'pass' : 'fail'}`;
export function formatTables(res, ctx, lat, { title = '' } = {}) {
    const L = [];
    const nG = (G) => ctx.ids.filter((id) => G === 'ALL' || ctx.group[id] === G).length;
    L.push(`${title}items 47: EASY ${nG('EASY')}, HARD ${nG('HARD')}, FOLLOW-UP ${nG('FOLLOW-UP')}; common item set (n/a P6 slots excluded from BOTH sides): ${res.common.r1.ids.length} items, excluded ${list(res.common.r1.excluded)} (same under r2: ${JSON.stringify(res.common.r1.excluded) === JSON.stringify(res.common.r2.excluded)})`);
    L.push('cells: n = items with a slot answer, c = correct (both graders correctness 2 and on_topic 2), w = weak, x = wrong (either grader correctness 0), (g1 acc/wrong g2 acc/wrong); every row is over the SAME common items; groups EASY/HARD = I.route of the mains, FOLLOW-UP = items with a parent');
    for (const row of ROW_IDS) {
        L.push('', `-- ${row}: ${ROW_DESC[row]}`);
        for (const rep of [...REPS, 'pooled']) for (const G of GROUPS) L.push(`   ${rep.padEnd(6)} ${G.padEnd(9)} ${cellS(res.rows[row][rep][G])}`);
        if (res.full[row]) for (const rep of REPS) L.push(`   ${rep.padEnd(6)} ALL on the full 47 (beside, not decisive): ${cellS(res.full[row][rep].ALL)}; FOLLOW-UP ${cellS(res.full[row][rep]['FOLLOW-UP'])}`);
    }
    L.push('', '== LATENCY (Report 2): Live clip-end instrument, p50/p90 ms over `answer` outcomes only (n answered / items); failures listed by id; NOT in the rule (F8) ==');
    for (const [k, v] of Object.entries(lat)) {
        L.push(`-- ${k} (${v.src})`);
        for (const [s, x] of Object.entries(v.sets)) L.push(`   ${s.padEnd(17)} (${x.ids} ids) ${latS(x)}`);
        L.push(`   not in p50/p90 (counted, listed): error ${v.failures.error.length} ${list(v.failures.error)}, nonanswer ${v.failures.nonanswer.length} ${list(v.failures.nonanswer)}, silent ${v.failures.silent.length} ${list(v.failures.silent)}`);
    }
    return L.join('\n');
}
function anchorBlock(title, an) {
    const L = [`-- ${title}: n ${an.n}; g1 exact ${an.sameByGrader.g1}/${an.n}, g2 exact ${an.sameByGrader.g2}/${an.n}, joint class ${an.sameClass}/${an.n}; items that differ anywhere ${list(an.diffIds)}`];
    for (const x of an.items) L.push(`   ${x.id}  g1 ${x.per.g1.old} -> ${x.per.g1.new}${x.per.g1.same ? '' : ' DIFF'}  g2 ${x.per.g2.old} -> ${x.per.g2.new}${x.per.g2.same ? '' : ' DIFF'}  class ${x.oldClass} -> ${x.newClass}${x.sameClass ? '' : ' DIFF'}`);
    return L.join('\n');
}

// ---------------------------------------------------------------- the run
async function main() {
    const argv = process.argv.slice(2), argOf = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined; };
    for (const a of argv) if (a.startsWith('--') && !['--round', '--dry', '--dir', '--runs-dir', '--skip-launch-audit'].includes(a)) refuse(`unknown option ${a}`);
    const ROUND = Number(argOf('--round') ?? 1); if (![1, 2].includes(ROUND)) refuse('--round is 1 or 2');
    const DIR = path.resolve(argOf('--dir') ?? baseDir({ round: ROUND, dry: argv.includes('--dry') })), skipAudit = argv.includes('--skip-launch-audit');
    if (skipAudit && !path.relative(GRM, DIR).startsWith('..')) refuse('--skip-launch-audit is a calibration seam: not allowed inside grade-rm');
    try {
        const pins = verifyPinsRm();
        const items = await loadItems6();
        const A = loadA(items.mains), AP = loadAprime(items);
        console.log(`registration rev 3a sha256 ${pins.RematchRegister.slice(0, 8)}...${pins.RematchRegister.slice(-6)}; A sha256 ${A.sha.slice(0, 8)}...${A.sha.slice(-8)}; A' sha256 ${AP.sha.slice(0, 8)}...${AP.sha.slice(-8)} (HIGH gate ${AP.gate.level})`);
        const O = loadGradeSet({ dir: G4DIR, kind: '4s' }), N6 = loadGradeSet({ dir: G6, kind: '6p' });
        if (O.rec.bRun !== 'bare-r1' || O.rec.aAnswersSha256 !== A.sha || N6.rec.aAnswersSha256 !== A.sha || N6.rec.aprimeSha256 !== AP.sha) throw new Error('the older sets were not built from this A / A\' / bare-r1');
        console.log(`older sets: grade4s ${Object.values(O.grades).reduce((n, g) => n + Object.keys(g).length, 0)} and grade6p ${Object.values(N6.grades).reduce((n, g) => n + Object.keys(g).length, 0)} verdicts (launch audits ${O.audited && N6.audited ? 'clean' : 'ran'})`);
        const N = loadGradeSetRm({ dir: DIR, skipAudit }), rec = N.rec, DRY = !!rec.dry;
        if (rec.round !== ROUND) throw new Error(`the build record is round ${rec.round}, asked for round ${ROUND}`);
        if (rec.aAnswersSha256 !== A.sha || rec.aprimeSha256 !== AP.sha) throw new Error('A or A\' file differs from the one the batch was built from');
        for (const [k, v] of Object.entries(rec.pins)) if (pins[k] !== v) throw new Error(`pin ${k} differs from the build record`);
        if (!DRY) { const pp = appPinsProblem(rec); if (pp) throw new Error(`app artefacts ${pp}`); }
        const want = expectedBatchKeys(items, AP.missing), got = new Set();
        for (const [src, byId] of Object.entries(N.grades)) for (const id of Object.keys(byId)) got.add(`${src}|${id}`);
        const lack = [...want].filter((x) => !got.has(x)), extra = [...got].filter((x) => !want.has(x));
        if (lack.length || extra.length) throw new Error(`the graded set differs from the registered batch: missing [${lack}] extra [${extra}]`);
        console.log(`rematch batch (round ${ROUND}): ${got.size} verdicts over ${Object.keys(rec.packets).length} files${DRY ? ' [DRY export, bare stand-ins: NOT A RESULT]' : ''}; launch audit ${N.audited ? 'clean' : 'skipped'}; graded set = the registered batch; app pins ${DRY ? 'not enforced (dry)' : 'unchanged since the build'}`);

        // grades: new batch for ans-rK, A, A'; old sets for the bare-rK reference rows and the anchors
        const grades = { 'ans-r1': N.grades['ans-r1'], 'ans-r2': N.grades['ans-r2'], A: N.grades.Aanchor, Aprime: N.grades.Aprime };
        grades['bare-r1'] = { ...O.grades.B, ...N6.grades['bare-r1'] }; grades['bare-r2'] = { ...N6.grades['bare-r2'] };
        for (const n of ['bare-r1', 'bare-r2']) { const miss = items.ids.filter((id) => !grades[n][id]); if (miss.length) throw new Error(`${n}: no old verdict for [${miss}]`); }
        // Live rows, bound to the shas of the build records
        const live = {}, runsApp = argOf('--runs-dir') ?? rec.appPins?.runsDir ?? `${ET}/runs`;
        for (const n of APP_RUNS) {
            const L = liveRowsRm(n, items, { runsDir: runsApp, skipFresh: true, fileBase: rec.standIn ? rec.standIn[n] : n }), m = rec.liveMeta[n];
            if (!m || L.meta.runSha256 !== m.runSha256 || L.meta.answersSha256 !== m.answersSha256) throw new Error(`${n}: the run files changed since the blind export`);
            live[n] = L.rows;
        }
        for (const [n, m] of [['bare-r1', O.rec.liveMeta.B], ['bare-r2', N6.rec.liveMeta['bare-r2']]]) {
            const L = liveRowsRm(n, items, { skipFresh: true });
            if (!m || L.meta.runSha256 !== m.runSha256 || L.meta.answersSha256 !== m.answersSha256) throw new Error(`${n}: the run files changed since the older blind export`);
            live[n] = L.rows;
        }
        const rr = realChecked(items.ids).rr;
        if (sha256(Buffer.from(JSON.stringify(Object.fromEntries(items.ids.map((id) => [id, rr.real[id].raw]))))) !== rec.realMapSha256) throw new Error('the REAL route map differs from the one recorded at the build');
        // F5/F6 lists re-derived from the run files and compared with the build's
        const ents = batchEntries({ items, appRows: live, A, AP, M: rec.markers ?? markerStrings('') });
        for (const n of APP_RUNS) {
            const na = Object.fromEntries(['error', 'nonanswer', 'silent', 'marker-only'].map((w) => [w, ents.filter((e) => e.source === n && e.why === w).map((e) => e.id)])), mp = ents.filter((e) => e.source === n && e.marker).map((e) => `${e.id}:${e.marker}`);
            if (JSON.stringify(na) !== JSON.stringify(rec.noAnswer[n]) || JSON.stringify(mp) !== JSON.stringify(rec.markerPresent[n])) throw new Error(`${n}: the (no answer) / marker lists differ from the build record`);
        }
        const ctx = { ids: items.ids, group: items.group, oracle: items.route, real: rr.real, grades, live, aprimeNa: AP.missing };
        const res = decide(ctx), lat = latencyReport(ctx);
        const gate = driftGate({ oldA6: N6.grades.Aanchor, oldAp6: N6.grades.Aprime, newA: grades.A, newAp: grades.Aprime, mainIds: items.mains.map((m) => m.id), apIds: items.followups.map((f) => f.id).filter((id) => !AP.missing.includes(id)), round: ROUND });
        const an4 = anchorAgreement(O.grades.A, grades.A, items.mains.map((m) => m.id));
        const flags = flagsOf(ctx), aaIds = ctx.ids.filter((id) => slotOf('P6-REAL', id, 'r1', ctx).kind === 'aa');
        const aaT = (ids) => ({ n: ids.length, ttft: [pct(ids.map((id) => (A.byId[id] ?? AP.byId[id]).ttft), 0.5), pct(ids.map((id) => (A.byId[id] ?? AP.byId[id]).ttft), 0.9)] });

        const out = [];
        out.push(formatTables(res, ctx, lat, { title: DRY ? 'DRY (NOT A RESULT; bare stand-ins for the app runs) ' : '' }));
        out.push('', `A / A' ttft (own instrument, from request send): NOT comparable to the Live rows: A mains ${JSON.stringify(aaT(items.mains.map((m) => m.id)))}; A' ${JSON.stringify(aaT(Object.keys(AP.byId)))}; the ${aaIds.length} P6-REAL routed slots ${JSON.stringify(aaT(aaIds))}`);
        out.push('', '== flags ==', `REAL-invalid ${flags.invalid.length}: mains ${list(flags.invalid.filter((id) => ctx.group[id] !== 'FOLLOW-UP'))} follow-ups ${list(flags.invalid.filter((id) => ctx.group[id] === 'FOLLOW-UP'))} (P6-REAL -> A/A', never ORACLE)`, `REAL vs ORACLE differences (non-invalid) ${flags.diff.length}: ${list(flags.diff.map((d) => `${d.id}:${d.oracle}->${d.real}`))}`);
        for (const n of APP_RUNS) out.push(`${n} graded as "(no answer)" (F5/F6; they STAY in every denominator): ${Object.entries(rec.noAnswer[n]).map(([w, ids]) => `${w} ${ids.length} ${list(ids)}`).join(', ')}; answers carrying a marker string, kept as written: ${list(rec.markerPresent[n])}`);
        out.push('', '== ANCHORS (Report 3): new-batch verdicts vs the old ones, per item and grader slot (g1 vs g1, g2 vs g2; NOT in any table) ==');
        out.push(anchorBlock('A mains: new vs grade4s', an4), anchorBlock('A mains: new vs grade6p', gate.mainsAgreement), anchorBlock('A\' follow-ups: new vs grade6p', gate.followupsAgreement));
        out.push(`DRIFT GATE (vs grade6p, ${gate.n} anchors = 31 A + 14 A'): ${gate.changes} joint-class change(s); limit > ${DEFAULT_RULES.driftMax}  =>  ${gate.status}`);
        out.push('', '== DECISION RULE (fixed in the registration; per rep, P6-REAL, common item set, new-batch verdicts; ties pass; pooled reported, never decides) ==');
        for (const rep of REPS) out.push(clauseLine(rep, '', res.reps[rep]));
        out.push(clauseLine('pooled (reported only)', '', res.pooled));
        let verdictLine;
        if (gate.status === 'OK') verdictLine = res.verdict === 'CANDIDATE' ? 'VERDICT: CANDIDATE PRIMARY on BOTH reps (the next step is an in-app flight, not a switch)' : `VERDICT: NOT a candidate (today's path stays): ${REPS.filter((r) => !res.reps[r].ok).map((r) => `${r} fails`).join(', ')}`;
        else if (gate.status === 'INCONCLUSIVE') verdictLine = `VERDICT: NOT EVALUATED: anchor drift ${gate.changes} > ${DEFAULT_RULES.driftMax} of ${gate.n} = INCONCLUSIVE; ONE re-grade of the whole batch (new seed) is allowed: node build-blind-rm.mjs --round 2`;
        else verdictLine = `VERDICT: STOP: the re-grade also drifted (${gate.changes} > ${DEFAULT_RULES.driftMax} of ${gate.n}); a second failure = stop, no decision`;
        out.push(verdictLine, DRY ? '(DRY: NOT A RESULT)' : '');
        out.push('', REFERENCE_NOTE, 'Limits (registration): P6 is a proxy (separate runs; no hand-off, hedge or router session); P3app is a harness run of the app prompt, not the app; P6 HARD mains use A (bare question), follow-ups A\' (captured prompt); spoken vs text grading bias; 2 reps on one day; A/A\' one sample shared by both reps; HARD n 11, follow-ups n 14; 1-2 item differences are noise.');
        const text = out.join('\n'); console.log(text);
        const resFile = path.join(DIR, DRY ? 'compose-rm.dry.result.json' : 'compose-rm.result.json');
        fs.writeFileSync(resFile, JSON.stringify({ dry: DRY, round: ROUND, a: A.sha, aprime: AP.sha, gate: { status: gate.status, changes: gate.changes, n: gate.n }, verdict: gate.status === 'OK' ? res.verdict : null, reps: res.reps, pooled: res.pooled, common: { n: res.common.r1.ids.length, excluded: res.common.r1.excluded }, rows: res.rows, full: res.full, latency: lat, anchors: { vs4sA: { sameClass: an4.sameClass, diffIds: an4.diffIds }, vs6pA: { sameClass: gate.mainsAgreement.sameClass, diffIds: gate.mainsAgreement.diffIds }, vs6pAprime: { sameClass: gate.followupsAgreement.sameClass, diffIds: gate.followupsAgreement.diffIds } }, flags }, null, 1));
        console.log(`\nwrote ${path.relative(GRM, resFile)}`);
    } catch (e) { refuse(e.message); }
}
const REFERENCE_NOTE = 'Reference row (NOT composed; a different system and grading batch): in-app r2 mains 29/31, follow-ups 15/16 acceptable (bundle-1/flight/grade-r2/score-b1-r2.final.out.txt). P3 is the harness reference (grade6p verdicts).';
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
