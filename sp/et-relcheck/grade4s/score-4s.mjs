// score-4s.mjs: every scoring, fallback, latency and decision rule of PREREGISTER-4source.md rev 2a, mechanically. Calls NO model.
//   node score-4s.mjs [--dir <grade dir>]      default grade4s\ (blind\, keyhold\, verdicts\, launches.jsonl). A dir whose build record is a dry export (grade4s\dry)
//                                              is scored for testing only: no launch audit, sources as built, output marked NOT A RESULT.
// Order (prereg: the map is opened only after all verdicts exist): pins -> A's sha -> build record -> ALL verdict files present and valid -> launch audit -> THEN the key.
// Refuses loudly (exit 2) on: a changed prereg/pinned file, A sha mismatch, a missing or invalid verdict file/key, a grader attempt that is not clean, a missing item, a changed run file.
// Prints ids and numbers only, never question or answer text.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { G4, SOURCES, verifyPins, loadItems, loadA, liveRows, pct, shaFile, refuse } from './lib4s.mjs';

export const DET_LIMIT_MS = 3000, ACC_MARGIN = 2, SUBST_MAX = 3;
const GRADERS = ['g1', 'g2'];
const isAcc = (v) => v.correctness === 2 && v.on_topic === 2;   // one grader's acceptable
const isWrong = (v) => v.correctness === 0;                     // one grader's wrong
const jointAcc = (g) => GRADERS.every((k) => isAcc(g[k]));      // both graders
const jointWrong = (g) => GRADERS.some((k) => isWrong(g[k]));   // either grader

/**
 * The pure scorer. in:
 *   ids        main ids in a fixed order;  routeOf {id: 'EASY'|'HARD'}
 *   grades     {source: {id: {g1: {correctness,on_topic}, g2: {...}}}}   (A and every Live source present)
 *   live       {source: {id: {outcome: 'answered'|'apology'|'nonanswer', detMs, startMs, endMs}}}   (Live sources only)
 *   aLat       {id: {ttft, total}}
 * Throws on any missing item/grade. Returns { tables, latency, detect, decisions }.
 */
export function scoreCore({ ids, routeOf, grades, live, aLat }) {
    if (!grades.A) throw new Error('no grades for source A');
    const sources = Object.keys(grades);
    for (const s of sources) for (const id of ids) {
        const g = grades[s]?.[id];
        if (!g || !GRADERS.every((k) => g[k] && [g[k].correctness, g[k].on_topic].every((x) => [0, 1, 2].includes(x)))) throw new Error(`source ${s}: no complete grade (both graders) for ${id}`);
        if (s !== 'A' && !live?.[s]?.[id]) throw new Error(`source ${s}: no Live row (outcome) for ${id}`);
    }
    for (const id of ids) if (!aLat?.[id]) throw new Error(`no A latency for ${id}`);
    const sel = (r) => ids.filter((id) => r === 'ALL' || routeOf[id] === r);
    const tally = (s, r, fb) => {
        const t = { n: 0, acc: 0, wrong: 0, g1acc: 0, g1wrong: 0, g2acc: 0, g2wrong: 0, subst: 0 };
        for (const id of sel(r)) {
            const sub = fb && s !== 'A' && live[s][id].outcome !== 'answered';
            const g = sub ? grades.A[id] : grades[s][id];
            t.n++; t.subst += sub ? 1 : 0;
            if (jointAcc(g)) t.acc++;
            if (jointWrong(g)) t.wrong++;
            for (const k of GRADERS) { if (isAcc(g[k])) t[`${k}acc`]++; if (isWrong(g[k])) t[`${k}wrong`]++; }
        }
        return t;
    };
    const tables = {};
    for (const s of sources) {
        tables[s] = {};
        for (const r of ['EASY', 'HARD', 'ALL']) tables[s][r] = { noFallback: tally(s, r, false), fallback: s === 'A' ? tally(s, r, false) : tally(s, r, true) };
    }
    const lat = (rows, f, r) => { const v = rows.filter((x) => (r === 'ALL' || routeOf[x.id] === r) && Number.isFinite(f(x))).map(f); return { n: v.length, p50: pct(v, 0.5), p90: pct(v, 0.9) }; };
    const latency = { A: {}, ...Object.fromEntries(sources.filter((s) => s !== 'A').map((s) => [s, {}])) };
    const detect = {};
    for (const r of ['ALL', 'HARD']) {
        const aRows = ids.map((id) => ({ id, ...aLat[id] }));
        latency.A[r] = { start: lat(aRows, (x) => x.ttft, r), end: lat(aRows, (x) => x.total, r) };
        for (const s of sources.filter((x) => x !== 'A')) {
            const rows = ids.map((id) => ({ id, ...live[s][id] }));
            latency[s][r] = { start: lat(rows.filter((x) => x.outcome === 'answered'), (x) => x.startMs, r), end: lat(rows.filter((x) => x.outcome === 'answered'), (x) => x.endMs, r) };
            (detect[s] ??= {})[r] = { apology: rows.filter((x) => x.outcome === 'apology' && (r === 'ALL' || routeOf[x.id] === r)).length,
                nonanswer: rows.filter((x) => x.outcome === 'nonanswer' && (r === 'ALL' || routeOf[x.id] === r)).length,
                ...lat(rows.filter((x) => x.outcome !== 'answered'), (x) => x.detMs, r) };
        }
    }
    const aH = tables.A.HARD.noFallback, decisions = {};
    for (const s of sources.filter((x) => x !== 'A')) {
        const fb = tables[s].HARD.fallback, d = detect[s].HARD;
        const clauses = {
            acceptable: { ok: fb.acc >= aH.acc - ACC_MARGIN, text: `acceptable ${fb.acc} >= A ${aH.acc} - ${ACC_MARGIN} (= ${aH.acc - ACC_MARGIN}) on n ${fb.n}` },
            wrong: { ok: fb.wrong <= aH.wrong, text: `wrong ${fb.wrong} <= A ${aH.wrong}` },
            substituted: { ok: fb.subst <= SUBST_MAX, text: `substituted HARD ${fb.subst} <= ${SUBST_MAX}` },
            detectability: { ok: d.n === 0 || (d.nonanswer === 0 && d.p90 <= DET_LIMIT_MS), text: d.n === 0 ? 'detectability vacuous (no apology or non-answer on HARD)' : `${d.nonanswer ? 'a non-answer always exceeds 3 s; ' : ''}detectability p90 ${d.p90} ms <= ${DET_LIMIT_MS} ms over ${d.apology} apology + ${d.nonanswer} non-answer` },
        };
        decisions[s] = { decision: Object.values(clauses).every((c) => c.ok) ? 'CANDIDATE' : 'NOT A CANDIDATE', clauses };
    }
    return { tables, latency, detect, decisions };
}

export function formatResult(res, ids, routeOf, { title = '' } = {}) {
    const L = [];
    const nE = ids.filter((i) => routeOf[i] === 'EASY').length, nH = ids.length - nE;
    L.push(`${title}mains ${ids.length}: EASY ${nE}, HARD ${nH} (HARD n is the n of every HARD row)`);
    const row = (t) => `n ${String(t.n).padStart(2)}  acceptable ${String(t.acc).padStart(2)}  wrong ${String(t.wrong).padStart(2)}   per grader: g1 ${t.g1acc}/${t.g1wrong}  g2 ${t.g2acc}/${t.g2wrong}  (acceptable/wrong)`;
    for (const r of ['EASY', 'HARD']) {
        L.push('', `== ${r}: acceptable and wrong ==`);
        for (const s of Object.keys(res.tables)) {
            const t = res.tables[s][r];
            L.push(`${s}  no fallback  ${row(t.noFallback)}`);
            if (s !== 'A') L.push(`${s}  fallback     ${row(t.fallback)}  substituted ${t.fallback.subst}`);
        }
    }
    L.push('', '== latency (REPORTED ONLY, not gating; instruments differ) ms: start p50/p90 (n), end p50/p90 (n) ==');
    for (const r of ['ALL', 'HARD']) {
        for (const s of Object.keys(res.latency)) { const x = res.latency[s][r]; L.push(`${r.padEnd(4)} ${s}  start ${x.start.p50}/${x.start.p90} (n ${x.start.n})  end ${x.end.p50}/${x.end.p90} (n ${x.end.n})${s === 'A' ? '  [A = ttft/total from request send]' : '  [answered items; from clip end]'}`); }
    }
    L.push('', '== detectability (apology = first text of the apology turn; non-answer = last holding text + 30 s; silent = 30 s) ms ==');
    for (const r of ['ALL', 'HARD']) for (const s of Object.keys(res.detect)) { const d = res.detect[s][r]; L.push(`${r.padEnd(4)} ${s}  apology ${d.apology}  non-answer ${d.nonanswer}  p50/p90 ${d.p50}/${d.p90} (n ${d.n})`); }
    L.push('', '== DECISION per Live variant (HARD mains, WITH fallback) ==');
    for (const [s, d] of Object.entries(res.decisions)) {
        L.push(`${s}: ${d.decision}`);
        for (const [k, c] of Object.entries(d.clauses)) L.push(`    [${c.ok ? 'pass' : 'FAIL'}] ${k}: ${c.text}`);
    }
    return L.join('\n');
}

// ---------------------------------------------------------------- files
const sha12 = (b) => createHash('sha256').update(b).digest('hex').slice(0, 12);
function readVerdicts(file, keys) {
    let v; try { v = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { throw new Error(`${path.basename(file)}: not valid JSON (${e.message.slice(0, 60)})`); }
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error(`${path.basename(file)}: not a JSON object`);
    const extra = Object.keys(v).filter((k) => !keys.has(k));
    if (extra.length) throw new Error(`${path.basename(file)}: grades keys that are not in its pairs file: ${extra.join(',')}`);
    for (const k of keys) { const s = v[k]; if (!s || ![s.correctness, s.on_topic, s.delivery].every((x) => [0, 1, 2].includes(x))) throw new Error(`${path.basename(file)}: no valid verdict (integers 0-2) for ${k}`); }
    return v;
}
export function launchProblem(tag, launches, files, launcherSha12) {
    const recs = launches.filter((r) => r.slot === tag);
    if (!recs.length) return 'no launch record';
    if (recs.length > 2) return `${recs.length} attempts (max 2): batch VOID`;
    const r = recs.at(-1);
    if (r.exit !== 0) return `last attempt exit ${r.exit}`;
    if (r.memory !== 'ABSENT') return `memory ${r.memory} (must be ABSENT; that grader re-runs)`;
    if (r.slugJsonl !== 1 || r.memoryDir === 'non-empty') return 'slugJsonl/memoryDir not clean';
    if (r.pinned !== true) return 'model is not the pin';
    if (!Object.keys(r.tools ?? {}).every((t) => ['Read', 'Write', 'Edit'].includes(t))) return 'tool outside Read/Write/Edit';
    if (r.launcher !== launcherSha12) return `launched by another launcher version ${r.launcher}`;
    if (r.pairsSha12 !== sha12(fs.readFileSync(files.pairs))) return 'pairs file changed since the launch';
    if (r.verdictsSha12 !== sha12(fs.readFileSync(files.verdicts))) return 'verdicts file changed since the launch';
    return null;
}

async function main() {
    const argv = process.argv.slice(2);
    const dirArg = argv.indexOf('--dir') >= 0 ? argv[argv.indexOf('--dir') + 1] : G4;
    const DIR = path.resolve(dirArg);
    const BLIND = path.join(DIR, 'blind'), KEYHOLD = path.join(DIR, 'keyhold'), VERD = path.join(DIR, 'verdicts');
    const recFile = path.join(KEYHOLD, 'build-record-4s.json'), keyFile = path.join(KEYHOLD, 'key-4s.json');
    if (!fs.existsSync(recFile)) refuse(`no build record at ${recFile}`);
    const rec = JSON.parse(fs.readFileSync(recFile, 'utf8')), DRY = !!rec.dry;
    try {
        const pins = verifyPins();
        for (const [k, v] of Object.entries(rec.pins)) if (pins[k] !== v) throw new Error(`${k} differs from the build record`);
        const items = await loadItems();
        const A = loadA(items.mains);
        console.log(`A answers file sha256 ${A.sha} (starts bf05b5c5, ends cde9f685: MATCH)${A.sha === rec.aAnswersSha256 ? '' : ' -- BUT differs from the build record'}`);
        if (A.sha !== rec.aAnswersSha256) throw new Error('A answers file differs from the one the blind export was built from');
        const hard = items.mains.filter((m) => m.route === 'HARD').length;
        console.log(`EASY/HARD split of the ${items.mains.length} mains: EASY ${items.mains.length - hard}, HARD ${hard}`);
        if (hard !== rec.hard) throw new Error(`HARD count ${hard} != build record ${rec.hard}`);
        if (!DRY) for (const s of SOURCES) if (!rec.sources.includes(s)) throw new Error(`a real scoring needs all four sources; the build record lacks ${s}`);

        // 1. all verdict files, before the key
        const files = Object.keys(rec.packets).flatMap((f) => GRADERS.map((g) => ({ file: f, g, tag: `${f}.${g}`, pairs: path.join(BLIND, `pairs.${f}.json`), verdicts: path.join(VERD, `verdicts.${f}.${g}.json`) })));
        const missing = files.filter((x) => !fs.existsSync(x.verdicts)).map((x) => x.tag);
        if (missing.length) throw new Error(`verdict files missing: ${missing.join(', ')} (${files.length - missing.length}/${files.length} present); the key is not opened`);
        const byTag = {}, keysOfFile = {};
        for (const x of files) {
            if (shaFile(x.pairs) !== rec.packets[x.file].sha256) throw new Error(`pairs.${x.file}.json differs from the packet sha in the build record`);
            const pj = JSON.parse(fs.readFileSync(x.pairs, 'utf8')), keys = new Set(pj.items.map((i) => i.key));
            keysOfFile[x.file] = keys;
            byTag[x.tag] = readVerdicts(x.verdicts, keys);
        }
        // 2. launch audit (real runs only)
        if (!DRY) {
            const lf = path.join(DIR, 'launches.jsonl');
            if (!fs.existsSync(lf)) throw new Error('no launches.jsonl: the graders were not run through the launcher');
            const launches = fs.readFileSync(lf, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
            const lsha = sha12(fs.readFileSync(path.join(DIR, 'launch-grader-4s.mjs')));
            const bad = files.map((x) => [x.tag, launchProblem(x.tag, launches, x, lsha)]).filter(([, p]) => p);
            if (bad.length) throw new Error(`grader attempts not clean: ${bad.map(([t, p]) => `${t}: ${p}`).join(' | ')}`);
            console.log(`launch audit: ${files.length} graders clean (memory ABSENT, pinned model, tools Read/Write/Edit, files bound to the launch)`);
        }
        // 3. now the key
        if (shaFile(keyFile) !== rec.keySha256) throw new Error('the key file differs from the sha recorded at build time');
        const key = JSON.parse(fs.readFileSync(keyFile, 'utf8')).map;
        const grades = {};
        for (const s of rec.sources) grades[s] = {};
        for (const f of Object.keys(rec.packets)) for (const k of keysOfFile[f]) {
            const km = key[k]; if (!km || km.file !== f) throw new Error(`key ${k} is not in the map for ${f}`);
            if (!grades[km.source]) throw new Error(`key ${k}: unknown source ${km.source}`);
            if (grades[km.source][km.id]) throw new Error(`${km.source} ${km.id}: graded twice`);
            const toG = (v) => ({ correctness: v.correctness, on_topic: v.on_topic, delivery: v.delivery });
            grades[km.source][km.id] = { g1: toG(byTag[`${f}.g1`][k]), g2: toG(byTag[`${f}.g2`][k]) };
        }
        const ids = items.mains.map((m) => m.id);
        for (const s of rec.sources) { const miss = ids.filter((id) => !grades[s][id]); if (miss.length) throw new Error(`source ${s}: no graded answer for [${miss}]`); }
        // 4. Live rows (outcomes, latency), from the same files the export used
        const live = {};
        for (const s of rec.sources.filter((x) => x !== 'A')) {
            const L = liveRows(s, items, { skipFresh: true, run: s === 'B' ? rec.bRun : null });
            if (L.meta.runSha256 !== rec.liveMeta[s].runSha256 || L.meta.answersSha256 !== rec.liveMeta[s].answersSha256) throw new Error(`source ${s}: the run files changed since the blind export`);
            live[s] = L.rows;
        }
        const res = scoreCore({ ids, routeOf: items.route, grades, live, aLat: Object.fromEntries(ids.map((id) => [id, A.byId[id]])) });
        console.log(formatResult(res, ids, items.route, { title: DRY ? 'DRY (NOT A RESULT; sources ' + rec.sources.join('') + ') ' : '' }));
        console.log(`\nMargin check: the -2 margin comes from bench C grader spread ([38,40,40], [39,39,40], [39,39,40]); this batch's per-grader counts are in the tables above.`);
        console.log(`B's harness: run.mjs sha pinned ${pins.Harness.slice(0, 8)}; any code diff vs it is recorded by the producer, not checked here.`);
        const out = path.join(DIR, DRY ? 'score-4s.dry.result.json' : 'score-4s.result.json');
        fs.writeFileSync(out, JSON.stringify({ dry: DRY, a: A.sha, hard, result: res }, null, 1));
        console.log(`wrote ${path.relative(G4, out)}`);
    } catch (e) { refuse(e.message); }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
