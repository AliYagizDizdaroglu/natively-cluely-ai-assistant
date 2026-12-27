// af (plan rev 2a section 4): Live scorer. Reads af-B0 / af-L1 run files (copied into af\live\runs by finish-runs.mjs), classifies routing with the app's own routeReader (the spike's reader),
// builds the blind export for the Opus pair, and (after grading) scores the pre-registered Live bars. NO network, NO model. Console prints ids, counts and numbers only.
//   node score-live.mjs --rows            routing/latency/words table per arm (no grades)
//   node score-live.mjs --export          blind export: blind\pairs.blind-1.json + keyhold\key-live.json (every EASY-routed answer of either arm)
//   node score-live.mjs --score           join the two graders' verdicts and evaluate the bars (writes live-score.json)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { median, pctile, wordCount, sha12 } from '../bench/common.mjs';
import { restating } from '../bench/rl.mjs';
import { classify } from '../bench/bars.mjs';
import { liveBars, verdictOf, scoredSet, easyRouted } from './bars-live.mjs';
import { launchProblems } from '../bench/score-bench.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SP = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp';
const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
const KIT = `${SP}/bundle-1/routing`;
export const ITEMS = JSON.parse(fs.readFileSync(`${SP}/live40/items.json`, 'utf8')).items;
export const ROUTE = Object.fromEntries(ITEMS.map((i) => [i.id, i.route]));

// ------------------------------------------------------------------ pure: events of one item with their text, relative to clipEnd
/** run = the run file (events with chars), ans = the answers file's record for the item. Returns events [{t, kind, text?}] with t relative to clipEnd, or null when the item was not played. Throws if the text does not slice exactly. */
export function itemEvents(run, ans, id) {
    const evs = run.events.filter((e) => e.item === id);
    const ce = evs.find((e) => e.kind === 'clipEnd');
    if (!ce) return null;
    let preP = 0, postP = 0;
    const pre = ans?.textBeforeClipEnd ?? '', post = ans?.text ?? '';
    const out = [];
    for (const e of evs) {
        if (['clipStart', 'clipEnd', 'audio', 'gapStart', 'itemDone', 'usage', 'thought', 'text', 'inputTx', 'chainStart', 'open', 'setupComplete', 'retryChain'].includes(e.kind)) continue;
        if (e.kind === 'outputTx') {
            if (e.t < ce.t) { out.push({ t: e.t - ce.t, kind: 'outputTx', text: pre.slice(preP, preP + e.chars) }); preP += e.chars; }
            else { out.push({ t: e.t - ce.t, kind: 'outputTx', text: post.slice(postP, postP + e.chars) }); postP += e.chars; }
        } else out.push({ t: e.t - ce.t, kind: e.kind });
    }
    if (preP !== pre.length || postP !== post.length) throw new Error(`${id}: text slicing mismatch (pre ${preP}/${pre.length}, post ${postP}/${post.length})`);
    return out;
}

export async function loadReader() {
    const C = await import(pathToFileURL(`${KIT}/common.mjs`).href);
    const K = await import(pathToFileURL(`${KIT}/classify.mjs`).href);
    return { R: C.routeReader(), classifyItem: K.classifyItem, deciderText: K.deciderText };
}

/** rows for one arm: { id: { route, cls, fw, garbled, words, text, startMs, endMs, played } }; throws when an item of the 47 was not played */
export async function armRows(name, dir = `${HERE}/runs`) {
    const run = JSON.parse(fs.readFileSync(`${dir}/${name}.json`, 'utf8')), A = JSON.parse(fs.readFileSync(`${dir}/${name}.answers.json`, 'utf8')).answers;
    const { R, classifyItem, deciderText } = await loadReader();
    const rows = {};
    for (const id of Object.keys(ROUTE)) {
        const ev = itemEvents(run, A[id], id);
        if (!ev) { rows[id] = { route: ROUTE[id], played: false, cls: 'NOTPLAYED' }; continue; }
        const c = classifyItem(ev, R), text = deciderText(ev, R).trim();
        const first = ev.find((e) => e.kind === 'outputTx' && e.t >= 0);
        rows[id] = { route: ROUTE[id], played: true, cls: c.cls, fw: c.fw, garbled: !!c.garbled, fwAt: c.fwAt, words: wordCount(text), text, startMs: first ? first.t : null, endMs: run.metrics[id]?.lastOutputTextMs ?? null };
    }
    return { rows, run, A };
}
const Q = (id) => JSON.parse(fs.readFileSync(`${SP}/live40/items.json`, 'utf8')).items.find((i) => i.id === id).text;

// ------------------------------------------------------------------ the spike's restating metric (copied from spike-live\score-spike.mjs, which has import-time side effects)
let spikeMod = null;
const spike = async () => (spikeMod ??= await import(pathToFileURL(`${SP}/answer-first/spike-live/score-spike.mjs`).href));

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const mode = process.argv[2];
    const refuse = (m) => { console.log(`REFUSED: ${m}`); process.exit(2); };
    const [b0, l1] = await Promise.all([armRows('af-B0'), armRows('af-L1')]);
    const rows = { B0: b0.rows, L1: l1.rows };
    for (const a of ['B0', 'L1']) { const np = Object.keys(rows[a]).filter((id) => !rows[a][id].played); if (np.length) refuse(`${a}: ${np.length} items not played [${np}]`); }
    // run-level integrity: one session per chain, none abnormal-and-incomplete at the end
    for (const [a, r] of [['B0', b0.run], ['L1', l1.run]]) {
        if (r.dry) refuse(`${a} is a dry run`);
        const lastBy = new Map(r.sessions.map((s) => [s.chain, s]));
        const bad = [...lastBy.values()].filter((s) => !s.complete);
        if (bad.length) refuse(`${a}: chains with an incomplete last session [${bad.map((s) => s.chain)}]`);
        if (r.chains.length !== 31) refuse(`${a}: ${r.chains.length} chains, need 31`);
    }
    const SK = await spike();
    const S = scoredSet(rows);
    const tally = (a) => {
        const ids = Object.keys(rows[a]), easy = easyRouted(rows, a);
        const cnt = (c) => ids.filter((id) => rows[a][id].cls === c).length;
        const rl = (set) => set.filter((id) => rows[a][id].text && restating(Q(id), rows[a][id].text).rl);
        const sp = (set) => set.filter((id) => rows[a][id].text && SK.restates(Q(id), rows[a][id].text).restate);
        const toOpen = (set) => set.filter((id) => /^to\s+[a-z]+/i.test(rows[a][id].text.trim()));
        return { easyRouted: easy.length, HARD: cnt('HARD'), LATE: cnt('LATE'), NONE: cnt('NONE'), hardRoutedEasy: ids.filter((i) => rows[a][i].route === 'HARD' && rows[a][i].cls === 'EASY').length, easyRoutedHard: ids.filter((i) => rows[a][i].route === 'EASY' && rows[a][i].cls === 'HARD').length, garbled: ids.filter((i) => rows[a][i].garbled).length,
            RLall: rl(easy).length, RLS: rl(S).length, spikeRestateS: sp(S).length, toOpenerS: toOpen(S).length, toOpenerAll: toOpen(easy).length,
            wordsS: { p50: median(S.map((i) => rows[a][i].words)), p90: pctile(S.map((i) => rows[a][i].words), 0.9) }, wordsAll: { p50: median(easy.map((i) => rows[a][i].words)), p90: pctile(easy.map((i) => rows[a][i].words), 0.9) },
            startS: { p50: median(S.map((i) => rows[a][i].startMs)), p90: pctile(S.map((i) => rows[a][i].startMs), 0.9) }, endS: { p50: median(S.map((i) => rows[a][i].endMs)), p90: pctile(S.map((i) => rows[a][i].endMs), 0.9) } };
    };
    if (mode === '--rows') {
        console.log(`scored set S (roster EASY, routed EASY in both arms): n ${S.length} [${S}]`);
        console.log(`EASY-routed only in B0: [${Object.keys(rows.B0).filter((i) => rows.B0[i].cls === 'EASY' && rows.L1[i].cls !== 'EASY')}]; only in L1: [${Object.keys(rows.L1).filter((i) => rows.L1[i].cls === 'EASY' && rows.B0[i].cls !== 'EASY')}]`);
        for (const a of ['B0', 'L1']) console.log(a, JSON.stringify(tally(a)));
    } else if (mode === '--export') {
        const J = await import(pathToFileURL(`${MAIN}/electron/test/golden/interview60.judge.mjs`).href);
        const { LIVE40 } = await import(pathToFileURL(`${MAIN}/electron/test/golden/live40.questions.mjs`).href);
        const judgeItems = LIVE40.map((i) => ({ id: i.id, q: i.q, chain: i.chain ?? i.parent }));
        const byId = new Map(judgeItems.map((i) => [i.id, i]));
        const qOf = new Map(LIVE40.map((i) => [i.id, i.q]));
        const flat = [];
        for (const a of ['B0', 'L1']) for (const id of easyRouted(rows, a)) { if (!rows[a][id].text) refuse(`${a} ${id}: EASY-routed with empty text`); flat.push({ arm: a, id, answer: rows[a][id].text }); }
        // seeded shuffle (the FNV-1a generator of export-blind.mjs)
        const { rng, shuffle } = await import(pathToFileURL(`${HERE}/../bench/export-blind.mjs`).href);
        shuffle(flat, rng('blind:af:live'));
        const key = {}, items = flat.map((x, i) => { const k = `q${String(i + 1).padStart(3, '0')}`; key[k] = { arm: x.arm, id: x.id }; return { key: k, id: k, kind: 'spoken', level: null, topic: null, question: J.questionForGrader(byId.get(x.id), judgeItems), heard: qOf.get(x.id), source: 'answers-pass', answer: x.answer }; });
        const followups = items.filter((_, i) => LIVE40.find((l) => l.id === flat[i].id)?.level === 'followup');
        if (followups.some((i) => !i.question.includes(' [Follow-up to: '))) refuse('a follow-up lacks its parent text');
        const BL = `${HERE}/blind`, KH = `${HERE}/keyhold`;
        if (fs.existsSync(`${BL}/pairs.blind-1.json`) || fs.existsSync(`${KH}/key-live.json`)) refuse('the export already exists; refusing to overwrite');
        fs.mkdirSync(BL, { recursive: true }); fs.mkdirSync(KH, { recursive: true });
        fs.writeFileSync(`${BL}/pairs.blind-1.json`, JSON.stringify({ model: J.JUDGE_MODEL, rubric: J.RUBRIC, items }, null, 1));
        fs.writeFileSync(`${KH}/key-live.json`, JSON.stringify(key, null, 1));
        const runSha = { B0: sha12(fs.readFileSync(`${HERE}/runs/af-B0.json`)), L1: sha12(fs.readFileSync(`${HERE}/runs/af-L1.json`)), B0a: sha12(fs.readFileSync(`${HERE}/runs/af-B0.answers.json`)), L1a: sha12(fs.readFileSync(`${HERE}/runs/af-L1.answers.json`)) };
        fs.writeFileSync(`${KH}/build-record-live.json`, JSON.stringify({ instrument: J.graderPromptVersion(), runSha12: runSha, pairsSha12: sha12(fs.readFileSync(`${BL}/pairs.blind-1.json`)), items: items.length }, null, 1));
        console.log(`export: 1 file of ${items.length} answers (B0 ${flat.filter((x) => x.arm === 'B0').length}, L1 ${flat.filter((x) => x.arm === 'L1').length}); key in keyhold; instrument ${J.graderPromptVersion()}`);
    } else if (mode === '--score') {
        const KH = `${HERE}/keyhold`, key = JSON.parse(fs.readFileSync(`${KH}/key-live.json`, 'utf8')), rec = JSON.parse(fs.readFileSync(`${KH}/build-record-live.json`, 'utf8'));
        for (const [k, f] of [['B0', 'af-B0.json'], ['L1', 'af-L1.json'], ['B0a', 'af-B0.answers.json'], ['L1a', 'af-L1.answers.json']]) if (sha12(fs.readFileSync(`${HERE}/runs/${f}`)) !== rec.runSha12[k]) refuse(`${f} changed since the blind export`);
        const tags = ['blind-1.g1', 'blind-1.g2'];
        const pairsPath = () => `${HERE}/blind/pairs.blind-1.json`, vPath = (t) => `${HERE}/grade/verdicts/verdicts.${t}.json`;
        for (const t of tags) if (!fs.existsSync(vPath(t))) refuse(`${vPath(t)} missing`);
        const recs = fs.existsSync(`${HERE}/grade/launches.jsonl`) ? fs.readFileSync(`${HERE}/grade/launches.jsonl`, 'utf8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l)) : [];
        const lp = launchProblems(recs, tags, pairsPath, vPath);
        if (lp.length) refuse(`grader launch records are not clean: ${lp.join(' | ')}`);
        const items = JSON.parse(fs.readFileSync(pairsPath(), 'utf8')).items, v = Object.fromEntries(tags.map((t) => [t, JSON.parse(fs.readFileSync(vPath(t), 'utf8'))]));
        if (JSON.stringify(items.map((i) => i.key).sort()) !== JSON.stringify(Object.keys(key).sort())) refuse('pairs keys and key keys differ');
        const grades = { B0: {}, L1: {} };
        for (const [q, m] of Object.entries(key)) { const gs = tags.map((t) => v[t][q]); if (gs.some((g) => !g)) refuse(`${q} lacks a grader verdict`); try { classify(gs); } catch (e) { refuse(`${q}: ${e.message}`); } grades[m.arm][m.id] = gs; }
        const { bars, S, missing } = liveBars(rows, grades);
        for (const b of bars) console.log(`${b.pass ? 'PASS' : 'FAIL'} ${b.id.padEnd(4)} ${b.detail}`);
        const vd = verdictOf(bars);
        const dist = (a) => { const o = { acceptable: 0, weak: 0, wrong: 0 }; for (const id of S) o[classify(grades[a][id])]++; return o; };
        const distAll = (a) => { const o = { acceptable: 0, weak: 0, wrong: 0 }; for (const id of easyRouted(rows, a)) o[classify(grades[a][id])]++; return o; };
        console.log(`LIVE VERDICT: ${vd.verdict}${vd.miss.length ? ` (missed: ${vd.miss})` : ''}`);
        console.log(`info: S n ${S.length}; acceptable/weak/wrong over S: B0 ${JSON.stringify(dist('B0'))} L1 ${JSON.stringify(dist('L1'))}; over all EASY-routed: B0 ${JSON.stringify(distAll('B0'))} L1 ${JSON.stringify(distAll('L1'))}`);
        for (const a of ['B0', 'L1']) console.log(a, JSON.stringify(tally(a)));
        fs.writeFileSync(`${HERE}/live-score.json`, JSON.stringify({ at: new Date().toISOString(), bars, verdict: vd, S, tally: { B0: tally('B0'), L1: tally('L1') } }, null, 1));
    } else refuse('usage: --rows | --export | --score');
}
