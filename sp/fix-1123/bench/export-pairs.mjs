// Blinded adjacent-pair export (REGISTRATION section 2, export-pairs). One pairs file per (model, group): the main rep's 44 (C, T) pairs plus the group's RE18 extra pairs
// (full: 4 files of 48 pairs; cut 1: 2 files of 53 pairs = 106 answers). The two answers of a pair sit adjacent; a seeded coin per pair decides which arm comes first;
// keys are opaque qNNN; the key goes to keyhold/ (outside every grader's allowed paths). NO network, NO model. Prints counts only.
//   node export-pairs.mjs
// Holes: a non-RE18 pair with a hole on either side is dropped from BOTH arms (nothing to grade); an RE18 pair with one hole keeps its surviving answer alone (T2/P0 need its grade).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { D, SEED, TARGET, GOLDEN, GRADER_PROMPT, GRADER_PROMPT_SHA12, MKS, ARMS, readDesign, readJson, sha12, loadLive40, expectedIds, filesOf, tagOf, distShas } from './common.mjs';
import { holeProblems, holeOf } from './bars.mjs';
import { activeVoids } from './void-state.mjs';

export function rng(seedText) {   // FNV-1a seeded, as af export-blind
    let h = 2166136261;
    for (const c of seedText) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
    return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
}
export const shuffle = (a, r) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
/** Seeded coin per pair: true = C first. */
export const cFirst = (fileTag, id, rep) => rng(`${SEED}:coin:${fileTag}:${id}:${rep}`)() < 0.5;

/** Pure. A[mk][arm][rep][id] = refiltered record. Returns { files: [{ tag, mk, g, items, pairs }], key }. */
export function buildPairs(design, ids, A, questionOf, heardOf) {
    const files = [], key = {};
    for (const f of filesOf(design)) {
        const cells = [{ rep: f.main, ids }, ...f.extras.map((rep) => ({ rep, ids: [TARGET] }))].flatMap((c) => c.ids.map((id) => ({ rep: c.rep, id })));
        const units = [];
        for (const { rep, id } of cells) {
            const e = Object.fromEntries(ARMS.map((a) => [a, A?.[f.mk]?.[a]?.[rep]?.[id]]));
            const live = ARMS.filter((a) => !holeOf(e[a]));
            if (id !== TARGET && live.length < 2) continue;                 // dropped from both arms
            if (!live.length) continue;                                       // RE18 with both sides missing: nothing to grade
            const order = live.length === 2 ? (cFirst(f.tag, id, rep) ? ['C', 'T'] : ['T', 'C']) : live;
            units.push({ rep, id, order, e });
        }
        shuffle(units, rng(`${SEED}:order:${f.tag}`));
        const items = [], k = {};
        for (const u of units) for (const arm of u.order) {
            const kk = `q${String(items.length + 1).padStart(3, '0')}`;
            k[kk] = { arm, id: u.id, rep: u.rep, mk: f.mk };
            items.push({ key: kk, id: kk, kind: 'spoken', level: null, topic: null, question: questionOf(u.id), heard: heardOf(u.id), source: 'answers-pass', answer: u.e[arm].text });
        }
        files.push({ tag: f.tag, mk: f.mk, g: f.g, items, pairs: units.length }); key[f.tag] = k;
    }
    return { files, key };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const refuse = (m) => { console.log(`REFUSED: ${m}`); process.exit(2); };
    const design = readDesign(), manifest = readJson(path.join(D.arms, 'manifest.json'));
    const av = activeVoids(); if (av.length) refuse(`a VOID file exists (${av.map((v) => v.file).join(', ')}): nothing is graded`);
    if (JSON.stringify(distShas()) !== JSON.stringify(manifest.distSha16)) refuse('the dist filters differ from the ones recorded at build-arms');
    if (sha12(fs.readFileSync(GRADER_PROMPT)) !== GRADER_PROMPT_SHA12) refuse(`the frozen grader prompt's sha12 is not ${GRADER_PROMPT_SHA12}: do not grade`);
    const live40 = await loadLive40(), ids = expectedIds(live40, readJson(path.join(D.arms, 'captured.C.json')));
    const A = {};
    for (const mk of MKS) for (const arm of ARMS) for (const rep of [...design.mainReps, ...design.extraReps]) {
        const f = path.join(D.refiltered, `${tagOf(mk, arm, rep)}.json`);
        if (!fs.existsSync(f)) refuse(`${f} missing: run refilter.mjs`);
        (((A[mk] ??= {})[arm] ??= {})[rep] = readJson(f));
    }
    const hp = holeProblems(design, ids, A);
    if (hp.length) refuse(`VOID by holes (registration section 4): ${hp.join('; ')}`);
    const J = await import(pathToFileURL(`${GOLDEN}/interview60.judge.mjs`).href);
    const judgeItems = live40.map((i) => ({ id: i.id, q: i.q, chain: i.chain ?? i.parent }));
    const byId = new Map(judgeItems.map((i) => [i.id, i]));
    const followups = ids.filter((id) => live40.find((i) => i.id === id).level === 'followup');
    for (const id of followups) if (!J.questionForGrader(byId.get(id), judgeItems).includes(' [Follow-up to: ')) refuse(`follow-up ${id} without its parent text`);
    const keyFile = path.join(D.keyhold, 'key.json'), recFile = path.join(D.keyhold, 'build-record.json');
    if (fs.existsSync(keyFile) || fs.existsSync(recFile)) refuse('the key or build record already exists; refusing to overwrite');
    if (fs.existsSync(D.blind) && fs.readdirSync(D.blind).some((f) => /^pairs\..*\.json$/.test(f))) refuse('pairs files already exist; refusing to overwrite');
    const built = buildPairs(design, ids, A, (id) => J.questionForGrader(byId.get(id), judgeItems), (id) => live40.find((i) => i.id === id).q);
    fs.mkdirSync(D.blind, { recursive: true }); fs.mkdirSync(D.keyhold, { recursive: true });
    for (const f of built.files) fs.writeFileSync(path.join(D.blind, `pairs.${f.tag}.json`), JSON.stringify({ model: J.JUDGE_MODEL, rubric: J.RUBRIC, items: f.items }, null, 1));
    fs.writeFileSync(keyFile, JSON.stringify(built.key, null, 1));
    fs.writeFileSync(recFile, JSON.stringify({ seed: SEED, design: design.name, instrument: J.graderPromptVersion(), graderPromptSha12: GRADER_PROMPT_SHA12, pairsSha12: Object.fromEntries(built.files.map((f) => [f.tag, sha12(fs.readFileSync(path.join(D.blind, `pairs.${f.tag}.json`)))])), refilteredSha12: Object.fromEntries(Object.keys(A).flatMap((mk) => ARMS.flatMap((a) => Object.keys(A[mk][a]).map((r) => [tagOf(mk, a, r), sha12(fs.readFileSync(path.join(D.refiltered, `${tagOf(mk, a, r)}.json`)))])))) }, null, 1));
    console.log(`pairs: ${built.files.length} files: ${built.files.map((f) => `${f.tag} ${f.pairs} pairs/${f.items.length} answers`).join('; ')}; key in keyhold; instrument ${J.graderPromptVersion()}`);
}
