// build-blind-4s.mjs: the blind export of the 4-source hard-question check (PREREGISTER-4source.md rev 2a). Calls NO model.
// 4 sources x the 31 live40 mains (A = 3.5-lite HIGH, B = plain 3.8 Live, C = ET LOW r1, D = ET MEDIUM r1), one normaliser, one seeded shuffle,
// random keys, files of <= 40 items (124 -> 4 files of 31). The key->source map goes to keyhold\ (outside the packet dir) and its sha256 is recorded
// in build-record.json BEFORE any grader runs. Prints ids/counts only, never question or answer text.
//   node build-blind-4s.mjs                       the real export (refuses if B's run files are absent/incomplete/fresh)
//   node build-blind-4s.mjs --dry-without-B       test export of A, C, D into grade4s\dry\ (never into blind\ or keyhold\)
//   seams for calibration: --out-dir --key-dir --runs-dir --allow-fresh
import fs from 'node:fs';
import path from 'node:path';
import { G4, SEED, SOURCES, A_JUDGE_PAIRS, LIVE_RUNS, verifyPins, loadItems, loadA, liveRows, normalise, rng, shuffle, cutSizes, sha256, shaFile, refuse, ET } from './lib4s.mjs';

const argv = process.argv.slice(2);
const argOf = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined; };
const DRY = argv.includes('--dry-without-B');
const BASE = DRY ? path.join(G4, 'dry') : G4;
const OUT = path.resolve(argOf('--out-dir') ?? path.join(BASE, 'blind'));
const KEYDIR = path.resolve(argOf('--key-dir') ?? path.join(BASE, 'keyhold'));
const RUNS = argOf('--runs-dir') ?? `${ET}/runs`;
const FRESH_OK = argv.includes('--allow-fresh');
const B_RUN = argOf('--b-run') ?? LIVE_RUNS.B.run;   // prereg Sources/B: one re-run allowed (bare-r2); recorded in the build record, the scorer reads it from there
if (!['bare-r1', 'bare-r2'].includes(B_RUN)) refuse(`--b-run ${B_RUN}: only bare-r1 or bare-r2 (the one re-run the prereg allows)`);
for (const a of argv) if (a.startsWith('--') && !['--dry-without-B', '--out-dir', '--key-dir', '--runs-dir', '--allow-fresh', '--b-run'].includes(a)) refuse(`unknown option ${a}`);
{ const rel = path.relative(OUT, KEYDIR); if (rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel))) refuse('the key dir is inside the packet dir; the key is never shown to a grader'); }
const keyFile = path.join(KEYDIR, 'key-4s.json'), recFile = path.join(KEYDIR, 'build-record-4s.json');
if (fs.existsSync(keyFile) || fs.existsSync(recFile)) refuse('the key or the build record already exists; refusing to overwrite');
if (fs.existsSync(OUT) && fs.readdirSync(OUT).some((f) => /^pairs\.4s-\d+\.json$/.test(f))) refuse('pairs files already exist in the out dir; refusing to overwrite');

try {
    const pins = verifyPins();                                   // prereg + 7 pinned files, full sha256
    const items = await loadItems();                             // mains from I.parent, Q.level == I.route on all 47
    const hard = items.mains.filter((m) => m.route === 'HARD').length, easy = items.mains.length - hard;
    console.log(`items: ${items.mains.length} mains, EASY ${easy}, HARD ${hard} (the HARD count is the n of every HARD row)`);
    if (items.mains.length !== 31) throw new Error(`expected 31 mains, found ${items.mains.length}`);
    const A = loadA(items.mains);
    console.log(`A answers file sha256 ${A.sha} (prefix/suffix MATCH)`);

    const sources = DRY ? SOURCES.filter((s) => s !== 'B') : SOURCES;
    if (!DRY) { // B's run files must exist; liveRows below also refuses incomplete/fresh ones
        for (const x of [`${RUNS}/${B_RUN}.json`, `${RUNS}/${B_RUN}.answers.json`]) if (!fs.existsSync(x)) throw new Error(`source B is absent: ${x} does not exist. B is produced by another agent in et-relcheck\\runs\\; run this again when it is complete (or --dry-without-B to test)`);
    }
    const texts = { A: Object.fromEntries(items.mains.map((m) => [m.id, A.byId[m.id].spoken])) }, meta = {}, counts = {};
    for (const s of sources.filter((x) => x !== 'A')) {
        const L = liveRows(s, items, { runsDir: RUNS, skipFresh: FRESH_OK, run: s === 'B' ? B_RUN : null });
        texts[s] = Object.fromEntries(items.mains.map((m) => [m.id, L.rows[m.id].text]));
        meta[s] = L.meta;
        const c = { answered: 0, apology: 0, nonanswer: 0 }; for (const r of Object.values(L.rows)) c[r.outcome]++;
        counts[s] = c;
        // the line the B re-run decision is made from (prereg Sources/B): numbers only
        console.log(`source ${s} (${L.meta.run}): mains answered ${c.answered}, apology ${c.apology}, non-answer/silent ${c.nonanswer}; sessions ${L.meta.sessions}, retries ${L.meta.retries}, abnormal closes ${L.meta.abnormalCloses}; harness-sha pinned ${pins.Harness.slice(0, 8)}`);
    }

    const judge = JSON.parse(fs.readFileSync(A_JUDGE_PAIRS, 'utf8'));
    if (typeof judge.rubric !== 'string' || !judge.rubric.length || typeof judge.model !== 'string') throw new Error('A judge pairs file: no rubric/model');
    const flat = [];
    for (const s of sources) for (const m of items.mains) {
        const answer = normalise(texts[s][m.id]);
        if (!answer) throw new Error(`${s} ${m.id}: empty after normalising`);
        flat.push({ source: s, id: m.id, route: m.route, question: items.text[m.id], answer });
    }
    shuffle(flat, rng(SEED));
    const kr = rng(`${SEED}:keys`), used = new Set(), keyOf = () => { for (;;) { const k = `k${Math.floor(kr() * 0xffffff).toString(16).padStart(6, '0')}`; if (!used.has(k)) { used.add(k); return k; } } };
    const entries = flat.map((x) => ({ key: keyOf(), ...x }));
    const sizes = cutSizes(entries.length); let at = 0;
    fs.mkdirSync(OUT, { recursive: true }); fs.mkdirSync(KEYDIR, { recursive: true });
    const map = {}, packets = {};
    sizes.forEach((sz, i) => {
        const slice = entries.slice(at, at + sz); at += sz;
        const pitems = slice.map((x) => ({ key: x.key, id: x.key, kind: 'spoken', level: null, topic: null, question: x.question, heard: x.question, source: 'answers-pass', answer: x.answer }));
        if (pitems.some((p) => Object.keys(p).sort().join(',') !== 'answer,heard,id,key,kind,level,question,source,topic')) throw new Error('packet item shape');
        const f = path.join(OUT, `pairs.4s-${i + 1}.json`);
        fs.writeFileSync(f, JSON.stringify({ model: judge.model, rubric: judge.rubric, items: pitems }, null, 1));
        packets[`4s-${i + 1}`] = { items: pitems.length, sha256: shaFile(f) };
        for (const x of slice) map[x.key] = { source: x.source, id: x.id, route: x.route, file: `4s-${i + 1}` };
    });
    if (Object.keys(map).length !== entries.length) throw new Error('key collision');
    fs.writeFileSync(keyFile, JSON.stringify({ seed: SEED, map }, null, 1));
    fs.writeFileSync(recFile, JSON.stringify({ seed: SEED, dry: DRY, sources, bRun: DRY ? null : B_RUN, mains: items.mains.length, easy, hard, items: entries.length, pins, aAnswersSha256: A.sha, rubricFromJudgePairsSha256: sha256(Buffer.from(judge.rubric, 'utf8')), packets, keySha256: shaFile(keyFile), liveMeta: meta, liveCounts: counts }, null, 1));
    console.log(`built ${sizes.length} pairs files (${sizes.join('+')} = ${entries.length} items, ${sources.length} sources x ${items.mains.length} mains)${DRY ? ' [DRY: sources ' + sources.join('') + '; written to ' + path.relative(G4, OUT) + ']' : ''}; seed "${SEED}"; key sha256 ${shaFile(keyFile)}; items with a source/id field in a packet: 0`);
} catch (e) { refuse(e.message); }
