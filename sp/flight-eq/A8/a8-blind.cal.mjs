// Known answers for a8-blind.mjs. Synthetic answers only (placeholder strings carrying no arm label); the questions the
// graders would see come from the real timelines but are never printed. Counts and booleans only.
//   node a8-blind.cal.mjs > a8-blind.cal.txt
import fs from 'node:fs';
import path from 'node:path';
import { makeChecker } from './a8-cal-util.mjs';
import { A8, LEGS, entriesFor, isD, sha, sha12 } from './a8-common.mjs';
const B = await import(process.env.A8_BLIND ?? './a8-blind.mjs');
const c = makeChecker('a8-blind known answers');

const tmp = path.join(A8, 'cal-tmp-blind');
const fresh = (n) => { const d = path.join(tmp, n); fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(d, { recursive: true }); return d; };
const mkStores = (over = () => ({})) => {
    const s = { front: {}, back: {} };
    for (const leg of ['front', 'back']) for (const e of entriesFor(leg)) for (let rep = 1; rep <= LEGS[leg].reps; rep++) for (const arm of ['N', 'B', 'F']) {
        const key = `${e.entry}|${arm}|r${rep}`;
        s[leg][key] = { key, entry: e.entry, source: e.source, id: e.id, leg, arm, rep, model: LEGS[leg].model, thinking: LEGS[leg].thinking, spoken: `placeholder answer ${sha12(key)}`, ...over(leg, e, arm, rep) };
    }
    return s;
};
const pcFor = (stores) => ({ status: 'OK', recordsSha: sha(JSON.stringify(stores)) });
const build = (stores, name, extra = {}) => B.buildBlind({ stores, precheck: pcFor(stores), outBlind: path.join(fresh(name), 'blind'), outKeys: path.join(tmp, name, 'keyhold'), ...extra });

// ---- counts: 12 roster files of 33 (front 24 + back 9) and 6 D files of 24 ----
const stores = mkStores();
const r = await build(stores, 'full');
const idx = r.index;
const sizes = idx.files.map((f) => f.answers);
c.ok('18 files: 12 roster files of 33 and 6 D files of 24', idx.files.length === 18 && sizes.filter((n) => n === 33).length === 12 && sizes.filter((n) => n === 24).length === 6, `sizes ${JSON.stringify(sizes)}`);
c.ok('540 graded answers in all (12 x 33 + 6 x 24)', sizes.reduce((a, b) => a + b, 0) === 540);
c.ok('each file holds ALL arms and reps of its own entry only (roster: 8x3 front + 3x3 back; D: 8x3 front)', idx.files.every((f) => f.entries.length === 1) && idx.files.slice(0, 12).every((f) => !isD(f.entries[0].split(':')[1])) && idx.files.slice(12).every((f) => isD(f.entries[0].split(':')[1])));
const P1 = JSON.parse(fs.readFileSync(path.join(r.outBlind, 'pairs.blind-01.json'), 'utf8'));
const K1 = JSON.parse(fs.readFileSync(path.join(r.outKeys, 'key.blind-01.json'), 'utf8'));
c.ok('pairs file: model, rubric and 33 items with the original builder\'s item fields', Array.isArray(P1.items) && P1.items.length === 33 && ['key', 'id', 'kind', 'question', 'heard', 'source', 'answer'].every((k) => k in P1.items[0]) && typeof P1.rubric === 'string' && P1.model);
c.ok('M7 the pairs file and the index carry the pinned grader model claude-opus-5-5, not the judge module\'s older id', P1.model === 'claude-opus-5-5' && idx.judgeModel === 'claude-opus-5-5', `pairs ${P1.model}, index ${idx.judgeModel}`);
c.ok('the grader-visible file carries no arm, rep, leg or entry-arm label (blind), and no key file lives beside it', !JSON.stringify(P1).match(/"(arm|rep|leg|builderRun)"/) && !fs.readdirSync(r.outBlind).some((f) => /^key\./.test(f)) && fs.existsSync(path.join(r.outKeys, 'key.blind-01.json')));
c.ok('keys map every blind key to {entry, source, id, leg, rep, arm} and each answer is that slot\'s own', P1.items.every((it) => { const k = K1[it.key]; const rec = stores[k.leg][`${k.entry}|${k.arm}|r${k.rep}`]; return rec && rec.spoken === it.answer; }));
c.ok('the 33 keys cover front/back x N/B/F x reps exactly once', (() => { const seen = new Set(Object.values(K1).map((k) => `${k.leg}|${k.arm}|${k.rep}`)); return seen.size === 33 && Object.values(K1).filter((k) => k.leg === 'front').length === 24 && Object.values(K1).filter((k) => k.leg === 'back').length === 9; })());
c.ok('answers are shuffled across arms and legs (the first 9 keys of the file mix more than one arm and both legs)', (() => { const first = P1.items.slice(0, 9).map((it) => K1[it.key]); return new Set(first.map((k) => k.arm)).size > 1 && new Set(first.map((k) => k.leg)).size > 1; })());
c.ok('seed blind:a8:<source>:<id>', B.seedFor('eq', 'S1Q04F') === 'blind:a8:eq:S1Q04F');
const r2 = await build(mkStores(), 'full2');
c.ok('deterministic: same records -> byte-identical pairs and key files', sha(fs.readFileSync(path.join(r.outBlind, 'pairs.blind-05.json'))) === sha(fs.readFileSync(path.join(r2.outBlind, 'pairs.blind-05.json'))) && sha(fs.readFileSync(path.join(r.outKeys, 'key.blind-05.json'))) === sha(fs.readFileSync(path.join(r2.outKeys, 'key.blind-05.json'))));
c.ok('the order depends on the seed (two entries\' key orders differ)', JSON.stringify(Object.values(JSON.parse(fs.readFileSync(path.join(r.outKeys, 'key.blind-01.json'), 'utf8'))).map((k) => `${k.arm}${k.rep}${k.leg[0]}`)) !== JSON.stringify(Object.values(JSON.parse(fs.readFileSync(path.join(r.outKeys, 'key.blind-02.json'), 'utf8'))).map((k) => `${k.arm}${k.rep}${k.leg[0]}`)));

// ---- questionForGrader: the follow-up WITH its parent ----
c.ok('every question carries its parent ("[Follow-up to: ")', idx.files.every((f, i) => JSON.parse(fs.readFileSync(path.join(r.outBlind, `pairs.${f.name}.json`), 'utf8')).items.every((it) => it.question.includes(' [Follow-up to: '))));
c.ok('a D entry is graded against its TRUE parent: D1\'s question equals the roster S1Q06F question of the same hour', (() => {
    const q = (name) => JSON.parse(fs.readFileSync(path.join(r.outBlind, `pairs.${name}.json`), 'utf8')).items[0].question;
    const nameOf = (entry) => idx.files.find((f) => f.entries[0] === entry).name;
    return q(nameOf('s50m:D1')) === q(nameOf('s50m:S1Q06F')) && q(nameOf('s50l:D3')) === q(nameOf('s50l:S2Q08F'));
})());
await c.refuses('F14c: a timeline whose chain differs from the recorded chain is refused (mutated chain)', () => build(mkStores(), 'chain', { mutateTimeline: (source, tl) => { if (source === 'eq') for (const it of tl.items) if (it.id === 'S1Q04F') it.chain = 'S1Q09'; } }), /chain|parent/i);
await c.refuses('a follow-up whose timeline item lost its chain is refused (no parent in the grader question)', () => build(mkStores(), 'nochain', { mutateTimeline: (source, tl) => { if (source === 's50m') for (const it of tl.items) if (it.id === 'S2Q08F') delete it.chain; } }), /chain|parent|Follow-up/i);

// ---- holes, empties, refusals ----
const rh = await build(mkStores((leg, e, arm, rep) => (leg === 'front' && e.entry === 'eq:S1Q04F' && arm === 'F' && rep === 3 ? { spoken: undefined, transientError: 'HTTP 503' } : {})), 'hole');
c.ok('a hole (transientError) is not graded and is named in the index', rh.index.missing.length === 1 && rh.index.files[0].answers === 32 && rh.index.missing[0].entry === 'eq:S1Q04F' && rh.index.missing[0].arm === 'F', JSON.stringify(rh.index.missing));
const re = await build(mkStores((leg, e, arm, rep) => (leg === 'back' && e.entry === 's50l:S2Q08F' && arm === 'N' && rep === 2 ? { spoken: '' } : {})), 'empty');
c.ok('an empty filtered answer is not sent to a grader and is recorded as scored wrong (index.empty)', re.index.empty.length === 1 && re.index.empty[0].entry === 's50l:S2Q08F' && re.index.files.find((f) => f.entries[0] === 's50l:S2Q08F').answers === 32);
await c.refuses('no PRECHECK -> refused (a blind file never exists before the pre-grading check)', () => B.buildBlind({ stores, precheck: null, outBlind: path.join(fresh('nopc'), 'blind'), outKeys: path.join(tmp, 'nopc', 'keyhold') }), /precheck/i);
await c.refuses('PRECHECK VOID -> refused', () => B.buildBlind({ stores, precheck: { status: 'VOID', recordsSha: sha(JSON.stringify(stores)) }, outBlind: path.join(fresh('pcv'), 'blind'), outKeys: path.join(tmp, 'pcv', 'keyhold') }), /precheck/i);
await c.refuses('records changed after the PRECHECK -> refused', () => B.buildBlind({ stores: mkStores((leg, e, arm, rep) => (rep === 1 ? { spoken: 'changed' } : {})), precheck: pcFor(stores), outBlind: path.join(fresh('pcs'), 'blind'), outKeys: path.join(tmp, 'pcs', 'keyhold') }), /changed|precheck/i);
await c.refuses('verdicts already present -> refuses to rebuild the keys under them', async () => { const o = fresh('verd'); fs.mkdirSync(path.join(o, 'blind'), { recursive: true }); fs.writeFileSync(path.join(o, 'blind', 'verdicts.blind-01.g1.json'), '{}'); await B.buildBlind({ stores, precheck: pcFor(stores), outBlind: path.join(o, 'blind'), outKeys: path.join(o, 'keyhold') }); }, /verdicts/i);
await c.run('STOPPED marker + an OK precheck builds (registration: a hard stop with <= 1 hole per (leg, rep) is not INCOMPLETE; the precheck\'s hole rule governs, not the marker)', async () => { const rd = fresh('stprun'); fs.writeFileSync(path.join(rd, 'STOPPED-sitting.txt'), 'x'); const o = await B.buildBlind({ stores, precheck: pcFor(stores), outBlind: path.join(fresh('stp'), 'blind'), outKeys: path.join(tmp, 'stp', 'keyhold'), runDir: rd }); return o.index.files.length === 18; });
const fin = c.done();
process.exit(fin.fail ? 1 : 0);
