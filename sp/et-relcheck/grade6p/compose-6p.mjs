// compose-6p.mjs: composes the six paths from the graded sources and prints every table of REGISTER-6paths.md rev 2a (Report 1-5). Calls NO model. Descriptive: no pass/fail rule.
//   node compose-6p.mjs [--dir <grade dir>]       default grade6p\ (blind\, keyhold\, verdicts\, launches.jsonl)
// Order: pins (4-source prereg, 7 files, registration) -> A and A' files -> grade4s verdict set (8 files, launch audit, key) -> grade6p verdict set (all files, launch audit, key) ->
// the graded (source, id) set must equal the registered batch exactly -> Live rows of all six runs (sha-bound to the build records) -> REAL routes -> tables.
// A dry export (grade6p\dry) is composed for testing only: paths needing bare-r2 are SKIPPED, output marked NOT A RESULT. Refuses loudly (exit 2) on anything missing.
// Prints ids and numbers only, never question or answer text.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { G6, G4DIR, FAMILIES, REPS, RUN_NAMES, GRADERS, pct, refuse, verifyPins, loadItems6, loadA, loadAprime, liveRowsAll, loadRealFromFiles, checkRealExpectations, loadGradeSet, shaFile, sha256, DIAG_LOG, ET } from './lib6p.mjs';

export const GROUPS = ['EASY', 'HARD', 'FOLLOW-UP', 'ALL'];
export const PATH_IDS = ['P1', 'P2', 'P3', 'P4', 'P5', 'P6'];
export const PATH_DESC = { P1: 'ET LOW for every item', P2: 'ET MEDIUM for every item', P3: 'bare Live for every item', P4: 'bare; HARD -> ET LOW', P5: 'bare; HARD -> ET MEDIUM', P6: 'bare; HARD -> 3.5-lite HIGH (A mains / A\' follow-ups); a PROXY of today\'s path' };
export const PATH_FAMS = { P1: ['low'], P2: ['medium'], P3: ['bare'], P4: ['bare', 'low'], P5: ['bare', 'medium'], P6: ['bare'] };
export const DEFAULT_RULES = { invalidP6ToAA: true, rescueNAForAA: true, latencyAnswerOnly: true };   // registration rev 2a; calibration flips each to watch a test fail
const isAcc = (v) => v.correctness === 2 && v.on_topic === 2;
const isWrong = (v) => v.correctness === 0;
const jointAcc = (g) => GRADERS.every((k) => isAcc(g[k]));
const jointWrong = (g) => GRADERS.some((k) => isWrong(g[k]));

/** Slot family of a path for a route: 'bare' | 'low' | 'medium' | 'AA'. */
export function slotFam(p, route) {
    if (p === 'P1') return 'low'; if (p === 'P2') return 'medium'; if (p === 'P3') return 'bare';
    if (p === 'P4') return route === 'HARD' ? 'low' : 'bare';
    if (p === 'P5') return route === 'HARD' ? 'medium' : 'bare';
    if (p === 'P6') return route === 'HARD' ? 'AA' : 'bare';
    throw new Error(`unknown path ${p}`);
}
/** { route, forceAA, invalidMapped } of an item for a path and label (registration: Routing labels, F3). */
export function resolveRoute(id, label, p, ctx, rules = DEFAULT_RULES) {
    const o = ctx.oracle[id];
    if (label === 'ORACLE') return { route: o, forceAA: false, invalidMapped: false };
    if (label !== 'REAL') throw new Error(`unknown label ${label}`);
    const r = ctx.real[id]?.route;
    if (!r) throw new Error(`no REAL route for ${id}`);
    if (r === 'INVALID') return p === 'P6' && rules.invalidP6ToAA ? { route: o, forceAA: true, invalidMapped: false } : { route: o, forceAA: false, invalidMapped: true };
    return { route: r, forceAA: false, invalidMapped: false };
}
const aaSrc = (id, ctx) => (ctx.group[id] === 'FOLLOW-UP' ? (ctx.aprimeNa.includes(id) ? null : 'Aprime') : 'A');
const gradeOf = (ctx, src, id) => { const g = ctx.grades[src]?.[id]; if (!g || !GRADERS.every((k) => g[k] && [g[k].correctness, g[k].on_topic].every((x) => [0, 1, 2].includes(x)))) throw new Error(`no complete grade (both graders) for ${src} ${id}`); return g; };

/** One path x rep x label. ctx: { ids, group, oracle, real, grades, live, aLat, aprimeNa }. Returns the slots and every table cell as plain data. */
export function composeOne({ path: p, rep, label }, ctx, rules = DEFAULT_RULES) {
    const slots = {}, invalidMapped = [];
    for (const id of ctx.ids) {
        const rr = resolveRoute(id, label, p, ctx, rules);
        if (rr.invalidMapped) invalidMapped.push(id);
        const fam = rr.forceAA ? 'AA' : slotFam(p, rr.route);
        if (fam === 'AA') { const s = aaSrc(id, ctx); slots[id] = s ? { kind: 'aa', src: s } : { kind: 'na', src: null }; }
        else slots[id] = { kind: 'live', src: `${fam}-${rep}`, fam };
    }
    const sel = (G) => ctx.ids.filter((id) => G === 'ALL' || ctx.group[id] === G);
    const slot = {}, pair = {};
    for (const G of GROUPS) {
        const t = { n: 0, correct: 0, weak: 0, wrong: 0, g1acc: 0, g1wrong: 0, g2acc: 0, g2wrong: 0, na: 0, naIds: [] };
        const q = { definedN: 0, bothOk: 0, liveOnly: 0, rescued: 0, bothMiss: 0, na: 0, rescuedIds: [], bothMissIds: [], naIds: [] };
        for (const id of sel(G)) {
            const s = slots[id];
            if (s.kind === 'na') { t.na++; t.naIds.push(id); q.na++; q.naIds.push(id); continue; }
            const g = gradeOf(ctx, s.src, id);
            t.n++;
            const acc = jointAcc(g), wr = jointWrong(g);
            if (acc) t.correct++; else if (wr) t.wrong++; else t.weak++;
            for (const k of GRADERS) { if (isAcc(g[k])) t[`${k}acc`]++; if (isWrong(g[k])) t[`${k}wrong`]++; }
            // the pair: Live slot vs A/A' (N2: an item whose slot IS A/A' has rescue n/a)
            const partner = aaSrc(id, ctx);
            if (s.kind === 'aa' && rules.rescueNAForAA) { q.na++; q.naIds.push(id); continue; }
            if (!partner) { q.na++; q.naIds.push(id); continue; }
            const pa = jointAcc(gradeOf(ctx, partner, id));
            q.definedN++;
            if (acc && pa) q.bothOk++; else if (acc) q.liveOnly++;
            else if (pa) { q.rescued++; q.rescuedIds.push(id); } else { q.bothMiss++; q.bothMissIds.push(id); }
        }
        slot[G] = t; pair[G] = q;
    }
    // latency (clip-end instrument) over items the path takes from Live WITH an `answer` outcome (N1); error / nonanswer / silent counted and listed
    const liveIds = ctx.ids.filter((id) => slots[id].kind === 'live');
    const rowOf = (id) => { const r = ctx.live[slots[id].src]?.[id]; if (!r) throw new Error(`no Live row for ${slots[id].src} ${id}`); return r; };
    const inLat = (r) => (rules.latencyAnswerOnly ? r.outcome === 'answered' : r.outcome !== 'apology' && Number.isFinite(r.startMs) && Number.isFinite(r.endMs));
    const lat = {}, nonans = { error: [], nonanswer: [], silent: [] };
    for (const id of liveIds) { const r = rowOf(id); if (r.outcome === 'apology') nonans.error.push(id); else if (r.rawOutcome === 'silent') nonans.silent.push(id); else if (r.outcome === 'nonanswer') nonans.nonanswer.push(id); }
    for (const G of GROUPS) {
        const rows = liveIds.filter((id) => G === 'ALL' || ctx.group[id] === G).map(rowOf).filter(inLat);
        const st = rows.map((r) => r.startMs), en = rows.map((r) => r.endMs);
        lat[G] = { n: rows.length, start: [pct(st, 0.5), pct(st, 0.9)], end: [pct(en, 0.5), pct(en, 0.9)] };
    }
    // A/A' slot items: their own instrument (ttft/total from request send), NOT comparable to the Live rows
    const aaIds = ctx.ids.filter((id) => slots[id].kind === 'aa'), at = aaIds.map((id) => { const a = ctx.aLat[id]; if (!a) throw new Error(`no A/A' latency for ${id}`); return a; });
    const aaLat = { n: aaIds.length, ttft: [pct(at.map((x) => x.ttft), 0.5), pct(at.map((x) => x.ttft), 0.9)], total: [pct(at.map((x) => x.total), 0.5), pct(at.map((x) => x.total), 0.9)] };
    const fromLive = {}, nLive = liveIds.length; for (const id of liveIds) fromLive[slots[id].fam] = (fromLive[slots[id].fam] ?? 0) + 1;
    return { path: p, rep, label, slots, slot, pair, lat, nonans, aaLat, aaIds, naIds: ctx.ids.filter((id) => slots[id].kind === 'na'), invalidMapped, invalidMappedHardSlot: invalidMapped.filter((id) => ctx.oracle[id] === 'HARD'), nLive, fromLive };
}

/** The A/A' row, reported once (F7): A mains, A' follow-ups, and both pooled. */
export function aaRow(ctx) {
    const A = ctx.ids.filter((id) => ctx.group[id] !== 'FOLLOW-UP'), AP = ctx.ids.filter((id) => ctx.group[id] === 'FOLLOW-UP' && !ctx.aprimeNa.includes(id));
    const cell = (ids, src) => { let c = 0, w = 0, x = 0; for (const id of ids) { const g = gradeOf(ctx, src(id), id); if (jointAcc(g)) c++; else if (jointWrong(g)) x++; else w++; } return { n: ids.length, correct: c, weak: w, wrong: x }; };
    const lt = (ids, f) => ({ n: ids.length, p50: pct(ids.map((id) => ctx.aLat[id][f]), 0.5), p90: pct(ids.map((id) => ctx.aLat[id][f]), 0.9) });
    const byG = (G) => A.filter((id) => ctx.group[id] === G);
    return { mainsEASY: cell(byG('EASY'), () => 'A'), mainsHARD: cell(byG('HARD'), () => 'A'), mains: cell(A, () => 'A'), followups: cell(AP, () => 'Aprime'), pooled: cell([...A, ...AP], (id) => (ctx.group[id] === 'FOLLOW-UP' ? 'Aprime' : 'A')),
        ttftMains: lt(A, 'ttft'), ttftFollowups: lt(AP, 'ttft'), ttftPooled: lt([...A, ...AP], 'ttft') };
}
/** Flags (Report 4): REAL-invalid ids, REAL vs ORACLE differences (non-invalid), per-path mapped counts. */
export function flagsOf(ctx) {
    const invalid = ctx.ids.filter((id) => ctx.real[id].route === 'INVALID');
    const diff = ctx.ids.filter((id) => ctx.real[id].route !== 'INVALID' && ctx.real[id].route !== ctx.oracle[id]).map((id) => ({ id, oracle: ctx.oracle[id], real: ctx.real[id].route }));
    return { invalid, invalidByGroup: Object.fromEntries(['EASY', 'HARD', 'FOLLOW-UP'].map((G) => [G, invalid.filter((id) => ctx.group[id] === G)])), diff };
}
/** Anchor agreement: A's reused (old) verdicts vs A's new verdicts, per item and grader slot (g1 vs g1, g2 vs g2). NOT used in any table. */
export function anchorAgreement(oldA, newA, ids) {
    const cls = (g) => (jointAcc(g) ? 'acceptable' : jointWrong(g) ? 'wrong' : 'weak');
    const items = ids.map((id) => {
        const o = oldA[id], n = newA[id];
        if (!o || !n) throw new Error(`anchor: A ${id} lacks an old or a new verdict`);
        const per = Object.fromEntries(GRADERS.map((k) => [k, { old: `${o[k].correctness}/${o[k].on_topic}`, new: `${n[k].correctness}/${n[k].on_topic}`, same: o[k].correctness === n[k].correctness && o[k].on_topic === n[k].on_topic }]));
        return { id, per, oldClass: cls(o), newClass: cls(n), sameClass: cls(o) === cls(n) };
    });
    return { n: items.length, items, sameByGrader: Object.fromEntries(GRADERS.map((k) => [k, items.filter((x) => x.per[k].same).length])), sameClass: items.filter((x) => x.sameClass).length, diffIds: items.filter((x) => !x.sameClass || GRADERS.some((k) => !x.per[k].same)).map((x) => x.id) };
}

/** Every path x rep x label whose runs are present; the rest are listed as skipped (a real composition has none skipped). */
export function composeAll(ctx, rules = DEFAULT_RULES) {
    const out = [], skipped = [];
    for (const p of PATH_IDS) for (const rep of REPS) for (const label of ['ORACLE', 'REAL']) {
        const need = PATH_FAMS[p].map((f) => `${f}-${rep}`), absent = need.filter((r) => !ctx.live[r]);
        if (absent.length) { skipped.push({ path: p, rep, label, absent }); continue; }
        out.push(composeOne({ path: p, rep, label }, ctx, rules));
    }
    return { results: out, skipped, aa: aaRow(ctx), flags: flagsOf(ctx) };
}

// ---------------------------------------------------------------- printing
const cellS = (t) => `n ${t.n} c ${t.correct} w ${t.weak} x ${t.wrong} (g1 ${t.g1acc}/${t.g1wrong} g2 ${t.g2acc}/${t.g2wrong})`;
const pairS = (q) => `def ${q.definedN}: both-ok ${q.bothOk} live-only ${q.liveOnly} RESCUED ${q.rescued} BOTH-MISS ${q.bothMiss}; n/a ${q.na}`;
const latS = (l) => `n ${l.n} start ${l.start[0]}/${l.start[1]} end ${l.end[0]}/${l.end[1]}`;
const list = (a) => (a.length ? `[${a.join(',')}]` : '-');
export function formatAll(res, ctx, { title = '' } = {}) {
    const L = [];
    const nG = (G) => ctx.ids.filter((id) => G === 'ALL' || ctx.group[id] === G).length;
    L.push(`${title}items 47: EASY ${nG('EASY')}, HARD ${nG('HARD')}, FOLLOW-UP ${nG('FOLLOW-UP')} (groups are I's: EASY/HARD = the mains' route, FOLLOW-UP = items with a parent; the same groups under both labels)`);
    L.push('groups EASY/HARD = I.route under both labels; REAL changes the slot, not the group');
    L.push('cells: n = items with a slot answer, c = correct (both graders correctness 2 and on_topic 2), w = weak, x = wrong (either grader correctness 0), (g1 acc/wrong g2 acc/wrong); latency ms: p50/p90, clip-end instrument');
    L.push('', '== A / A\' row (reported ONCE; r1 and r2 rescue counts share this one sample, F7) ==');
    const a = res.aa;
    L.push(`A mains EASY ${a.mainsEASY.n}: c ${a.mainsEASY.correct} w ${a.mainsEASY.weak} x ${a.mainsEASY.wrong} | HARD ${a.mainsHARD.n}: c ${a.mainsHARD.correct} w ${a.mainsHARD.weak} x ${a.mainsHARD.wrong} | all mains ${a.mains.n}: c ${a.mains.correct} w ${a.mains.weak} x ${a.mains.wrong}`);
    L.push(`A' follow-ups (captured prompt with chain context; EF02, EF07 n/a) ${a.followups.n}: c ${a.followups.correct} w ${a.followups.weak} x ${a.followups.wrong} | pooled ${a.pooled.n}: c ${a.pooled.correct} w ${a.pooled.weak} x ${a.pooled.wrong}`);
    L.push(`A/A' latency, own instrument (ttft from request send; NOT comparable to Live): mains ttft p50/p90 ${a.ttftMains.p50}/${a.ttftMains.p90} (n ${a.ttftMains.n}); A' follow-ups ${a.ttftFollowups.p50}/${a.ttftFollowups.p90} (n ${a.ttftFollowups.n}); pooled ${a.ttftPooled.p50}/${a.ttftPooled.p90} (n ${a.ttftPooled.n})`);
    L.push('', '== flags: REAL router labels ==');
    const f = res.flags;
    L.push(`REAL-invalid ${f.invalid.length}: EASY mains ${list(f.invalidByGroup.EASY)} HARD mains ${list(f.invalidByGroup.HARD)} follow-ups ${list(f.invalidByGroup['FOLLOW-UP'])}`);
    L.push(`REAL vs ORACLE differences (non-invalid) ${f.diff.length}: ${list(f.diff.map((d) => `${d.id}:${d.oracle}->${d.real}`))}`);
    for (const rep of REPS) for (const label of ['ORACLE', 'REAL']) {
        L.push('', `==================== rep ${rep}, label ${label} ====================`);
        for (const p of PATH_IDS) {
            const r = res.results.find((x) => x.path === p && x.rep === rep && x.label === label);
            const sk = res.skipped.find((x) => x.path === p && x.rep === rep && x.label === label);
            if (sk) { L.push(`-- ${p} ${rep} ${label}: SKIPPED (no run ${sk.absent.join(', ')}); dry export`); continue; }
            L.push(`-- ${p} ${rep} ${label}: ${PATH_DESC[p]}`);
            L.push(`   slots: Live ${r.nLive} (${Object.entries(r.fromLive).map(([k, v]) => `${k} ${v}`).join(', ') || '-'}), A/A' ${r.aaIds.length}, n/a ${r.naIds.length} ${list(r.naIds)}${label === 'REAL' && p !== 'P6' ? `; REAL-invalid mapped to ORACLE (flagged) ${r.invalidMapped.length}, of which HARD-slot ${r.invalidMappedHardSlot.length}${['P1', 'P2', 'P3'].includes(p) ? ' (routing-independent path: no effect)' : ''}` : ''}${label === 'REAL' && p === 'P6' ? '; REAL-invalid mapped to A/A\' (as the app shows the pipeline)' : ''}`);
            for (const G of GROUPS) L.push(`   slot ${G.padEnd(9)} ${cellS(r.slot[G])}`);
            for (const G of GROUPS) L.push(`   pair ${G.padEnd(9)} ${pairS(r.pair[G])}`);
            L.push(`   pair ALL rescued ${list(r.pair.ALL.rescuedIds)} both-miss ${list(r.pair.ALL.bothMissIds)} n/a ${list(r.pair.ALL.naIds)}`);
            for (const G of GROUPS) if (r.lat[G].n || G === 'ALL') L.push(`   latency ${G.padEnd(9)} ${latS(r.lat[G])}`);
            L.push(`   not in p50/p90 (counted, listed): error ${r.nonans.error.length} ${list(r.nonans.error)}, nonanswer ${r.nonans.nonanswer.length} ${list(r.nonans.nonanswer)}, silent ${r.nonans.silent.length} ${list(r.nonans.silent)}`);
            if (r.aaIds.length) L.push(`   A/A' slot items ${r.aaIds.length}: ttft p50/p90 ${r.aaLat.ttft[0]}/${r.aaLat.ttft[1]} total ${r.aaLat.total[0]}/${r.aaLat.total[1]} (own instrument, NOT comparable); hand-off delay not simulated`);
        }
    }
    return L.join('\n');
}
export function formatWindows(rr) {
    const L = ['', '== play windows (ms from the flight start; the last window ends at endedMs, N3) and the REAL turn per item =='];
    const t0 = rr.windows[0].from;
    L.push(rr.windows.map((w) => `${w.id} [${w.from - t0},${w.to - t0}${w.last ? ']' : ')'} turn ${rr.real[w.id].turn} ${rr.real[w.id].raw} lines ${rr.real[w.id].lines}`).join('\n'));
    return L.join('\n');
}
export function formatAnchors(an) {
    const L = ['', '== anchors: A\'s reused (grade4s) vs new verdicts, per item and grader slot (correctness/on_topic; NOT used in any table) =='];
    for (const x of an.items) L.push(`${x.id}  g1 ${x.per.g1.old} vs ${x.per.g1.new}${x.per.g1.same ? '' : ' DIFF'}  g2 ${x.per.g2.old} vs ${x.per.g2.new}${x.per.g2.same ? '' : ' DIFF'}  class ${x.oldClass} vs ${x.newClass}${x.sameClass ? '' : ' DIFF'}`);
    L.push(`anchor agreement over ${an.n} mains: g1 exact ${an.sameByGrader.g1}/${an.n}, g2 exact ${an.sameByGrader.g2}/${an.n}, joint class ${an.sameClass}/${an.n}; items that differ anywhere: ${list(an.diffIds)}`);
    return L.join('\n');
}
export const REFERENCE_ROW = 'Reference row (NOT composed; a different system and grading batch): in-app r2 mains 29/31, follow-ups 15/16 acceptable (bundle-1/flight/grade-r2/score-b1-r2.final.out.txt).';

// ---------------------------------------------------------------- the run
const expectedBatch = (items, runs, aprimeNa) => {
    const want = new Set();
    for (const n of runs) { const rep = n.split('-')[1]; for (const id of items.ids) if (rep === 'r2' || items.group[id] === 'FOLLOW-UP') want.add(`${n}|${id}`); }
    for (const f of items.followups) if (!aprimeNa.includes(f.id)) want.add(`Aprime|${f.id}`);
    for (const m of items.mains) want.add(`Aanchor|${m.id}`);
    return want;
};
async function main() {
    const argv = process.argv.slice(2);
    const dirArg = argv.indexOf('--dir') >= 0 ? argv[argv.indexOf('--dir') + 1] : G6;
    const runsDir = argv.indexOf('--runs-dir') >= 0 ? argv[argv.indexOf('--runs-dir') + 1] : `${ET}/runs`;
    const skipAudit = argv.includes('--skip-launch-audit');
    for (const a of argv) if (a.startsWith('--') && !['--dir', '--runs-dir', '--skip-launch-audit'].includes(a)) refuse(`unknown option ${a}`);
    const DIR = path.resolve(dirArg);
    if (skipAudit && DIR === path.resolve(G6)) refuse('--skip-launch-audit is a calibration seam: not allowed on the real grade6p dir');
    try {
        const pins = verifyPins();
        const items = await loadItems6();
        const A = loadA(items.mains), AP = loadAprime(items);
        console.log(`registration sha256 ${pins.Register.slice(0, 8)}...${pins.Register.slice(-4)} (rev 2a); A sha256 ${A.sha.slice(0, 8)}...${A.sha.slice(-8)}; A' sha256 ${AP.sha.slice(0, 8)}...${AP.sha.slice(-8)} (HIGH gate ${AP.gate.level})`);
        // grade4s: reused verdicts
        const O = loadGradeSet({ dir: G4DIR, kind: '4s' });
        if (O.rec.bRun !== 'bare-r1') throw new Error(`grade4s B was ${O.rec.bRun}, the registration reuses bare-r1`);
        if (O.rec.aAnswersSha256 !== A.sha) throw new Error('A answers file differs from the one grade4s graded');
        const oldMap = { A: 'A', B: 'bare-r1', C: 'low-r1', D: 'medium-r1' }, grades = {};
        for (const [s, lab] of Object.entries(oldMap)) { if (!O.grades[s]) throw new Error(`grade4s has no source ${s}`); grades[lab] = { ...O.grades[s] }; const miss = items.mains.filter((m) => !grades[lab][m.id]); if (miss.length) throw new Error(`grade4s ${s}: no verdict for [${miss.map((m) => m.id)}]`); }
        console.log(`grade4s: ${Object.values(O.grades).reduce((n, g) => n + Object.keys(g).length, 0)} reused verdicts (launch audit ${O.audited ? 'clean' : 'ran'}); A and bare-r1/low-r1/medium-r1 mains`);
        // grade6p: the new batch
        const N = loadGradeSet({ dir: DIR, kind: '6p', skipAudit });
        const rec = N.rec, DRY = !!rec.dry;
        if (rec.aAnswersSha256 !== A.sha || rec.aprimeSha256 !== AP.sha) throw new Error('A or A\' file differs from the one the batch was built from');
        if (!DRY && JSON.stringify(rec.runs.slice().sort()) !== JSON.stringify(RUN_NAMES.slice().sort())) throw new Error(`a real composition needs all six runs; the build record has [${rec.runs}]`);
        const want = expectedBatch(items, rec.runs, AP.missing), got = new Set();
        for (const [src, byId] of Object.entries(N.grades)) for (const id of Object.keys(byId)) got.add(`${src}|${id}`);
        const lack = [...want].filter((x) => !got.has(x)), extra = [...got].filter((x) => !want.has(x));
        if (lack.length || extra.length) throw new Error(`the graded set differs from the registered batch: missing [${lack}] extra [${extra}]`);
        console.log(`grade6p: ${got.size} new verdicts over ${Object.keys(rec.packets).length} files${DRY ? ' [DRY export: NOT A RESULT]' : ''}; launch audit ${N.audited ? 'clean' : 'skipped'}; graded set = the registered batch`);
        // merge into per-run grades: r1 mains (old) + r1 follow-ups (new); r2 all (new)
        for (const n of rec.runs) { const g = (grades[n] ??= {}); for (const [id, v] of Object.entries(N.grades[n] ?? {})) { if (g[id]) throw new Error(`${n} ${id} graded in both batches`); g[id] = v; } const miss = items.ids.filter((id) => !g[id]); if (miss.length) throw new Error(`${n}: no verdict for [${miss}]`); }
        grades.Aprime = N.grades.Aprime; const anchors = N.grades.Aanchor;
        // Live rows, bound to the shas of the build records
        const live = {};
        for (const n of rec.runs) {
            const L = liveRowsAll(n, items, { runsDir, skipFresh: true }), m = (O.rec.liveMeta[{ 'bare-r1': 'B', 'low-r1': 'C', 'medium-r1': 'D' }[n]] ?? rec.liveMeta[n]);
            if (!m || L.meta.runSha256 !== m.runSha256 || L.meta.answersSha256 !== m.answersSha256) throw new Error(`${n}: the run files changed since the blind export`);
            if (rec.liveMeta[n] && (L.meta.runSha256 !== rec.liveMeta[n].runSha256 || L.meta.answersSha256 !== rec.liveMeta[n].answersSha256)) throw new Error(`${n}: the run files differ from the 6p build record`);
            live[n] = L.rows;
        }
        // REAL routes
        const rr = loadRealFromFiles({ ids: items.ids }); checkRealExpectations(rr);
        if (sha256(Buffer.from(JSON.stringify(Object.fromEntries(items.ids.map((id) => [id, rr.real[id].raw]))))) !== rec.realMapSha256) throw new Error('the REAL route map differs from the one recorded at the build');
        const ctx = { ids: items.ids, group: items.group, oracle: items.route, real: rr.real, grades, live, aLat: { ...A.byId, ...AP.byId }, aprimeNa: AP.missing };
        const res = composeAll(ctx);
        if (!DRY && res.skipped.length) throw new Error(`skipped combinations in a real composition: ${res.skipped.length}`);
        const an = anchorAgreement(grades.A, anchors, items.mains.map((m) => m.id));
        const text = [formatAll(res, ctx, { title: DRY ? 'DRY (NOT A RESULT; no bare-r2) ' : '' }), formatWindows(rr), formatAnchors(an), '', REFERENCE_ROW,
            '', 'Limits (registration): a simulation from separate runs, not an end-to-end run; hand-off latency not simulated; every Live follow-up ran with full chain context (optimistic for P4/P5); A mains use the bare question, A\' the app\'s captured prompt; 2 reps on one day; A/A\' one sample in both reps; differences of 1-2 items are noise; r1 mains use old verdicts, r2 and follow-ups new ones.'].join('\n');
        console.log(text);
        const out = path.join(DIR, DRY ? 'compose-6p.dry.result.json' : 'compose-6p.result.json');
        fs.writeFileSync(out, JSON.stringify({ dry: DRY, a: A.sha, aprime: AP.sha, results: res.results.map(({ slots, ...r }) => ({ ...r, slotSources: Object.fromEntries(Object.entries(slots).map(([id, s]) => [id, s.kind === 'na' ? 'n/a' : s.src])) })), skipped: res.skipped, aa: res.aa, flags: res.flags, anchors: { sameByGrader: an.sameByGrader, sameClass: an.sameClass, diffIds: an.diffIds } }, null, 1));
        console.log(`\nwrote ${path.relative(G6, out)}`);
    } catch (e) { refuse(e.message); }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
