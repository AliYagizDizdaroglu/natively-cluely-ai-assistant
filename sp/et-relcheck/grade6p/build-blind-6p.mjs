// build-blind-6p.mjs: the ONE new blind batch of the 6-path simulation (REGISTER-6paths.md rev 2a). Calls NO model.
// New batch = answers not graded in grade4s: Live follow-ups of r1 (bare/low/medium: 3 x 16), ALL 47 items of r2 (3 x 47), A' follow-ups (14, captured-high),
// A's 31 mains as anchors. 234 answers -> 6 files of 39. Same normaliser, seeded shuffle (new seed), random keys, files <= 40; the key map goes to keyhold\ and its sha256
// to build-record-6p.json BEFORE any grader runs. Prints ids/counts only, never question or answer text.
//   node build-blind-6p.mjs                        the real export (refuses if bare-r2 is absent / fresh / incomplete / without a recorded summary entry)
//   node build-blind-6p.mjs --dry-without-bare-r2  test export without bare-r2 (187 answers) into grade6p\dry\ (never into blind\ or keyhold\)
//   seams for calibration: --out-dir --key-dir --runs-dir --allow-fresh --summary-file
import fs from 'node:fs';
import path from 'node:path';
import { G6, G4DIR, SEED6, FAMILIES, REPS, DIAG_LOG, A_JUDGE_PAIRS, verifyPins, loadItems6, loadA, loadAprime, liveRowsAll, outcomeCounts, loadRealFromFiles, checkRealExpectations, normalise, rng, shuffle, cutSizes, sha256, shaFile, refuse, ET } from './lib6p.mjs';

const argv = process.argv.slice(2);
const argOf = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined; };
const DRY = argv.includes('--dry-without-bare-r2');
const BASE = DRY ? path.join(G6, 'dry') : G6;
const OUT = path.resolve(argOf('--out-dir') ?? path.join(BASE, 'blind'));
const KEYDIR = path.resolve(argOf('--key-dir') ?? path.join(BASE, 'keyhold'));
const RUNS = argOf('--runs-dir') ?? `${ET}/runs`;
const SUMMARY = argOf('--summary-file') ?? `${ET}/summary.json`;
const FRESH_OK = argv.includes('--allow-fresh');
for (const a of argv) if (a.startsWith('--') && !['--dry-without-bare-r2', '--out-dir', '--key-dir', '--runs-dir', '--allow-fresh', '--summary-file'].includes(a)) refuse(`unknown option ${a}`);
if (FRESH_OK && (!argOf('--out-dir') || !argOf('--key-dir') || !path.relative(G6, OUT).startsWith('..') || !path.relative(G6, KEYDIR).startsWith('..'))) refuse('--allow-fresh is a calibration seam: only with --out-dir and --key-dir outside grade6p');
{ const rel = path.relative(OUT, KEYDIR); if (rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel))) refuse('the key dir is inside the packet dir; the key is never shown to a grader'); }
const keyFile = path.join(KEYDIR, 'key-6p.json'), recFile = path.join(KEYDIR, 'build-record-6p.json');
if (fs.existsSync(keyFile) || fs.existsSync(recFile)) refuse('the key or the build record already exists; refusing to overwrite');
if (fs.existsSync(OUT) && fs.readdirSync(OUT).some((f) => /^pairs\.6p-\d+\.json$/.test(f))) refuse('pairs files already exist in the out dir; refusing to overwrite');

try {
    const pins = verifyPins();                                          // 4-source prereg + 7 pinned files + the registration (rev 2a)
    const items = await loadItems6();
    console.log(`items: ${items.mains.length} mains (EASY ${items.mains.filter((m) => m.route === 'EASY').length}, HARD ${items.mains.filter((m) => m.route === 'HARD').length}), ${items.followups.length} follow-ups`);

    // ---- what grade4s already graded: its build record, its key, its 8 verdict files, and the r1 run files it was built from (unchanged)
    const old = JSON.parse(fs.readFileSync(path.join(G4DIR, 'keyhold', 'build-record-4s.json'), 'utf8'));
    if (old.dry || old.bRun !== 'bare-r1' || JSON.stringify(old.sources) !== '["A","B","C","D"]') throw new Error(`the grade4s build record is not the real bare-r1 export (dry ${old.dry}, bRun ${old.bRun})`);
    if (shaFile(path.join(G4DIR, 'keyhold', 'key-4s.json')) !== old.keySha256) throw new Error('the grade4s key differs from its build record');
    const oldVerd = Object.keys(old.packets).flatMap((f) => ['g1', 'g2'].map((g) => path.join(G4DIR, 'verdicts', `verdicts.${f}.${g}.json`)));
    const lack = oldVerd.filter((f) => !fs.existsSync(f)); if (lack.length) throw new Error(`grade4s verdict files missing: ${lack.map((f) => path.basename(f))}`);
    const oldRunOf = { B: 'bare-r1', C: 'low-r1', D: 'medium-r1' };
    for (const [s, run] of Object.entries(oldRunOf)) {
        if (old.liveMeta[s].run !== run) throw new Error(`grade4s source ${s} was ${old.liveMeta[s].run}, expected ${run}`);
        if (shaFile(`${RUNS}/${run}.json`) !== old.liveMeta[s].runSha256 || shaFile(`${RUNS}/${run}.answers.json`) !== old.liveMeta[s].answersSha256) throw new Error(`${run}: run files changed since the grade4s export`);
    }
    console.log(`grade4s: ${oldVerd.length} verdict files present; A, bare-r1, low-r1, medium-r1 run files unchanged since its export (124 verdicts reused)`);

    const A = loadA(items.mains);
    console.log(`A answers file sha256 ${A.sha} (prefix/suffix MATCH)`);
    const AP = loadAprime(items);
    console.log(`A' (captured-high) sha256 ${AP.sha} (registered); thinking level ${AP.gate.level} on ${AP.gate.model} read from the flight code at commit ${AP.commit.slice(0, 8)}; ${Object.keys(AP.byId).length} follow-ups, n/a [${AP.missing}]`);
    const rr = loadRealFromFiles({ ids: items.ids }); checkRealExpectations(rr);
    console.log(`REAL routes: ${rr.nLines} route lines in the flight window = ${rr.nTurns} turns, one per item; easy-answer ${rr.counts['easy-answer']}, hard ${rr.counts.hard}, invalid ${rr.counts.invalid} (as registered)`);

    // ---- Live runs
    const runs = REPS.flatMap((rep) => Object.keys(FAMILIES).map((fam) => `${fam}-${rep}`)).filter((n) => !(DRY && n === 'bare-r2'));
    const live = {}, meta = {}, counts = {};
    if (!DRY) { // bare-r2 may be in production: absent / fresh / incomplete = refusal; and analyze.mjs must have recorded it in summary.json (the 4-source re-run rule)
        for (const x of [`${RUNS}/bare-r2.json`, `${RUNS}/bare-r2.answers.json`]) if (!fs.existsSync(x)) throw new Error(`bare-r2 is absent: ${x} does not exist. It is produced by another agent in et-relcheck\\runs\\; run this again when it is complete (or --dry-without-bare-r2 to test)`);
    }
    for (const n of runs) {
        const L = liveRowsAll(n, items, { runsDir: RUNS, skipFresh: FRESH_OK });
        live[n] = L.rows; meta[n] = L.meta; counts[n] = outcomeCounts(L.rows);
        const c = counts[n];
        console.log(`run ${n}: answered ${c.answered}, apology ${c.apology}, non-answer/silent ${c.nonanswer}; sessions ${L.meta.sessions}, retries ${L.meta.retries}, abnormal closes ${L.meta.abnormalCloses}; harness-sha pinned ${pins.Harness.slice(0, 8)}`);
    }
    for (const f of Object.keys(FAMILIES)) if (meta[`${f}-r1`] && meta[`${f}-r2`] && meta[`${f}-r1`].systemSha12 !== meta[`${f}-r2`].systemSha12) throw new Error(`${f}: r1/r2 system prompt differs (systemSha12 ${meta[`${f}-r1`].systemSha12} vs ${meta[`${f}-r2`].systemSha12})`);
    console.log(`systemSha12: ${Object.entries(meta).map(([n, m]) => `${n} ${m.systemSha12}`).join(', ')}`);
    if (!DRY) {
        const sm = fs.existsSync(SUMMARY) ? JSON.parse(fs.readFileSync(SUMMARY, 'utf8')) : null;
        if (!sm || !sm['bare-r2']) throw new Error(`${SUMMARY} has no bare-r2 entry: the controller runs analyze.mjs on bare-r2 and records its summary line BEFORE the real build`);
        const e = sm['bare-r2'];
        console.log(`summary.json bare-r2: sessions ${e.sessions}, retries ${e.retries}, abnormal closes ${e.abnormalCloses}, apiErrors ${e.apiErrors}, notPlayed [${e.notPlayed ?? ''}] (the re-run decision stays with the controller)`);
    }

    // ---- the batch
    const batch = []; // { source, id }
    for (const rep of REPS) for (const fam of Object.keys(FAMILIES)) {
        const n = `${fam}-${rep}`; if (!live[n]) continue;
        for (const id of items.ids) if (rep === 'r2' || items.group[id] === 'FOLLOW-UP') batch.push({ source: n, id, text: live[n][id].text });
    }
    for (const f of items.followups) if (AP.byId[f.id]) batch.push({ source: 'Aprime', id: f.id, text: AP.byId[f.id].spoken });
    for (const m of items.mains) batch.push({ source: 'Aanchor', id: m.id, text: A.byId[m.id].spoken });
    const perSource = {}; for (const b of batch) perSource[b.source] = (perSource[b.source] ?? 0) + 1;
    const want = DRY ? 187 : 234;
    if (batch.length !== want) throw new Error(`batch has ${batch.length} answers, expected ${want}`);

    const judge = JSON.parse(fs.readFileSync(A_JUDGE_PAIRS, 'utf8'));
    if (typeof judge.rubric !== 'string' || !judge.rubric.length || typeof judge.model !== 'string') throw new Error('A judge pairs file: no rubric/model');
    const flat = batch.map((b) => { const answer = normalise(b.text); if (!answer) throw new Error(`${b.source} ${b.id}: empty after normalising`); return { source: b.source, id: b.id, route: items.group[b.id], question: items.question[b.id], answer }; });
    shuffle(flat, rng(SEED6));
    const oldKeys = new Set(Object.keys(JSON.parse(fs.readFileSync(path.join(G4DIR, 'keyhold', 'key-4s.json'), 'utf8')).map));
    const kr = rng(`${SEED6}:keys`), used = new Set(), keyOf = () => { for (;;) { const k = `k${Math.floor(kr() * 0xffffff).toString(16).padStart(6, '0')}`; if (!used.has(k) && !oldKeys.has(k)) { used.add(k); return k; } } };
    const entries = flat.map((x) => ({ key: keyOf(), ...x }));
    const sizes = cutSizes(entries.length); let at = 0;
    fs.mkdirSync(OUT, { recursive: true }); fs.mkdirSync(KEYDIR, { recursive: true });
    const map = {}, packets = {};
    sizes.forEach((sz, i) => {
        const slice = entries.slice(at, at + sz); at += sz;
        const pitems = slice.map((x) => ({ key: x.key, id: x.key, kind: 'spoken', level: null, topic: null, question: x.question, heard: x.question, source: 'answers-pass', answer: x.answer }));
        if (pitems.some((p) => Object.keys(p).sort().join(',') !== 'answer,heard,id,key,kind,level,question,source,topic')) throw new Error('packet item shape');
        const f = path.join(OUT, `pairs.6p-${i + 1}.json`);
        fs.writeFileSync(f, JSON.stringify({ model: judge.model, rubric: judge.rubric, items: pitems }, null, 1));
        packets[`6p-${i + 1}`] = { items: pitems.length, sha256: shaFile(f) };
        for (const x of slice) map[x.key] = { source: x.source, id: x.id, group: x.route, file: `6p-${i + 1}` };
    });
    if (Object.keys(map).length !== entries.length) throw new Error('key collision');
    fs.writeFileSync(keyFile, JSON.stringify({ seed: SEED6, map }, null, 1));
    fs.writeFileSync(recFile, JSON.stringify({ seed: SEED6, dry: DRY, runs, perSource, items: entries.length, pins, aAnswersSha256: A.sha, aprimeSha256: AP.sha, aprimeCommit: AP.commit, aprimeNa: AP.missing,
        realMapSha256: sha256(Buffer.from(JSON.stringify(Object.fromEntries(items.ids.map((id) => [id, rr.real[id].raw]))))), diagLogSha256: shaFile(DIAG_LOG),
        grade4sKeySha256: old.keySha256, rubricFromJudgePairsSha256: sha256(Buffer.from(judge.rubric, 'utf8')), packets, keySha256: shaFile(keyFile), liveMeta: meta, liveCounts: counts }, null, 1));
    console.log(`batch per source: ${Object.entries(perSource).map(([s, n]) => `${s} ${n}`).join(', ')}`);
    console.log(`built ${sizes.length} pairs files (${sizes.join('+')} = ${entries.length} answers)${DRY ? ' [DRY: without bare-r2; written to ' + path.relative(G6, OUT) + ']' : ''}; seed "${SEED6}"; key sha256 ${shaFile(keyFile)}; items with a source/id field in a packet: 0`);
} catch (e) { refuse(e.message); }
