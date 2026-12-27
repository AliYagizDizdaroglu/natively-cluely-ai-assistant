// A8's blind-file builder = followup-turn-blind.mjs adapted (A8.2 + rev1 A8r.2 + F14c).
// Seed `blind:a8:<source>:<id>`. Each blind file holds ALL arms (N, B, F) and reps of its own entry, front and back together, so a
// grader's level shift moves F, B and N together: 12 roster files of 33 (front 8 reps x 3 arms = 24 + back 3 reps x 3 = 9) and
// 6 D files of 24 (front only, one per D entry) = 18 files, 540 answers; 2 graders per file = 36 slots. The grader's `question` is
// questionForGrader: the follow-up WITH its parent (a D entry keeps its TRUE parent, i.e. its roster id's). Keys are written to a
// separate folder (keyhold) that no grader can reach; the pairs files carry no arm, rep or leg.
//
// Refuses: no PRECHECK.json with status OK for these exact records (the pre-grading check runs before any blind file exists);
// verdicts already present; a record whose slot fields differ from its key; a timeline whose chain is not the
// recorded one (F14c: the chain check of followup-turn-blind.mjs l. 43-44, including for the eq source).
//   node a8-blind.mjs                      builds A8/run/blind + A8/run/keyhold from A8/run's records; prints counts only
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { OUT_DIR, GOLDEN, GRADER_MODEL, LEGS, SOURCES, SOURCE_ORDER, entriesFor, isD, timelineFile, sha, sha12 } from './a8-common.mjs';
import { loadSourceRaw } from './a8-build.mjs';

const J = await import(pathToFileURL(`${GOLDEN}/interview60.judge.mjs`).href);
export const MAX_PER_FILE = 33;
export const seedFor = (source, id) => `blind:a8:${source}:${id}`;
export function rng(seedText) {
    let h = 2166136261;
    for (const c of seedText) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
    return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
}
export const shuffle = (a, r) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

/** The grader's question for one entry (the follow-up with its parent) and the chain check. `o`: {source, id, kind, chain, rosterId}. */
export function graderQuestion(o, tl) {
    const itemId = o.kind === 'dropped' ? o.rosterId : o.id;
    const item = tl.items.find((x) => x.id === itemId);
    if (!item) throw new Error(`${o.source}:${o.id}: ${itemId} is not in the ${o.source} timeline`);
    const q = J.questionForGrader(item, tl.items);
    if (!o.chain && q !== item.q) throw new Error(`${o.source}:${o.id}: a main, but questionForGrader decorated it`);
    if (o.chain && !q.includes(' [Follow-up to: ')) throw new Error(`${o.source}:${o.id}: a follow-up of ${o.chain}, but its grader question carries no parent`);
    if (o.chain && item.chain !== o.chain) throw new Error(`${o.source}:${o.id}: the timeline's parent chain ${item.chain} is not the recorded ${o.chain}`);
    return { question: q, heard: o.heard ?? item.q };
}

/** Per-entry facts the blind builder needs (no prompt text beyond the follow-up's own words used as `heard`). */
async function entryFacts() {
    const facts = {};
    for (const source of SOURCE_ORDER) {
        const raw = await loadSourceRaw(source);
        for (const id of SOURCES[source].ids) {
            const o = raw[id];
            if (source === 'eq') facts[`eq:${id}`] = { source, id, kind: 'roster', chain: id.replace(/F$/, ''), rosterId: id };
            else facts[`${source}:${id}`] = { source, id, kind: o.kind, chain: o.chain, rosterId: o.rosterId ?? id, heard: o.current };
        }
    }
    return facts;
}

/**
 * stores: { front: {key: rec}, back: {key: rec} } (the runner's files). precheck: the parsed PRECHECK.json. Test seams: mutateTimeline,
 * runDir (where a STOPPED marker would be). Returns { index, outBlind, outKeys }.
 */
export async function buildBlind({ stores, precheck, outBlind, outKeys, runDir = OUT_DIR, mutateTimeline = null }) {
    if (!precheck || precheck.status !== 'OK') throw new Error(`no OK precheck: the pre-grading check (a8-decide --precheck) must read OK before any blind file exists (${precheck ? precheck.status : 'none'})`);
    if (precheck.recordsSha !== sha(JSON.stringify(stores))) throw new Error('the records changed after the precheck (its recordsSha is not these records\'): rerun a8-decide --precheck');
    // A STOPPED marker (a hard stop) does not refuse by itself: the registration reads a hard stop with <= 1 hole per (leg, rep) as complete and more as INCOMPLETE,
    // which is exactly the precheck's hole rule, and the precheck above must already read OK.
    if (fs.existsSync(outBlind) && fs.readdirSync(outBlind).some((f) => /^verdicts\./.test(f))) throw new Error(`${outBlind} already holds verdicts; refusing to rebuild the keys under them`);
    const facts = await entryFacts();
    const tls = {};
    for (const s of SOURCE_ORDER) { tls[s] = JSON.parse(fs.readFileSync(timelineFile(s), 'utf8')); if (mutateTimeline) mutateTimeline(s, tls[s]); }
    // file order: the 12 roster entries (walk order), then the 6 D entries
    const all = entriesFor('front');
    const groups = [...all.filter((e) => !isD(e.id)), ...all.filter((e) => isD(e.id))];
    fs.mkdirSync(outBlind, { recursive: true });
    fs.mkdirSync(outKeys, { recursive: true });
    const index = { files: [], empty: [], missing: [], seed: 'blind:a8:<source>:<id>', judgeModel: GRADER_MODEL, rubricVersion: J.graderPromptVersion() };
    for (const [n, g] of groups.entries()) {
        const o = facts[g.entry];
        const { question, heard } = graderQuestion(o, tls[g.source]);
        const legs = isD(g.id) ? ['front'] : ['front', 'back'];
        const list = [];
        for (const leg of legs) for (const arm of ['N', 'B', 'F']) for (let rep = 1; rep <= LEGS[leg].reps; rep++) {
            const x = stores[leg][`${g.entry}|${arm}|r${rep}`];
            const slot = { entry: g.entry, leg, arm, rep };
            if (!x || x.transientError) { index.missing.push({ ...slot, why: x ? 'transientError' : 'no record' }); continue; }
            if (x.leg !== leg || x.entry !== g.entry || x.arm !== arm || x.rep !== rep || x.model !== LEGS[leg].model || x.thinking !== LEGS[leg].thinking) throw new Error(`${g.entry} ${arm} r${rep}: the record's entry/leg/arm/rep/model/thinking do not match its slot`);
            // a completed call whose filtered answer is empty is not sent to a grader: decide scores it 0/0/0 (wrong) and it stays in the pair
            if (!x.spoken) { index.empty.push(slot); continue; }
            list.push({ ...slot, answer: x.spoken });
        }
        shuffle(list, rng(seedFor(g.source, g.id)));
        const name = `blind-${String(n + 1).padStart(2, '0')}`;
        const items = [], keyMap = {};
        list.forEach((e, i) => {
            const k = `${g.entry}#${i + 1}`;
            items.push({ key: k, id: g.entry, kind: 'spoken', level: null, topic: null, question, heard, source: 'answers-pass', answer: e.answer });
            keyMap[k] = { entry: g.entry, source: g.source, id: g.id, leg: e.leg, rep: e.rep, arm: e.arm };
        });
        if (items.length > MAX_PER_FILE) throw new Error(`${name}: ${items.length} answers, more than ${MAX_PER_FILE}`);
        fs.writeFileSync(path.join(outBlind, `pairs.${name}.json`), JSON.stringify({ model: GRADER_MODEL, rubric: J.RUBRIC, items }, null, 1));
        fs.writeFileSync(path.join(outKeys, `key.${name}.json`), JSON.stringify(keyMap, null, 1));
        index.files.push({ name, entries: [g.entry], answers: items.length });
    }
    fs.writeFileSync(path.join(outKeys, 'blind-index.json'), JSON.stringify(index, null, 1));
    return { index, outBlind, outKeys };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const dir = OUT_DIR;
    const stores = { front: JSON.parse(fs.readFileSync(path.join(dir, 'a8.records.front.json'), 'utf8')), back: JSON.parse(fs.readFileSync(path.join(dir, 'a8.records.back.json'), 'utf8')) };
    const pcFile = path.join(dir, 'PRECHECK.json');
    const precheck = fs.existsSync(pcFile) ? JSON.parse(fs.readFileSync(pcFile, 'utf8')) : null;
    try {
        const r = await buildBlind({ stores, precheck, outBlind: path.join(dir, 'blind'), outKeys: path.join(dir, 'keyhold') });
        const sizes = r.index.files.map((f) => f.answers);
        console.log(`a8-blind: ${r.index.files.length} files (${sizes.filter((n) => n === 33).length} x 33 roster, ${sizes.filter((n) => n === 24).length} x 24 D), ${sizes.reduce((a, b) => a + b, 0)} answers; 2 graders per file = ${2 * r.index.files.length} slots`);
        console.log(`  not graded, incomplete (hole): ${r.index.missing.length}; not graded, scored wrong (empty after the filters): ${r.index.empty.length}; keys in ${r.outKeys} (move out of every grader's reach); instrument ${J.graderPromptVersion()}`);
    } catch (e) { console.log(`REFUSED: ${e.message}`); process.exit(2); }
}
