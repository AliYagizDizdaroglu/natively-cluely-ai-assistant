// fewshot spike 2026-10-21: copy of score-live.mjs 227794e9f439; ONLY the L1 system pin changed to F1 c3684b62a4c1 (the L1 slot holds fs-F1r1).
// af-live-r2 (amendment S5-live-r2 section 4 C1, C2, C4; copy of af\live\score-live.mjs 7e350c40ecc1). Reads af-B0r2 / af-L1r2 (flags --dir <root> and --names <B0name>,<L1name> exist for the known-answer tests). Changes: integrityProblems (C1), earlyEnd + row.early (C2), row.to (TO), export skips early rows and tally has TO / EARLY-END / retried chains and no RL keys (C4). Original header follows.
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
import { liveBars, verdictOf, scoredSet, easyRouted, earlyIds } from './bars-live.mjs';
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
export async function armRows(name, dir = `${HERE}/runs`) {   // r2: rows gain `early` (C2) and `to` (TO)
    const run = JSON.parse(fs.readFileSync(`${dir}/${name}.json`, 'utf8')), A = JSON.parse(fs.readFileSync(`${dir}/${name}.answers.json`, 'utf8')).answers;
    const { R, classifyItem, deciderText } = await loadReader();
    const rows = {};
    for (const id of Object.keys(ROUTE)) {
        const ev = itemEvents(run, A[id], id);
        if (!ev) { rows[id] = { route: ROUTE[id], played: false, cls: 'NOTPLAYED' }; continue; }
        const c = classifyItem(ev, R), text = deciderText(ev, R).trim();
        const first = ev.find((e) => e.kind === 'outputTx' && e.t >= 0);
        const early = earlyEnd(run, id);
        // an EARLY-END of class EASY or NONE has no answer: its start is the slowest value (+Infinity), its end is unknown
        const startMs = early && (c.cls === 'EASY' || c.cls === 'NONE') ? Infinity : (first ? first.t : null);
        rows[id] = { route: ROUTE[id], played: true, cls: c.cls, fw: c.fw, garbled: !!c.garbled, fwAt: c.fwAt, words: wordCount(text), text, startMs, endMs: early ? null : (run.metrics[id]?.lastOutputTextMs ?? null), early, to: c.cls === 'EASY' && !early && text !== '' && restating(QTEXT[id], text).b };
    }
    return { rows, run, A };
}
const QTEXT = Object.fromEntries(ITEMS.map((i) => [i.id, i.text]));

// ------------------------------------------------------------------ r2 (C2): EARLY-END
/** EARLY-END (model behaviour, never a VOID): >= 1 turnComplete before the item's clipEnd (with or without pre-clipEnd text) and 0 outputTx at or after clipEnd. false when the item has no clipEnd. */
export function earlyEnd(run, id) {
    const evs = run.events.filter((e) => e.item === id);
    const ce = evs.find((e) => e.kind === 'clipEnd');
    if (!ce) return false;
    return evs.some((e) => e.kind === 'turnComplete' && e.t < ce.t) && !evs.some((e) => e.kind === 'outputTx' && e.t >= ce.t);
}

// ------------------------------------------------------------------ r2 (C1): integrity (the VOID list of amendment section 2)
export const EXPECT_SYSTEM_SHA12 = { B0: 'a4fa029cb80e', L1: 'c3684b62a4c1' };
/** problems = anything that VOIDs the arm; incompleteNormal = chains whose last session is incomplete but closed normally (NOT a problem: listed). rows (optional): armRows rows, for the "all 47 played" check. */
export function integrityProblems(run, arm, rows) {
    const problems = [];
    if (run.dry) problems.push(`${arm}: is a dry run`);
    if (run.model !== 'gemini-3.8-live') problems.push(`${arm}: model is not gemini-3.8-live`);
    if (run.level !== 'bare') problems.push(`${arm}: level is not bare`);
    if (run.systemSha12 !== EXPECT_SYSTEM_SHA12[arm]) problems.push(`${arm}: systemSha12 ${run.systemSha12} is not the registered ${EXPECT_SYSTEM_SHA12[arm]}`);
    if (run.chains.length !== 31) problems.push(`${arm}: ${run.chains.length} chains, need 31`);
    const lastBy = new Map(run.sessions.map((s) => [s.chain, s]));   // attempts are pushed in order, so the last wins
    const noSession = run.chains.map((c) => c.chain).filter((c) => !lastBy.has(c));
    if (noSession.length) problems.push(`${arm}: chains with no session [${noSession}]`);
    const bad = [...lastBy.values()].filter((s) => s.abnormal && !s.complete);
    if (bad.length) problems.push(`${arm}: chains whose last session is abnormal and incomplete [${bad.map((s) => s.chain)}]`);
    if (rows) { const np = Object.keys(rows).filter((id) => !rows[id].played); if (np.length) problems.push(`${arm}: ${np.length} items not played [${np}]`); }
    const incompleteNormal = [...lastBy.values()].filter((s) => !s.complete && !s.abnormal).map((s) => s.chain);
    return { problems, incompleteNormal };
}

// ------------------------------------------------------------------ r2 (C4): the tally of one arm (pure; the RL keys of rev 2a are gone)
/** S = the scored set (bars-live.scoredSet); rows from armRows; run.sessions for the retried chains */
export function tallyArm({ rows, run, arm, S }) {
    const ids = Object.keys(rows[arm]), easy = easyRouted(rows, arm), r = rows[arm];
    const cnt = (c) => ids.filter((id) => r[id].cls === c).length;
    const toLit = (set) => set.filter((id) => /^to\s+[a-z]+/i.test((r[id].text ?? '').trim()));
    const Sa = S.filter((id) => !r[id].early);   // word and end statistics need an answer
    return { easyRouted: easy.length, HARD: cnt('HARD'), LATE: cnt('LATE'), NONE: cnt('NONE'), hardRoutedEasy: ids.filter((i) => r[i].route === 'HARD' && r[i].cls === 'EASY').length, easyRoutedHard: ids.filter((i) => r[i].route === 'EASY' && r[i].cls === 'HARD').length, garbled: ids.filter((i) => r[i].garbled).length,
        TOS: S.filter((id) => r[id].to).length, TOall: easy.filter((id) => r[id].to).length, toOpenerS: toLit(S.filter((id) => !r[id].early)).length, toOpenerAll: toLit(easy).length,
        earlyEnd: earlyIds(rows, arm), retriedChains: [...new Set((run.sessions ?? []).filter((x) => x.attempt > 1).map((x) => x.chain))],
        wordsS: { p50: median(Sa.map((i) => r[i].words)), p90: pctile(Sa.map((i) => r[i].words), 0.9) }, wordsAll: { p50: median(easy.map((i) => r[i].words)), p90: pctile(easy.map((i) => r[i].words), 0.9) },
        startS: startStats(S, r), endS: { p50: median(Sa.map((i) => r[i].endMs)), p90: pctile(Sa.map((i) => r[i].endMs), 0.9) } };
}

/** Review fix F1: grade distribution over ids; an EARLY row is never exported, so it has no grades: counted as `early`, not classified. */
export function gradeDist(ids, gradesOfArm) {
    const o = { acceptable: 0, weak: 0, wrong: 0, early: 0 };
    for (const id of ids) { if (!gradesOfArm[id]) { o.early++; continue; } o[classify(gradesOfArm[id])]++; }
    return o;
}

/** Review fix F2: start statistics over answered rows only (finite), with the early ids beside them (LB4 itself still uses +inf). */
export function startStats(ids, r) {
    const ans = ids.filter((i) => !r[i].early);
    return { p50: median(ans.map((i) => r[i].startMs)), p90: pctile(ans.map((i) => r[i].startMs), 0.9), earlyIds: ids.filter((i) => r[i].early) };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const mode = process.argv[2];
    const flag = (n) => { const i = process.argv.indexOf(n); return i >= 0 ? process.argv[i + 1] : null; };
    const DIR = flag('--dir') ?? HERE;                                        // root of runs/, blind/, keyhold/, grade/ (default: this folder)
    const NAMES = { B0: 'af-B0r2', L1: 'af-L1r2' };
    if (flag('--names')) { const [x, y] = flag('--names').split(','); NAMES.B0 = x; NAMES.L1 = y; }
    const refuse = (m) => { console.log(`REFUSED: ${m}`); process.exit(2); };
    const [b0, l1] = await Promise.all([armRows(NAMES.B0, `${DIR}/runs`), armRows(NAMES.L1, `${DIR}/runs`)]);
    const rows = { B0: b0.rows, L1: l1.rows };
    // run-level integrity (amendment section 2): anything in the VOID list refuses; a normal-close incomplete session is listed, not refused
    const incNormal = {};
    for (const [a, r] of [['B0', b0.run], ['L1', l1.run]]) { const ip = integrityProblems(r, a, rows[a]); if (ip.problems.length) refuse(ip.problems.join(' | ')); incNormal[a] = ip.incompleteNormal; }
    console.log(`integrity ok; normal-close incomplete sessions: B0 [${incNormal.B0}] L1 [${incNormal.L1}]`);
    const S = scoredSet(rows);
    const tally = (a) => tallyArm({ rows, run: (a === 'B0' ? b0 : l1).run, arm: a, S });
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
        const BL = `${DIR}/blind`, KH = `${DIR}/keyhold`;
        if (fs.existsSync(`${BL}/pairs.blind-1.json`) || fs.existsSync(`${KH}/key-live.json`)) refuse('the export already exists; refusing to overwrite');
        fs.mkdirSync(BL, { recursive: true }); fs.mkdirSync(KH, { recursive: true });
        fs.writeFileSync(`${BL}/pairs.blind-1.json`, JSON.stringify({ model: J.JUDGE_MODEL, rubric: J.RUBRIC, items }, null, 1));
        fs.writeFileSync(`${KH}/key-live.json`, JSON.stringify(key, null, 1));
        const runSha = { B0: sha12(fs.readFileSync(`${DIR}/runs/${NAMES.B0}.json`)), L1: sha12(fs.readFileSync(`${DIR}/runs/${NAMES.L1}.json`)), B0a: sha12(fs.readFileSync(`${DIR}/runs/${NAMES.B0}.answers.json`)), L1a: sha12(fs.readFileSync(`${DIR}/runs/${NAMES.L1}.answers.json`)) };
        fs.writeFileSync(`${KH}/build-record-live.json`, JSON.stringify({ instrument: J.graderPromptVersion(), runSha12: runSha, pairsSha12: sha12(fs.readFileSync(`${BL}/pairs.blind-1.json`)), items: items.length }, null, 1));
        console.log(`export: 1 file of ${items.length} answers (B0 ${flat.filter((x) => x.arm === 'B0').length}, L1 ${flat.filter((x) => x.arm === 'L1').length}); key in keyhold; instrument ${J.graderPromptVersion()}`);
    } else if (mode === '--score') {
        const KH = `${DIR}/keyhold`, key = JSON.parse(fs.readFileSync(`${KH}/key-live.json`, 'utf8')), rec = JSON.parse(fs.readFileSync(`${KH}/build-record-live.json`, 'utf8'));
        for (const [k, f] of [['B0', `${NAMES.B0}.json`], ['L1', `${NAMES.L1}.json`], ['B0a', `${NAMES.B0}.answers.json`], ['L1a', `${NAMES.L1}.answers.json`]]) if (sha12(fs.readFileSync(`${DIR}/runs/${f}`)) !== rec.runSha12[k]) refuse(`${f} changed since the blind export`);
        const tags = ['blind-1.g1', 'blind-1.g2'];
        const pairsPath = () => `${DIR}/blind/pairs.blind-1.json`, vPath = (t) => `${DIR}/grade/verdicts/verdicts.${t}.json`;
        for (const t of tags) if (!fs.existsSync(vPath(t))) refuse(`${vPath(t)} missing`);
        const recs = fs.existsSync(`${DIR}/grade/launches.jsonl`) ? fs.readFileSync(`${DIR}/grade/launches.jsonl`, 'utf8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l)) : [];
        const lp = launchProblems(recs, tags, pairsPath, vPath);
        if (lp.length) refuse(`grader launch records are not clean: ${lp.join(' | ')}`);
        const items = JSON.parse(fs.readFileSync(pairsPath(), 'utf8')).items, v = Object.fromEntries(tags.map((t) => [t, JSON.parse(fs.readFileSync(vPath(t), 'utf8'))]));
        if (JSON.stringify(items.map((i) => i.key).sort()) !== JSON.stringify(Object.keys(key).sort())) refuse('pairs keys and key keys differ');
        const grades = { B0: {}, L1: {} };
        for (const [q, m] of Object.entries(key)) { const gs = tags.map((t) => v[t][q]); if (gs.some((g) => !g)) refuse(`${q} lacks a grader verdict`); try { classify(gs); } catch (e) { refuse(`${q}: ${e.message}`); } grades[m.arm][m.id] = gs; }
        const { bars, S, missing } = liveBars(rows, grades);
        for (const b of bars) console.log(`${b.pass ? 'PASS' : 'FAIL'} ${b.id.padEnd(4)} ${b.detail}`);
        const vd = verdictOf(bars);
        const dist = (a) => gradeDist(S, grades[a]);
        const distAll = (a) => gradeDist(easyRouted(rows, a), grades[a]);
        console.log(`LIVE VERDICT: ${vd.verdict}${vd.miss.length ? ` (missed: ${vd.miss})` : ''}`);
        console.log(`info: S n ${S.length}; acceptable/weak/wrong over S: B0 ${JSON.stringify(dist('B0'))} L1 ${JSON.stringify(dist('L1'))}; over all EASY-routed: B0 ${JSON.stringify(distAll('B0'))} L1 ${JSON.stringify(distAll('L1'))}`);
        for (const a of ['B0', 'L1']) console.log(a, JSON.stringify(tally(a)));
        fs.writeFileSync(`${DIR}/live-score.json`, JSON.stringify({ at: new Date().toISOString(), bars, verdict: vd, S, tally: { B0: tally('B0'), L1: tally('L1') } }, null, 1));
    } else refuse('usage: --rows | --export | --score');
}
